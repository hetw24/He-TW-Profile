/**
 * 博客 MCP 入口（/mcp）· v1.0
 * 让支持 MCP 的 AI 客户端（WorkBuddy、Claude、Cursor、Cherry Studio 等）直接读写你的博客：
 *   列文章、读文章、读写草稿、发布、删除、看写作格式说明。
 * 协议：MCP Streamable HTTP（只用 POST + JSON 回复，不开 SSE）。
 * 鉴权：请求头 Authorization: Bearer <MCP_TOKEN>（Cloudflare 里的 Secret「MCP_TOKEN」，没设置就关闭）。
 */
import MD from '../sample-v3/assets/blog-md.js';
import { blogApi } from './blog.js';

const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const today = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);   // 北京时间日期

const TOOLS = [
  { name: 'blog_guide', description: '博客写作说明：支持的 Markdown 写法（链接卡片、图片、脚注等）、文章字段、现有分类。写文章前先调用一次。', inputSchema: { type: 'object', properties: {} } },
  { name: 'list_posts', description: '列出已发布的文章和草稿（标题、日期、分类、文件名 / 草稿 id）。', inputSchema: { type: 'object', properties: {} } },
  { name: 'read_post', description: '读取一篇已发布文章的完整 Markdown（含开头的文章信息）。要修改它：用 save_draft 并传同一个 file，不要新建草稿。', inputSchema: { type: 'object', properties: { file: { type: 'string', description: '文件名，如 2026-12-20-my-post.md（list_posts 里有）' } }, required: ['file'] } },
  { name: 'read_draft', description: '读取一份草稿的完整 Markdown。', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  {
    name: 'save_draft',
    description: '保存草稿（存在服务器，只有作者能看到，不会公开；作者可在网站后台 /admin/blog/ 查看、发布）。三种用法：① 改已有草稿：传 id；② 改已发布的文章：传 file（list_posts 里的文件名），会生成或更新这篇文章的「修改中」草稿，发布后覆盖原文，不会多出一篇；③ 写新文章：id 和 file 都不传。只想改其中几项时，其它字段可以不传，会保留原来的。',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '已有草稿的 id（改草稿时传）' },
        file: { type: 'string', description: '要修改的已发布文章文件名，如 2026-07-29-spotify.md（改已发布文章时传）' },
        title: { type: 'string', description: '标题' },
        slug: { type: 'string', description: '英文地址（网址 /blog/xxx/）：新文章请按内容起一个简短的英文 slug，1～3 个英文单词、不超过 20 个字符，小写字母、数字和 -，如 spotify、cf-r2、nas-setup；不要用拼音长串。不传时会自动生成短的' },
        date: { type: 'string', description: '日期 YYYY-MM-DD，不传就用今天' },
        category: { type: 'string', description: '分类（文章类型）。可以用 blog_guide 里已有的，也可以按内容改成别的或新建分类；修改已发布文章时传它就是改分类' },
        tags: { type: 'array', items: { type: 'string' } },
        summary: { type: 'string', description: '一句话简介（列表里显示），可不填' },
        ai_summary: { type: 'string', description: 'AI 摘要：用 80～140 字客观概括文章讲了什么、结论是什么，不分点、不用 Markdown。建议每篇都写' },
        ai_model: { type: 'string', description: '你的模型名（显示在「AI 摘要」旁边），如 DeepSeek-V3' },
        cover: { type: 'string', description: '封面图片链接（图床 https 地址），可不填' },
        body: { type: 'string', description: '完整正文 Markdown（不要再写标题和文章信息，直接从正文开始）。修改时不传就保留原正文' },
      },
      required: [],
    },
  },
  {
    name: 'save_drafts',
    description: '一次保存多篇草稿（新文章、修改已发布文章都可以，规则和 save_draft 一样：改已发布的传 file，改草稿传 id）。一次调用就能把好几篇都存好；存完后作者确认，再用 publish_drafts 一起发布（一次提交、只部署一次）。',
    inputSchema: { type: 'object', properties: { posts: { type: 'array', description: '每一项和 save_draft 的参数相同', items: { type: 'object' } } }, required: ['posts'] },
  },
  { name: 'publish_draft', description: '把一份草稿发布到网站（提交到 GitHub，约 1–2 分钟后上线；发布后这份草稿自动删除）。发布前请先和作者确认。', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'publish_drafts', description: '把多份草稿一起发布（一次提交、只部署一次；发布成功的草稿自动删除）。不传 ids = 全部草稿。发布前请先和作者确认。', inputSchema: { type: 'object', properties: { ids: { type: 'array', items: { type: 'string' } } } } },
  { name: 'delete_draft', description: '删除一份草稿。', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
];

export async function handleMcp(request, env, h) {
  if (!env.MCP_TOKEN) return h.json({ error: 'MCP 未启用：在 Cloudflare 添加 Secret「MCP_TOKEN」' }, 503);
  const auth = request.headers.get('Authorization') || '';
  const given = auth.replace(/^Bearer\s+/i, '');
  if (!given || !(await h.safeEqual(given, env.MCP_TOKEN))) return h.json({ error: 'unauthorized' }, 401, { 'WWW-Authenticate': 'Bearer' });
  if (request.method === 'GET') return new Response('', { status: 405, headers: { Allow: 'POST' } });
  if (request.method === 'DELETE') return new Response('', { status: 204 });
  if (request.method !== 'POST') return new Response('', { status: 405 });

  let msg;
  try { msg = await request.json(); } catch (e) { return rpcRes({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
  const list = Array.isArray(msg) ? msg : [msg];
  const out = [];
  for (const m of list) {
    if (!m || m.id === undefined || m.id === null) continue;          // 通知：不用回复
    out.push(await one(m, request, env));
  }
  if (!out.length) return new Response(null, { status: 202 });
  return rpcRes(Array.isArray(msg) ? out : out[0]);
}

function rpcRes(obj) {
  return new Response(JSON.stringify(obj), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}

async function one(m, request, env) {
  const ok = (result) => ({ jsonrpc: '2.0', id: m.id, result });
  try {
    switch (m.method) {
      case 'initialize': {
        const v = m.params && m.params.protocolVersion;
        return ok({
          protocolVersion: PROTOCOLS.includes(v) ? v : PROTOCOLS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'he-tw-blog', version: '1.0.0' },
          instructions: 'He-TW 的个人博客。写文章：先 blog_guide 看格式，再 save_draft 存草稿（多篇用 save_drafts 一次存完）；改已发布的文章：read_post 后 save_draft 传 file（不要不传 file 新建草稿）；作者确认后才发布（多篇用 publish_drafts 一起发布，只部署一次）。',
        });
      }
      case 'ping': return ok({});
      case 'tools/list': return ok({ tools: TOOLS });
      case 'tools/call': {
        const name = m.params && m.params.name;
        const args = (m.params && m.params.arguments) || {};
        try {
          const text = await tool(name, args, request, env);
          return ok({ content: [{ type: 'text', text: typeof text === 'string' ? text : JSON.stringify(text, null, 2) }] });
        } catch (e) {
          return ok({ content: [{ type: 'text', text: '出错了：' + (e.message || e) }], isError: true });
        }
      }
      default:
        return { jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Method not found: ' + m.method } };
    }
  } catch (e) {
    return { jsonrpc: '2.0', id: m.id, error: { code: -32603, message: '服务器出错' } };
  }
}

/* 直接复用后台接口（worker/blog.js），行为和后台完全一致 */
async function api(request, env, sub, method, body, query) {
  const u = new URL(request.url);
  const req = new Request(u.origin + '/api/blog/' + sub + (query || ''), {
    method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
  });
  const h = {
    json: (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json' } }),
    sameOrigin: () => true,
  };
  const r = await blogApi(req, env, sub, h);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ('接口返回 ' + r.status));
  return j;
}

function shortSlug(src) {
  const words = String(src).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  let out = '';
  for (const w of words) { const n = out ? out + '-' + w : w; if (n.length > 20) break; out = n; }
  if (!out && words.length) out = words[0].slice(0, 20);
  if (!out) { const d = new Date(Date.now() + 8 * 3600e3); out = 'post-' + String(d.getUTCMonth() + 1).padStart(2, '0') + String(d.getUTCDate()).padStart(2, '0') + '-' + Math.random().toString(36).slice(2, 4); }
  return out;
}

async function tool(name, a, request, env) {
  switch (name) {
    case 'blog_guide': {
      const p = await api(request, env, 'posts', 'GET');
      const cats = Array.from(new Set(['折腾', '学习', '随笔'].concat((p.posts || []).map((x) => x.category).filter(Boolean))));
      return [
        '# 写作说明',
        '- 作者署名 He-TW，中文博客，石墨灰简约风格；语气自然、少而精。',
        '- 现有分类：' + cats.join('、') + '（可以按内容改分类或新建分类）',
        '- 新文章的英文地址 slug 要短：1～3 个英文单词、不超过 20 个字符（如 spotify、cf-r2）',
        '- 正文用 Markdown：## 小节标题（会进右侧目录）、### 小标题、**粗体**、`行内代码`、```语言 代码块```、> 引用、- 列表、| 表格 |、--- 分隔线',
        '- 链接：[文字](https://…)；单独一行写 @[card](https://地址 "标题 | 描述") 会显示成链接卡片',
        '- 图片：单独一行 ![说明](https://图床地址 "说明")；调大小和对齐写在说明后面：![说明|40%|right](地址)（宽度可写 300 或 40%，对齐 left/center/right）',
        '- 也支持少量 HTML：<img src=… width=100>、<div align="center">、<kbd>、<details><summary>…</summary>…</details>（脚本、事件属性会被去掉）',
        '- 脚注：正文里写 [^1]，文末写 [^1]: 脚注内容',
        '- 第一段会作为导语放大显示，写得有吸引力一点。',
        '- 每篇都请填 ai_summary（80～140 字客观摘要，显示在文章开头）和 ai_model（你的模型名）。',
        '- 存草稿用 save_draft；改已发布的文章一定要传 file（否则会多出一篇）；发布 publish_draft 之前先问作者。',
      ].join('\n');
    }
    case 'list_posts': {
      const [p, d] = await Promise.all([api(request, env, 'posts', 'GET'), api(request, env, 'drafts', 'GET')]);
      return {
        published: (p.posts || []).map((x) => ({ file: x.file, title: x.title, date: x.date, category: x.category, deploying: !!x.pending })),
        drafts: (d.drafts || []).map((x) => ({ id: x.id, title: x.title, updated: x.updated, editing_published_file: x.file || undefined })),
      };
    }
    case 'read_post': return (await api(request, env, 'post', 'GET', null, '?file=' + encodeURIComponent(a.file || ''))).content;
    case 'read_draft': return (await api(request, env, 'draft', 'GET', null, '?id=' + encodeURIComponent(a.id || ''))).content;
    case 'save_drafts': {
      const list = Array.isArray(a.posts) ? a.posts.slice(0, 30) : [];
      if (!list.length) throw new Error('posts 不能为空');
      const out = [];
      for (const [i, x] of list.entries()) {
        try { out.push((i + 1) + '. ' + (x.title || x.file || x.id || '') + '：' + await tool('save_draft', x || {}, request, env)); }
        catch (e) { out.push((i + 1) + '. ' + (x.title || x.file || x.id || '') + '：失败（' + e.message + '）'); }
      }
      return out.join('\n') + '\n\n全部存好后，问作者要不要用 publish_drafts 一起发布。';
    }
    case 'save_draft': {
      let old = null;          // { content, file, sha, id? }
      let id = a.id || '';
      if (!id && !a.file && (a.title || a.slug)) {
        // 防呆：没传 file，但标题或英文地址和某篇已发布的文章一样 → 当作修改那篇，不另起一篇
        const ps = (await api(request, env, 'posts', 'GET')).posts || [];
        const sl = String(a.slug || '').toLowerCase();
        const same = ps.find((x) => (sl && x.file.replace(/^\d{4}-\d{2}-\d{2}-|\.md$/g, '') === sl) || (a.title && String(x.title).trim() === String(a.title).trim()));
        if (same) a.file = same.file;
      }
      if (id) {
        old = await api(request, env, 'draft', 'GET', null, '?id=' + encodeURIComponent(id));
      } else if (a.file) {
        // 改已发布的文章：先找这篇是不是已经有「修改中」的草稿，有就接着改，没有就以线上原文为底新建一份
        const d = await api(request, env, 'drafts', 'GET');
        const hit = (d.drafts || []).find((x) => x.file === a.file);
        if (hit) { id = hit.id; old = await api(request, env, 'draft', 'GET', null, '?id=' + encodeURIComponent(id)); }
        else { const p = await api(request, env, 'post', 'GET', null, '?file=' + encodeURIComponent(a.file)); old = { content: p.content, file: p.file, sha: p.sha }; }
      }
      const [m0, b0] = old ? MD.parseFront(old.content) : [{}, ''];
      if (!old && (!a.title || typeof a.body !== 'string')) throw new Error('新文章需要 title 和 body');
      if (old && old.file && !m0.slug) m0.slug = old.file.replace(/^\d{4}-\d{2}-\d{2}-|\.md$/g, '');
      // 新文章：slug 要短；没给就从标题里的英文单词取，标题全是中文就用 post-月日-随机
      let slug = String(a.slug || m0.slug || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
      if (!(old && old.file)) slug = shortSlug(slug || String(a.title || m0.title || ''));
      const meta = Object.assign({}, m0, {
        title: String(a.title || m0.title || '').trim(),
        date: /^\d{4}-\d{2}-\d{2}$/.test(a.date || '') ? a.date : (m0.date || today()),
        category: a.category || m0.category || '随笔',
      });
      if (slug) meta.slug = slug;
      if (Array.isArray(a.tags)) meta.tags = a.tags.map(String);
      for (const k of ['summary', 'ai_summary', 'cover']) if (typeof a[k] === 'string') meta[k] = a[k];
      if (typeof a.ai_model === 'string' && a.ai_model) meta.ai_model = a.ai_model;
      if (meta.ai_summary && !meta.ai_model) meta.ai_model = 'AI';
      if (!meta.ai_summary) delete meta.ai_model;
      if (meta.cover && !/^https?:\/\//.test(meta.cover) && !/^img\//.test(meta.cover) && !String(meta.cover).startsWith('/')) delete meta.cover;
      const content = MD.stringifyFront(meta, typeof a.body === 'string' ? a.body : b0);
      const r = await api(request, env, 'draft', 'POST', { id, title: meta.title, content, file: old ? old.file || '' : '', sha: old ? old.sha || '' : '' });
      const editing = old && old.file;
      return (editing ? '已保存为「' + old.file + '」的修改草稿' : '草稿已保存') + '，id = ' + r.id + (slug ? '，英文地址 /blog/' + slug + '/' : '（还没有英文地址 slug，发布前需要补上）') +
        '。作者可以在网站后台 /admin/blog/ 查看' + (editing ? '；发布后会覆盖原文章，不会多出一篇' : '') + '。';
    }
    case 'publish_draft': {
      const d = await api(request, env, 'draft', 'GET', null, '?id=' + encodeURIComponent(a.id || ''));
      const [meta, body] = MD.parseFront(d.content);
      if (!meta.title) throw new Error('草稿没有标题');
      if (!/^[a-z0-9][a-z0-9-]*$/.test(meta.slug || '')) throw new Error('草稿缺少英文地址 slug（小写字母、数字和 -），先用 save_draft 补上');
      if (!String(body).trim()) throw new Error('正文是空的');
      const file = (meta.date || today()) + '-' + meta.slug + '.md';
      const r = await api(request, env, 'publish', 'POST', {
        file, content: d.content, sha: d.file === file ? d.sha : '', oldFile: d.file && d.file !== file ? d.file : '', oldSha: d.file && d.file !== file ? d.sha : '', draftId: d.id,
      });
      return '已发布：' + r.file + '，约 1–2 分钟后可以在 /blog/' + meta.slug + '/ 看到。';
    }
    case 'publish_drafts': {
      const r = await api(request, env, 'publish-batch', 'POST', { ids: Array.isArray(a.ids) ? a.ids : [] });
      return '已一起发布 ' + r.published.length + ' 篇：' + r.published.map((x) => x.title).join('、') + (r.skipped && r.skipped.length ? '；跳过：' + r.skipped.map((x) => x.title + '（' + x.reason + '）').join('、') : '') + '。约 1–2 分钟后上线。';
    }
    case 'delete_draft': await api(request, env, 'draft-delete', 'POST', { id: a.id }); return '草稿已删除。';
  }
  throw new Error('没有这个工具：' + name);
}
