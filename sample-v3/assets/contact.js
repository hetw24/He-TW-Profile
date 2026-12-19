/* 联系页 v2.0：内容全部来自 assets/contact-data.js（在 /admin/contact/ 里修改，不要手动改这里）
   - 参照 saneko.me/about：单栏正文 + 右侧目录（滚动高亮 / 已读标记）
   - 只用 createElement / textContent 渲染文字；图标是仓库里的 SVG 路径或上传的图片
   - 空着的条目：线上不显示；本地预览时以「待填写」淡色显示，方便知道还有哪些没填 */
(() => {
  const D = window.CONTACT_DATA || {};
  const P = D.profile || {};
  const ICONS = D.icons || {};
  const local = location.protocol === 'file:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const SVGNS = 'http://www.w3.org/2000/svg';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null && text !== '') n.textContent = text;
    return n;
  };
  const filled = (v) => String(v == null ? '' : v).trim() !== '';
  const BASE = window.HK_BASE != null ? window.HK_BASE : '../';   // 单页时为 ''（相对网站根目录）
  const assetUrl = (v) => (/^https?:\/\//.test(v) ? v : BASE + v);
  const extLink = (a, url) => {
    a.href = url;
    if (/^https?:/.test(url)) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
  };

  /* 图标：si:xxx（品牌）/ lu:xxx（通用线条）/ ic:集合:名字（Iconify）/ assets/icons/xxx（上传）/ 空 → 首字母 */
  function icon(key, label) {
    const box = el('span', 'ab-ico');
    box.setAttribute('aria-hidden', 'true');
    const lib = ICONS[key];
    if (lib) {
      const svg = document.createElementNS(SVGNS, 'svg');
      svg.setAttribute('viewBox', '0 0 ' + (lib.w || 24) + ' ' + (lib.h || 24));
      if (lib.v) {
        svg.innerHTML = lib.v; // Iconify 图标，后台保存时已清理
        if (!/currentColor/.test(lib.v)) box.classList.add('is-color');
      } else if (lib.d) {
        const path = document.createElementNS(SVGNS, 'path');
        path.setAttribute('d', lib.d);
        path.setAttribute('fill', 'currentColor');
        svg.appendChild(path);
      } else {
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '1.8');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.innerHTML = lib.s; // 仓库内置的 Lucide 图标（非用户输入）
      }
      box.appendChild(svg);
    } else if (filled(key) && /^(assets|media)\//.test(key)) {
      const img = el('img');
      img.src = assetUrl(key); img.alt = '';
      box.appendChild(img);
      box.classList.add('is-img');
    } else {
      box.textContent = (String(label || '?').trim()[0] || '?').toUpperCase();
      box.classList.add('is-letter');
    }
    return box;
  }

  /* 一个「图标 + 名称 + 说明」条目（工具 / 设备 / 社交共用） */
  function entry(it, sub, todoText) {
    const name = filled(it.name) ? it.name : '';
    const empty = !filled(it.name) && !filled(it.url);
    if (empty && !local) return null;
    const a = el(filled(it.url) ? 'a' : 'div', 'ab-entry' + (empty ? ' is-todo' : ''));
    if (filled(it.url)) extLink(a, it.url);
    a.appendChild(icon(it.icon, name || sub));
    const t = el('span', 'ab-entry-text');
    t.appendChild(el('b', '', name || sub || '待填写'));
    t.appendChild(el('small', '', name ? sub : (todoText || '待填写')));
    a.appendChild(t);
    if (filled(it.url)) a.appendChild(el('i', 'ab-arrow', '↗'));
    return a;
  }

  /* ---------- 图片显示范围（v2.6）：缩放 z + 中心点 x/y，和设置页的预览框同一套算法 ---------- */
  function cropImg(src, c) {
    c = c || {};
    const z = Math.min(4, Math.max(1, +c.z || 1));
    const x = Math.min(100, Math.max(0, c.x == null ? 50 : +c.x));
    const y = Math.min(100, Math.max(0, c.y == null ? 50 : +c.y));
    const img = el('img', 'hk-crop'); img.src = assetUrl(src); img.alt = ''; img.decoding = 'async';
    img.style.objectPosition = x + '% ' + y + '%';
    img.style.transformOrigin = x + '% ' + y + '%';
    img.style.setProperty('--z', z);
    return img;
  }
  function crestImg(src, name) {
    const img = el('img', 'ab-crest'); img.src = assetUrl(src); img.alt = filled(name) ? name + ' 校徽' : ''; img.decoding = 'async';
    return img;
  }

  /* ---------- 名片 banner：选中的一段经历（学校 / 公司）的校徽 + 名字，放在座右铭上面（v2.7：不做卡片、校徽保留颜色） ---------- */
  (() => {
    const e = (D.education || [])[P.cardEdu];
    if (!Number.isInteger(P.cardEdu) || !e || !filled(e.name)) return;
    const motto = document.querySelector('.ab-card-motto');
    if (!motto) return;
    const t = el('p', 'ab-card-school');
    if (filled(e.crest)) t.appendChild(crestImg(e.crest, e.name));
    t.appendChild(el('span', '', e.name));
    motto.parentNode.insertBefore(t, motto);
  })();

  /* ---------- 首屏 ---------- */
  document.querySelectorAll('[data-k]').forEach((n) => {
    const v = P[n.dataset.k];
    if (filled(v)) n.textContent = v; else n.hidden = true;
  });
  if (!filled(P.status) && !window.HK_CLASS_STATUS) document.querySelector('.ab-status').hidden = true;

  const mail = document.getElementById('ab-mail');
  const copy = document.getElementById('ab-copy');
  const toast = document.getElementById('ab-toast');
  const email = String(P.email || '').trim();
  if (email) { mail.textContent = email; mail.href = 'mailto:' + email; }
  else if (local) { mail.textContent = 'you@example.com'; mail.classList.add('is-empty'); mail.removeAttribute('href'); }
  else { mail.hidden = true; copy.hidden = true; }

  let tt;
  const say = (msg) => {
    toast.textContent = msg; toast.classList.add('is-on');
    clearTimeout(tt); tt = setTimeout(() => toast.classList.remove('is-on'), 1600);
  };
  copy.addEventListener('click', async () => {
    if (!email) { say('邮箱还没填写'); return; }
    try { await navigator.clipboard.writeText(email); }
    catch (e) {
      const ta = document.createElement('textarea'); ta.value = email; document.body.appendChild(ta);
      ta.select(); try { document.execCommand('copy'); } catch (x) { /* ignore */ } ta.remove();
    }
    copy.textContent = '已复制'; say('已复制 ' + email);
    setTimeout(() => { copy.textContent = '复制'; }, 1600);
  });

  const socials = (D.socials || []).filter((s) => filled(s.url) || local);
  ['ab-quick', 'ab-card-social'].forEach((id) => {
    const list = document.getElementById(id);
    if (!list) return;
    socials.forEach((s) => {
      const li = el('li');
      const a = el(filled(s.url) ? 'a' : 'span', 'ab-quick-btn' + (filled(s.url) ? '' : ' is-todo'));
      if (filled(s.url)) extLink(a, s.url);
      a.setAttribute('aria-label', s.name || '社交平台');
      a.title = s.name + (filled(s.handle) ? ' · ' + s.handle : '');
      a.appendChild(icon(s.icon, s.name));
      li.appendChild(a); list.appendChild(li);
    });
    if (!socials.length) list.hidden = true;
  });

  /* ---------- 正文 ----------
     节奏：关于（整宽卡片）→ 爱好 | 社交（并排两张半宽卡片）→ 经历（整宽大图卡）
           → 设备与工具（标签切换，一次只显示一组）→ 最近（折叠）→ 关于本站（时间轴，较早的收起） */
  const art = document.getElementById('ab-article');
  const sections = [];
  function section(id, zh, en, build, opts) {
    opts = opts || {};
    const body = el('div', 'ab-sec-body');
    if (build(body) === false || !body.childNodes.length) return;
    const sec = el('section', 'ab-sec ab-anim' + (opts.half ? ' is-half' : ''));
    sec.id = id;
    const h = el('h2');
    h.appendChild(el('i', 'ab-sec-no', String(sections.length + 1).padStart(2, '0')));
    h.appendChild(document.createTextNode(zh));
    h.appendChild(el('span', '', en));
    sec.appendChild(h); sec.appendChild(body);
    art.appendChild(sec);
    sections.push({ id, zh, sec });
  }
  const groupBox = (items, title) => {
    const box = el('div', 'ab-group');
    if (filled(title)) box.appendChild(el('h3', '', title));
    const grid = el('div', 'ab-grid');
    items.forEach((n) => grid.appendChild(n));
    box.appendChild(grid);
    return box;
  };

  section('about', '关于', 'About', (b) => {
    const card = el('div', 'ab-about');
    if (filled(P.intro)) card.appendChild(el('p', 'ab-intro', P.intro));
    const tiles = el('dl', 'ab-tiles');
    const tile = (k, v, wide) => {
      if (!filled(v) && !local) return null;
      const t = el('div', 'ab-tile' + (wide ? ' is-wide' : ''));
      t.appendChild(el('dt', '', k));
      const dd = el('dd', filled(v) ? '' : 'is-todo', filled(v) ? v : '待填写');
      t.appendChild(dd); tiles.appendChild(t); return dd;
    };
    const m = tile('Motto', P.motto, true);
    if (m && filled(P.mottoSecret)) {
      const sp = el('span', 'ab-spoiler', P.mottoSecret);
      sp.tabIndex = 0; sp.title = '悄悄话';
      m.appendChild(document.createTextNode(' ')); m.appendChild(sp);
    }
    tile('MBTI', P.mbti);
    const nowTile = tile('现在', P.status); if (nowTile) nowTile.dataset.liveStatus = '';
    if (tiles.childNodes.length) card.appendChild(tiles);
    if (card.childNodes.length) b.appendChild(card);
  });

  section('hobbies', '爱好', 'Hobbies', (b) => {
    const ul = el('ul', 'ab-list');
    (D.hobbies || []).forEach((h) => {
      if (filled(h)) ul.appendChild(el('li', '', h));
      else if (local) ul.appendChild(el('li', 'is-todo', '待填写'));
    });
    if (!ul.childNodes.length) return;
    const box = el('div', 'ab-group ab-fill');
    box.appendChild(ul); b.appendChild(box);
  }, { half: true });

  section('social', '社交', 'Social', (b) => {
    const items = socials.map((s) => entry({ name: s.name, url: s.url, icon: s.icon }, s.handle || (filled(s.url) ? '' : '待填写'))).filter(Boolean);
    if (!items.length) return;
    const box = groupBox(items);
    box.classList.add('ab-fill', 'is-one-col');
    b.appendChild(box);
  }, { half: true });

  section('education', '经历', 'Education', (b) => {
    const list = el('div', 'ab-edu');
    (D.education || []).forEach((e) => {
      if (!filled(e.name) && !local) return;
      const now = /至今|现在|now|present/i.test(String(e.period || ''));   // 正在就读 / 在职：图片默认彩色
      const card = el('div', 'ab-edu-card' + (filled(e.image) ? ' has-img' : '') + (now ? ' is-now' : ''));
      if (filled(e.image)) card.appendChild(cropImg(e.image, e.crop));
      if (filled(e.crest)) { card.appendChild(crestImg(e.crest, e.name)); card.classList.add('has-crest'); }
      const cap = el('div', 'ab-edu-cap');
      if (filled(e.period)) cap.appendChild(el('time', '', e.period));
      cap.appendChild(el('b', '', e.name || '待填写'));
      if (filled(e.note)) cap.appendChild(el('span', '', e.note));
      else if (local) cap.appendChild(el('span', 'is-todo', '学校 / 专业待填写'));
      card.appendChild(cap); list.appendChild(card);
    });
    if (list.childNodes.length) b.appendChild(list);
  });

  section('gear', '设备与工具', 'Devices & Tools', (b) => {
    const groups = (D.tools || []).map((g) => ({ name: g.group || '工具', items: (g.items || []).map((it) => entry(it, it.desc)).filter(Boolean) }));
    groups.unshift({ name: '设备', items: (D.devices || []).map((it) => entry(it, it.desc, it.desc ? it.desc + ' · 待填写' : '')).filter(Boolean) });  // 设备排在工具前面
    const live = groups.filter((g) => g.items.length);
    if (!live.length) return;
    if (live.length === 1) { b.appendChild(groupBox(live[0].items)); return; }
    const box = el('div', 'ab-group ab-tabs');
    const bar = el('div', 'ab-tabbar'); bar.setAttribute('role', 'tablist');
    const panels = live.map((g, i) => {
      const t = el('button', i === 0 ? 'is-on' : '', g.name);
      t.type = 'button'; t.setAttribute('role', 'tab'); t.setAttribute('aria-selected', String(i === 0));
      t.appendChild(el('small', '', String(g.items.length)));
      bar.appendChild(t);
      const p = el('div', 'ab-grid ab-panel'); p.setAttribute('role', 'tabpanel');
      g.items.forEach((n) => p.appendChild(n));
      if (i) p.hidden = true;
      t.addEventListener('click', () => {
        bar.querySelectorAll('button').forEach((x, k) => { x.classList.toggle('is-on', k === i); x.setAttribute('aria-selected', String(k === i)); });
        box.querySelectorAll('.ab-panel').forEach((x, k) => { x.hidden = k !== i; });
      });
      return p;
    });
    box.appendChild(bar);
    panels.forEach((p) => box.appendChild(p));
    b.appendChild(box);
  });

  section('gossips', '最近', 'Gossips', (b) => {
    (D.gossips || []).forEach((g, i) => {
      if (!filled(g.title) && !filled(g.body)) return;
      const d = el('details', 'ab-gossip');
      if (i === 0) d.open = true;
      const s = el('summary');
      s.appendChild(el('span', '', g.title || '…'));
      s.appendChild(el('i', '', '+'));
      d.appendChild(s);
      if (filled(g.body)) d.appendChild(el('p', '', g.body));
      b.appendChild(d);
    });
  });

  section('site', '关于本站', 'About Site', (b) => {
    const SHOW = 4;
    const ol = el('ol', 'ab-timeline');
    (D.history || []).filter((h) => filled(h.title)).forEach((h, i) => {
      const li = el('li');
      li.tabIndex = 0;
      if (i >= SHOW) li.hidden = true;
      const t = el('time', '', h.date); if (filled(h.date)) t.dateTime = h.date;
      li.appendChild(t);
      const head = filled(h.url) ? el('a', '', h.title) : el('b', '', h.title);
      if (filled(h.url)) extLink(head, h.url);
      li.appendChild(head);
      if (filled(h.body)) li.appendChild(el('span', '', h.body));
      ol.appendChild(li);
    });
    if (ol.childNodes.length) {
      const box = el('div', 'ab-group ab-tl-box');
      box.appendChild(ol);
      const more = ol.childNodes.length - SHOW;
      if (more > 0) {
        const btn = el('button', 'ab-more', '显示更早的 ' + more + ' 条');
        btn.type = 'button';
        btn.addEventListener('click', () => { ol.querySelectorAll('li[hidden]').forEach((x) => { x.hidden = false; }); btn.remove(); });
        box.appendChild(btn);
      }
      b.appendChild(box);
    }
    const cr = (D.credits || []).filter((c) => filled(c.label) && filled(c.value));
    if (cr.length) {
      const ul = el('ul', 'ab-credits');
      cr.forEach((c) => {
        const li = el('li'); li.appendChild(el('b', '', c.label));
        const v = filled(c.url) ? el('a', '', c.value) : el('span', '', c.value);
        if (filled(c.url)) extLink(v, c.url);
        li.appendChild(v); ul.appendChild(li);
      });
      b.appendChild(ul);
    }
  });

  /* ---------- 目录：滚动高亮 + 已读 ---------- */
  const toc = document.getElementById('ab-toc');
  const links = sections.map((s, i) => {
    const li = el('li');
    const a = el('a', '', s.zh); a.href = '#' + s.id;
    a.prepend(el('span', '', String(i + 1).padStart(2, '0')));
    a.addEventListener('click', (e) => {
      e.preventDefault();
      s.sec.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    });
    li.appendChild(a); toc.appendChild(li);
    return a;
  });
  // 各节位置只在加载 / 改变窗口大小时量一次，滚动时只比较数字，不触发重新排版
  let tops = [];
  const measure = () => { tops = sections.map((s) => s.sec.getBoundingClientRect().top + scrollY); };
  let lastCur = -1;
  const spy = () => {
    if (document.body.dataset.page && document.body.dataset.page !== 'links') return;
    const line = scrollY + innerHeight * 0.3;
    let cur = 0;
    tops.forEach((t, i) => { if (t <= line) cur = i; });
    if (cur === lastCur) return;
    lastCur = cur;
    links.forEach((a, i) => {
      a.classList.toggle('is-on', i === cur);
      a.classList.toggle('is-read', i < cur);
    });
  };
  let ticking = false;
  addEventListener('scroll', () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => { spy(); ticking = false; });
  }, { passive: true });
  const remeasure = () => { measure(); lastCur = -1; spy(); };
  addEventListener('resize', remeasure, { passive: true });
  addEventListener('load', remeasure);
  document.querySelectorAll('.ab-sec details').forEach((d) => d.addEventListener('toggle', remeasure));
  document.querySelectorAll('.ab-tabbar button, .ab-more').forEach((b) => b.addEventListener('click', () => requestAnimationFrame(remeasure)));
  measure(); spy();

  /* ---------- 入场：v1.9 改为一次全部显示（不再滚到哪里才淡入，避免下拉时卡顿） ---------- */
  document.querySelectorAll('.ab-anim').forEach((n) => n.classList.add('is-in'));
})();
