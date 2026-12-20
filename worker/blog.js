/**
 * 博客后台接口（/api/blog/*，都要先登录）· v1.0
 *   文章存在 GitHub 仓库 content/posts/（发布 = 提交一次，Cloudflare 自动重新部署，约 1–2 分钟上线）
 *   草稿存 KV（仓库是公开的，草稿不进仓库）
 *
 * 需要的设置（Cloudflare → Worker → Settings → Variables and Secrets）：
 *   GITHUB_TOKEN       Secret · GitHub 细粒度 Token，只给这个仓库「Contents: Read and write」
 *   GITHUB_REPO        文本 · 仓库，例如 FiberHe/home
 *   GITHUB_BRANCH      文本 · 可不填，默认 main
 */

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
      if (!cfg.token || !cfg.repo) return json({ error: '还没设置 GITHUB_TOKEN / GITHUB_REPO，见 Deploys.md' }, 400);
      const { file, content, sha, oldFile, oldSha, draftId } = body;
      if (!FILE_RE.test(file || '')) return json({ error: '文件名不对（日期-英文地址.md）' }, 400);
      if (typeof content !== 'string' || content.length > MAX_POST) return json({ error: '文章内容不对或太长' }, 400);
      const put = await gh(cfg, 'PUT', '/contents/' + DIR + '/' + file, {
        message: (sha ? '博客：更新 ' : '博客：发布 ') + file, content: b64encode(content), branch: cfg.branch, ...(sha ? { sha } : {}),
      });
      const pj = await put.json().catch(() => ({}));
      if (!put.ok) return json({ error: put.status === 409 || put.status === 422 ? '仓库里的这篇已经被改过，请刷新后再发布' : '发布失败（' + put.status + '）' }, 502);
      if (oldFile && oldFile !== file && FILE_RE.test(oldFile) && oldSha) {
        await gh(cfg, 'DELETE', '/contents/' + DIR + '/' + oldFile, { message: '博客：改名 ' + oldFile + ' → ' + file, sha: oldSha, branch: cfg.branch });
      }
      if (draftId) await env.CONTENT.delete('blogdraft:' + cleanId(draftId));
      return json({ ok: true, file, sha: pj.content && pj.content.sha });
    }

    case 'delete': {
      const { file, sha } = body;
      if (!FILE_RE.test(file || '') || !sha) return json({ error: '参数不对' }, 400);
      const r = await gh(cfg, 'DELETE', '/contents/' + DIR + '/' + file, { message: '博客：删除 ' + file, sha, branch: cfg.branch });
      if (!r.ok) return json({ error: '删除失败（' + r.status + '）' }, 502);
      return json({ ok: true });
    }

    case 'image': {
      if (!cfg.token || !cfg.repo) return json({ error: '还没设置 GITHUB_TOKEN / GITHUB_REPO' }, 400);
      const name = String(body.name || '').toLowerCase();
      if (!IMG_RE.test(name)) return json({ error: '图片名不对' }, 400);
      const data = String(body.data || '').replace(/^data:[^,]+,/, '');
      if (!data || data.length > MAX_IMG * 1.37) return json({ error: '图片太大（压缩后不超过 4MB）' }, 413);
      const r = await gh(cfg, 'PUT', '/contents/' + DIR + '/img/' + name, { message: '博客：上传图片 ' + name, content: data, branch: cfg.branch });
      if (!r.ok && r.status !== 422) return json({ error: '上传失败（' + r.status + '）' }, 502);
      return json({ ok: true, path: 'img/' + name });
    }

    case 'drafts': {
      const list = await env.CONTENT.list({ prefix: 'blogdraft:' });
      const drafts = list.keys.map((k) => Object.assign({ id: k.name.slice(10) }, k.metadata || {}));
      drafts.sort((a, b) => ((a.updated || '') < (b.updated || '') ? 1 : -1));
      return json({ drafts }, 200, { 'Cache-Control': 'no-store' });
    }
    case 'draft': {
      if (method === 'GET') {
        const v = await env.CONTENT.get('blogdraft:' + cleanId(q.get('id')));
        return v == null ? json({ error: '草稿不存在' }, 404) : json(JSON.parse(v), 200, { 'Cache-Control': 'no-store' });
      }
      const id = cleanId(body.id) || Date.now().toString(36);
      if (typeof body.content !== 'string' || body.content.length > MAX_POST) return json({ error: '内容太长' }, 400);
      const updated = new Date().toISOString();
      const rec = { id, content: body.content, file: body.file || '', sha: body.sha || '', updated };
      await env.CONTENT.put('blogdraft:' + id, JSON.stringify(rec), { metadata: { title: String(body.title || '').slice(0, 80), updated, file: rec.file } });
      return json({ ok: true, id, updated });
    }
    case 'draft-delete':
      await env.CONTENT.delete('blogdraft:' + cleanId(body.id));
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
