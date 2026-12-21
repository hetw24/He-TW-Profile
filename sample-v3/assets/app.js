/* app.js v2.1 · v2.1 博客时间轴按篇切换；v2.0 小区域内部滚动（博客时间轴）没到头时不切栏目；v1.9 加栏目「博客」#blog（介绍/导航/博客/兴趣/作品/联系）； v1.8 导航移到兴趣前面（介绍/导航/兴趣/作品/联系）；v1.7 加栏目「导航」#nav · 单页（v1.1 顶栏滚动后实色底 body.hk-scrolled；v1.4 触屏在栏目顶 / 底「再拉一下」切栏目，页面跟手）
   整个网站只有这一个页面：介绍 / 兴趣 / 作品 / 联系 四个栏目都在里面，切换时不重新打开网页。
   1. 开场 loading：把除红莲动态（Live2D / Spine）以外的图片全部下载并解码完，再进入
   2. 栏目切换：点导航、或在栏目顶 / 底继续滑动；地址栏只改 #gallery / #works / #links，浏览器前进后退可用
   3. 红莲动态仍然点进去才加载（stage.js）
   4. 离线缓存（/sw.js）：浏览器空闲后把整站存到本地，下次打开直接从本地读 */
(() => {
  'use strict';
  const body = document.body;
  const VIEWS = ['home', 'nav', 'blog', 'gallery', 'works', 'links'];
  const LABEL = { home: '介绍', gallery: '兴趣', works: '作品', nav: '导航', blog: '博客', links: '联系' };
  const TITLE = { home: 'He-TW · 个人名片', gallery: '兴趣 · He-TW', works: '作品 · He-TW', nav: '导航 · He-TW', blog: '博客 · He-TW', links: '联系 · He-TW' };
  const CLS = { home: 'is-paged is-home', gallery: 'is-paged is-interests', works: 'is-paged is-works', nav: 'is-navp', blog: 'is-blog', links: 'is-contact' };
  const ALL_CLS = ['is-paged', 'is-home', 'is-interests', 'is-works', 'is-navp', 'is-blog', 'is-contact'];
  const HASH = { '': 'home', home: 'home', gallery: 'gallery', scarlet: 'gallery', oreki: 'gallery', gura: 'gallery', castorice: 'gallery', works: 'works', nav: 'nav', blog: 'blog', links: 'links' };
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mains = {};
  VIEWS.forEach((v) => { mains[v] = document.querySelector('main[data-view="' + v + '"]'); });
  const navLinks = Array.from(document.querySelectorAll('.nav-capsule a[data-view-link]'));
  const note = document.querySelector('.header-note');
  const root = document.scrollingElement || document.documentElement;

  let cur = window.HK_START || 'home';
  let switchedAt = 0;

  function apply(v) {
    ALL_CLS.forEach((c) => body.classList.remove(c));
    CLS[v].split(' ').forEach((c) => body.classList.add(c));
    body.dataset.page = v;
    if (v === 'gallery' && !body.dataset.view) body.dataset.view = 'pick';
    VIEWS.forEach((k) => { if (mains[k]) mains[k].hidden = k !== v; });
    navLinks.forEach((a) => {
      if (a.dataset.viewLink === v) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    if (note) note.textContent = String(VIEWS.indexOf(v) + 1).padStart(2, '0') + ' / ' + String(VIEWS.length).padStart(2, '0') + ' · ' + LABEL[v];
    document.title = TITLE[v];
  }

  function show(v, opts) {
    opts = opts || {};
    if (!mains[v] || v === cur) return;
    const dir = opts.dir || (VIEWS.indexOf(v) > VIEWS.indexOf(cur) ? 1 : -1);
    cur = v;
    switchedAt = performance.now();
    apply(v);
    if (opts.push) {
      try { history.pushState({ hk: v }, '', v === 'home' ? location.pathname + location.search : '#' + v); } catch (e) { /* ignore */ }
    }
    // 往回翻：落在上一栏目的底部；往下翻 / 点导航：从顶部开始
    root.scrollTop = opts.dir < 0 ? root.scrollHeight : 0;
    const m = mains[v];
    if (!reduce.matches) {
      m.classList.remove('hk-in-up', 'hk-in-down');
      void m.offsetWidth;
      m.classList.add(dir > 0 ? 'hk-in-up' : 'hk-in-down');
    }
    document.dispatchEvent(new CustomEvent('hk:nav'));
    window.dispatchEvent(new CustomEvent('hk:view', { detail: { view: v, dir: opts.dir || 0 } }));
    window.dispatchEvent(new Event('resize'));      // 刚显示出来的栏目重新量尺寸（雨、目录、手风琴）
    syncEdge();
    onScroll();
  }
  VIEWS.forEach((v) => mains[v] && mains[v].addEventListener('animationend', () => mains[v].classList.remove('hk-in-up', 'hk-in-down')));

  // 导航、品牌名、首页「下滑 · 导航」
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('[data-view-link]');
    if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    show(a.dataset.viewLink, { push: true });
  });
  window.addEventListener('popstate', () => {
    const v = HASH[location.hash.slice(1)];
    if (v) show(v, {});
  });

  // ---------- 在栏目顶 / 底继续滑动 = 切到相邻栏目 ----------
  const atBottom = () => root.scrollTop + window.innerHeight >= root.scrollHeight - 2;
  const atTop = () => root.scrollTop <= 1;
  const atEdge = (dir) => (dir > 0 ? atBottom() : atTop());
  const target = (dir) => VIEWS[VIEWS.indexOf(cur) + dir] || null;
  const settled = () => performance.now() - switchedAt > 700;
  // v2.0：鼠标在能滚动的小区域里（如博客时间轴）且它还没滚到头，就让它自己滚，不算「切栏目」
  function innerScroll(el, dir) {
    for (; el && el !== body && el !== document.documentElement; el = el.parentElement) {
      // 博客时间轴：一次换一篇，由 blog.js 标出还能不能往上 / 下换
      if (el.id === 'bl-tl' && 'up' in el.dataset && getComputedStyle(el).overflowY !== 'visible') { if (dir > 0 ? el.dataset.down === '1' : el.dataset.up === '1') return true; continue; }
      if (el.scrollHeight <= el.clientHeight + 1) continue;
      const oy = getComputedStyle(el).overflowY;
      if (oy !== 'auto' && oy !== 'scroll') continue;
      if (dir > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 2 : el.scrollTop > 1) return true;
    }
    return false;
  }

  const hint = document.createElement('div');
  hint.className = 'pg-hint';
  hint.setAttribute('aria-hidden', 'true');
  hint.innerHTML = '<span class="pg-hint-text"></span><i class="pg-hint-bar"></i>';
  body.appendChild(hint);
  const hintText = hint.firstChild;
  let hintTimer = 0;
  function showHint(dir, p) {
    const t = target(dir);
    if (!t) return;
    hintText.textContent = (dir > 0 ? '继续下滑 · ' : '继续上滑 · ') + LABEL[t];
    hint.dataset.dir = dir > 0 ? 'down' : 'up';
    hint.style.setProperty('--p', Math.min(1, p).toFixed(3));
    hint.classList.add('is-on');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => hint.classList.remove('is-on'), 900);
  }
  function go(dir) {
    const t = target(dir);
    if (!t || !settled()) return;
    hint.classList.remove('is-on');
    show(t, { dir, push: true });
  }

  // 滚轮：平时只挂被动监听（不拦截滚动）；滚到顶 / 底时才临时挂上可拦截的监听来蓄力
  const THRESHOLD = 90;
  let lastWheel = 0, lastMag = 0, curMag = 0;
  let gesture = { armed: false, dir: 0, acc: 0 };
  window.addEventListener('wheel', (e) => {
    const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (!d || e.ctrlKey) return;
    const dir = d > 0 ? 1 : -1;
    const now = performance.now();
    const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? window.innerHeight : 1;
    const mag = Math.abs(d * unit);
    const fresh = now - lastWheel > 180 || mag > lastMag * 1.6 + 4 || dir !== gesture.dir;
    lastWheel = now; lastMag = mag; curMag = mag;
    if (fresh) gesture = { armed: settled() && atEdge(dir) && !!target(dir) && !innerScroll(e.target, dir), dir, acc: 0 };
  }, { passive: true });
  function edgeWheel(e) {
    if ((!e.deltaY && !e.deltaX) || e.ctrlKey) return;
    if (e.defaultPrevented) { gesture.armed = false; return; }   // 被作品翻页用掉了
    if (!gesture.armed) return;
    if (!atEdge(gesture.dir) || innerScroll(e.target, gesture.dir)) { gesture.armed = false; return; }
    e.preventDefault();
    gesture.acc += curMag;
    showHint(gesture.dir, gesture.acc / THRESHOLD);
    if (gesture.acc >= THRESHOLD) { gesture.armed = false; go(gesture.dir); }
  }
  let edgeNow = false;
  function syncEdge() {
    const edge = (atTop() && !!target(-1)) || (atBottom() && !!target(1));
    if (edge === edgeNow) return;
    edgeNow = edge;
    if (edge) window.addEventListener('wheel', edgeWheel, { passive: false });
    else { window.removeEventListener('wheel', edgeWheel, { passive: false }); gesture.armed = false; }
  }
  // 顶栏实色底 + 「下一栏」按钮：滚动时每帧最多算一次
  let scrolled = null;
  function onScroll() {
    const s = root.scrollTop > 8;
    if (s !== scrolled) { scrolled = s; body.classList.toggle('hk-scrolled', s); }
  }
  let edgeTick = false;
  window.addEventListener('scroll', () => {
    if (edgeTick) return; edgeTick = true;
    requestAnimationFrame(() => { edgeTick = false; syncEdge(); onScroll(); });
  }, { passive: true });
  window.addEventListener('resize', () => { syncEdge(); onScroll(); }, { passive: true });

  // 触摸（v1.4）：在栏目顶 / 底「再拉一下」切栏目，页面跟着手指走
  //   · 首页、作品页本身就是一屏，直接上滑即可；长页面（兴趣 / 联系）先滑到底，再新起一次上滑
  //   · 拉过约 1/6 屏松手就切过去，不够就弹回；作品页先翻完作品，再翻栏目
  //   · 监听都是被动的（不拖慢正常滚动），回弹交给 CSS overscroll-behavior: none
  let t0 = null, dragMain = null;
  const EN = { home: 'PERSONAL CARD', gallery: 'INTERESTS', works: 'SELECTED WORK', nav: 'LINKS', blog: 'BLOG', links: 'CONTACT' };
  const PULL = () => Math.min(140, window.innerHeight * 0.16);
  // 拖动时从屏幕边缘推出来的「下一栏」预告条，填住页面让出来的位置（不露空白）
  const peek = document.createElement('div');
  peek.className = 'pg-peek';
  peek.setAttribute('aria-hidden', 'true');
  peek.innerHTML = '<p class="pg-peek-eye"></p><p class="pg-peek-title"></p><p class="pg-peek-tip"><i></i><span></span></p>';
  body.appendChild(peek);
  const [peekEye, peekTitle, peekTip] = peek.children;
  const peekBar = peekTip.firstChild, peekText = peekTip.lastChild;
  function dragTo(px, dir) {
    if (!dragMain) return;
    const t = target(dir);
    const p = Math.min(1, px / PULL());
    const off = Math.min(px * .75, PULL() * 1.15);                       // 页面让出的距离（带阻尼）
    if (peek.dataset.for !== t + dir) {
      peek.dataset.for = t + dir;
      peek.dataset.dir = dir > 0 ? 'down' : 'up';
      peekEye.textContent = String(VIEWS.indexOf(t) + 1).padStart(2, '0') + ' — ' + EN[t];
      peekTitle.innerHTML = LABEL[t] + '<span>.</span>';
      peek.classList.add('is-on');
      body.classList.add('hk-drag');
    }
    peek.style.setProperty('--h', off.toFixed(1) + 'px');
    peek.style.setProperty('--p', p.toFixed(3));
    peek.classList.toggle('is-ready', p >= 1);
    peekText.textContent = p >= 1 ? '松手进入' : (dir > 0 ? '继续上滑' : '继续下拉');
    dragMain.style.transform = 'translate3d(0,' + (dir > 0 ? -off : off).toFixed(1) + 'px,0)';
  }
  function dragEnd(go2) {
    const m = dragMain;
    dragMain = null;
    if (!m) return;
    peek.dataset.for = '';
    body.classList.remove('hk-drag');
    if (go2) {
      m.style.transform = '';
      peek.classList.remove('is-on', 'is-ready');
      peek.style.setProperty('--h', '0px');
      return;
    }
    m.style.transition = 'transform .32s cubic-bezier(.2,0,0,1)';
    m.style.transform = '';
    peek.classList.add('is-back');
    peek.style.setProperty('--h', '0px');
    setTimeout(() => { m.style.transition = ''; peek.classList.remove('is-on', 'is-ready', 'is-back'); }, 340);
  }
  window.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1 || body.dataset.view === 'detail') { t0 = null; return; }
    t0 = { x: e.touches[0].clientX, y: e.touches[0].clientY, top: atTop(), bottom: atBottom(), dir: 0, used: false };
  }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (!t0 || t0.used) return;
    if (e.defaultPrevented) { t0.used = true; dragEnd(false); return; }   // 作品页正在翻作品
    const dy = e.touches[0].clientY - t0.y, dx = e.touches[0].clientX - t0.x;
    if (!t0.dir) {
      if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return;
      if (Math.abs(dx) > Math.abs(dy)) { t0.used = true; return; }      // 横滑交给卡片
      const dir = dy < 0 ? 1 : -1;
      if (!(dir > 0 ? t0.bottom : t0.top) || !target(dir) || !settled()) { t0.used = true; return; }
      t0.dir = dir;
      dragMain = mains[cur];
    }
    if (!atEdge(t0.dir)) { t0.used = true; dragEnd(false); return; }
    const px = t0.dir > 0 ? Math.max(0, -dy) : Math.max(0, dy);
    dragTo(px, t0.dir);
  }, { passive: true });
  const touchDone = (e) => {
    if (!t0) return;
    const s0 = t0; t0 = null;
    if (!s0.dir || s0.used) { dragEnd(false); return; }
    const t = e.changedTouches && e.changedTouches[0];
    const dy = t ? t.clientY - s0.y : 0;
    const ok = e.type === 'touchend' && (s0.dir > 0 ? -dy : dy) >= PULL();
    dragEnd(ok);
    if (ok) go(s0.dir);
  };
  window.addEventListener('touchend', touchDone, { passive: true });
  window.addEventListener('touchcancel', touchDone, { passive: true });

  // 键盘：在尽头按 PageDown / ↓ / 空格
  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
    const down = ['PageDown', 'ArrowDown'].includes(e.key) || (e.key === ' ' && !e.shiftKey);
    const up = ['PageUp', 'ArrowUp'].includes(e.key) || (e.key === ' ' && e.shiftKey);
    const dir = down ? 1 : up ? -1 : 0;
    if (e.key === ' ' && e.target.closest && e.target.closest('button, a, [role="button"], [tabindex]')) return;
    if (!dir || !atEdge(dir) || !target(dir) || e.repeat) return;
    e.preventDefault();
    go(dir);
  });
  if (reduce.matches) hint.classList.add('is-static');

  apply(cur);
  document.dispatchEvent(new CustomEvent('hk:nav'));

  // ---------- 开场 loading：下载并解码全部图片（红莲动态除外） ----------
  const boot = document.getElementById('boot');
  const bar = document.getElementById('boot-bar');
  const pct = document.getElementById('boot-pct');
  const SKIP = /\/assets\/nikke\/c472\//;
  const urls = new Set();
  document.querySelectorAll('img').forEach((img) => {
    const u = img.currentSrc || img.src || (img.dataset.src ? new URL(img.dataset.src, location.href).href : '');
    if (u && !SKIP.test(u)) urls.add(u);
    if (img.dataset.src) urls.add(new URL(img.dataset.src, location.href).href);
  });
  const list = [...urls].filter((u) => !SKIP.test(u));
  let done = 0;
  const step = () => {
    done++;
    const p = list.length ? done / list.length : 1;
    if (bar) bar.style.setProperty('--p', p.toFixed(3));
    if (pct) pct.textContent = Math.round(p * 100) + '%';
  };
  const one = (u) => new Promise((resolve) => {
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => { (im.decode ? im.decode() : Promise.resolve()).catch(() => {}).then(resolve); };
    im.onerror = resolve;
    im.src = u;
  }).then(step);
  const started = performance.now();
  const all = Promise.all(list.map(one));
  const timeout = new Promise((r) => setTimeout(r, 8000));           // 网太慢也最多等 8 秒（没下完的继续在后台下）
  const fonts = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
  const warm = document.documentElement.classList.contains('hk-warm');   // v2.3：本次会话已加载过，直接进入，图片在后台继续解码
  Promise.race([warm ? Promise.resolve() : Promise.all([all, fonts]), timeout]).then(() => {
    const wait = warm ? 0 : Math.max(0, 450 - (performance.now() - started));    // 太快时也让 loading 停留一下，不闪
    try { sessionStorage.setItem('hk-booted', '1'); } catch (e) {}
    setTimeout(() => {
      if (boot) {
        boot.classList.add('is-done');
        setTimeout(() => boot.remove(), 600);
      }
      body.classList.add('is-booted');
      window.dispatchEvent(new Event('resize'));
      syncEdge();
      onScroll();
      warmAdmin();
    }, wait);
  });

  // ---------- 网络不稳（手机 4G / 跨境）时，图片加载失败自动重试两次 ----------
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (!img || img.tagName !== 'IMG' || !img.src) return;
    const n = +(img.dataset.retry || 0);
    if (n >= 2) return;
    img.dataset.retry = n + 1;
    setTimeout(() => {
      const u = new URL(img.src, location.href);
      u.searchParams.set('r', n + 1);
      img.src = u.href;
    }, 1200 * (n + 1));
  }, true);

  // ---------- 已登录设置页的话，空闲时把设置页也存到本地（点齿轮秒开） ----------
  function warmAdmin() {
    if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
    const run = () => fetch('/api/session', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d || !d.admin) return;
        navigator.serviceWorker.ready.then((reg) => { if (reg.active) reg.active.postMessage('warm-admin'); });
      }).catch(() => {});
    if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 5000 }); else setTimeout(run, 3000);
  }

  // ---------- 离线缓存：浏览器空闲后注册 /sw.js ----------
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    addEventListener('load', () => {
      const reg = () => navigator.serviceWorker.register('/sw.js').catch(() => {});
      if ('requestIdleCallback' in window) requestIdleCallback(reg, { timeout: 4000 }); else setTimeout(reg, 2000);
    }, { once: true });
  }
})();
