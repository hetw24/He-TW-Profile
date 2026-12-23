# 项目交接说明（给下一个 AI 的提示词）

> 把这个文件整份发给下一个 AI；它读完就能继续做。
> 项目目录：本仓库根目录
> 当前阶段：视觉样张已完成，**Astro 正式版 + Cloudflare Workers 后台尚未开始**。

---

## 1. 一句话背景

做一个个人名片网站：**深灰 / 极简 / 多页路由 / 左侧衬线文字 + 右侧人物 + 仅右侧下雨 + 底部暗色带**。
用户是前端零基础，只要成品，不需要教学；采用 Astro 静态前端 + Cloudflare Workers（静态资源 + 轻量 API）+ Workers KV 只存文字；**不用 Cloudflare Pages、不用 R2、不用 GitHub OAuth、不用数据库**。

---

## 2. 用户已确认的决定（照着做，不要再问）

| 主题 | 决定 |
|---|---|
| 定位 | 个人名片 / 品牌，偏娱乐、美观的「互联网上的名片」 |
| 人格 | **折木奉太郎**（《冰菓》）。注意不是承太郎、不是「丰太郎」 |
| 喜欢的角色 | **红莲（弑神）**（《胜利女神：NIKKE》）；Gallery 主展位；Live2D 后期再接，目前只留舞台位 |
| 签名 | **「淡看云烟随风去，笑拥晨光自怡然」**；介绍页、联系页、页脚都出现 |
| 图片 | 不生成背景；**用同一张人物原图的背景模糊 + 清晰人物**；用户会自己用 AI agent 抠透明 PNG；雨只在右侧 |
| 布局 | 首页左右双栏拼合：左侧灰色文字面板（文字填满，`space-between`），右侧人物面板（人物填满，背景模糊 + 清晰人物 + 指针轻微反向视差）；中间 1px 分隔 + 左灰到右图渐变；底部略暗色带 |
| 颜色 | **只保留暗色**（明暗切换已砍掉）；**中性石墨灰**，不引入彩色；左面板 `#3A3D3E`、右面板 `#1F2223`、底带 `#1B1D1E`、底 `#2C2E2F`；强调色 `--accent: #A6ACAA`；分隔栏 `--divider` 跟随背景主色（换背景时改 `--accent` / `--divider`） |
| 路由 | **多页**：`/` 介绍、`/gallery/` 兴趣、`/works/` 作品、`/links/` 联系；普通 `<a>` 跳转，不是单页锚点 |
| 顶栏 | 导航胶囊**居中**，四个入口：介绍 / 兴趣 / 作品 / 联系；当前页显示细下划线；品牌在左，右侧 `PERSONAL CARD` 小字；**除了这个胶囊，其他页面里不要胶囊按钮 / 标签 / 卡片** |
| 首页以外的页面 | 不再沿用首页的「左文字 + 分隔栏 + 右侧舞台」分栏；每页各自布局（见第 4 节） |
| 属性条 / 数值 | **已删除**，不要再加「节能主义 92 / 好奇心 37」之类 |
| 后台 | **Workers 轻量后台**：环境变量用户名 / 密码（Workers Secrets）+ 会话 Cookie + Workers KV 存一个 JSON；**只编辑文字**；图片 / GIF / 模型放仓库静态资源，后台上传不做 |
| 资源 | 尽量省本机资源：无外部字体、无第三方脚本；雨是两层轻量 Canvas（v0.9，见第 6 节）；指针视差只在 `pointermove` 时更新 2 个 CSS 变量；`prefers-reduced-motion` 全部关闭 |

---

## 3. 当前文件与状态

```
Home/
├─ SPEC.md                 # 设计规范 v0.8（含历史版本、组件、页面结构、后台方案）
├─ PROMPTS.md              # 抠图提示词（中英文）+ rembg 命令 + 折木 / 红莲生图提示词
├─ sample/                 # v0.4 旧样张（已废弃，可对比，不要改）
└─ sample-v2/              # 当前样张 v0.8
   ├─ index.html           # 介绍页：左文字面板 + 右人物面板 + 右侧雨 + 视差
   ├─ gallery/index.html   # 兴趣页：顶部标题 + 16:9 大舞台 + 编号索引
   ├─ works/index.html     # 作品页：左索引 + 主项目 + 预览卡片 + 动画（参考 novai.top）
   ├─ links/index.html     # 联系页：参考 saneko.me/about 的信息结构
   ├─ assets/
   │  ├─ styles.css        # 全部样式（含 v0.8 作品动画）
   │  ├─ script.js         # 首页右侧人物指针视差（仅 pointermove 更新 --px/--py）
   │  └─ character.jpg     # 用户提供的人物原图（736×1592）
   └─ screenshot-*.png     # 各页截图
```

- 样张是**纯静态 HTML / CSS + 少量内联 JS**，直接双击 `index.html` 可看；**不要动 sample/**。
- 样张的 CSS 就是正式版视觉的基准：拆成 Astro 组件时保持颜色、字号、间距、动画一致。

---

## 4. 样张已完成的页面逻辑

### 4.1 介绍 `/`（`sample-v2/index.html`）

- 顶栏 → 左右双栏 `hero`（`min-height: calc(100vh - 74px - 64px)`）。
- 左 `.hero-copy`：灰色 `#3A3D3E` 面板，`space-between` 三段：eyebrow + 名字 + 签名 ／ 简介两段 ／ `看看我的兴趣 →`。
- 右 `.hero-visual`：`character.jpg` 两张图：`.character-bg`（模糊 18px + 灰阶 + 压暗 + `scale(1.12)`）、`.character-fg`（清晰 + 径向遮罩），最上 `.rain-layer`（单层 CSS 雨线，只动 `background-position`，1.8s 循环）。
- 中间：1px 分隔 + 左灰到右图的渐变过渡。
- JS：`assets/script.js` 监听 `.hero-visual` 的 `pointermove`，更新 `--px/--py`（±8 / ±6px），背景反向、前景同向；`prefers-reduced-motion` 或非精确指针设备时直接返回。
- 底部 `.bottom-band`：左签名、右版权 + 版本。
- 抠图完成后：把 `.character-fg` 的 `src` 换成透明 PNG、去掉径向遮罩遮罩即可（或保留轻微遮罩）。

### 4.2 兴趣 `/gallery/`

- 顶部 `page-heading`（eyebrow `02 / GALLERY` + H1 + 一句描述）。
- 中间 `feature-stage`：16:9 的 `stage--wide` 舞台（当前「莲」字占位，标签 `Live2D · 待接入`），下方 `feature-caption`（红莲（弑神） / NIKKE · 黑红金 · 刀与余烬）。
- 下方 `gallery-index`：01 红莲（弑神）NIKKE、02/03 待添加。
- Live2D 后期接入：放 `public/live2d/redlotus/`，用 Cubism SDK / pixi-live2d-display；懒加载、静默、失败回退静态图、`prefers-reduced-motion` 显示静态图。

### 4.3 作品 `/works/`（重点：要按 novai.top 的动画逻辑）

- 布局：`works-heading`（`03 — SELECTED WORK` + `作品.` + 描述）→ `works-layout`：左侧 `works-rail`（竖线索引，`01 个人网站 v0.1` / `02 下一个作品`，圆点 + 连线，当前项高亮）+ 右侧 `works-feature`（`01 / 02` + 年份 + 展示区）。
- 展示区 `.works-showcase > .works-track`：两个 `.works-panel` 绝对定位叠放；`.works-panel.is-active` 可见。当前每个面板 = `.work-text`（h2 / work-sub / work-desc / work-more）+ `.work-previews`（两张 `.work-shot` 卡：`.shot-kanji` + `.shot-caption`）。
- **动画逻辑（必须保留）**：
  - 点击索引 → 旧面板 `.is-leaving`（加 `.is-from-prev` / `.is-from-next`）+ 去掉 `.is-active`，320ms 后清理；新面板加 `.is-active`。
  - 面板：`opacity 0→1` + `translateY(24px)→0`，0.5–0.6s，`cubic-bezier(0.2,0,0,1)`。
  - 文字：`.work-text > *` 逐行 `translateY(26px)→0` + 淡入，stagger 0.08 / 0.14 / 0.2 / 0.26 / 0.32s。
  - 预览卡：`translateY(34px) scale(.96) → 正常`，`--next` 卡从右侧 28px 移入，延迟 0.22 / 0.34s。
  - 离场：按方向反向 `translateX(±22px) + translateY(16px) + scale(.97)`，0.3s。
  - 更新 `.feature-count` / 年份 / 底部 `SELECTED WORK 01 / 02` / 索引高亮。
  - 只用 CSS transition + class 切换；不用 rAF / 滚动监听 / 粒子；`prefers-reduced-motion` 全部关闭。
- 视觉保持灰色，不要搬 novai 的荧光绿 / 深色照片背景。

### 4.4 联系 `/links/`（参考 saneko.me/about 的信息结构）

- 顶部 `links-heading`（`04 / LINKS` + `联系` + 说明）。
- `contact-layout` 两栏：
  - 左 `.contact-intro`（sticky）：`Available` 状态点 + 名字 + 身份 + Motto（签名）+ 事实列表（身份 / 兴趣 / MBTI / 状态）+ 快速联系邮箱。
  - 右 `.contact-main`：分块 `contact-block`：**社交平台**（GitHub / Bilibili / X / Email，图标用灰阶小方块，不启用平台品牌色）→ **兴趣与状态** → **常用工具** → **最近在忙** → **关于本站** → **签名**（`.signature-slot-wide` 占位）。
- 全部占位内容；之后由后台编辑。外链正式版加 `target="_blank" rel="noopener noreferrer"`。

---

## 5. 下一步任务（按顺序做）

### T1：Astro 多页正式版

- 在 `Home` 根目录初始化 Astro 项目（`npm create astro@latest` 或手写 `package.json`）：`astro`、`wrangler` 依赖即可；**无 UI 框架**。
- 文件结构（参考 SPEC.md 第 7.4 节）：
  - `src/pages/index.astro`、`src/pages/gallery/index.astro`、`src/pages/works/index.astro`、`src/pages/links/index.astro`
  - `src/layouts/Base.astro`：`<html lang="zh-CN">`、meta、`color-scheme: dark`、`theme-color`、引入全局样式
  - `src/components/TopBar.astro`、`BottomBand.astro`、`RainScene.astro`（或人物面板直接写在首页）
  - `src/styles/tokens.css`、`global.css`：从 `sample-v2/assets/styles.css` 迁移
  - `src/content/site.json`：默认文字内容
  - `public/images/`（放 `character.jpg`；之后 `character-cutout.png`）、`public/live2d/redlotus/`、`public/favicon.svg`
  - `public/admin/`（T2 的后台页面）
  - `worker/index.js`（T2）
  - `astro.config.mjs`、`wrangler.jsonc`、`package.json`
- 默认内容先用占位（名字 `你的名字`、`@yourname`、`you@example.com`）；用户以后自己在后台改。
- 首页与样张视觉一致；作品页动画与样张一致；响应式断点 980 / 700 / 560（样张已有）；移动端不能横向溢出。
- 可访问性：`skip-link`、`aria-current="page"`、`aria-label`、`:focus-visible`、`prefers-reduced-motion`、图片 `alt`；`lang="zh-CN"`。
- 性能：零外部字体 / 零第三方脚本；图片 `width/height` 或 `aspect-ratio`；`character.jpg` 可以压成 WebP（保留 jpg 也行）。

### T2：Workers 轻量后台（只编辑文字）

- 页面：`public/admin/index.html` + `admin.css` + `admin.js`（不用框架）。登录表单 → 编辑表单 → 保存 → 退出。
- API（`worker/index.js`，同源，不需要 CORS）：
  - `POST /api/admin/login`：校验 `ADMIN_USERNAME` / `ADMIN_PASSWORD`（Workers 环境变量 / Secrets）→ 签发 Cookie
  - `POST /api/admin/logout`
  - `GET /api/admin/content`、`PUT /api/admin/content`（需登录）→ 读 / 写 KV `CONTENT` 命名空间，key `site-content`
  - `GET /api/content`（公开，只读）
- 会话：HMAC 签名 Cookie（`SESSION_SECRET`），`HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800`；用 Web Crypto（crypto.subtle）签名 / 校验。
- 安全：写接口校验会话 + `Origin` + `Content-Type: application/json`；请求体限制 32–64KB；登录失败可简单限流；前端渲染后台文字必须用 `textContent` / `createElement`，禁止 `innerHTML`；密码只在环境变量，不进仓库。
- 内容字段（`content` JSON）：`site`（name/title/description/signature/eyebrow/intro/tags/cta）、`character`（name/image/alt/status）、`gallery`（title/subtitle/tags/description/credit/enabled）、`projects`（title/description/status/tags/year/link/cover）、`links`（label/handle/url/icon）、`contact`（signatureGif/signatureGifAlt/email/facts/hobbies/tools/gossips/history）、`footer`（copyright/note…）。
- 页面渲染：Astro 构建时把 `src/content/site.json` 写进 HTML；页面加载后 JS `GET /api/content` 拿最新文字并**只替换文字节点**（用 `data-content="key"` 标记）；失败保留默认内容。写一个 `src/scripts/content.js` 并在 Base 中引入。
- 后台表单按内容块分组；保存后提示成功；刷新网站生效（不需要重建）。

### T3：Cloudflare Workers 静态资源

- `wrangler.jsonc`：
  - `main: "worker/index.js"`
  - `assets.directory = "./dist"`（可加 `assets.binding` / `not_found_handling` 按 wrangler 版本）
  - `kv_namespaces: [{ binding: "CONTENT", id: "<你的 KV namespace id>" }]`
- `npm run build` → `dist/`；`wrangler deploy`。
- README 写清：本地预览、构建、创建 KV、`wrangler secret put ADMIN_USERNAME / ADMIN_PASSWORD / SESSION_SECRET`、部署。
- 不使用 Pages / R2 / D1 / GitHub OAuth。

### T4：素材（用户后续提供，不阻塞）

- `character-cutout.png`（透明 PNG）：替换首页 `.character-fg`。
- 红莲 Live2D：`public/live2d/redlotus/`，接入 canvas；失败回退封面。
- 签名 GIF：`public/images/`，联系页替换 `.signature-slot-wide`；`<img>` 加 `alt`、`loading="lazy"`。
- 背景图：如果以后加，用「人物原图 / 指定图」做模糊；分隔栏颜色 `--accent` 跟随主色。

---

## 6. 不能做的事 / 常见错误

- 不要再加主题切换 / 浅色模式；不要恢复属性条、标签堆叠、卡片堆叠；不要恢复「米色小册子 / 印章 / 竖排 / 刀线 / 半调」。
- 不要用 Cloudflare Pages；不要用 R2；不要加数据库；不要用 GitHub OAuth。
- 不要在背景写生图提示词 / 生成背景；背景 = 原图模糊。
- 不要把雨加到左侧；雨只在右侧 `.hero-visual`。
- 不要用平台品牌色；保持中性灰。
- 不要引入 React / Vue / Tailwind；样式继续手写 CSS。
- 动画只保留样张里那套（作品页切换 + 首页微视差 + 右侧雨）；其他页面不要加滚动动画 / 粒子 / 自动播放。
- 不自动播放声音 / 视频。
- 中文正文不用斜体。

---

## 7. 验收清单

- `npm run build` 成功；`wrangler deploy` 成功（或本地 `wrangler dev` 可跑）。
- `/`、`/gallery/`、`/works/`、`/links/` 四个路由都能访问；顶栏导航胶囊居中、当前页有下划线、移动端不横向溢出。
- 首页：左文字填满、右人物填满（背景模糊 + 清晰人物）、右侧雨、指针移动时轻微视差、无 JS 时也正常显示。
- 作品页：点击 01 / 02 索引，动画与样张一致；`prefers-reduced-motion` 下无动画。
- 联系页：平台链接占位、不启用平台色、灰阶。
- `/admin/`：登录 → 改文字 → 保存 → 刷新首页看到新文字；未登录访问 `/api/admin/content` 返回 401；Cookie `HttpOnly`。
- 控制台无报错；无外部字体 / 第三方脚本请求。
- `SPEC.md`、`PROMPTS.md`、`README.md` 与实现一致。

---

## 8. 交接注意事项

- 用户会自己用 AI agent 抠透明人物图；抠图提示词在 `PROMPTS.md` 第 1 节。收到透明 PNG 后替换 `.character-fg`。
- 用户会自己处理域名；不绑定也先用 Workers 默认域名。
- 用户偏好「先看样张再确认」；但当前样张已确认到 v0.8，可以直接进入正式版；若他要看新截图，用无头 Chrome / Playwright 截图（本机已装 Chrome，Playwright 可用 `channel="chrome"` 启动）。
- 保留 `sample/` 与 `sample-v2/` 作为参考，不要删除。
- 本项目所有改动尽量保持「少依赖、少资源、无外部字体」。

---

## 9. 可直接粘贴给下一个 AI 的开场提示

```text
你会接手一个个人名片网站项目。工作目录：本仓库根目录
请先完整阅读 SPEC.md、PROMPTS.md、sample-v2/ 下的 index.html / gallery/index.html / works/index.html / links/index.html 以及 assets/styles.css，再开始。

已确认的方向：
- 深灰/极简/暗色单主题/多页路由（/、/gallery/、/works/、/links/）
- 首页左右双栏：左灰色文字面板（衬线文字填满）+ 右人物面板（同一张人物原图：背景模糊 + 前景清晰 + 指针微视差）+ 雨只在右侧 + 底部暗色带
- 作品页按 novai.top 的动画逻辑：左索引 + 面板淡入上移 + 文字逐行上滑 + 预览卡片错峰上滑缩放 + 方向性离场（只用 CSS transition + 少量 JS）
- 联系页按 saneko.me/about 的信息结构：左简介 + 右侧社交/兴趣/工具/动态/关于本站/签名 GIF；平台链接保留但灰阶
- 技术：Astro + Cloudflare Workers 静态资源 + Workers KV（只存文字）+ 环境变量用户名 / 密码的后台；不用 Pages / R2 / GitHub OAuth / 数据库；后台只编辑文字，图片模型放仓库
- 用户零前端基础，只要成品，不需要教学；资源占用要小，无外部字体/第三方脚本

请按 SPEC.md 的 T1（Astro 多页正式版）→ T2（Workers 轻量后台 + KV）→ T3（wrangler 静态资源配置 + README）顺序完成。保持样张的视觉与动画一致；不要改 sample/ 旧样张；不要恢复已删除的属性条、明暗切换、胶囊标签/卡片等。完成后自测四个路由、作品切换动画、后台登录/保存/刷新、移动端不溢出，并给我变更说明与下一步待办。
```

---

## 10. 当前未完成 / 待用户提供

- [ ] Astro 正式版（T1）
- [ ] Workers 后台 + KV（T2）
- [ ] `wrangler.jsonc` / 部署说明（T3）
- [ ] 透明抠图 `character-cutout.png`（用户提供）
- [ ] 红莲 Live2D 模型（用户后期提供）
- [ ] 签名 GIF（用户提供）
- [ ] 真实名字 / 社交账号 / 邮箱 / 域名（用户自己填）

---

## 6. v0.9 更新（sample-v3/，首页人物分层空间 + Canvas 雨）

- 新样张目录：`sample-v3/`（从 sample-v2 复制，只改了首页右侧人物面板；其他三页没动）。`sample-v2/` 保留作对比。
- 用户决定：雨从「单层 CSS 动画」改为**轻量 Canvas 代码雨**，并要求有一点 3D 空间感。
- 新素材：`assets/character-cutout.webp`（62KB）+ `character-cutout.png`（备用），透明背景，**画布尺寸与 character.jpg 完全一致（736×1592）**，所以和模糊背景用同样的 `object-fit: cover; object-position` 就能逐像素对齐。原图人物右侧和底部本来就出画，这两边在画面边缘被裁掉，不会露出直边。
- 层级（z-index 从下到上，括号里是指针视差倍数）：
  1. `.character-bg` 模糊灰阶背景（-1）
  2. `canvas.rain-back` 后景雨：多、细、慢、淡，轻微模糊（-0.5）
  3. `.character-glow` 中性灰白径向光晕（0.6），不引入彩色
  4. `picture > img.character-fg` 抠图人物（1），灰阶 + 柔和投影 + 底部线性渐隐遮罩 + 7s 轻微呼吸（CSS `translate`，不与视差的 `transform` 冲突）
  5. `canvas.rain-front` 前景雨：少、粗、快、亮，底部偶尔溅起椭圆水花（2.2）
  6. `::before / ::after` 拼合渐变与上下压暗
- `assets/script.js`：保留原来的视差逻辑（只在 pointermove 更新 `--px/--py`，精确指针设备才启用）；新增两层雨，每滴雨只用深度 z 决定长度 / 速度 / 亮度 / 粗细。省资源：DPR 上限 1.5、约 30fps、面板离开视口或标签页隐藏时暂停；`prefers-reduced-motion` 时只画一帧静止的雨。脚本启动成功后给 `.hero-visual` 加 `.has-canvas-rain`，隐藏旧的 CSS 雨；JS 不可用时旧 CSS 雨仍是后备。
- 迁移到 Astro 时：右侧面板做成 `RainScene.astro`，脚本放 `src/scripts/rain-scene.js`；可调参数在 `createRain(...)` 的 `density / alpha / wind / zMin / zMax`。

## 7. v0.9 作品页重做（sample-v3/works/，替代第 4.3 节的动画逻辑）

- 用户反馈 v0.8 「模仿 novai 不够像」，要求「在尽可能简约、节省性能的情况下复刻」。第 4.3 节「不用滚动监听」的约束由此**作废**，以本节为准。
- 结构（`works/index.html` + `assets/works.css` + `assets/works.js`，类名统一 `wk-` 前缀；styles.css 里旧的 `.works-*` 样式保留未删，新页面不再使用）：
  - `.wk`：高度 = `100vh + (作品数 - 1) × 35vh`；内层 `.wk-sticky` 钉住一屏。
  - 顶行 `eyebrow + 细线 + A FEW THINGS I’VE MADE`；标题「作品.」缩小到约 56px，保留全站衬线体。
  - 左侧固定索引 `.wk-index`（竖线 + 圆点，垂直居中，≤980px 隐藏）。
  - `.wk-track`：6 个 `.wk-slide` 横排，整体 `translateX(var(--i) × -100%)`，0.85s `cubic-bezier(.16,1,.3,1)`。
  - 每张 slide：左窄栏（细线 → 计数「01 / 06」→ 标题 → 英文小标 → 一句介绍 → 圆角描边「查看项目」）+ 右下两张预览卡（**下一个、下下个**，循环），卡片比文字慢半拍（非当前 slide 的卡组额外偏移 ±14vw），切换后划过一次反光。
  - 底部 `SELECTED WORK · 6 段进度短线 · 计数`。
- 交互：纵向滚动每 35vh 切一个，往回滚倒退；点预览卡 / 点索引立即切换，并瞬时把页面滚到对应位置；不自动播放。
- 性能：滚动监听为 passive + rAF 节流，只在跨段时改一次 `--i` 和 class；动画全部是 CSS transform / opacity；非当前 slide 设 `inert`；`prefers-reduced-motion` 关闭过渡和反光。
- 内容是 6 个占位作品，迁移到 Astro 时由 `site.json` 的 `projects` 生成；预览卡将来放真实截图（替换 `.wk-card-kanji`）。

## 8. 兴趣页 · 红莲：弑神 动态立绘（sample-v3/gallery/）

- 用户要求：只要「全身」「战斗」两个形态，**点击人物本身**（WebGL 读像素判断点中不透明处；键盘 Enter/空格）1→2、2→1 切换，右下角只有状态提示，没有按钮，不切换时待机；不要射击、不要点人物互动、不要语音和 3D。全部自托管并压缩（部署在 Cloudflare）。
- 来源：游戏官方素材（© SHIFT UP），仅作个人非商业展示。
- 文件（`assets/nikke/`）：
  - `spine-player.min.js/.css`：官方 @esotericsoftware/spine-player 4.1.56（素材是 Spine 4.1.20，已用 spine-core 在 node 里验证能解析）。
  - `c472/stand/`、`c472/cover/`：`model.skel.gz`（gzip，浏览器里用 DecompressionStream 解压；若服务器已自动解压也兼容）、`model.atlas`（页名改为 model.webp）、`model.webp`（质量 90，exact 保留 PMA）。全身 ≈2.6MB，战斗 ≈0.5MB，战斗在第一次切换时才下载。
  - 动画名：全身 `idle`（还有 action/表情等，未用）；战斗 `cover_idle`，进入时先播 `to_cover`（0.2s）。两套骨骼之间没有原生过渡动作，用 0.45s 淡入淡出。
  - `c472/bg.webm`（VP9）+ `bg.mp4`（H.264）+ `bg-poster.webp`：游戏原场景（3 个蒙皮网格 + 21.33s idle 动画曲线）离线渲染成 720×924、640 帧的无缝循环视频；渲染脚本 /workspace/work/c472/render_bg.py（numba 软件光栅，正交相机 x∈[-6,6], y∈[-0.3,15.1]，背景层单独先画，未还原雾和粒子特效）。
  - `stage.js` / `stage.css`：进入视口才加载；离开视口或切后台就停；人物 30fps、只画当前形态（stopRequestAnimationFrame + 手动 drawFrame）；prefers-reduced-motion 时视频不播、人物静止。
- 舞台在桌面端是 16:9（视频 object-fit: cover），手机端改为 4:5。
- 版权：角色与场景属于 SHIFT UP，仅限个人非商用展示，页面上应注明出处。

## 9. v1.2 优化（2026-12-17）

- 红莲骨骼瘦身：用 spine-core 读出每个动画在 .skel 里的字节范围，只保留用到的动画再拼回（动画在文件末尾，其他数据不动）。全身只留 `idle`：skel.gz 1.81MB → 380KB；战斗留 `cover_idle` + `to_cover`：144KB → 129KB。脚本 /workspace/work/c472/strip.js，原版备份 stand_full.skel.gz。
- 删除未用文件：`character-cutout.png`（首页直接用 webp）、`spine-player.min.css`（需要的几条并进 stage.css）。
- `styles.css` 删掉页面里已不存在的类的规则（旧 .works-*、.page-hero、.entry、.stage .kanji 等），37KB → 27KB；原版备份 /workspace/work/styles.v1.1.css。
- 新增 `sample-v3/_headers`：/assets/nikke/* 一年 immutable（换素材要换文件夹名），/assets/:file 一天 + stale-while-revalidate。
- 兴趣页首屏下载合计约 2.4MB（原来约 3.9MB）。
- 本地预览：双击 index.html 时 stage.js 自动改用 assets/nikke/c472/offline-{stand,cover}.js（base64 内嵌 + spine rawDataURIs），线上不加载，可不部署。另有 本地预览.bat。

## 10. v1.3 修正（2026-12-17）

- 浏览器里人物贴图错乱：GameKee 的 SD 包贴图只有 2048×1024，图集却写着 4096×2048。node 里的 CPU 渲染看起来正常，但浏览器里画出来是乱的。现在改用 HD 版素材，图集和贴图尺寸一致。
- 骨骼恢复完整，不再裁剪动画（1.2 的裁剪已撤回）。
- 全身形态：idle 是形态一（披袍），idle_02 是形态二（拔刀）。action（10.03s）是完整的 1→2→1，按段播放：1→2 播 0–4.8s 后接 idle_02，2→1 播 7.0s 到结尾后接 idle。点击人物触发，其余时间待机。
- 战斗形态：点击人物在掩体和瞄准之间切换。先在当前骨骼播 to_aim / to_cover，结束时瞬间换到另一套骨骼，再播它的同名过渡，然后待机。不播 aim_fire / reload / hit。两套骨骼原点不同，瞄准的视口比掩体右移 450。
- 右侧竖排「全身 / 战斗」按钮负责两者之间的切换（淡入淡出）。
- 离线预览文件 offline-*.js 的格式改为 {skel: gzip 的 base64, atlas: data URI, webp: data URI}。
- 体积：全身 webp 1.98MB + skel.gz 1.81MB，掩体 0.91MB + 0.14MB，瞄准 0.84MB + 0.13MB。
- 预览工具：/workspace/work/c472/dump.js 和 rspine.py，用 spine-core 计算顶点，再用 numba 软件光栅出 PNG，用来核对姿势和视口。

## 11. v1.4 联系页重做 + 联系页设置（2026-12-18）

- 参照 saneko.me/about 重做 `/links/`：紧凑首屏（标题 + 身份 + 状态 + 邮箱/复制 + 社交图标一排）→ 单栏正文（最大 720px）+ 右侧 sticky 目录（滚动高亮、已读标记，≤980px 隐藏）。
- 小节：关于（简介 / Motto + 悬停显示的悄悄话 / MBTI）→ 爱好 → 经历（图片卡，灰阶模糊）→ 工具（分组容器，单项悬停显框）→ 设备 → 社交 → 最近（`<details>` 折叠）→ 关于本站（时间轴 + 技术栈两列）→ 签名收尾。
- 内容全部来自 `assets/contact-data.js`（由后台从 `contact-data.json` 生成，只内嵌用到的图标）；`contact.js` 只用 createElement/textContent 渲染。空条目线上隐藏，本地（file:// / localhost / 127.0.0.1）显示淡色「待填写」。
- 图标：`assets/icons-lib.json`（Simple Icons 品牌 + Lucide 通用，约 130 个，带中文别名便于搜索）；取值 `si:xxx` / `lu:xxx` / `assets/icons/上传文件` / 空=首字母。全部按石墨灰显示，上传图标自动灰阶。许可证见 `assets/ICONS-LICENSE-*`。
- 设置页：`/admin/contact/`（和作品后台顶部 Tab 切换）。资料、社交、爱好、经历（可传配图）、工具（分组）、设备、最近、关于本站、技术栈；增删、上下移、图标选择器（搜索 / 品牌 / 通用 / 上传 / 清除）、Ctrl+S 保存、未保存离开提醒。
- 本地后台新增 `GET/POST /api/contact`；上传图标存 `assets/icons/`（≤300KB，svg/png/webp），经历配图存 `assets/contact/`；保存时清理没用到的文件并更新 `links/index.html` 里 `contact-data.js?v=`。
- 迁移到 Astro / Workers 时：`/api/contact` 换成 Worker + KV，数据结构不变。

## 12. v1.5 三页标题位置统一（2026-12-18）

- 问题：兴趣 / 作品 / 联系三页的左边距、标题顶部位置、标题字号各不相同，切页时内容跳动、割裂。
- 现在三页共用 styles.css 末尾的变量：`--page-left`（13vw，最大 200px；≤980px 时 6vw）、`--page-right`、`--page-top`（88px；≤980px 时 124px）、`--page-title`（clamp(2.8rem, 5vw, 4.4rem)）、`--page-title-gap`。
- 三页统一为「eyebrow — 细线 — 右侧小字」→ 大标题 → 一句说明；兴趣页改为顶部对齐（不再上下居中），手风琴高度自动填满剩余空间。
- 实测 1440 / 1100 / 390 宽度下，三页 eyebrow、标题、说明的位置完全一致。新页面请直接用 `.pg-top / .pg-rule / .pg-note / .pg-title / .pg-lede` 和上面这些变量。

## 13. v1.6 联系页右侧名片 + Iconify 图标（2026-12-18）

- 联系页改成整页两栏：左「首屏 + 正文」，右侧整列 sticky（名片 + 目录），从标题那一行开始就填满右侧，不再空。名片：人物图（character.webp，灰阶）+ 名字 + 座右铭 + 社交图标；≤980px 右栏隐藏，社交图标回到邮箱旁边；窗口矮于 760px 时名片隐藏图片。
- 图标：设置页的图标选择器新增「Iconify 全库」（在线搜索 20 万+ 图标，可按图标集筛选；中文会先用内置别名翻成英文，比如「b站」→ bilibili）。选中的图标数据存进 contact-data.json 的 `iconData`（只保留用到的），值写作 `ic:集合:名字`；网站本身不连 Iconify。后台保存时会清理 SVG（去掉 script / 事件属性 / foreignObject）。彩色图标（如 logos）在页面上自动灰阶。
- 内置图标（si: / lu:）和上传仍可用，离线也能选。

## 14. v1.7 联系页正文节奏（2026-12-18）

- 关于：整宽卡片（简介 + Motto / MBTI / 现在 三个信息格子）。
- 爱好 | 社交：两张半宽卡片并排、等高（≤620px 变单列）。
- 经历：整宽大图卡，有图时 16:6（手机 16:9），时间在名字上方。
- 工具 + 设备合并成「工具与设备」一张卡，分组变成下划线标签，一次只显示一组（解决卡片多了冗长的问题）。
- 关于本站：时间轴放进卡片；悬停 / 键盘聚焦时整行右移放大、圆点放大变红；默认只显示最近 4 条，其余「显示更早的 N 条」。
- 每节标题前加编号（01、02…），和目录一致；去掉节与节之间的分隔线，节奏靠卡片和留白。

## 15. v1.8 Workers 部署版 + 密码页 + 齿轮入口（2026-12-18）

- 部署：GitHub 私有仓库 → Cloudflare Workers Builds（`npx wrangler deploy`）。新增 `wrangler.jsonc`、`worker/index.js`、`package.json`、`.gitignore`、`.dev.vars.example`、`sample-v3/.assetsignore`、`sample-v3/404.html`，`_headers` 补全。详细步骤见 **Deploys.md**。
- 线上内容存 KV（绑定名 CONTENT）：`data:works` / `data:contact`（后台读写）、`js:*`（前台数据）、`media:*`（后台上传的图片 / 图标，经 `/media/文件名` 访问）。KV 为空时用仓库里的默认 json。
- 环境变量：`ADMIN_PASSWORD`（必填，只保护设置页；网站本身公开）、`SESSION_SECRET`（可选）。用户明确：不要整站密码。
- 密码页 `admin/login/`：左表单右人物（灰阶模糊 + 清晰前景），红色仅按钮 / 圆点；错误抖动提示；登录后只跳回设置页。
- 四个页面顶栏右侧加小齿轮（页码旁边，手机在右上角），进入 `/admin/`；后台加「退出」按钮，未登录自动跳密码页。本地后台不需要密码。
- 联系页经历：初中 / 高中 / 大学三栏横排（手机横向滑动）。
- 密码页 v2（用户嫌组件单调）：锁图标（成功时锁扣打开）、浮动标签输入框 + 钥匙图标 + 聚焦红色下划线、大写锁定提示、Enter 键提示、按钮扫光 / 验证中转圈 / 「已解锁 ✓」后淡出跳转、右侧慢速雨丝。只保护设置页。

## 16. 仓库清理（2026-12-18，改为公开仓库）
- 删除：`sample/`、`sample-v2/`（早期样张）、`sample-v3/assets/nikke/c472/offline-*.js`（双击 html 离线看 Spine 用，约 7.8MB；现在统一用「本地预览.bat」）、`assets/character.jpg`、`assets/archive/`（未引用）。
- 新增 README.md、LICENSE（MIT，仅代码）。
- 公开仓库安全检查（2026-12-18）：KV 改为自动创建（wrangler.jsonc 不写 id，package.json 要求 wrangler ≥4.45）；去掉 HANDOFF 里的本机路径和素材下载接口细节；Worker 500 错误不再把内部错误返回给访客；README 加「公开仓库注意事项」。图片 / 视频无 EXIF / 定位信息；仓库无邮箱、token、密钥。

## 17. v1.9 滚动性能（2026-12-18，用户反馈下拉卡顿、希望一次加载完）
- pager.js v1.1：滚轮监听改为被动；只有到顶 / 底时才挂可拦截监听（edgeWheel）。
- styles.css：`.nav-capsule` 去掉 backdrop-filter（改 rgba(34,36,37,.9)）；`.site-background`、`.site-header` 单独成层。
- 联系页：去掉滚动淡入（全部 is-in）、图片 eager、预加载 character / signature；整页 `.ab-page` 打开时淡入一次；目录位置缓存；`.ab-side` / `.ab-card` contain。作品卡图片也改 eager。
- 不要再加 content-visibility / 懒加载 / 滚动触发动画（用户要一次加载完）。

## 18. v2.0 本地阅读（2026-12-18，用户：一开就加载完除 Live2D 外的所有页面，Live2D 延迟加载）
- `sample-v3/sw.js`：pager.js 在 load + 空闲后注册。install 时抓四个页面 HTML，解析 src/href/data-src/poster/url()，再解析 CSS url() 和数据文件里的 image/icon 路径，全部存入 `he-tw-v1`。
- 跳过：/api、/admin、/sw.js、assets/nikke/c472/、spine-player.min.js（Live2D/Spine 按需加载）；Range 请求不拦截（视频）。
- 策略：数据 js 网络优先（2 秒超时回落本地）；其余本地优先 + 后台更新。改 VERSION 可强制换新。
- 测过：首访后缓存 28 个文件，断网四页都 200、无坏图。没有用 speculation rules prerender（会提前执行 pager 的回到底部逻辑）。
- v2.1：名片图片之前在窗口高度 <760px 时被隐藏（笔记本 / 缩放 125% 常见），改为始终显示：图片高 clamp(112px,24vh,240px)，矮屏收紧目录，侧栏超出可单独滚动。

## 19. v2.1 单页（2026-12-18，用户：删掉四个路由，像 novai.top 一样；loading 预加载；胶囊红线）
- 原多页备份：/workspace/work/removed/mpa/（不在仓库）。
- `index.html`：四个 `<main data-view="home|gallery|works|links">`，非当前的加 `hidden`；`<head>` 后的内联脚本按 #hash 先设好 body class（避免闪首页）；`window.HK_BASE = ''`。
- `assets/app.js`（替代 pager.js）：切换栏目（body class：home=is-paged is-home，gallery=is-paged is-interests，works=is-paged is-works，links=is-contact；`body.dataset.page`）、pushState #hash、popstate、到顶 / 底蓄力翻栏目、开场 loading（Image + decode，跳过 nikke/c472）、注册 sw.js。派发 `hk:view`（detail {view, dir}）和 `hk:nav`。
- 各脚本适配：works.js 只在 page=works 时拦滚轮、`hk:view` dir<0 停最后一个；interests.js 离开栏目收起详情、返回写 #gallery；contact.js 资源前缀 HK_BASE、目录不再改 hash；leibox.js 监听 `hk:nav` 移动胶囊。
- `assets/app.css`：隐藏非当前栏目、切换滑入动画、loading 期间暂停入场动画。
- 胶囊红色刻度改画在当前链接上（leibox.css v1.2），胶囊滑走时不消失。
- 测过：只有 1 次文档请求；boot 后切栏目 0 个新请求；#links 直达、旧 /works/ 跳转、浏览器后退、折木详情进出、作品翻页与边缘切换、离线刷新都正常。

## 20. v2.2 设置页预存（2026-12-18，用户：管理员页面也要预存储）
- sw.js v3：不再跳过 /admin；install 时尝试存 /admin/login/、/admin/、/admin/contact/、icons-lib.json（未登录时后两个会被 302，跳过）。
- app.js：loading 结束后空闲时请求 /api/session，已登录就 postMessage('warm-admin') 让 SW 补存设置页。
- 设置页导航也是本地优先 + 后台更新；Worker 的 302 不会被缓存（opaqueredirect）。未登录打开缓存的设置页 → /api 返回 401 → 页面自己跳到密码页。
- wrangler dev 实测：登录后打开 /admin/contact/ 由 SW 返回，DOMContentLoaded 约 69ms；退出后打开 /admin/ 跳到 /admin/login/?next=%2Fadmin%2F。

## 21. 设备排在工具前面（2026-12-18）
- contact.js v2.5：「设备与工具 / Devices & Tools」卡片，第一个标签是「设备」，后面是工具分组；设置页里「设备」也移到「工具」前面。

## 22. v2.2 手机端红莲改静态分层（2026-12-18）
- 原因：手机上 Spine（引擎 + 骨骼 + 贴图约 4MB + WebGL）加 2.4MB 背景视频太卡，用户实测人物不出现。
- stage.js v2.2：`(pointer: coarse) and (max-width: 1024px)` 时走 lite()：模糊背景封面 + 两层红色花瓣（canvas 30fps）+ 预渲染立绘（c472/lite/stand-1/stand-2/cover/aim.webp，约 1.1MB，先下收刀那张，其余空闲再下）+ 轻微呼吸动画。点人物切收刀/出鞘或掩体/瞄准，「全身 / 战斗」按钮照常可用。不下载 Spine 引擎、骨骼和背景视频。地址加 `?lite` 可在电脑上预览手机版。
- 电脑端不变（仍是 Spine 动态）。
- 立绘由 spine-player 在无头浏览器里按舞台视口渲染透明帧（idle / idle_02 / cover_idle / aim_idle 第 0 帧）后裁切导出。
- stage.css v2.3（注意加 max-width:none，否则全站 img 规则会把背景宽度压回 100%）；sw VERSION v5。

## 23. 移动端优化 v2.3（2026-12-18，assets/mobile.css v1.2 + app.js v1.3）
- 新文件 assets/mobile.css（最后加载，只在 ≤980px / 触屏生效，电脑端不变）。
- 顶栏：手机上品牌·胶囊·齿轮一行（约 62px，原两行 112px）；页面滚动后 body.hk-scrolled → 实色石墨灰底（无毛玻璃）。
- 作品页：≤980px 预览卡片紧跟简介；≤700px 作品页隐藏底部座右铭，翻页短线靠左。
- 联系页：名片改横向小名片放在标题区与正文之间（.ab-main display:contents 参与排序）；目录改一行可横滑的圆角标签；经历无图时改紧凑条。「悄悄话」灰条是有意的，点一下显示。
- 点击区：导航、齿轮、品牌用透明伪元素撑到 ≥44px；小标签字号 ≥11px。
- 触屏（app.js v1.4，取代 v1.3 的「下一栏」按钮，用户不喜欢）：在栏目顶 / 底「再拉一下」切栏目。拖动时当前栏目跟手位移，屏幕边缘推出 .pg-peek 预告条（编号 + 下一栏标题 + 红色进度线），拉过约 1/6 屏显示「松手进入」，松手切换，不够弹回。首页 / 作品页本身一屏，直接上滑；长页面先滑到底再新起一次上滑；作品页先翻完作品。监听全是被动的；html/body overscroll-behavior-y: none 关掉浏览器回弹。首页 / 作品页高度改 100dvh，修复 iOS 地址栏收起后首页下方露出空白。
- 安全区：viewport-fit=cover + env(safe-area-inset-*)；高度用 svh。
- 首页人物：原图比例与手机屏幕几乎一致，脸靠左是原画构图，未改。
- 测试：/workspace/work/shots.py（390 / 360 / 768 截图 + 点击区 / 小字统计）、mobint.py（交互）。sw VERSION v6。

## 24. 手机加载 v2.5（2026-12-18，sw v8 + app.js v1.5）
- sw.js：页面本身改为「先要最新（3 秒超时）再用本地」，更新后第一次打开就是新版；安装时其它文件走 HTTP 缓存（cache: 'default'），不再把刚下载的图片再下一遍；后台更新失败时再请求一次，不直接返回错误。
- app.js：图片加载失败自动重试两次（1.2s / 2.4s，加 ?r=）；开场 loading 最长 8 秒（原 12 秒），没下完的继续后台下。
- 线上实测（美国节点）：首屏全部资源约 0.8MB / 27 个请求，均 200。用户在国内，Cloudflare 免费版在大陆常绕路美国，慢和偶发失败主要来自线路；根治需国内 CDN（要 ICP 备案）。

## 25. 经历图片 / 校徽 / 名片 banner v2.6（2026-12-19，contact.js v2.6、contact.css v2.8、mobile.css v1.4、sw v9）
- 数据：education[i] 新增 `crop {z 1–4, x 0–100, y 0–100}`（图片显示范围）和 `crest`（校徽 / 公司 logo，设置页转成透明 PNG，最长边 256）；profile 新增 `cardEdu`（名片显示哪段经历的序号，-1 不显示）和 `bannerCrop`。Worker 与 本地后台.py 都已校验。
- 显示：图片用 object-fit:cover + object-position x% y% + transform scale(z)（origin 同 x/y）。经历文字移到左上角，渐变改为从上往下；校徽在右上角（灰阶 + 阴影，悬停恢复彩色；手机无图紧凑条里缩小居中）。名片 banner 在座右铭上面：选中经历的背景图 + 校徽 + 名字 + 备注。
- 设置页：经历每行「上传配图 / + 校徽 / 显示范围」；「显示范围」弹窗：上方效果预览，下方整张图 + 红框（点 / 拖选位置），滑块或滚轮缩放。资料页底部「名片 banner」下拉选择 + 「banner 显示范围」。
- v2.7（同日修改，contact.js v2.7、contact.css v2.9、sw v10）：名片 banner 改为只显示校徽 + 校名（不做卡片、无背景图），校徽一律保留原色；时间含「至今」的那段经历背景图默认彩色（`.is-now`）；设置页显示范围预览改为彩色，去掉「banner 显示范围」按钮（bannerCrop 字段保留不用）。

## 26. 状态跟随课表（2026-12-19，class-status.js v1.0、sw v11）
- 设置页「资料 → 课表网址」（profile.classUrl，必须 https）。填了以后 assets/class-status.js 读 `课表网址/api/timetable`（课表站已开 CORS *，不用给课表站加路由），按北京时间每 30 秒算一次，10 分钟重新拉课表。
- 规则：周六日 →「周末休息中 · 放假」；不在任何学期周次内（开学日期 startDate + 最大周数）→「假期中 · 放假」；当天课程按 day / period / weeks 过滤，节次时间与课表站一致（08:00-09:40、10:00-11:40、13:20-15:00、15:20-17:00、18:00-19:40、19:50-20:35）。上课中显示课名和下课时间；课间显示下节；上完 / 没课分别提示。
- 显示在红点那行（后面接原「状态」的后半句）和「关于」里的「现在」小卡片；上课中红点闪烁，其它灰点。读不到课表就保持原状态文字。不显示教室和老师。
- v1.2（同日改，class-status.js v1.2、contact.js v2.9、sw v13）：用户要求课表写死。课程（课名 / 星期 / 大节 / 周次）和节次时间写在 class-status.js 的 TERMS / PERIODS，第一大节改为 06:30 开始（其它不变）；每周有哪些课按 weeks 字段区分。周数：页面打开时读课表网站 /api/timetable 的 startDate（每小时再同步一次），读不到用写死的 startDate。设置页「课表网址」字段已去掉（worker / 本地后台 仍兼容 classUrl，不再使用）。
- v1.4（同日改，class-status.js v1.4、sw v15）：课程和开学日期改回从课表站读（换学期自动跟上），节次时间仍写死（第一大节 06:30）。本地 localStorage「hk-class-tt」只存一份 {text, terms}：打开页面先用它立刻显示；随后拉 /api/timetable（no-store，约 2KB），内容和本地一样就不动，不一样就整份替换。课表站没有 ETag，所以「检查」本身要下载这 2KB；若要不变时零下载，需给课表站加 ETag / 版本号。每小时或页面重新可见且超过 10 分钟时再检查。
- class-status.js v1.5（sw v16）：检查课表改用 cache:'no-cache'，配合课表站新加的 ETag，课表没变时只拿 304。课表站安全版另外交付（timetable-secure.zip：Worker 写操作验 Secret 密码 + /api/verify + 限流 + ETag；admin.html 去掉硬编码密码）。
- class-status.js v1.6（sw v17）：状态只显示三个字：上课中 / 已下课（课间、上完、当天没课）/ 放假中（周末、学期外），不再接「状态」原文。
- contact.css v3.1（sw v18）：上课中红点闪烁 + 红字；已下课绿点绿字；放假中灰蓝点灰蓝字。
- class-status.js v1.8 + contact.css v3.2（sw v20）：新增「备考中 / 考试中」（琥珀色，考试中闪烁）。设置页新增「考试」一节（exams[]：date / start / end / name，Worker 与本地后台都校验格式，科目不显示）。规则：考试时间段内「考试中」；结课（最后一节课上完）后到最后一门考完之间不在考试时都「备考中」（含周末），考完「放假中」。没填考试时间时：结课周剩余「备考中」，结课后下一周工作日估算为「考试中」，周末「放假中」。
- 设置页（sw v21）：「考试」并入「资料/考试」页底部（导航不再单列），网站前台不变。
- class-status.js v1.9（sw v22）：考试时显示「考试中 · 科目」（科目留空只显示考试中）；设置页考试的日期 / 时间改为选择器（input date / time，5 分钟步进）。

## 27. 兴趣 03 古拉 · Gawr（2026-12-19，interests.js v2.1、interests.css v2.2、app.js v1.6、sw v23）
- 封面 `assets/interests/gura.webp`（用户给的半黑半白头像）；详情用海边全身图拆层：`gura-sea.webp`（AI 抹掉人物补出的海滩）+ `gura-sea-cutout.webp`（isnet-anime 抠图，与背景同尺寸 831×1248 对齐）。
- interests.js 的分层场景改成 `makeScene(id, root, opt)`，折木和古拉共用；古拉的粒子是往上飘的空心气泡 + 水面闪光点；`.ix-scene--sea` 管阳光、虚化程度和取景（object-position 50% 6%，桌面从头到膝）。
- 加新角色：index.html 加卡片 + `.ix-bio` + `.ix-panel`，interests.js 的 NAMES / SCENE_OPT 加一项，app.js 的 HASH 加 `#id`。
- 版权：角色属 COVER Corp.（hololive），仅个人非商用展示。
- v2.3 补充：用户要电脑端看到整片海。背景换成 AI 重画的横幅海滩，Real-ESRGAN anime 6B 放大到 2624×1632；人物从原图 ×4 超分后缩到同画布（高 1436px，脚踩沙滩），两张同尺寸对齐，object-position 50% 50%；背景虚化降到 1.5px。interests.css v2.3、sw v24。
- v2.3 再补：index.html 内联首屏脚本的 hash 表加 gura（直接打开 /#gura 进详情）；sw v25。


## 28. 第五栏「导航」· 终端风（2026-12-19，nav.js v1.0、nav.css v1.0、app.js v1.7、mobile.css v1.5、sw v26）
- 顺序：介绍 / 兴趣 / 作品 / **导航(#nav)** / 联系；顶栏计数改为 `0x / 05`（app.js 用 VIEWS.length），联系页 eyebrow 改 `05 — CONTACT`。body 类 `is-navp`（不是 is-paged，页面可正常滚动）。
- 结构：`index.html` 的 `main[data-view="nav"]#nav-main` → `.nv-win` 终端窗口：头部（圆形头像 = assets/character.webp 黑白裁头 + 时钟 + 天气 | 正在听卡片）/ 主体（`status ./links` 链接列表带 30 天运行条和延迟 | `fortune | gurasay` 每日一言 + 像素古拉 assets/nav/gura.png + 命令行 + 快捷按钮）/ vim 状态栏。
- 数据：`assets/nav-data.json` → `nav-data.js`（window.NAV_DATA：listenbrainz、since、groups[{name, items[{name,desc,url,check}]}]）。设置页 `/admin/nav/`（三个后台页面顶部 Tab 互通）。线上存 KV `data:nav` / `js:nav`，Worker 输出 `/assets/nav-data.js`（run_worker_first 已加）。地址留空的链接线上隐藏、本机显示「未设置地址」。
- 天气：浏览器 JSONP 调网易 `ipservice.ws.126.net/locate/api/getLocByIp?callback=`（国内优先；返回 areaLat/areaLng/city）→ 失败用 `ipinfo.io/json` → Open-Meteo current。sessionStorage `hk-wx` 缓存 30 分钟。注意：网易 JSONP 是唯一加载的外站脚本（用户要求）。
- 正在听：Worker `/api/nowplaying` 代理 ListenBrainz（`/1/user/{u}/playing-now` + `/listens?count=3`），边缘缓存 20 秒；封面 coverartarchive.org。Last.fm 不用（2026-12 起 API 需 Pro）。没填用户名时显示「还没连接」。
- 运行情况：Worker `scheduled()` 每 30 分钟 GET 每个勾了「检测」的链接（8 秒超时；<400 或 401/403/405/429 算在线），KV `status` 按天存 [成功, 总数]，保留 30 天；`/api/status` 公开读取（max-age 60）。「本站已运行 N 天」用 nav-data 的 since。
- 一言：v1.hitokoto.cn（c=d/i/k，≤30 字），localStorage `hk-quote` 每天一句；点古拉或 `fortune` 换一句。失败用内置几句。
- 命令：cd/open 名字、ls、help、whoami、fortune、weather、date、clear、gura（古拉跳一下说 a.）、sudo、exit、rm；也可直接输入链接名。Tab 补全（灰色提示），`/` 聚焦输入框，↑↓/j/k 选链接，1–9 直接打开。输入时状态栏显示 INSERT。
- 本地后台：`/api/nav` 读写；`/api/status` 返回 {}、`/api/nowplaying` 返回未连接（本地没有定时任务）。
- 手机（mobile.css v1.5）：单列，链接行加高、隐藏运行条（≤560 也隐藏说明），古拉放到引言右侧，输入框 16px 防 iOS 放大。
- 版权：古拉像素画为同人二创（按用户提供的 Q 版图转像素），页面底部注明 COVER / hololive。
- v7.3.1：/api/status 边缘缓存 5 分钟、/api/nowplaying 先查缓存再读 KV（省 KV 读取）。
- v7.4（2026-12-19）：栏目顺序改为 介绍 / 导航 / 兴趣 / 作品 / 联系（app.js v1.8 VIEWS；首页「下滑 · 导航」；兴趣 eyebrow 03、作品 04；sw v27）。
- v7.5（2026-12-19，nav.js v1.1、nav.css v1.1、sw v28）：正在听加 Spotify 实时来源。nav-data 新字段 `spotifyUid`（只存 KV / nav-data.json，生成公开 nav-data.js 时去掉）。Worker `fromSpotifyCard()` 读 `spotify-github-profile.kittinanx.com/api/view?theme=apple&cover_image=true&uid=`（apple 主题带进度），解析 song-title / song-artist / 「Now playing」/ slider-content 两个时间 → pos、dur；封面 base64 存 caches.default（1 天），返回 `/api/cover/<16位hash>`。返回 `Error: Invalid…` = 授权过期 → `expired:true`。ListenBrainz 同时查，用于兜底和「最近」两首。/api/nowplaying 边缘缓存 5 秒；前端 Spotify 播放中 10 秒轮询、其它 30 秒，进度条本地每秒走，一首放完 1.5 秒后立即再查。
- v7.6（2026-12-19，nav.js v1.2、nav.css v1.3、mobile.css v1.6、sw v29）：导航页加搜索框 `#nv-search`（谷歌/必应/百度，图标为 Iconify simple-icons:google、mdi:microsoft-bing、simple-icons:baidu 内联 SVG；localStorage `hk-engine` 记住；Tab 轮换；命令 g/bing/bd 关键词；按 s 聚焦）。电脑（≥981 宽且 ≥700 高）导航页整屏不滚动（body.is-navp overflow hidden，底栏固定），≤860 高时自动收紧间距；手机仍可滚动。
- v7.7（2026-12-19，nav.js v1.3、nav.css v1.5、sw v30）：一屏模式不再要求窗口 ≥700 高（Chrome 有书签栏时窗口更矮，之前会出现滚动）；.nv-win flex:none，nav.js fit() 在窗口放不下时给 .nv-win 设 zoom 等比缩小（最小 0.6），resize / 一言 / 正在听更新后重算。
- v7.8（2026-12-19，nav.js v1.4、sw v31）：一言秒出——先显示 localStorage 里上次那句（没有就显示内置句子），后台再取今天的；同时预取下一句存 `hk-quote-next`，点古拉 / fortune 直接换；任何栏目打开时就开始取（不再等 4 秒）；head 加 preconnect v1.hitokoto.cn；超时 3.5 秒。
- v7.9（2026-12-19，nav.js v1.5、nav.css v1.6、mobile.css v1.7、sw v32）：播放进度从播放卡片移到终端底部状态栏——`#nv-prog` 状态栏顶边 1px 红线（宽度=进度，1 秒线性过渡），右下角 `#nv-pct`「♪ 42%」（vim 风），鼠标放状态栏上 title 显示 1:30 / 3:33；不在播放时隐藏。
- v8.0（2026-12-19，nav.js v1.6、nav.css v1.7、sw v33）：命令输出固定两行高（最近的命令 + 结果，超长省略号、title 看全文），一言 / 正在听等内容变化不再重算缩放，只在窗口大小变化时重算；一言 2 行截断 + 固定最小高，播放卡片「最近」固定两行高；古拉 128px（矮屏 100px）。
- v8.1（2026-12-19，nav.js v1.7、sw v34）：省请求——前端正在播放时按「剩余时长+2.5 秒」安排下次查询（5–60 秒），不播放 2 分钟一次，页面不可见完全不查；Worker /api/nowplaying 边缘缓存 10 秒，ListenBrainz 结果单独缓存 2 分钟，导航数据在 Worker 内存缓存 60 秒（后台保存清空）。
- v8.2（2026-12-19，nav.js v1.8、sw v35）：一言不再联网——assets/nav/quotes.js（window.NAV_QUOTES，来自 sentences-bundle.hitokoto.cn 的 d/i/k 类 ≤30 字，2307 句，约 200KB / gzip 89KB，格式 [句子, 出处, 作者]）。每天按日期固定一句（所有人相同），点古拉 / fortune 随机换；去掉 v1.hitokoto.cn 请求和 preconnect。更新语句库：重新下载 bundle 生成 quotes.js 即可。
- v8.3（2026-12-19，nav.js v1.9、nav.css v1.8、sw v36）：识别暂停。spotify-github-profile 暂停时仍显示 Now playing（它不读 is_playing），Worker 记住上次的 {track, pos, at}（caches.default np-prev）：同一首、隔 ≥8 秒进度没变 → `playing:false, paused:true`。前端显示「已暂停」、均衡器停、状态栏「❚❚ 42%」进度停住，暂停中 60 秒查一次。
- v8.4（2026-12-19，nav.js v2.0、sw v37）：正在听轮询改为 播放中 20 秒（快放完提前到结束后 1.5 秒）/ 暂停 30 秒 / 空闲 90 秒；切回页面、窗口获得焦点、鼠标移到播放卡片时，距上次超过 5–8 秒就立即刷新。Worker 边缘缓存仍 10 秒，上游每个机房最多 6 次/分钟。

## 29. 第三栏「博客」（2026-12-20，Home-v8.5：blog.js/blog.css/blog-post.js v1.0、app.js v1.9、nav.js v2.1、mobile.css v1.8、sw v38）
- 顺序：介绍 / 导航 / **博客** / 兴趣 / 作品 / 联系（共 06 栏，eyebrow 改为 03 BLOG、04 兴趣、05 作品、06 联系）。点顶栏「博客」= 本页切换到 #blog；点文章 = **整页跳转** /blog/文章名/（不是分屏）。
- 栏目页（index.html `main[data-view=blog]`，assets/blog.js 渲染）：左边最新一篇大图（压暗，悬停恢复彩色），右边年 / 月时间轴（最新一篇红点）；分类按钮（来自文章 category）+ 搜索（`/` 聚焦）；默认显示最近两年，更早的点按钮展开。没有封面的文章显示分类色块 + 标题首字。
- 文章页（scripts/build-blog.mjs 生成的静态 HTML）：大图标题（220–280px，压暗渐变）、左侧目录 + 阅读进度线（顶部也有 2px 红线）、正文黑体 / 标题衬线、首段导语、引用、代码块（复制按钮）、图片说明、表格、脚注、标签、上一篇 / 下一篇。手机：目录收成可展开的一行。
- 数据：`content/posts/*.md`（front matter：title / date / category / tags / cover / summary / draft；文件名 `日期-英文名.md` → 地址 `/blog/英文名/`）。`node scripts/build-blog.mjs` 生成 `sample-v3/blog/`、`assets/blog-data.js`，并自动改 index.html 里 `blog-data.js?v=` 版本号。wrangler.jsonc `build.command` 让部署（Workers Builds）和 `wrangler dev` 自动先生成。**改了文章本地预览前要先跑一次脚本**。
- 访客看文章不经过 Worker、不读 KV；sw 不预存文章正文（只预存栏目页和封面图），打开过的文章会被缓存。blog-data.js 与其它数据一样网络优先。
- 导航页 blog 链接默认 `/#blog`、`check:false`；nav.js v2.1：站内地址（/#xxx）本页切换，不开新窗口。线上 KV 里的导航数据若还是空地址，需在 /admin/nav/ 填 `/#blog`。
- 窄屏顶栏 6 个栏目：mobile.css 加 nowrap + ≤430px 收紧间距（390 宽一行放下）。
- 示例文章 6 篇（标了「示例文章」），封面借用兴趣页图片。下一步：后台 /admin/blog/ 写作 + 发布到 GitHub（GITHUB_TOKEN Secret，草稿存 KV）。

## 30. 文章页改版 + 博客后台（2026-12-20，Home-v8.6：blog-md.js v1.0、build-blog.mjs v1.1、blog.css/blog-post.js v1.2、mobile.css v1.9、worker/blog.js v1.0、admin/blog/、sw v39）
- 文章页（参照用户截图）：正文在左、右侧 TABLE OF CONTENTS；屏幕里正在显示的几节整块浅色高亮，**红线按屏幕实际显示范围精确对准**（第一节只露出一半，红线就从该项一半开始，blog-post.js 计算）；标题加粗，悬停出现红色 #；站外链接带 ↗；链接卡片；行内代码胶囊；右下角进度球（红色进度环 + 百分比，悬停 ↑，点击回顶部，滚动 200px 后出现）；去掉顶部红线。
- 大图：高度 clamp(320px, 52vh, 520px)，少压暗，只在底部渐变；可用 front matter `cover_pos: "50% 30%"` 指定显示中心（后台点封面图选）。署名 He-TW（build-blog.mjs 的 AUTHOR）。AI 摘要：front matter `ai_summary` / `ai_model`，显示在正文最前。
- Markdown 转换抽成 `assets/blog-md.js`（UMD），生成脚本和后台预览共用，预览 = 线上。新语法：单独一行 `@[card](https://… "标题 | 描述")` 或单独一行网址 = 链接卡片。
- 后台 `/admin/blog/`（四个后台 Tab 都加了「博客」）：左侧草稿 / 已发布列表；标题、英文地址、日期、分类、标签、简介、封面（上传 + 点选中心）、AI 摘要（「✦ 生成」）；Markdown 编辑 + 实时预览（iframe，用线上 css）；工具栏 H2/H3/粗体/斜体/代码/链接/卡片（自动读网页标题简介）/图片（压缩 webp 上传，支持粘贴、拖拽）/引用/列表/代码块/脚注/分隔线；保存草稿（Ctrl+S）、发布 / 更新、删除草稿、下线文章。
- Worker：`/api/blog/*`（worker/blog.js，需登录，POST 校验同源）：config / posts（部署出来的 blog-data.js + 仓库目录，找出「部署中」）/ post / publish（GitHub Contents API 提交；改英文地址会删旧文件）/ delete / image / drafts / draft / draft-delete（KV `blogdraft:`）/ summary（通用 AI 接口：AI_URL / AI_MODEL / AI_API_KEY / AI_FORMAT / AI_LABEL，OpenAI 或 Anthropic 格式，兼容只返回 SSE 的接口）/ meta（读网页 og 信息）。环境变量见 Deploys.md §3。
- 本地后台.py 同样实现 /api/blog/*（直接读写 content/posts/、.blog-drafts/，发布后运行 node 生成）。
- 已测：本地后台新建 → 存草稿 → 发布 → 生成页面（测试文章已删除还原）；worker/blog.js 用模拟 KV / GitHub 测了 config、posts、draft、publish（中文 UTF-8 往返）、image。真实 GitHub / OpenRouter 需用户配置 Token 后实测。
- 2026-12-20 补充（用户要求）：删掉专门连 OpenRouter 的代码，AI 改成通用配置。本地后台读 `ai.local.json`（模板 ai.local.example.json，gitignore；url 可只写 http://127.0.0.1:端口，model 留空自动取 /v1/models 第一个，本机地址绕过系统代理）。用户本机有 WorkBuddy 接口在 7863 端口，模板默认就是它。线上后台连不到本机。
- 2026-12-20 v8.8：后台 AI 摘要加「本机接口」（默认）：浏览器直接 fetch `http://127.0.0.1:7863/v1`（用户本机 WorkBuddy 的 OpenAI 兼容接口），⟳ 读 /models 自由选模型，设置（地址 / Key / 模型 / 来源）存 localStorage `hk-blog-ai`，下次沿用；「服务器」选项仅在 Worker 配了 AI_URL 或本地有 ai.local.json 时出现。跨域不通时用 `sample-v3/本机AI转发.py/.bat`（7864 → 7863，加 CORS + Access-Control-Allow-Private-Network，ALLOW 白名单含 https://0d000721.loc.cc、127.0.0.1:8001/8787；.assetsignore 已排除）。已用假接口测：无 CORS 提示 → 转发后读到 3 个模型 → 生成 → 刷新后设置保留。

## 31. 封面图床链接 + 本地自动 push + 博客 MCP（2026-12-20，Home-v8.9：worker/mcp.js v1.0、sw v42）
- 后台封面：除了上传，可粘贴图床链接（cover 存完整 https 地址，生成页面原样使用）；工具栏加「图链」插入外链图片。
- 本地后台发布 / 删除后自动 `git add -A -- content/posts/… && git commit && git push`（失败会 pull --rebase --autostash 再推一次），用电脑上 git 的登录，不需要 Token；结果在后台状态栏显示。
- build-blog.mjs v1.2 不再改 index.html（blog-data.js 改为 _headers no-cache、index 引用不带 ?v）；.gitignore 加 sample-v3/blog/、sample-v3/assets/blog-data.js（部署时 wrangler build 生成）。
- `/mcp`（worker/mcp.js）：MCP Streamable HTTP，仅 POST + JSON 回复；Bearer MCP_TOKEN（Secret，未设置则 503）；工具 blog_guide / list_posts / read_post / read_draft / save_draft / publish_draft / delete_draft，内部直接调用 worker/blog.js 的 blogApi（与后台一致）。wrangler.jsonc：run_worker_first 加 "/mcp"，加 "keep_vars": true（控制台填的文本变量部署时不被清）。
- 已测：esbuild 打包 worker（blog-md.js UMD 被正确引入）；MCP initialize / 401 / 通知 202 / tools/list / save_draft → read_draft → list_posts → publish_draft（模拟 KV + GitHub）；本地后台在临时 git 仓库发布 → 远端收到提交。

## 32. 博客文章预存 + 线上接口没响应提示（2026-12-20，Home-v9.0，sw v43，build-blog v1.3）
- build-blog.mjs 给每篇加页面指纹 `h`（生成的 HTML 的 sha1 前 8 位）。
- sw.js：安装时和每次拿到新 blog-data.js 时调用 warmBlog()：把所有 /blog/<slug>/ 页面、封面、页面里的 /assets 与 /blog/img 文件存进缓存；记录在缓存键 /__blog-index（slug→h），h 变了才重新下载那一篇，下线的文章删除。文章页导航 = 本地优先 + 后台更新。已测：首页打开后 1 秒内 6 篇全部预存，断网点文章 0.06 秒打开。
- 后台四个页面：在线上（非 127.0.0.1 / localhost）读不到 /api 时，不再提示「用本地后台打开」，改为说明 Worker 没运行（检查是否部署成 Pages、看部署日志）。
- 2026-12-20 14:25 检查线上：sw v42 已上线，但 /api/*、/mcp、POST /api/login 全部 404 空响应、/admin/ 不跳登录 → 只部署了静态文件，Worker 没运行。
- 2026-12-20 14:33 部署报错：KV he-tw-home-content 已存在未绑定 → wrangler.jsonc 写入 id ed63de85583b4cf49d8209b84085378e（用户此前不想写 id，已说明 ID 非机密）。

## 33. 删除后台 AI 生成（2026-12-20，Home-v9.2，sw v44）
- 用户：接了 MCP 后 AI 能自己填摘要，后台的 AI 生成没用了 → 删掉。后台 AI 摘要只剩文本框（手写 / MCP 填）；删了本机接口、模型选择、localStorage hk-blog-ai、/api/blog/summary、Worker AI_* 变量、本地后台 ai.local.json、本机AI转发.py/.bat。
- MCP save_draft 新增 ai_model；blog_guide 要求每篇填 ai_summary + ai_model。文章页 AI 摘要显示不变。

## 34. 图片大小 / HTML 子集 / 预览不跳（2026-12-20，Home-v9.3，blog-md v1.2、blog.css v1.3、sw v45）
- 图片语法：`![说明|40%|right](地址 "说明")`（宽度 300 或 40%，对齐 left/center/right，也认 左/中/右）→ figure.bp-fig-left/right + img style width。行内图片同样支持宽度。
- 安全 HTML 子集（GitHub README 写法）：div/p/span/img/br/center/sub/sup/kbd/details/summary/b/i/u/s/small/mark/a/figure/figcaption；属性只留 align、width/height（数字或%）、img src（http(s) / / / img/）、a href（http(s) / # mailto，外链加 target）、alt/title、details open；其它标签原样转义，script/on* 全去掉。以 <div|p|center|details|summary|figure|img 开头的段落按 HTML 块处理（包在 .bp-html 里，里面 Markdown 照常）。
- 后台「图片链接」对话框：链接、说明、宽度滑块（0=原始，5% 步进）、对齐分段按钮、实时预览；光标在已有图片行时点它 = 修改该行。
- 预览：iframe 只建一次，之后按顶层节点比对只替换变了的块（不再 srcdoc 整页重载），滚动位置不动、图片不重载。用户要求预览不要自动滚动、自己浏览。

## 35. 从 Rin 博客迁移（2026-12-20，Home-v9.4，sw v46）
- 用户旧博客 rin.hetw24.dpdns.org（openRin/Rin，后台没有备份导出）。用公开接口 /api/feed?page=1（列表）+ /api/feed/<id>（content 为 Markdown）抓取 7 篇公开文章：cf、tool、openlist、nezha、xserver、game、spotify。
- 转换：文件名 日期-alias.md；category 统一「折腾」，tags = Rin 的 hashtags，summary 保留；正文第一张图（Rin 头图）→ cover；cf-rin.hetw24.dpdns.org/api/blob 图片下载转 webp（最长边 2000）存 content/posts/img/rin-<slug>-<hash>.webp；去掉与标题重复的开头 # 标题；外部图床（g.blfrp.cn）链接保留。
- 删除 6 篇示例文章 + desk-example.webp（备份在 /workspace/work/removed/sample-posts/）。用户仓库里若已有这 6 个文件需手动删。

## 36. 博客后台一屏 + 草稿目录 + 本地自动拉取（2026-12-20，Home-v9.5，sw v47，blog.js v1.2）
- 后台电脑端（≥981px）整页一屏不滚动：侧栏 / 正文 / 预览各自内部滚动；工具栏「收起信息」折叠上方文章信息（localStorage hk-blog-fold；没选过时窗口高 < 820 默认收起）。
- 草稿列表不再用 KV list()（最终一致，删光后约 60 秒内还显示旧草稿），改为目录键 blogdrafts-index（缺失时从 list 重建）；保存 / 删除 / 发布时同步更新。点到已不存在的草稿会从列表移除。
- 本地后台启动时 `git pull --ff-only --autostash`（--no-pull 可跳过），把线上后台发布的提交拉下来，GitHub Desktop 不再显示落后。

## 37. 博客栏目一屏 + MCP 改原文不新增草稿（2026-12-20，Home-v9.6，blog.css v1.4、app.js v2.0、sw v48）
- 用户说的「一页」是前台 #blog 栏目：电脑端（≥981px）body.is-blog 一屏不滚动（同导航页做法），时间轴 #bl-tl 内部滚动（底部渐隐），大图高度 clamp(160px, 100svh-520px, 360px)。
- app.js v2.0 innerScroll()：滚轮落在还能继续滚的内部区域时不蓄力切栏目；滚到头后再来一下才切。
- MCP save_draft：新增 file 参数（改已发布文章 → 复用该文件已有的「修改中」草稿，否则以线上原文为底新建），字段都可省略（保留原值）；没传 id/file 但标题或 slug 与已发布文章相同 → 自动当作修改那篇。已测：两次修改同一篇只有 1 份草稿，发布带 sha 覆盖原文件。

## 38. 时间轴联动（2026-12-20，Home-v9.7，blog.js v1.1、sw v49）
- 电脑端时间轴内部滚动时，用一条随滚动进度从顶部移到底部的「阅读线」选出最近的一篇：左边大图 / 标题 / 简介换成这篇，红点（.bl-e.is-on）和年份高亮跟着走；回到顶部 = 最新一篇（标「最新 ·」）。筛选 / 搜索后从第一篇开始。手机端时间轴不内滚，不联动。

## 39. 一起发布 + 封面显示范围（2026-12-20，Home-v9.8，blog.js(worker) v1.3、前台 blog.js v1.2、blog.css v1.5、sw v50）
- 用户要求：新文章和修改都先存草稿，再一起发布，减少提交 / 部署次数。后台侧栏草稿前有勾选框（默认全选，取消的记在 localStorage hk-blog-skip），「一起发布勾选的 N 篇」→ /api/blog/publish-batch：Git Data API 一次提交（blobs→tree→commit→PATCH ref），改名会删旧文件；跳过缺标题 / 日期 / 英文地址 / 正文的草稿并说明原因。编辑区按钮：保存草稿（主按钮）/ 只发布这篇（也是一次提交）。
- 线上上传图片改存 KV（blogimg:<名>，90 天过期），发布引用它的文章时一起提交，之后删 KV；预览走 /api/blog/img?name=（KV 没有就 302 到 GitHub raw）。本地后台 publish-batch：写文件、生成一次、git 提交 / 推送一次。
- MCP 新增 publish_drafts（ids 可省 = 全部）。
- 封面「显示范围」对话框：21:9 大图 + 16:9 小图实时预览，拖动选位置、滚轮 / 滑块放大 100–300%（裁白边），存 cover_pos + cover_zoom；文章页大图、列表大图和时间轴缩略图都按 object-position + scale(transform-origin 同点) 显示（列表图片外包 .bl-cw 裁切）。
- 已测：mock GitHub 下 3 份草稿一起发布 = 1 次 commit（含待提交图片），跳过没地址的；本地临时仓库一起发布 3 篇 = 1 个提交并推送；裁切后 hero 样式正确。

## 40. 时间轴逐篇切换 + 后台改回整页滚动（2026-12-20，Home-v9.9，blog.js v1.3、app.js v2.1、blog.css v1.6、sw v51）
- 时间轴（电脑端）不显示滚动条（overflow hidden），滚轮一次只换一篇：blog.js 拦截 #bl-tl 的 wheel，换篇后等滚轮停 160ms 才接受下一次（触控板惯性只算一次），把当前篇平滑滚到中间；blog.js 用 data-up/down 标出能否继续换，app.js innerScroll 读这两个标记，到第一 / 最后一篇再滚才切栏目。注意 ents() 只排除 .bl-yr[hidden]（栏目 main 初始 hidden）。
- 后台：用户先说改回整页滚动，随后又说「后台不用改了」→ 保持 §36 的一屏布局 +「收起信息」（窗口矮时默认收起，点「展开信息」能看到 AI 摘要等）。

## 41. MCP 一次存多篇（2026-12-20，Home-v10.0）
- 新工具 save_drafts（posts 数组，每项同 save_draft，最多 30 篇）→ 再 publish_drafts 一起发布（一次提交）。草稿 id 加随机尾巴（Worker 与本地后台），一次存多篇不会撞 id 互相覆盖。

## 42. MCP：短 slug、可改分类、发布后草稿消失（2026-12-20，Home-v10.1）
- save_draft 新文章 slug 一律经 shortSlug()：取英文单词拼接 ≤20 字符；标题全中文且没给 slug → post-月日-两位随机。改已发布文章不动 slug（避免改网址）。描述里要求 AI 起 1～3 个英文单词的短 slug。
- category 描述改为可改 / 可新建分类（blog_guide 同步说明）。
- 发布（单篇 / 一起）成功后草稿本来就会删；后台切回页面时自动刷新列表（10 秒内最多一次），打开的草稿已被发布就提示。

## 43. 文章页目录跟随（2026-12-20，Home-v10.2，blog-post.js v1.3、blog.css v1.7、sw v52）
- 目录比屏幕长时（.bp-toc.is-long），每次页面滚动把目录的 scrollTop 设到「红线那段的中点 = 目录可视区中点」，读到哪目录跟到哪；上下边缘渐隐（到顶 / 到底时那一侧不渐隐，.at-mid / .at-end）。用 40 节测试文章验证过，测试文章已删。

## 44. 进度球与返回按钮（2026-12-20，Home-v10.3，blog-post.js v1.4、blog.css v1.8、sw v53）
- 进度：正文底部到达屏幕底部 = 100%，页面滚到最底也强制 100%；读完（≥99.5%）圆环补满、数字换成 ↑（.is-done），点击回顶部。
- 「← 返回博客」点不动：顶栏 .site-header 是 pointer-events:none（只有品牌和胶囊可点），给 .bp-back 加 pointer-events:auto。

## 45. 去掉标签，只留分类（2026-12-20，Home-v10.4，sw v54）
- 用户说标签没用：7 篇文章删掉 tags 行；生成脚本不再输出标签（文章页 .bp-tags、列表 .bl-tag 已删，CSS 一并删）；搜索不再搜标签；后台删「标签」输入框（简介占整行），打开旧文章时丢掉 tags；MCP save_draft 去掉 tags 参数并清掉旧 tags。分类保留。

## 46. 交付包不再带文章（2026-12-20，Home-v10.5）
- 事故：v10.4 包里的 content/posts 是沙箱旧副本（还顺手删了 tags 行），用户上传后覆盖了他在线上刚改的文章。用户要求：以后改博客不要动文章。
- 规则：zip 排除 content/posts/*、sample-v3/blog/*、sample-v3/assets/blog-data.js；不批量改文章文件。旧文章里的 tags 行生成脚本会直接忽略，不用删。
- 恢复方法（给用户）：仓库根目录 `git checkout <上传前的提交> -- content/posts` 再提交推送。

## 47. README 按现在的定位重写（2026-12-20，Home-v10.6）
- 定位：个人主页 · 博客 · 导航；补上导航、博客、MCP、GITHUB_*/MCP_TOKEN/LISTENBRAINZ_USER、build-blog、keep_vars；改正「KV 不写 ID」（v9.1 起写了）；素材表加古拉。只改了 README.md。

## 48. 删掉链接检测 cron；导航链接换装饰；文章上下篇改为从新到旧（2026-12-20，Home-v10.7）
- 用户不需要「站点运行情况」：删 worker scheduled()/checkLinks()/`/api/status`，wrangler.jsonc `triggers.crons: []`（空数组才会删掉线上已有的 cron），本地后台与后台导航页的「检测」勾选、nav-data.json 的 check 字段一并删除。
- 导航链接行（nav.js v2.2 / nav.css v1.9）：原来的状态点 / 30 天条 / 毫秒换成装饰：空心圆点（站内链接实心红）+ 右侧灰色域名列（站内写 `~/本站`，站外 `域名 ↗`，手机隐藏）；底部一行「N 个链接 · 本站已运行 N 天」；标题 `$ ls ./links`。
- 博客列表顺序本来就是从新到旧，不变。文章页上下篇（build-blog.mjs）改成跟列表一致：← 上一篇 = 更新的一篇，下一篇 → = 更早的一篇。
- sw VERSION v56。包里依旧不带文章。

## 49. 导航页改版（2026-12-23，nav.css v1.5 / nav.js v2.7）
- 去掉终端窗口外壳（保留底部状态栏）；背景光跟封面颜色走（nav.js tint()，canvas 16×16 取色，@property --nv-ambc 过渡）；去头像；时钟缩小。
- 自带 JetBrains Mono 400（assets/fonts/，SIL OFL，只含拉丁字符，约 21KB，head 里 preload）。
- 今年进度：12 个月分格 + 还剩 N 天；下个节日：公历固定 + 农历/清明（nav.js 内 2026–2036 预算表，过期后只剩公历节日，需要续表）。
- 一言打字机；播放器：大封面 + 声波纹进度（32 根，按歌名生成，只在播放时用 transform 跳动；手机去掉封面呼吸和古拉浮动）。
- 链接：图标 + 名字/说明两行，统一灰色、选中变红。后台 /admin/nav/ 每个链接可选图标（内置库 + Iconify，和联系页同一套）；Worker cleanNav 把用到的图标统一存成 iconData { body, width, height } 放进公开 nav-data.js；没选就按地址自动配。
- 胶囊样式只保留搜索引擎切换。
