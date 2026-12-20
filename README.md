<div align="center">


# He-TW.

**个人主页 · 博客 · 导航**

一个人的小站：介绍自己、写博客、放常用链接、展示喜欢的东西和作品。
纯 HTML / CSS / JS，跑在 Cloudflare Workers 上，自带网页后台，还能让 AI 通过 MCP 帮忙写草稿。

`石墨灰` · `无框架` · `无外部字体` · `无统计脚本` · `Workers + KV` · `Markdown 博客`

</div>

---

## ✦ 栏目

| 栏目     | 地址        | 内容                                                         |
| -------- | ----------- | ------------------------------------------------------------ |
| **介绍** | `/`         | 首屏人物 + 签名                                              |
| **导航** | `/#nav`     | 终端风起始页：正在听（Spotify / ListenBrainz）、天气与时间、每日一言、常用站点与运行状态 |
| **博客** | `/#blog`    | 时间轴文章列表，按分类筛选；文章页 `/blog/<slug>/` 带目录与阅读进度 |
| **兴趣** | `/#gallery` | 喜欢的角色：红莲 Spine 动态舞台、折木教室视差、古拉          |
| **作品** | `/#works`   | 作品卡片，背景跟随切换                                       |
| **联系** | `/#links`   | 关于、爱好、社交、经历、设备与工具、近况；右侧名片 + 目录    |
| **后台** | `/admin/`   | 顶栏齿轮进入，需要密码：作品、联系、导航、博客               |

## ✦ 特点

- **单页应用**：所有栏目在一个页面里，开场 loading 把图片加载解码完，之后切栏目是瞬间的
- **轻**：没有框架和外部字体；Spine 动态点进去才加载；Service Worker 首次访问后整站存本地，断网也能看
- **博客用 Markdown**：文章就是仓库里 `content/posts/*.md`，部署时生成静态页面；只用分类，不用标签
- **三种写博客的方式**
  - 线上后台 `/admin/blog/`：写草稿、传图、调封面显示范围，勾选多篇一起发布（一次提交到 GitHub，自动部署）
  - 本地后台：双击 `sample-v3/本地后台.bat`，发布时自动 `git commit + push`
  - **MCP**：让 AI 客户端连 `/mcp` 写草稿、改文章，你在后台看过再发布
- **其它内容改了就生效**：作品、联系、导航存在 Cloudflare KV，不用重新部署
- **只有后台有密码**：网站公开访问；密码和各种 Token 都在 Cloudflare Secret 里，不进仓库
- **克制**：石墨灰配色，红色 `#d23a46` 只做点缀；支持 `prefers-reduced-motion`；手机端单独适配

## ✦ 目录结构

```
.
├── content/posts/            ← 博客文章（Markdown）和 img/ 图片
├── scripts/build-blog.mjs    部署时把文章生成为 sample-v3/blog/ 静态页
├── sample-v3/                ← 网站本体（静态文件）
│   ├── index.html            整个网站（所有栏目）
│   ├── admin/                后台：作品 / contact / nav / blog + login 密码页
│   ├── assets/               样式、脚本、图片、默认数据
│   ├── sw.js                 本地缓存（Service Worker）
│   ├── 本地预览.bat           双击：本地看页面
│   └── 本地后台.bat / .py      双击：本地改内容、写博客（只能本机访问）
├── worker/                   Cloudflare Worker：登录、内容 API、博客发布、MCP、导航检测
├── wrangler.jsonc            Worker 配置（含构建命令和定时任务）
├── Deploys.md                部署说明（一步一步）
└── HANDOFF.md                设计与开发记录
```

## ✦ 本地使用（Windows）

1. 安装 [Python 3](https://www.python.org/downloads/)（勾选 *Add to PATH*）和 [Node.js](https://nodejs.org/)。
2. **看页面**：双击 `sample-v3/本地预览.bat`。
3. **改内容 / 写博客**：双击 `sample-v3/本地后台.bat`，打开 `http://127.0.0.1:8001/admin/`。启动时会先 `git pull` 同步线上的修改。

## ✦ 部署到 Cloudflare Workers

详细步骤见 **[Deploys.md](./Deploys.md)**。

1. 推送本仓库到 GitHub。
2. **Workers & Pages → Create → Import a repository**，Deploy command 填 `npx wrangler deploy`（会先自动跑 `build-blog.mjs` 生成博客）。
3. Worker → **Settings → Variables and Secrets** 添加下面的变量。
4. 打开网站，点右上角齿轮进后台。

### 环境变量

| 名称                | 必填     | 说明                                                         |
| ------------------- | -------- | ------------------------------------------------------------ |
| `ADMIN_PASSWORD`    | ✅        | 后台密码（Secret）。不设置时后台与写接口关闭                 |
| `GITHUB_TOKEN`      | 发博客要 | Fine-grained Token，只给本仓库 *Contents: Read and write*（Secret） |
| `GITHUB_REPO`       | 发博客要 | 仓库名，例如 `用户名/仓库名`                                 |
| `GITHUB_BRANCH`     |          | 默认 `main`                                                  |
| `MCP_TOKEN`         |          | MCP 入口口令（Secret）。不设置 = MCP 关闭                    |
| `SESSION_SECRET`    |          | 登录 Cookie 签名密钥；不填则由密码派生                       |
| `LISTENBRAINZ_USER` |          | 导航页「正在听」的备用来源，也可以在后台填                   |

`wrangler.jsonc` 开了 `keep_vars: true`，重新部署不会删掉在控制台配好的变量。

### MCP

- 地址 `https://你的域名/mcp`，Streamable HTTP，请求头 `Authorization: Bearer <MCP_TOKEN>`
- 工具：`blog_guide`、`list_posts`、`read_post`、`read_draft`、`save_draft`、`save_drafts`、`publish_draft`、`publish_drafts`、`delete_draft`
- AI 只写草稿时，发布前可以在后台检查；`MCP_TOKEN` 等于能改博客的钥匙，只放在自己电脑上

## ✦ 公开仓库注意事项

- 仓库里**没有密码和 Token**，都在 Cloudflare Secret；`.dev.vars` 已在 `.gitignore`。
- `wrangler.jsonc` 里的 KV ID 只是存储空间的编号，别人拿到也读写不了。
- 真实的邮箱、社交账号、近况在线上后台填（存 KV），仓库里的 json 只是默认模板。
- 页面上的所有文字都会发到访客浏览器，不要放真正的隐私。
- 建议在 GitHub 仓库 Settings → Code security 打开 **Secret scanning** 和 **Push protection**。

## ✦ 技术说明

- **前端**：原生 HTML / CSS / JS；内容由 `*-data.js` 注入，用 `textContent` 渲染；Markdown 只允许安全的 HTML
- **Worker**：只接管 `/api/*`、`/mcp`、`/admin/*`、`/media/*` 和几个数据文件，其余静态文件由边缘直接返回
- **存储**：KV 放后台内容、上传的图片、博客草稿；博客图片发布时随文章一起提交进仓库
- **定时任务**：每 30 分钟检测导航页链接状态
- **安全**：HttpOnly + Secure + SameSite Cookie、固定时间比较密码、登录限流、写接口校验 `Origin` 与大小、上传 SVG 清理脚本

## ✦ 致谢与许可

**代码**：MIT License（见 `LICENSE`）。

**以下素材不在 MIT 许可范围内**：

| 素材                                                         | 版权 / 许可                                                  |
| ------------------------------------------------------------ | ------------------------------------------------------------ |
| `assets/nikke/`（红莲 Spine 模型、贴图、视频）               | © SHIFT UP《胜利女神：NIKKE》，仅作个人非商业展示            |
| `assets/interests/gura*`、`assets/nav/gura.png`              | Gawr Gura © COVER Corporation（hololive），仅作个人非商业展示 |
| `assets/interests/oreki*` 等                                 | 版权归原作品所有，仅作个人展示                               |
| `assets/character*.webp`、`signature.webp`、`og.jpg`         | 本站作者个人形象素材，请勿使用                               |
| `content/posts/` 文章与图片                                  | 作者所有，转载请注明出处                                     |
| `assets/nikke/spine-player.min.js`                           | [Spine Runtimes License](https://esotericsoftware.com/spine-runtimes-license) |
| [Simple Icons](https://simpleicons.org/) / [Lucide](https://lucide.dev/) | CC0 1.0 / ISC（见 `assets/ICONS-LICENSE-*`）；品牌图标商标归各品牌 |

设计参考：[saneko.me](https://saneko.me/about)、[novai.top](https://novai.top)。

如果你是相关版权方并认为某些素材不应出现在这里，请开 Issue，我会第一时间移除。

---

<div align="center">


淡看云烟随风去，笑拥晨光自怡然

</div>
