/* sw.js · 本地阅读（Service Worker）
   第一次打开网站后，浏览器空闲时把这个单页（介绍 / 兴趣 / 作品 / 联系）
   用到的样式、脚本、图片全部存到本地；下次打开直接从本地读，断网也能看。
   - 红莲动态（assets/nikke/c472/ 模型、贴图、背景视频 + Spine 引擎）不预存，仍然点进去才加载（延迟加载）
   - 接口（/api）永远走网络，不缓存；设置页的界面框架预存（v3），资料仍然登录后才能读写
   - 内容数据（contact-data.js / works-data.js）优先拿最新的，断网时用本地那份
   - 其它文件：先用本地的（秒开），同时在后台悄悄更新，下次打开就是新版
   改了网站后不用管这里；想让所有访客立刻丢掉旧缓存，把 VERSION 加一即可。 */
const VERSION = 'v71';
const CACHE = 'he-tw-' + VERSION;
const PAGES = ['/'];   // v2：整站只有一个页面
// v3：设置页的页面框架也预存（只是界面代码，公开仓库里本来就有；资料读写都走 /api，仍然要密码）。
// 没登录时这两个地址会被跳到密码页，那就先不存，登录后打开一次或回到首页时再补存。
const ADMIN = ['/admin/login/', '/admin/', '/admin/contact/', '/admin/nav/', '/admin/blog/', '/assets/icons-lib.json', '/assets/admin-mobile.css?v=1.0'];
const DATA = /\/assets\/(contact|works|nav|blog)-data\.js$/;   // v38：博客文章列表也优先拿最新的

/* v43：博客文章页也预存（点进去秒开）。blog-data.js 里每篇带页面指纹 h，变了才重新下载那一篇 */
const BLOG_INDEX = '/__blog-index';
async function warmBlog(cache, dataText) {
  let posts = [];
  try { posts = JSON.parse(dataText.slice(dataText.indexOf('{'), dataText.lastIndexOf('}') + 1)).posts || []; } catch (e) { return; }
  const origin = self.location.origin;
  let old = {};
  try { const r = await cache.match(origin + BLOG_INDEX); if (r) old = await r.json(); } catch (e) { /* ignore */ }
  const now = {};
  const extra = new Set();
  await Promise.all(posts.map(async (p) => {
    if (!/^[a-z0-9-]+$/.test(p.slug || '')) return;
    const href = origin + '/blog/' + p.slug + '/';
    now[p.slug] = p.h || '';
    if (p.cover && p.cover.startsWith('/')) extra.add(origin + p.cover);
    const have = await cache.match(href);
    if (have && old[p.slug] === now[p.slug]) return;
    try {
      const res = await fetch(href, { cache: 'no-cache' });
      if (!res.ok || res.redirected) return;
      await cache.put(href, res.clone());
      const html = await res.text();
      for (const m of html.matchAll(/\s(?:src|href)="(\/(?:assets|blog\/img)\/[^"#]+)"/g)) extra.add(origin + m[1]);
    } catch (e) { /* ignore */ }
  }));
  await Promise.all([...extra].map(async (href) => {
    try {
      const u = new URL(href);
      if (skip(u) || (await cache.match(href))) return;
      const res = await fetch(href);
      if (res.ok && !res.redirected) await cache.put(href, res);
    } catch (e) { /* ignore */ }
  }));
  // 删掉已下线的文章
  for (const slug of Object.keys(old)) if (!(slug in now)) await cache.delete(origin + '/blog/' + slug + '/');
  await cache.put(origin + BLOG_INDEX, new Response(JSON.stringify(now), { headers: { 'Content-Type': 'application/json' } }));
}

const skip = (url) =>
  url.origin !== self.location.origin ||
  url.pathname.startsWith('/api/') ||
  url.pathname === '/sw.js' ||
  url.pathname.startsWith('/assets/nikke/c472/') ||    // 红莲模型、贴图、背景视频：延迟加载，不预存
  url.pathname.startsWith('/assets/interests/castorice/') ||   // 遐蝶 Spine 模型和贴图：同上，点进去才下载
  url.pathname.endsWith('/spine-player.min.js');       // 动态引擎同上（舞台的样式和小脚本照常预存）

/* ---------- 安装：找出四个页面用到的全部文件，存进本地 ---------- */
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const found = new Set(PAGES.map((p) => new URL(p, self.location.origin).href));
    const texts = [];
    // v8：页面本身要最新的；其它文件优先用浏览器刚下载过的那份（HTTP 缓存），不再重复下载一遍
    const grab = async (href) => {
      try {
        const isPage = PAGES.some((p) => href === new URL(p, self.location.origin).href);
        const res = await fetch(href, { cache: isPage ? 'no-cache' : 'default' });
        if (!res.ok || res.redirected) return null;
        await cache.put(href, res.clone());
        return res;
      } catch (e) { return null; }
    };
    // 1) 页面本身，并从 HTML 里找 src / href / data-src / poster
    for (const p of PAGES) {
      const href = new URL(p, self.location.origin).href;
      const res = await grab(href);
      if (!res) continue;
      const html = await res.text();
      for (const m of html.matchAll(/\s(?:src|href|data-src|poster)="([^"#]+)"/g)) add(m[1], href);
      for (const m of html.matchAll(/url\((['"]?)([^'")]+)\1\)/g)) add(m[2], href);
    }
    function add(raw, base) {
      if (/^(mailto:|tel:|javascript:|data:)/i.test(raw)) return;   // 外站链接在 skip() 里排除
      try {
        const u = new URL(raw, base);
        if (!skip(u)) found.add(u.href);
      } catch (e) { /* ignore */ }
    }
    // 2) 第一轮：脚本 / 样式 / 图片
    const first = [...found].filter((h) => !PAGES.some((p) => h === new URL(p, self.location.origin).href));
    await Promise.all(first.map(async (href) => {
      const res = await grab(href);
      if (!res) return;
      const type = res.headers.get('Content-Type') || '';
      if (/css|javascript/.test(type)) texts.push([href, await res.text()]);
    }));
    // 3) 第二轮：CSS 里的 url(...)、数据文件里的图片路径（作品图、经历配图、上传的图标）
    const more = new Set();
    for (const [href, t] of texts) {
      for (const m of t.matchAll(/url\((['"]?)([^'")]+)\1\)/g)) {
        try { const u = new URL(m[2], href); if (!skip(u) && !found.has(u.href) && !m[2].startsWith('data:')) more.add(u.href); } catch (e) { /* ignore */ }
      }
      if (DATA.test(new URL(href).pathname)) {
        for (const m of t.matchAll(/"(?:image|icon)":"((?:assets|media)\/[^"]+)"/g)) {
          try { const u = new URL('/' + m[1], self.location.origin); if (!skip(u)) more.add(u.href); } catch (e) { /* ignore */ }
        }
      }
    }
    await Promise.all([...more].map(grab));
    const bd = texts.find(([h]) => /\/assets\/blog-data\.js$/.test(new URL(h).pathname));
    if (bd) await warmBlog(cache, bd[1]);
    await Promise.all(ADMIN.map((p) => grab(new URL(p, self.location.origin).href)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('he-tw-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

/* ---------- 首页确认已登录后发来 warm-admin：补存设置页 ---------- */
self.addEventListener('message', (event) => {
  if (event.data !== 'warm-admin') return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(ADMIN.map(async (p) => {
      try {
        const href = new URL(p, self.location.origin).href;
        const res = await fetch(href, { cache: 'no-cache', credentials: 'same-origin' });
        if (res.ok && !res.redirected) await cache.put(href, res);
      } catch (e) { /* ignore */ }
    }));
  })());
});

/* ---------- 读取 ---------- */
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (skip(url)) return;

  // 内容数据：先要最新的（最多等 2 秒），拿不到再用本地的
  if (DATA.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await Promise.race([
          fetch(req, { cache: 'no-cache' }),
          new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 2000)),
        ]);
        if (res.ok) {
          cache.put(req, res.clone());
          if (url.pathname.endsWith('/blog-data.js')) event.waitUntil(res.clone().text().then((t) => warmBlog(cache, t)));
        }
        return res;
      } catch (e) {
        return (await cache.match(req, { ignoreSearch: true })) || fetch(req);
      }
    })());
    return;
  }

  // 博客文章页（v43）：本地有就秒开，同时后台确认一下有没有新版
  if (req.mode === 'navigate' && /^\/blog\/[a-z0-9-]+\/$/.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const key = url.origin + url.pathname;
      const hit = await cache.match(key);
      const update = fetch(req, { cache: 'no-cache' }).then((res) => {
        if (res.ok && !res.redirected) cache.put(key, res.clone());
        return res;
      }).catch(() => null);
      if (hit) { event.waitUntil(update); return hit; }
      return (await update) || fetch(req);
    })());
    return;
  }

  // 页面本身（v8）：先要最新的（最多等 3 秒），拿不到再用本地的 —— 更新后第一次打开就是新版，不用刷新两次
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await Promise.race([
          fetch(req, { cache: 'no-cache' }),
          new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 3000)),
        ]);
        if (res.ok && !res.redirected) cache.put(new URL(url.pathname, url.origin).href, res.clone());
        return res;
      } catch (e) {
        return (await cache.match(new URL(url.pathname, url.origin).href)) ||
          (await cache.match(new URL('/', url.origin).href)) || fetch(req);
      }
    })());
    return;
  }

  // 其它：本地优先（秒开），后台更新
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreVary: true }) ||
      (req.mode === 'navigate' ? await cache.match(new URL(url.pathname, url.origin).href) : null);
    const update = fetch(req).then((res) => {
      if (res.ok && res.type === 'basic' && !res.redirected) cache.put(req, res.clone());
      return res;
    }).catch(() => null);
    if (hit) { event.waitUntil(update); return hit; }
    const res = await update;
    return res || fetch(req);   // v8：后台那次失败就再试一次，不直接报错
  })());
});
