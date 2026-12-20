/* 首页人物面板 v1.1：整页指针视差 + 两层 Canvas 雨（后景 / 前景）
   省资源：DPR 最高 1.5、约 30fps、面板不在视口或标签页隐藏时暂停；
   prefers-reduced-motion 时只画一帧静止的雨，不做视差。 */
(() => {
  const visual = document.querySelector('.hero-visual');
  if (!visual) return;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');

  /* ---------- 指针视差：只更新 --px / --py 两个变量 ---------- */
  let parallaxFrame = 0;
  let targetX = 0;
  let targetY = 0;

  function applyParallax() {
    parallaxFrame = 0;
    visual.style.setProperty('--px', targetX.toFixed(2) + 'px');
    visual.style.setProperty('--py', targetY.toFixed(2) + 'px');
  }

  function scheduleParallax() {
    if (!parallaxFrame) parallaxFrame = window.requestAnimationFrame(applyParallax);
  }

  /* v1.1：整页都能带动视差（以前只认人物面板）。按视口位置换算，幅度不变：±8px / ±6px */
  window.addEventListener('pointermove', (event) => {
    if (reduceMotion.matches || !finePointer.matches || event.pointerType === 'touch') return;
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    targetX = Math.max(-1, Math.min(1, (event.clientX / w - 0.5) * 2)) * 8;
    targetY = Math.max(-1, Math.min(1, (event.clientY / h - 0.5) * 2)) * 6;
    scheduleParallax();
  }, { passive: true });

  function resetParallax() {
    targetX = 0;
    targetY = 0;
    scheduleParallax();
  }

  // 指针离开窗口 / 窗口失焦：回正
  document.documentElement.addEventListener('pointerleave', resetParallax);
  window.addEventListener('blur', resetParallax);
  if (reduceMotion.addEventListener) {
    reduceMotion.addEventListener('change', () => { if (reduceMotion.matches) resetParallax(); });
  }

  /* ---------- Canvas 雨 ---------- */
  const backCanvas = visual.querySelector('.rain-back');
  const frontCanvas = visual.querySelector('.rain-front');
  if (!backCanvas || !frontCanvas || !backCanvas.getContext) return;

  const DPR = Math.min(window.devicePixelRatio || 1, 1.5);
  const rand = (a, b) => a + Math.random() * (b - a);

  /* z：深度，0 远 → 1 近；越近越长、越快、越亮、越粗 */
  function createRain(canvas, opt) {
    const ctx = canvas.getContext('2d');
    let w = 0;
    let h = 0;
    let drops = [];
    const splashes = [];

    function reset(d, fromTop) {
      d.z = rand(opt.zMin, opt.zMax);
      d.len = 7 + d.z * 24;
      d.speed = 420 + d.z * 860;
      d.alpha = opt.alpha * (0.35 + d.z * 0.65);
      d.width = 0.5 + d.z * 1.1;
      d.x = rand(-0.15 * w, w);
      d.y = fromTop ? rand(-h * 0.25, -d.len) : rand(0, h);
      return d;
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      w = Math.max(1, rect.width);
      h = Math.max(1, rect.height);
      canvas.width = Math.round(w * DPR);
      canvas.height = Math.round(h * DPR);
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      const count = Math.round(w * opt.density);
      drops = Array.from({ length: count }, () => reset({}, false));
    }

    function draw(dt) {
      ctx.clearRect(0, 0, w, h);
      ctx.lineCap = 'round';

      for (const d of drops) {
        const dy = d.speed * dt;
        d.x += dy * opt.wind;
        d.y += dy;
        if (d.y - d.len > h) {
          if (opt.splash && Math.random() < 0.22) {
            splashes.push({ x: d.x, y: h - rand(6, 40), r: 0, alpha: d.alpha * 0.9 });
          }
          reset(d, true);
        }
        ctx.strokeStyle = `rgba(232, 234, 232, ${d.alpha.toFixed(3)})`;
        ctx.lineWidth = d.width;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - d.len * opt.wind, d.y - d.len);
        ctx.stroke();
      }

      for (let i = splashes.length - 1; i >= 0; i -= 1) {
        const s = splashes[i];
        s.r += dt * 26;
        s.alpha -= dt * 1.1;
        if (s.alpha <= 0) {
          splashes.splice(i, 1);
          continue;
        }
        ctx.strokeStyle = `rgba(232, 234, 232, ${s.alpha.toFixed(3)})`;
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.ellipse(s.x, s.y, s.r, s.r * 0.28, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    return { resize, draw };
  }

  const layers = [
    // 后景雨：多、细、慢、淡，在人物身后
    createRain(backCanvas, { zMin: 0, zMax: 0.45, density: 0.11, alpha: 0.32, wind: 0.2 }),
    // 前景雨：少、粗、快、亮，挡在人物前面，偶尔溅起水花
    createRain(frontCanvas, { zMin: 0.6, zMax: 1, density: 0.025, alpha: 0.5, wind: 0.22, splash: true }),
  ];

  visual.classList.add('has-canvas-rain');

  let running = false;
  let inView = true;
  let last = 0;
  let acc = 0;
  const STEP = 1 / 30;

  function tick(now) {
    if (!running) return;
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    acc += dt;
    if (acc >= STEP) {
      layers.forEach((layer) => layer.draw(Math.min(acc, 0.1)));
      acc = 0;
    }
    window.requestAnimationFrame(tick);
  }

  function update() {
    const shouldRun = inView && !document.hidden && !reduceMotion.matches;
    if (shouldRun && !running) {
      running = true;
      last = performance.now();
      window.requestAnimationFrame(tick);
    } else if (!shouldRun) {
      running = false;
      if (reduceMotion.matches) layers.forEach((layer) => layer.draw(0));
    }
  }

  function resizeAll() {
    layers.forEach((layer) => layer.resize());
    if (!running) layers.forEach((layer) => layer.draw(0));
  }

  if ('ResizeObserver' in window) {
    new ResizeObserver(resizeAll).observe(visual);
  } else {
    window.addEventListener('resize', resizeAll);
  }
  resizeAll();

  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      inView = entries[0].isIntersecting;
      update();
    }).observe(visual);
  }

  document.addEventListener('visibilitychange', update);
  if (reduceMotion.addEventListener) reduceMotion.addEventListener('change', update);
  update();
})();
