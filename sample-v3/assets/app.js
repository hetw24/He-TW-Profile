/* app.js v1.1 · 单页（v1.1 移动端：顶栏滚动后实色底 body.hk-scrolled；触屏不再「到底继续滑动翻栏目」，改为右下角「下一栏」按钮）
   整个网站只有这一个页面：介绍 / 兴趣 / 作品 / 联系 四个栏目都在里面，切换时不重新打开网页。
   1. 开场 loading：把除红莲动态（Live2D / Spine）以外的图片全部下载并解码完，再进入
   2. 栏目切换：点导航、或在栏目顶 / 底继续滑动；地址栏只改 #gallery / #works / #links，浏览器前进后退可用
   3. 红莲动态仍然点进去才加载（stage.js）
   4. 离线缓存（/sw.js）：浏览器空闲后把整站存到本地，下次打开直接从本地读 */
(() => {
  'use strict';
  const body = document.body;
  const VIEWS = ['home', 'gallery', 'works', 'links'];
  const LABEL = { home: '介绍', gallery: '兴趣', works: '作品', links: '联系' };
  const TITLE = { home: 'He-TW · 个人名片', gallery: '兴趣 · He-TW', works: '作品 · He-TW', links: '联系 · He-TW' };
  const CLS = { home: 'is-paged is-home', gallery: 'is-paged is-interests', works: 'is-paged is-works', links: 'is-contact' };
  const ALL_CLS = ['is-paged', 'is-home', 'is-interests', 'is-works', 'is-contact'];
  const HASH = { '': 'home', home: 'home', gallery: 'gallery', scarlet: 'gallery', oreki: 'gallery', works: 'works', links: 'links' };
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mains = {};
  VIEWS.forEach((v) => { mains[v] = document.querySelector('main[data-view="' + v + '"]'); });
  const navLinks = Array.from(document.querySelectorAll('.nav-capsule a[data-view-link]'));
  const note = document.querySelector('.header-note');
  const root = document.scrollingElement || document.documentElement;

  const COARSE = window.matchMedia('(pointer: coarse)').matches;   // 触屏（手机 / 平板）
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
    if (note) note.textContent = String(VIEWS.indexOf(v) + 1).padStart(2, '0') + ' / 04 · ' + LABEL[v];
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

  // 导航、品牌名、首页「下滑 · 兴趣」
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
    if (fresh) gesture = { armed: settled() && atEdge(dir) && !!target(dir), dir, acc: 0 };
  }, { passive: true });
  function edgeWheel(e) {
    if ((!e.deltaY && !e.deltaX) || e.ctrlKey) return;
    if (e.defaultPrevented) { gesture.armed = false; return; }   // 被作品翻页用掉了
    if (!gesture.armed) return;
    if (!atEdge(gesture.dir)) { gesture.armed = false; return; }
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
    syncNext();
  }
  let edgeTick = false;
  window.addEventListener('scroll', () => {
    if (edgeTick) return; edgeTick = true;
    requestAnimationFrame(() => { edgeTick = false; syncEdge(); onScroll(); });
  }, { passive: true });
  window.addEventListener('resize', () => { syncEdge(); onScroll(); }, { passive: true });

  // 触屏：到页面底部时右下角出现「下一栏 · 作品 →」，点一下切过去（首页已有「下滑 · 兴趣」，不重复）
  let next = null;
  if (COARSE) {
    next = document.createElement('button');
    next.type = 'button';
    next.className = 'pg-next';
    next.addEventListener('click', () => {
      const t = target(1);
      if (t) show(t, { dir: 1, push: true });
    });
    body.appendChild(next);
  }
  function syncNext() {
    if (!next) return;
    const t = target(1);
    const on = !!t && cur !== 'home' && root.scrollHeight - (root.scrollTop + window.innerHeight) < 80;
    if (on) next.innerHTML = '下一栏 · ' + LABEL[t] + ' <b aria-hidden="true">→</b>';
    next.classList.toggle('is-on', on);
    body.classList.toggle('hk-next-on', on);
    next.tabIndex = on ? 0 : -1;
  }

  // 触摸
  let t0 = null;
  window.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) { t0 = null; return; }
    t0 = { x: e.touches[0].clientX, y: e.touches[0].clientY, top: atTop(), bottom: atBottom(), used: false };
  }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (!t0 || COARSE) return;   // 触屏改用「下一栏」按钮，避免误触
    if (e.defaultPrevented) { t0.used = true; return; }
    const dy = e.touches[0].clientY - t0.y;
    const dir = dy < 0 ? 1 : -1;
    if ((dir > 0 ? t0.bottom : t0.top) && atEdge(dir) && target(dir) && Math.abs(dy) > 12) showHint(dir, Math.abs(dy) / 120);
  }, { passive: true });
  window.addEventListener('touchend', (e) => {
    if (!t0 || t0.used || COARSE) { t0 = null; return; }
    const t = e.changedTouches[0];
    const dy = t.clientY - t0.y, dx = t.clientX - t0.x;
    const dir = dy < 0 ? 1 : -1;
    const startedAtEdge = dir > 0 ? t0.bottom : t0.top;
    t0 = null;
    if (Math.abs(dy) > 120 && Math.abs(dy) > Math.abs(dx) * 1.5 && startedAtEdge && atEdge(dir)) go(dir);
  }, { passive: true });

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
  const timeout = new Promise((r) => setTimeout(r, 12000));          // 网太慢也最多等 12 秒
  const fonts = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
  Promise.race([Promise.all([all, fonts]), timeout]).then(() => {
    const wait = Math.max(0, 450 - (performance.now() - started));    // 太快时也让 loading 停留一下，不闪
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
