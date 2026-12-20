#!/usr/bin/env node
/* build-blog.mjs v1.3 · v1.3 每篇加页面指纹 h（sw.js 预存、按需更新文章页）；v1.2 不再改 index.html；v1.1 共用 blog-md.js；文章页：右侧目录、进度球、AI 摘要、署名 He-TW · 把 content/posts/*.md 生成博客静态页面（不需要安装任何依赖）
   用法：node scripts/build-blog.mjs        （部署时 wrangler 会自动先跑一遍，见 wrangler.jsonc 的 build）
   输出：
     sample-v3/assets/blog-data.js   文章列表（博客栏目、时间轴用，不含正文）
     sample-v3/blog/<文章名>/index.html  每篇文章一个静态页面（访客打开不经过 Worker）
     sample-v3/blog/img/             文章里用到的图片（从 content/posts/img/ 复制）
   文章格式见 content/posts/README.md */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'content', 'posts');
const SITE = path.join(ROOT, 'sample-v3');
const OUT = path.join(SITE, 'blog');
// 封面显示范围：中心点 cover_pos + 放大倍数 cover_zoom（放大可以裁掉图片白边）
const coverStyle = (p) => (p.coverPos || p.coverZoom > 1) ? ` style="object-position:${p.coverPos || '50% 50%'}${p.coverZoom > 1 ? `;transform:scale(${p.coverZoom});transform-origin:${p.coverPos || '50% 50%'}` : ''}"` : '';
const CSS_V = '1.6', JS_V = '1.2';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* Markdown 转换和后台预览共用 sample-v3/assets/blog-md.js（预览 = 线上） */
const MD = createRequire(import.meta.url)(path.join(SITE, 'assets', 'blog-md.js'));
const { parseFront, imgSrc, count, plain } = MD;
const markdown = (md) => MD.render(md);
const AUTHOR = 'He-TW';

/* ---------- 读取文章 ---------- */
if (!fs.existsSync(SRC)) { console.log('content/posts 不存在，跳过博客生成'); process.exit(0); }
const posts = [];
for (const f of fs.readdirSync(SRC).filter((f) => f.endsWith('.md') && f.toLowerCase() !== 'readme.md').sort()) {
  const raw = fs.readFileSync(path.join(SRC, f), 'utf8');
  const [meta, md] = parseFront(raw);
  if (meta.draft === true) continue;
  const base = f.replace(/\.md$/, '');
  const slug = (meta.slug || base.replace(/^\d{4}-\d{2}-\d{2}-/, '')).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') || base;
  const date = String(meta.date || base.slice(0, 10));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { console.warn('跳过（日期格式应为 2026-12-20）：' + f); continue; }
  const tags = Array.isArray(meta.tags) ? meta.tags : meta.tags ? [meta.tags] : [];
  const { chars, mins } = count(md);
  posts.push({
    file: f, slug, title: meta.title || slug, date, category: meta.category || tags[0] || '随笔', tags,
    cover: meta.cover ? imgSrc(meta.cover) : '', coverPos: /^[\d.]+% [\d.]+%$/.test(meta.cover_pos || '') ? meta.cover_pos : '', coverZoom: Math.min(4, Math.max(1, +meta.cover_zoom || 1)),
    summary: meta.summary || plain(md).slice(0, 80) + '…', ai: meta.ai_summary || '', aiModel: meta.ai_model || '',
    chars, mins, md,
  });
}
posts.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.slug < b.slug ? 1 : -1));

/* ---------- 输出 ---------- */
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const IMG = path.join(SRC, 'img');
if (fs.existsSync(IMG)) fs.cpSync(IMG, path.join(OUT, 'img'), { recursive: true });

const ICON_GEAR = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.67 4.14a2.34 2.34 0 0 1 4.66 0 2.34 2.34 0 0 0 3.32 1.91 2.34 2.34 0 0 1 2.33 4.04 2.34 2.34 0 0 0 0 3.83 2.34 2.34 0 0 1-2.33 4.04 2.34 2.34 0 0 0-3.32 1.91 2.34 2.34 0 0 1-4.66 0 2.34 2.34 0 0 0-3.32-1.91 2.34 2.34 0 0 1-2.33-4.04 2.34 2.34 0 0 0 0-3.83A2.34 2.34 0 0 1 6.35 6.05a2.34 2.34 0 0 0 3.32-1.91"/><circle cx="12" cy="12" r="3"/></svg>';

posts.forEach((p, idx) => {
  const { html, toc, footnotes } = markdown(p.md);
  const newer = posts[idx - 1], older = posts[idx + 1];
  const tocHtml = toc.length
    ? '<nav class="bp-toc" aria-label="目录"><p class="bp-toc-h">TABLE OF CONTENTS</p><ol>' + toc.map((t) => '<li class="lv' + t.lv + '"><a href="#' + t.id + '">' + esc(t.t) + '</a></li>').join('') + '</ol></nav>'
    : '<nav class="bp-toc is-empty" aria-hidden="true"></nav>';
  const pn = '<nav class="bp-pn" aria-label="上一篇 / 下一篇">' +
    (older ? '<a href="/blog/' + older.slug + '/"><small>← 上一篇</small>' + esc(older.title) + '</a>' : '<span><small>← 上一篇</small>没有了，这是第一篇</span>') +
    (newer ? '<a class="r" href="/blog/' + newer.slug + '/"><small>下一篇 →</small>' + esc(newer.title) + '</a>' : '<span class="r"><small>下一篇 →</small>没有了，这是最新的</span>') + '</nav>';
  const ai = p.ai ? '<aside class="bp-ai" aria-label="AI 摘要"><p class="bp-ai-h"><em aria-hidden="true">✦</em>AI 摘要' + (p.aiModel ? '<small>' + esc(p.aiModel) + '</small>' : '') + '</p><p>' + esc(p.ai) + '</p></aside>' : '';
  const page = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${esc(p.title)} · 博客 · He-TW</title>
  <meta name="description" content="${esc(p.summary)}">
  <meta name="author" content="${AUTHOR}">
  <meta property="og:title" content="${esc(p.title)}">
  <meta property="og:description" content="${esc(p.summary)}">
  ${p.cover ? `<meta property="og:image" content="${esc(p.cover)}">` : ''}
  <meta name="theme-color" content="#1c1e1f">
  <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/assets/styles.css?v=3.2">
  <link rel="stylesheet" href="/assets/blog.css?v=${CSS_V}">
  <link rel="stylesheet" href="/assets/mobile.css?v=1.9">
</head>
<body class="is-post">
  <div class="site-background" aria-hidden="true"></div>
  <header class="site-header">
    <a class="brand" href="/">He-TW<span>.</span></a>
    <nav class="nav-capsule" aria-label="主导航">
      <a href="/">介绍</a><a href="/#nav">导航</a><a href="/#blog" aria-current="page">博客</a><a href="/#gallery">兴趣</a><a href="/#works">作品</a><a href="/#links">联系</a>
    </nav>
    <div class="header-end">
      <a class="header-note bp-back" href="/#blog">← 返回博客</a>
      <a class="header-gear" href="/admin/blog/" aria-label="设置" title="设置">${ICON_GEAR}</a>
    </div>
  </header>

  <main class="bp" data-slug="${p.slug}">
    <header class="bp-hero${p.cover ? '' : ' no-cover'}">
      ${p.cover ? `<img class="bp-hero-img" src="${esc(p.cover)}" alt="" decoding="async" fetchpriority="high"${coverStyle(p)}>` : ''}
      <div class="bp-hero-in">
        <p class="bp-kick"><a href="/#blog">${esc(p.category)}</a></p>
        <h1>${esc(p.title)}</h1>
        <p class="bp-meta"><span>${AUTHOR}</span><span><time datetime="${p.date}">${p.date}</time></span><span>约 ${p.chars.toLocaleString('en-US')} 字</span><span>${p.mins} 分钟</span></p>
      </div>
    </header>
    <div class="bp-body">
      <article class="bp-article">
        ${ai}
${html}
        ${footnotes}
        ${p.tags.length ? '<p class="bp-tags">' + p.tags.map((t) => '<span>#' + esc(t) + '</span>').join('') + '</p>' : ''}
        ${pn}
      </article>
      ${tocHtml}
    </div>
  </main>

  <button class="bp-ball" id="bp-ball" type="button" aria-label="回到顶部" title="回到顶部"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22"/><circle class="v" cx="24" cy="24" r="22"/></svg><span>0%</span></button>

  <footer class="bottom-band">
    <p class="band-signature">淡看云烟随风去，笑拥晨光自怡然</p>
    <p class="band-meta">© 2026 He-TW · 博客</p>
  </footer>
  <script src="/assets/blog-post.js?v=${JS_V}" defer></script>
</body>
</html>
`;
  fs.mkdirSync(path.join(OUT, p.slug), { recursive: true });
  fs.writeFileSync(path.join(OUT, p.slug, 'index.html'), page);
  p.h = crypto.createHash('sha1').update(page).digest('hex').slice(0, 8);
});

// h：文章页面指纹（v1.3）。页面有任何变化 h 就变，访客的本地缓存（sw.js）据此只更新这一篇
const list = posts.map(({ md, ...rest }) => rest);
const js = '/* 由 scripts/build-blog.mjs 自动生成，不要手改；改文章请编辑 content/posts/ */\nwindow.BLOG_DATA = ' + JSON.stringify({ posts: list }) + ';\n';
fs.writeFileSync(path.join(SITE, 'assets', 'blog-data.js'), js);
const ver = crypto.createHash('sha1').update(js).digest('hex').slice(0, 8);
// v1.2 起不再改 index.html（blog-data.js 由 _headers 设为 no-cache，靠 ETag 更新），本地发布后工作区只多出生成的文件
console.log('博客：生成 ' + posts.length + ' 篇文章（' + ver + '）');
