/* 整站翻页 pager.js v1.0：滑到页面尽头，再滑一次 = 去相邻页面
   - 顺序就是顶部导航的顺序（介绍 → 兴趣 → 作品 → 联系），路由不变，各页仍是独立地址
   - 只认「在尽头才开始的那一次滑动」：把页面滚到底的那一下（含触控板惯性）不会顺带翻页
   - 作品页：works.js 先用滑动翻作品（会 preventDefault），翻到第一个 / 最后一个后才轮到这里
   - 过渡：浏览器支持跨页 View Transition 时由 CSS 做上下滑动；不支持就直接跳转
   - 往回翻（上一页）时，新页面从底部开始（作品页停在最后一个作品） */
(() => {
  const links = Array.from(document.querySelectorAll('.nav-capsule a'));
  const here = links.findIndex((a) => a.getAttribute('aria-current') === 'page');
  if (here < 0) return;
  const prevA = links[here - 1], nextA = links[here + 1];
  const KEY = 'nk-pdir';
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  // 从下一页往回翻过来：落在页面底部
  try {
    if (sessionStorage.getItem(KEY) === 'up') {
      requestAnimationFrame(() => window.scrollTo(0, document.documentElement.scrollHeight));
    }
    // 晚一点再清：<head> 里的 pagereveal 和 works.js 都要读它
    setTimeout(() => { try { sessionStorage.removeItem(KEY); } catch (e) { /* ignore */ } }, 1200);
  } catch (e) { /* 隐私模式 */ }

  const root = document.scrollingElement || document.documentElement;
  const atBottom = () => root.scrollTop + window.innerHeight >= root.scrollHeight - 2;
  const atTop = () => root.scrollTop <= 1;
  const atEdge = (dir) => (dir > 0 ? atBottom() : atTop());
  const target = (dir) => (dir > 0 ? nextA : prevA);

  // 尽头的小提示：「继续下滑 · 作品」，蓄力时下面那条细线会走满
  const hint = document.createElement('div');
  hint.className = 'pg-hint';
  hint.setAttribute('aria-hidden', 'true');
  hint.innerHTML = '<span class="pg-hint-text"></span><i class="pg-hint-bar"></i>';
  document.body.appendChild(hint);
  const hintText = hint.firstChild, hintBar = hint.lastChild;
  let hintTimer = 0;
  function showHint(dir, p) {
    const a = target(dir);
    if (!a) return;
    hintText.textContent = (dir > 0 ? '继续下滑 · ' : '继续上滑 · ') + a.textContent.trim();
    hint.dataset.dir = dir > 0 ? 'down' : 'up';
    hint.style.setProperty('--p', Math.min(1, p).toFixed(3));
    hint.classList.add('is-on');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => hint.classList.remove('is-on'), 900);
  }

  let leaving = false;
  function go(dir) {
    const a = target(dir);
    if (!a || leaving) return;
    leaving = true;
    try { sessionStorage.setItem(KEY, dir > 0 ? 'down' : 'up'); } catch (e) { /* ignore */ }
    showHint(dir, 1);
    window.location.href = a.href;
    setTimeout(() => { leaving = false; }, 1500);   // bfcache 返回后还能再翻
  }

  // 旧页面这一侧：告诉 View Transition 方向（新页面那一侧在 <head> 的小脚本里设置）
  window.addEventListener('pageswap', (e) => {
    if (!e.viewTransition) return;
    let d = null;
    try { d = sessionStorage.getItem(KEY); } catch (err) { /* ignore */ }
    if (d) e.viewTransition.types.add(d);
  });

  // ---------- 滚轮 / 触控板 ----------
  const THRESHOLD = 90;          // 在尽头累计这么多像素就翻页（鼠标滚一格约 100）
  let lastWheel = 0, lastMag = 0;
  let gesture = { armed: false, dir: 0, acc: 0 };
  // v1.1 性能：平时只挂「被动」监听（不拦截滚动，浏览器不用等 JS 就能滚）；
  // 只有页面真的滚到顶 / 底时，才临时挂上可以拦截的监听，用来蓄力翻页。
  let curMag = 0;
  window.addEventListener('wheel', (e) => {
    const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (!d || e.ctrlKey) return;
    const dir = d > 0 ? 1 : -1;
    const now = performance.now();
    const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? window.innerHeight : 1;
    const mag = Math.abs(d * unit);
    const fresh = now - lastWheel > 180 || mag > lastMag * 1.6 + 4 || dir !== gesture.dir;
    lastWheel = now; lastMag = mag; curMag = mag;
    if (fresh) gesture = { armed: edgeNow && atEdge(dir) && !!target(dir), dir, acc: 0 };
  }, { passive: true });
  function edgeWheel(e) {
    if (!e.deltaY && !e.deltaX) return;
    if (e.ctrlKey) return;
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
    const edge = (atTop() && !!prevA) || (atBottom() && !!nextA);
    if (edge === edgeNow) return;
    edgeNow = edge;
    if (edge) window.addEventListener('wheel', edgeWheel, { passive: false });
    else { window.removeEventListener('wheel', edgeWheel, { passive: false }); gesture.armed = false; }
  }
  let edgeTick = false;
  window.addEventListener('scroll', () => {
    if (edgeTick) return; edgeTick = true;
    requestAnimationFrame(() => { edgeTick = false; syncEdge(); });
  }, { passive: true });
  window.addEventListener('resize', syncEdge, { passive: true });
  window.addEventListener('load', syncEdge);
  syncEdge();

  // ---------- 触摸 ----------
  let t0 = null;
  window.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) { t0 = null; return; }
    t0 = { x: e.touches[0].clientX, y: e.touches[0].clientY, top: atTop(), bottom: atBottom(), used: false };
  }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (!t0) return;
    if (e.defaultPrevented) { t0.used = true; return; }
    const dy = e.touches[0].clientY - t0.y;
    const dir = dy < 0 ? 1 : -1;
    if ((dir > 0 ? t0.bottom : t0.top) && atEdge(dir) && target(dir) && Math.abs(dy) > 12) {
      showHint(dir, Math.abs(dy) / 120);
    }
  }, { passive: true });
  window.addEventListener('touchend', (e) => {
    if (!t0 || t0.used) { t0 = null; return; }
    const t = e.changedTouches[0];
    const dy = t.clientY - t0.y, dx = t.clientX - t0.x;
    const dir = dy < 0 ? 1 : -1;
    const startedAtEdge = dir > 0 ? t0.bottom : t0.top;
    t0 = null;
    if (Math.abs(dy) > 120 && Math.abs(dy) > Math.abs(dx) * 1.5 && startedAtEdge && atEdge(dir)) go(dir);
  }, { passive: true });

  // ---------- 键盘：在尽头按 PageDown / ↓ / 空格 ----------
  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
    const down = ['PageDown', 'ArrowDown'].includes(e.key) || (e.key === ' ' && !e.shiftKey);
    const up = ['PageUp', 'ArrowUp'].includes(e.key) || (e.key === ' ' && e.shiftKey);
    const dir = down ? 1 : up ? -1 : 0;
    if (e.key === ' ' && e.target.closest && e.target.closest('button, a, [role="button"], [tabindex]')) return; // 空格留给按钮
    if (!dir || !atEdge(dir) || !target(dir) || e.repeat) return;
    e.preventDefault();
    go(dir);
  });

  if (reduce.matches) hint.classList.add('is-static');

  // ---------- 本地阅读：页面完全显示、浏览器空闲后，后台把四个页面存到本地（红莲动态除外，见 /sw.js） ----------
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    addEventListener('load', () => {
      const go = () => navigator.serviceWorker.register('/sw.js').catch(() => {});
      if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 4000 }); else setTimeout(go, 2000);
    }, { once: true });
  }
})();
