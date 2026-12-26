/* nav.js v3.4 · v3.4 手机端链接点一次选中、再点打开 · v3.3 v3.3 去掉指针钟 · v3.0 v3.0 简约代码风：大号等宽时钟 + key/value 信息块、字符进度条、极简指针钟（秒是绕圈的红点） · v2.9 v2.9 年进度改成整年点阵日历（canvas，一天画一次）、指针钟改表盘（日期窗 / 星期 / 秒圈） · v2.8 v2.8 点阵数字钟 + 指针钟、搜索框左右键换引擎、去掉 1–9 直达与年进度 · v2.7 v2.7 链接图标可在后台选（Iconify），图标统一灰 + 红；声波纹 32 根、播放时才动 · v2.6 v2.6 进度条改声波纹、链接图标带品牌色、今年进度改 12 个月分格 + 还剩几天 · v2.5 v2.5 去头像、链接加图标并按分组包起来、今年进度、一言打字机、封面取色做背景光 · v2.1 v2.1 站内链接（/#blog）本页切换 · v2.0 v2.0 正在听节奏：播放 20 秒 / 暂停 30 秒 / 空闲 90 秒，回到页面或鼠标移到卡片立即刷新 · v1.9 v1.9 识别暂停（显示已暂停、进度停住）· v1.8 v1.8 一言改用本地语句库 assets/nav/quotes.js（不联网）· v1.7 v1.7 正在听按歌曲剩余时间安排下次查询（播放中最多 60 秒一次、不播放 2 分钟一次）· v1.6 v1.6 命令输出固定两行、内容变化不再重算缩放（只在窗口大小变化时）· v1.5 v1.5 进度移到状态栏（顶边红线 + ♪ 百分比）· v1.4 v1.4 一言秒出（先显示缓存、预取下一句）· v1.3 v1.3 电脑窗口太矮时整体等比缩小，保证一屏放下（Chrome 有书签栏时也不滚动）· v1.2 v1.2 加搜索框（谷歌/必应/百度）· v1.1 v1.1 正在听支持 Spotify 实时卡片（有进度，本地每秒走）· 第五栏「导航」（终端风）
   - 时钟：访客本机时间，每秒走
   - 天气：先用网易定位（国内 IP 走直连，开了 VPN 也大多能拿到真实城市），失败再用 ipinfo；坐标交给 Open-Meteo 查天气。30 分钟内不重复查
   - 正在听：本站 Worker 的 /api/nowplaying（代理 ListenBrainz），30 秒刷新一次，只在本栏目可见时刷新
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
  // 右侧装饰列：站内写 ~/本站，站外写域名（像 ls 的最后一列）
  const host = (u) => { if (!u) return '—'; if (inner(u)) return '~/本站'; try { return new URL(u, location.href).hostname.replace(/^www\./, '') + ' ↗'; } catch (e) { return ''; } };
  const inner = (u) => { const m = /^\/?#([a-z]+)$/.exec(u || ''); return m && document.querySelector('.nav-capsule [data-view-link="' + m[1] + '"]'); };
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const visible = () => document.body.dataset.page === 'nav' && !document.hidden;
  const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
  const pad = (n) => String(n).padStart(2, '0');

  /* ================= 链接 ================= */
  const links = [], touchUI = matchMedia('(hover: none)');
  let armed = -1;
  const list = $('nv-list');
  // 链接图标：按域名 / 名字匹配（Simple Icons 填充、Lucide 描边），都不匹配用地球
  const IC = {"github":["f","M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"],"gitee":["f","M11.984 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.016 0zm6.09 5.333c.328 0 .593.266.592.593v1.482a.594.594 0 0 1-.593.592H9.777c-.982 0-1.778.796-1.778 1.778v5.63c0 .327.266.592.593.592h5.63c.982 0 1.778-.796 1.778-1.778v-.296a.593.593 0 0 0-.592-.593h-4.15a.592.592 0 0 1-.592-.592v-1.482a.593.593 0 0 1 .593-.592h6.815c.327 0 .593.265.593.592v3.408a4 4 0 0 1-4 4H5.926a.593.593 0 0 1-.593-.593V9.778a4.444 4.444 0 0 1 4.445-4.444h8.296Z"],"bilibili":["f","M17.813 4.653h.854c1.51.054 2.769.578 3.773 1.574 1.004.995 1.524 2.249 1.56 3.76v7.36c-.036 1.51-.556 2.769-1.56 3.773s-2.262 1.524-3.773 1.56H5.333c-1.51-.036-2.769-.556-3.773-1.56S.036 18.858 0 17.347v-7.36c.036-1.511.556-2.765 1.56-3.76 1.004-.996 2.262-1.52 3.773-1.574h.774l-1.174-1.12a1.234 1.234 0 0 1-.373-.906c0-.356.124-.658.373-.907l.027-.027c.267-.249.573-.373.92-.373.347 0 .653.124.92.373L9.653 4.44c.071.071.134.142.187.213h4.267a.836.836 0 0 1 .16-.213l2.853-2.747c.267-.249.573-.373.92-.373.347 0 .662.151.929.4.267.249.391.551.391.907 0 .355-.124.657-.373.906zM5.333 7.24c-.746.018-1.373.276-1.88.773-.506.498-.769 1.13-.786 1.894v7.52c.017.764.28 1.395.786 1.893.507.498 1.134.756 1.88.773h13.334c.746-.017 1.373-.275 1.88-.773.506-.498.769-1.129.786-1.893v-7.52c-.017-.765-.28-1.396-.786-1.894-.507-.497-1.134-.755-1.88-.773zM8 11.107c.373 0 .684.124.933.373.25.249.383.569.4.96v1.173c-.017.391-.15.711-.4.96-.249.25-.56.374-.933.374s-.684-.125-.933-.374c-.25-.249-.383-.569-.4-.96V12.44c0-.373.129-.689.386-.947.258-.257.574-.386.947-.386zm8 0c.373 0 .684.124.933.373.25.249.383.569.4.96v1.173c-.017.391-.15.711-.4.96-.249.25-.56.374-.933.374s-.684-.125-.933-.374c-.25-.249-.383-.569-.4-.96V12.44c.017-.391.15-.711.4-.96.249-.249.56-.373.933-.373Z"],"_blog":["s","<path d=\"M12 5v16\"/><path d=\"M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z\"/>"],"_cal":["s","<path d=\"M8 2v3\"/><path d=\"M16 2v3\"/><rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"/><path d=\"M3 9h18\"/>"],"_music":["s","<path d=\"M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3\"/>"],"_heart":["s","<path d=\"M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5\"/>"],"_globe":["s","<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20\"/><path d=\"M2 12h20\"/>"],"_rss":["s","<path d=\"M4 11a9 9 0 0 1 9 9\"/><path d=\"M4 4a16 16 0 0 1 16 16\"/><circle cx=\"5\" cy=\"19\" r=\"1\"/>"],"_code":["s","<path d=\"m16 18 6-6-6-6\"/><path d=\"m8 6-6 6 6 6\"/>"]};
  function icon(it) {
    const cu = it.icon && D.iconData && D.iconData[it.icon];   // 后台选的图标优先
    if (cu && cu.body) return '<svg viewBox="0 0 ' + (+cu.width || 24) + ' ' + (+cu.height || 24) + '"' + (/currentColor/.test(cu.body) ? '' : ' class="gray"') + '>' + cu.body + '</svg>';
    const u = (it.url || '').toLowerCase(), n = (it.name || '').toLowerCase();
    let k = Object.keys(IC).find((x) => x[0] !== '_' && (u.includes(x) || n === x.replace(/\..*/, '')));
    if (!k) k = inner(it.url) || /blog|post|博客/.test(n) ? '_blog' : /class|time|课/.test(u + n) ? '_cal' : /listen|music|fm|歌/.test(u + n) ? '_music' : /friend|友/.test(n) ? '_heart' : /rss|feed/.test(u + n) ? '_rss' : '_globe';
    const v = IC[k];
    return v[0] === 'f' ? '<svg viewBox="0 0 24 24" fill="currentColor"><path d="' + v[1] + '"/></svg>' : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + v[1] + '</svg>';
  }
  (D.groups || []).forEach((g) => {
    const items = (g.items || []).filter((it) => it && it.name && (it.url || local));
    if (!items.length) return;
    const box = document.createElement('div');
    box.className = 'nv-gp';
    const h = document.createElement('p');
    h.className = 'nv-grp';
    h.textContent = '# ' + (g.name || '链接');
    box.appendChild(h);
    list.appendChild(box);
    items.forEach((it) => {
      const i = links.length;
      const a = document.createElement('a');
      a.className = 'nv-row' + (it.url ? '' : ' is-empty');
      if (it.url) { a.href = it.url; const iv = inner(it.url); if (iv) a.dataset.viewLink = iv.dataset.viewLink; else { a.target = '_blank'; a.rel = 'noopener'; } }
      a.dataset.i = i;
      const svg = icon(it);
      a.innerHTML = '<span class="n">' + (i < 9 ? i + 1 : '') + '</span><i class="nv-dot' + (it.url && inner(it.url) ? ' in' : '') + '"></i><span class="ic" aria-hidden="true">' + icon(it) + '</span><span class="d">' + esc(it.name.replace(/\/$/, '')) + '/</span><span class="s">' + esc(it.desc || '') + '</span><span class="h">' + esc(host(it.url)) + '</span>';
      a.addEventListener('mouseenter', () => { select(i); show(i); });
      // 手机（无悬停）：点一次只选中，再点一次才打开
      a.addEventListener('click', (e) => {
        if (!touchUI.matches || armed === i) return;
        e.preventDefault(); e.stopPropagation(); armed = i; select(i); show(i); setMode();
      });
      a.addEventListener('focus', () => { select(i); show(i); });
      box.appendChild(a);
      links.push({ name: it.name.replace(/\/$/, '').toLowerCase(), url: it.url, el: a });
    });
  });
  let cur = Math.max(0, links.findIndex((l) => l.url));
  if (!links.length) cur = -1;
  function select(i) {
    if (i < 0 || i >= links.length) return;
    cur = i;
    links.forEach((l, k) => l.el.classList.toggle('is-on', k === i));
    $('nv-pos').textContent = (i + 1) + '/' + links.length;
  }
  // 状态栏：路径跟着选中的链接走（~/links/github  github.com ↗），离开列表回到 ~/links
  function show(i) {
    const l = links[i]; if (!l) return;
    $('nv-path').textContent = '~/links/' + l.name;
    $('nv-hint').textContent = !l.url ? '（还没设置地址）' : inner(l.url) ? '站内 →' : host(l.url);
  }
  function unshow() { $('nv-path').textContent = '~/links'; $('nv-hint').textContent = ''; }
  list.addEventListener('mouseleave', () => { if (!touchUI.matches) unshow(); });
  list.addEventListener('focusout', (e) => { if (!list.contains(e.relatedTarget) && !touchUI.matches) unshow(); });
  document.addEventListener('click', (e) => {   // 手机：点到列表外面取消选中
    if (armed < 0 || e.target.closest('.nv-row')) return;
    armed = -1; unshow(); setMode();
  });
  // 模式：INSERT 打字 > VISUAL 手机选中链接 > ♪ PLAY 正在播放 > NORMAL
  let modeKey = '', playing = false;
  function setMode() {
    const m = main.querySelector('.nv-mode'); if (!m) return;
    const a = document.activeElement;
    const k = a && (a.id === 'nv-in' || a.id === 'nv-q-in') ? 'ins' : armed >= 0 ? 'vis' : playing ? 'play' : '';
    if (k === modeKey) return;
    modeKey = k;
    m.className = 'nv-mode' + (k ? ' ' + k : '');
    m.textContent = { ins: 'INSERT', vis: 'VISUAL', play: '♪ PLAY', '': 'NORMAL' }[k];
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
    if (d.getSeconds() === 0 || !yearDone) year(d);
  }
  // 指针钟：刻度只画一次，之后每秒只改三根指针的 transform
  // 今年进度：2026 ▰▰▰▰▱ 98%
  let yearDone = false;
  // 今年进度：一整年的点阵日历（列 = 周，行 = 周一到周日），过去的天红色、今天白色、之后的节日金色；canvas 每天只画一次
  let yearDay = '';
  function year(d) {
    yearDone = true;
    const key = d.toDateString();
    if (key !== yearDay) { yearDay = key; drawYear(d); }
    fest(d);
  }
  function drawYear(d) {
    const y = d.getFullYear(), a = new Date(y, 0, 1), total = Math.round((new Date(y + 1, 0, 1) - a) / 864e5);
    const today = Math.floor((new Date(y, d.getMonth(), d.getDate()) - a) / 864e5), left = total - today - 1;
    const p = (today + 1) / total, N = 20, f = Math.min(N, Math.round(p * N));
    $('nv-date').innerHTML = y + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' <span class="c">周' + WEEK[d.getDay()] + '</span>';
    $('nv-year-t').innerHTML = '<span class="bar"><i>' + '━'.repeat(f) + '</i>' + '─'.repeat(N - f) + '</span> ' + (p * 100).toFixed(1) + '% <span class="c">// 还剩 ' + left + ' 天</span>';
  }

  // 最近的节日：公历固定节日 + 农历节日 / 清明（2026–2036 预先算好的公历日期，过了 2036 只剩公历节日）
  const FIX = [['0101', '元旦'], ['0214', '情人节'], ['0308', '妇女节'], ['0501', '劳动节'], ['0504', '青年节'], ['0601', '儿童节'], ['1001', '国庆节'], ['1031', '万圣夜'], ['1224', '平安夜'], ['1225', '圣诞节']];
  const LUNAR = {"2026":[["0126","腊八节"],["0216","除夕"],["0217","春节"],["0303","元宵节"],["0619","端午节"],["0819","七夕"],["0925","中秋节"],["1018","重阳节"]],"2027":[["0115","腊八节"],["0205","除夕"],["0206","春节"],["0220","元宵节"],["0609","端午节"],["0808","七夕"],["0915","中秋节"],["1008","重阳节"]],"2028":[["0104","腊八节"],["0125","除夕"],["0126","春节"],["0209","元宵节"],["0528","端午节"],["0826","七夕"],["1003","中秋节"],["1026","重阳节"]],"2029":[["0122","腊八节"],["0212","除夕"],["0213","春节"],["0227","元宵节"],["0616","端午节"],["0816","七夕"],["0922","中秋节"],["1016","重阳节"]],"2030":[["0111","腊八节"],["0202","除夕"],["0203","春节"],["0217","元宵节"],["0605","端午节"],["0805","七夕"],["0912","中秋节"],["1005","重阳节"]],"2031":[["0101","腊八节"],["0122","除夕"],["0123","春节"],["0206","元宵节"],["0624","端午节"],["0824","七夕"],["1001","中秋节"],["1024","重阳节"]],"2032":[["0120","腊八节"],["0210","除夕"],["0211","春节"],["0225","元宵节"],["0612","端午节"],["0812","七夕"],["0919","中秋节"],["1012","重阳节"]],"2033":[["0108","腊八节"],["0130","除夕"],["0131","春节"],["0214","元宵节"],["0601","端午节"],["0801","七夕"],["0908","中秋节"],["1001","重阳节"]],"2034":[["0127","腊八节"],["0218","除夕"],["0219","春节"],["0305","元宵节"],["0620","端午节"],["0820","七夕"],["0927","中秋节"],["1020","重阳节"]],"2035":[["0116","腊八节"],["0207","除夕"],["0208","春节"],["0222","元宵节"],["0610","端午节"],["0810","七夕"],["0916","中秋节"],["1009","重阳节"]],"2036":[["0105","腊八节"],["0127","除夕"],["0128","春节"],["0211","元宵节"],["0530","端午节"],["0828","七夕"],["1004","中秋节"],["1027","重阳节"]]};
  const QM = {"2026":"0405","2027":"0405","2028":"0404","2029":"0404","2030":"0405","2031":"0405","2032":"0404","2033":"0404","2034":"0405","2035":"0405","2036":"0404"};
  function fest(d) {
    const el = $('nv-fest');
    if (!el) return;
    const today = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    let best = null;
    for (const y of [d.getFullYear(), d.getFullYear() + 1]) {
      const list = FIX.concat(LUNAR[y] || [], QM[y] ? [[QM[y], '清明节']] : []);
      for (const [md, n] of list) {
        const t = new Date(y, +md.slice(0, 2) - 1, +md.slice(2));
        const k = Math.round((t - today) / 864e5);
        if (k >= 0 && (!best || k < best.k)) best = { k, n, t };
      }
      if (best) break;
    }
    if (!best) { el.textContent = ''; return; }
    const when = best.k === 0 ? '今天' : best.k === 1 ? '明天' : best.k + ' 天后';
    el.innerHTML = '"' + best.n + '" <span class="c">// ' + when + '</span>';
    el.title = best.t.getFullYear() + '-' + pad(best.t.getMonth() + 1) + '-' + pad(best.t.getDate());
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
        '<span>湿度 ' + Math.round(w.h) + '%</span>';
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
      wx.innerHTML = '<span class="nv-wx-main">暂时拿不到</span>';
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
    const bar = $('nv-np-bar');
    playing = !!(prog && !prog.paused && prog.dur); setMode();
    if (!prog) { pct.hidden = true; bar.hidden = true; line.classList.add('is-off'); line.style.width = '0'; return; }
    const now = prog.paused ? prog.pos : Math.min(prog.dur, prog.pos + (Date.now() - prog.t) / 1000);
    const p = prog.dur ? now / prog.dur : 0;
    pct.hidden = false;
    pct.textContent = (prog.paused ? '❚❚ ' : '♪ ') + Math.floor(p * 100) + '%';
    pct.parentElement.title = mmss(now) + ' / ' + mmss(prog.dur);
    line.classList.remove('is-off');
    line.style.width = (p * 100).toFixed(2) + '%';
    bar.hidden = false;
    $('nv-np-fill').style.width = (p * 100).toFixed(2) + '%';
    const wv = $('nv-np-wave'), on = Math.round(p * WAVE_N);
    if (wv.dataset.on !== String(on)) { wv.dataset.on = on; Array.prototype.forEach.call(wv.children, (x, k) => { x.className = k < on ? 'on' : k === on ? 'hd' : ''; }); }
    $('nv-np-t0').textContent = mmss(now); $('nv-np-t1').textContent = mmss(prog.dur);
    if (!prog.paused && now >= prog.dur && visible()) { clearTimeout(npTimer); npTimer = setTimeout(nowPlaying, 1500); prog.dur = 0; }   // 一首放完马上查下一首
  }
  setInterval(() => { if (prog && prog.dur && !prog.paused && visible()) drawProg(); }, 1000);
  // 声波纹：每首歌按歌名生成一组固定高度（同一首歌每次一样），已播放部分上色
  const WAVE_N = 32;
  function wave(seed) {
    const wv = $('nv-np-wave');
    let h = 2166136261;
    for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    let html = '';
    for (let i = 0; i < WAVE_N; i++) {
      h = Math.imul(h ^ (h >>> 15), 2246822507); h ^= h >>> 13;
      const r = ((h >>> 0) % 1000) / 1000, env = .45 + .55 * Math.sin(Math.PI * (i + .5) / WAVE_N);
      html += '<i style="--h:' + Math.round(18 + 82 * env * (.35 + .65 * r)) + '%;--d:-' + (r * 1.2).toFixed(2) + 's"></i>';
    }
    wv.innerHTML = html; wv.dataset.on = '';
  }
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
    const disc = np.querySelector('.nv-art');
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
    $('nv-np-src').href = r.url && /spotify\.com/.test(r.url) ? r.url : 'https://open.spotify.com/';
    ar.textContent = r.artist || '';
    rec.innerHTML = (r.recent || []).slice(0, 2).map((x) => '<p><b>' + esc(x.track) + '</b><span>' + esc(x.artist) + '</span></p>').join('');
    prog = (r.playing || r.paused) && r.dur > 0 ? { pos: r.pos + (r.paused ? 0 : Math.min(10, Math.max(0, (Date.now() - (r.at || Date.now())) / 1000))), dur: r.dur, t: Date.now(), paused: !!r.paused } : null;
    drawProg();
    const key = r.track + '|' + r.artist + '|' + (r.image || '');
    if (key === lastKey) return;
    wave(r.track + r.artist); drawProg();
    lastKey = key;
    if (r.image && /^(https:\/\/|\/api\/cover\/)/.test(r.image)) { disc.style.setProperty('--art', 'url("' + r.image.replace(/"/g, '') + '")'); disc.classList.add('has-art'); tint(r.image); }
    else { disc.classList.remove('has-art'); main.style.removeProperty('--nv-ambc'); }
  }

  // 封面取色：缩到 16×16 取平均色（偏暗的提亮、太灰的不用），做整页背景光；图片不允许跨域读取就保持默认红
  function tint(src) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const c = document.createElement('canvas'); c.width = c.height = 16;
        const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, 16, 16);
        const px = x.getImageData(0, 0, 16, 16).data;
        let r = 0, g = 0, b = 0, w = 0;
        for (let i = 0; i < px.length; i += 4) {
          const mx = Math.max(px[i], px[i + 1], px[i + 2]), mn = Math.min(px[i], px[i + 1], px[i + 2]);
          const k = (mx - mn) / 255 + .05;           // 鲜艳的像素权重大
          r += px[i] * k; g += px[i + 1] * k; b += px[i + 2] * k; w += k;
        }
        r /= w; g /= w; b /= w;
        const m = Math.max(r, g, b) || 1, f = Math.max(1, 170 / m);
        main.style.setProperty('--nv-ambc', 'rgb(' + Math.round(Math.min(255, r * f)) + ', ' + Math.round(Math.min(255, g * f)) + ', ' + Math.round(Math.min(255, b * f)) + ')');
      } catch (e) { main.style.removeProperty('--nv-ambc'); }
    };
    img.onerror = () => main.style.removeProperty('--nv-ambc');
    img.src = src;
  }

  /* ================= 底部一行：链接数 + 本站运行天数 ================= */
  function since() {
    const total = links.filter((l) => l.url).length;
    const n = /^\d{4}-\d{2}-\d{2}$/.test(D.since || '') ? Math.max(0, Math.floor((Date.now() - new Date(D.since + 'T00:00:00+08:00')) / 864e5)) : null;
    if (n != null) $('nv-git').textContent = 'git:(main) · up ' + n + 'd';
    $('nv-sum').innerHTML = '<span class="g">' + total + ' 个链接</span>' + (n != null ? ' · 本站已运行 <b>' + n + '</b> 天' : '');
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
  // 打字机：一个字一个字打出来，作者在打完后出现（减少动态效果时直接显示）
  let typeT = 0;
  function showQ(v) {
    const q = $('nv-q'), a = $('nv-qa');
    clearTimeout(typeT);
    if (reduce.matches) { q.textContent = v.q; a.textContent = v.a; return; }
    const chars = Array.from(v.q);
    let i = 0;
    q.textContent = ''; a.textContent = ''; q.classList.add('is-typing');
    (function step() {
      q.textContent = chars.slice(0, ++i).join('');
      if (i < chars.length) typeT = setTimeout(step, /[，。！？、,.!?]/.test(chars[i - 1]) ? 220 : 55);
      else { q.classList.remove('is-typing'); a.textContent = v.a; }
    })();
  }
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
    } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
      // 左右键换引擎：输入框是空的，或光标已经在最左 / 最右时才换，不影响正常移动光标
      const L = qIn.value.length, a = qIn.selectionStart, b = qIn.selectionEnd;
      if (L && !(a === b && ((e.key === 'ArrowLeft' && a === 0) || (e.key === 'ArrowRight' && a === L)))) return;
      e.preventDefault();
      const ks = Object.keys(ENGINES);
      setEng(ks[(ks.indexOf(eng) + (e.key === 'ArrowLeft' ? ks.length - 1 : 1)) % ks.length], true);
    } else if (e.key === 'Escape') qIn.blur();
  });
  $('nv-search').addEventListener('submit', (e) => {
    e.preventDefault();
    if (search(qIn.value)) qIn.select();
  });

  /* ================= 命令行 ================= */
  const input = $('nv-in'), ghost = $('nv-ghost'), out = $('nv-out'), mode = main.querySelector('.nv-mode');
  const gura = $('nv-gura');
  const CMDS = ['cd', 'open', 'ls', 'help', 'neofetch', 'history', 'vim', 'google', 'bing', 'baidu', 'whoami', 'fortune', 'weather', 'date', 'clear', 'gura', 'sudo', 'exit'];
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
  /* neofetch：古拉 + 本站信息，clear / fortune / 点古拉 变回说话 */
  const side = main.querySelector('.nv-side'), neo = $('nv-neo');
  function neofetch() {
    const q = $('nv-quote'), t = main.querySelector('.nv-tail');
    const h = q.offsetHeight + (t ? t.offsetHeight : 0) + gura.offsetHeight;
    const up = /^\d{4}-\d{2}-\d{2}$/.test(D.since || '') ? Math.max(0, Math.floor((Date.now() - new Date(D.since + 'T00:00:00+08:00')) / 864e5)) + ' days' : '—';
    const song = (playing ? '♪ ' : '') + ($('nv-np-tn').textContent || '—');
    const wxm = main.querySelector('.nv-wx-main');
    const CF = '<svg class="nv-neo-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M16.5088 16.8447c.1475-.5068.0908-.9707-.1553-1.3154-.2246-.3164-.6045-.499-1.0615-.5205l-8.6592-.1123a.1559.1559 0 0 1-.1333-.0713c-.0283-.042-.0351-.0986-.021-.1553.0278-.084.1123-.1484.2036-.1562l8.7359-.1123c1.0351-.0489 2.1601-.8868 2.5537-1.9136l.499-1.3013c.0215-.0561.0293-.1128.0147-.168-.5625-2.5463-2.835-4.4453-5.5499-4.4453-2.5039 0-4.6284 1.6177-5.3876 3.8614-.4927-.3658-1.1187-.5625-1.794-.499-1.2026.119-2.1665 1.083-2.2861 2.2856-.0283.31-.0069.6128.0635.894C1.5683 13.171 0 14.7754 0 16.752c0 .1748.0142.3515.0352.5273.0141.083.0844.1475.1689.1475h15.9814c.0909 0 .1758-.0645.2032-.1553l.12-.4268zm2.7568-5.5634c-.0771 0-.1611 0-.2383.0112-.0566 0-.1054.0415-.127.0976l-.3378 1.1744c-.1475.5068-.0918.9707.1543 1.3164.2256.3164.6055.498 1.0625.5195l1.8437.1133c.0557 0 .1055.0263.1329.0703.0283.043.0351.1074.0214.1562-.0283.084-.1132.1485-.204.1553l-1.921.1123c-1.041.0488-2.1582.8867-2.5527 1.914l-.1406.3585c-.0283.0713.0215.1416.0986.1416h6.5977c.0771 0 .1474-.0489.169-.126.1122-.4082.1757-.837.1757-1.2803 0-2.6025-2.125-4.727-4.7344-4.727"/></svg>';
    const kv = [['OS', 'Cloudflare Workers'], ['Uptime', up], ['Shell', 'gura-sh 1.0'], ['Links', links.filter((l) => l.url).length + ' 个'], ['Music', song], ['Weather', wxm ? wxm.textContent.trim() : '—']];
    neo.innerHTML = '<img src="assets/nav/gura.png" alt="" width="48" height="42"><div class="nv-neo-t"><p class="nv-neo-h"><b>he-tw</b>@<b>links</b></p><p class="nv-neo-hr">-----------</p>' +
      kv.map((x) => '<p><span>' + x[0] + '</span>' + (x[0] === 'OS' ? CF : '') + esc(x[1]) + '</p>').join('') + '<p class="nv-neo-c"><i></i><i></i><i></i><i></i><i></i><i></i></p></div>';
    neo.style.minHeight = h + 'px';
    neo.hidden = false; side.classList.add('is-neo'); side.querySelector('.nv-cmd b').textContent = 'neofetch';
  }
  function unneo() { if (!neo.hidden) { neo.hidden = true; side.classList.remove('is-neo'); side.querySelector('.nv-cmd b').textContent = 'fortune | gurasay'; } }
  // 打错字：找最像的（编辑距离 ≤ 2）
  function near(w, pool) {
    w = String(w || '').toLowerCase(); let best = '', bd = 3;
    pool.forEach((x) => {
      const a = w, b = x; const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
      for (let j = 1; j <= b.length; j++) dp[0][j] = j;
      for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      const d = dp[a.length][b.length]; if (d < bd) { bd = d; best = x; }
    });
    return best;
  }
  // vim 风：消息显示在底部状态栏，3 秒后恢复
  let vimT = 0;
  function vimMsg(txt, err) {
    const p = $('nv-path'); clearTimeout(vimT);
    p.textContent = txt; p.classList.toggle('err', !!err); $('nv-hint').textContent = '';
    vimT = setTimeout(() => { p.classList.remove('err'); unshow(); }, 3000);
  }
  const hist = []; let hi = 0;
  function run(raw) {
    const cmd = raw.trim();
    if (!cmd) return;
    if (hist[hist.length - 1] !== cmd) hist.push(cmd); if (hist.length > 50) hist.shift(); hi = hist.length;
    print('<span class="c">$ ' + esc(cmd) + '</span>');
    const [c, ...rest] = cmd.split(/\s+/);
    const arg = rest.join(' ');
    switch (c.toLowerCase()) {
      case 'cd': case 'open': {
        if (!arg || arg === '~') { print('你已经在 ~/links 了'); break; }
        const l = find(arg);
        if (!l) { const n2 = near(arg.replace(/\/$/, ''), links.map((x) => x.name)); print('<span class="e">cd: 没有这个目录：' + esc(arg) + '</span>' + (n2 ? '  你是不是想找 <b>' + esc(n2) + '/</b>' : '  （试试 ls）')); }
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
      case 'help': print('cd 名字 · ls · g/bing/bd 关键词 · neofetch · fortune · history · weather · date · clear'); break;
      case 'neofetch': case 'fastfetch': neofetch(); print('he-tw@links 的系统信息'); break;
      case 'history': print(hist.slice(-8).map((x, k) => '<span class="c">' + (hist.length - Math.min(8, hist.length) + k + 1) + '</span> ' + esc(x)).join('  ')); break;
      case ':q': case ':q!': case ':qa': vimMsg('E37: 别走嘛（这里是网页，退不出去的）', true); print('<span class="e">E37: No write since last change</span>'); break;
      case ':wq': case ':x': case ':w': vimMsg('"links" 已保存 · 其实什么都没改'); print('"links" ' + links.length + 'L written'); break;
      case ':help': vimMsg('help.txt — 输入 help 看这里的命令'); print('这里不是真 vim，输入 help 看能用的命令'); break;
      case 'vim': case 'vi': case 'nvim': vimMsg('-- 你已经在 vim 里了 --'); print('状态栏就是 vim 的：NORMAL / INSERT / VISUAL'); break;
      case 'whoami': {
        const c2 = window.CONTACT_DATA && window.CONTACT_DATA.profile;
        print(esc((c2 && c2.name) || 'He-TW') + ' — ' + esc((c2 && c2.motto) || '淡看云烟随风去，笑拥晨光自怡然'));
        break;
      }
      case 'fortune': unneo(); fortune(true); hop(); print('古拉换了一句'); break;
      case 'weather': print('重新定位中…'); weather(true).then((w) => print(w ? '天气已更新' : '<span class="e">天气暂时拿不到</span>')); break;
      case 'date': print(new Date().toLocaleString('zh-CN', { hour12: false })); break;
      case 'clear': lines.length = 0; out.innerHTML = ''; unneo(); break;
      case 'gura': case 'a': hop(); print('<b style="color:#8aa9c9;font-weight:400">古拉：</b>a.'); break;
      case 'sudo': print('<span class="e">[sudo] 节能主义者拒绝了你的请求。</span>'); break;
      case 'exit': print('这里是网页，关不掉的 :)'); break;
      case 'rm': print('<span class="e">别删，好不容易做的。</span>'); break;
      default: {
        const l = find(c);
        if (l && open(l)) { select(links.indexOf(l)); print('正在打开 ' + esc(l.name) + '/ …'); }
        else { const n2 = near(c, CMDS.concat(links.map((x) => x.name))); print('<span class="e">command not found: ' + esc(c) + '</span>' + (n2 ? '  你是不是想输 <b>' + esc(n2) + '</b>' : '  （输入 help）')); }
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
  [input, $('nv-q-in')].forEach((el) => { el.addEventListener('focus', setMode); el.addEventListener('blur', () => setTimeout(setMode)); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      const s = suggest();
      if (s) { e.preventDefault(); input.value = s.replace(/\/$/, ''); ghost.textContent = ''; }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(input.value); input.value = ''; ghost.textContent = '';
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {   // ↑↓ 翻这次输过的命令
      if (!hist.length) return;
      e.preventDefault(); e.stopPropagation();
      hi = Math.max(0, Math.min(hist.length, hi + (e.key === 'ArrowUp' ? -1 : 1)));
      input.value = hist[hi] || ''; ghost.textContent = '';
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
    since();
    fortune();
  }
  window.addEventListener('hk:view', (e) => { if (e.detail && e.detail.view === 'nav') start(); });
  document.addEventListener('visibilitychange', () => { if (visible()) { tick(); if (Date.now() - npLast > 5e3) nowPlaying(); } });
  window.addEventListener('focus', () => { if (visible() && Date.now() - npLast > 8e3) nowPlaying(); });
  if (document.body.dataset.page === 'nav') start();
  else { fortune(); setTimeout(() => { if (!started) weather(); }, 2000); }   // 其它栏目时提前准备好一言和天气，切过来不用等
})();
