/* 兴趣页 · 红莲：弑神 舞台 · 刀气特效层
   - 离线渲染的三段叠加视频（纯黑底，CSS mix-blend-mode: screen 叠在人物上）：
     fx-1to2 = action 0–4.8s，fx-2to1 = action 7.0–10.03s，fx-idle2 = idle_02 循环 5.33s
   - 只听 stage.js 发出的事件：nk:segment（过渡开始）/ nk:state（当前模式与形态），不改 stage.js
   - 视频画面 = Spine 视口（含上下 2% 留白）按 16:9 扩出去的范围；舞台不是 16:9 时（手机 4:5 / 4:3），
     按 Spine 的 contain 规则重新算视频框，保证特效和人物对齐
   - 战斗（瞄准）剑气：qi-1（0.8s，向前挥出：在刀身上成形，再往场景深处飞远、变小、淡出）。stage.js 每挥一刀发
     nk:fire {index}，不论 index 都放 qi-1；两个 video（都是 qi-1）轮流从头播，连点时上一刀继续播完、可以重叠；视频画面 = 瞄准视口（x -1950 y -420 w 3820 h 1880，上 28% 下 2% 左右 2% 留白）
     按 16:9 扩出去的范围；第一次进入战斗模式才预加载；全身模式隐藏；每刀附带一次很淡的舞台红闪
   - 离开视口 / 切后台暂停；系统开启「减少动态效果」时不加载特效 */
(() => {
  const stage = document.querySelector('.nk-stage');
  if (!stage) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const base = (stage.dataset.base || '../assets/nikke/c472/') + 'fx/';
  // Spine 视口（stage.js PARTS.stand）：x -2110 y -260 w 4020 h 2800，上下各 2% 留白，左右 0
  const BOX_W = 4020;
  const BOX_H = 2800 * 1.04;
  const VID_W = BOX_H * 16 / 9;  // 视频覆盖的世界宽度（以 box 中心向两侧扩成 16:9）
  const VID_H = BOX_H;

  // 瞄准视口（stage.js COMBAT + aim x）：x -1950 y -420 w 3820 h 1880，上 28% 下 2% 左右各 2%
  const QBOX_W = 3820 * 1.04;               // 3972.8
  const QBOX_H = 1880 * 1.30;               // 2444
  const QVID_W = QBOX_H * 16 / 9;           // 4344.9：以 box 中心（世界 -40, 764.4）向两侧扩成 16:9
  const QVID_H = QBOX_H;
  const QBOX_CX = -40, QBOX_CY = 764.4;     // box 中心（世界坐标，y 向上）
  const FLASH_AT = [800, 550];              // 红闪中心 = 刀身附近（世界坐标）
  const FLASH_DELAY = 85;                   // 剑气在片段里 0.085s 出刀

  const clips = {};
  ['fx-1to2', 'fx-2to1', 'fx-idle2'].forEach((name) => {
    const v = document.createElement('video');
    v.className = 'nk-fx';
    v.dataset.clip = name;
    v.muted = true;
    v.defaultMuted = true;
    v.playsInline = true;
    v.setAttribute('muted', '');
    v.setAttribute('playsinline', '');
    v.setAttribute('aria-hidden', 'true');
    v.preload = 'none';
    v.disablePictureInPicture = true;
    if (name === 'fx-idle2') v.loop = true;
    [['webm', 'video/webm'], ['mp4', 'video/mp4']].forEach(([ext, type]) => {
      const s = document.createElement('source');
      s.src = base + name + '.' + ext;
      s.type = type;
      v.appendChild(s);
    });
    clips[name] = v;
  });

  // 放在人物画布之后、按钮和提示之前
  const anchor = stage.querySelector('.nk-modes') || stage.querySelector('.nk-hint');
  Object.values(clips).forEach((v) => stage.insertBefore(v, anchor));

  // ---- 剑气：两个独立 video，不进 clips（不受全身特效的 hideAll 影响） ----
  const qi = ['qi-1', 'qi-1'].map((name) => {
    const v = document.createElement('video');
    v.className = 'nk-fx nk-fx--qi';
    v.dataset.clip = name;
    v.muted = true;
    v.defaultMuted = true;
    v.playsInline = true;
    v.setAttribute('muted', '');
    v.setAttribute('playsinline', '');
    v.setAttribute('aria-hidden', 'true');
    v.preload = 'none';
    v.disablePictureInPicture = true;
    [['webm', 'video/webm'], ['mp4', 'video/mp4']].forEach(([ext, type]) => {
      const s = document.createElement('source');
      s.src = base + name + '.' + ext;
      s.type = type;
      v.appendChild(s);
    });
    v.addEventListener('ended', () => v.classList.remove('is-on'));
    stage.insertBefore(v, anchor);
    return v;
  });
  const flash = document.createElement('div');
  flash.className = 'nk-qi-flash';
  flash.setAttribute('aria-hidden', 'true');
  stage.insertBefore(flash, anchor);
  let qiWarmed = false;
  let qiTimers = [];
  let qiNext = 0;          // 两个 qi-1 video 轮流用

  function warmQi() {
    if (qiWarmed) return;
    qiWarmed = true;
    // 两个元素同一个文件：先预加载一个，另一个第一次用到时走缓存
    qi[0].preload = 'auto';
    qi[0].load();
  }

  function stopQi() {
    qiTimers.forEach(clearTimeout);
    qiTimers = [];
    qi.forEach((v) => { v.classList.remove('is-on'); if (!v.paused) v.pause(); });
  }

  function fireQi() {
    const v = qi[qiNext];
    qiNext = 1 - qiNext;
    warmQi();
    if (v.preload !== 'auto') { v.preload = 'auto'; v.load(); }
    try { v.currentTime = 0; } catch (err) { /* 元数据未到 */ }
    v.classList.add('is-on');
    const p = v.play();
    if (p && p.catch) p.catch(() => v.classList.remove('is-on'));
    // 很淡、很短的舞台红闪（只动 opacity，合成层完成）
    if (flash.animate) {
      qiTimers.push(setTimeout(() => {
        flash.animate([{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }],
          { duration: 220, easing: 'ease-out' });
      }, FLASH_DELAY));
    }
  }

  let state = { mode: 'stand', standForm: 1 };
  let current = null;      // 正在显示的 video
  let segment = null;      // 正在播放的过渡 { video, timer }
  let visible = false;
  let warmed = false;

  function layout() {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!w || !h) return;
    const k = Math.min(w / BOX_W, h / BOX_H);  // 和 spine-player 的 contain 缩放一致
    const vw = VID_W * k;
    const vh = VID_H * k;
    const left = (w - vw) / 2 + 'px';
    const top = (h - vh) / 2 + 'px';
    Object.values(clips).forEach((v) => {
      v.style.inset = 'auto';
      v.style.left = left;
      v.style.top = top;
      v.style.width = vw + 'px';
      v.style.height = vh + 'px';
    });
    // 剑气：同样的 contain 规则，但用瞄准视口
    const q = Math.min(w / QBOX_W, h / QBOX_H);
    const qw = QVID_W * q;
    const qh = QVID_H * q;
    qi.forEach((v) => {
      v.style.inset = 'auto';
      v.style.left = (w - qw) / 2 + 'px';
      v.style.top = (h - qh) / 2 + 'px';
      v.style.width = qw + 'px';
      v.style.height = qh + 'px';
    });
    const fx = w / 2 + (FLASH_AT[0] - QBOX_CX) * q;
    const fy = h / 2 - (FLASH_AT[1] - QBOX_CY) * q;
    flash.style.setProperty('--qx', (fx / w * 100).toFixed(1) + '%');
    flash.style.setProperty('--qy', (fy / h * 100).toFixed(1) + '%');
  }

  function warm() {
    if (warmed) return;
    warmed = true;
    Object.values(clips).forEach((v) => { v.preload = 'auto'; v.load(); });
  }

  function play(v) {
    if (!visible) return;
    const p = v.play();
    if (p && p.catch) p.catch(() => {});
  }

  function hideAll(except) {
    Object.values(clips).forEach((v) => {
      if (v === except) return;
      v.classList.remove('is-on');
      if (!v.paused) v.pause();
    });
  }

  function show(v, fromStart) {
    hideAll(v);
    current = v;
    if (fromStart) {
      try { v.currentTime = 0; } catch (err) { /* 还没加载元数据时忽略 */ }
    }
    v.classList.add('is-on');
    play(v);
  }

  function stopAll() {
    current = null;
    hideAll(null);
  }

  // 过渡结束后的落点：全身形态二 → 循环 idle2；其它 → 不显示
  function settle() {
    segment = null;
    if (state.mode === 'stand' && state.standForm === 2) show(clips['fx-idle2'], true);
    else stopAll();
  }

  function endSegment(seg) {
    if (segment !== seg) return;
    clearTimeout(seg.timer);
    seg.video.removeEventListener('ended', seg.onEnded);
    settle();
  }

  stage.addEventListener('nk:segment', (e) => {
    const d = e.detail || {};
    warm();
    if (segment) { clearTimeout(segment.timer); segment.video.removeEventListener('ended', segment.onEnded); }
    const v = clips[d.to === 2 ? 'fx-1to2' : 'fx-2to1'];
    const seg = { video: v };
    seg.onEnded = () => endSegment(seg);
    // 兜底：视频没能播放（解码失败等）也按过渡时长收尾；离屏暂停时顺延
    const arm = () => {
      clearTimeout(seg.timer);
      seg.timer = setTimeout(() => {
        if (!visible || (!v.paused && !v.ended)) { arm(); return; }
        endSegment(seg);
      }, (d.ms || 4800) + 1200);
    };
    segment = seg;
    v.addEventListener('ended', seg.onEnded);
    arm();
    show(v, true);
  });

  stage.addEventListener('nk:fire', (e) => {
    const d = e.detail || {};
    if (state.mode !== 'combat' || !visible) return;
    fireQi();
  });

  stage.addEventListener('nk:state', (e) => {
    const d = e.detail || {};
    state = { mode: d.mode, standForm: d.standForm };
    if (state.mode === 'combat') warmQi();
    else stopQi();
    if (state.mode !== 'stand') {
      if (segment) { clearTimeout(segment.timer); segment.video.removeEventListener('ended', segment.onEnded); segment = null; }
      stopAll();
      return;
    }
    if (segment) return;  // 过渡中：等它播完再决定
    if (state.standForm === 2) {
      warm();
      if (current !== clips['fx-idle2']) show(clips['fx-idle2'], true);
    } else {
      stopAll();
    }
  });

  function setVisible(on) {
    visible = on;
    if (on) {
      warm();
      if (current) play(current);
    } else {
      Object.values(clips).forEach((v) => { if (!v.paused) v.pause(); });
      stopQi();  // 剑气只有 0.8s，离屏就直接收掉，回来不补播
    }
  }

  const io = new IntersectionObserver((entries) => {
    setVisible(entries[0].isIntersecting && !document.hidden);
  }, { rootMargin: '120px' });
  io.observe(stage);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) setVisible(false);
    else {
      const r = stage.getBoundingClientRect();
      setVisible(r.bottom > 0 && r.top < innerHeight);
    }
  });

  if (window.ResizeObserver) new ResizeObserver(layout).observe(stage);
  else window.addEventListener('resize', layout);
  layout();
})();
