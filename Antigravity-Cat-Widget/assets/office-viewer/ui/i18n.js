// Bilingual i18n dictionary (Simplified Chinese / English)

export const MESSAGES = {
  zh: {
    appTitle: 'Office 预览器',
    drawerToggle: '目录与大纲 (⌘B)',
    searchToggle: '页内搜索 (⌘F)',
    zoomOut: '缩小',
    zoomIn: '放大',
    zoomFit: '适应',
    statsBtn: '统计',
    printBtn: '打印 / PDF',
    refreshBtn: '刷新',
    openExternalBtn: '外部打开',
    revealBtn: '定位文件',
    citeBtn: '引用到对话',
    themeTitle: '阅读主题：白纸 / 暖纸 / 深色',
    themePaper: '白纸',
    themeWarm: '暖纸',
    themeDark: '深色',

    tabOutline: '大纲',
    tabFiles: '目录浏览',
    tabRecent: '最近',
    dirUp: '上级目录',
    dirInputPlaceholder: '输入目录或 Office 文件路径，回车打开',
    dirGo: '前往',
    filterPlaceholder: '在当前目录递归搜索文档…',
    pickFileBtn: '选文件',
    filterAll: '全部',
    filterWord: 'Word',
    filterSheet: 'Excel',
    filterPpt: 'PPT',
    filterPdf: 'PDF',

    welcomeTitle: '侧边栏 Office 预览器',
    welcomeSub: '纯本地离线预览 Word (.docx/.doc)、Excel (.xlsx/.xls/.csv/.tsv)、PPT (.pptx/.ppt) 与 PDF (.pdf)，绝不上传或改动原文件。',
    welcomePick: '选择本地文档…',
    localImport: '本地导入',
    quickPathPlaceholder: '粘贴本地 Office / PDF 文档或文件夹路径，按回车打开…',
    openBtn: '打开',
    recentTitle: '最近打开',
    browseTitle: '快捷目录浏览',
    upBtn: '上级目录',
    dropHint: '也支持直接把 .docx / .xlsx / .csv / .tsv / .pptx / .pdf 文件拖进此窗口预览',
    dropRelease: '松开鼠标即可离线预览该文档',

    searchPlaceholder: '在当前文档中搜索关键词…',
    searchPrev: '上一个 (Shift+Enter)',
    searchNext: '下一个 (Enter)',
    searchClose: '关闭 (Esc)',

    noOutline: '未识别到章节或目录项',
    noRecent: '暂无最近打开记录',
    noFiles: '该目录下暂无支持的 Office 文档',
    loadingText: '正在解析并渲染文档…',
    statsTitle: '文档统计信息',
    closeBtn: '关闭',

    // Spreadsheet
    exportCsv: '导出 CSV',
    copyTable: '复制表格',
    sheetRowsCols: '{rows} 行 × {cols} 列',
    sheetTruncated: '（已截断展示前 {shown} / {total} 行）',
    emptySheet: '当前工作表为空',

    // PPTX
    modeSlide: '单页演示',
    modeScroll: '连续滚动',
    prevSlide: '上一页',
    nextSlide: '下一页',
    speakerNotes: '演讲者备注',
    noNotes: '本页无演讲者备注',
    noSlides: '未在演示文稿中发现幻灯片',

    // PDF
    pdfModeScroll: '连续滚动',
    pdfModeSingle: '单页阅读',
    pdfRotate: '旋转',
    pdfCopyText: '复制全文',
    pdfPageJump: '输入页码后按回车跳转',
    pdfLoadingPage: '正在渲染第 {page} 页…',

    // Toasts & Errors
    openedExternalToast: '已调用系统默认应用打开原件',
    citedSelectedToast: '已将选中内容与文档路径附到下一条对话',
    citedDocToast: '已将当前文档路径附到下一条对话',
    copiedToast: '已复制到剪贴板',
    unsupportedDropToast: '浏览器拖拽/导入支持 .docx / .xlsx / .csv / .tsv / .pptx / .pdf；老格式 .doc/.xls/.ppt 请用「选择本地文档」',
    pickerUnsupportedToast: '当前系统缺少原生文件弹窗工具，请使用「本地导入」或粘贴路径打开',
    converterHint: '提示：可直接点击右上角「外部打开」用本机 Office / WPS 查看。',
  },
  en: {
    appTitle: 'Office Viewer',
    drawerToggle: 'Drawer & Outline (⌘B)',
    searchToggle: 'Find in Document (⌘F)',
    zoomOut: 'Zoom Out',
    zoomIn: 'Zoom In',
    zoomFit: 'Fit',
    statsBtn: 'Stats',
    printBtn: 'Print / PDF',
    refreshBtn: 'Reload',
    openExternalBtn: 'Open External',
    revealBtn: 'Reveal',
    citeBtn: 'Cite',
    themeTitle: 'Reading theme: Paper / Warm / Dark',
    themePaper: 'Paper',
    themeWarm: 'Warm',
    themeDark: 'Dark',

    tabOutline: 'Outline',
    tabFiles: 'Browse',
    tabRecent: 'Recent',
    dirUp: 'Parent Folder',
    dirInputPlaceholder: 'Enter folder or Office file path and press Enter',
    dirGo: 'Go',
    filterPlaceholder: 'Search Office files recursively…',
    pickFileBtn: 'Pick',
    filterAll: 'All',
    filterWord: 'Word',
    filterSheet: 'Excel',
    filterPpt: 'PPT',
    filterPdf: 'PDF',

    welcomeTitle: 'Side-Pane Office Viewer',
    welcomeSub: 'Offline local viewer for Word (.docx/.doc), Excel (.xlsx/.xls/.csv/.tsv), PowerPoint (.pptx/.ppt), and PDF (.pdf). Read-only & zero upload.',
    welcomePick: 'Choose File…',
    localImport: 'Import',
    quickPathPlaceholder: 'Paste a file or folder path and press Enter…',
    openBtn: 'Open',
    recentTitle: 'Recent Files',
    browseTitle: 'Quick Browse',
    upBtn: 'Up',
    dropHint: 'Or drag & drop any .docx / .xlsx / .csv / .tsv / .pptx / .pdf file directly into this window',
    dropRelease: 'Drop file to preview offline',

    searchPlaceholder: 'Search in document…',
    searchPrev: 'Previous (Shift+Enter)',
    searchNext: 'Next (Enter)',
    searchClose: 'Close (Esc)',

    noOutline: 'No headings or slides detected',
    noRecent: 'No recent Office documents',
    noFiles: 'No supported Office files in this folder',
    loadingText: 'Parsing and rendering document…',
    statsTitle: 'Document Statistics',
    closeBtn: 'Close',

    exportCsv: 'Export CSV',
    copyTable: 'Copy Table',
    sheetRowsCols: '{rows} rows × {cols} cols',
    sheetTruncated: ' (showing first {shown} of {total} rows)',
    emptySheet: 'This worksheet is empty',

    modeSlide: 'Slide Deck',
    modeScroll: 'Continuous',
    prevSlide: 'Prev',
    nextSlide: 'Next',
    speakerNotes: 'Speaker Notes',
    noNotes: 'No speaker notes for this slide',
    noSlides: 'No slides found in presentation',

    // PDF
    pdfModeScroll: 'Continuous',
    pdfModeSingle: 'Single Page',
    pdfRotate: 'Rotate',
    pdfCopyText: 'Copy Text',
    pdfPageJump: 'Enter page number and press Enter',
    pdfLoadingPage: 'Rendering page {page}…',

    openedExternalToast: 'Opened with system default application',
    citedSelectedToast: 'Selection and file path attached to next message',
    citedDocToast: 'File path attached to next message',
    copiedToast: 'Copied to clipboard',
    unsupportedDropToast: 'Drag/Import supports .docx, .xlsx, .csv, .tsv, .pptx, .pdf. Use "Choose File" for legacy .doc/.xls/.ppt',
    pickerUnsupportedToast: 'Native file dialog unavailable on this OS. Use "Import" or paste a path.',
    converterHint: 'Tip: Click "Open External" to inspect with your local Office / WPS / LibreOffice app.',
  },
}

export function createTranslator(initialLang = 'zh') {
  let lang = initialLang === 'en' ? 'en' : 'zh'
  return {
    get lang() {
      return lang
    },
    setLang(next) {
      lang = next === 'en' ? 'en' : 'zh'
    },
    t(key, vars = null) {
      const dict = MESSAGES[lang] || MESSAGES.zh
      let str = dict[key] ?? MESSAGES.en[key] ?? key
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          str = str.replaceAll(`{${k}}`, String(v))
        }
      }
      return str
    },
  }
}
