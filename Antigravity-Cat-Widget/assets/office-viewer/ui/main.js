import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps'
import { createTranslator } from './i18n.js'
import { renderWordDocument } from './renderers/docx-renderer.js'
import { renderPdfDocument } from './renderers/pdf-renderer.js'
import { renderPresentationDocument } from './renderers/pptx-renderer.js'
import { renderSpreadsheetDocument } from './renderers/spreadsheet-renderer.js'

const $ = (id) => document.getElementById(id)

const els = {
  btnDrawer: $('btnDrawer'),
  docTitleWrap: $('docTitleWrap'),
  docExtBadge: $('docExtBadge'),
  docTitle: $('docTitle'),
  docConvBadge: $('docConvBadge'),
  btnReadingMode: $('btnReadingMode'),
  btnSearch: $('btnSearch'),
  zoomGroup: $('zoomGroup'),
  btnZoomOut: $('btnZoomOut'),
  btnZoomFit: $('btnZoomFit'),
  btnZoomIn: $('btnZoomIn'),
  btnStats: $('btnStats'),
  btnPrint: $('btnPrint'),
  btnRefresh: $('btnRefresh'),
  btnOpenExternal: $('btnOpenExternal'),
  btnReveal: $('btnReveal'),
  btnCite: $('btnCite'),
  btnLang: $('btnLang'),

  searchBar: $('searchBar'),
  searchInput: $('searchInput'),
  searchCount: $('searchCount'),
  btnSearchPrev: $('btnSearchPrev'),
  btnSearchNext: $('btnSearchNext'),
  btnSearchClose: $('btnSearchClose'),

  drawer: $('drawer'),
  tabBtnOutline: $('tabBtnOutline'),
  tabBtnFiles: $('tabBtnFiles'),
  tabBtnRecent: $('tabBtnRecent'),
  outlineList: $('outlineList'),
  btnDirUp: $('btnDirUp'),
  dirInput: $('dirInput'),
  btnDirGo: $('btnDirGo'),
  fileFilterInput: $('fileFilterInput'),
  btnPickFile: $('btnPickFile'),
  catFilterBar: $('catFilterBar'),
  shortcutChips: $('shortcutChips'),
  browserList: $('browserList'),
  recentList: $('recentList'),

  welcomeView: $('welcomeView'),
  welcomeTitle: $('welcomeTitle'),
  welcomeSub: $('welcomeSub'),
  btnWelcomePick: $('btnWelcomePick'),
  localImportLabel: $('localImportLabel'),
  localFileInput: $('localFileInput'),
  quickPathInput: $('quickPathInput'),
  btnQuickOpen: $('btnQuickOpen'),
  welcomeShortcuts: $('welcomeShortcuts'),
  welcomeRecentTitle: $('welcomeRecentTitle'),
  welcomeRecentList: $('welcomeRecentList'),
  welcomeDirTitle: $('welcomeDirTitle'),
  btnWelcomeDirUp: $('btnWelcomeDirUp'),
  welcomeDirSearch: $('welcomeDirSearch'),
  welcomeDirList: $('welcomeDirList'),
  dropHint: $('dropHint'),

  statusOverlay: $('statusOverlay'),
  statusSpinner: $('statusSpinner'),
  statusText: $('statusText'),
  statusActions: $('statusActions'),
  btnStatusOpenExternal: $('btnStatusOpenExternal'),

  wordScroll: $('wordScroll'),
  scaleSizer: $('scaleSizer'),
  scaleStage: $('scaleStage'),
  docxStyleHost: $('docxStyleHost'),
  docxContainer: $('docxContainer'),
  richStage: $('richStage'),

  statsPopover: $('statsPopover'),
  statsPopTitle: $('statsPopTitle'),
  btnStatsClose: $('btnStatsClose'),
  statsBody: $('statsBody'),

  dropOverlay: $('dropOverlay'),
  dropBoxText: $('dropBoxText'),
  toast: $('toast'),
}

const i18n = createTranslator('zh')
const t = (k, vars) => i18n.t(k, vars)

const state = {
  currentFile: null,
  activeRenderer: null,
  recent: [],
  shortcuts: [],
  currentBrowseDir: null,
  currentParentDir: null,
  categoryFilter: 'all',
  readingMode: 'paper', // 'paper' | 'warm' | 'dark'
  fitMode: true,
  scale: 1,
  pptZoomPct: 100,
  naturalW: 0,
  naturalH: 0,
  searchMatches: [],
  searchIndex: -1,
  capabilities: {},
  collapsedOutlineNodes: new Set(),
}

let toastTimer = null
function showToast(msg) {
  els.toast.textContent = msg
  els.toast.classList.remove('hidden')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 2400)
}

function setLoading(loading, text = '') {
  els.statusSpinner.classList.remove('hidden')
  els.statusActions.classList.add('hidden')
  els.statusText.textContent = text || t('loadingText')
  els.statusOverlay.classList.toggle('hidden', !loading)
}

function showErrorOverlay(message, allowExternal = false) {
  els.statusSpinner.classList.add('hidden')
  els.statusText.textContent = allowExternal ? `${message}\n${t('converterHint')}` : message
  els.statusActions.classList.toggle('hidden', !allowExternal)
  els.statusOverlay.classList.remove('hidden')
}

function hideOverlay() {
  els.statusOverlay.classList.add('hidden')
}

function applyStaticLabels() {
  els.btnDrawer.title = t('drawerToggle')
  els.btnSearch.title = t('searchToggle')
  els.btnZoomOut.title = t('zoomOut')
  els.btnZoomIn.title = t('zoomIn')
  els.btnStats.title = t('statsBtn')
  els.btnPrint.title = t('printBtn')
  els.btnRefresh.title = t('refreshBtn')
  els.btnOpenExternal.textContent = t('openExternalBtn')
  els.btnReveal.title = t('revealBtn')
  els.btnCite.textContent = t('citeBtn')
  els.btnReadingMode.title = t('themeTitle')

  const modeLabelMap = { paper: 'themePaper', warm: 'themeWarm', dark: 'themeDark' }
  els.btnReadingMode.textContent = t(modeLabelMap[state.readingMode] || 'themePaper')

  els.tabBtnOutline.textContent = t('tabOutline')
  els.tabBtnFiles.textContent = t('tabFiles')
  els.tabBtnRecent.textContent = t('tabRecent')
  els.btnDirUp.title = t('dirUp')
  els.dirInput.placeholder = t('dirInputPlaceholder')
  els.btnDirGo.textContent = t('dirGo')
  els.fileFilterInput.placeholder = t('filterPlaceholder')
  els.btnPickFile.textContent = t('pickFileBtn')

  const catLabels = {
    all: 'filterAll',
    word: 'filterWord',
    spreadsheet: 'filterSheet',
    presentation: 'filterPpt',
    pdf: 'filterPdf',
  }
  els.catFilterBar.querySelectorAll('.ov-cat-btn').forEach((btn) => {
    btn.textContent = t(catLabels[btn.dataset.cat] || 'filterAll')
  })

  els.welcomeTitle.textContent = t('welcomeTitle')
  els.welcomeSub.textContent = t('welcomeSub')
  els.btnWelcomePick.textContent = t('welcomePick')
  els.localImportLabel.textContent = t('localImport')
  els.quickPathInput.placeholder = t('quickPathPlaceholder')
  els.btnQuickOpen.textContent = t('openBtn')
  els.welcomeRecentTitle.textContent = t('recentTitle')
  els.btnWelcomeDirUp.textContent = t('upBtn')
  els.welcomeDirSearch.placeholder = t('filterPlaceholder')
  els.dropHint.textContent = t('dropHint')
  els.dropBoxText.textContent = t('dropRelease')
  els.btnStatusOpenExternal.textContent = t('openExternalBtn')

  els.searchInput.placeholder = t('searchPlaceholder')
  els.btnSearchPrev.title = t('searchPrev')
  els.btnSearchNext.title = t('searchNext')
  els.btnSearchClose.title = t('searchClose')
  els.statsPopTitle.textContent = t('statsTitle')

  if (!state.currentFile) {
    els.docTitle.textContent = t('appTitle')
  }
}

function formatSize(bytes) {
  if (!Number.isFinite(bytes)) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function formatTime(ms) {
  if (!ms) return ''
  try {
    const d = new Date(ms)
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    const hh = String(d.getHours()).padStart(2, '0')
    const mm = String(d.getMinutes()).padStart(2, '0')
    return `${m}-${day} ${hh}:${mm}`
  } catch {
    return ''
  }
}

function applyHostCtx(ctx) {
  if (!ctx) return
  if (ctx.locale && !state.userSwitchedLang) {
    i18n.setLang(String(ctx.locale).toLowerCase().startsWith('zh') ? 'zh' : 'en')
    applyStaticLabels()
  }
  if (ctx.theme) {
    applyDocumentTheme(ctx.theme)
    document.documentElement.dataset.theme = ctx.theme === 'dark' ? 'dark' : 'light'
  }
  if (ctx.styles?.variables) {
    applyHostStyleVariables(ctx.styles.variables)
  }
}

const app = new App({ name: 'Office Viewer', version: '1.0.0' }, {})

function switchDrawerTab(tabName) {
  document.querySelectorAll('.ov-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabName)
  })
  const map = { outline: 'tabOutline', files: 'tabFiles', recent: 'tabRecent' }
  Object.entries(map).forEach(([k, id]) => {
    $(id).classList.toggle('active', k === tabName)
  })
}

function setDrawerOpen(open) {
  els.drawer.classList.toggle('hidden', !open)
  els.btnDrawer.classList.toggle('active', open)
  requestAnimationFrame(updateWordScaleLayout)
}

function updateToolbarForFile(file) {
  if (!file) {
    els.docExtBadge.classList.add('hidden')
    els.docTitle.textContent = t('appTitle')
    els.docTitleWrap.title = ''
    els.docConvBadge.classList.add('hidden')
    els.btnSearch.classList.add('hidden')
    els.zoomGroup.classList.add('hidden')
    els.btnStats.classList.add('hidden')
    els.btnPrint.classList.add('hidden')
    els.btnRefresh.classList.add('hidden')
    els.btnOpenExternal.classList.add('hidden')
    els.btnReveal.classList.add('hidden')
    els.btnCite.classList.add('hidden')
    els.statsPopover.classList.add('hidden')
    return
  }

  const extText = (file.ext || '').replace(/^\./, '').toUpperCase() || 'FILE'
  els.docExtBadge.textContent = extText
  els.docExtBadge.dataset.cat = file.category || 'word'
  els.docExtBadge.classList.remove('hidden')

  els.docTitle.textContent = file.name
  els.docTitleWrap.title = file.path || file.name

  if (file.convertedFrom) {
    els.docConvBadge.textContent = `${file.convertedFrom}→${(file.effectiveExt || '').replace(/^\./, '').toUpperCase()}`
    els.docConvBadge.classList.remove('hidden')
  } else {
    els.docConvBadge.classList.add('hidden')
  }

  const isWord = file.category === 'word'
  const isPpt = file.category === 'presentation'
  const isPdf = file.category === 'pdf'
  els.btnSearch.classList.toggle('hidden', !isWord && !isPpt && !isPdf)
  els.zoomGroup.classList.toggle('hidden', !isWord && !isPpt && !isPdf)
  els.btnStats.classList.remove('hidden')
  els.btnPrint.classList.remove('hidden')

  const hasDiskPath = Boolean(file.path && !file.isLocalBuffer)
  els.btnRefresh.classList.toggle('hidden', !hasDiskPath)
  els.btnOpenExternal.classList.toggle('hidden', !hasDiskPath)
  els.btnReveal.classList.toggle('hidden', !hasDiskPath)
  els.btnCite.classList.toggle('hidden', !hasDiskPath || !state.capabilities?.updateModelContext)
}

function updateWordScaleLayout() {
  if (els.wordScroll.classList.contains('hidden') || !state.naturalW) return
  const availW = Math.max(240, els.wordScroll.clientWidth - 28)
  if (state.fitMode) {
    state.scale = Math.min(1.25, Math.max(0.35, availW / state.naturalW))
    els.btnZoomFit.textContent = `${t('zoomFit')} ${Math.round(state.scale * 100)}%`
  } else {
    els.btnZoomFit.textContent = `${Math.round(state.scale * 100)}%`
  }
  els.scaleStage.style.width = `${state.naturalW}px`
  els.scaleStage.style.transform = `scale(${state.scale})`
  els.scaleSizer.style.width = `${Math.round(state.naturalW * state.scale)}px`
  els.scaleSizer.style.height = `${Math.round(state.naturalH * state.scale)}px`
}

function scrollToDocElement(el, container) {
  if (!el || !container) return
  const cRect = container.getBoundingClientRect()
  const eRect = el.getBoundingClientRect()
  const targetTop = container.scrollTop + (eRect.top - cRect.top) - 24
  container.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' })
}

function renderOutlineList(items = []) {
  els.outlineList.innerHTML = ''
  if (!items || items.length === 0) {
    els.outlineList.innerHTML = `<div class="dv-empty ov-empty">${t('noOutline')}</div>`
    return
  }

  // Determine whether an item has deeper children immediately following it
  let hiddenUntilLevel = Infinity
  items.forEach((item, idx) => {
    const level = item.level || 1
    if (level <= hiddenUntilLevel) {
      hiddenUntilLevel = Infinity
    } else {
      return
    }

    const nextItem = items[idx + 1]
    const hasChildren = Boolean(nextItem && (nextItem.level || 1) > level)
    const isCollapsed = state.collapsedOutlineNodes.has(idx)
    if (isCollapsed && hasChildren) {
      hiddenUntilLevel = level
    }

    const row = document.createElement('div')
    row.className = `ov-outline-row ov-outline-l${level}`

    if (hasChildren) {
      const foldBtn = document.createElement('button')
      foldBtn.className = 'ov-outline-fold'
      foldBtn.textContent = isCollapsed ? '▶' : '▼'
      foldBtn.addEventListener('click', (e) => {
        e.stopPropagation()
        if (state.collapsedOutlineNodes.has(idx)) state.collapsedOutlineNodes.delete(idx)
        else state.collapsedOutlineNodes.add(idx)
        renderOutlineList(items)
      })
      row.appendChild(foldBtn)
    }

    const btn = document.createElement('button')
    btn.className = 'ov-list-item'
    btn.innerHTML = `<span class="ov-item-name"></span>`
    btn.querySelector('.ov-item-name').textContent = item.text
    btn.addEventListener('click', () => {
      if (typeof item.onSelect === 'function') item.onSelect()
      else if (item.node) scrollToDocElement(item.node, els.wordScroll)
    })

    row.appendChild(btn)
    els.outlineList.appendChild(row)
  })
}

function renderStatsPopover() {
  const file = state.currentFile
  const stats = state.activeRenderer?.stats
  if (!file || !stats) return
  els.statsBody.innerHTML = ''

  const rows = []
  if (file.category === 'word') {
    rows.push(['Pages / 页数', stats.pages])
    rows.push(['Words / 字数', stats.wordsApprox])
    rows.push(['Chars / 字符', stats.charsNoSpace])
    rows.push(['Paragraphs / 段落', stats.paragraphs])
    rows.push(['Tables / 表格', stats.tables])
  } else if (file.category === 'spreadsheet') {
    rows.push(['Sheets / 工作表', stats.sheets])
    rows.push(['Rows / 总行数', stats.rows])
    rows.push(['Cols / 最大列', stats.cols])
    rows.push(['Non-empty / 有效格', stats.nonEmptyCells])
  } else if (file.category === 'presentation') {
    rows.push(['Slides / 幻灯片', stats.slides])
    rows.push(['Images / 图片数', stats.images])
    rows.push(['Notes / 含备注页', stats.notesSlides])
    rows.push(['Chars / 总字符', stats.charsNoSpace])
  } else if (file.category === 'pdf') {
    rows.push(['Pages / 页数', stats.pages])
    if (stats.title) rows.push(['Title / 标题', stats.title])
    if (stats.author) rows.push(['Author / 作者', stats.author])
    if (stats.creator) rows.push(['Creator / 生成器', stats.creator])
  }
  if (Number.isFinite(file.size)) {
    rows.push(['Size / 大小', formatSize(file.size)])
  }

  for (const [label, val] of rows) {
    const r = document.createElement('div')
    r.className = 'ov-stat-row'
    r.innerHTML = `<span class="ov-stat-label"></span><strong></strong>`
    r.querySelector('.ov-stat-label').textContent = label
    r.querySelector('strong').textContent = String(val)
    els.statsBody.appendChild(r)
  }
}

// Search highlights (Word & PPTX stages)
function clearSearchHighlights() {
  for (const mark of state.searchMatches) {
    const parent = mark.parentNode
    if (!parent) continue
    parent.replaceChild(document.createTextNode(mark.textContent || ''), mark)
    parent.normalize()
  }
  state.searchMatches = []
  state.searchIndex = -1
  els.searchCount.textContent = '0/0'
}

function getSearchScopeContainer() {
  if (!els.wordScroll.classList.contains('hidden')) return { root: els.docxContainer, scroll: els.wordScroll }
  if (!els.richStage.classList.contains('hidden')) {
    return {
      root: els.richStage,
      scroll:
        els.richStage.querySelector('.ov-pdf-stage') ||
        els.richStage.querySelector('.ov-ppt-stage') ||
        els.richStage,
    }
  }
  return null
}

function runSearch(query) {
  clearSearchHighlights()
  const q = (query || '').trim().replace(/[\u2E80-\u2FDF]/g, (ch) => ch.normalize('NFKC'))
  const scope = getSearchScopeContainer()
  if (!q || !scope) return
  const qLower = q.toLowerCase()

  const walker = document.createTreeWalker(scope.root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT
      const tag = node.parentElement?.tagName?.toLowerCase()
      if (tag === 'style' || tag === 'script') return NodeFilter.FILTER_REJECT
      return NodeFilter.FILTER_ACCEPT
    },
  })

  const textNodes = []
  let current
  while ((current = walker.nextNode())) {
    if (current.nodeValue.toLowerCase().includes(qLower)) textNodes.push(current)
  }

  const marks = []
  for (const node of textNodes) {
    const val = node.nodeValue
    const lower = val.toLowerCase()
    let idx = 0
    const frag = document.createDocumentFragment()
    let pos
    while ((pos = lower.indexOf(qLower, idx)) !== -1) {
      if (pos > idx) frag.appendChild(document.createTextNode(val.slice(idx, pos)))
      const mark = document.createElement('mark')
      mark.className = 'ov-hl'
      mark.textContent = val.slice(pos, pos + q.length)
      frag.appendChild(mark)
      marks.push(mark)
      idx = pos + q.length
      if (marks.length >= 400) break
    }
    if (idx < val.length) frag.appendChild(document.createTextNode(val.slice(idx)))
    node.parentNode.replaceChild(frag, node)
    if (marks.length >= 400) break
  }

  state.searchMatches = marks
  if (marks.length > 0) jumpSearch(0)
  else els.searchCount.textContent = '0/0'
}

function jumpSearch(nextIndex) {
  const len = state.searchMatches.length
  const scope = getSearchScopeContainer()
  if (!len || !scope) return
  if (state.searchIndex >= 0 && state.searchMatches[state.searchIndex]) {
    state.searchMatches[state.searchIndex].classList.remove('active')
  }
  state.searchIndex = ((nextIndex % len) + len) % len
  const target = state.searchMatches[state.searchIndex]
  target.classList.add('active')
  els.searchCount.textContent = `${state.searchIndex + 1}/${len}`
  scrollToDocElement(target, scope.scroll)
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(String(text || ''))
    showToast(t('copiedToast'))
  } catch {
    const ta = document.createElement('textarea')
    ta.value = String(text || '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    try {
      document.execCommand('copy')
      showToast(t('copiedToast'))
    } catch {}
    ta.remove()
  }
}

async function renderBufferByMeta(buffer, meta) {
  clearSearchHighlights()
  if (state.activeRenderer?.cleanup) {
    state.activeRenderer.cleanup()
    state.activeRenderer = null
  }
  state.collapsedOutlineNodes.clear()

  els.welcomeView.classList.add('hidden')
  els.statsPopover.classList.add('hidden')
  setLoading(true, `${t('loadingText')} (${meta.name})`)

  const effExt = (meta.effectiveExt || meta.ext || '').toLowerCase()
  const cat = meta.category || 'word'

  try {
    let renderer
    if (cat === 'word') {
      els.richStage.classList.add('hidden')
      els.wordScroll.classList.remove('hidden')
      renderer = await renderWordDocument({
        buffer,
        hostEl: els.docxContainer,
        styleEl: els.docxStyleHost,
      })
      const nat = renderer.getNaturalSize()
      state.naturalW = nat.w
      state.naturalH = nat.h
      state.fitMode = true
      updateWordScaleLayout()
      els.wordScroll.scrollTop = 0
    } else if (cat === 'spreadsheet') {
      els.wordScroll.classList.add('hidden')
      els.richStage.classList.remove('hidden')
      renderer = await renderSpreadsheetDocument({
        buffer,
        ext: effExt,
        fileName: meta.name,
        hostEl: els.richStage,
        t,
        onToast: showToast,
        onCopyText: copyText,
      })
    } else if (cat === 'presentation') {
      els.wordScroll.classList.add('hidden')
      els.richStage.classList.remove('hidden')
      state.pptZoomPct = 100
      els.btnZoomFit.textContent = '100%'
      renderer = await renderPresentationDocument({
        buffer,
        hostEl: els.richStage,
        t,
      })
    } else if (cat === 'pdf') {
      els.wordScroll.classList.add('hidden')
      els.richStage.classList.remove('hidden')
      renderer = await renderPdfDocument({
        buffer,
        hostEl: els.richStage,
        t,
        onCopyText: copyText,
        onZoomLabel: (label) => {
          els.btnZoomFit.textContent = label
        },
      })
    } else {
      throw new Error(`Unsupported category: ${cat}`)
    }

    state.activeRenderer = renderer
    state.currentFile = meta
    updateToolbarForFile(meta)
    renderOutlineList(renderer.outline)
    renderStatsPopover()
    hideOverlay()

    if (!els.searchBar.classList.contains('hidden') && els.searchInput.value.trim()) {
      runSearch(els.searchInput.value)
    }
  } catch (e) {
    showErrorOverlay(e.message || String(e), Boolean(meta.path && !meta.isLocalBuffer))
  }
}

async function callServer(name, args = {}) {
  const res = await app.callServerTool({ name, arguments: args })
  if (res?.isError || res?.structuredContent?.ok === false) {
    const err = new Error(
      res?.structuredContent?.error || res?.content?.map((c) => c.text).join('\n') || 'Tool call failed'
    )
    err.code = res?.structuredContent?.code
    throw err
  }
  return res?.structuredContent || {}
}

async function openServerFile(filePath) {
  setLoading(true)
  state.currentFile = { name: filePath.split(/[\\/]/).pop() || filePath, path: filePath, isLocalBuffer: false }
  try {
    const data = await callServer('office_app_open_file', { path: filePath })
    if (!data?.file?.fetchUrl) throw new Error('Missing fetch URL')
    const resp = await fetch(data.file.fetchUrl)
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
    const buf = await resp.arrayBuffer()
    state.currentBrowseDir = data.file.dir
    await renderBufferByMeta(buf, data.file)
    await Promise.allSettled([refreshState(), loadDirectory(data.file.dir)])
  } catch (e) {
    showErrorOverlay(e.message || String(e), Boolean(filePath))
  }
}

function getShortcutDisplayLabel(s) {
  if (s.labelKey) {
    const map = {
      shortcutDocs: i18n.lang === 'zh' ? '文稿' : 'Documents',
      shortcutDesktop: i18n.lang === 'zh' ? '桌面' : 'Desktop',
      shortcutDownloads: i18n.lang === 'zh' ? '下载' : 'Downloads',
      shortcutHome: i18n.lang === 'zh' ? '主目录' : 'Home',
    }
    return map[s.labelKey] || s.label
  }
  return s.label
}

function renderShortcutChips(container, shortcuts, onPickDir) {
  container.innerHTML = ''
  for (const s of shortcuts) {
    const btn = document.createElement('button')
    btn.className = 'ov-chip'
    btn.textContent = getShortcutDisplayLabel(s)
    btn.title = s.path
    btn.addEventListener('click', () => onPickDir(s.path))
    container.appendChild(btn)
  }
}

function categoryIcon(cat) {
  if (cat === 'spreadsheet') return '📊'
  if (cat === 'presentation') return '📽️'
  if (cat === 'pdf') return '📕'
  return '📄'
}

function renderFileItems(container, dirs, files, emptyText) {
  container.innerHTML = ''
  if ((!dirs || dirs.length === 0) && (!files || files.length === 0)) {
    container.innerHTML = `<div class="ov-empty">${emptyText}</div>`
    return
  }
  for (const d of dirs || []) {
    const btn = document.createElement('button')
    btn.className = 'ov-list-item'
    btn.innerHTML = `<div class="ov-item-main"><span>📁</span><span class="ov-item-name"></span></div>`
    btn.querySelector('.ov-item-name').textContent = d.name
    btn.title = d.path
    btn.addEventListener('click', () => loadDirectory(d.path))
    container.appendChild(btn)
  }
  for (const f of files || []) {
    const btn = document.createElement('button')
    btn.className = `ov-list-item${state.currentFile?.path === f.path ? ' active' : ''}`
    btn.innerHTML = `<div class="ov-item-main"><span>${categoryIcon(f.category)}</span><span class="ov-item-name"></span></div><div class="ov-item-sub"></div>`
    btn.querySelector('.ov-item-name').textContent = f.name
    const subParts = [formatSize(f.size), formatTime(f.mtimeMs)]
    if (f.relPath && f.relPath !== f.name) subParts.unshift(f.relPath)
    btn.querySelector('.ov-item-sub').textContent = subParts.filter(Boolean).join(' · ')
    btn.title = f.path
    btn.addEventListener('click', () => openServerFile(f.path))
    container.appendChild(btn)
  }
}

function renderRecentItems(container, list) {
  container.innerHTML = ''
  if (!list || list.length === 0) {
    container.innerHTML = `<div class="ov-empty">${t('noRecent')}</div>`
    return
  }
  for (const item of list) {
    const btn = document.createElement('button')
    btn.className = `ov-list-item${state.currentFile?.path === item.path ? ' active' : ''}`
    btn.innerHTML = `<div class="ov-item-main"><span>${categoryIcon(item.category)}</span><span class="ov-item-name"></span></div><div class="ov-item-sub"></div>`
    btn.querySelector('.ov-item-name').textContent = item.name
    btn.querySelector('.ov-item-sub').textContent = item.dir || ''
    btn.title = item.path
    btn.addEventListener('click', () => openServerFile(item.path))
    container.appendChild(btn)
  }
}

async function loadDirectory(dir, query = '') {
  try {
    const data = await callServer('office_app_list_dir', {
      dir: dir || undefined,
      query: query || undefined,
      recursive: Boolean(query),
      category: state.categoryFilter,
    })
    if (data.shortcuts) {
      state.shortcuts = data.shortcuts
      renderShortcutChips(els.shortcutChips, state.shortcuts, (p) => loadDirectory(p))
      renderShortcutChips(els.welcomeShortcuts, state.shortcuts, (p) => loadDirectory(p))
    }
    state.currentBrowseDir = data.dir || null
    state.currentParentDir = data.parent || null
    if (data.dir) {
      els.dirInput.value = data.dir
      els.welcomeDirTitle.textContent = data.dir.split(/[\\/]/).pop() || data.dir
      els.welcomeDirTitle.title = data.dir
    }
    els.btnDirUp.disabled = !data.parent
    els.btnWelcomeDirUp.classList.toggle('hidden', !data.parent)

    const emptyMsg = t('noFiles')
    renderFileItems(els.browserList, data.dirs, data.files, emptyMsg)
    renderFileItems(els.welcomeDirList, data.dirs, data.files, emptyMsg)
  } catch (e) {
    showToast(e.message || String(e))
  }
}

async function refreshState() {
  try {
    const data = await callServer('office_app_get_state', {})
    state.recent = data.recent || []
    state.shortcuts = data.shortcuts || []
    renderShortcutChips(els.shortcutChips, state.shortcuts, (p) => loadDirectory(p))
    renderShortcutChips(els.welcomeShortcuts, state.shortcuts, (p) => loadDirectory(p))
    renderRecentItems(els.recentList, state.recent)
    renderRecentItems(els.welcomeRecentList, state.recent)
    if (!state.currentBrowseDir && state.shortcuts.length > 0) {
      await loadDirectory(state.shortcuts[0].path)
    }
  } catch {}
}

async function handlePathOrDirInput(raw) {
  const val = (raw || '').trim()
  if (!val) return
  if (/\.(docx|doc|xlsx|xls|csv|tsv|pptx|ppt|pdf)$/i.test(val.replace(/['"]/g, ''))) {
    await openServerFile(val)
  } else {
    await loadDirectory(val)
    if (els.welcomeView.classList.contains('hidden')) {
      setDrawerOpen(true)
      switchDrawerTab('files')
    }
  }
}

async function triggerPickFile() {
  try {
    const res = await callServer('office_app_system_action', { action: 'pick_file' })
    if (res.unsupported) {
      showToast(t('pickerUnsupportedToast'))
      return
    }
    if (res.cancelled || !res.file?.fetchUrl) return
    const resp = await fetch(res.file.fetchUrl)
    const buf = await resp.arrayBuffer()
    state.currentBrowseDir = res.file.dir
    await renderBufferByMeta(buf, res.file)
    await Promise.allSettled([refreshState(), loadDirectory(res.file.dir)])
  } catch (e) {
    showToast(e.message || String(e))
  }
}

async function openLocalDropFile(file) {
  if (!file) return
  const m = file.name.toLowerCase().match(/\.(docx|xlsx|csv|tsv|pptx|pdf)$/)
  if (!m) {
    showToast(t('unsupportedDropToast'))
    return
  }
  const ext = `.${m[1]}`
  const category =
    ext === '.docx'
      ? 'word'
      : ext === '.pptx'
        ? 'presentation'
        : ext === '.pdf'
          ? 'pdf'
          : 'spreadsheet'
  const buf = await file.arrayBuffer()
  await renderBufferByMeta(buf, {
    name: file.name,
    path: '',
    ext,
    effectiveExt: ext,
    category,
    size: file.size,
    convertedFrom: null,
    isLocalBuffer: true,
  })
}

// Event bindings
els.btnDrawer.addEventListener('click', () => setDrawerOpen(els.drawer.classList.contains('hidden')))
document.querySelectorAll('.ov-tab').forEach((btn) => {
  btn.addEventListener('click', () => switchDrawerTab(btn.dataset.tab))
})

els.btnReadingMode.addEventListener('click', () => {
  const order = ['paper', 'warm', 'dark']
  state.readingMode = order[(order.indexOf(state.readingMode) + 1) % order.length]
  document.documentElement.dataset.readingMode = state.readingMode
  applyStaticLabels()
})

els.btnLang.addEventListener('click', () => {
  state.userSwitchedLang = true
  i18n.setLang(i18n.lang === 'zh' ? 'en' : 'zh')
  applyStaticLabels()
  renderShortcutChips(els.shortcutChips, state.shortcuts, (p) => loadDirectory(p))
  renderShortcutChips(els.welcomeShortcuts, state.shortcuts, (p) => loadDirectory(p))
})

els.btnZoomIn.addEventListener('click', () => {
  if (state.currentFile?.category === 'presentation' && state.activeRenderer?.setZoomPct) {
    state.pptZoomPct = Math.min(100, state.pptZoomPct + 10)
    els.btnZoomFit.textContent = `${state.pptZoomPct}%`
    state.activeRenderer.setZoomPct(state.pptZoomPct)
    return
  }
  if (state.currentFile?.category === 'pdf' && state.activeRenderer?.setPdfScale) {
    const cur = state.activeRenderer.getPdfScaleState()
    state.activeRenderer.setPdfScale(false, cur.scale + 0.15)
    return
  }
  state.fitMode = false
  state.scale = Math.min(2.2, Number((state.scale + 0.12).toFixed(2)))
  updateWordScaleLayout()
})

els.btnZoomOut.addEventListener('click', () => {
  if (state.currentFile?.category === 'presentation' && state.activeRenderer?.setZoomPct) {
    state.pptZoomPct = Math.max(50, state.pptZoomPct - 10)
    els.btnZoomFit.textContent = `${state.pptZoomPct}%`
    state.activeRenderer.setZoomPct(state.pptZoomPct)
    return
  }
  if (state.currentFile?.category === 'pdf' && state.activeRenderer?.setPdfScale) {
    const cur = state.activeRenderer.getPdfScaleState()
    state.activeRenderer.setPdfScale(false, cur.scale - 0.15)
    return
  }
  state.fitMode = false
  state.scale = Math.max(0.35, Number((state.scale - 0.12).toFixed(2)))
  updateWordScaleLayout()
})

els.btnZoomFit.addEventListener('click', () => {
  if (state.currentFile?.category === 'presentation' && state.activeRenderer?.setZoomPct) {
    state.pptZoomPct = 100
    els.btnZoomFit.textContent = '100%'
    state.activeRenderer.setZoomPct(100)
    return
  }
  if (state.currentFile?.category === 'pdf' && state.activeRenderer?.setPdfScale) {
    state.activeRenderer.setPdfScale(true)
    return
  }
  state.fitMode = true
  updateWordScaleLayout()
})

els.btnStats.addEventListener('click', () => {
  els.statsPopover.classList.toggle('hidden')
})
els.btnStatsClose.addEventListener('click', () => els.statsPopover.classList.add('hidden'))
els.btnPrint.addEventListener('click', () => window.print())
els.btnRefresh.addEventListener('click', () => {
  if (state.currentFile?.path) openServerFile(state.currentFile.path)
})

async function handleOpenExternal() {
  if (!state.currentFile?.path) return
  try {
    await callServer('office_app_system_action', { action: 'open_external', path: state.currentFile.path })
    showToast(t('openedExternalToast'))
  } catch (e) {
    showToast(e.message || String(e))
  }
}

els.btnOpenExternal.addEventListener('click', handleOpenExternal)
els.btnStatusOpenExternal.addEventListener('click', handleOpenExternal)

els.btnReveal.addEventListener('click', async () => {
  if (!state.currentFile?.path) return
  try {
    await callServer('office_app_system_action', { action: 'reveal_in_finder', path: state.currentFile.path })
  } catch (e) {
    showToast(e.message || String(e))
  }
})

els.btnCite.addEventListener('click', async () => {
  if (!state.currentFile?.path || !state.capabilities?.updateModelContext) return
  const selection = (window.getSelection()?.toString() || '').trim().slice(0, 1500)
  const text = selection
    ? `当前正在查看 Office 文档《${state.currentFile.name}》（路径：${state.currentFile.path}），重点关注以下节选：\n\n> ${selection}`
    : `当前正在查看 Office 文档《${state.currentFile.name}》（路径：${state.currentFile.path}）。`
  try {
    await app.updateModelContext({ content: [{ type: 'text', text }] })
    showToast(selection ? t('citedSelectedToast') : t('citedDocToast'))
  } catch (e) {
    showToast(e.message || String(e))
  }
})

// Search controls
function toggleSearch(show) {
  els.searchBar.classList.toggle('hidden', !show)
  els.btnSearch.classList.toggle('active', show)
  if (show) {
    els.searchInput.focus()
    els.searchInput.select()
  } else {
    clearSearchHighlights()
  }
}

els.btnSearch.addEventListener('click', () => toggleSearch(els.searchBar.classList.contains('hidden')))
els.btnSearchClose.addEventListener('click', () => toggleSearch(false))
els.searchInput.addEventListener('input', () => runSearch(els.searchInput.value))
els.searchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault()
    jumpSearch(e.shiftKey ? state.searchIndex - 1 : state.searchIndex + 1)
  } else if (e.key === 'Escape') {
    toggleSearch(false)
  }
})
els.btnSearchPrev.addEventListener('click', () => jumpSearch(state.searchIndex - 1))
els.btnSearchNext.addEventListener('click', () => jumpSearch(state.searchIndex + 1))

window.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
    if (!els.btnSearch.classList.contains('hidden')) {
      e.preventDefault()
      toggleSearch(true)
    }
  } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
    e.preventDefault()
    setDrawerOpen(els.drawer.classList.contains('hidden'))
  }
})

// Directory controls
els.catFilterBar.querySelectorAll('.ov-cat-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.categoryFilter = btn.dataset.cat || 'all'
    els.catFilterBar.querySelectorAll('.ov-cat-btn').forEach((b) => {
      b.classList.toggle('active', b === btn)
    })
    if (state.currentBrowseDir) {
      loadDirectory(state.currentBrowseDir, els.fileFilterInput.value)
    }
  })
})

els.btnDirUp.addEventListener('click', () => {
  if (state.currentParentDir) loadDirectory(state.currentParentDir)
})
els.btnWelcomeDirUp.addEventListener('click', () => {
  if (state.currentParentDir) loadDirectory(state.currentParentDir)
})
els.btnDirGo.addEventListener('click', () => handlePathOrDirInput(els.dirInput.value))
els.dirInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') handlePathOrDirInput(els.dirInput.value)
})

let filterTimer = null
els.fileFilterInput.addEventListener('input', () => {
  clearTimeout(filterTimer)
  filterTimer = setTimeout(() => {
    if (state.currentBrowseDir) loadDirectory(state.currentBrowseDir, els.fileFilterInput.value)
  }, 220)
})

let welcomeFilterTimer = null
els.welcomeDirSearch.addEventListener('input', () => {
  clearTimeout(welcomeFilterTimer)
  welcomeFilterTimer = setTimeout(() => {
    if (state.currentBrowseDir) loadDirectory(state.currentBrowseDir, els.welcomeDirSearch.value)
  }, 220)
})

els.btnPickFile.addEventListener('click', triggerPickFile)
els.btnWelcomePick.addEventListener('click', triggerPickFile)
els.btnQuickOpen.addEventListener('click', () => handlePathOrDirInput(els.quickPathInput.value))
els.quickPathInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') handlePathOrDirInput(els.quickPathInput.value)
})
els.localFileInput.addEventListener('change', (e) => {
  const f = e.target.files?.[0]
  if (f) openLocalDropFile(f)
  e.target.value = ''
})

// Drag & Drop
let dragDepth = 0
window.addEventListener('dragenter', (e) => {
  if (e.dataTransfer?.types?.includes('Files')) {
    dragDepth++
    els.dropOverlay.classList.remove('hidden')
  }
})
window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1)
  if (dragDepth === 0) els.dropOverlay.classList.add('hidden')
})
window.addEventListener('dragover', (e) => e.preventDefault())
window.addEventListener('drop', (e) => {
  e.preventDefault()
  dragDepth = 0
  els.dropOverlay.classList.add('hidden')
  const f = e.dataTransfer?.files?.[0]
  if (f) openLocalDropFile(f)
})

const resizeObserver = new ResizeObserver(() => {
  if (state.fitMode) updateWordScaleLayout()
})
resizeObserver.observe(els.wordScroll)

// Register lifecycle handlers BEFORE connect()
app.ontoolinput = ({ arguments: args }) => {
  if (args?.path) setLoading(true)
}

app.ontoolresult = async (result) => {
  const sc = result?.structuredContent || {}
  if (sc.mode === 'file' && sc.file?.path) {
    await openServerFile(sc.file.path)
    return
  }
  hideOverlay()
  els.welcomeView.classList.remove('hidden')
  els.wordScroll.classList.add('hidden')
  els.richStage.classList.add('hidden')
  updateToolbarForFile(null)
  await refreshState()
  if (sc.dir) await loadDirectory(sc.dir)
}

app.onhostcontextchanged = (ctx) => applyHostCtx(ctx)

async function init() {
  document.documentElement.dataset.readingMode = state.readingMode
  applyStaticLabels()
  await app.connect()
  state.capabilities = app.getHostCapabilities() || {}
  applyHostCtx(app.getHostContext())
  await refreshState()
}

init().catch((err) => {
  showToast(`Init failed: ${err?.message || err}`)
})
