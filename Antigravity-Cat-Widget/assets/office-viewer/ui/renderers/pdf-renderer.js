// Offline PDF renderer built on pdfjs-dist with inline worker (zero external network/worker requests)

import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs'
import * as pdfjsWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs'

if (typeof globalThis.pdfjsWorker === 'undefined') {
  globalThis.pdfjsWorker = pdfjsWorker
}

async function resolveOutlineItems(pdf, outlineNodes, level = 1, out = [], onSelectPage) {
  if (!Array.isArray(outlineNodes) || out.length >= 150) return out
  for (const node of outlineNodes) {
    if (out.length >= 150) break
    let pageNum = null
    try {
      let dest = node.dest
      if (typeof dest === 'string') dest = await pdf.getDestination(dest)
      if (Array.isArray(dest) && dest[0]) {
        const idx = await pdf.getPageIndex(dest[0])
        pageNum = idx + 1
      }
    } catch {}

    const title = String(node.title || '').trim()
    if (title) {
      out.push({
        level: Math.min(level, 3),
        text: pageNum ? `${title} (p.${pageNum})` : title,
        onSelect: pageNum ? () => onSelectPage(pageNum) : undefined,
      })
    }
    if (Array.isArray(node.items) && node.items.length > 0) {
      await resolveOutlineItems(pdf, node.items, level + 1, out, onSelectPage)
    }
  }
  return out
}

export function normalizePdfText(str) {
  return String(str || '').replace(/[\u2E80-\u2FDF]/g, (ch) => ch.normalize('NFKC'))
}

function buildTextLayer(textContent, viewport, layerEl) {
  layerEl.innerHTML = ''
  if (!textContent?.items) return

  for (const item of textContent.items) {
    if (!item.str) continue
    const tx = pdfjsLib.Util.transform(viewport.transform, item.transform)
    const fontHeight = Math.hypot(tx[2], tx[3]) || Math.hypot(tx[0], tx[1]) || 12
    const angle = Math.atan2(tx[1], tx[0])

    const span = document.createElement('span')
    span.textContent = normalizePdfText(item.str)
    span.style.left = `${tx[4]}px`
    span.style.top = `${tx[5] - fontHeight * 0.85}px`
    span.style.fontSize = `${fontHeight}px`

    const styleObj = textContent.styles?.[item.fontName]
    if (styleObj?.fontFamily) {
      span.style.fontFamily = styleObj.fontFamily
    }
    if (Math.abs(angle) > 0.01) {
      span.style.transform = `rotate(${angle}rad)`
    }
    layerEl.appendChild(span)
  }
}

export async function renderPdfDocument({ buffer, hostEl, t, onCopyText, onZoomLabel }) {
  hostEl.innerHTML = ''

  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    isEvalSupported: false,
  })
  const pdf = await loadingTask.promise
  const numPages = pdf.numPages || 0

  const [metaRes, rawOutline, firstPage] = await Promise.all([
    pdf.getMetadata().catch(() => null),
    pdf.getOutline().catch(() => null),
    numPages > 0 ? pdf.getPage(1) : Promise.resolve(null),
  ])

  const defaultViewport = firstPage ? firstPage.getViewport({ scale: 1 }) : { width: 595, height: 842 }

  let mode = 'scroll' // 'scroll' | 'single'
  let currentPage = 1
  let rotation = 0
  let fitMode = true
  let scale = 1
  let disposed = false
  let renderEpoch = 0

  const root = document.createElement('div')
  root.className = 'ov-pdf-root'

  const subbar = document.createElement('div')
  subbar.className = 'ov-subbar'

  const leftCtrls = document.createElement('div')
  leftCtrls.className = 'ov-ppt-controls'

  const btnModeScroll = document.createElement('button')
  btnModeScroll.className = 'ov-btn-sm active'
  btnModeScroll.textContent = t('pdfModeScroll')

  const btnModeSingle = document.createElement('button')
  btnModeSingle.className = 'ov-btn-sm'
  btnModeSingle.textContent = t('pdfModeSingle')

  const btnPrev = document.createElement('button')
  btnPrev.className = 'ov-btn-sm'
  btnPrev.textContent = `← ${t('prevSlide')}`

  const pageInput = document.createElement('input')
  pageInput.type = 'number'
  pageInput.min = '1'
  pageInput.max = String(Math.max(1, numPages))
  pageInput.value = '1'
  pageInput.className = 'ov-pdf-page-input'
  pageInput.title = t('pdfPageJump')

  const pageTotal = document.createElement('span')
  pageTotal.className = 'ov-subbar-meta'
  pageTotal.textContent = `/ ${numPages}`

  const btnNext = document.createElement('button')
  btnNext.className = 'ov-btn-sm'
  btnNext.textContent = `${t('nextSlide')} →`

  leftCtrls.append(btnModeScroll, btnModeSingle, btnPrev, pageInput, pageTotal, btnNext)

  const rightCtrls = document.createElement('div')
  rightCtrls.className = 'ov-ppt-controls'

  const btnRotate = document.createElement('button')
  btnRotate.className = 'ov-btn-sm'
  btnRotate.textContent = `↻ ${t('pdfRotate')}`

  const btnCopyAll = document.createElement('button')
  btnCopyAll.className = 'ov-btn-sm'
  btnCopyAll.textContent = t('pdfCopyText')

  rightCtrls.append(btnRotate, btnCopyAll)
  subbar.append(leftCtrls, rightCtrls)

  const stage = document.createElement('div')
  stage.className = 'ov-pdf-stage'

  root.append(subbar, stage)
  hostEl.appendChild(root)

  const pageSlots = new Map() // pageNum -> { wrap, box, canvas, textLayer, renderedEpoch }
  let io = null

  function computeScale() {
    if (!fitMode) return scale
    const isRotatedSide = rotation === 90 || rotation === 270
    const baseW = isRotatedSide ? defaultViewport.height : defaultViewport.width
    const availW = Math.max(240, stage.clientWidth - 28)
    scale = Math.min(2.2, Math.max(0.35, availW / (baseW || 595)))
    return scale
  }

  function reportZoomLabel() {
    if (typeof onZoomLabel === 'function') {
      onZoomLabel(
        fitMode ? `${t('zoomFit')} ${Math.round(scale * 100)}%` : `${Math.round(scale * 100)}%`
      )
    }
  }

  async function renderSinglePageSlot(pageNum, epoch) {
    const slot = pageSlots.get(pageNum)
    if (!slot || disposed || epoch !== renderEpoch) return
    if (slot.renderedEpoch === epoch) return
    slot.renderedEpoch = epoch

    try {
      const page = await pdf.getPage(pageNum)
      if (disposed || epoch !== renderEpoch) return

      const curScale = computeScale()
      const viewport = page.getViewport({ scale: curScale, rotation })
      const dpr = Math.min(window.devicePixelRatio || 1, 2)

      slot.box.style.width = `${Math.round(viewport.width)}px`
      slot.box.style.height = `${Math.round(viewport.height)}px`

      slot.canvas.width = Math.max(1, Math.floor(viewport.width * dpr))
      slot.canvas.height = Math.max(1, Math.floor(viewport.height * dpr))
      slot.canvas.style.width = `${Math.round(viewport.width)}px`
      slot.canvas.style.height = `${Math.round(viewport.height)}px`

      const ctx = slot.canvas.getContext('2d', { alpha: false })
      const renderCtx = {
        canvasContext: ctx,
        viewport,
        transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
      }
      await page.render(renderCtx).promise
      if (disposed || epoch !== renderEpoch) return

      const textContent = await page.getTextContent()
      if (disposed || epoch !== renderEpoch) return
      buildTextLayer(textContent, viewport, slot.textLayer)
      slot.placeholder.classList.add('hidden')
    } catch {
      // Allow retry if interrupted
      if (slot.renderedEpoch === epoch) slot.renderedEpoch = -1
    }
  }

  function rebuildStage() {
    renderEpoch++
    const epoch = renderEpoch
    if (io) {
      io.disconnect()
      io = null
    }
    stage.innerHTML = ''
    pageSlots.clear()

    btnModeScroll.classList.toggle('active', mode === 'scroll')
    btnModeSingle.classList.toggle('active', mode === 'single')
    btnPrev.disabled = currentPage <= 1
    btnNext.disabled = currentPage >= numPages
    pageInput.value = String(currentPage)

    if (numPages === 0) {
      const empty = document.createElement('div')
      empty.className = 'ov-empty-inline'
      empty.textContent = t('noOutline')
      stage.appendChild(empty)
      return
    }

    const curScale = computeScale()
    reportZoomLabel()

    const isRotatedSide = rotation === 90 || rotation === 270
    const estW = Math.round((isRotatedSide ? defaultViewport.height : defaultViewport.width) * curScale)
    const estH = Math.round((isRotatedSide ? defaultViewport.width : defaultViewport.height) * curScale)

    const pagesToMount = mode === 'single' ? [currentPage] : Array.from({ length: numPages }, (_, i) => i + 1)

    for (const pNum of pagesToMount) {
      const wrap = document.createElement('div')
      wrap.className = 'ov-pdf-page-wrap'
      wrap.dataset.page = String(pNum)

      const box = document.createElement('div')
      box.className = 'ov-pdf-page-box'
      box.style.width = `${estW}px`
      box.style.height = `${estH}px`

      const canvas = document.createElement('canvas')
      canvas.className = 'ov-pdf-canvas'

      const textLayer = document.createElement('div')
      textLayer.className = 'ov-pdf-textlayer'

      const placeholder = document.createElement('div')
      placeholder.className = 'ov-pdf-placeholder'
      placeholder.textContent = t('pdfLoadingPage', { page: pNum })

      box.append(canvas, textLayer, placeholder)

      const pageBadge = document.createElement('div')
      pageBadge.className = 'ov-pdf-page-badge'
      pageBadge.textContent = `${pNum} / ${numPages}`

      wrap.append(box, pageBadge)
      stage.appendChild(wrap)

      pageSlots.set(pNum, { wrap, box, canvas, textLayer, placeholder, renderedEpoch: -1 })
    }

    if (mode === 'single') {
      void renderSinglePageSlot(currentPage, epoch)
      return
    }

    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        (entries) => {
          let topVisiblePage = null
          for (const entry of entries) {
            const pNum = parseInt(entry.target.dataset.page || '0', 10)
            if (entry.isIntersecting && pNum > 0) {
              if (topVisiblePage === null || pNum < topVisiblePage) topVisiblePage = pNum
              void renderSinglePageSlot(pNum, epoch)
              if (pNum + 1 <= numPages) void renderSinglePageSlot(pNum + 1, epoch)
            }
          }
          if (topVisiblePage !== null) {
            currentPage = topVisiblePage
            pageInput.value = String(currentPage)
            btnPrev.disabled = currentPage <= 1
            btnNext.disabled = currentPage >= numPages
          }
        },
        { root: stage, rootMargin: '280px 0px', threshold: 0.05 }
      )
      for (const slot of pageSlots.values()) io.observe(slot.wrap)
    } else {
      for (const pNum of pagesToMount) void renderSinglePageSlot(pNum, epoch)
    }
  }

  function jumpToPage(targetPage) {
    if (numPages <= 0) return
    currentPage = Math.max(1, Math.min(numPages, targetPage))
    pageInput.value = String(currentPage)
    btnPrev.disabled = currentPage <= 1
    btnNext.disabled = currentPage >= numPages

    if (mode === 'single') {
      rebuildStage()
      stage.scrollTop = 0
    } else {
      const slot = pageSlots.get(currentPage)
      if (slot) {
        slot.wrap.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    }
  }

  btnModeScroll.addEventListener('click', () => {
    mode = 'scroll'
    rebuildStage()
    const slot = pageSlots.get(currentPage)
    if (slot) slot.wrap.scrollIntoView({ block: 'start' })
  })
  btnModeSingle.addEventListener('click', () => {
    mode = 'single'
    rebuildStage()
  })
  btnPrev.addEventListener('click', () => jumpToPage(currentPage - 1))
  btnNext.addEventListener('click', () => jumpToPage(currentPage + 1))

  pageInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const val = parseInt(pageInput.value, 10)
      if (Number.isFinite(val)) jumpToPage(val)
    }
  })

  btnRotate.addEventListener('click', () => {
    rotation = (rotation + 90) % 360
    rebuildStage()
  })

  async function extractAllText() {
    const parts = []
    for (let i = 1; i <= numPages; i++) {
      const page = await pdf.getPage(i)
      const content = await page.getTextContent()
      const str = content.items.map((it) => normalizePdfText(it.str)).join(' ').replace(/\s+/g, ' ').trim()
      if (str) parts.push(`--- Page ${i} ---\n${str}`)
    }
    return parts.join('\n\n')
  }

  btnCopyAll.addEventListener('click', async () => {
    const txt = await extractAllText()
    onCopyText(txt)
  })

  const onKeyDown = (e) => {
    if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return
    if (mode === 'single') {
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault()
        jumpToPage(currentPage - 1)
      } else if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault()
        jumpToPage(currentPage + 1)
      }
    }
  }
  window.addEventListener('keydown', onKeyDown)

  let resizeTimer = null
  const ro =
    typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => {
          if (!fitMode) return
          clearTimeout(resizeTimer)
          resizeTimer = setTimeout(() => {
            if (!disposed) rebuildStage()
          }, 120)
        })
      : null
  if (ro) ro.observe(stage)

  rebuildStage()

  let outline = []
  if (Array.isArray(rawOutline) && rawOutline.length > 0) {
    outline = await resolveOutlineItems(pdf, rawOutline, 1, [], jumpToPage)
  } else {
    const cap = Math.min(numPages, 100)
    for (let i = 1; i <= cap; i++) {
      outline.push({
        level: 1,
        text: `Page ${i}`,
        onSelect: () => jumpToPage(i),
      })
    }
  }

  const infoObj = metaRes?.info || {}
  return {
    category: 'pdf',
    scalable: false,
    outline,
    stats: {
      pages: numPages,
      title: infoObj.Title || '',
      author: infoObj.Author || '',
      creator: infoObj.Creator || '',
    },
    setPdfScale(nextFitMode, nextScale) {
      fitMode = nextFitMode
      if (!fitMode && Number.isFinite(nextScale)) {
        scale = Math.min(2.4, Math.max(0.35, nextScale))
      }
      rebuildStage()
    },
    getPdfScaleState() {
      return { fitMode, scale }
    },
    getPlainText() {
      const spans = hostEl.querySelectorAll('.ov-pdf-textlayer span')
      return Array.from(spans)
        .map((s) => s.textContent)
        .join(' ')
    },
    cleanup() {
      disposed = true
      clearTimeout(resizeTimer)
      if (io) io.disconnect()
      if (ro) ro.disconnect()
      window.removeEventListener('keydown', onKeyDown)
      void loadingTask.destroy().catch(() => {})
      hostEl.innerHTML = ''
    },
  }
}
