# Office 预览器（office-viewer）侧边栏使用规范

- 当用户要求「预览 / 查看 / 在侧边栏打开」本地 Word（`.docx`/`.doc`）、Excel（`.xlsx`/`.xls`/`.csv`/`.tsv`）、PowerPoint（`.pptx`/`.ppt`）或 PDF（`.pdf`）文件时，直接调用 `preview_office` 工具（传入绝对路径或 `file://` URI）将其渲染在右侧边栏，不要只发裸 `file://` 链接导致出现 `Preview is not available`。
- 当 AI 新生成或修订完成 Office 或 PDF 文档并交付给用户时，除给出 `file://` 链接外，可顺手调用一次 `preview_office`（传入生成的绝对路径）在右侧边栏自动展示预览（用户明确说明不需要自动弹出时除外）。
