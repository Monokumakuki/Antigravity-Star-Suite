# 星语 · Antigravity Star Suite

给 Antigravity 添一点蓝紫色星光。**喵言喵语**是 Gemini 猫娘挂件，**Dream Skin** 为 Antigravity 提供壁纸、磨砂玻璃与界面配色。两者共用一个设置窗口，可独立开关。本项目为社区作品。

[下载 Windows 或 macOS 版本](https://github.com/Monokumakuki/Antigravity-Star-Suite/releases/latest) · [报告问题](https://github.com/Monokumakuki/Antigravity-Star-Suite/issues)

## 挂件和五页气泡

| Gemini 额度 | 喵言喵语 | 今日用量 |
| :---: | :---: | :---: |
| <img src="docs/images/widget-quota.png" width="240" alt="Gemini 额度条和上下文负载"> | <img src="docs/images/widget-talk.png" width="240" alt="喵言喵语台词页"> | <img src="docs/images/widget-token-today.png" width="240" alt="今日输入、缓存和输出用量"> |

| 近 15 天用量 | 缓存与上下文 | 读屏互动 |
| :---: | :---: | :---: |
| <img src="docs/images/widget-token-15days.png" width="240" alt="15 天 Token 趋势和最近上下文"> | <img src="docs/images/widget-cache.png" width="240" alt="缓存命中率和上下文容量分区"> | <img src="docs/images/widget-screen-chat-preview.png" width="240" alt="独立渐变读屏气泡"> |

截图包含隔离演示数据，用于展示界面。未读到数值时显示未知，上下文容量如果是估算会标注。

1. **Gemini Models** 显示 5 小时和 1 周剩余额度、上下文负载，以及有数据时的重置时间。支持手动刷新、缓存与手动记录。
2. **喵言喵语** 收录中文台词，点气泡换句。表情彩蛋、爱心与星星、弹跳、眨眼、呼吸和点击音效可按需设置。
3. **今日用量** 按本机记录统计输入、缓存读取和输出 Token。
4. **近 15 天用量** 展示历史趋势和最近步骤的上下文负载。
5. **缓存与上下文** 展示缓存命中、上下文容量和分色 Token 条。也可点气泡右上角的小 Gemini 直接打开。

挂件支持桌面悬浮和宿主窗口跟随，可拖动、缩放、吸附左右下角、转身、置顶和鼠标穿透。双击托盘图标打开设置，右键托盘可唤回挂件或切换读屏。Windows 可用 `Ctrl+Alt+G` 唤回挂件，`Ctrl+Alt+Shift+G` 关闭鼠标穿透。

### 读屏、表情和回复贴图

- **读屏互动**可手动触发，也可设为自动。独立渐变气泡显示结合当前画面和近期记忆的短句、快捷互动选项及迷你额度条。点挂件时优先展示手动打开的气泡。
- **频率与额度**可在挂件设置中调整。自动触发有随机间隔，可按低额度延长间隔或暂停。读屏模型请求会消耗 Gemini 额度。
- **表情**会随台词或读屏互动变化。警告和错误状态的眼角水滴在 1.2 秒后淡出。
- **Antigravity 回复贴图**在助手回复末尾展示 agy-meme 表情包。安装后默认启用，可在挂件设置里关闭。

<img src="docs/images/expression-palette-preview.png" width="750" alt="星语角色的表情设计预览">

## Dream Skin 壁纸与磨砂

<img src="docs/images/dream-skin-library.png" width="900" alt="Dream Skin 壁纸设置、整窗预览和壁纸库">

- **壁纸库**支持随包角色设定集、H5 动态壁纸、本地导入和 Wallpaper Engine 来源。可预览、收藏和切换。
- **动态预览**在设置页默认显示封面，有需要时点击「播放动态预览」。预览离开视区或设置窗进入后台后，会释放视频和网页预览的资源。
- **整窗壁纸**默认覆盖主内容和侧栏。可调适配方式、缩放、位置、可见度、遮罩和模糊，并按需要调节侧栏外观。
- **对话与输入框**可选磨砂玻璃、透明等样式。代码编辑器和终端保留便于阅读的背景。
- **联动与还原**在统一设置窗口切换壁纸设置和挂件设置。关闭皮肤开关可恢复宿主样式。宿主重开后，套件会尝试重新连接。

## 安装与连接

| 平台 | Release 里的文件 | 使用方法 |
| --- | --- | --- |
| Windows 10/11 x64 | `StarWidget-Setup-<版本>-x64.exe` | 双击安装。安装包包含挂件、壁纸和 Electron。可选开机启动及随 Antigravity 启动。 |
| macOS Apple 芯片 | `StarSuite-<版本>-macOS-arm64.zip` | 解压后打开套件。 |
| macOS Intel 芯片 | `StarSuite-<版本>-macOS-x64.zip` | 解压后打开套件。 |

Windows 可运行开始菜单的「一键连接 Antigravity」，也可从「Antigravity（星语连接）」快捷方式启动。首次需要重启宿主时先保存工作。连接仅使用本机地址，套件支持恢复修改过的启动入口。Windows 安装包当前未做代码签名，macOS 包采用临时签名。Release 提供文件的 SHA-256 校验值。

宿主的后台额度接口和页面结构可能随 Antigravity 更新而变化。可在设置中确认连接状态、手动重读额度或重启宿主。macOS 两个架构已通过 CI 打包与签名校验，实体 Mac 上的 Antigravity 联动仍待验证。

### 更新提示

挂件可提示新的 GitHub Release。更新提示提供立即更新、稍后处理和关闭提醒的入口。

<img src="docs/images/widget-update.png" width="270" alt="星语挂件的 GitHub 版本更新提示">

## 配置与隐私

| 数据 | 保存或使用方式 |
| --- | --- |
| 挂件设置、额度状态与数值账本 | 用户目录下 `.antigravity-cat-widget/`。账本从本机宿主日志提取用量元数据。 |
| 壁纸设置 | 用户目录下 `.antigravity-dream-skin/`。 |
| 读屏画面与记忆 | 开启读屏后，画面会交给所选 Gemini 模型处理。互动记忆在本地管理，可在设置中清理。手动触发前也请确认画面可交给模型。 |

## 从源码运行

在 Windows x64 上准备 Node.js 22+ 和系统自带的 .NET Framework C# 编译器。

```powershell
git clone https://github.com/Monokumakuki/Antigravity-Star-Suite.git
cd Antigravity-Star-Suite
npm ci
npm run build:native
npm run start:widget
npm test
```

挂件、气泡和读屏实现位于 `Antigravity-Cat-Widget/`，壁纸和宿主皮肤位于 `Antigravity-Dream-Skin/`。公共连接及持久化实现在 `shared/`，构建与验证脚本位于 `tools/`。

## 来源与许可

原创软件采用 MIT。角色、美术、品牌标识及第三方音频适用各自的许可和署名要求。角色设计参考按提供者记录署名 **ZipZipPipe**。感谢 agy-meme 及相关作品的作者。 [软件许可](LICENSE) · [美术来源](ASSETS.md) · [第三方依赖及音效](NOTICE.md)
