# 提示词（抠图 / 人物 / 红莲）

> 用途：给出「AI 抠图」提示词，并保留折木奉太郎、红莲（弑神）生图提示词；**背景提示词已作废**（v0.6 起背景直接用人物原图模糊）。
> 当前样张 `sample-v2/index.html`：灰色双栏 / 右侧雨 / 空间人物。
> tips：先英文版，模型对中文更敏感时再换中文。生图时指定宽高比，避免文字 / 水印 / UI。

---

## 1. AI 抠图提示词（把人物从原图抠出来 → 透明 PNG）

**使用前提**：把原图作为参考图传给 AI agent，并要求输出透明背景 PNG，人物外轮廓不要裁掉。

**中文（给支持图像编辑 / 抠图的 AI agent）**

```text
把这张图里的角色完整抠出来，输出透明背景 PNG（alpha 透明），只保留人物本身：
- 去掉所有背景：天空、雨、雪点、建筑、地面、光点、边框、文字、水印、原图里的对话框 / UI
- 保留人物完整轮廓：头发、脸、脖颈、衣领、肩膀、手臂、衣服下摆；不要裁到头顶、手、肩膀
- 边缘干净，半透明发丝尽量保留（发丝用半透明 alpha，不要出现明显的白色 / 紫色描边）
- 原图人物的颜色、明暗、比例不要改；不要重绘、不要加细节、不要加描边或阴影
- 只输出 PNG，透明背景；如果做不到透明，输出纯色背景（#FFFFFF 或 #00FF00）并说明，我后期处理
- 人物保持原来的朝向和姿势，占据画面中央，四周留一点边
```

**English（agent-friendly）**

```text
Cut out the character from this image and output a transparent-background PNG (alpha channel). Keep only the character:
- Remove all background: sky, rain, snow dots, buildings, ground, light specks, frame, text, watermarks, any UI or speech bubbles
- Keep the full character silhouette: hair, face, neck, collar, shoulders, arms, clothes; do not crop the top of the head, hands, or shoulders
- Clean edges; keep semi-transparent hair strands where possible; avoid white/purple halos around the silhouette
- Do not change colors, lighting, or proportions; do not redraw, add details, outlines, or shadows
- Output only a PNG with transparent background; if transparency is unsupported, output a flat background (#FFFFFF or #00FF00) and say so
- Keep the original pose and orientation; center the character with a small margin
```

**本地命令行抠图（有 Python + rembg 时）**

```bash
pip install "rembg[cpu]"
rembg i character.jpg character-cutout.png
```

- 需要模型下载，第一次会慢；`rembg` 支持 `--alpha-matting` 提升发丝边缘。
- 抠完后放到 `sample-v2/assets/character-cutout.png`；页面里把 `.character-fg` 换成这张透明 PNG，`.character-bg` 继续用原图模糊。
- 如果 agent 输出纯色底：用「remove background」类工具或在 PS / 在线工具里一键去掉纯色，再导出透明 PNG。

**抠图后怎么用（空间效果）**

```html
<div class="hero-visual">
  <img class="character-bg" src="assets/character.jpg" alt="" aria-hidden="true">
  <img class="character-fg" src="assets/character-cutout.png" alt="人物">
  <div class="rain-layer" aria-hidden="true"></div>
</div>
```

- `.character-bg`：原图模糊 + 去色 + 压暗，铺满整块右面板。
- `.character-fg`：透明抠图放在前面，清晰；指针移动时和背景反向轻微位移。
- 雨只放在右侧；左侧保持灰色文字面板。

---

## 2. 背景（已作废）

> v0.6：**不再写背景提示词，不再生成背景。** 背景使用人物原图 / 原图背景模糊，人物清晰；右侧只保留雨的效果。
>
> 如果「原来那张图」指的是最早那张雨中庭院图，请把原图路径 / 文件给我；我把它作为右侧背景模糊，人物用透明抠图或当前遮罩。

---

## 3. 折木奉太郎立绘（4:5，右侧人物）

> 你发的第二张图已经先放在 `sample-v2` 右侧做示例；如果那张是最终要用的图，可以不用再生成。下面提示词用于想要「折木奉太郎」立绘时。

**中文**

```text
日系动画角色立绘，《冰菓》折木奉太郎，高中男生，深棕色略乱短发，绿色眼睛，深色学生制服，双手插兜，平静、略显懒散、节能的表情，放松站姿，半身或全身，透明背景，低饱和灰蓝调，柔和阴天光，干净线稿，赛璐璐上色，4:5，无文字，无背景，无道具，无水印。
```

**English**

```text
Anime character illustration, Houtarou Oreki from Hyouka, Japanese high school boy, messy dark brown short hair, green eyes, dark school uniform, hands in pockets, calm and slightly lazy expression, relaxed standing pose, half-body or full-body, transparent background, muted gray-blue palette, soft overcast lighting, clean line art, cel shading, 4:5, no text, no background, no props, no watermark.
```

**要点**

- 透明底 PNG 最好；如果模型不支持透明，生成纯浅灰 / 纯白背景后抠图。
- 人物放在画面中间偏右，脚部 / 下摆不要贴边；后续叠在雨景右侧。
- 如果模型不认识角色名：保留「深棕乱发、绿眼、深色学生制服、双手插兜、平静懒散」这些描述即可。
- 立绘不要带文字 / 对话框 / 水印。

---

## 4. 红莲（弑神）封面（4:5，Gallery 静态封面）

> 用途：Live2D 后期接入前的静态封面 / 加载回退图。

**中文**

```text
日系动画角色插画，《胜利女神：NIKKE》红莲（弑神），银白色长发，红色眼睛，黑色与深红为主的和风战斗服，持刀，刀刃有红色光，周围有火星、余烬和黑烟，黑红金配色，暗色背景，肃杀、华丽、动态姿势，半身或全身，4:5，高对比，无文字，无水印。
```

**English**

```text
Anime character illustration, Scarlet: Godslayer from Goddess of Victory: NIKKE, long silver-white hair, red eyes, black and crimson Japanese-inspired combat outfit, holding a katana, red glowing blade, embers and dark smoke, black-crimson-gold palette, dark background, fierce elegant dynamic pose, half-body or full-body, 4:5, high contrast, no text, no watermark.
```

**要点**

- 黑、深红、金为主；可以有一点银白（头发 / 刀光）。
- 背景不要太满；后续要放 Live2D 舞台和文字标签。
- 如果「弑神」的具体造型和描述有出入，按你喜欢的版本生成，我按图适配。

---

## 5. 负面提示词（可选）

```text
background, sky, rain, snow, text, watermark, logo, UI, extra characters, extra limbs, bad hands, distorted face, low quality, oversaturated, neon, cyberpunk, modern city, sunny day, warm beige paper, book, seal, vertical text, halftone, sticker, comic panel, white outline, halo
```

---

## 6. 生成后的交付方式

- 人物抠图：透明 PNG，宽边约 1200–2000px；发我后放 `assets/character-cutout.png`。
- 折木立绘：4:5，透明 PNG 最佳；或纯色背景，我来抠图。
- 红莲封面：4:5，深色背景；用于 Live2D 占位 / 回退。
- 背景：不再生成；用人物原图模糊即可。
- 发我时注明哪张是透明人物、哪张是红莲封面；我会统一压缩，并保留 CSS 回退，避免图片加载失败时页面变空。
