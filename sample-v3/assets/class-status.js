/* class-status.js · 状态跟随课表（v1.3）
   - 节次时间写死在下面 PERIODS（第一大节 06:30 开始，其它和课表网站一致）。
   - 课程和开学日期：每次打开页面检查一次课表网站 /api/timetable（课表站有 ETag 时没变只回 304，不重新下载）。和本地存的那份一样就不更新；
     不一样（换学期 / 调课）就整份替换，旧数据清掉。本地只存一份（localStorage「hk-class-tt」），打开页面先用它立刻显示。
   - 按北京时间每 30 秒算一次，只显示三个字：上课中 / 已下课 / 放假中（周末和学期外都算放假），替换联系页红点那行和「现在」小卡片。
   - 网站读不到时用本地那份；本地也没有就显示设置页里写的「状态」原文。 */
(() => {
  const D = window.CONTACT_DATA || {};
  const P = D.profile || {};
  const SRC = 'https://class.07210d00.kdns.fr/api/timetable';

  // 节次时间：第一大节从 06:30 开始，其它和课表网站一致
  const PERIODS = [
    ['06:30', '09:40'], ['10:00', '11:40'], ['13:20', '15:00'],
    ['15:20', '17:00'], ['18:00', '19:40'], ['19:50', '20:35'],
  ];
  const WEEKEND = [6, 7];   // 周六、周日放假

  // 本地只留一份上次读到的课表（key 固定，新的直接覆盖旧的）：打开页面先用它，立刻显示状态
  const KEY = 'hk-class-tt';
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { saved = null; }
  let terms = saved && saved.terms && typeof saved.terms === 'object' ? saved.terms : null;
  const bj = () => {   // 北京时间：日期、星期（1–7）、分钟数
    const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' });
    const o = Object.fromEntries(f.formatToParts(new Date()).map((x) => [x.type, x.value]));
    return { date: o.year + '-' + o.month + '-' + o.day, dow: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(o.weekday) + 1, min: +o.hour * 60 + +o.minute };
  };
  const toMin = (t) => +t.slice(0, 2) * 60 + +t.slice(3);
  const weeksOf = (str) => {
    const set = new Set();
    String(str || '').split(',').forEach((part) => {
      const m = part.trim().match(/^(\d+)(?:-(\d+))?$/); if (!m) return;
      const a = +m[1], b = m[2] ? +m[2] : a;
      for (let w = Math.min(a, b); w <= Math.max(a, b); w++) set.add(w);
    });
    return set;
  };
  const dayDiff = (a, b) => Math.round((Date.parse(b + 'T00:00:00+08:00') - Date.parse(a + 'T00:00:00+08:00')) / 86400000);

  function compute() {
    const now = bj();
    if (WEEKEND.includes(now.dow)) return { k: 'off', t: '放假中' };
    // 找到正在进行的学期：开学日期 ≤ 今天 ≤ 最后一周
    let term = null, week = 0;
    for (const td of Object.values(terms || {})) {
      if (!td || !/^\d{4}-\d{2}-\d{2}$/.test(td.startDate || '')) continue;
      const courses = td.courses || [];
      let total = 0; courses.forEach((c) => weeksOf(c.weeks).forEach((w) => { if (w > total) total = w; }));
      total = total || 20;
      const d = dayDiff(td.startDate, now.date);
      const w = Math.floor(d / 7) + 1;
      if (d >= 0 && w <= total) { term = td; week = w; break; }
    }
    if (!term) return { k: 'off', t: '放假中' };
    const today = (term.courses || []).filter((c) => +c.day === now.dow && PERIODS[c.period - 1] &&
      (weeksOf(c.weeks).size === 0 || weeksOf(c.weeks).has(week)))
      .sort((a, b) => a.period - b.period);
    if (!today.length) return { k: 'free', t: '已下课' };
    for (const c of today) {
      const [s, e] = PERIODS[c.period - 1];
      if (now.min >= toMin(s) && now.min < toMin(e)) return { k: 'class', t: '上课中' };
    }
    const next = today.find((c) => toMin(PERIODS[c.period - 1][0]) > now.min);
    if (next) return { k: 'break', t: '已下课' };
    return { k: 'free', t: '已下课' };
  }

  const dot = document.querySelector('.ab-status');
  const line = dot && dot.querySelector('span');
  const fallback = String(P.status || '').trim();
  function paint() {
    if (!terms) return;
    let r; try { r = compute(); } catch (e) { return; }
    const text = r.t;   // 只显示三个字：上课中 / 已下课 / 放假中
    if (line) { line.textContent = text; dot.hidden = false; dot.dataset.state = r.k; }
    document.querySelectorAll('[data-live-status]').forEach((n) => { n.textContent = r.t; n.classList.remove('is-todo'); });
  }
  let loadedAt = 0;
  // 检查课表有没有变：内容和本地那份一样就什么都不做；变了就整份替换（旧数据清掉）
  const load = () => fetch(SRC, { cache: 'no-cache' }).then((r) => (r.ok ? r.text() : null)).then((text) => {
    loadedAt = Date.now();
    if (!text || (saved && saved.text === text)) return;
    const d = JSON.parse(text);
    if (!d || !d.terms || typeof d.terms !== 'object') return;
    terms = d.terms; saved = { text, terms };
    try { localStorage.removeItem(KEY); localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* 存不了就只在内存里用 */ }
    paint();
  }).catch(() => { /* 读不到就用本地那份；本地也没有就保持「状态」原文 */ });
  paint();
  load();
  setInterval(() => { if (Date.now() - loadedAt > 3600000) load(); else paint(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (Date.now() - loadedAt > 600000) load(); else paint(); });
})();
