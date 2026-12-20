/* ==========================================================================
   leibox.js v1.0 — vanilla ports of three LeiBox (https://ui.byunie.com)
   components for this site. No dependencies, no network, defer-loaded.

   Sources and licenses (checked 2026-12-17):
   - LeiBox https://github.com/leishifu666/LeiBox — site notice 「仅供学习使用。
     第三方设计、代码与素材的权利归原权利人所有，使用须遵守其许可。」;
     repo LICENSE.md: MIT + Commons Clause v1.0, Copyright (c) 2026 David Haz.
   1. Border Beam (流光描边) — upstream border-beam@1.4.1, MIT,
      Copyright (c) 2026 Jakub Antalik,
      https://github.com/Jakubantalik/Libraries.dev/tree/main/packages/border-beam
      The beam itself is pure CSS (leibox.css); this file only pauses it
      while the tab is hidden or the works section is off screen
      (upstream also pauses via IntersectionObserver).
   2. Fluid Tooltip (流体提示气泡) — LeiBox original motion-core
      fluid-tooltip.mjs; "retain source notices, no blanket license assigned".
      GSAP expo.out tween replaced by CSS transitions; the two edges of the
      pill move at different speeds so it stretches toward the target.
   3. Image Accordion (弹性图片手风琴) — LeiBox adaptation of Bencho by
      Lorenzo Cabra (https://bencho.dev/blocks/image-accordion), MIT,
      Copyright (c) 2026 Lorenzo Cabra. Same frame-rate-independent spring
      and Gaussian falloff into neighbours; one fixed strip width shared by flex.
   ========================================================================== */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  var reduceQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  function reduced() { return !!(reduceQuery && reduceQuery.matches); }
  function listen(target, type, fn, opts) { if (target && target.addEventListener) target.addEventListener(type, fn, opts || false); }
  function onQueryChange(q, fn) { if (!q) return; if (q.addEventListener) q.addEventListener('change', fn); else if (q.addListener) q.addListener(fn); }

  /* ---------- shared: hidden-tab flag (read by leibox.css) ---------- */
  function syncHidden() { root.toggleAttribute('data-lb-hidden', doc.hidden); }
  listen(doc, 'visibilitychange', syncHidden);
  syncHidden();

  /* ---------- 1. Border Beam: pause when the works section is off screen ---------- */
  function initBeam() {
    var sections = doc.querySelectorAll('.wk');
    if (!sections.length || !('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { e.target.toggleAttribute('data-lb-off', !e.isIntersecting); });
    }, { threshold: 0 });
    sections.forEach(function (s) { io.observe(s); });
  }

  /* ---------- 2. Fluid Tooltip → nav highlight pill ---------- */
  var FT_KEY = 'lb-ft-from';

  function initNav(nav) {
    var links = Array.prototype.slice.call(nav.querySelectorAll('a'));
    if (!links.length) return;
    var pill = doc.createElement('span');
    pill.className = 'lb-ft-pill';
    pill.setAttribute('aria-hidden', 'true');
    nav.insertBefore(pill, nav.firstChild);
    nav.classList.add('lb-ft');

    var current = links.filter(function (a) { return a.getAttribute('aria-current') === 'page'; })[0] || null;
    var at = null;         // link the pill sits on
    var lastL = null;
    var leaveTimer = 0;

    function geometry(link) {
      var l = link.offsetLeft, w = link.offsetWidth;
      return { l: l, r: nav.clientWidth - (l + w), t: link.offsetTop, h: link.offsetHeight };
    }

    function mark(link) {
      links.forEach(function (a) { if (a === link && a !== current) a.setAttribute('data-lb-hint', ''); else a.removeAttribute('data-lb-hint'); });
    }

    function place(link, instant) {
      if (!link) { pill.removeAttribute('data-on'); pill.removeAttribute('data-rest'); at = null; mark(null); return; }
      var g = geometry(link);
      var jump = instant || reduced() || !pill.hasAttribute('data-on');
      if (jump) {
        pill.style.transition = 'none';
      } else {
        // Leading edge travels fast, trailing edge lags: the capsule stretches, then settles.
        var right = lastL === null || g.l >= lastL;
        pill.style.setProperty('--lb-ft-dl', right ? '.56s' : '.34s');
        pill.style.setProperty('--lb-ft-dr', right ? '.34s' : '.56s');
      }
      pill.style.top = g.t + 'px';
      pill.style.height = g.h + 'px';
      pill.style.left = g.l + 'px';
      pill.style.right = g.r + 'px';
      lastL = g.l;
      if (jump) { void pill.offsetWidth; pill.style.transition = ''; }
      pill.setAttribute('data-on', '');
      pill.toggleAttribute('data-rest', link === current);
      at = link;
      mark(link);
    }

    function rest() {
      var focused = links.indexOf(doc.activeElement) >= 0 ? doc.activeElement : null;
      place(focused || current, false);
    }

    function cancelLeave() { if (leaveTimer) { clearTimeout(leaveTimer); leaveTimer = 0; } }
    function scheduleRest() { cancelLeave(); leaveTimer = setTimeout(function () { leaveTimer = 0; rest(); }, 75); }

    links.forEach(function (link) {
      listen(link, 'pointerenter', function (e) { if (e.pointerType === 'touch') return; cancelLeave(); place(link, false); });
      listen(link, 'focus', function () { cancelLeave(); place(link, false); });
      listen(link, 'blur', scheduleRest);
      listen(link, 'click', function () {
        if (link === current || !current) return;
        try { sessionStorage.setItem(FT_KEY, String(links.indexOf(current))); } catch (x) { /* private mode */ }
      });
    });
    listen(nav, 'pointerleave', function (e) { if (e.pointerType !== 'touch') scheduleRest(); });
    listen(nav, 'keydown', function (e) { if (e.key === 'Escape') { cancelLeave(); place(current, false); } });

    function refit() { if (at) place(at, true); else place(current, true); }
    // 单页切换（app.js）：当前栏目变了，胶囊滑过去
    listen(doc, 'hk:nav', function () {
      current = links.filter(function (a) { return a.getAttribute('aria-current') === 'page'; })[0] || null;
      cancelLeave(); place(current, false);
    });
    if ('ResizeObserver' in window) new ResizeObserver(refit).observe(nav);
    else listen(window, 'resize', refit);
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(refit);
    onQueryChange(reduceQuery, refit);

    // Arriving from another page: start where the pill was and glide to this page's item.
    var from = null;
    try { from = sessionStorage.getItem(FT_KEY); sessionStorage.removeItem(FT_KEY); } catch (x) { from = null; }
    var start = from !== null ? links[Number(from)] : null;
    if (start && current && start !== current && !reduced()) {
      place(start, true);
      pill.removeAttribute('data-rest');
      requestAnimationFrame(function () { requestAnimationFrame(function () { if (at === start) place(current, false); }); });
    } else {
      place(current, true);
    }
  }

  /* ---------- 3. Image Accordion (spring + Gaussian falloff) ---------- */
  var ACC = { open: 50, reach: 35, bounce: 18 };   // upstream ranges 0–100; bounce raised a little for a more elastic feel
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }

  function initAccordion(strip) {
    var buttons = Array.prototype.slice.call(strip.querySelectorAll('.lb-acc-cell'));
    if (!buttons.length) return;
    var narrow = window.matchMedia ? window.matchMedia('(max-width: 700px)') : null;
    var cells = buttons.map(function (b) { return { button: b, value: 0, target: 0, velocity: 0 }; });
    var hovered = -1, focused = -1, pinned = -1, frame = 0, prev = 0, lastPointer = '';

    function isNarrow() { return !!(narrow && narrow.matches); }

    function paint() {
      var lift = 0.4 + ACC.open * 0.028;
      cells.forEach(function (c) {
        // A flex-grow value must stay positive even when the spring overshoots.
        c.button.style.flexGrow = Math.max(0.05, 1 + lift * c.value / 100).toFixed(4);
      });
    }

    function settle() {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      cells.forEach(function (c) { c.value = c.target; c.velocity = 0; });
      paint();
    }

    // Frames, not milliseconds: damping is raised to dt so a dropped frame decays the same energy.
    function step(time) {
      var dt = prev ? clamp((time - prev) / 16.67, 0, 2.5) : 1;
      prev = time;
      var tune = ACC.bounce / 100;
      var stiffness = 0.08 + tune * 0.16;
      var decay = Math.pow(0.62 + tune * 0.2, dt);
      var moving = false;
      cells.forEach(function (c) {
        c.velocity = (c.velocity + (c.target - c.value) * stiffness * dt) * decay;
        c.value += c.velocity * dt;
        if (Math.abs(c.target - c.value) < 0.02 && Math.abs(c.velocity) < 0.02) { c.value = c.target; c.velocity = 0; }
        else moving = true;
      });
      paint();
      frame = moving ? requestAnimationFrame(step) : 0;
    }

    function sync() {
      var sel = -1;   // a tab strip (兴趣) keeps its selected panel open at rest
      buttons.forEach(function (b, i) { if (b.getAttribute('aria-selected') === 'true') sel = i; });
      var active = hovered >= 0 ? hovered : focused >= 0 ? focused : pinned >= 0 ? pinned : sel;
      var reach = 0.35 + ACC.reach * 0.009;
      cells.forEach(function (c, i) {
        c.target = active < 0 ? 0 : 100 * Math.exp(-Math.pow(Math.abs(i - active) / reach, 2));
        c.button.toggleAttribute('data-open', i === active);
        if (c.button.getAttribute('role') !== 'tab') c.button.setAttribute('aria-pressed', String(i === pinned));
      });
      if (isNarrow()) {   // narrow screens scroll horizontally; CSS fixes the widths
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
        cells.forEach(function (c) { c.button.style.flexGrow = ''; });
        return;
      }
      if (reduced() || doc.hidden) { settle(); return; }
      if (!frame && cells.some(function (c) { return c.value !== c.target || c.velocity !== 0; })) {
        prev = 0;
        frame = requestAnimationFrame(step);
      }
    }

    function indexOf(node) {
      var cell = node && node.closest ? node.closest('.lb-acc-cell') : null;
      return buttons.indexOf(cell);
    }

    listen(strip, 'pointerover', function (e) {
      if (e.pointerType === 'touch') return;
      var i = indexOf(e.target);
      if (i < 0 || i === hovered) return;
      hovered = i; sync();
    });
    listen(strip, 'pointerout', function (e) {
      if (strip.contains(e.relatedTarget)) return;
      hovered = -1; sync();
    });
    listen(strip, 'pointerdown', function (e) { lastPointer = e.pointerType || ''; });
    listen(strip, 'pointercancel', function () { hovered = -1; sync(); });
    listen(strip, 'focusin', function (e) {
      var i = indexOf(e.target);
      if (i < 0) return;
      var visible = true;
      try { visible = e.target.matches(':focus-visible'); } catch (x) { visible = true; }
      if (!visible) return;
      hovered = -1; focused = i; sync();
      if (isNarrow() && e.target.scrollIntoView) e.target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
    });
    listen(strip, 'focusout', function () { focused = -1; sync(); });
    // Touch / keyboard press pins a panel; pressing it again releases it.
    listen(strip, 'click', function (e) {
      var i = indexOf(e.target);
      if (i < 0) return;
      if (e.detail !== 0 && lastPointer !== 'touch') return;   // a mouse hover already opens it
      hovered = -1;
      pinned = pinned === i ? -1 : i;
      sync();
    });
    // Arrow keys move between panels (roving through the row).
    listen(strip, 'keydown', function (e) {
      var i = indexOf(e.target), n = buttons.length, next = -1;
      if (i < 0) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % n;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i + n - 1) % n;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = n - 1;
      else if (e.key === 'Escape') { pinned = -1; e.target.blur(); sync(); return; }
      if (next < 0) return;
      e.preventDefault();
      buttons[next].focus();
    });
    listen(doc, 'visibilitychange', function () { if (doc.hidden) { hovered = -1; sync(); } });
    listen(strip, 'lb:sync', function () { pinned = -1; sync(); });
    onQueryChange(reduceQuery, sync);
    onQueryChange(narrow, function () { settle(); sync(); });

    sync();
  }

  function init() {
    initBeam();
    Array.prototype.forEach.call(doc.querySelectorAll('.site-header .nav-capsule'), initNav);
    Array.prototype.forEach.call(doc.querySelectorAll('.lb-acc'), initAccordion);
  }

  if (doc.readyState === 'loading') listen(doc, 'DOMContentLoaded', init);
  else init();
})();
