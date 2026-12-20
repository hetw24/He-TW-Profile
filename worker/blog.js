/**
 * 博客后台接口（/api/blog/*，都要先登录）· v1.3
 *   v1.3：发布改用一次提交（Git Data API）；可以把多份草稿「一起发布」= 一次提交、只部署一次；上传的图片先存 KV，发布时跟文章一起提交
 *   文章存在 GitHub 仓库 content/posts/（发布 = 提交一次，Cloudflare 自动重新部署，约 1–2 分钟上线）
 *   草稿存 KV（仓库是公开的，草稿不进仓库）
 *
 * 需要的设置（Cloudflare → Worker → Settings → Variables and Secrets）：
 *   GITHUB_TOKEN       Secret · GitHub 细粒度 Token，只给这个仓库「Contents: Read and write」
 *   GITHUB_REPO        文本 · 仓库，例如 FiberHe/home
 *   GITHUB_BRANCH      文本 · 可不填，默认 main
 */

import MD from '../sample-v3/assets/blog-md.js';

const DIR = 'content/posts';
const MAX_POST = 1024 * 1024;          // 单篇文章 1MB
const MAX_IMG = 4 * 1024 * 1024;       // 单张图片（压缩后）4MB
const FILE_RE = /^\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]{0,80}\.md$/;
const IMG_RE = /^[a-z0-9][a-z0-9._-]{0,80}\.(webp|png|jpe?g|gif|svg)$/i;

export async function blogApi(request, env, sub, h) {
  const { json } = h;
  const method = request.method;
  if (method === 'POST') {
    if (!h.sameOrigin(request)) return json({ error: '只允许本站后台访问' }, 403);
    const len = Number(request.headers.get('Content-Length') || 0);
    if (len > MAX_IMG * 1.4 + 4096) return json({ error: '提交内容太大' }, 413);
  }
  const cfg = config(env);
  const body = method === 'POST' ? await request.json().catch(() => null) : null;
  if (method === 'POST' && !body) return json({ error: '格式不对' }, 400);
  const q = new URL(request.url).searchParams;

  switch (sub) {
    case 'config':
      return json({ github: !!cfg.token && !!cfg.repo, repo: cfg.repo, branch: cfg.branch,
        raw: cfg.repo ? 'https://raw.githubusercontent.com/' + cfg.repo + '/' + cfg.branch + '/' + DIR + '/' : '' });

    case 'posts': {
      // 已上线的列表来自部署出来的 blog-data.js（不额外读 GitHub 每篇文件）；再列一次仓库目录，找出「已提交、还在部署」的
      const live = await liveList(request, env);
      let files = [];
      if (cfg.token && cfg.repo) {
        const r = await gh(cfg, 'GET', '/contents/' + DIR + '?ref=' + encodeURIComponent(cfg.branch));
        if (r.ok) files = (await r.json()).filter((f) => f.type === 'file' && FILE_RE.test(f.name)).map((f) => ({ file: f.name, sha: f.sha }));
      }
      const byFile = new Map(live.map((p) => [p.file, p]));
      const posts = files.length
        ? files.map((f) => Object.assign({ file: f.file, sha: f.sha, pending: !byFile.has(f.file) }, byFile.get(f.file) || { title: f.file, date: f.file.slice(0, 10) }))
        : live.map((p) => Object.assign({ pending: false }, p));
      posts.sort((a, b) => (a.date < b.date ? 1 : -1));
      return json({ posts }, 200, { 'Cache-Control': 'no-store' });
    }

    case 'post': {
      const file = q.get('file') || '';
      if (!FILE_RE.test(file)) return json({ error: '文件名不对' }, 400);
      if (!cfg.token) return json({ error: '还没设置 GITHUB_TOKEN' }, 400);
      const r = await gh(cfg, 'GET', '/contents/' + DIR + '/' + file + '?ref=' + encodeURIComponent(cfg.branch));
      if (!r.ok) return json({ error: '读取失败（' + r.status + '）' }, 502);
      const j = await r.json();
      return json({ file, sha: j.sha, content: b64decode(j.content || '') }, 200, { 'Cache-Control': 'no-store' });
    }

    case 'publish': {
      // 只发布这一篇（也是一次提交）
      if (!cfg.token || !cfg.repo) return json({ error: '还没设置 GITHUB_TOKEN / GITHUB_REPO，见 Deploys.md' }, 400);
      const { file, content, oldFile, draftId } = body;
      if (!FILE_RE.test(file || '')) return json({ error: '文件名不对（日期-英文地址.md）' }, 400);
      if (typeof content !== 'string' || content.length > MAX_POST) return json({ error: '文章内容不对或太长' }, 400);
      try {
        const r = await publishItems(env, cfg, [{ file, content, oldFile: oldFile && oldFile !== file && FILE_RE.test(oldFile) ? oldFile : '' }]);
        if (draftId) await dropDraft(env, cleanId(draftId));
        return json({ ok: true, file, sha: r.shas[file] || '' });
      } catch (e) { return json({ error: e.message || '发布失败' }, 502); }
    }

    case 'publish-batch': {
      // 一起发布：把选中的草稿（新文章 + 修改）合成一次提交，Cloudflare 只部署一次
      if (!cfg.token || !cfg.repo) return json({ error: '还没设置 GITHUB_TOKEN / GITHUB_REPO，见 Deploys.md' }, 400);
      const all = await draftIndex(env);
      const ids = Array.isArray(body.ids) && body.ids.length ? body.ids.map(cleanId) : all.map((d) => d.id);
      const items = [], skipped = [], used = new Set();
      for (const id of ids) {
        const v = await env.CONTENT.get('blogdraft:' + id);
        if (!v) continue;
        const d = JSON.parse(v);
        const r = draftToItem(d);
        if (r.error) { skipped.push({ id, title: r.title, reason: r.error }); continue; }
        if (used.has(r.file)) { skipped.push({ id, title: r.title, reason: '和另一份草稿的文件名重复' }); continue; }
        used.add(r.file);
        items.push(Object.assign(r, { id }));
      }
      if (!items.length) return json({ ok: true, published: [], skipped });
      try {
        await publishItems(env, cfg, items);
        for (const it of items) await dropDraft(env, it.id);
        return json({ ok: true, published: items.map((it) => ({ file: it.file, title: it.title })), skipped });
      } catch (e) { return json({ error: e.message || '发布失败', skipped }, 502); }
    }

    case 'img': {
      // 还没发布的图片（存在 KV）；已经在仓库里的跳到 GitHub 原图
      const name = String(q.get('name') || '').toLowerCase();
      if (!IMG_RE.test(name)) return new Response('', { status: 404 });
      const v = await env.CONTENT.get('blogimg:' + name);
      if (v) {
        const bin = atob(v); const u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        return new Response(u8, { headers: { 'Content-Type': mime(name), 'Cache-Control': 'private, max-age=300' } });
      }
      if (!cfg.repo) return new Response('', { status: 404 });
      return Response.redirect('https://raw.githubusercontent.com/' + cfg.repo + '/' + cfg.branch + '/' + DIR + '/img/' + name, 302);
    }

    case 'delete': {
      const { file, sha } = body;
      if (!FILE_RE.test(file || '') || !sha) return json({ error: '参数不对' }, 400);
      const r = await gh(cfg, 'DELETE', '/contents/' + DIR + '/' + file, { message: '博客：删除 ' + file, sha, branch: cfg.branch });
      if (!r.ok) return json({ error: '删除失败（' + r.status + '）' }, 502);
      return json({ ok: true });
    }

    case 'image': {
      // v1.3：先存 KV，不马上提交（每次提交都会触发一次部署）；发布引用它的文章时一起提交
      const name = String(body.name || '').toLowerCase();
      if (!IMG_RE.test(name)) return json({ error: '图片名不对' }, 400);
      const data = String(body.data || '').replace(/^data:[^,]+,/, '');
      if (!data || data.length > MAX_IMG * 1.37) return json({ error: '图片太大（压缩后不超过 4MB）' }, 413);
      await env.CONTENT.put('blogimg:' + name, data, { expirationTtl: 60 * 60 * 24 * 90 });
      return json({ ok: true, path: 'img/' + name, pending: true });
    }

    case 'drafts': {
      const drafts = (await draftIndex(env)).slice();
      drafts.sort((a, b) => ((a.updated || '') < (b.updated || '') ? 1 : -1));
      return json({ drafts }, 200, { 'Cache-Control': 'no-store' });
    }
    case 'draft': {
      if (method === 'GET') {
        const v = await env.CONTENT.get('blogdraft:' + cleanId(q.get('id')));
        return v == null ? json({ error: '草稿不存在' }, 404) : json(JSON.parse(v), 200, { 'Cache-Control': 'no-store' });
      }
      const id = cleanId(body.id) || (Date.now().toString(36) + Math.random().toString(36).slice(2, 6));   // 加随机尾巴：一次存多篇时不会撞 id
      if (typeof body.content !== 'string' || body.content.length > MAX_POST) return json({ error: '内容太长' }, 400);
      const updated = new Date().toISOString();
      const rec = { id, content: body.content, file: body.file || '', sha: body.sha || '', updated };
      const meta = { title: String(body.title || '').slice(0, 80), updated, file: rec.file };
      await env.CONTENT.put('blogdraft:' + id, JSON.stringify(rec), { metadata: meta });
      const idx = (await draftIndex(env)).filter((d) => d.id !== id);
      idx.push(Object.assign({ id }, meta));
      await env.CONTENT.put(DRAFT_INDEX, JSON.stringify(idx));
      return json({ ok: true, id, updated });
    }
    case 'draft-delete':
      await dropDraft(env, cleanId(body.id));
      return json({ ok: true });

    case 'meta': {
      // 链接卡片：读网页的标题和简介
      let u;
      try { u = new URL(q.get('url') || ''); } catch (e) { return json({ error: '网址不对' }, 400); }
      if (!/^https?:$/.test(u.protocol)) return json({ error: '网址不对' }, 400);
      try {
        const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
        const r = await fetch(u.href, { signal: ctl.signal, redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (compatible; He-TW-card/1.0)', Accept: 'text/html' } });
        clearTimeout(t);
        const html = (await r.text()).slice(0, 300000);
        return json(pageMeta(html, u));
      } catch (e) { return json({ title: u.hostname, desc: '' }); }
    }
  }
  return json({ error: 'not found' }, 404);
}

/* ---------- 草稿目录（v1.2）----------
   KV 的 list() 要等最多约 60 秒才同步（删掉最后一份草稿后列表里还在），
   所以另存一份目录 blogdrafts-index，读写同一个键，改完马上就能看到。 */
const DRAFT_INDEX = 'blogdrafts-index';
async function draftIndex(env) {
  const v = await env.CONTENT.get(DRAFT_INDEX);
  if (v != null) { try { return JSON.parse(v); } catch (e) { /* 坏了就重建 */ } }
  const list = await env.CONTENT.list({ prefix: 'blogdraft:' });
  const idx = list.keys.map((k) => Object.assign({ id: k.name.slice(10) }, k.metadata || {}));
  await env.CONTENT.put(DRAFT_INDEX, JSON.stringify(idx));
  return idx;
}
async function dropDraft(env, id) {
  await env.CONTENT.delete('blogdraft:' + id);
  const idx = await draftIndex(env);
  await env.CONTENT.put(DRAFT_INDEX, JSON.stringify(idx.filter((d) => d.id !== id)));
}

/* ---------- 发布：一次提交（v1.3） ---------- */
function draftToItem(d) {
  const [meta, body] = MD.parseFront(d.content || '');
  const title = String(meta.title || '').trim();
  if (!title) return { error: '没有标题', title: '（无标题）' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(meta.date || ''))) return { error: '日期不对', title };
  let slug = String(meta.slug || '');
  if (!slug && d.file) slug = d.file.replace(/^\d{4}-\d{2}-\d{2}-|\.md$/g, '');
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) return { error: '缺少英文地址', title };
  if (!String(body).trim()) return { error: '正文是空的', title };
  const file = meta.date + '-' + slug + '.md';
  if (!FILE_RE.test(file)) return { error: '文件名不对', title };
  return { file, title, content: d.content, oldFile: d.file && d.file !== file && FILE_RE.test(d.file) ? d.file : '' };
}
async function publishItems(env, cfg, items) {
  const changes = [];
  const imgs = new Set();
  for (const it of items) {
    changes.push({ path: DIR + '/' + it.file, b64: b64encode(it.content) });
    if (it.oldFile) changes.push({ path: DIR + '/' + it.oldFile, del: true });
    for (const m of it.content.matchAll(/(?:^|[("'\s])img\/([a-z0-9][a-z0-9._-]{0,80}\.(?:webp|png|jpe?g|gif|svg))/gi)) imgs.add(m[1].toLowerCase());
  }
  const pendingImgs = [];
  for (const name of imgs) {
    const v = await env.CONTENT.get('blogimg:' + name);
    if (v) { changes.push({ path: DIR + '/img/' + name, b64: v }); pendingImgs.push(name); }
  }
  const names = items.map((it) => it.file);
  const msg = items.length === 1 ? (items[0].oldFile || items[0].isUpdate ? '博客：更新 ' : '博客：发布 ') + names[0] : '博客：一起发布 ' + items.length + ' 篇（' + names.join('、') + '）';
  const shas = await commitFiles(cfg, changes, msg);
  for (const n of pendingImgs) await env.CONTENT.delete('blogimg:' + n);
  return { shas };
}
async function ghj(cfg, method, p, body) {
  const r = await gh(cfg, method, p, body);
  if (!r.ok) throw new Error('GitHub 返回 ' + r.status + (r.status === 401 || r.status === 403 ? '（Token 权限不够或过期）' : r.status === 409 || r.status === 422 ? '（仓库刚被改过，再试一次）' : ''));
  return r.json();
}
async function commitFiles(cfg, changes, message) {
  const ref = await ghj(cfg, 'GET', '/git/ref/heads/' + encodeURIComponent(cfg.branch));
  const base = ref.object.sha;
  const cm = await ghj(cfg, 'GET', '/git/commits/' + base);
  const tree = [], shas = {};
  for (const c of changes) {
    if (c.del) { tree.push({ path: c.path, mode: '100644', type: 'blob', sha: null }); continue; }
    const b = await ghj(cfg, 'POST', '/git/blobs', { content: c.b64, encoding: 'base64' });
    tree.push({ path: c.path, mode: '100644', type: 'blob', sha: b.sha });
    shas[c.path.slice(DIR.length + 1)] = b.sha;
  }
  const t = await ghj(cfg, 'POST', '/git/trees', { base_tree: cm.tree.sha, tree });
  const nc = await ghj(cfg, 'POST', '/git/commits', { message, tree: t.sha, parents: [base] });
  await ghj(cfg, 'PATCH', '/git/refs/heads/' + encodeURIComponent(cfg.branch), { sha: nc.sha });
  return shas;
}
const mime = (n) => ({ webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml' }[n.split('.').pop()] || 'application/octet-stream');

/* ---------- 工具 ---------- */
function config(env) {
  return { token: env.GITHUB_TOKEN || '', repo: String(env.GITHUB_REPO || '').trim().replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, ''), branch: env.GITHUB_BRANCH || 'main' };
}
function gh(cfg, method, p, body) {
  return fetch('https://api.github.com/repos/' + cfg.repo + p, {
    method,
    headers: { Authorization: 'Bearer ' + cfg.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'he-tw-blog', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
}
async function liveList(request, env) {
  try {
    const r = await env.ASSETS.fetch(new Request(new URL('/assets/blog-data.js', request.url)));
    const t = await r.text();
    const j = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
    return (j.posts || []).map((p) => ({ file: p.file, slug: p.slug, title: p.title, date: p.date, category: p.category }));
  } catch (e) { return []; }
}
const cleanId = (v) => String(v || '').replace(/[^a-z0-9]/gi, '').slice(0, 24);
function b64encode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function b64decode(b64) {
  const bin = atob(b64.replace(/\s/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}
function pageMeta(html, u) {
  const pick = (re) => { const m = re.exec(html); return m ? decode(m[1]).trim() : ''; };
  const meta = (name) => pick(new RegExp('<meta[^>]+(?:property|name)=["\']' + name + '["\'][^>]*content=["\']([^"\']*)', 'i')) ||
    pick(new RegExp('<meta[^>]+content=["\']([^"\']*)["\'][^>]*(?:property|name)=["\']' + name + '["\']', 'i'));
  const title = meta('og:title') || pick(/<title[^>]*>([^<]*)<\/title>/i) || u.hostname;
  const desc = meta('og:description') || meta('description');
  return { title: title.slice(0, 120), desc: desc.slice(0, 240) };
}
function decode(s) {
  return s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/\s+/g, ' ');
}
