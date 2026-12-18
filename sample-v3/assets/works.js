/* 作品页 v1.0：一次滑动 = 翻一个作品
   - 滚轮 / 触控板 / 触摸滑动 / 方向键 / PageUp·PageDown：每个手势只翻一页，惯性滚动被吞掉，不会连翻
   - 监听整个窗口：鼠标在顶栏 / 底栏上滑动也能翻页（v1.1）
  - 非整屏页面里，翻到头再滑：交还给浏览器正常滚动
   - 动画只有 .wk-track 的 transform（CSS transition），JS 只在翻页时改一次 --i 和几个 class
   - 点左侧索引 / 预览卡：直接跳到对应作品 */
(() => {
  const section = document.querySelector('.wk');
  if (!section) return;

  /* v1.3：内容来自 assets/works-data.js（本地后台 /admin/ 生成）。没有数据时保留页面里写死的内容 */
  const MAX = 12;
  const data = window.WORKS_DATA && Array.isArray(window.WORKS_DATA.items) ? window.WORKS_DATA.items.slice(0, MAX) : null;
  if (data && data.length) {
    const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const P = (n) => String(n).padStart(2, '0');
    const n = data.length;
    const base = section.dataset.base != null ? section.dataset.base : '../';
    const num = (v) => (Number.isFinite(+v) ? Math.max(0, Math.min(100, +v)) : 50);
    const pos = (w) => {
      const p = num(w.fx == null ? 50 : w.fx) + '% ' + num(w.fy == null ? 50 : w.fy) + '%';
      const z = Number.isFinite(+w.fz) && w.fz != null ? Math.max(100, Math.min(250, +w.fz)) / 100 : 1.15;
      return p + ';transform-origin:' + p + ';--z:' + z;
    };
    const img = (w) => (w.image ? base + String(w.image).replace(/^\/+/, '') : '');
    const card = (k) => {
      const w = data[k];
      const cap = String(w.sub || '').replace(/\s+—\s+/g, ' · ');
      const src = img(w);
      return '<button class="wk-card' + (src ? ' has-img' : '') + '" type="button" data-go="' + k + '" aria-label="查看项目 ' + esc(w.title) + '">' +
        (src ? '<img class="wk-card-img" style="object-position:' + pos(w) + '" src="' + esc(src) + '" alt="" decoding="async">' : '') +
        '<span class="wk-card-bar" aria-hidden="true"><i></i><i></i><i></i></span>' +
        (src ? '' : '<span class="wk-card-kanji" aria-hidden="true">' + esc(w.kanji || String(w.title || '').charAt(0)) + '</span>') +
        '<span class="wk-card-caption"><strong>' + esc(w.title) + '</strong><span>' + esc(cap) + '</span></span></button>';
    };
    const slidesHtml = data.map((w, i) => {
      const others = [];
      for (let s = 1; s <= Math.min(2, n - 1); s++) others.push(card((i + s) % n));
      const link = w.link ? '<a class="wk-more" href="' + esc(w.link) + '" target="_blank" rel="noopener">查看项目 <span aria-hidden="true">↗</span></a>' : '';
      return '<article class="wk-slide" data-index="' + i + '" aria-label="' + P(i + 1) + ' / ' + P(n) + ' ' + esc(w.title) + '">' +
        '<div class="wk-text"><p class="wk-count"><b>' + P(i + 1) + '</b> / ' + P(n) + '</p>' +
        '<h2>' + esc(w.title) + '</h2>' + (w.sub ? '<p class="wk-sub">' + esc(w.sub) + '</p>' : '') +
        (w.desc ? '<p class="wk-desc">' + esc(w.desc) + '</p>' : '') + link + '</div>' +
        (others.length ? '<div class="wk-cards" aria-label="其他项目">' + others.join('') + '</div>' : '') + '</article>';
    }).join('');
    const track = section.querySelector('.wk-track');
    const ol = section.querySelector('.wk-index ol');
    const dashBox = section.querySelector('.wk-dashes');
    if (track) track.innerHTML = slidesHtml;
    if (ol) ol.innerHTML = data.map((w, i) => '<li><button type="button" data-go="' + i + '"><span>' + P(i + 1) + '</span>' + esc(w.title) + '</button></li>').join('');
    if (dashBox) dashBox.innerHTML = '<i></i>'.repeat(n);
    section.style.setProperty('--n', n);

    // 背景：当前作品的图片模糊铺满（有图才显示，用到时才下载）
    const sticky = section.querySelector('.wk-sticky');
    if (sticky && data.some((w) => w.image)) {
      const bg = document.createElement('div');
      bg.className = 'wk-bg';
      bg.setAttribute('aria-hidden', 'true');
      bg.innerHTML = data.map((w) => (img(w) ? '<img alt="" decoding="async" style="object-position:' + pos(w) + '" data-src="' + esc(img(w)) + '">' : '<i></i>')).join('');
      sticky.insertBefore(bg, sticky.firstChild);
    }
  }

  const slides = Array.from(section.querySelectorAll('.wk-slide'));
  const indexItems = Array.from(section.querySelectorAll('.wk-index li'));
  const dashes = Array.from(section.querySelectorAll('.wk-dashes i'));
  const bgLayers = Array.from(section.querySelectorAll('.wk-bg > *'));
  const footCount = section.querySelector('.wk-foot-count');
  const header = document.querySelector('.site-header');
  const total = slides.length;
  const pad = (n) => String(n).padStart(2, '0');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  let current = -1;

  function setIndex(i) {
    i = Math.max(0, Math.min(total - 1, i));
    if (i === current) return false;
    current = i;
    section.style.setProperty('--i', i);
    slides.forEach((slide, k) => {
      slide.classList.toggle('is-active', k === i);
      slide.classList.toggle('is-before', k < i);
      slide.classList.toggle('is-after', k > i);
      slide.inert = k !== i;
    });
    indexItems.forEach((item, k) => item.classList.toggle('is-active', k === i));
    dashes.forEach((dash, k) => dash.classList.toggle('is-active', k === i));
    bgLayers.forEach((el, k) => {
      const near = k === i || k === (i + 1) % total;
      if (near && el.dataset && el.dataset.src) { el.src = el.dataset.src; el.removeAttribute('data-src'); }
      el.classList.toggle('is-on', k === i);
    });
    if (footCount) footCount.textContent = pad(i + 1) + ' / ' + pad(total);
    return true;
  }

  // 作品区占满视口时才接管滑动；滚到页脚附近就让浏览器正常滚
  const paged = true;   // v2.0 单页：作品栏目始终是整屏
  const mine = () => !document.body.dataset.page || document.body.dataset.page === 'works';
  function engaged() {
    if (!mine()) return false;          // 其它栏目显示时不拦截
    if (paged) return true;            // 整屏页面：任何位置的滑动都用来翻作品
    const r = section.getBoundingClientRect();
    const top = header ? header.offsetHeight : 0;
    return r.top <= top + 24 && r.bottom >= window.innerHeight - 24;
  }
  // 这个方向还能翻吗（不能就交给页面滚动）
  const canStep = (dir) => (dir > 0 ? current < total - 1 : current > 0);

  // 翻页节流：翻一页后锁住，等动画走完 且 本次手势的惯性停下来（或明显换了一次新手势）才解锁
  const LOCK_MS = reduce.matches ? 250 : 650;
  let lockedAt = -1e9;
  let lastWheel = 0;
  let lastMag = 0;
  let acc = 0;
  let used = false;   // 这次手势已经翻过一页了

  function step(dir) {
    if (!setIndex(current + dir)) return false;
    lockedAt = performance.now();
    acc = 0;
    used = true;
    return true;
  }

  window.addEventListener('wheel', (e) => {
    const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (!d) return;
    const dir = d > 0 ? 1 : -1;
    if (!engaged() || !canStep(dir)) { acc = 0; return; }
    e.preventDefault();
    const now = performance.now();
    const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? window.innerHeight : 1;
    const mag = Math.abs(d * unit);
    const gap = now - lastWheel;
    const fresh = gap > 160 || mag > lastMag * 1.6 + 4;   // 停顿过 / 力度突然变大 = 新的一次滑动
    lastWheel = now;
    lastMag = mag;
    if (fresh) used = false;
    if (now - lockedAt < LOCK_MS || used) return; // 动画中 / 同一次手势的惯性尾巴
    if (Math.sign(acc) !== dir) acc = 0;
    acc += dir * mag;
    if (Math.abs(acc) >= 24) step(dir);
  }, { passive: false });

  // 触摸：上滑 / 左滑 = 下一个
  let tx = 0, ty = 0, tracking = false;
  window.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) { tracking = false; return; }
    tx = e.touches[0].clientX; ty = e.touches[0].clientY; tracking = true;
  }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (!tracking) return;
    const dx = e.touches[0].clientX - tx, dy = e.touches[0].clientY - ty;
    const d = Math.abs(dy) >= Math.abs(dx) ? dy : dx;
    if (Math.abs(d) < 6) return;
    if (engaged() && canStep(d < 0 ? 1 : -1)) e.preventDefault();
    else tracking = false;               // 到头了：这一下交给页面滚动
  }, { passive: false });
  window.addEventListener('touchend', (e) => {
    if (!tracking) return;
    tracking = false;
    const t = e.changedTouches[0];
    const dx = t.clientX - tx, dy = t.clientY - ty;
    const d = Math.abs(dy) >= Math.abs(dx) ? dy : dx;
    if (Math.abs(d) > 40) step(d < 0 ? 1 : -1);
  }, { passive: true });

  // 键盘
  document.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || !engaged()) return;
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
    const next = ['ArrowDown', 'ArrowRight', 'PageDown'].includes(e.key) || (e.key === ' ' && !e.shiftKey);
    const prev = ['ArrowUp', 'ArrowLeft', 'PageUp'].includes(e.key) || (e.key === ' ' && e.shiftKey);
    const dir = next ? 1 : prev ? -1 : 0;
    if (!dir || !canStep(dir)) return;
    e.preventDefault();
    if (performance.now() - lockedAt > 200) step(dir);
  });

  // 点索引 / 预览卡：直接跳
  section.addEventListener('click', (event) => {
    const target = event.target.closest('[data-go]');
    if (!target) return;
    event.preventDefault();
    if (setIndex(Number(target.dataset.go))) lockedAt = performance.now();
  });

  // 从「联系」往回翻过来：停在最后一个作品（旧多页版的方向标记；单页版见文末 hk:view）
  let start = 0;
  try { if (sessionStorage.getItem('nk-pdir') === 'up') start = total - 1; } catch (e) { /* ignore */ }
  setIndex(start);

  // 单页切换（app.js）：从「联系」往回翻进来停在最后一个，从「兴趣」往下翻进来回到第一个
  window.addEventListener('hk:view', (e) => {
    if (!e.detail || e.detail.view !== 'works') return;
    if (e.detail.dir < 0) setIndex(total - 1);
    else if (e.detail.dir > 0) setIndex(0);
    lockedAt = performance.now();
  });
})();
