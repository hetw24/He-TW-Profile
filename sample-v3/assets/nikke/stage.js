/* 兴趣页 · 红莲：弑神 舞台
   - v2.2：手机（触屏且宽度 ≤ 1024）不加载 Spine，改为静态分层（见下方 lite()），电脑端不变
   - 背景：离线渲染的 21.3 秒无缝循环视频（游戏原场景）
   - 人物：Spine 4.1（GameKee 同款 HD 素材），右侧「全身 / 战斗」两个按钮切换
     · 全身：点击人物 → 形态 1（披袍）播放过渡动画变成形态 2（拔刀），再点击 → 过渡回形态 1；不点就待机
     · 战斗：点击人物 → 掩体 ⇄ 瞄准，带 to_aim / to_cover 过渡；不开火
   - v2.0：页面打开时不下载任何舞台文件（连引擎和背景封面都不下）；页面加载完、浏览器空闲、舞台在视口里，
     才显示加载层并开始下载，进度条按字节实时走；全部就绪后加载层淡出
   - 省性能：进入视口才加载；离开视口 / 切后台就停；最高 60fps；只画当前看得见的那一个；
     战斗素材第一次点「战斗」才下载；骨骼 gzip 存放，浏览器里解压 */
(() => {
  const stage = document.querySelector('.nk-stage');
  if (!stage) return;

  const base = stage.dataset.base;  // ../assets/nikke/c472/
  const OFFLINE = location.protocol === 'file:';  // 双击打开：改用 offline-*.js 内嵌数据
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const video = stage.querySelector('.nk-bg');
  const hint = stage.querySelector('.nk-hint');
  const assetRoot = base.replace(/c472\/$/, '');  // ../assets/nikke/
  const modeButtons = Array.from(stage.querySelectorAll('[data-mode]'));

  // 全身「action」动画 10 秒 = 1→2（0–4.8s）+ 形态 2 停留 + 2→1（7.0–10.03s），按段截取
  const STAND_1_TO_2 = [0, 4.8];
  const STAND_2_TO_1 = [7.0, null];

  // 视口 = 实测包围盒（含过渡动画）；掩体和瞄准两套骨骼原点不一致，瞄准的视口右移 450 让身体对齐，切换时人物不跳
  const COMBAT = { y: -420, width: 3820, height: 1880, padTop: '28%', padBottom: '2%', padLeft: '2%', padRight: '2%' };
  const PARTS = {
    stand: { idle: 'idle', viewport: { x: -2110, y: -260, width: 4020, height: 2800, padTop: '2%', padBottom: '2%', padLeft: '0%', padRight: '0%' } },
    cover: { idle: 'cover_idle', viewport: Object.assign({ x: -2400 }, COMBAT) },
    aim: { idle: 'aim_idle', viewport: Object.assign({ x: -1950 }, COMBAT) }
  };

  const players = {};
  let mode = 'stand';        // stand | combat
  let standForm = 1;         // 1 披袍 / 2 拔刀
  let combatPose = 'cover';  // cover | aim
  let busy = false;
  let visible = false;
  let rafId = 0;
  let last = 0;
  const FRAME = 1000 / 62;  // 跟随屏幕刷新，最高约 60fps（高刷屏也不超过）

  const shown = () => (mode === 'stand' ? 'stand' : combatPose);
  const host = (part) => stage.querySelector('.nk-char--' + part);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // 给特效层（stage-fx.js）的钩子：nk:segment 过渡开始；nk:state 当前显示的模式/形态
  const emit = (type, detail) => stage.dispatchEvent(new CustomEvent(type, { detail }));
  const emitState = () => emit('nk:state', { mode, standForm, combatPose });

  function gunzipUrl(bytes) {
    let blob = new Blob([bytes]);
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
      return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).blob().then((b) => URL.createObjectURL(b));
    }
    return Promise.resolve(URL.createObjectURL(blob));
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = src;
      el.onload = resolve;
      el.onerror = () => reject(new Error('load ' + src));
      document.head.appendChild(el);
    });
  }

  // ---------- 加载层：进度条 + 当前步骤 ----------
  // 各文件的大致字节数，只当进度权重用（服务器压缩后 content-length 不准，就按这里算）
  const SIZE = {
    engine: 234064, poster: 68468,
    stand: { skel: 1813247, atlas: 27749, tex: 1978706 },
    cover: { skel: 143895, atlas: 10484, tex: 909452 },
    aim: { skel: 126205, atlas: 9650, tex: 836578 }
  };
  // 加载页（整屏）由 interests.js 提供：window.IxLoader；单独使用舞台时退化为不显示
  const NOOP = () => {};
  // 只有当前显示的是红莲时才操作加载页（中途返回、切到别的条目时，后台下载不去盖住别人的画面）
  const IX = window.IxLoader;
  const mine = () => !document.body.dataset.ix || document.body.dataset.ix === 'scarlet';
  const loader = IX ? {
    open: (t) => mine() && IX.open(t),
    set: (f, t) => mine() && IX.set(f, t),
    close: () => mine() && IX.close(),
    fail: (t) => mine() && IX.fail(t)
  } : { open: NOOP, set: NOOP, close: NOOP, fail: NOOP };

  // ---------- v2.2 手机（触屏且宽度 ≤ 1024）：不加载 Spine，改为静态分层场景（同折木的做法） ----------
  // 背景封面（轻微模糊）→ 后层花瓣 → 人物抠图（预渲染的 4 个姿势，点人物切换、交叉淡入）→ 前层花瓣
  // 只下载约 0.36MB（封面 + 收刀立绘），其余三张就绪后空闲时再下；电脑端仍是 Spine 动态
  const LITE = window.matchMedia('(pointer: coarse) and (max-width: 1024px)').matches || /[?&]lite\b/.test(location.search);
  if (LITE) { lite(); return; }

  function lite() {
    stage.classList.add('is-lite');
    if (video) video.remove();  // 背景视频（2.4MB）也不下载
    const L = base + 'lite/';
    const mk = (tag, cls) => { const n = document.createElement(tag); n.className = cls; return n; };
    const bg = mk('img', 'nk-lite-bg');
    bg.alt = ''; bg.decoding = 'async'; bg.dataset.src = base + 'bg-poster.webp';
    const back = mk('canvas', 'nk-petals nk-petals--back');
    const front = mk('canvas', 'nk-petals nk-petals--front');
    const figs = {};
    ['stand-1', 'stand-2', 'cover', 'aim'].forEach((k) => {
      const im = mk('img', 'nk-lite-fig nk-lite-fig--' + k.split('-')[0]);
      im.alt = ''; im.decoding = 'async'; im.dataset.src = L + k + '.webp';
      figs[k] = im;
    });
    const before = stage.querySelector('.nk-modes');
    [bg, back, figs['stand-1'], figs['stand-2'], figs.cover, figs.aim, front].forEach((n) => stage.insertBefore(n, before));
    [bg, back, front].concat(Object.values(figs)).forEach((n) => n.setAttribute('aria-hidden', 'true'));

    const pending = new Map();
    const get = (im) => {
      if (!pending.has(im)) {
        pending.set(im, new Promise((res, rej) => {
          im.onload = () => (im.decode ? im.decode().catch(() => {}) : Promise.resolve()).then(() => res(im));
          im.onerror = () => { pending.delete(im); im.removeAttribute('src'); rej(new Error('img')); };
          im.src = im.dataset.src;
        }));
      }
      return pending.get(im);
    };

    let liteMode = 'stand', form = 1, pose = 'cover', ready = false, started = false, visible = false;
    const key = () => (liteMode === 'stand' ? 'stand-' + form : pose);
    function paint() {
      Object.keys(figs).forEach((k) => figs[k].classList.toggle('is-on', k === key()));
      modeButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === liteMode)));
      hint.textContent = '花无十日红 · ' + (liteMode === 'stand' ? (form === 1 ? '收刀' : '出鞘') : (pose === 'cover' ? '掩体' : '瞄准'));
    }
    async function go(next) {
      const was = [liteMode, form, pose];
      next();
      try { await get(figs[key()]); paint(); }
      catch (e) { [liteMode, form, pose] = was; }
    }

    function boot() {
      loader.open('载入图片');
      let got = 0;
      const step = (w) => () => { got += w; loader.set(got * 0.96, '载入图片'); };
      loader.set(0.05, '载入图片');
      Promise.all([get(bg).then(step(0.2)), get(figs['stand-1']).then(step(0.8))]).then(() => {
        ready = true;
        stage.classList.add('is-ready');
        paint();
        petals.init();
        loader.close();
        if (visible) petals.start();
        const rest = () => ['stand-2', 'cover', 'aim'].forEach((k) => get(figs[k]).catch(() => {}));
        window.requestIdleCallback ? requestIdleCallback(rest, { timeout: 2000 }) : setTimeout(rest, 600);
      }).catch(() => { started = false; loader.fail('加载失败 · 点击重试'); });
    }

    modeButtons.forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (ready && b.dataset.mode !== liteMode) go(() => { liteMode = b.dataset.mode; });
    }));
    const toggle = () => go(() => { if (liteMode === 'stand') form = form === 1 ? 2 : 1; else pose = pose === 'cover' ? 'aim' : 'cover'; });
    stage.addEventListener('click', (e) => { if (ready && !e.target.closest('.nk-modes')) toggle(); });
    stage.addEventListener('keydown', (e) => {
      if (!ready || e.target !== stage || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault(); toggle();
    });
    document.addEventListener('ix:retry', (e) => {
      if (e.detail !== 'scarlet') return;
      if (!ready) { started = true; boot(); } else loader.close();
    });

    // 两层花瓣：红色花瓣斜向飘落、轻微翻转；DPR ≤ 1.5、约 30fps，看不见 / 切后台就停
    const petals = (() => {
      const DPR = Math.min(window.devicePixelRatio || 1, 1.5);
      const rnd = (a, b) => a + Math.random() * (b - a);
      let layers = [], raf = 0, last = 0, acc = 0, running = false;
      function layer(cv, o) {
        const ctx = cv.getContext('2d');
        let w = 1, h = 1, list = [], t = 0;
        const reset = (m, any) => {
          m.z = rnd(o.zMin, o.zMax); m.s = o.size * (0.55 + m.z);
          m.x = any ? rnd(-0.1, 1.1) * w : rnd(0.1, 1.3) * w;
          m.y = any ? rnd(0, h) : -12;
          m.vx = -rnd(8, 22) * (0.5 + m.z); m.vy = rnd(14, 30) * (0.5 + m.z);
          m.r = rnd(0, 6.28); m.vr = rnd(-1.4, 1.4); m.ph = rnd(0, 6.28);
          m.c = Math.random() < 0.7 ? '214, 48, 70' : '255, 150, 165';
          m.a = o.alpha * rnd(0.5, 1);
          return m;
        };
        return {
          resize() {
            const r = cv.getBoundingClientRect();
            w = Math.max(1, r.width); h = Math.max(1, r.height);
            cv.width = Math.round(w * DPR); cv.height = Math.round(h * DPR);
            ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
            list = []; for (let i = 0, n = Math.round(w * h * o.density / 10000); i < n; i++) list.push(reset({}, true));
          },
          draw(dt) {
            t += dt;
            ctx.clearRect(0, 0, w, h);
            for (const m of list) {
              m.x += (m.vx + Math.sin(t * 0.9 + m.ph) * 10) * dt;
              m.y += m.vy * dt;
              m.r += m.vr * dt;
              if (m.y > h + 14 || m.x < -14) reset(m, false);
              const flip = Math.abs(Math.cos(t * 1.3 + m.ph));
              ctx.save();
              ctx.translate(m.x, m.y); ctx.rotate(m.r); ctx.scale(1, 0.35 + 0.65 * flip);
              ctx.fillStyle = 'rgba(' + m.c + ', ' + m.a.toFixed(3) + ')';
              ctx.beginPath(); ctx.ellipse(0, 0, m.s, m.s * 0.55, 0, 0, 6.2832); ctx.fill();
              ctx.restore();
            }
          }
        };
      }
      function tick(now) {
        if (!running) return;
        const dt = Math.min((now - last) / 1000, 0.1); last = now; acc += dt;
        if (acc >= 1 / 30) { layers.forEach((l) => l.draw(Math.min(acc, 0.1))); acc = 0; }
        raf = requestAnimationFrame(tick);
      }
      return {
        init() {
          if (layers.length || !back.getContext) return;
          layers = [
            layer(back, { zMin: 0, zMax: 0.5, density: 0.5, alpha: 0.55, size: 3 }),
            layer(front, { zMin: 0.7, zMax: 1, density: 0.08, alpha: 0.8, size: 5.5 })
          ];
          const resize = () => { layers.forEach((l) => l.resize()); if (!running) layers.forEach((l) => l.draw(0)); };
          if ('ResizeObserver' in window) new ResizeObserver(resize).observe(stage); else window.addEventListener('resize', resize);
          resize();
        },
        start() {
          if (running || !layers.length || reduce || document.hidden) return;
          running = true; last = performance.now(); raf = requestAnimationFrame(tick);
        },
        stop() { running = false; cancelAnimationFrame(raf); }
      };
    })();

    new IntersectionObserver((entries) => {
      visible = entries[0].isIntersecting && !document.hidden;
      if (visible && !started) { started = true; boot(); }
      if (ready) visible ? petals.start() : petals.stop();
    }, { rootMargin: '120px' }).observe(stage);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) petals.stop();
      else if (visible && ready) petals.start();
    });
  }

  // 一组下载共用一条进度条：每个文件按权重计入
  function tracker(total, label) {
    const got = {};
    return (key, bytes, weight) => {
      got[key] = Math.min(bytes, weight);
      let sum = 0;
      for (const k in got) sum += got[k];
      loader.set(sum / total * 0.96, label);  // 留最后 4% 给解压 / 建模型
    };
  }

  async function fetchBytes(url, weight, key, report) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(url + ' ' + res.status);
    if (!res.body || !res.body.getReader) {
      const buf = new Uint8Array(await res.arrayBuffer());
      report && report(key, weight, weight);
      return buf;
    }
    const reader = res.body.getReader();
    const chunks = [];
    let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      n += value.length;
      report && report(key, n, weight);
    }
    const out = new Uint8Array(n);
    let o = 0;
    for (const c of chunks) { out.set(c, o); o += c.length; }
    report && report(key, weight, weight);
    return out;
  }

  // 引擎（spine-player.min.js）也不在页面里写 <script>，到这里才下载
  let enginePromise = null;
  function loadEngine(report) {
    // 引擎可能已经被兴趣页的遐蝶舞台下载过（interests.js），这时只补特效层
    if (!enginePromise) {
      enginePromise = (window.spine ? Promise.resolve() : OFFLINE
        ? loadScript(assetRoot + 'spine-player.min.js')
        : fetchBytes(assetRoot + 'spine-player.min.js', SIZE.engine, 'engine', report)
            .then((bytes) => loadScript(URL.createObjectURL(new Blob([bytes], { type: 'text/javascript' })))))
        .then(() => loadScript(assetRoot + 'stage-fx.js?v=1.7'))  // 特效层依赖舞台，一起推迟
        .catch((err) => { enginePromise = null; throw err; });
    }
    return enginePromise;
  }

  // 骨骼 + 图集 + 贴图全部自己下载（带进度），再以内存地址交给 Spine，不会下载第二次
  async function sources(part, report) {
    if (!OFFLINE) {
      const dir = base + part + '/';
      const s = SIZE[part];
      const [skel, atlas, tex] = await Promise.all([
        fetchBytes(dir + 'model.skel.gz', s.skel, part + 'skel', report),
        fetchBytes(dir + 'model.atlas', s.atlas, part + 'atlas', report),
        fetchBytes(dir + 'model.webp', s.tex, part + 'tex', report)
      ]);
      const rawDataURIs = {};
      let bin = '';
      for (let i = 0; i < atlas.length; i += 0x8000) bin += String.fromCharCode.apply(null, atlas.subarray(i, i + 0x8000));
      rawDataURIs[dir + 'model.atlas'] = 'data:text/plain;base64,' + btoa(bin);  // Spine 只认 base64 才会解码
      rawDataURIs[dir + 'model.webp'] = URL.createObjectURL(new Blob([tex], { type: 'image/webp' }));
      return { skelUrl: await gunzipUrl(skel), rawDataURIs };
    }
    await loadScript(base + 'offline-' + part + '.js');
    const raw = window.NK_OFFLINE[part];
    const bin = atob(raw.skel);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const rawDataURIs = {};
    rawDataURIs[base + part + '/model.atlas'] = raw.atlas;
    rawDataURIs[base + part + '/model.webp'] = raw.webp;
    return { skelUrl: await gunzipUrl(bytes), rawDataURIs };
  }

  function load(part, report) {
    if (players[part]) return players[part];
    const cfg = PARTS[part];
    players[part] = loadEngine(report).then(() => sources(part, report)).then(({ skelUrl, rawDataURIs }) => new Promise((resolve, reject) => {
      new spine.SpinePlayer(host(part), {
        skelUrl,
        rawDataURIs,
        atlasUrl: base + part + '/model.atlas',
        premultipliedAlpha: true,
        alpha: true,
        backgroundColor: '#00000000',
        showControls: false,
        showLoading: false,
        viewport: Object.assign({ transitionTime: 0 }, cfg.viewport),
        success(p) {
          p.stopRequestAnimationFrame = true;  // 由下面的 30fps 循环统一驱动
          p.animationState.data.defaultMix = 0.25;
          p.setAnimation(cfg.idle, true);     // 走 player.setAnimation，顺带设好视口
          p.play();
          if (reduce) p.pause();
          resolve(p);
        },
        error(p, msg) { reject(new Error(msg)); }
      });
    })).catch((err) => { delete players[part]; throw err; });  // 失败可重试
    return players[part];
  }

  // 播放 action 的一段，结束后接待机；返回这一段的时长（毫秒）
  function playSegment(p, name, [start, end], next) {
    const anim = p.skeleton.data.findAnimation(name);
    const e = p.setAnimation(name, false);
    e.animationStart = start;
    e.animationEnd = end == null ? anim.duration : end;
    p.addAnimation(next, true, 0);
    return (e.animationEnd - e.animationStart) * 1000;
  }

  function show(part, instant) {
    ['stand', 'cover', 'aim'].forEach((k) => {
      const el = host(k);
      el.classList.toggle('is-instant', !!instant);
      el.classList.toggle('is-on', k === part);
    });
  }

  function updateHint() {
    emitState();
    // 只显示武器名（互动提示已去掉）
    if (mode === 'stand') hint.textContent = '花无十日红 · ' + (standForm === 1 ? '收刀' : '出鞘');
    else hint.textContent = '花无十日红 · ' + (combatPose === 'cover' ? '掩体' : '瞄准');
  }

  function tick(now) {
    rafId = 0;
    if (!visible) return;
    rafId = requestAnimationFrame(tick);
    if (now - last < FRAME) return;
    last = now;
    const pr = players[shown()];
    pr && pr.then((p) => p.drawFrame(false));
  }

  function start() {
    if (!rafId) rafId = requestAnimationFrame(tick);
    if (!reduce && video && video.paused) video.play().catch(() => {});
  }

  function stop() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    if (video && !video.paused) video.pause();
  }

  async function guard(task) {
    if (busy) return;  // 返回 Promise，方便 swing() 接着排回掩体
    busy = true;
    try { await task(); } catch (err) { loader.fail('加载失败 · 点击重试'); }
    busy = false;
  }

  // 全身 ⇄ 战斗：按钮，淡入淡出
  function setMode(next) {
    if (next === mode || !ready) return;
    guard(async () => {
      const part = next === 'stand' ? 'stand' : combatPose;
      let p;
      if (players[part]) p = await players[part];
      else {
        // 战斗素材第一次用到才下载，同样走加载层
        const s = SIZE[part];
        loader.open('载入战斗形态');
        p = await load(part, tracker(s.skel + s.atlas + s.tex, '载入战斗形态'));
        loader.close();
      }
      if (next === 'combat') load(combatPose === 'cover' ? 'aim' : 'cover');  // 预载另一半
      mode = next;
      modeButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === next)));
      p.drawFrame(false);
      show(part, false);
      updateHint();
    });
  }

  // 点击人物：在当前模式里切形态，播放过渡动画
  function toggleForm() {
    guard(async () => {
      if (mode === 'stand') {
        const p = await load('stand');
        const seg = standForm === 1 ? STAND_1_TO_2 : STAND_2_TO_1;
        const ms = standForm === 1
          ? playSegment(p, 'action', STAND_1_TO_2, 'idle_02')
          : playSegment(p, 'action', STAND_2_TO_1, 'idle');
        emit('nk:segment', { from: standForm, to: standForm === 1 ? 2 : 1, start: seg[0], end: seg[1], ms });
        standForm = standForm === 1 ? 2 : 1;
        updateHint();
        await wait(ms);
        return;
      }
      await switchCombat(combatPose === 'cover' ? 'aim' : 'cover');
    });
  }

  // 战斗：当前骨骼先播 to_xxx，结束瞬间换到另一套骨骼，接着播它的 to_xxx 再待机
  async function switchCombat(to) {
    const from = combatPose;
    if (from === to) return;
    const clip = to === 'aim' ? 'to_aim' : 'to_cover';
    const [pf, pt] = await Promise.all([load(from), load(to)]);
    const d1 = pf.skeleton.data.findAnimation(clip);
    pf.setAnimation(clip, false);
    pf.addAnimation(PARTS[from].idle, true, 0);
    await wait(d1 ? d1.duration * 1000 : 0);
    const d2 = pt.skeleton.data.findAnimation(clip);
    if (d2) { pt.setAnimation(clip, false); pt.addAnimation(PARTS[to].idle, true, 0); }
    else pt.setAnimation(PARTS[to].idle, true);
    pt.drawFrame(false);
    combatPose = to;
    show(to, true);
    updateHint();
    await wait(d2 ? d2.duration * 1000 : 0);
  }

  // 战斗里点空白处：自动转到瞄准姿势挥一刀（aim_fire），放出剑气；停手约 1.4s 后自动回掩体
  let backTimer = 0;
  function swing() {
    if (mode !== 'combat') return;
    clearTimeout(backTimer);
    guard(async () => {
      await switchCombat('aim');
      const p = await load('aim');
      const f = p.skeleton.data.findAnimation('aim_fire');
      if (f) {
        p.setAnimation('aim_fire', false);
        p.addAnimation(PARTS.aim.idle, true, 0);
        emit('nk:fire', { index: 0, ms: f.duration * 1000 });
        await wait(f.duration * 1000 * 0.75);  // 后摇的最后一段允许再次出刀
      }
    }).then(() => {
      clearTimeout(backTimer);
      backTimer = setTimeout(() => { if (mode === 'combat' && combatPose === 'aim') guard(() => switchCombat('cover')); }, 1400);
    });
  }

  // 只有点在人物身上（画布该像素不透明）才算；读不到像素时退化为点舞台任意处
  function hitCharacter(p, e) {
    try {
      const canvas = p.canvas;
      const r = canvas.getBoundingClientRect();
      const x = Math.floor((e.clientX - r.left) * canvas.width / r.width);
      const y = Math.floor((r.bottom - e.clientY) * canvas.height / r.height);
      p.drawFrame(false);  // 同一任务里先画再读，不需要 preserveDrawingBuffer
      const gl = p.context.gl;
      const px = new Uint8Array(4 * 9);
      gl.readPixels(Math.max(0, x - 1), Math.max(0, y - 1), 3, 3, gl.RGBA, gl.UNSIGNED_BYTE, px);
      for (let i = 3; i < px.length; i += 4) if (px[i] > 24) return true;
      return false;
    } catch (err) { return true; }
  }

  modeButtons.forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); setMode(b.dataset.mode); }));

  stage.addEventListener('click', async (e) => {
    if (!ready || busy || e.target.closest('.nk-modes')) return;
    const pr = players[shown()];
    if (!pr) return;
    if (hitCharacter(await pr, e)) toggleForm();
    else if (mode === 'combat') swing();
  });

  stage.addEventListener('keydown', (e) => {
    if (!ready || e.target !== stage || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    toggleForm();
  });

  let hoverQueued = false;
  stage.addEventListener('pointermove', (e) => {
    if (hoverQueued || e.pointerType !== 'mouse') return;
    const pr = players[shown()];
    if (!pr) return;
    hoverQueued = true;
    requestAnimationFrame(() => {
      hoverQueued = false;
      pr.then((p) => stage.classList.toggle('is-hot', !e.target.closest('.nk-modes') && hitCharacter(p, e)));
    });
  });

  // ---------- 启动：页面先完整显示，空闲后才开始下载；没看到舞台就一直不下载 ----------
  let ready = false;
  let started = false;
  const pageReady = new Promise((resolve) => {
    const idle = () => (window.requestIdleCallback ? requestIdleCallback(() => resolve(), { timeout: 800 }) : setTimeout(resolve, 200));
    if (document.readyState === 'complete') idle();
    else addEventListener('load', idle, { once: true });
  });

  async function boot() {
    loader.open('等待页面就绪');
    await pageReady;
    const total = SIZE.engine + SIZE.poster + SIZE.stand.skel + SIZE.stand.atlas + SIZE.stand.tex;
    const report = tracker(total, '载入模型与贴图');
    loader.set(0, '载入引擎');
    // 背景封面图一起下，加载层退场时直接盖上，不再闪黑
    const posterP = OFFLINE || !video ? Promise.resolve(null)
      : fetchBytes(base + 'bg-poster.webp', SIZE.poster, 'poster', report)
          .then((b) => URL.createObjectURL(new Blob([b], { type: 'image/webp' }))).catch(() => base + 'bg-poster.webp');
    const [p, poster] = await Promise.all([load('stand', report), posterP]);
    loader.set(0.98, '准备舞台');
    if (video) {
      video.poster = poster || base + 'bg-poster.webp';
      video.preload = 'auto';  // 背景视频在模型就绪后才开始缓冲
    }
    p.drawFrame(false);
    show('stand', false);
    ready = true;
    stage.classList.add('is-ready');
    updateHint();
    loader.close();
    if (visible) start();
  }

  function run() {
    boot().catch(() => { started = false; loader.fail('加载失败 · 点击重试'); });
  }

  document.addEventListener('ix:retry', (e) => {
    if (e.detail !== 'scarlet') return;
    if (!ready) { started = true; run(); }
    else loader.close();
  });

  const io = new IntersectionObserver((entries) => {
    visible = entries[0].isIntersecting && !document.hidden;
    if (visible && !started) { started = true; run(); }
    if (!ready) return;
    visible ? start() : stop();
  }, { rootMargin: '120px' });
  io.observe(stage);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { visible = false; stop(); }
    else {
      const r = stage.getBoundingClientRect();
      visible = r.bottom > 0 && r.top < innerHeight && r.width > 0;
      if (visible && ready) start();
    }
  });
})();
