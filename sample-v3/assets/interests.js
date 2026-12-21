/* interests.js v2.5 — 兴趣页
   v2.5：遐蝶的光锥（角色名旁边，指针倾斜 + 反光；点开大图，手机手指拖动倾斜）
   v2.4：遐蝶连草地一起藏掉（data-hide 按名字开头匹配），人物直接站在花海上
   v2.3：遐蝶隐藏模型自带的森林背景（data-hide），换成月下花海；封面换图
   v2.2：加 04 遐蝶（Spine 动态立绘，模型来自 hsr.nanoka.cc，自带背景；手机只显示静态图）
   1. 第一屏：只有居中的切换组件（手风琴预览卡），只下载两张预览图
   2. 点击某一条 → 显示整屏加载页 → 下载这一条需要的文件 → 进入全屏详情（左：角色介绍 / 右：展示）
      · 红莲：Spine 动态，由 nikke/stage.js 下载并汇报进度（window.IxLoader）
      · 折木：教室图拆层（抹掉人物的背景 + 窗光 + 两层光尘 + 抠图人物 + 指针视差）
      · 古拉：海边图拆层（同一套 makeScene，粒子换成气泡 / 水面闪光）
   3. 「返回兴趣」/ Esc / 浏览器后退 → 回到第一屏；已经下载过的不会再下
   4. 详情屏里不触发整站翻页（app.js），滚轮只滚左栏 */
(function () {
  'use strict';
  var body = document.body;
  var pick = document.querySelector('.ix-pick');
  var detail = document.querySelector('.ix-detail');
  if (!pick || !detail) return;

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var NAMES = {
    scarlet: { kicker: 'NIKKE · SCARLET', title: '红莲<span>：</span>弑神' },
    oreki: { kicker: 'HYOUKA · OREKI', title: '折木<span>·</span>奉太郎' },
    gura: { kicker: 'HOLOLIVE EN · GURA', title: '噶呜<span>·</span>古拉' },
    castorice: { kicker: 'HONKAI: STAR RAIL · CASTORICE', title: '遐蝶' }
  };

  /* ---------- 整屏加载页 ---------- */
  var el = document.querySelector('.ix-loader');
  var q = function (s) { return el.querySelector(s); };
  var hideTimer = 0;
  var IxLoader = {
    open: function (text) {
      clearTimeout(hideTimer);
      el.hidden = false;
      el.classList.remove('is-done', 'is-error');
      void el.offsetWidth;
      el.classList.add('is-on');
      IxLoader.set(0, text || '准备中');
    },
    set: function (frac, text) {
      var p = Math.max(0, Math.min(100, Math.round(frac * 100)));
      q('.ix-loader-bar i').style.transform = 'scaleX(' + p / 100 + ')';
      q('.ix-loader-pct').textContent = p + '%';
      if (text) q('.ix-loader-step').textContent = text;
    },
    close: function () {
      IxLoader.set(1, '完成');
      el.classList.add('is-done');
      el.classList.remove('is-on');
      hideTimer = setTimeout(function () { el.hidden = true; }, 560);
    },
    fail: function (text) {
      el.hidden = false;
      el.classList.add('is-on', 'is-error');
      q('.ix-loader-step').textContent = text || '加载失败 · 点击重试';
    }
  };
  window.IxLoader = IxLoader;

  function name(id) {
    var n = NAMES[id] || NAMES.scarlet;
    q('.ix-loader-kicker').textContent = n.kicker;
    q('.ix-loader-title').innerHTML = n.title;   // 固定文案，不含用户输入
  }

  q('.ix-loader-retry').addEventListener('click', function () {
    document.dispatchEvent(new CustomEvent('ix:retry', { detail: current }));
  });

  /* ---------- 切换：第一屏 ⇄ 详情 ---------- */
  var current = null;
  var loaded = {};
  var KEY = 'nk-ix';
  var pushed = false;   // 本页里 pushState 过才用 history.back()，直接打开 #scarlet 时返回不离开本页

  function each(sel, fn) { Array.prototype.forEach.call(detail.querySelectorAll(sel), fn); }

  function enter(id, push) {
    if (!NAMES[id]) return;
    current = id;
    each('.ix-bio, .ix-panel', function (n) { n.hidden = n.dataset.ix !== id; });
    var stage = detail.querySelector('.nk-stage');

    // 需要下载的话先盖上加载页，再显示详情（避免看到空舞台）
    var needLoad = id === 'scarlet' ? !(stage && stage.classList.contains('is-ready')) : !loaded[id];
    if (needLoad) { name(id); IxLoader.open('准备中'); }

    pick.hidden = true;
    detail.hidden = false;
    body.dataset.view = 'detail';
    body.dataset.ix = id;
    window.dispatchEvent(new Event('resize'));   // Spine 播放器按新尺寸重排
    try { sessionStorage.setItem(KEY, id); } catch (x) {}
    if (push) { try { history.pushState({ ix: id }, '', '#' + id); pushed = true; } catch (x) {} }

    Object.keys(scenes).forEach(function (k) { if (k === id) scenes[k].load(); else scenes[k].stop(); });
    edgeSoon(id);
  }

  /* v4.2 过渡色：读取当前画面（背景图 / 背景视频）左边缘一条的平均颜色，压暗后给分隔栏的渐变用。
     画面可能还在下载，进来后隔一会儿再读几次；读不到（还没加载 / 跨域）就保持默认的近黑色 */
  var edgeCanvas = null, edgeTimers = [];
  function edgeOf(el) {
    var w = el.videoWidth || el.naturalWidth, h = el.videoHeight || el.naturalHeight;
    if (!w || !h) return null;
    if (!edgeCanvas) edgeCanvas = document.createElement('canvas');
    edgeCanvas.width = 4; edgeCanvas.height = 32;
    var g = edgeCanvas.getContext('2d', { willReadFrequently: true });
    try {
      g.drawImage(el, 0, 0, Math.max(1, Math.round(w * 0.06)), h, 0, 0, 4, 32);
      var d = g.getImageData(0, 0, 4, 32).data, r = 0, gg = 0, b = 0, n = d.length / 4;
      for (var i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
      var k = 0.45;   // 压暗：只做过渡，不要抢画面
      return [r / n * k, gg / n * k, b / n * k].map(Math.round).join(', ');
    } catch (e) { return null; }
  }
  function edgeSoon(id) {
    edgeTimers.forEach(clearTimeout);
    edgeTimers = [200, 900, 2500, 6000].map(function (t) {
      return setTimeout(function () {
        if (current !== id) return;
        var el = detail.querySelector('.ix-panel[data-ix="' + id + '"] .ix-scene-bg, .ix-panel[data-ix="' + id + '"] .ix-spine-bg, .ix-panel[data-ix="' + id + '"] .nk-bg');
        var c = el && edgeOf(el);
        if (c) detail.style.setProperty('--ix-edge', c);
      }, t);
    });
  }

  function leave() {
    var was = current;
    current = null;
    Object.keys(scenes).forEach(function (k) { scenes[k].stop(); });
    detail.hidden = true;
    pick.hidden = false;
    body.dataset.view = 'pick';
    delete body.dataset.ix;
    // 正在加载也可以返回：加载页收起，下载在后台继续，下次进来接着显示进度
    el.hidden = true;
    el.classList.remove('is-on', 'is-error');
    try { sessionStorage.removeItem(KEY); } catch (x) {}
    var cell = was && pick.querySelector('[data-ix="' + was + '"]');
    if (cell) cell.focus({ preventScroll: true });
    var strip = pick.querySelector('.lb-acc');
    if (strip) strip.dispatchEvent(new CustomEvent('lb:sync'));
  }

  pick.addEventListener('click', function (e) {
    var cell = e.target.closest && e.target.closest('[data-ix]');
    if (cell) enter(cell.dataset.ix, true);
  });
  detail.querySelector('.ix-back').addEventListener('click', function () {
    if (pushed && history.state && history.state.ix) { pushed = false; history.back(); }
    else { try { history.replaceState({}, '', '#gallery'); } catch (x) {} leave(); }
  });
  window.addEventListener('popstate', function () {
    var h = location.hash.slice(1);
    if (NAMES[h]) enter(h, false);
    else if (current) leave();
  });

  // 单页切换（app.js）：离开「兴趣」栏目时收起详情
  window.addEventListener('hk:view', function (e) {
    if (e.detail && e.detail.view !== 'gallery' && current) { pushed = false; leave(); }
  });

  /* ---------- 详情屏里：拦下整站翻页（app.js 在本脚本之后注册，同一目标上可以 stopImmediatePropagation） ---------- */
  function inDetail() { return body.dataset.view === 'detail'; }
  ['wheel', 'touchstart', 'touchmove', 'touchend'].forEach(function (type) {
    window.addEventListener(type, function (e) { if (inDetail()) e.stopImmediatePropagation(); }, { passive: true });
  });
  window.addEventListener('keydown', function (e) {
    if (!inDetail()) return;
    if (e.key === 'Escape') { e.preventDefault(); detail.querySelector('.ix-back').click(); return; }
    if (['PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', ' '].indexOf(e.key) >= 0) e.stopImmediatePropagation();
  });

  /* ---------- 折木 / 古拉：图片分层空间（同一套代码，粒子颜色和飘法不同） ---------- */
  var SCENE_OPT = {
    oreki: { fill: '255, 236, 196', glow: 'rgba(255, 220, 160, .8)', bubble: false },   // 窗光里的暖色光尘
    gura: { fill: '235, 250, 255', glow: 'rgba(190, 235, 255, .9)', bubble: true }       // 海边：往上飘的小气泡 + 水面闪光
  };
  var scenes = {};
  Object.keys(SCENE_OPT).forEach(function (id) {
    var panel = detail.querySelector('.ix-panel[data-ix="' + id + '"] .ix-scene');
    if (panel) scenes[id] = makeScene(id, panel, SCENE_OPT[id]);
  });
  var spineRoot = detail.querySelector('.ix-panel[data-ix="castorice"] .ix-spine');
  if (spineRoot) scenes.castorice = makeSpine('castorice', spineRoot);

  /* ---------- 遐蝶：Spine 动态立绘 ----------
     · 引擎和红莲共用 assets/nikke/spine-player.min.js（谁先进来谁下载，另一个直接用）
     · 骨骼 .skel.gz + 图集 + 两张贴图自己下载（带进度），交给 Spine 时用内存地址，不会下载第二次
     · 只播 All（12 秒循环：龙、蝴蝶、草、飘带全在里面），离开详情就暂停
     · 手机（触屏且宽度 ≤ 1024）不跑 Spine，只显示一张静态图，省流量也省电 */
  function makeSpine(id, root) {
    var base = root.dataset.base;
    var host = root.querySelector('.ix-spine-host');
    var still = root.querySelector('.ix-spine-still');
    var bg = root.querySelector('.ix-spine-bg');
    var HIDE = (root.dataset.hide || '').split(',').filter(Boolean);   // 要藏起来的插槽（模型自带的背景）
    var LITE = window.matchMedia('(pointer: coarse) and (max-width: 1024px)').matches || /[?&]lite\b/.test(location.search);
    var ENGINE = 'assets/nikke/spine-player.min.js';
    // 预估大小，只用来算进度条（实际以下载到的字节为准）
    var FILES = [
      { url: base + 'Xiadie.skel.gz', size: 251083 },
      { url: base + 'Xiadie.atlas', size: 10491 },
      { url: base + 'Xiadie.webp', size: 1173232 },
      { url: base + 'Xiadie_2.webp', size: 698578 }
    ];
    // 背景图：和模型一起下载，算进进度
    function loadBg() {
      if (!bg) return Promise.resolve();
      return new Promise(function (resolve) {
        bg.onload = bg.onerror = function () { resolve(); };
        bg.src = bg.dataset.src;
      });
    }
    var player = null, busy = false, hidden = null, tinted = null;
    /* v4.1 夜色调色：模型原本画给森林的亮背景，放进月夜里死龙、翅膀那些浅色边缘会发白、跟夜空打架。
       每帧给插槽颜色乘一个偏蓝紫的系数（只作用在模型自己的像素上，背景不受影响）：
       人物本身（data-near 里列的名字开头）只轻轻压一点，死龙 / 翅膀 / 光效这些离得远的压得多，像有空气透视。
       动画里有颜色关键帧：先认出上一帧我们写进去的值，还原成原色再乘，避免一帧帧越乘越暗 */
    var NEAR = (root.dataset.near || '').split(',').filter(Boolean);
    var KEEP = (root.dataset.keep || '').split(',').filter(Boolean);
    var T_NEAR = [0.96, 0.95, 1], T_FAR = [0.74, 0.74, 0.92];
    function tintOf(name) {
      if (KEEP.some(function (h) { return name.indexOf(h) === 0; })) return null;
      return NEAR.some(function (h) { return name.indexOf(h) === 0; }) ? T_NEAR : T_FAR;
    }
    function tint(o) {
      var c = o.s.color, w = o.w;
      if (!w || c.r !== w[0] || c.g !== w[1] || c.b !== w[2]) o.b = [c.r, c.g, c.b];   // 动画改过颜色（或第一次）：记下原色
      c.r = o.b[0] * o.t[0]; c.g = o.b[1] * o.t[1]; c.b = o.b[2] * o.t[2];
      o.w = [c.r, c.g, c.b];
    }
    if (LITE) root.classList.add('is-lite');

    function fetchBytes(url, onBytes) {
      return fetch(url).then(function (res) {
        if (!res.ok) throw new Error(url + ' ' + res.status);
        if (!res.body || !res.body.getReader) return res.arrayBuffer().then(function (b) { onBytes(b.byteLength); return new Uint8Array(b); });
        var reader = res.body.getReader(), chunks = [], n = 0;
        return (function pump() {
          return reader.read().then(function (r) {
            if (r.done) {
              var out = new Uint8Array(n), o = 0;
              chunks.forEach(function (c) { out.set(c, o); o += c.length; });
              return out;
            }
            chunks.push(r.value); n += r.value.length; onBytes(r.value.length);
            return pump();
          });
        })();
      });
    }
    function gunzipUrl(bytes) {
      var blob = new Blob([bytes]);
      if (bytes[0] === 0x1f && bytes[1] === 0x8b && 'DecompressionStream' in window) {
        return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).blob().then(function (b) { return URL.createObjectURL(b); });
      }
      return Promise.resolve(URL.createObjectURL(blob));
    }
    function loadScript(src) {
      return new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = src; s.onload = resolve; s.onerror = function () { reject(new Error(src)); };
        document.head.appendChild(s);
      });
    }

    function loadLite() {
      IxLoader.set(0.1, '载入图片');
      loadBg();
      still.onload = function () { busy = false; loaded[id] = true; root.classList.add('is-ready'); if (current === id) IxLoader.close(); };
      still.onerror = function () { busy = false; IxLoader.fail('加载失败 · 点击重试'); };
      still.src = still.dataset.src;
    }

    function load() {
      if (loaded[id]) { start(); return; }
      if (busy) return;
      busy = true;
      if (LITE) { loadLite(); return; }
      var total = FILES.reduce(function (a, f) { return a + f.size; }, 0) + (window.spine ? 0 : 234064);
      var got = 0;
      var tick = function (n) { got += n; IxLoader.set(Math.min(0.96, got / total), '载入动态立绘'); };
      IxLoader.set(0.02, '载入动态立绘');
      var engine = window.spine ? Promise.resolve() : fetchBytes(ENGINE, tick).then(function (b) {
        if (window.spine) return;   // 下载期间红莲那边已经装好了
        return loadScript(URL.createObjectURL(new Blob([b], { type: 'text/javascript' })));
      });
      Promise.all([engine].concat(FILES.map(function (f) { return fetchBytes(f.url, tick); }), [loadBg()])).then(function (r) {
        // 图集里的名字是中文：Spine 解 base64 时不按 UTF-8 解码，所以图集让它自己再取一次（刚下载过，走浏览器缓存）
        var raw = {};
        raw[base + 'Xiadie.webp'] = URL.createObjectURL(new Blob([r[3]], { type: 'image/webp' }));
        raw[base + 'Xiadie_2.webp'] = URL.createObjectURL(new Blob([r[4]], { type: 'image/webp' }));
        return gunzipUrl(r[1]).then(function (skelUrl) {
          IxLoader.set(0.98, '准备舞台');
          return new Promise(function (resolve, reject) {
            new spine.SpinePlayer(host, {
              skelUrl: skelUrl,
              atlasUrl: base + 'Xiadie.atlas',
              rawDataURIs: raw,
              animation: 'All',
              premultipliedAlpha: false,
              alpha: true,
              backgroundColor: '#00000000',
              showControls: false,
              showLoading: false,
              // 只框住人物、死龙和花丛（模型整体很大，边上是飘出去的粒子）
              viewport: { x: -4300, y: -3050, width: 8600, height: 6600, padLeft: 0, padRight: 0, padTop: 0, padBottom: 0, transitionTime: 0 },
              // 每帧动画算完后把要藏的插槽设成透明（动画里有颜色关键帧，只在开头设一次会被盖掉）
              // data-hide 里写的是名字开头（「前景花」= 前景花a1…d6 全部）
              update: function (p) {
                if (!hidden) {
                  hidden = p.skeleton.slots.filter(function (sl) {
                    return HIDE.some(function (h) { return sl.data.name.indexOf(h) === 0; });
                  });
                  tinted = p.skeleton.slots.map(function (sl) { return { s: sl, t: tintOf(sl.data.name) }; })
                    .filter(function (o) { return o.t; });
                }
                for (var i = 0; i < hidden.length; i++) hidden[i].color.a = 0;
                for (var j = 0; j < tinted.length; j++) tint(tinted[j]);
              },
              success: function (p) { resolve(p); },
              error: function (p, msg) { reject(new Error(msg)); }
            });
          });
        });
      }).then(function (p) {
        busy = false;
        player = p;
        loaded[id] = true;
        root.classList.add('is-ready');
        if (reduce.matches || current !== id || document.hidden) p.pause();
        if (current === id) IxLoader.close();
      }).catch(function (err) {
        busy = false;
        if (window.console) console.warn('[castorice]', err);
        if (current === id) IxLoader.fail('加载失败 · 点击重试');
      });
    }
    function start() { if (player && current === id && !reduce.matches && !document.hidden) player.play(); }
    function stop() { if (player) player.pause(); }
    document.addEventListener('ix:retry', function (e) { if (e.detail === id) { IxLoader.open('载入动态立绘'); load(); } });
    document.addEventListener('visibilitychange', function () { document.hidden ? stop() : start(); });
    return { load: load, stop: stop };
  }

  function makeScene(id, root, opt) {
    var bg = root.querySelector('.ix-scene-bg');
    var fg = root.querySelector('.ix-scene-fg');
    var cBack = root.querySelector('.ix-dust--back');
    var cFront = root.querySelector('.ix-dust--front');
    var started = false, running = false, raf = 0, last = 0, acc = 0, layers = [];

    function img(node, weight, done) {
      return new Promise(function (resolve) {
        node.onload = function () { done(weight); resolve(true); };
        node.onerror = function () { done(weight); resolve(false); };
        node.src = node.dataset.src;
      });
    }

    function load() {
      if (loaded[id]) { start(); return; }
      if (started) return;
      started = true;
      var got = 0;
      var step = function (w) { got += w; IxLoader.set(got * 0.96, '载入图片'); };
      IxLoader.set(0.05, '载入图片');
      Promise.all([img(bg, 0.55, step), img(fg, 0.45, step)]).then(function (r) {
        started = false;
        if (!r[0]) { IxLoader.fail('加载失败 · 点击重试'); return; }
          if (!r[1]) root.classList.add('no-cutout');   // 抠图缺失：背景不模糊，直接显示原图
        loaded[id] = true;
        root.classList.add('is-ready');
        initRain();
        if (current === id) { IxLoader.close(); start(); }
      });
    }
    document.addEventListener('ix:retry', function (e) { if (e.detail === id) { IxLoader.open('载入图片'); load(); } });

    /* 指针视差：只更新 --px / --py（同首页 ±8 / ±6px） */
    var pf = 0, tx = 0, ty = 0;
    function apply() { pf = 0; root.style.setProperty('--px', tx.toFixed(2) + 'px'); root.style.setProperty('--py', ty.toFixed(2) + 'px'); }
    window.addEventListener('pointermove', function (e) {
      if (current !== id || reduce.matches || e.pointerType === 'touch') return;
      var r = root.getBoundingClientRect();
      tx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / (r.width || 1) - 0.5) * 2)) * 10;
      ty = Math.max(-1, Math.min(1, ((e.clientY - r.top) / (r.height || 1) - 0.5) * 2)) * 7;
      if (!pf) pf = requestAnimationFrame(apply);
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', function () { tx = ty = 0; if (!pf) pf = requestAnimationFrame(apply); });

    /* 两层光尘（替代首页的雨）：暖色微粒在窗光里缓慢漂浮、闪烁；DPR ≤ 1.5、约 30fps、离开 / 切后台暂停 */
    var DPR = Math.min(window.devicePixelRatio || 1, 1.5);
    function rand(a, b) { return a + Math.random() * (b - a); }
    function rain(canvas, o) {
      var ctx = canvas.getContext('2d'), w = 0, h = 0, motes = [], t = 0;
      function reset(m, any) {
        m.z = rand(o.zMin, o.zMax);
        m.r = o.size * (0.5 + m.z);
        // 多数落在右上窗光带里（从右上斜向左下）
        var u = Math.random();
        m.x = any ? rand(0, w) : rand(0.25 * w, w);
        m.y = any ? rand(0, h) : h + 10;
        if (opt.bubble) { m.x = rand(0, w); m.vx = rand(-3, 3) * (0.4 + m.z); }
        else if (u < 0.7) { m.x = rand(0.35, 1) * w; m.y = any ? rand(0, h) : h + 10; }
        m.vx = rand(-6, 4) * (0.4 + m.z); m.vy = -rand(4, 12) * (0.4 + m.z);
        m.a = o.alpha * rand(0.35, 1); m.ph = rand(0, 6.28); m.sp = rand(0.6, 1.6);
        return m;
      }
      return {
        resize: function () {
          var r = canvas.getBoundingClientRect();
          w = Math.max(1, r.width); h = Math.max(1, r.height);
          canvas.width = Math.round(w * DPR); canvas.height = Math.round(h * DPR);
          ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
          motes = []; for (var i = 0, n = Math.round(w * h * o.density / 10000); i < n; i++) motes.push(reset({}, true));
        },
        draw: function (dt) {
          t += dt;
          ctx.clearRect(0, 0, w, h);
          for (var i = 0; i < motes.length; i++) {
            var m = motes[i];
            m.x += (m.vx + Math.sin(t * 0.7 + m.ph) * 5) * dt;
            m.y += m.vy * dt;
            if (m.y < -10 || m.x < -10 || m.x > w + 10) reset(m, false);
            var tw = 0.55 + 0.45 * Math.sin(t * m.sp + m.ph);
            ctx.shadowColor = opt.glow;
            ctx.shadowBlur = m.r * 3;
            ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, 6.2832);
            if (opt.bubble && m.r > 1.6) {   // 大的画成空心气泡，小的是闪光点
              ctx.strokeStyle = 'rgba(' + opt.fill + ', ' + (m.a * tw).toFixed(3) + ')';
              ctx.lineWidth = Math.max(0.8, m.r * 0.28); ctx.stroke();
            } else {
              ctx.fillStyle = 'rgba(' + opt.fill + ', ' + (m.a * tw).toFixed(3) + ')'; ctx.fill();
            }
          }
        }
      };
    }
    function initRain() {
      if (layers.length || !cBack.getContext) return;
      layers = [
        rain(cBack, { zMin: 0, zMax: 0.5, density: 0.9, alpha: 0.5, size: 1.1 }),
        rain(cFront, { zMin: 0.7, zMax: 1, density: 0.12, alpha: 0.55, size: 2.2 })
      ];
      var resize = function () { layers.forEach(function (l) { l.resize(); }); if (!running) layers.forEach(function (l) { l.draw(0); }); };
      if ('ResizeObserver' in window) new ResizeObserver(resize).observe(root); else window.addEventListener('resize', resize);
      resize();
    }
    function tick(now) {
      if (!running) return;
      var dt = Math.min((now - last) / 1000, 0.1); last = now; acc += dt;
      if (acc >= 1 / 30) { layers.forEach(function (l) { l.draw(Math.min(acc, 0.1)); }); acc = 0; }
      raf = requestAnimationFrame(tick);
    }
    function start() {
      if (running || !layers.length || reduce.matches || document.hidden || current !== id) return;
      running = true; last = performance.now(); raf = requestAnimationFrame(tick);
    }
    function stop() { running = false; cancelAnimationFrame(raf); }
    document.addEventListener('visibilitychange', function () { document.hidden ? stop() : start(); });

    return { load: load, stop: stop };
  }

  /* ---------- 遐蝶 · 光锥：3D 倾斜 + 反光 ----------
     只改 CSS 变量 --rx / --ry（倾斜角）和 --gx / --gy（反光位置），其余都交给 CSS */
  function tilt(box, max) {
    var raf = 0, nx = 0, ny = 0;
    function paint() {
      raf = 0;
      box.style.setProperty('--ry', (nx * max).toFixed(2) + 'deg');
      box.style.setProperty('--rx', (-ny * max).toFixed(2) + 'deg');
      box.style.setProperty('--gx', (50 + nx * 45).toFixed(1) + '%');
      box.style.setProperty('--gy', (50 + ny * 45).toFixed(1) + '%');
      box.style.setProperty('--sx', (50 - nx * 40).toFixed(1) + '%');
    }
    return {
      at: function (x, y, r) {   // 指针在 r 里的位置 → -1 … 1
        nx = Math.max(-1, Math.min(1, ((x - r.left) / (r.width || 1) - 0.5) * 2));
        ny = Math.max(-1, Math.min(1, ((y - r.top) / (r.height || 1) - 0.5) * 2));
        box.classList.add('is-tilt');
        if (!raf) raf = requestAnimationFrame(paint);
      },
      reset: function () { nx = ny = 0; box.classList.remove('is-tilt'); if (!raf) raf = requestAnimationFrame(paint); }
    };
  }
  var lc = detail.querySelector('.ix-lc');
  var lcv = document.querySelector('.ix-lcv');
  if (lc && lcv) {
    var small = tilt(lc, 16);
    lc.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch' || reduce.matches) return;
      small.at(e.clientX, e.clientY, lc.getBoundingClientRect());
    });
    lc.addEventListener('pointerleave', small.reset);

    var stage = lcv.querySelector('.ix-lcv-stage');
    var big = tilt(stage, 14);
    var bigImg = stage.querySelector('img');
    var lastFocus = null;
    function openLc() {
      if (!bigImg.src) bigImg.src = bigImg.dataset.src;
      lastFocus = document.activeElement;
      lcv.hidden = false;
      void lcv.offsetWidth;
      lcv.classList.add('is-on');
      lcv.querySelector('.ix-lcv-close').focus({ preventScroll: true });
    }
    function closeLc() {
      lcv.classList.remove('is-on');
      big.reset();
      setTimeout(function () { lcv.hidden = true; }, 300);
      if (lastFocus) lastFocus.focus({ preventScroll: true });
    }
    lc.addEventListener('click', openLc);
    lcv.querySelector('.ix-lcv-close').addEventListener('click', closeLc);
    lcv.addEventListener('click', function (e) { if (e.target === lcv) closeLc(); });
    // 电脑：指针在整屏任意位置都带动倾斜；手机：手指按住拖动
    var down = false;
    lcv.addEventListener('pointerdown', function (e) { down = true; if (e.pointerType === 'touch') big.at(e.clientX, e.clientY, stage.getBoundingClientRect()); });
    lcv.addEventListener('pointermove', function (e) {
      if (reduce.matches || (e.pointerType === 'touch' && !down)) return;
      var r = e.pointerType === 'touch' ? stage.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight };
      big.at(e.clientX, e.clientY, r);
    });
    ['pointerup', 'pointercancel'].forEach(function (t) { lcv.addEventListener(t, function (e) { down = false; if (e.pointerType === 'touch') big.reset(); }); });
    lcv.addEventListener('pointerleave', big.reset);
    window.addEventListener('keydown', function (e) {
      if (!lcv.hidden && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeLc(); }
    }, true);
    // 离开遐蝶详情时顺手关掉
    window.addEventListener('hk:view', function () { if (!lcv.hidden) closeLc(); });
    window.addEventListener('popstate', function () { if (!lcv.hidden) closeLc(); });
  }

  /* ---------- 打开时：带 #scarlet / #oreki / #gura / #castorice 就直接进入（刷新、分享链接） ---------- */
  var h = location.hash.slice(1);
  if (NAMES[h]) {
    try { history.replaceState({ ix: h }, '', '#' + h); } catch (x) {}
    enter(h, false);
  }
})();
