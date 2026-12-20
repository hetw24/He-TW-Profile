/* nav.js v2.1 · v2.1 站内链接（/#blog）本页切换 · v2.0 v2.0 正在听节奏：播放 20 秒 / 暂停 30 秒 / 空闲 90 秒，回到页面或鼠标移到卡片立即刷新 · v1.9 v1.9 识别暂停（显示已暂停、进度停住）· v1.8 v1.8 一言改用本地语句库 assets/nav/quotes.js（不联网）· v1.7 v1.7 正在听按歌曲剩余时间安排下次查询（播放中最多 60 秒一次、不播放 2 分钟一次）· v1.6 v1.6 命令输出固定两行、内容变化不再重算缩放（只在窗口大小变化时）· v1.5 v1.5 进度移到状态栏（顶边红线 + ♪ 百分比）· v1.4 v1.4 一言秒出（先显示缓存、预取下一句）· v1.3 v1.3 电脑窗口太矮时整体等比缩小，保证一屏放下（Chrome 有书签栏时也不滚动）· v1.2 v1.2 加搜索框（谷歌/必应/百度）· v1.1 v1.1 正在听支持 Spotify 实时卡片（有进度，本地每秒走）· 第五栏「导航」（终端风）
   - 时钟：访客本机时间，每秒走
   - 天气：先用网易定位（国内 IP 走直连，开了 VPN 也大多能拿到真实城市），失败再用 ipinfo；坐标交给 Open-Meteo 查天气。30 分钟内不重复查
   - 正在听：本站 Worker 的 /api/nowplaying（代理 ListenBrainz），30 秒刷新一次，只在本栏目可见时刷新
   - 链接运行情况：/api/status（Worker 定时检测，每 30 分钟一次，存最近 30 天）
   - 每日一言：一言 Hitokoto（失败用内置的几句）
   - 命令行：cd / open 名字、ls、help、whoami、fortune、weather、date、clear、gura、sudo …；Tab 补全，↑↓ 选链接，数字键直达
   数据：window.NAV_DATA（assets/nav-data.js，设置页 /admin/nav/ 修改） */
(() => {
  'use strict';
  const main = document.getElementById('nav-main');
  if (!main) return;
  const D = window.NAV_DATA || { groups: [] };
  const local = location.protocol === 'file:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  // 站内栏目地址（/#blog、#works …）对应顶栏的切换链接
  const inner = (u) => { const m = /^\/?#([a-z]+)$/.exec(u || ''); return m && document.querySelector('.nav-capsule [data-view-link="' + m[1] + '"]'); };
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const visible = () => document.body.dataset.page === 'nav' && !document.hidden;
  const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
  const pad = (n) => String(n).padStart(2, '0');

  /* ================= 链接 ================= */
  const links = [];
  const list = $('nv-list');
  (D.groups || []).forEach((g) => {
    const items = (g.items || []).filter((it) => it && it.name && (it.url || local));
    if (!items.length) return;
    const h = document.createElement('p');
    h.className = 'nv-grp';
    h.textContent = '# ' + (g.name || '链接');
    list.appendChild(h);
    items.forEach((it) => {
      const i = links.length;
      const a = document.createElement('a');
      a.className = 'nv-row' + (it.url ? '' : ' is-empty');
      if (it.url) { a.href = it.url; const iv = inner(it.url); if (iv) a.dataset.viewLink = iv.dataset.viewLink; else { a.target = '_blank'; a.rel = 'noopener'; } }
      a.dataset.i = i;
      a.innerHTML = '<span class="n">' + (i < 9 ? i + 1 : '') + '</span><i class="nv-dot"></i><span class="d">' + esc(it.name.replace(/\/$/, '')) + '/</span><span class="s">' + esc(it.desc || '') + '</span><span class="nv-up" aria-hidden="true">' + '<i></i>'.repeat(30) + '</span><span class="ms">—</span>';
      a.addEventListener('mouseenter', () => select(i));
      a.addEventListener('focus', () => select(i));
      list.appendChild(a);
      links.push({ name: it.name.replace(/\/$/, '').toLowerCase(), url: it.url, el: a, check: it.check !== false });
    });
  });
  let cur = Math.max(0, links.findIndex((l) => l.url));
  if (!links.length) cur = -1;
  function select(i) {
    if (i < 0 || i >= links.length) return;
    cur = i;
    links.forEach((l, k) => l.el.classList.toggle('is-on', k === i));
  }
  select(cur);
  function open(l) {
    if (!l || !l.url) return false;
    const v = inner(l.url);
    if (v) { v.click(); return true; }      // 站内栏目（如 /#blog）：本页切换，不开新窗口
    window.open(l.url, '_blank', 'noopener');
    return true;
  }

  /* ================= 时钟 ================= */
  const clock = $('nv-clock');
  const [hEl, , mEl] = clock.children;
  const sEl = clock.querySelector('small');
  function tick() {
    const d = new Date();
    hEl.textContent = pad(d.getHours());
    mEl.textContent = pad(d.getMinutes());
    sEl.textContent = ':' + pad(d.getSeconds());
  }
  tick();
  setInterval(() => { if (visible()) tick(); }, 1000);

  /* 头像右下角小点：跟名片上的上课状态一致（class-status.js 写在 .ab-status 里） */
  function syncDot() {
    const st = document.querySelector('.ab-status span');
    const dot = $('nv-av-dot');
    if (!st || !dot) return;
    const t = st.textContent || '';
    dot.style.background = /上课|考试|备考/.test(t) ? (/上课/.test(t) ? '#d23a46' : '#C9B184') : /放假/.test(t) ? '#8aa9c9' : '#7fb08a';
    dot.title = t;
  }

  /* ================= 天气（IP 定位） ================= */
  const WMO = {
    0: ['晴', '☀'], 1: ['晴间多云', '🌤'], 2: ['多云', '⛅'], 3: ['阴', '☁'], 45: ['雾', '🌫'], 48: ['雾凇', '🌫'],
    51: ['小毛毛雨', '🌦'], 53: ['毛毛雨', '🌦'], 55: ['大毛毛雨', '🌧'], 56: ['冻毛毛雨', '🌧'], 57: ['冻毛毛雨', '🌧'],
    61: ['小雨', '🌧'], 63: ['中雨', '🌧'], 65: ['大雨', '🌧'], 66: ['冻雨', '🌧'], 67: ['冻雨', '🌧'],
    71: ['小雪', '🌨'], 73: ['中雪', '🌨'], 75: ['大雪', '❄'], 77: ['米雪', '🌨'], 80: ['阵雨', '🌦'], 81: ['阵雨', '🌧'], 82: ['强阵雨', '⛈'],
    85: ['阵雪', '🌨'], 86: ['强阵雪', '❄'], 95: ['雷阵雨', '⛈'], 96: ['雷阵雨伴冰雹', '⛈'], 99: ['强雷阵雨', '⛈'],
  };
  function jsonp(url, ms) {
    return new Promise((resolve, reject) => {
      const cb = '__hkLoc' + Date.now().toString(36);
      const s = document.createElement('script');
      const done = (v, err) => { clearTimeout(t); delete window[cb]; s.remove(); err ? reject(err) : resolve(v); };
      const t = setTimeout(() => done(null, new Error('timeout')), ms);
      window[cb] = (v) => done(v);
      s.onerror = () => done(null, new Error('load'));
      s.src = url + (url.includes('?') ? '&' : '?') + 'callback=' + cb;
      document.head.appendChild(s);
    });
  }
  async function locate() {
    // 1) 网易（国内优先）
    try {
      const r = await jsonp('https://ipservice.ws.126.net/locate/api/getLocByIp', 4000);
      const x = r && r.result;
      if (x && x.areaLat && x.areaLng) return { lat: +x.areaLat, lon: +x.areaLng, city: x.city || x.province || x.country || '' };
    } catch (e) { /* 换下一个 */ }
    // 2) ipinfo（海外）
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 5000);
    try {
      const r = await (await fetch('https://ipinfo.io/json', { signal: ctl.signal })).json();
      const [lat, lon] = String(r.loc || '').split(',').map(Number);
      if (Number.isFinite(lat) && Number.isFinite(lon)) return { lat, lon, city: r.city || r.region || '' };
    } finally { clearTimeout(t); }
    throw new Error('定位失败');
  }
  async function weather(force) {
    const wx = $('nv-wx');
    const draw = (w) => {
      const [txt, ico] = WMO[w.code] || ['—', '·'];
      const d = new Date();
      wx.innerHTML = '<span class="nv-wx-main">' + ico + ' ' + esc(txt) + ' ' + Math.round(w.t) + '°C</span>' +
        (w.city ? '<span>' + esc(w.city) + '</span>' : '') +
        '<span>湿度 ' + Math.round(w.h) + '%</span>' +
        '<span>' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' 周' + WEEK[d.getDay()] + '</span>';
    };
    try {
      const old = JSON.parse(sessionStorage.getItem('hk-wx') || 'null');
      if (!force && old && Date.now() - old.at < 30 * 60e3) { draw(old); return old; }
    } catch (e) { /* ignore */ }
    try {
      const loc = await locate();
      const u = 'https://api.open-meteo.com/v1/forecast?latitude=' + loc.lat.toFixed(3) + '&longitude=' + loc.lon.toFixed(3) + '&current=temperature_2m,relative_humidity_2m,weather_code&timezone=auto';
      const c = (await (await fetch(u)).json()).current;
      const w = { t: c.temperature_2m, h: c.relative_humidity_2m, code: c.weather_code, city: loc.city, at: Date.now() };
      try { sessionStorage.setItem('hk-wx', JSON.stringify(w)); } catch (e) { /* ignore */ }
      draw(w);
      return w;
    } catch (e) {
      const d = new Date();
      wx.innerHTML = '<span class="nv-wx-main">天气暂时拿不到</span><span>' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' 周' + WEEK[d.getDay()] + '</span>';
      return null;
    }
  }

  /* ================= 正在听（经本站 Worker：Spotify 实时卡片优先，ListenBrainz 兜底） ================= */
  const np = $('nv-np');
  let npTimer = 0, prog = null, lastKey = '', npLast = 0;
  const mmss = (x) => Math.floor(x / 60) + ':' + pad(Math.floor(x % 60));
  // 进度显示在终端底部状态栏：顶边红线 + 右下角「♪ 42%」，鼠标放上去看具体时间
  function drawProg() {
    const pct = $('nv-pct'), line = $('nv-prog');
    if (!prog) { pct.hidden = true; line.classList.add('is-off'); line.style.width = '0'; return; }
    const now = prog.paused ? prog.pos : Math.min(prog.dur, prog.pos + (Date.now() - prog.t) / 1000);
    const p = prog.dur ? now / prog.dur : 0;
    pct.hidden = false;
    pct.textContent = (prog.paused ? '❚❚ ' : '♪ ') + Math.floor(p * 100) + '%';
    pct.parentElement.title = mmss(now) + ' / ' + mmss(prog.dur);
    line.classList.remove('is-off');
    line.style.width = (p * 100).toFixed(2) + '%';
    if (!prog.paused && now >= prog.dur && visible()) { clearTimeout(npTimer); npTimer = setTimeout(nowPlaying, 1500); prog.dur = 0; }   // 一首放完马上查下一首
  }
  setInterval(() => { if (prog && prog.dur && !prog.paused && visible()) drawProg(); }, 1000);
  // 鼠标移到播放卡片上：距上次查询超过 8 秒就马上再查一次（有人在看时反应更快）
  np.addEventListener('pointerenter', () => { if (Date.now() - npLast > 8e3) nowPlaying(); });
  async function nowPlaying() {
    clearTimeout(npTimer);
    if (!visible()) return;                      // 页面不可见就不查，回来时 visibilitychange 会再查
    let r;
    try { r = await (await fetch('/api/nowplaying', { cache: 'no-store' })).json(); } catch (e) { r = null; }
    // 省请求：正在播放且知道时长 → 等这首快放完再查（最多 60 秒查一次，防止切歌/暂停没发现）；没在播放 → 2 分钟一次
    // 节奏（兼顾速度和请求数）：播放中 20 秒一次（快放完时提前到歌曲结束后 1.5 秒），暂停中 30 秒，没在听 90 秒
    let wait = 90e3;
    if (r && r.playing) wait = r.dur > 0 ? Math.min(20e3, Math.max(3e3, (r.dur - r.pos) * 1000 + 1500)) : 20e3;
    else if (r && r.paused) wait = 30e3;
    npLast = Date.now();
    npTimer = setTimeout(nowPlaying, wait);
    const tn = $('nv-np-tn'), ar = $('nv-np-ar'), rec = $('nv-np-rec'), st = $('nv-np-state');
    const disc = np.querySelector('.nv-disc');
    if (!r || !r.track) {
      np.dataset.state = 'idle'; prog = null; drawProg();
      st.textContent = r && r.configured === false ? '还没连接' : r && r.expired ? 'Spotify 授权过期' : '暂时没有记录';
      tn.textContent = '—'; tn.removeAttribute('href');
      ar.textContent = r && r.configured === false ? '在设置页「导航页」里连接' : r && r.expired ? '去设置页重新连接' : '';
      rec.textContent = '';
      disc.classList.remove('has-art');
      return;
    }
    np.dataset.state = r.playing ? 'playing' : r.paused ? 'paused' : 'idle';
    st.textContent = r.playing ? '正在播放' : r.paused ? '已暂停' : '最近播放' + (r.ago ? ' · ' + r.ago : '');
    tn.textContent = r.track;
    if (r.url) tn.href = r.url; else tn.removeAttribute('href');
    ar.textContent = r.artist || '';
    rec.innerHTML = (r.recent || []).slice(0, 2).map((x, i) => '<span>' + (i ? '&nbsp;&nbsp;&nbsp;&nbsp;' : '最近') + '</span>' + esc(x.track) + ' — ' + esc(x.artist)).join('<br>');
    prog = (r.playing || r.paused) && r.dur > 0 ? { pos: r.pos + (r.paused ? 0 : Math.min(10, Math.max(0, (Date.now() - (r.at || Date.now())) / 1000))), dur: r.dur, t: Date.now(), paused: !!r.paused } : null;
    drawProg();
    const key = r.track + '|' + r.artist + '|' + (r.image || '');
    if (key === lastKey) return;
    lastKey = key;
    if (r.image && /^(https:\/\/|\/api\/cover\/)/.test(r.image)) { disc.style.setProperty('--art', 'url("' + r.image.replace(/"/g, '') + '")'); disc.classList.add('has-art'); }
    else disc.classList.remove('has-art');
  }

  /* ================= 链接运行情况 ================= */
  async function status() {
    let r;
    try { r = await (await fetch('/api/status', { cache: 'no-store' })).json(); } catch (e) { r = null; }
    const sites = (r && r.sites) || {};
    const days = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date(Date.now() - i * 864e5);
      days.push(d.toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' }));
    }
    let up = 0, checked = 0, okSum = 0, allSum = 0, msSum = 0, msN = 0;
    links.forEach((l) => {
      const x = l.url && sites[l.url];
      const dot = l.el.querySelector('.nv-dot');
      const bars = l.el.querySelectorAll('.nv-up i');
      const ms = l.el.querySelector('.ms');
      dot.className = 'nv-dot';
      if (!x || !l.check) { ms.textContent = l.url ? (l.check ? '待检测' : '—') : '—'; return; }
      checked++;
      if (x.last && x.last.ok) { up++; dot.classList.add('up'); } else dot.classList.add('down');
      ms.textContent = x.last && x.last.ok ? x.last.ms + 'ms' : (x.last && x.last.code ? String(x.last.code) : '超时');
      if (x.last && x.last.ok) { msSum += x.last.ms; msN++; }
      days.forEach((day, k) => {
        const v = x.days && x.days[day];
        if (!v || !v[1]) return;
        okSum += v[0]; allSum += v[1];
        const rate = v[0] / v[1];
        bars[k].className = rate >= 0.99 ? 'ok' : rate >= 0.8 ? 'warn' : 'bad';
        bars[k].title = day + ' · ' + Math.round(rate * 1000) / 10 + '%';
      });
    });
    const since = /^\d{4}-\d{2}-\d{2}$/.test(D.since || '') ? Math.max(0, Math.floor((Date.now() - new Date(D.since + 'T00:00:00+08:00')) / 864e5)) : null;
    $('nv-sum').innerHTML = (checked ? '<span class="g">' + up + ' / ' + checked + ' 正常</span> · 30 天可用率 ' + (allSum ? (Math.round(okSum / allSum * 1000) / 10) + '%' : '—') + (msN ? ' · 平均 ' + Math.round(msSum / msN) + 'ms' : '') : '<span>链接检测每 30 分钟一次</span>') +
      (since != null ? ' · 本站已运行 <b>' + since + '</b> 天' : '');
  }

  /* ================= 每日一言 ================= */
  const LOCAL_Q = [   // 语句库没加载到时的备用
    ['人生到处知何似，应似飞鸿踏雪泥。', '和子由渑池怀旧', '苏轼'],
    ['没必要的事不做，必须做的事尽快做。', '冰菓', '折木奉太郎'],
    ['行到水穷处，坐看云起时。', '终南别业', '王维'],
  ];
  // 一言来自本地语句库 assets/nav/quotes.js（不联网、秒出）：每天一句（按日期固定，所有人同一句），点古拉随机换
  const QS = Array.isArray(window.NAV_QUOTES) && window.NAV_QUOTES.length ? window.NAV_QUOTES : LOCAL_Q;
  const fmt = (x) => ({ q: x[0], a: '—— ' + [x[2], x[1] ? '《' + x[1] + '》' : ''].filter(Boolean).join(' ') });
  function showQ(v) { $('nv-q').textContent = v.q; $('nv-qa').textContent = v.a; }
  let qi = -1;
  function fortune(force) {
    if (force) { let i; do { i = Math.floor(Math.random() * QS.length); } while (QS.length > 1 && i === qi); qi = i; }
    else {
      const d = new Date();
      const n = d.getFullYear() * 372 + d.getMonth() * 31 + d.getDate();
      qi = (n * 2654435761 >>> 0) % QS.length;     // 打乱一下，免得每天挨着出
    }
    showQ(fmt(QS[qi]));
  }

  /* ================= 搜索（谷歌 / 必应 / 百度，记住上次选的） ================= */
  const ENGINES = {
    google: 'https://www.google.com/search?q=',
    bing: 'https://www.bing.com/search?q=',
    baidu: 'https://www.baidu.com/s?wd=',
  };
  const engBox = $('nv-eng'), qIn = $('nv-q-in');
  let eng = 'google';
  try { if (ENGINES[localStorage.getItem('hk-engine')]) eng = localStorage.getItem('hk-engine'); } catch (e) { /* ignore */ }
  function setEng(e, save) {
    if (!ENGINES[e]) return;
    eng = e;
    engBox.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.eng === e)));
    if (save) try { localStorage.setItem('hk-engine', e); } catch (err) { /* ignore */ }
  }
  setEng(eng);
  function search(q, e) {
    q = String(q || '').trim();
    if (!q) return false;
    window.open(ENGINES[e || eng] + encodeURIComponent(q), '_blank', 'noopener');
    return true;
  }
  engBox.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-eng]');
    if (b) { setEng(b.dataset.eng, true); qIn.focus(); }
  });
  qIn.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && !e.shiftKey) {   // Tab 轮换引擎
      e.preventDefault();
      const ks = Object.keys(ENGINES);
      setEng(ks[(ks.indexOf(eng) + 1) % ks.length], true);
    } else if (e.key === 'Escape') qIn.blur();
  });
  $('nv-search').addEventListener('submit', (e) => {
    e.preventDefault();
    if (search(qIn.value)) qIn.select();
  });

  /* ================= 命令行 ================= */
  const input = $('nv-in'), ghost = $('nv-ghost'), out = $('nv-out'), mode = main.querySelector('.nv-mode');
  const gura = $('nv-gura');
  const CMDS = ['cd', 'open', 'ls', 'help', 'google', 'bing', 'baidu', 'whoami', 'fortune', 'weather', 'date', 'clear', 'gura', 'sudo', 'exit'];
  const lines = [];
  // 只显示最近两行（命令 + 结果），每行超出就省略号，鼠标放上去看全文；区域高度固定，不会改变页面缩放
  function print(html) {
    String(html).split('\n').forEach((l) => lines.push(l));
    while (lines.length > 2) lines.shift();
    out.innerHTML = lines.map((l) => { const d = document.createElement('div'); d.innerHTML = l; d.title = d.textContent; return d.outerHTML; }).join('');
  }
  function hop() {
    if (reduce.matches) return;
    gura.classList.remove('is-hop'); void gura.offsetWidth; gura.classList.add('is-hop');
  }
  gura.addEventListener('animationend', () => gura.classList.remove('is-hop'));
  gura.addEventListener('click', () => { hop(); fortune(true); });
  const find = (name) => {
    name = String(name || '').toLowerCase().replace(/^~?\/?|\/$/g, '');
    return links.find((l) => l.name === name) || links.find((l) => l.name.startsWith(name));
  };
  function run(raw) {
    const cmd = raw.trim();
    if (!cmd) return;
    print('<span class="c">$ ' + esc(cmd) + '</span>');
    const [c, ...rest] = cmd.split(/\s+/);
    const arg = rest.join(' ');
    switch (c.toLowerCase()) {
      case 'cd': case 'open': {
        if (!arg || arg === '~') { print('你已经在 ~/links 了'); break; }
        const l = find(arg);
        if (!l) print('<span class="e">cd: 没有这个目录：' + esc(arg) + '</span>  （试试 ls）');
        else if (!open(l)) print(esc(l.name) + '/ 还没设置地址');
        else { select(links.indexOf(l)); print('正在打开 ' + esc(l.name) + '/ …'); }
        break;
      }
      case 'g': case 'google': case 'bing': case 'bd': case 'baidu': {
        const e2 = { g: 'google', google: 'google', bing: 'bing', bd: 'baidu', baidu: 'baidu' }[c.toLowerCase()];
        if (!arg) { setEng(e2, true); print('搜索引擎换成 ' + e2); }
        else { search(arg, e2); print('用 ' + e2 + ' 搜索：' + esc(arg)); }
        break;
      }
      case 'ls': print(links.map((l) => esc(l.name) + '/').join('  ') || '（空）'); break;
      case 'help': print('cd 名字 · ls · g/bing/bd 关键词 · fortune · weather · whoami · date · clear'); break;
      case 'whoami': {
        const c2 = window.CONTACT_DATA && window.CONTACT_DATA.profile;
        print(esc((c2 && c2.name) || 'He-TW') + ' — ' + esc((c2 && c2.motto) || '淡看云烟随风去，笑拥晨光自怡然'));
        break;
      }
      case 'fortune': fortune(true); hop(); print('古拉换了一句'); break;
      case 'weather': print('重新定位中…'); weather(true).then((w) => print(w ? '天气已更新' : '<span class="e">天气暂时拿不到</span>')); break;
      case 'date': print(new Date().toLocaleString('zh-CN', { hour12: false })); break;
      case 'clear': lines.length = 0; out.innerHTML = ''; break;
      case 'gura': case 'a': hop(); print('<b style="color:#8aa9c9;font-weight:400">古拉：</b>a.'); break;
      case 'sudo': print('<span class="e">[sudo] 节能主义者拒绝了你的请求。</span>'); break;
      case 'exit': print('这里是网页，关不掉的 :)'); break;
      case 'rm': print('<span class="e">别删，好不容易做的。</span>'); break;
      default: {
        const l = find(c);
        if (l && open(l)) { select(links.indexOf(l)); print('正在打开 ' + esc(l.name) + '/ …'); }
        else print('<span class="e">command not found: ' + esc(c) + '</span>  （输入 help）');
      }
    }
  }
  function suggest() {
    const v = input.value;
    let s = '';
    const m = v.match(/^(cd|open)\s+(\S*)$/i);
    if (m && m[2]) { const l = links.find((x) => x.name.startsWith(m[2].toLowerCase())); if (l) s = v + l.name.slice(m[2].length) + '/'; }
    else if (/^\S+$/.test(v)) { const c = CMDS.find((x) => x.startsWith(v.toLowerCase()) && x !== v.toLowerCase()); if (c) s = v + c.slice(v.length); }
    ghost.textContent = s;
    return s;
  }
  input.addEventListener('input', suggest);
  input.addEventListener('focus', () => { mode.textContent = 'INSERT'; mode.classList.add('ins'); });
  input.addEventListener('blur', () => { mode.textContent = 'NORMAL'; mode.classList.remove('ins'); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      const s = suggest();
      if (s) { e.preventDefault(); input.value = s.replace(/\/$/, ''); ghost.textContent = ''; }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(input.value); input.value = ''; ghost.textContent = '';
    } else if (e.key === 'Escape') { input.blur(); }
  });
  $('nv-chips').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-cmd]');
    if (b) run(b.dataset.cmd);
  });

  // 键盘：只在本栏目、没在输入框里时生效
  document.addEventListener('keydown', (e) => {
    if (document.body.dataset.page !== 'nav' || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); select(Math.min(links.length - 1, cur + 1)); }
    else if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); select(Math.max(0, cur - 1)); }
    else if (e.key === 'Enter' && cur >= 0 && t === document.body) { e.preventDefault(); open(links[cur]); }
    else if (/^[1-9]$/.test(e.key) && links[+e.key - 1]) { select(+e.key - 1); open(links[+e.key - 1]); }
    else if (e.key === '/' || e.key === ':') { e.preventDefault(); input.focus(); }
    else if (e.key === 's') { e.preventDefault(); qIn.focus(); }
  });

  /* ================= 电脑：一屏放下 ================= */
  const win = main.querySelector('.nv-win');
  const credit = main.querySelector('.nv-credit');
  function fit() {
    win.style.zoom = '';
    if (window.innerWidth <= 980 || document.body.dataset.page !== 'nav') return;
    const cs = getComputedStyle(main);
    const avail = main.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - (credit ? credit.offsetHeight + parseFloat(cs.rowGap || cs.gap || 0) : 0);
    const need = win.offsetHeight;
    if (need > avail && avail > 0) win.style.zoom = Math.max(0.6, avail / need).toFixed(3);
  }
  let fitRaf = 0;
  function refit() { cancelAnimationFrame(fitRaf); fitRaf = requestAnimationFrame(fit); }
  window.addEventListener('resize', refit, { passive: true });

  /* ================= 启动 ================= */
  let started = false;
  function start() {
    requestAnimationFrame(fit);
    syncDot();
    nowPlaying();
    if (started) return;
    started = true;
    weather();
    status();
    fortune();
    setInterval(() => { if (visible()) status(); }, 10 * 60e3);
  }
  window.addEventListener('hk:view', (e) => { if (e.detail && e.detail.view === 'nav') start(); });
  document.addEventListener('visibilitychange', () => { if (visible()) { tick(); if (Date.now() - npLast > 5e3) nowPlaying(); } });
  window.addEventListener('focus', () => { if (visible() && Date.now() - npLast > 8e3) nowPlaying(); });
  if (document.body.dataset.page === 'nav') start();
  else { fortune(); setTimeout(() => { if (!started) weather(); }, 2000); }   // 其它栏目时提前准备好一言和天气，切过来不用等
})();
