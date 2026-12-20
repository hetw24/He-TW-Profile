/* blog.js v1.0 · 博客栏目（#blog）：最新一篇大图 + 年 / 月时间轴；分类筛选、搜索
   数据来自 blog-data.js（部署时由 scripts/build-blog.mjs 从 content/posts/*.md 生成）；点文章 = 整页打开 /blog/文章名/ */
(() => {
  'use strict';
  const root = document.getElementById('bl');
  if (!root) return;
  const posts = ((window.BLOG_DATA || {}).posts || []).slice();
  const $ = (s) => root.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cats = $('#bl-cats'), q = $('#bl-q'), feat = $('#bl-feat'), tl = $('#bl-tl'), countEl = $('#bl-count');
  let cat = '', kw = '', showAll = false;
  const url = (p) => '/blog/' + p.slug + '/';
  const thumb = (p, cls) => p.cover
    ? '<img class="' + cls + '" src="' + esc(p.cover) + '" alt="" decoding="async">'
    : '<span class="bl-ph' + (cls === 'bl-feat-img' ? '' : ' sm') + '" aria-hidden="true">' + esc((p.title || '·').trim().charAt(0)) + '</span>';

  // 分类按钮
  const counts = {};
  posts.forEach((p) => { counts[p.category] = (counts[p.category] || 0) + 1; });
  const names = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  cats.innerHTML = '<button type="button" data-c="" aria-pressed="true">全部<small>' + posts.length + '</small></button>' +
    names.map((c) => '<button type="button" data-c="' + esc(c) + '" aria-pressed="false">' + esc(c) + '<small>' + counts[c] + '</small></button>').join('');
  cats.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    cat = b.dataset.c;
    cats.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    render();
  });
  let t = 0;
  q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { kw = q.value.trim().toLowerCase(); render(); }, 120); });

  function render() {
    const list = posts.filter((p) => (!cat || p.category === cat) &&
      (!kw || (p.title + ' ' + p.summary + ' ' + (p.tags || []).join(' ') + ' ' + p.category).toLowerCase().includes(kw)));
    countEl.textContent = '共 ' + list.length + ' 篇';
    if (!list.length) {
      feat.innerHTML = '';
      tl.innerHTML = '<p class="bl-empty">' + (posts.length ? '没有找到相关文章。' : '还没有文章。') + '</p>';
      return;
    }
    const f = list[0];
    feat.innerHTML = '<p class="bl-kick">最新 · ' + esc(f.category) + '</p><a class="bl-feat" href="' + url(f) + '">' + thumb(f, 'bl-feat-img') +
      '<h3>' + esc(f.title) + '</h3><p>' + esc(f.summary) + '</p><div class="bl-ft">' +
      (f.tags || []).map((x) => '<span class="bl-tag">' + esc(x) + '</span>').join('') +
      '<span>' + f.date + ' · ' + f.mins + ' 分钟</span><span class="bl-more">阅读全文 →</span></div></a>';
    // 时间轴：按年、月分组（包含最新一篇，红点标出）
    const years = [];
    list.forEach((p) => {
      const y = p.date.slice(0, 4), m = +p.date.slice(5, 7);
      let Y = years[years.length - 1];
      if (!Y || Y.y !== y) years.push(Y = { y, months: [] });
      let M = Y.months[Y.months.length - 1];
      if (!M || M.m !== m) Y.months.push(M = { m, items: [] });
      M.items.push(p);
    });
    const KEEP = 2;    // 默认显示最近两年，更早的点按钮展开（文章列表本身已经在页面里，不额外请求）
    tl.innerHTML = years.map((Y, i) => '<div class="bl-yr' + (i === 0 ? ' is-cur' : '') + '"' + (!showAll && i >= KEEP ? ' hidden' : '') + '><h4>' + Y.y + '</h4><div class="bl-ln">' +
      Y.months.map((M) => '<p class="bl-mon">' + M.m + ' 月</p>' + M.items.map((p) =>
        '<a class="bl-e' + (p === posts[0] ? ' is-new' : '') + '" href="' + url(p) + '"><span class="bl-d">' + p.date.slice(5) + '</span><div><h5>' + esc(p.title) +
        '</h5><small><b>' + esc(p.category) + '</b>' + p.mins + ' 分钟</small></div>' + thumb(p, '') + '</a>').join('')).join('') +
      '</div></div>').join('') +
      (!showAll && years.length > KEEP ? '<button type="button" class="bl-older" id="bl-older">展开更早的 ' + (years.length - KEEP) + ' 年 ↓</button>' : '');
    const ob = document.getElementById('bl-older');
    if (ob) ob.addEventListener('click', () => { showAll = true; render(); });
  }
  render();

  // 键盘：在博客栏目按 / 聚焦搜索
  document.addEventListener('keydown', (e) => {
    if (document.body.dataset.page !== 'blog' || e.key !== '/' || e.ctrlKey || e.metaKey) return;
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    e.preventDefault(); q.focus();
  });
})();
