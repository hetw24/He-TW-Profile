/**
 * EdgeOne Makers 适配层：让 worker/index.js 原样跑在 EdgeOne Edge Functions 上。
 * Cloudflare 部署不用这个文件；EdgeOne 的 edge-functions/ 里各路由都转到这里。
 *
 * 差异与处理：
 *   - KV：EdgeOne 的命名空间是全局变量（绑定时变量名填 CONTENT）；键只允许字母数字下划线 → 这里自动编码；
 *     没有 metadata / expirationTtl → metadata 另存一个键，文本值的过期时间写在值末尾。单个值上限 1 MB。
 *   - 静态文件优先于函数 → 构建时把 3 个 *-data.js 挪到 assets/_d/（scripts/edgeone-prep.mjs），这里读默认值时改路径。
 *   - caches.default / CF-Connecting-IP 在这里补上。
 *   - GET /api/migrate?from=旧站地址：登录后打开一次，把旧站的作品 / 联系 / 导航数据和图片搬过来。
 */
import worker from './index.js';

const enc = (k) => Array.from(new TextEncoder().encode(String(k)), (b) => {
  const c = String.fromCharCode(b);
  return /[A-Za-z0-9]/.test(c) ? c : '_' + b.toString(16).padStart(2, '0');
}).join('');
const dec = (k) => {
  const out = []; for (let i = 0; i < k.length; i++) {
    if (k[i] === '_') { out.push(parseInt(k.substr(i + 1, 2), 16)); i += 2; } else out.push(k.charCodeAt(i));
  }
  return new TextDecoder().decode(new Uint8Array(out));
};
const META = '_m';            // 编码后的键里 "_" 后面总是两位十六进制，"_m" 不会和正常键撞
const EXP = '\u0000exp:';

function kvShim(ns) {
  const rawGet = async (key, type) => {
    let v = await ns.get(enc(key), { type: type === 'json' ? 'text' : (type || 'text') });
    if (v == null) return null;
    if (typeof v === 'string') {
      const i = v.lastIndexOf(EXP);
      if (i >= 0) {
        if (Date.now() > Number(v.slice(i + EXP.length))) return null;
        v = v.slice(0, i);
      }
      if (type === 'json') { try { return JSON.parse(v); } catch (e) { return null; } }
    }
    return v;
  };
  const getMeta = async (key) => { const m = await ns.get(enc(key) + META); try { return m ? JSON.parse(m) : null; } catch (e) { return null; } };
  return {
    get: (key, opt) => rawGet(key, typeof opt === 'string' ? opt : opt && opt.type),
    async getWithMetadata(key, opt) {
      const [value, metadata] = await Promise.all([rawGet(key, typeof opt === 'string' ? opt : opt && opt.type), getMeta(key)]);
      return { value, metadata };
    },
    async put(key, value, opt = {}) {
      if (opt.expirationTtl && typeof value === 'string') value += EXP + (Date.now() + opt.expirationTtl * 1000);
      await ns.put(enc(key), value);
      if (opt.metadata) await ns.put(enc(key) + META, JSON.stringify(opt.metadata));
    },
    async delete(key) {
      await ns.delete(enc(key));
      try { await ns.delete(enc(key) + META); } catch (e) { /* 没有就算了 */ }
    },
    async list(opt = {}) {
      const r = await ns.list({ prefix: opt.prefix ? enc(opt.prefix) : undefined, limit: 256, cursor: opt.cursor || undefined });
      const names = (r.keys || []).map((k) => k.key || k.name).filter((n) => !n.endsWith(META));
      const keys = await Promise.all(names.map(async (n) => ({ name: dec(n), metadata: await getMeta(dec(n)) })));
      return { keys, list_complete: !!r.complete, cursor: r.cursor || undefined };
    },
  };
}

const DATA_JS = /^\/assets\/(contact|works|nav)-data\.js$/;

function assetsShim(origin) {
  return {
    fetch(req) {
      const u = new URL(typeof req === 'string' ? req : req.url);
      let p = u.pathname;
      if (DATA_JS.test(p)) p = p.replace('/assets/', '/assets/_d/');
      const headers = typeof req === 'string' ? undefined : req.headers;
      return fetch(origin + p + u.search, { headers, redirect: 'manual' });
    },
  };
}

let cacheReady;
async function ensureCache() {
  if (!cacheReady) cacheReady = (async () => {
    try { if (typeof caches !== 'undefined' && !caches.default) caches.default = await caches.open('default'); } catch (e) { /* 拿不到缓存也能跑，只是封面不缓存 */ }
  })();
  return cacheReady;
}

export async function onRequest(context) {
  await ensureCache();
  const src = context.request;
  const origin = new URL(src.url).origin;
  const headers = new Headers(src.headers);
  const ip = (src.eo && src.eo.clientIp) || src.headers.get('EO-Client-IP') || '';
  if (ip) headers.set('CF-Connecting-IP', ip);
  const request = new Request(src, { headers });
  const ns = typeof CONTENT !== 'undefined' ? CONTENT : null;   // eslint-disable-line no-undef
  if (!ns) return new Response('KV 未绑定：在 EdgeOne 项目里把 KV 命名空间绑定为变量名 CONTENT。', { status: 503 });
  const env = Object.assign({}, context.env, { CONTENT: kvShim(ns), ASSETS: assetsShim(origin) });
  const ctx = { waitUntil: (p) => (context.waitUntil ? context.waitUntil(p) : p) };

  if (new URL(src.url).pathname === '/api/migrate') return migrate(request, env);
  return worker.fetch(request, env, ctx);
}

/* 一次性搬家：登录新站后在浏览器打开 /api/migrate?from=https://旧站地址（两边 ADMIN_PASSWORD 要一样） */
async function migrate(request, env) {
  const me = await worker.fetch(new Request(new URL('/api/session', request.url), { headers: request.headers }), env, { waitUntil() {} });
  if (!(await me.json()).admin) return new Response('请先在这个新站登录后台，再打开这个地址。', { status: 401 });
  const from = String(new URL(request.url).searchParams.get('from') || '').replace(/\/+$/, '');
  if (!/^https:\/\/[\w.-]+$/.test(from)) return new Response('用法：/api/migrate?from=https://旧站域名', { status: 400 });
  const lr = await fetch(from + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: from }, body: JSON.stringify({ password: env.ADMIN_PASSWORD }) });
  const cookie = (lr.headers.get('Set-Cookie') || '').split(';')[0];
  if (!lr.ok || !cookie) return new Response('旧站登录失败（' + lr.status + '），确认两边 ADMIN_PASSWORD 一样。', { status: 502 });
  const log = []; const media = new Set();
  for (const kind of ['works', 'contact', 'nav']) {
    const r = await fetch(from + '/api/' + kind, { headers: { Cookie: cookie } });
    if (!r.ok) { log.push(kind + '：读取失败 ' + r.status); continue; }
    const text = await r.text();
    await env.CONTENT.put('data:' + kind, text);
    const js = await fetch(from + '/assets/' + kind + '-data.js');
    if (js.ok) await env.CONTENT.put('js:' + kind, await js.text());
    for (const m of text.matchAll(/media\/([\w.-]+)/g)) media.add(m[1]);
    log.push(kind + '：完成');
  }
  for (const name of media) {
    const r = await fetch(from + '/media/' + name);
    if (!r.ok) { log.push('图片 ' + name + '：失败 ' + r.status); continue; }
    const buf = await r.arrayBuffer();
    if (buf.byteLength > 1024 * 1024) { log.push('图片 ' + name + '：超过 1MB，EdgeOne KV 放不下，跳过'); continue; }
    await env.CONTENT.put('media:' + name, buf, { metadata: { type: r.headers.get('Content-Type') || 'application/octet-stream' } });
    log.push('图片 ' + name + '：完成');
  }
  return new Response('搬家结果：\n' + log.join('\n') + '\n\n博客草稿没有搬（文章本身在 GitHub，不受影响）。', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
