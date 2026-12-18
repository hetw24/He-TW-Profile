<div align="center">

# He-TW.

**一个深灰极简风格的个人名片网站**

介绍 · 兴趣 · 作品 · 联系 —— 纯 HTML / CSS / JS，部署在 Cloudflare Workers，自带带密码的设置页

`石墨灰` · `无框架` · `无外部字体` · `无第三方脚本` · `Workers + KV`

</div>

---

## ✦ 预览

| 栏目 | 内容 |
|---|---|
| **介绍** `/` | 首屏人物 + 签名，一句话自我介绍 |
| **兴趣** `/#gallery` | 喜欢的角色与作品：手风琴展开，红莲 Spine 动态舞台、折木教室分层视差 |
| **作品** `/#works` | 作品卡片，背景跟随当前作品切换 |
| **联系** `/#links` | 参考 [saneko.me/about](https://saneko.me/about) 的长页：关于、爱好、社交、经历、工具与设备、最近、关于本站；右侧名片 + 目录 |
| **设置** `/admin/` | 点顶栏右侧的小齿轮进入，需要密码；可视化修改联系页和作品页 |

> 截图请放在 `docs/` 后替换这里（例如 `![首页](docs/home.png)`）。

## ✦ 特点

- **单页**：四个栏目在同一个页面里，切换不重新打开网页；打开时先显示 loading，把文字和图片（红莲动态除外）全部加载、解码完再进入，之后切栏目是瞬间的
- **轻**：没有框架、没有外部字体和统计脚本；红莲 Spine 动态点进去才加载
- **本地阅读**：首次访问后自动把整站存到本地，下次打开直接从本地读、断网可看
- **统一的视觉**：石墨灰配色，红色 `#d23a46` 只做极小点缀；兴趣 / 作品 / 联系三页标题位置完全一致
- **设置页**：联系页的资料、社交、爱好、经历、工具、设备、近况、时间轴都能在网页里增删改排序；图标可从内置库（Simple Icons + Lucide）或 **Iconify 全库**搜索，也能上传 SVG / 图片
- **改内容不用重新部署**：线上保存到 Cloudflare KV，刷新就生效
- **只有设置页有密码**：网站本身公开访问；密码放在环境变量里，不进仓库
- **无障碍与动效克制**：支持 `prefers-reduced-motion`，键盘可操作

## ✦ 目录结构

```
.
├── sample-v3/                 ← 网站本体（部署时上传的静态文件）
│   ├── index.html             整个网站（介绍 / 兴趣 / 作品 / 联系 四个栏目）
│   ├── gallery/ works/ links/ 旧地址兼容，自动跳到 /#gallery 等
│   ├── admin/                 设置页（作品 / 联系页）+ login/ 密码页
│   ├── assets/                样式、脚本、图片、默认数据；app.js = 单页切换 + 开场 loading
│   ├── _headers               缓存与安全头
│   ├── .assetsignore          不上传的文件
│   ├── 404.html
│   ├── sw.js                  本地阅读（Service Worker）
│   ├── 本地预览.bat            双击：本地看页面
│   └── 本地后台.bat / .py       双击：本地改内容（不需要密码，只能本机访问）
├── worker/index.js            Cloudflare Worker：设置页登录、内容 API、KV、上传图片
├── wrangler.jsonc             Worker 配置
├── package.json
├── Deploys.md                 部署说明（一步一步）
├── HANDOFF.md                 设计与开发记录
└── SPEC.md / PROMPTS.md       需求文档 / 配图提示词
```

## ✦ 本地使用（Windows）

1. 安装 [Python 3](https://www.python.org/downloads/)（安装时勾选 *Add to PATH*）。
2. **看页面**：双击 `sample-v3/本地预览.bat`，浏览器会自动打开。
3. **改内容**：双击 `sample-v3/本地后台.bat`，打开 `http://127.0.0.1:8001/admin/`，改完点「保存」（或 `Ctrl + S`）。

想完整模拟线上（含密码页）：

```bash
npm install
cp .dev.vars.example .dev.vars   # 填上 ADMIN_PASSWORD
npx wrangler dev                 # 打开 http://127.0.0.1:8787
```

## ✦ 部署到 Cloudflare Workers

简要步骤（详细见 **[Deploys.md](./Deploys.md)**）：

1. Fork / 推送本仓库到你的 GitHub。
2. **Workers & Pages → Create → Import a repository**，Deploy command 填 `npx wrangler deploy`。KV 会在第一次部署时自动创建（配置里不写 ID）。
3. Worker → **Settings → Variables and Secrets** 添加 Secret：`ADMIN_PASSWORD`。
4. 打开网站，点右上角齿轮，输入密码即可进入设置页。

### 环境变量

| 名称 | 必填 | 说明 |
|---|---|---|
| `ADMIN_PASSWORD` | ✅ | 设置页密码（Secret 类型）。不设置时设置页与写接口关闭 |
| `SESSION_SECRET` | | 登录 Cookie 签名密钥；不填则由密码派生，改密码即全部下线 |

> ⚠️ 这是公开仓库：**不要**把密码写进任何文件；`.dev.vars` 已在 `.gitignore` 里；KV 不写 ID，部署时自动创建。

## ✦ 公开仓库注意事项

- 仓库里**没有任何密钥**：设置页密码只在 Cloudflare Secret；KV 不写 ID，部署时自动创建。
- 真实的邮箱、社交账号、近况请在**线上设置页**填写（存进 KV），不要写进仓库里的 `contact-data.json`，这样仓库一直是干净的模板。
- 页面上的所有文字（包括 Motto 旁边鼠标悬停才显示的「悄悄话」）都会发给访客浏览器，不要放真正的隐私。
- 建议在 GitHub 仓库 Settings → Code security 打开 **Secret scanning** 和 **Push protection**，误提交密钥时会被拦下。
- 绑定自己的域名后，可以在 Worker → Settings → Domains & Routes 关掉 `workers.dev` 地址。

## ✦ 技术说明

- **前端**：原生 HTML / CSS / JS；内容由 `contact-data.js`、`works-data.js` 注入，全部用 `textContent` 渲染，防 HTML 注入
- **Worker**：只接管 `/api/*`、`/admin/*`、`/media/*` 和两个数据文件，其余静态文件由 Cloudflare 边缘直接返回
- **存储**：Workers KV（`data:*` 内容、`js:*` 前台数据、`media:*` 上传的图片）；KV 为空时使用仓库里的默认 json
- **安全**：HttpOnly + Secure + SameSite Cookie（7 天）、固定时间比较密码、登录失败限流、写接口校验 `Origin` 与大小、上传 SVG 清理脚本和事件属性
- **动态舞台**：[Spine Web Player](https://esotericsoftware.com/spine-player)（`assets/nikke/spine-player.min.js`），只在进入兴趣页详情时加载

## ✦ 自定义

- 改文字、社交账号、图标、经历配图：设置页（推荐）或编辑 `sample-v3/assets/contact-data.json`
- 改作品：设置页「作品」Tab 或 `assets/works-data.json`
- 改颜色：`assets/styles.css` 顶部的 CSS 变量
- 换人物图 / 签名：替换 `assets/character.webp`、`assets/character-cutout.webp`、`assets/signature.webp`（同名覆盖，并把 html 里的 `?v=` 版本号加一）

## ✦ 致谢与许可

**代码**：MIT License（见 `LICENSE`），欢迎参考和改造。

**以下素材不在 MIT 许可范围内**：

| 素材 | 版权 / 许可 |
|---|---|
| `assets/nikke/`（红莲 Spine 模型、贴图、背景视频） | © SHIFT UP《胜利女神：NIKKE》，仅作个人非商业展示，请勿二次分发或商用 |
| `assets/interests/`（折木奉太郎等相关图片） | 版权归原作者 / 原作品所有，仅作个人展示 |
| `assets/character*.webp`、`signature.webp`、`og.jpg` | 本站作者个人形象素材，请勿直接使用 |
| `assets/nikke/spine-player.min.js` | Esoteric Software [Spine Runtimes License](https://esotericsoftware.com/spine-runtimes-license)，不属于 MIT |
| [Simple Icons](https://simpleicons.org/) | CC0 1.0（见 `assets/ICONS-LICENSE-simple-icons.md`）；品牌图标的商标归各品牌所有 |
| [Lucide](https://lucide.dev/) | ISC License（见 `assets/ICONS-LICENSE-lucide.txt`） |
| [Iconify](https://iconify.design/) 图标 | 各图标集许可证不同，使用前请在 Iconify 上确认 |

设计参考：[saneko.me](https://saneko.me/about)（基于 [Astro Theme Pure](https://github.com/cworld1/astro-theme-pure)）。

如果你是相关版权方并认为某些素材不应出现在这里，请开 Issue，我会第一时间移除。

---

<div align="center">

淡看云烟随风去，笑拥晨光自怡然

</div>
