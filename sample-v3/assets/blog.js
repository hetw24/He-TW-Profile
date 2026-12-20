/* blog.js v1.3 · v1.3 时间轴去掉滚动条，滚轮一次只换一篇；v1.1 左边大图、红点跟随当前文章；博客栏目（#blog）：最新一篇大图 + 年 / 月时间轴；分类筛选、搜索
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
  // 封面显示范围（中心点 + 放大）：图片包一层 .bl-cw 裁掉放大的部分
  const cst = (p) => { const pos = p.coverPos || '50% 50%', z = +p.coverZoom || 1; return ' style="object-position:' + pos + (z > 1 ? ';transform:scale(' + z + ');transform-origin:' + pos : '') + '"'; };
  const thumb = (p, cls) => p.cover
    ? '<span class="bl-cw' + (cls ? ' ' + cls : ' bl-cw-s') + '"><img src="' + esc(p.cover) + '" alt="" decoding="async"' + cst(p) + '></span>'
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
    cur = list; active = -1;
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
        '<a class="bl-e" data-i="' + list.indexOf(p) + '" href="' + url(p) + '"><span class="bl-d">' + p.date.slice(5) + '</span><div><h5>' + esc(p.title) +
        '</h5><small><b>' + esc(p.category) + '</b>' + p.mins + ' 分钟</small></div>' + thumb(p, '') + '</a>').join('')).join('') +
      '</div></div>').join('') +
      (!showAll && years.length > KEEP ? '<button type="button" class="bl-older" id="bl-older">展开更早的 ' + (years.length - KEEP) + ' 年 ↓</button>' : '');
    const ob = document.getElementById('bl-older');
    if (ob) ob.addEventListener('click', () => { showAll = true; render(); });
    tl.scrollTop = 0;
    pick(0);
  }

  // 左边大图 = 当前选中的那篇（默认最新一篇）
  let cur = [], active = -1;
  function pick(i) {
    if (i === active || !cur[i]) return;
    active = i;
    const f = cur[i];
    feat.innerHTML = '<p class="bl-kick">' + (f === posts[0] ? '最新 · ' : '') + esc(f.category) + '</p><a class="bl-feat" href="' + url(f) + '">' + thumb(f, 'bl-feat-img') +
      '<h3>' + esc(f.title) + '</h3><p>' + esc(f.summary) + '</p><div class="bl-ft">' +
      (f.tags || []).map((x) => '<span class="bl-tag">' + esc(x) + '</span>').join('') +
      '<span>' + f.date + ' · ' + f.mins + ' 分钟</span><span class="bl-more">阅读全文 →</span></div></a>';
    tl.querySelectorAll('.bl-e.is-on').forEach((x) => x.classList.remove('is-on'));
    queueMicrotask(setEdge);
    const e = tl.querySelector('.bl-e[data-i="' + i + '"]');
    if (e) {
      e.classList.add('is-on');
      tl.querySelectorAll('.bl-yr.is-cur').forEach((x) => x.classList.remove('is-cur'));
      const y = e.closest('.bl-yr'); if (y) y.classList.add('is-cur');
    }
  }
  // 电脑端一屏：时间轴没有滚动条，滚轮一下 = 换一篇（左边大图和红点跟着走）；到第一篇 / 最后一篇再滚 = 交给 app.js 切栏目
  const desk = () => matchMedia('(min-width: 981px)').matches;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ents = () => [...tl.querySelectorAll('.bl-e')].filter((e) => !e.closest('.bl-yr[hidden]'));
  function setEdge() {
    const es = ents(), k = es.findIndex((e) => +e.dataset.i === active);
    const more = !!document.getElementById('bl-older');
    tl.dataset.up = k > 0 ? '1' : ''; tl.dataset.down = (k >= 0 && k < es.length - 1) || more ? '1' : '';
  }
  function step(dir) {
    let es = ents(), k = es.findIndex((e) => +e.dataset.i === active) + dir;
    if (k >= es.length && document.getElementById('bl-older')) { const a = active; showAll = true; render(); pick(a); es = ents(); k = es.findIndex((e) => +e.dataset.i === a) + 1; }
    if (k < 0 || k >= es.length) return false;
    const e = es[k];
    pick(+e.dataset.i);
    const r = tl.getBoundingClientRect(), b = e.getBoundingClientRect();
    tl.scrollTo({ top: tl.scrollTop + (b.top - r.top) - (tl.clientHeight - b.height) / 2, behavior: reduce ? 'auto' : 'smooth' });
    return true;
  }
  let lockUntil = 0, quietT = 0, locked = false;
  tl.addEventListener('wheel', (e) => {
    if (!desk() || e.ctrlKey) return;
    const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (!d) return;
    const dir = d > 0 ? 1 : -1;
    const k = ents().findIndex((x) => +x.dataset.i === active);
    const can = dir > 0 ? tl.dataset.down === '1' : tl.dataset.up === '1';
    if (!can && !locked) return;               // 到头了：不拦，让 app.js 切栏目
    e.preventDefault();
    // 一次滚动（含触控板惯性）只换一篇：换完后等滚轮停 160ms 才接受下一次
    clearTimeout(quietT); quietT = setTimeout(() => { locked = false; }, 160);
    if (locked || performance.now() < lockUntil) return;
    if (k >= -1 && step(dir)) { locked = true; lockUntil = performance.now() + 120; }
  }, { passive: false });
  render();  render();

  // 键盘：在博客栏目按 / 聚焦搜索
  document.addEventListener('keydown', (e) => {
    if (document.body.dataset.page !== 'blog' || e.key !== '/' || e.ctrlKey || e.metaKey) return;
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    e.preventDefault(); q.focus();
  });
})();
