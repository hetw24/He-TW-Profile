/**
 * He-TW 个人名片 · Cloudflare Worker
 *
 * 静态页面全部来自 sample-v3/（Workers Static Assets）；这个 Worker 只处理：
 *   1. 设置页密码：ADMIN_PASSWORD（必填，Secret）→ 只保护 /admin/*（设置页）和写接口；网站本身所有人都能看
 *   2. 内容 API：GET/POST /api/works、/api/contact（存 KV，命名空间绑定名 CONTENT）
 *   3. 前台数据：/assets/works-data.js、/assets/contact-data.js —— KV 里有就用 KV 的，没有就用仓库里的默认文件
 *   4. 后台上传的图片 / 图标：存 KV（media:文件名），从 /media/文件名 读取
 *   5. 导航页（v1.0）：GET /api/nowplaying（Spotify 实时卡片 uid 优先，ListenBrainz 兜底，都不需要 Key）、GET /api/status（链接运行情况）；
 *      定时任务（wrangler.jsonc 里 triggers.crons，每 30 分钟）检测导航页的链接，最近 30 天存 KV（status）
 *   7. /mcp：博客 MCP 入口（worker/mcp.js），AI 客户端用 MCP_TOKEN 读写草稿、发布
 *   6. 博客后台（v1.0）：/api/blog/*，见 worker/blog.js（文章存 GitHub，草稿存 KV；AI 摘要不再在后台生成，由 MCP 或手写）
 *
 * 没有 R2 / D1 / 数据库；KV 免费额度对个人网站足够（读 10 万次/天，写 1000 次/天）。
 */

import { blogApi } from './blog.js';
import { handleMcp } from './mcp.js';

const COOKIE_ADMIN = 'hk_admin';
const SESSION_DAYS = 7;
const MAX_BODY = 12 * 1024 * 1024;          // 一次保存最多 12MB（含新上传的图片）
const MAX_IMAGE = 3 * 1024 * 1024;          // 作品图 / 经历配图：单张 3MB
const MAX_ICON = 300 * 1024;                // 上传图标：单个 300KB
const LOGIN_LIMIT = 8;                      // 同一 IP 15 分钟内最多输错 8 次

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    try {
      if (!env.ADMIN_PASSWORD && (path.startsWith('/admin') || path.startsWith('/api/'))) {
        return text('后台未启用：请在 Cloudflare 里给这个 Worker 添加 Secret「ADMIN_PASSWORD」。', 503);
      }

      // ---- MCP：让 AI 客户端读写博客（Bearer MCP_TOKEN，见 worker/mcp.js）----
      if (path === '/mcp') return handleMcp(request, env, { json, safeEqual });

      // ---- API ----
      if (path === '/api/login' && request.method === 'POST') return login(request, env);
      if (path === '/api/logout' && request.method === 'POST') return logout();
      if (path === '/api/nowplaying') return nowPlaying(env, ctx);
      if (path.startsWith('/api/cover/')) {
        const hit = /^\/api\/cover\/[0-9a-f]{16}$/.test(path) && (await caches.default.match(new Request('https://cache.local/cover/' + path.slice(11))));
        return hit || new Response('', { status: 404 });
      }
      if (path === '/api/status') {
        // 边缘缓存 5 分钟：检测本来就 30 分钟一次，访客再多也几乎不读 KV
        const key = new Request('https://cache.local/status');
        const hit = await caches.default.match(key);
        if (hit) return hit;
        const v = (await env.CONTENT.get('status')) || '{}';
        const res = new Response(v, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
        ctx.waitUntil(caches.default.put(key, res.clone()));
        return res;
      }
      if (path === '/api/session') return json({ admin: !!(await readSession(request, env, COOKIE_ADMIN, 'admin')) });
      if (path === '/api/works' || path === '/api/contact' || path === '/api/nav') {
        if (!(await readSession(request, env, COOKIE_ADMIN, 'admin'))) return json({ error: '请先登录' }, 401);
        const kind = path.slice(5);
        if (request.method === 'GET') return json(await loadData(env, kind, request), 200, { 'Cache-Control': 'no-store' });
        if (request.method === 'POST') return saveData(request, env, kind);
        return json({ error: 'method not allowed' }, 405);
      }
      if (path.startsWith('/api/blog/')) {
        // 博客后台：写文章、草稿、上传图片、AI 摘要、发布到 GitHub（worker/blog.js）
        if (!(await readSession(request, env, COOKIE_ADMIN, 'admin'))) return json({ error: '请先登录' }, 401);
        return blogApi(request, env, path.slice(10), { json, sameOrigin });
      }
      if (path.startsWith('/api/')) return json({ error: 'not found' }, 404);

      // ---- 后台页面：除了密码页都要登录 ----
      if (path === '/admin' || (path.startsWith('/admin/') && !path.startsWith('/admin/login'))) {
        if (!(await readSession(request, env, COOKIE_ADMIN, 'admin'))) {
          return redirect('/admin/login/?next=' + encodeURIComponent(path));
        }
        const res = await env.ASSETS.fetch(request);
        return withHeaders(res, { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
      }

      // ---- 前台数据（后台保存后立即生效，不需要重新部署）----
      if (path === '/assets/contact-data.js' || path === '/assets/works-data.js' || path === '/assets/nav-data.js') {
        const kind = path.slice(8, -8);
        const js = await env.CONTENT.get('js:' + kind);
        if (js) {
          return new Response(js, { headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=0, must-revalidate', ETag: '"' + (await sha1(js)) + '"' } });
        }
        return env.ASSETS.fetch(request);
      }

      // ---- 后台上传的图片 / 图标 ----
      if (path.startsWith('/media/')) {
        const name = path.slice(7);
        if (!/^[\w.-]+$/.test(name)) return text('not found', 404);
        const { value, metadata } = await env.CONTENT.getWithMetadata('media:' + name, { type: 'arrayBuffer', cacheTtl: 86400 });
        if (!value) return text('not found', 404);
        return new Response(value, {
          headers: {
            'Content-Type': (metadata && metadata.type) || 'application/octet-stream',
            'Cache-Control': 'public, max-age=31536000, immutable',   // 文件名带时间戳，换图就是新文件
            'X-Content-Type-Options': 'nosniff',
            'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
          },
        });
      }

      return env.ASSETS.fetch(request);
    } catch (err) {
      console.error(err);   // 详细错误只写进 Cloudflare 日志，不返回给访客
      return json({ error: '服务器出错，请稍后再试' }, 500);
    }
  },

  // 定时任务：检测导航页里的链接（wrangler.jsonc → triggers.crons）
  async scheduled(event, env, ctx) {
    ctx.waitUntil(checkLinks(env));
  },
};

/* ================= 登录 / 会话 ================= */

async function login(request, env) {
  if (!sameOrigin(request)) return json({ error: '来源不对' }, 403);
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const rlKey = 'rl:' + ip;
  const tries = parseInt((await env.CONTENT.get(rlKey)) || '0', 10);
  if (tries >= LOGIN_LIMIT) return json({ error: '尝试次数太多，请 15 分钟后再试' }, 429);

  let body;
  try { body = await request.json(); } catch (e) { return json({ error: '格式不对' }, 400); }
  const given = String((body && body.password) || '');
  if (!(await safeEqual(given, env.ADMIN_PASSWORD))) {
    await env.CONTENT.put(rlKey, String(tries + 1), { expirationTtl: 900 });
    await sleep(400);
    return json({ error: '密码不对' }, 401);
  }
  const res = json({ ok: true });
  res.headers.append('Set-Cookie', await makeCookie(env, COOKIE_ADMIN, 'admin'));
  return res;
}

function logout() {
  const res = json({ ok: true });
  res.headers.append('Set-Cookie', COOKIE_ADMIN + '=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
  return res;
}

async function makeCookie(env, name, scope) {
  const exp = Date.now() + SESSION_DAYS * 864e5;
  const payload = scope + '.' + exp;
  const sig = await hmac(env, payload);
  return name + '=' + payload + '.' + sig + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + SESSION_DAYS * 86400;
}

async function readSession(request, env, name, scope) {
  const raw = getCookie(request, name);
  if (!raw) return false;
  const parts = raw.split('.');
  if (parts.length !== 3 || parts[0] !== scope) return false;
  if (!(Number(parts[1]) > Date.now())) return false;
  return safeEqual(parts[2], await hmac(env, parts[0] + '.' + parts[1]));
}

function getCookie(request, name) {
  const h = request.headers.get('Cookie') || '';
  const m = h.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? m[1] : '';
}

// 会话签名密钥：有 SESSION_SECRET 就用它；没有就由密码派生（改密码 = 所有人重新登录）
async function hmac(env, data) {
  const secret = env.SESSION_SECRET || 'hk:' + env.ADMIN_PASSWORD;
  const key = await crypto.subtle.importKey('raw', enc(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc(data)));
}

async function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !b) return false;
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc(a)), crypto.subtle.digest('SHA-256', enc(b))]);
  const p = new Uint8Array(x), q = new Uint8Array(y);
  let d = 0;
  for (let i = 0; i < p.length; i++) d |= p[i] ^ q[i];
  return d === 0;
}

function sameOrigin(request) {
  const o = request.headers.get('Origin');
  return !o || o === new URL(request.url).origin;
}

/* ================= 读 / 写内容 ================= */

async function loadData(env, kind, request) {
  const v = await env.CONTENT.get('data:' + kind, { type: 'json' });
  if (v) return v;
  // KV 里还没有：用仓库里的默认内容
  const res = await env.ASSETS.fetch(new Request(new URL('/assets/' + kind + '-data.json', request.url)));
  return res.ok ? res.json() : (kind === 'works' ? { version: 1, items: [] } : kind === 'nav' ? { version: 1, groups: [] } : { version: 2 });
}

async function saveData(request, env, kind) {
  if (!sameOrigin(request)) return json({ error: '只允许本站后台访问' }, 403);
  if (!(request.headers.get('Content-Type') || '').includes('application/json')) return json({ error: '格式不对' }, 415);
  const len = Number(request.headers.get('Content-Length') || 0);
  if (len > MAX_BODY) return json({ error: '提交内容太大' }, 413);
  let payload;
  try { payload = JSON.parse(await request.text()); } catch (e) { return json({ error: '格式不对' }, 400); }

  const ctx = { env, uploads: [] };
  let data, js;
  try {
    if (kind === 'nav') {
      data = cleanNav(payload);
      NAV_MEM = null;
      const pub = Object.assign({}, data); delete pub.spotifyUid;   // uid 只给 Worker 用，不放进公开的 JS
      js = '/* 由后台自动生成 */\nwindow.NAV_DATA = ' + JSON.stringify(pub) + ';\n';
    } else if (kind === 'works') {
      const items = await cleanWorks(payload.items, ctx);
      data = { version: 1, updated: nowText(), items };
      js = '/* 由后台自动生成 */\nwindow.WORKS_DATA = ' + JSON.stringify(data) + ';\n';
    } else {
      const lib = await iconLib(env, request);
      data = await cleanContact(payload, ctx, lib);
      js = '/* 由后台自动生成 */\nwindow.CONTACT_DATA = ' + JSON.stringify(publicContact(data, lib)) + ';\n';
    }
  } catch (e) {
    return json({ error: e.message || '保存失败' }, 400);
  }
  for (const u of ctx.uploads) await env.CONTENT.put('media:' + u.name, u.bytes, { metadata: { type: u.type } });
  await env.CONTENT.put('data:' + kind, JSON.stringify(data));
  await env.CONTENT.put('js:' + kind, js);
  await cleanupMedia(env);
  return json(data);
}

let LIB_CACHE = null;
async function iconLib(env, request) {
  if (LIB_CACHE) return LIB_CACHE;
  const res = await env.ASSETS.fetch(new Request(new URL('/assets/icons-lib.json', request.url)));
  LIB_CACHE = res.ok ? await res.json() : {};
  return LIB_CACHE;
}

const s = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
function cleanUrl(v) {
  v = s(v, 500);
  if (v && !/^(https?:\/\/|mailto:|\/|\.\.\/|\.\/|#)/.test(v)) v = 'https://' + v;
  if (/^\s*javascript:/i.test(v)) v = '';
  return v;
}
function nowText() {
  return new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' });   // 2026-12-18 10:00:00
}

/* 上传：已有的 media/ 路径原样保留；仓库里的 assets/ 路径原样保留；data:image/... 存进 KV */
let seq = 0;
async function keepOrUpload(value, ctx, prefix, kinds, limit) {
  value = String(value || '');
  if (!value) return '';
  if (/^media\/[\w.-]+$/.test(value)) return value;
  if (/^assets\/[\w./-]+$/.test(value) && !value.includes('..')) return value;
  const m = value.match(new RegExp('^data:image/(' + kinds + ');base64,(.+)$', 's'));
  if (!m) return '';
  const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
  if (bytes.length > limit) throw new Error('图片太大（超过 ' + Math.round(limit / 1024) + ' KB）');
  const ext = { jpeg: 'jpg', 'svg\\+xml': 'svg', 'svg+xml': 'svg' }[m[1]] || m[1];
  const name = prefix + '-' + Date.now().toString(36) + (seq++).toString(36) + '.' + ext;
  ctx.uploads.push({ name, bytes, type: 'image/' + m[1] });
  return 'media/' + name;
}

async function cleanWorks(raw, ctx) {
  if (!Array.isArray(raw)) throw new Error('items 必须是列表');
  if (raw.length > 12) throw new Error('最多 12 个作品');
  const LIM = { title: 40, sub: 80, desc: 300, link: 500, kanji: 2, year: 10 };
  const used = new Set();
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const it = raw[i] || {};
    const title = s(it.title, 40);
    if (!title) throw new Error('第 ' + (i + 1) + ' 个作品没有名称');
    let id = String(it.id || '').replace(/[^\w-]/g, '') || 'w' + Date.now() + i;
    while (used.has(id)) id += 'x';
    used.add(id);
    const o = { id };
    for (const k in LIM) o[k] = s(it[k], LIM[k]);
    o.link = cleanUrl(o.link);
    o.image = await keepOrUpload(it.image, ctx, id, 'webp|jpeg|png', MAX_IMAGE);
    for (const k of ['fx', 'fy']) o[k] = clampNum(it[k], 0, 100, 50);
    o.fz = clampNum(it.fz, 100, 250, 115);
    out.push(o);
  }
  return out;
}
function clampNum(v, lo, hi, d) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
}

function cleanSvgBody(body) {
  return String(body || '').slice(0, 20000)
    .replace(/<\s*(script|foreignObject|iframe|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|foreignObject|iframe|style)[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|xlink:href)\s*=\s*("\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, '');
}

async function cleanContact(p, ctx, lib) {
  if (!p || typeof p !== 'object') throw new Error('格式不对');
  const icData = {};
  const rawIc = p.iconData && typeof p.iconData === 'object' ? p.iconData : {};
  Object.keys(rawIc).slice(0, 300).forEach((k) => {
    const v = rawIc[k];
    if (/^ic:[a-z0-9-]+:[a-z0-9-]+$/.test(k) && v && v.body) {
      icData[k] = { body: cleanSvgBody(v.body), width: clampNum(v.width, 1, 4096, 24), height: clampNum(v.height, 1, 4096, 24) };
    }
  });
  const icon = async (v) => {
    v = String(v || '').trim();
    if (/^(si|lu):/.test(v)) return lib[v] ? v : '';
    if (v.startsWith('ic:')) return icData[v] ? v : '';
    return keepOrUpload(v, ctx, 'i', 'svg\\+xml|png|webp', MAX_ICON);
  };
  const items = async (raw, n, keys) => {
    const out = [];
    for (const it of (Array.isArray(raw) ? raw : []).slice(0, n || 40)) {
      if (!it || typeof it !== 'object') continue;
      const o = {};
      for (const k of keys) {
        if (k === 'url') o[k] = cleanUrl(it[k]);
        else if (k === 'icon') o[k] = await icon(it[k]);
        else o[k] = s(it[k], k === 'body' || k === 'note' ? 300 : 80);
      }
      out.push(o);
    }
    return out;
  };
  const pr = p.profile || {};
  const profile = {};
  for (const k of ['name', 'role', 'intro', 'motto', 'mottoSecret', 'mbti', 'status', 'email']) profile[k] = s(pr[k], k === 'intro' ? 400 : 120);
  if (profile.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(profile.email)) throw new Error('邮箱格式不对');
  // 图片显示范围（v2.6）（缩放 z 1–4，中心点 x/y 0–100%）
  const crop = (c) => {
    const n = (v, lo, hi, d) => { v = Number(v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v * 100) / 100)) : d; };
    c = c && typeof c === 'object' ? c : {};
    return { z: n(c.z, 1, 4, 1), x: n(c.x, 0, 100, 50), y: n(c.y, 0, 100, 50) };
  };
  // 名片上显示哪一段经历（学校 / 公司）：序号，-1 = 不显示
  profile.classUrl = /^https:\/\/[\w.-]+(:\d+)?(\/[\w./-]*)?$/.test(String(pr.classUrl || '').trim()) ? String(pr.classUrl).trim().slice(0, 200) : '';
  profile.cardEdu = Number.isInteger(pr.cardEdu) && pr.cardEdu >= 0 && pr.cardEdu < 12 ? pr.cardEdu : -1;
  profile.bannerCrop = crop(pr.bannerCrop);
  const education = [];
  for (const [i, it] of (Array.isArray(p.education) ? p.education : []).slice(0, 12).entries()) {
    if (it && typeof it === 'object') {
      education.push({ name: s(it.name, 60), period: s(it.period, 40), note: s(it.note, 120), image: await keepOrUpload(it.image, ctx, 'e' + i, 'webp|jpeg|png', MAX_IMAGE), crop: crop(it.crop), crest: await keepOrUpload(it.crest, ctx, 'c' + i, 'webp|png', MAX_IMAGE) });
    }
  }
  const tools = [];
  for (const g of (Array.isArray(p.tools) ? p.tools : []).slice(0, 12)) {
    if (g && typeof g === 'object') tools.push({ group: s(g.group, 30), items: await items(g.items, 40, ['name', 'desc', 'url', 'icon']) });
  }
  const out = {
    version: 2,
    updated: nowText(),
    profile,
    hobbies: (Array.isArray(p.hobbies) ? p.hobbies : []).filter((h) => typeof h === 'string').slice(0, 30).map((h) => s(h, 120)),
    education,
    tools,
    devices: await items(p.devices, 40, ['name', 'desc', 'url', 'icon']),
    socials: await items(p.socials, 40, ['name', 'handle', 'url', 'icon']),
    gossips: await items(p.gossips, 20, ['title', 'body']),
    history: await items(p.history, 60, ['date', 'title', 'body', 'url']),
    credits: await items(p.credits, 20, ['label', 'value', 'url']),
    // 考试安排（只存格式正确的；科目不在页面上显示）
    exams: (Array.isArray(p.exams) ? p.exams : []).slice(0, 30).filter((x) => x && typeof x === 'object').map((x) => ({
      date: /^\d{4}-\d{2}-\d{2}$/.test(String(x.date || '').trim()) ? String(x.date).trim() : '',
      start: /^\d{2}:\d{2}$/.test(String(x.start || '').trim()) ? String(x.start).trim() : '',
      end: /^\d{2}:\d{2}$/.test(String(x.end || '').trim()) ? String(x.end).trim() : '',
      name: s(x.name, 40),
    })),
  };
  const used = new Set((JSON.stringify(out).match(/"icon":"(ic:[^"]+)"/g) || []).map((m) => m.slice(8, -1)));
  out.iconData = {};
  used.forEach((k) => { if (icData[k]) out.iconData[k] = icData[k]; });
  return out;
}

// 前台只带用到的图标（整个图标库约 100KB，不让访客下载）
function publicContact(data, lib) {
  const icons = {};
  const walk = (o) => {
    if (Array.isArray(o)) return o.forEach(walk);
    if (!o || typeof o !== 'object') return;
    for (const k in o) {
      const v = o[k];
      if (k === 'icon' && typeof v === 'string') {
        if (lib[v]) icons[v] = lib[v];
        else if (data.iconData && data.iconData[v]) icons[v] = { v: data.iconData[v].body, w: data.iconData[v].width, h: data.iconData[v].height };
      } else if (k !== 'iconData') walk(v);
    }
  };
  walk(data);
  const pub = Object.assign({}, data, { icons });
  delete pub.iconData;
  return pub;
}

// 删掉两边数据都不再引用的上传文件
async function cleanupMedia(env) {
  const all = (await env.CONTENT.get('data:works')) + '\n' + (await env.CONTENT.get('data:contact')) + '\n' + (await env.CONTENT.get('data:nav'));
  let cursor;
  do {
    const page = await env.CONTENT.list({ prefix: 'media:', cursor });
    for (const k of page.keys) {
      const name = k.name.slice(6);
      if (!all.includes('media/' + name)) await env.CONTENT.delete(k.name);
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
}

/* ================= 导航页 ================= */

function cleanNav(p) {
  if (!p || typeof p !== 'object') throw new Error('格式不对');
  const spotifyUid = s(p.spotifyUid, 64);
  if (spotifyUid && !/^[\w-]+$/.test(spotifyUid)) throw new Error('Spotify uid 格式不对（只要 uid= 后面那串）');
  const listenbrainz = s(p.listenbrainz, 40);
  if (listenbrainz && !/^[\w.-]+$/.test(listenbrainz)) throw new Error('ListenBrainz 用户名只能有字母、数字、- _ .');
  const since = /^\d{4}-\d{2}-\d{2}$/.test(String(p.since || '').trim()) ? String(p.since).trim() : '';
  const groups = [];
  let n = 0;
  for (const g of (Array.isArray(p.groups) ? p.groups : []).slice(0, 8)) {
    if (!g || typeof g !== 'object') continue;
    const items = [];
    for (const it of (Array.isArray(g.items) ? g.items : []).slice(0, 20)) {
      if (!it || typeof it !== 'object') continue;
      const name = s(it.name, 24).replace(/\s+/g, '-');
      if (!name) continue;
      if (++n > 40) throw new Error('最多 40 个链接');
      items.push({ name, desc: s(it.desc, 40), url: cleanUrl(it.url), check: it.check !== false });
    }
    groups.push({ name: s(g.name, 16), items });
  }
  return { version: 1, updated: nowText(), spotifyUid, listenbrainz, since, groups };
}

// 导航数据在 Worker 内存里缓存 60 秒，少读 KV（后台保存时会清掉）
let NAV_MEM = null, NAV_AT = 0;
async function navData(env) {
  if (NAV_MEM && Date.now() - NAV_AT < 60e3) return NAV_MEM;
  const v = await env.CONTENT.get('data:nav', { type: 'json' });
  if (v) { NAV_MEM = v; NAV_AT = Date.now(); return v; }
  const res = await env.ASSETS.fetch(new Request('https://assets.local/assets/nav-data.json'));
  return res.ok ? res.json() : { groups: [] };
}

// 正在听：两种来源，可同时填
//   1) Spotify 实时（spotify-github-profile.kittinanx.com 的 uid，在它网站上用 Spotify 登录后拿到）：有进度，几秒内更新
//   2) ListenBrainz（免费、不用 Key）：几分钟延迟，没有进度；Spotify 那边失效时自动用它
// 边缘缓存 10 秒，访客再多也只查一次。
async function nowPlaying(env, ctx) {
  const cache = caches.default;
  const key = new Request('https://cache.local/nowplaying');
  const hit = await cache.match(key);
  if (hit) return hit;
  const nav = await navData(env);
  const uid = nav.spotifyUid || '';
  const lb = nav.listenbrainz || env.LISTENBRAINZ_USER || '';
  if (!uid && !lb) return json({ configured: false }, 200, { 'Cache-Control': 'no-store' });
  // ListenBrainz 的「最近」两首单独缓存 2 分钟：Spotify 有数据时不用每次都查它
  const lbKey = new Request('https://cache.local/lb/' + encodeURIComponent(lb));
  const lbHit = lb && (await cache.match(lbKey));
  const lbFetch = lb && !lbHit ? fromListenBrainz(lb).then((h) => {
    if (h) ctx.waitUntil(cache.put(lbKey, new Response(JSON.stringify(h), { headers: { 'Cache-Control': 'public, max-age=120' } })));
    return h;
  }) : null;
  const [sp, hist] = await Promise.all([uid ? fromSpotifyCard(uid, ctx) : null, lbHit ? lbHit.json() : lbFetch]);
  let out;
  if (sp && sp.track) {
    out = Object.assign({ configured: true, source: 'spotify' }, sp);
    // 那个卡片服务暂停时也显示「Now playing」，只是进度不动 → 跟上一次比：同一首、隔了 8 秒以上进度没变 = 已暂停
    if (sp.playing && sp.dur) {
      const prevKey = new Request('https://cache.local/np-prev');
      const prevRes = await cache.match(prevKey);
      const prev = prevRes ? await prevRes.json() : null;
      const same = prev && prev.track === sp.track && prev.artist === sp.artist;
      if (same && Math.abs(sp.pos - prev.pos) <= 1) {
        if (Date.now() - prev.at >= 8000) { out.playing = false; out.paused = true; }
      } else {
        ctx.waitUntil(cache.put(prevKey, new Response(JSON.stringify({ track: sp.track, artist: sp.artist, pos: sp.pos, at: Date.now() }), { headers: { 'Cache-Control': 'public, max-age=3600' } })));
      }
    }
    if (hist && hist.list) out.recent = hist.list.filter((x) => x.track !== sp.track).slice(0, 2);
  } else if (hist && hist.cur) {
    out = Object.assign({ configured: true, source: 'listenbrainz' }, hist.cur, { recent: hist.list.filter((x) => x.track !== hist.cur.track).slice(0, 2) });
  } else out = { configured: true, expired: !!(sp && sp.expired) };
  if (sp && sp.expired) out.expired = true;   // Spotify 授权过期（每 6 个月一次），设置页会提示去重新登录
  const res = json(out, 200, { 'Cache-Control': 'public, max-age=10' });
  ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}

// 读 spotify-github-profile 的「apple」主题 SVG（这个主题带进度），从里面取歌名、歌手、进度和封面
async function fromSpotifyCard(uid, ctx) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch('https://spotify-github-profile.kittinanx.com/api/view?theme=apple&cover_image=true&uid=' + encodeURIComponent(uid), { signal: ctl.signal });
    const svg = await r.text();
    if (/^Error:/i.test(svg) || /Invalid Spotify access_token/i.test(svg)) return { expired: true };
    const pick = (re) => { const m = svg.match(re); return m ? decodeEntities(m[1].trim()) : ''; };
    const track = pick(/class="song-title[^"]*">([\s\S]*?)<\/h1>/);
    if (!track) return null;
    const state = pick(/·\s*(Now playing|Recently played|Not playing)/);
    const times = [...svg.matchAll(/class="slider-content[^"]*">\s*(-?\d+:\d{2})\s*</g)].map((m) => m[1]);
    const sec = (x) => { const [m, s2] = x.replace('-', '').split(':').map(Number); return m * 60 + s2; };
    const out = { track, artist: pick(/class="song-artist[^"]*">([\s\S]*?)<\/h2>/), playing: state === 'Now playing', url: '', image: '' };
    if (out.playing && times.length === 2) { out.pos = sec(times[0]); out.dur = out.pos + sec(times[1]); out.at = Date.now(); }
    const b64 = svg.match(/data:image\/jpeg;base64,([A-Za-z0-9+/=\s]{200,})"/);
    if (b64) {
      // 封面单独缓存一天，只给一个短地址，避免每次轮询都传一张图
      const raw = b64[1].replace(/\s+/g, '');
      const h = [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(raw.slice(0, 4000) + raw.length)))].slice(0, 8).map((x) => x.toString(16).padStart(2, '0')).join('');
      const bin = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
      ctx.waitUntil(caches.default.put(new Request('https://cache.local/cover/' + h), new Response(bin, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' } })));
      out.image = '/api/cover/' + h;
    }
    return out;
  } catch (e) {
    return null;
  } finally { clearTimeout(t); }
}
function decodeEntities(t) {
  return t.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos|#39);/gi, (m, e) => {
    const k = e.toLowerCase();
    if (k[0] === '#') return String.fromCodePoint(k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10));
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[k] || m;
  });
}

async function fromListenBrainz(user) {
  const api = (p) => fetch('https://api.listenbrainz.org/1/user/' + encodeURIComponent(user) + p, { headers: { 'User-Agent': 'He-TW-home/1.0' } }).then((r) => r.json());
  const meta = (l) => {
    const m = (l && l.track_metadata) || {};
    const map = m.mbid_mapping || {};
    const rel = map.caa_release_mbid || map.release_mbid || (m.additional_info && m.additional_info.release_mbid) || '';
    const url = (m.additional_info && m.additional_info.origin_url) || '';
    return {
      track: m.track_name || '', artist: m.artist_name || '',
      url: /^https:\/\//.test(url) ? url : '',
      image: /^[0-9a-f-]{36}$/.test(rel) ? 'https://coverartarchive.org/release/' + rel + '/front-250' : '',
    };
  };
  try {
    const [now, hist] = await Promise.all([api('/playing-now'), api('/listens?count=4')]);
    const playing = now && now.payload && now.payload.listens && now.payload.listens[0];
    const listens = (hist && hist.payload && hist.payload.listens) || [];
    const first = playing || listens[0];
    return {
      cur: first ? Object.assign({ playing: !!playing, ago: !playing && first.listened_at ? agoText(first.listened_at) : '' }, meta(first)) : null,
      list: listens.map(meta).map((x) => ({ track: x.track, artist: x.artist })),
    };
  } catch (e) { return null; }
}
function agoText(uts) {
  const m = Math.max(0, Math.round((Date.now() / 1000 - uts) / 60));
  if (m < 60) return m + ' 分钟前';
  if (m < 1440) return Math.round(m / 60) + ' 小时前';
  return Math.round(m / 1440) + ' 天前';
}

// 定时检测：每个链接 GET 一次（8 秒超时），按天累计「成功次数 / 总次数」，只留 30 天
async function checkLinks(env) {
  const nav = await navData(env);
  const urls = [];
  (nav.groups || []).forEach((g) => (g.items || []).forEach((it) => { if (it.check !== false && /^https?:\/\//.test(it.url || '') && !urls.includes(it.url)) urls.push(it.url); }));
  const old = (await env.CONTENT.get('status', { type: 'json' })) || {};
  const sites = {};
  const day = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
  const keep = new Date(Date.now() - 31 * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
  await Promise.all(urls.slice(0, 40).map(async (u) => {
    const t0 = Date.now();
    let ok = false, code = 0;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 8000);
    try {
      const r = await fetch(u, { redirect: 'follow', signal: ctl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; He-TW-status/1.0)' } });
      code = r.status;
      ok = r.status < 400 || [401, 403, 405, 429].includes(r.status);   // 拦机器人的站也算在线
      try { await r.body?.cancel(); } catch (e) { /* ignore */ }
    } catch (e) { /* 超时 / 连不上 */ }
    clearTimeout(timer);
    const prev = (old.sites && old.sites[u]) || {};
    const days = {};
    Object.keys(prev.days || {}).forEach((d) => { if (d > keep) days[d] = prev.days[d]; });
    const v = days[day] || [0, 0];
    days[day] = [v[0] + (ok ? 1 : 0), v[1] + 1];
    sites[u] = { days, last: { ok, code, ms: Date.now() - t0, at: Date.now() } };
  }));
  await env.CONTENT.put('status', JSON.stringify({ checked: Date.now(), sites }));
}

/* ================= 小工具 ================= */
function json(obj, status = 200, headers = {}) {
  return new Response(JSON.stringify(obj), { status, headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, headers) });
}
function text(t, status = 200) {
  return new Response(t, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
function redirect(to) {
  return new Response(null, { status: 302, headers: { Location: to, 'Cache-Control': 'no-store' } });
}
function withHeaders(res, h) {
  const r = new Response(res.body, res);
  for (const k in h) r.headers.set(k, h[k]);
  return r;
}
const enc = (t) => new TextEncoder().encode(t);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function b64url(buf) {
  let str = '';
  new Uint8Array(buf).forEach((b) => { str += String.fromCharCode(b); });
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function sha1(t) {
  const h = await crypto.subtle.digest('SHA-1', enc(t));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}
