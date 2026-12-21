/* blog-post.js v1.5 · v1.5 「返回博客」从博客列表点进来时直接后退（浏览器保留的页面秒回，不重新加载）· v1.4 读完显示 100% → 向上箭头 · v1.3 v1.3 目录太长时跟着正文自动滚动 · v1.2 目录红线按屏幕范围精确对准 · v1.1 文章页：右侧目录高亮「屏幕里正在显示的几节」、右下角进度球（点一下回顶部）、代码块复制、手机目录展开 */
(() => {
  'use strict';
  const body = document.body;
  const ball = document.getElementById('bp-ball');
  const ballTxt = ball && ball.querySelector('span');
  const toc = document.querySelector('.bp-toc');
  const art = document.querySelector('.bp-article');
  const items = toc ? Array.from(toc.querySelectorAll('li')) : [];
  const heads = items.map((li) => { const a = li.querySelector('a'); return document.getElementById(decodeURIComponent(a.getAttribute('href').slice(1))); });
  let tick = false, sc = null, lastKey = '';
  // 目录旁边那条红线（位置按屏幕实际显示的范围算）
  let bar = null;
  if (items.length) { bar = document.createElement('i'); bar.className = 'bp-toc-bar'; bar.setAttribute('aria-hidden', 'true'); items[0].parentNode.appendChild(bar); }
  function update() {
    tick = false;
    const y = window.scrollY, vh = window.innerHeight;
    const s2 = y > 8;
    if (s2 !== sc) { sc = s2; body.classList.toggle('hk-scrolled', s2); }
    if (!art) return;
    // 进度：读到正文末尾 = 100%
    const r = art.getBoundingClientRect();
    // v1.4：正文底部进入屏幕底部 = 100%；页面已经滚到最底也算 100%（之前常停在 9x%）
    const total = r.height - vh;
    const atEnd = y + vh >= document.documentElement.scrollHeight - 4;
    const p = atEnd ? 1 : Math.max(0, Math.min(1, total > 0 ? -r.top / total : 1));
    if (ball) {
      ball.style.setProperty('--p', p.toFixed(4));
      const done = p >= 0.995;
      ball.classList.toggle('is-done', done);
      ballTxt.textContent = done ? '' : Math.round(p * 100) + '%';
      ball.classList.toggle('is-on', y > 200);
    }
    // 目录：每一节 = 从它的标题到下一个标题；和屏幕有重叠的那几节都高亮
    if (heads.length) {
      const top = 90, bottom = vh;
      const on = [];
      heads.forEach((h, i) => {
        if (!h) return;
        const start = h.getBoundingClientRect().top;
        const end = i + 1 < heads.length && heads[i + 1] ? heads[i + 1].getBoundingClientRect().top : r.bottom;
        if (end > top && start < bottom) on.push(i);
      });
      const key = on.join(',');
      if (key !== lastKey) {
        lastKey = key;
        items.forEach((li, i) => {
          const o = on.includes(i);
          li.classList.toggle('is-on', o);
          li.classList.toggle('is-first', o && !on.includes(i - 1));
          li.classList.toggle('is-last', o && !on.includes(i + 1));
        });
      }
      // 红线按比例对准屏幕：第一节只露出下半截，红线就从这一项的一半开始；最后一节只露出上半截，就在一半结束
      if (bar && on.length) {
        const sec = (i) => { const s0 = heads[i].getBoundingClientRect().top; const e0 = i + 1 < heads.length && heads[i + 1] ? heads[i + 1].getBoundingClientRect().top : r.bottom; return [s0, Math.max(e0, s0 + 1)]; };
        const i0 = on[0], i1 = on[on.length - 1];
        const [a0, b0] = sec(i0), [a1, b1] = sec(i1);
        const f0 = Math.max(0, Math.min(1, (top - a0) / (b0 - a0)));
        const f1 = Math.max(0, Math.min(1, (bottom - a1) / (b1 - a1)));
        const li0 = items[i0], li1 = items[i1];
        const y0 = li0.offsetTop + li0.offsetHeight * f0, y1 = li1.offsetTop + li1.offsetHeight * f1;
        bar.style.transform = 'translateY(' + y0.toFixed(1) + 'px)';
        bar.style.height = Math.max(6, y1 - y0).toFixed(1) + 'px';
        bar.style.opacity = '1';
        // v1.3 目录比屏幕长时：目录自己跟着滚，让红线那段始终在目录的中间
        if (toc.scrollHeight > toc.clientHeight + 2 && !toc.classList.contains('is-open')) {
          const ol = li0.parentNode;
          const mid = ol.offsetTop + (y0 + y1) / 2;
          const want = Math.max(0, Math.min(toc.scrollHeight - toc.clientHeight, mid - toc.clientHeight / 2));
          if (Math.abs(toc.scrollTop - want) > 1) toc.scrollTop = want;
          const mx = toc.scrollHeight - toc.clientHeight;
          toc.classList.toggle('at-mid', want > 2 && want < mx - 2);
          toc.classList.toggle('at-end', want >= mx - 2);
        }
      } else if (bar) bar.style.opacity = '0';
    }
  }
  const req = () => { if (!tick) { tick = true; requestAnimationFrame(update); } };
  window.addEventListener('scroll', req, { passive: true });
  window.addEventListener('resize', req, { passive: true });
  const markLong = () => { if (toc) toc.classList.toggle('is-long', toc.scrollHeight > toc.clientHeight + 2); };
  markLong(); window.addEventListener('resize', markLong, { passive: true });
  update();
  if (ball) ball.addEventListener('click', () => window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
  // 手机：点「目录」展开 / 收起
  const th = toc && toc.querySelector('.bp-toc-h');
  if (th) th.addEventListener('click', () => toc.classList.toggle('is-open'));
  if (toc) toc.addEventListener('click', (e) => { if (e.target.closest('a')) toc.classList.remove('is-open'); });
  // 代码块复制
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.bp-copy');
    if (!b) return;
    const code = b.parentNode.querySelector('code');
    const done = (ok) => { b.textContent = ok ? '已复制' : '复制失败'; setTimeout(() => { b.textContent = '复制'; }, 1400); };
    if (navigator.clipboard) navigator.clipboard.writeText(code.textContent).then(() => done(true), () => done(false));
    else done(false);
  });
  // v1.5：从本站点进来的，「返回博客」 / 分类直接后退到原来的页面（浏览器缓存里的整页，秒回、不重新加载、滚动位置也在）
  document.querySelectorAll('a[href="/#blog"]').forEach((a) => a.addEventListener('click', (e) => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    let ref = null;
    try { ref = document.referrer ? new URL(document.referrer) : null; } catch (x) {}
    if (ref && ref.origin === location.origin && !ref.pathname.startsWith('/blog/') && history.length > 1) {
      e.preventDefault();
      history.back();
    }
  }));
})();
