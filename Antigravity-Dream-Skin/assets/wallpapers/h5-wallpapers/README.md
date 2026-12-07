# H5 动态壁纸

用纯 HTML/Canvas 做的动态壁纸合集。**单个 `.html` 文件即成品**，所有素材（字体、图形、动画逻辑）都内联在里面，不联外网、不依赖任何库，拷到哪台机器都能直接跑。

Wallpaper Engine 可以直接把这类 HTML 当「网页壁纸」载入，不需要额外装运行时。

## 使用方法

### Wallpaper Engine（推荐）

1. 打开 Wallpaper Engine →「创建壁纸」或左下角「打开壁纸编辑器」
2. 选择「**网页**」类型
3. 文件选本仓库里的 `argon-gemini/index.html`
4. 保存后即可在本地壁纸库里选用

> 或者：Wallpaper Engine 主界面 →「壁纸」→ 右键空白处 →「导入」→ 选 `index.html`（版本不同菜单位置略有差异）。

### 浏览器直接看

双击 `index.html`，按 `F11` 全屏即可预览；也可以挂在第二块屏上当屏保。

### 注意事项

- 全屏刷新率越高越吃 GPU，笔记本建议接电使用
- 首次打开会预载所有内联素材，文件本身 6–7 MB 属正常
- 建议用 Chromium 内核（Chrome / Edge / Wallpaper Engine 自带的 CEF）

## 目录

| 目录 | 作品 | 规格 | 体积 |
|---|---|---|---|
| `argon-gemini/` | PROJECT ARGON // GEMINI — 构成主义无限循环 | 2560×1440 / 60 fps / 无限循环 | 6.8 MB |
| `gemini-neon/` | GEMINI NEON · 200 BPM 构成主义动态壁纸（真空管蓝图 + 霓虹流光） | 1920×1080 / 60 fps / 19.2 s 无缝循环 | 6.5 MB |
| `pisces-deepseek/` | 双鱼座 · DeepSeek V4 动态壁纸 | 单文件 / 纯代码 Canvas | 4.1 MB |
| `carbon-c06/` | PROJECT CARBON · C06 同素异形体双态 | 单文件 / 纯代码 Canvas | 6.9 MB |
| `hydrogen-h01/` | PROJECT HYDROGEN H01 · 同位素双态 | 单文件 / 纯代码 Canvas | 3.8 MB |

每个目录里只有一份 `index.html`，另附该作品的 `README.md` 说明画面构成与素材来源。

## 授权

代码与图形采用 **CC BY-NC 4.0**（署名—非商业性使用），全文见 [LICENSE](LICENSE)。

- 可以：下载、修改、二次创作、非商业性分享（需署名并注明来源）
- 不可以：任何商业用途（广告、带货、付费内容、商业演出、代工接单等）

## 说明

- 仓库里只放我自己制作的壁纸文件，不含任何商业素材、字体文件或他人作品。
- 涉及的角色为个人设定的虚构形象，与原作版权方无关。
