# Gemini Star v1

入口是 manifest.json；定稿是 frames/idle.png。美术交接见 [ART_HANDOFF](../../../docs/ART_HANDOFF.md)。

本目录 idle 是用户确认的 gemini-bust-idle-v3.png 逐字节副本。blink 为内置 imagegen 生成的衍生候选帧，只手动预览，不默认启用。两张图相差 1px 高度，渲染器以 idle 画布为固定基准，闭眼图只在同一外框内显示；视觉配准仍待用户确认。

CSS 位于 ../../motions/gemini-widget.css；SVG 位于 ../../ui/；台词位于 ../../dialogue/。所有路径以 manifest 所在目录解析。当前没有 GIF/APNG、独立头发图层或骨骼数据。

署名：原设参考由用户提供，标注 ZipZipPipe。定稿和闭眼衍生图由内置 imagegen 生成。本包不宣称来自 Google 官方，也不将参考挂件代码的 MIT 许可延伸到角色图像。
