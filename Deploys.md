# Deploys.md · 部署方案（GitHub 仓库 → Cloudflare Workers）

> 版本 v1.0 · 2026-12-18
> 一句话：把整个 `Home` 文件夹推到 GitHub 仓库（**公开**仓库也可以：密码只在 Cloudflare Secret 里，不在代码里），在 Cloudflare 里「导入仓库」，以后每次 `git push` 自动上线。
> 网站内容（联系页、作品）在线上用 `/admin/` 改，存在 Cloudflare KV 里，**改内容不用重新部署**。

---

## 1. 整体结构

```
浏览器
  │
  ▼
Cloudflare Workers（一个 Worker：he-tw-home）
  ├─ 静态文件（sample-v3/ 里的页面、css、js、图片）→ 边缘直接返回，最快，不占 Worker 次数
  └─ Worker 代码 worker/index.js，只处理这几类路径：
       /api/*                      登录、读写内容
       /admin、/admin/*            设置页（没登录 → 跳到密码页；网站其他页面不需要密码）
       /media/*                    后台上传的图片 / 图标（存在 KV）
       /assets/contact-data.js     联系页数据（KV 有就用 KV 的）
       /assets/works-data.js       作品页数据（同上）
  │
  ▼
Workers KV（命名空间绑定名 CONTENT）：存文字内容 + 后台上传的小图片
```

- 不用 R2、D1、数据库、GitHub OAuth。
- 仓库里的 `sample-v3/assets/contact-data.json`、`works-data.json` 是**默认内容**：KV 里还没有数据时用它们；在线上后台保存一次后，以后都以 KV 为准。
- `git push` 只更新页面和代码，**不会覆盖**你在线上后台改过的内容。

## 2. 仓库里和部署有关的文件

| 文件 | 作用 |
|---|---|
| `wrangler.jsonc` | Worker 配置：名字、静态目录 `./sample-v3`、KV 绑定（不含 ID，部署时自动创建）、哪些路径先走 Worker |
| `worker/index.js` | Worker 代码：设置页密码登录、会话 Cookie、内容 API、KV 读写、上传图片 |
| `package.json` | 只声明 wrangler，Cloudflare 构建时用 `npx wrangler deploy` |
| `content/posts/` | 博客文章（Markdown，一篇一个文件，图片放 `img/`；格式见里面的 README.md） |
| `scripts/build-blog.mjs` | 把文章生成静态页面 `sample-v3/blog/文章名/` 和列表 `assets/blog-data.js`；`wrangler.jsonc` 的 `build` 让每次部署前自动运行，不需要装任何依赖 |
| `sample-v3/.assetsignore` | 不上传的文件：本地后台脚本、离线预览用的大文件（约 7.8MB）、没用到的旧图 |
| `sample-v3/_headers` | 缓存和安全头（模型一年、图片 30 天、css/js 一天、数据不缓存） |
| `sample-v3/404.html` | 找不到页面时显示 |
| `sample-v3/sw.js` | 本地阅读：首次访问后把四个页面存到本地（红莲动态除外） |
| `sample-v3/admin/login/` | 设置页的密码页 |
| `.gitignore` | 不提交 `node_modules`、`.dev.vars`（本地密码）等 |
| `.dev.vars.example` | 本地测试用的密码文件模板 |

## 3. 环境变量（都用 **Secret** 类型）

| 名称 | 必填 | 用途 |
|---|---|---|
| `ADMIN_PASSWORD` | **必填** | 设置页密码。点网站右上角小齿轮 → 密码页 → 输入它进入设置页 `/admin/`。没设置时设置页和写接口直接关闭。**只保护设置页，网站本身所有人都能正常访问** |
| `SESSION_SECRET` | 可选 | 登录 Cookie 的签名密钥。不填时由密码自动派生；改密码 = 所有已登录的人都要重新登录 |

- 登录有效期 7 天；Cookie 是 `HttpOnly + Secure + SameSite=Lax`，前端 JS 读不到。
- 同一 IP 15 分钟内输错 8 次会被暂时拒绝。
- 密码**绝对不要**写进仓库或 `wrangler.jsonc`；只在 Cloudflare 控制台设置。

### 博客后台需要的东西（v8.6 起，/admin/blog/）
| 名称 | 类型 | 用途 |
|---|---|---|
| `GITHUB_TOKEN` | **Secret** | 发布文章用。GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate：Repository access 只选这个网站仓库，Permissions → Repository → **Contents: Read and write**，其它都不给；有效期按自己习惯（到期后换一个） |
| `GITHUB_REPO` | 文本（也可以用 Secret） | 仓库名，例如 `FiberHe/home`（也可以直接粘贴仓库网址） |
| `GITHUB_BRANCH` | 文本 · 可选 | 默认 `main` |
| `AI_URL` | 文本 · 可选 | AI 摘要接口地址，任何 OpenAI 兼容服务都行（例如 `https://api.deepseek.com`、腾讯云 TokenHub `https://tokenhub.tencentmaas.com/v1/chat/completions`）；只填域名会自动补 `/v1/chat/completions`。不填就只能手写摘要 |
| `AI_MODEL` | 文本 · 可选 | 模型名，例如 `deepseek-chat`、`hy3` |
| `AI_API_KEY` | Secret · 可选 | 接口的 Key |
| `AI_FORMAT` | 文本 · 可选 | `openai`（默认）或 `anthropic`（Claude 那种 /v1/messages 接口） |
| `AI_LABEL` | 文本 · 可选 | 文章里「AI 摘要」旁边显示的模型名，不填就显示 AI_MODEL |

- 流程：后台写 → 「保存草稿」存 KV（只有你能看到，不进公开仓库）→ 「发布」= 往仓库 `content/posts/` 提交一个 `.md` → Workers Builds 自动重新部署，约 1–2 分钟上线。上传的图片也提交到 `content/posts/img/`（浏览器里先压成 webp，最长边 1600）。
- 删除文章 = 在仓库里删掉文件；公开仓库的历史记录里仍然找得到，介意的话不要发布敏感内容。
- AI 摘要只在点「生成」时调用一次，结果写进文章，访客打开文章不会请求 AI。
- **用自己电脑上的模型（推荐）**：后台 AI 摘要下面选「本机接口」，地址填 `http://127.0.0.1:7863/v1`（OpenAI 兼容），点 ⟳ 读取模型、下拉选一个，点「✦ 生成」。请求是**你的浏览器**直接发给本机的，线上后台（只要在这台电脑上打开）和本地后台都能用，端口不用暴露到公网。地址、Key、选的模型存在这台电脑的浏览器里，下次自动沿用（换浏览器或清除网站数据要重新填）。
- 如果提示「连不上本机接口」而接口确实在运行，说明它不允许网页跨域：双击 `sample-v3/本机AI转发.bat`（监听 7864，转发到 7863 并加上跨域许可，只允许你的网站和本地后台调用），后台地址改成 `http://127.0.0.1:7864/v1`。网站换了域名要改 `本机AI转发.py` 里的 ALLOW。
- 本地后台（`本地后台.bat`）也能用 /admin/blog/：发布会写进 `content/posts/`、运行 `node scripts/build-blog.mjs`（需要装 Node.js），并**自动 git commit + push**（用你电脑上 git 已有的登录，只提交 content/posts 里的文件）；草稿存在 `.blog-drafts/`（已在 .gitignore）；本地的 AI 摘要读网站文件夹里的 `ai.local.json`（把 `ai.local.example.json` 复制一份改名再填；已在 .gitignore，不会上传）：`url` 可以只写 `http://127.0.0.1:端口`，`model` 留空自动用接口返回的第一个模型，`format` 填 `openai` 或 `anthropic`；本机地址不走系统代理。

### 后台提示「线上后台接口没有响应」
说明网站只部署了静态文件，Worker 没跑（/api 返回 404）。检查：Cloudflare → Workers & Pages → 绑定域名的项目必须是 **Worker**（Workers Builds，部署命令 `npx wrangler deploy`），不能是 Pages；然后看最近一次部署日志有没有报错。

### 博客 MCP（v8.9 起，让 AI 帮你写）
| 名称 | 类型 | 用途 |
|---|---|---|
| `MCP_TOKEN` | **Secret** | MCP 入口 `/mcp` 的口令。不设置 = MCP 关闭。用一串 32 位以上的随机字母数字（PowerShell 里运行 `[guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')` 生成） |

- 地址：`https://你的域名/mcp`，传输方式 Streamable HTTP，请求头 `Authorization: Bearer <MCP_TOKEN>`。
- WorkBuddy：连接器 → 自定义连接器 → 配置 MCP（编辑 `~/.workbuddy/mcp.json`），在 `mcpServers` 里加入：
  `"he-tw-blog": { "type": "streamableHttp", "url": "https://你的域名/mcp", "headers": { "Authorization": "Bearer 你的MCP_TOKEN" } }`，保存后在连接器列表里点「信任」并启用。连不上就把 type 改成 `http` 试试（不同版本写法不同）。
- 提供的工具：blog_guide（写作格式说明）、list_posts、read_post、read_draft、save_draft（存草稿，只有你能看到）、publish_draft（发布，约 1–2 分钟上线；AI 应先问你）、delete_draft。图片用图床链接。
- MCP_TOKEN 等于能改你博客的钥匙：只放在自己电脑的 AI 客户端里，泄露了就到 Cloudflare 换一个。

### 导航页需要的东西（v7.3 起）
- **不需要新的 Secret。** 「正在听」两种来源，都在后台「导航页」里填：
  - **Spotify 实时（推荐）**：打开 spotify-github-profile.kittinanx.com/api/login 用 Spotify 登录，把给出链接里 `uid=` 后面那串填进去。几秒内更新、有进度条。这是第三方开源服务，会保存读取播放状态的授权；uid 只存在 KV，不进公开 JS。
  - **ListenBrainz**：免费、不用 Key，几分钟延迟、没有进度；Spotify 那边失效时自动顶上，并提供「最近」两首。
  - 注册：listenbrainz.org（可以用 MusicBrainz 账号登录）→ Settings → Connect services → Spotify。Spotify 规定每 6 个月要重新连接一次，页面显示「最近播放 · N 天前」很久不变时就去点一下重连。
  - 安卓可以装 Pano Scrobbler，记录网易云 / QQ 音乐等任何播放器到 ListenBrainz。
  - 为什么不用 Last.fm：2026-12-01 起 Last.fm 的 API Key 需要 Pro 订阅。
- **定时检测**：`wrangler.jsonc` 里 `triggers.crons = */30 * * * *`，每 30 分钟检测导航页链接，结果存 KV 的 `status`（每天约 48 次写入，免费额度 1000 次/天足够）。部署后 Cloudflare 控制台 → Worker → Settings → Triggers 能看到。第一次部署后要等最多 30 分钟才有数据，之前显示「待检测」。
- 天气由访客浏览器直接查：先网易定位（JSONP，ipservice.ws.126.net），失败再 ipinfo.io，然后 Open-Meteo；一言来自 v1.hitokoto.cn。这几个都不需要 Key。

## 4. 第一次部署（全程网页操作，约 15 分钟）

### 4.1 推到 GitHub 仓库
1. GitHub → New repository → 名字随意（如 `he-tw-home`）→ 选 **Public**（公开）→ Create。公开前确认：没有 `.dev.vars`、没有任何写着密码的文件。
2. 把整个 `Home` 文件夹推上去（用 GitHub Desktop 最简单：Add local repository → 选 `Home` → Publish，**取消**勾选 Keep this code private）。
   仓库根目录要能直接看到 `wrangler.jsonc`、`worker/`、`sample-v3/`。

### 4.2 KV 不用手动创建
`wrangler.jsonc` 里的 KV 绑定故意**没有写 ID**。第一次部署时 Cloudflare 会自动创建一个名为 `he-tw-home-content` 的 KV 并绑定到 Worker，ID 只在你的 Cloudflare 账号里能看到，不会进仓库；以后每次部署继续用同一个。
（就算别人知道 KV 的 ID 也读写不了，必须登录你的 Cloudflare 账号或拿到你的 API Token 才行。）

### 4.3 导入仓库
1. Cloudflare 控制台 → **Workers & Pages → Create → Import a repository**（第一次会让你授权 GitHub，选「只授权这个仓库」即可）。
2. 选中仓库后：
   - **Project name**：`he-tw-home`（必须和 `wrangler.jsonc` 里的 `name` 一样）
   - **Build command**：留空
   - **Deploy command**：`npx wrangler deploy`
   - **Root directory**：`/`
3. Deploy。第一次会失败或后台打不开是正常的——还没设密码。

### 4.4 设置密码
1. 进入这个 Worker → **Settings → Variables and Secrets → Add**。
2. Type 选 **Secret**，Name 填 `ADMIN_PASSWORD`，Value 填你的后台密码 → Deploy。
3. 打开 `https://he-tw-home.<你的子域>.workers.dev/`，点右上角小齿轮，输入密码，能进后台就成功了。

### 4.5 绑定自己的域名（可选）
Worker → **Settings → Domains & Routes → Add → Custom domain** → 填 `你的域名`（域名要先托管在 Cloudflare）。HTTPS 自动开启。

## 5. 日常怎么用

| 想做的事 | 怎么做 | 需要重新部署吗 |
|---|---|---|
| 改联系页文字、社交账号、图标、经历配图 | 网站右上角齿轮 → 登录 → 联系页设置 → 保存 | 不用，保存即生效 |
| 改作品 | 后台「作品」Tab → 保存 | 不用 |
| 改导航页链接、听歌用户名、上线日期 | 后台「导航页」Tab → 保存 | 不用 |
| 写博客 | 线上后台 `/admin/blog/` 写 → 发布（自动提交到 GitHub）；或本地后台发布（自动 git commit + push）；或让 AI 通过 MCP 写草稿 | 自动部署（约 1–2 分钟） |
| 改页面样式、换大图、改代码 | 本地改好 → `git push` | 自动部署（约 1 分钟） |
| 改密码 | Cloudflare → Variables and Secrets → 编辑 `ADMIN_PASSWORD` | 改完点 Deploy |
| 退出后台 | 后台右上角「退出」 | — |

- 本地预览照旧：双击 `本地预览.bat` 看页面，双击 `本地后台.bat` 在自己电脑上改内容（本地后台不需要密码，只能本机访问）。
- 本地后台改的是仓库里的默认文件；线上后台改的是 KV。**以线上为准**的话，平时就在线上后台改。
- 想在本地完整模拟线上（含密码页）：复制 `.dev.vars.example` 为 `.dev.vars` 填好密码，命令行运行 `npx wrangler dev`，打开 `http://127.0.0.1:8787`。

## 6. 性能检查结果（v1.8）

本地实测（首次打开、无缓存，未压缩字节）：

| 页面 | 请求数 | 体积 | 最大的几项 |
|---|---|---|---|
| 介绍 | 9 | ~189 KB | 人物抠图 45KB、styles.css 45KB、人物图 30KB |
| 兴趣 | 11 | ~397 KB | 红莲封面 153KB、折木封面 111KB；Spine 模型和视频**只在点进去后**才加载 |
| 作品 | 8 | ~107 KB | styles.css 45KB |
| 联系 | 10 | ~182 KB | styles.css、人物图、签名图 |

已经做好的：
- 没有外部字体、没有第三方脚本；联系页只内嵌用到的图标（图标库 100KB 只在后台加载）。
- 静态文件由 Cloudflare 边缘直接返回，并自动 Brotli 压缩（css/js 实际传输约为上表的 1/4）。
- 新增 `.assetsignore`：离线预览用的 `offline-*.js`（7.8MB）、本地脚本、没用到的旧图不再上传。
- `_headers` 补全：兴趣 / 作品图片缓存 30 天；数据文件不缓存（后台保存后立即生效）；加安全头。
- 后台上传的图片文件名带时间戳，可以放心长缓存一年。

v1.9 滚动卡顿优化（2026-12-18）：
- 翻页脚本平时不再拦截滚轮（之前每次滚动浏览器都要等 JS），只在滚到顶 / 底时才临时接管，用来蓄力翻页。
- 顶栏胶囊去掉实时背景模糊（backdrop-filter 会在每一帧重新计算），改成不透明深灰；固定背景单独成层，滚动时不重绘。
- 联系页改为**一次全部显示**：去掉「滚到哪里才淡入」，图片不再懒加载，人物图和签名提前预加载；打开页面时整体淡入一次。
- 目录高亮不再每帧测量各节位置（只在加载 / 改窗口大小时测一次）。
- 实测联系页滚动时主线程耗时约少 30%，重新排版次数减少。

v2.4 移动端优化（2026-12-18）：顶栏一行 + 滚动后实色底、作品页去掉空白、联系页名片和横滑目录、按钮放大、小字放大、手机上在页面顶 / 底再拉一下切栏目（跟手 + 预告条）、适配刘海屏。电脑端不变。

v2.3 手机端红莲（2026-12-18）：手机上不再加载 Live2D（Spine），改为和折木一样的静态分层场景（立绘 + 花瓣 + 背景），点人物照样能切换姿势；电脑端不变。

v2.2 设置页预存（2026-12-18）：
- 密码页和图标库第一次访问网站时就存到本地；设置页本身在**登录过一次之后**（打开首页时会自动检查）也存到本地，点齿轮直接从本地打开（实测约 0.07 秒显示）。
- 安全不变：存的只是界面代码（公开仓库里本来就有），资料的读取和保存都走 `/api`，没登录会被立刻带回密码页。

v2.1 单页（2026-12-18）：
- 删除了 /gallery/、/works/、/links/ 三个独立页面，四个栏目全部在 `index.html` 里，由 `assets/app.js` 切换（地址栏只变 `#gallery` / `#works` / `#links`，前进后退可用、可以直接分享带 # 的地址）。
- 打开网站先显示 loading，把除红莲动态外的全部图片下载并解码完才进入；进度条显示百分比，网很慢时最多等 12 秒。
- 旧地址（/gallery/ 等）保留了一个极小的跳转文件，自动跳到对应栏目。

v2.0 本地阅读（2026-12-18）：
- 新增 `sample-v3/sw.js`（Service Worker）。第一次打开任意一页，等页面显示完、浏览器空闲后，后台把整站（v2.1 起只有一个页面）和全部样式、脚本、图片存到本地（约 28 个文件），之后切页直接从本地读，断网也能浏览。
- 红莲动态（`assets/nikke/c472/` 模型、贴图、背景视频和 Spine 引擎）**不预存**，仍是点进去才加载。
- 设置页、`/api` 永远走网络；联系页 / 作品页数据优先取最新（最多等 2 秒），所以后台改完内容刷新就能看到。
- 其它文件「先用本地、后台更新」：**发布新版后，访客第一次打开看到的可能还是旧版，再刷新一次就是新版**。想让所有人立刻换新，把 `sw.js` 顶部的 `VERSION` 加一。

还能继续优化的（不急，按需做）：
1. **兴趣页两张封面**（153KB + 111KB）：折叠时只显示一小条，可以用已有的 `*-thumb.webp` 做 `srcset`，手机上能省约 200KB。代价是展开瞬间可能先糊一下。
2. **styles.css 45KB** 里有一些早期版本留下的规则，等正式版（Astro）时按页面拆分，每页能少 20KB 左右。
3. **作品页背景大图**：上传前在后台自动压缩到 2000px 以内（目前限制单张 3MB）。

## 7. 安全说明
- 密码只在 Cloudflare Secret 里；对比密码用固定时间比较；错误次数限流。
- 写接口检查 `Origin`（只允许本站后台调用），限制请求大小（总 12MB、单图 3MB、图标 300KB）。
- 上传的 SVG / Iconify 图标会清理脚本和事件属性；`/media/` 返回时带 `nosniff` 和沙盒 CSP。
- 前台渲染内容全部用 `textContent`，不会被内容里的 HTML 注入。
- 后台页面 `noindex`，搜索引擎不收录。

## 8. 常见问题
- **打开后台显示「后台未启用」**：还没设置 `ADMIN_PASSWORD`，或设置后没点 Deploy。
- **部署提示 KV 已存在（already exists）**：通常是第一次部署中途失败、KV 已建好但 Worker 没上传成功。到 Storage & Databases → Workers KV 删掉 `he-tw-home-content`（里面还没内容）再重新部署即可。
- **改了内容但页面没变**：浏览器强制刷新（Ctrl+F5）；数据文件本身不缓存。
- **Worker 名字不一致报错**：Cloudflare 项目名必须和 `wrangler.jsonc` 的 `name` 一样（默认 `he-tw-home`，两边改成同一个即可）。
- **想回滚**：Worker → Deployments → 选之前的版本 → Rollback。线上内容（KV）不受影响。
