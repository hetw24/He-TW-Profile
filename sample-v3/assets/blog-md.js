/* blog-md.js v1.2 · v1.2 图片大小/对齐 ![说明|40%|right](图)、安全的 HTML 子集（<img width>、<div align>、<kbd>、<details> 等）· 博客用的小型 Markdown 转换（生成脚本 scripts/build-blog.mjs 和后台预览共用同一份，保证预览 = 线上）
   支持：## 标题（带 # 锚点）、段落、列表、> 引用、``` 代码块、![说明](图)、[链接](地址)（站外自动加 ↗）、
         链接卡片：单独一行的 @[card](https://地址 "标题 | 描述")，或单独一行的网址、
         **粗体**、*斜体*、~~删除~~、`行内代码`、脚注 [^1] / [^1]: 内容、表格、--- 分隔线 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BlogMD = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function parseFront(text) {
    const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
    if (!m) return [{}, text];
    const meta = {};
    for (const line of m[1].split(/\r?\n/)) {
      const k = /^([A-Za-z_]+)\s*:\s*(.*)$/.exec(line);
      if (!k) continue;
      let v = k[2].trim();
      if (/^\[.*\]$/.test(v)) v = v.slice(1, -1).split(',').map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
      else if (/^".*"$/.test(v)) { try { v = JSON.parse(v); } catch (e) { v = v.slice(1, -1); } }
      else v = v.replace(/^'|'$/g, '');
      if (v === 'true') v = true; else if (v === 'false') v = false;
      meta[k[1].toLowerCase()] = v;
    }
    return [meta, text.slice(m[0].length)];
  }
  // 反过来：把文章信息写回 front matter（后台保存用）。字符串一律加双引号，避免冒号、# 等出问题
  function stringifyFront(meta, body) {
    const order = ['title', 'date', 'category', 'tags', 'cover', 'cover_pos', 'summary', 'ai_summary', 'ai_model', 'slug', 'draft'];
    const keys = order.filter((k) => k in meta).concat(Object.keys(meta).filter((k) => !order.includes(k)));
    const lines = keys.filter((k) => meta[k] !== '' && meta[k] != null && !(Array.isArray(meta[k]) && !meta[k].length)).map((k) => {
      const v = meta[k];
      if (Array.isArray(v)) return k + ': [' + v.map((x) => String(x).replace(/[,\[\]]/g, ' ').trim()).join(', ') + ']';
      if (typeof v === 'boolean') return k + ': ' + v;
      if (k === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return k + ': ' + v;
      return k + ': ' + JSON.stringify(String(v).replace(/\r?\n/g, ' '));
    });
    return '---\n' + lines.join('\n') + '\n---\n' + String(body || '').replace(/^\s*\n/, '');
  }

  function slugId(s, used) {
    let id = s.toLowerCase().replace(/<[^>]+>/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'sec';
    let k = id, n = 2;
    while (used.has(k)) k = id + '-' + n++;
    used.add(k);
    return k;
  }
  function imgSrc(src) {
    if (/^(https?:)?\/\//.test(src) || src.startsWith('/') || src.startsWith('data:') || src.startsWith('blob:')) return src;
    return '/blog/' + src.replace(/^\.\//, '');      // img/xxx.webp → /blog/img/xxx.webp
  }
  /* v1.2：图片大小 / 对齐 ——  ![说明|300](url)、![说明|60%|left](url)；也认 GitHub README 那种 HTML（<img width=100>、<div align="left">），只放行安全的标签和属性 */
  function imgOpts(alt) {
    const parts = String(alt || '').split('|');
    let w = '', al = '';
    while (parts.length > 1) {
      const t = parts[parts.length - 1].trim().toLowerCase();
      if (/^\d{1,4}(px|%)?$/.test(t) && !w) { w = /%$/.test(t) ? t : parseInt(t, 10) + 'px'; parts.pop(); }
      else if (/^(left|center|right|左|中|右)$/.test(t) && !al) { al = { 左: 'left', 中: 'center', 右: 'right' }[t] || t; parts.pop(); }
      else break;
    }
    return { alt: parts.join('|').trim(), w, al };
  }
  const SAFE_TAGS = /^(div|p|span|img|br|center|sub|sup|kbd|details|summary|b|i|u|s|small|mark|a|figure|figcaption)$/;
  function cleanTag(t) {
    const m = /^<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[^>]*?)?)\s*(\/?)>$/.exec(t);
    if (!m) return '';
    const tag = m[2].toLowerCase();
    if (!SAFE_TAGS.test(tag)) return '';
    if (m[1]) return tag === 'img' || tag === 'br' ? '' : '</' + tag + '>';
    const out = [];
    let mm; const re = /([a-zA-Z-]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+))?/g;
    while ((mm = re.exec(m[3] || ''))) {
      const k = mm[1].toLowerCase(); let v = (mm[2] || '').replace(/^["']|["']$/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
      if (k === 'align' && /^(left|center|right)$/i.test(v)) out.push('align="' + v.toLowerCase() + '"');
      else if ((k === 'width' || k === 'height') && /^\d{1,4}(px|%)?$/.test(v)) out.push(k + '="' + v.replace(/px$/, '') + '"');
      else if (k === 'src' && tag === 'img' && /^(https?:\/\/|\/|img\/|\.\/)/.test(v)) out.push('src="' + esc(imgSrc(v)) + '"');
      else if (k === 'href' && tag === 'a' && /^(https?:\/\/|\/|#|mailto:)/.test(v)) out.push('href="' + esc(v) + '"' + (/^https?:/.test(v) ? ' target="_blank" rel="noopener"' : ''));
      else if ((k === 'alt' || k === 'title') && v) out.push(k + '="' + esc(v) + '"');
      else if (k === 'open' && tag === 'details') out.push('open');
    }
    if (tag === 'img') { if (!out.some((a) => a.startsWith('src='))) return ''; out.push('decoding="async"'); }
    return '<' + tag + (out.length ? ' ' + out.join(' ') : '') + '>';
  }
  function figure(alt, src, title) {
    const o = imgOpts(alt); const cap = title || o.alt;
    return '<figure' + (o.al ? ' class="bp-fig-' + o.al + '"' : '') + '><img src="' + esc(imgSrc(src)) + '" alt="' + esc(o.alt) + '"' + (o.w ? ' style="width:' + o.w + '"' : '') + ' decoding="async">' +
      (cap ? '<figcaption>' + esc(cap) + '</figcaption>' : '') + '</figure>';
  }
  const HTML_BLOCK = /^<\/?(div|p|center|details|summary|figure|img)\b/i;

  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } };
  function card(url, title, desc) {
    return '<a class="bp-card" href="' + esc(url) + '" target="_blank" rel="noopener"><b>' + esc(title || host(url)) + '</b>' +
      (desc ? '<span>' + esc(desc) + '</span>' : '') + '<small><i aria-hidden="true">' + esc(host(url).charAt(0).toUpperCase()) + '</i>' + esc(host(url)) + '</small></a>';
  }
  function inline(s, notes) {
    const codes = [];
    s = s.replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
    const tags = [];
    s = s.replace(/<\/?[a-zA-Z][^<>]*>/g, (t) => { const c = cleanTag(t); if (!c) return t; tags.push(c); return '\u0001' + (tags.length - 1) + '\u0001'; });
    s = esc(s);
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, (_, alt, src) => {
      const o = imgOpts(alt.replace(/&amp;/g, '&'));
      return '<img src="' + esc(imgSrc(src)) + '" alt="' + esc(o.alt) + '"' + (o.w ? ' style="width:' + o.w + '"' : '') + ' decoding="async">';
    });
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => {
      if (/^\s*javascript:/i.test(u)) u = '#';
      const ext = /^https?:/.test(u);
      return '<a href="' + u + '"' + (ext ? ' class="ext" target="_blank" rel="noopener"' : '') + '>' + t + '</a>';
    });
    s = s.replace(/\[\^([^\]]+)\]/g, (_, k) => {
      if (!notes.order.includes(k)) notes.order.push(k);
      const n = notes.order.indexOf(k) + 1;
      return '\u2060<sup class="bp-fn-ref"><a href="#fn-' + n + '" id="fnref-' + n + '">' + n + '</a></sup>';
    });
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>').replace(/~~([^~]+)~~/g, '<del>$1</del>');
    s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => '<code>' + esc(codes[+i]) + '</code>');
    s = s.replace(/\u0001(\d+)\u0001/g, (_, i) => tags[+i]);
    return s;
  }

  function render(src) {
    const notes = { order: [], text: {} };
    const toc = [], used = new Set(), out = [];
    const L = [];
    for (const l of String(src || '').replace(/\r/g, '').split('\n')) {
      const f = /^\[\^([^\]]+)\]:\s*(.*)$/.exec(l);
      if (f) notes.text[f[1]] = f[2]; else L.push(l);
    }
    const isBlockStart = (l) => /^(#{1,4}\s|>\s?|```|[-*+]\s|\d+[.)]\s|---+\s*$|\||@\[card\])/.test(l) || HTML_BLOCK.test(l) || /^!\[[^\]]*\]\([^)]+\)\s*$/.test(l) || /^https?:\/\/\S+\s*$/.test(l);
    let i = 0;
    while (i < L.length) {
      const l = L[i];
      if (!l.trim()) { i++; continue; }
      let m;
      if ((m = /^```\s*([\w+-]*)/.exec(l))) {
        const lang = m[1]; const buf = []; i++;
        while (i < L.length && !/^```/.test(L[i])) buf.push(L[i++]);
        i++;
        out.push('<div class="bp-code"><button type="button" class="bp-copy">复制</button>' + (lang ? '<span class="bp-lang">' + esc(lang) + '</span>' : '') + '<pre><code>' + esc(buf.join('\n')) + '</code></pre></div>');
        continue;
      }
      if ((m = /^(#{1,4})\s+(.*)$/.exec(l))) {
        const lv = m[1].length <= 2 ? 2 : 3; const txt = m[2].trim(); const id = slugId(txt, used);
        toc.push({ id, t: txt.replace(/[*`]/g, ''), lv });
        out.push('<h' + lv + ' id="' + id + '">' + inline(txt, notes) + ' <a class="bp-anchor" href="#' + id + '" aria-label="本节链接">#</a></h' + lv + '>');
        i++; continue;
      }
      if (/^---+\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
      if ((m = /^@\[card\]\(\s*(https?:\/\/[^\s)]+)(?:\s+"([^"]*)")?\s*\)\s*$/.exec(l))) {
        const parts = (m[2] || '').split('|');
        out.push(card(m[1], (parts[0] || '').trim(), parts.slice(1).join('|').trim()));
        i++; continue;
      }
      if ((m = /^(https?:\/\/\S+)\s*$/.exec(l))) { out.push(card(m[1], '', '')); i++; continue; }
      if ((m = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)\s*$/.exec(l))) { out.push(figure(m[1], m[2], m[3])); i++; continue; }
      if (HTML_BLOCK.test(l)) {
        // HTML 段落（GitHub README 写法）：到空行为止，里面的 Markdown 照常生效
        const buf = [];
        while (i < L.length && L[i].trim()) buf.push(L[i++]);
        out.push('<div class="bp-html">' + inline(buf.join('\n'), notes).replace(/\n/g, ' ') + '</div>');
        continue;
      }
      if (/^>\s?/.test(l)) {
        const buf = [];
        while (i < L.length && /^>\s?/.test(L[i])) buf.push(L[i++].replace(/^>\s?/, ''));
        out.push('<blockquote>' + buf.join('\n').split(/\n\s*\n/).map((p) => '<p>' + inline(p.replace(/\n/g, ' '), notes) + '</p>').join('') + '</blockquote>');
        continue;
      }
      if (/^([-*+]|\d+[.)])\s/.test(l)) {
        const ordered = /^\d/.test(l); const items = [];
        while (i < L.length && /^([-*+]|\d+[.)])\s/.test(L[i])) {
          let t = L[i++].replace(/^([-*+]|\d+[.)])\s+/, '');
          while (i < L.length && /^\s{2,}\S/.test(L[i])) t += ' ' + L[i++].trim();
          items.push('<li>' + inline(t, notes) + '</li>');
        }
        out.push((ordered ? '<ol>' : '<ul>') + items.join('') + (ordered ? '</ol>' : '</ul>'));
        continue;
      }
      if (/^\|/.test(l)) {
        const rows = [];
        while (i < L.length && /^\|/.test(L[i])) rows.push(L[i++]);
        const cells = (r) => r.replace(/^\||\|\s*$/g, '').split('|').map((c) => c.trim());
        const head = cells(rows[0]); const rest = rows.slice(/^\|?\s*:?-{2,}/.test(rows[1] || '') ? 2 : 1);
        out.push('<div class="bp-table"><table><thead><tr>' + head.map((c) => '<th>' + inline(c, notes) + '</th>').join('') + '</tr></thead><tbody>' +
          rest.map((r) => '<tr>' + cells(r).map((c) => '<td>' + inline(c, notes) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>');
        continue;
      }
      const buf = [l]; i++;
      while (i < L.length && L[i].trim() && !isBlockStart(L[i])) buf.push(L[i++]);
      out.push('<p>' + inline(buf.join('\n'), notes).replace(/\n/g, '<br>') + '</p>');
    }
    if (out[0] && out[0].startsWith('<p>')) out[0] = out[0].replace('<p>', '<p class="bp-lead">');
    const footnotes = notes.order.length
      ? '<ol class="bp-fns">' + notes.order.map((k, n) => '<li id="fn-' + (n + 1) + '">' + inline(notes.text[k] || '', { order: [] }) + ' <a href="#fnref-' + (n + 1) + '" aria-label="回到正文">↩</a></li>').join('') + '</ol>'
      : '';
    return { html: out.join('\n'), toc, footnotes };
  }

  function plain(md) {
    return String(md || '').replace(/```[\s\S]*?```/g, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/@\[card\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/\[\^[^\]]+\]:?.*/g, '').replace(/https?:\/\/\S+/g, '').replace(/[#>*`|_~-]/g, '').replace(/\s+/g, ' ').trim();
  }
  function count(md) {
    const t = plain(md);
    const cjk = (t.match(/[\u3400-\u9fff\uf900-\ufaff]/g) || []).length;
    const words = (t.replace(/[\u3400-\u9fff\uf900-\ufaff]/g, ' ').match(/[A-Za-z0-9]+/g) || []).length;
    return { chars: cjk + words, mins: Math.max(1, Math.round(cjk / 400 + words / 200)) };
  }
  return { parseFront, stringifyFront, render, plain, count, imgSrc, imgOpts, esc };
});
