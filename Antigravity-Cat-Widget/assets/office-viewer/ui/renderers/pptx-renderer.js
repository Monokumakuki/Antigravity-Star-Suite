// PowerPoint (.pptx) renderer with slide deck mode, continuous scroll mode, speaker notes, and keyboard navigation

import { parsePptxBuffer } from '../parsers/pptx-parser.js'

function createSlideDom(slide, aspectRatio) {
  const card = document.createElement('div')
  card.className = 'ov-slide-card'
  card.dataset.slideIndex = String(slide.index)

  const canvas = document.createElement('div')
  canvas.className = 'ov-slide-canvas'
  canvas.style.aspectRatio = String(aspectRatio || 1.7778)
  canvas.style.background = slide.background || '#FFFFFF'

  for (const el of slide.elements || []) {
    if (el.kind === 'shape') {
      const box = document.createElement('div')
      box.className = 'ov-slide-el ov-slide-shape'
      box.style.left = `${el.x}%`
      box.style.top = `${el.y}%`
      box.style.width = `${el.w}%`
      box.style.height = `${el.h}%`
      if (el.fill) box.style.backgroundColor = el.fill
      if (el.stroke) box.style.border = `1px solid ${el.stroke}`

      for (const p of el.paragraphs || []) {
        const pEl = document.createElement('div')
        pEl.className = 'ov-slide-p'
        pEl.style.textAlign = p.align || 'left'
        if (p.bullet) {
          const bSpan = document.createElement('span')
          bSpan.className = 'ov-slide-bullet'
          bSpan.textContent = `${p.bullet} `
          pEl.appendChild(bSpan)
        }
        for (const r of p.runs || []) {
          const span = document.createElement('span')
          span.textContent = r.text
          if (r.fontSizePt > 0) {
            // Scale font relative to compact side-pane canvas
            span.style.fontSize = `${Math.max(10, Math.min(34, Math.round(r.fontSizePt * 0.72)))}px`
          }
          if (r.bold) span.style.fontWeight = '700'
          if (r.italic) span.style.fontStyle = 'italic'
          if (r.color) span.style.color = r.color
          pEl.appendChild(span)
        }
        box.appendChild(pEl)
      }
      canvas.appendChild(box)
    } else if (el.kind === 'image') {
      const img = document.createElement('img')
      img.className = 'ov-slide-el ov-slide-img'
      img.src = el.src
      img.alt = ''
      img.style.left = `${el.x}%`
      img.style.top = `${el.y}%`
      img.style.width = `${el.w}%`
      img.style.height = `${el.h}%`
      canvas.appendChild(img)
    } else if (el.kind === 'table') {
      const wrap = document.createElement('div')
      wrap.className = 'ov-slide-el ov-slide-table-wrap'
      wrap.style.left = `${el.x}%`
      wrap.style.top = `${el.y}%`
      wrap.style.width = `${el.w}%`
      wrap.style.height = `${el.h}%`

      const tbl = document.createElement('table')
      tbl.className = 'ov-slide-table'
      for (let rIdx = 0; rIdx < (el.rows || []).length; rIdx++) {
        const tr = document.createElement('tr')
        for (const cell of el.rows[rIdx]) {
          const td = document.createElement(rIdx === 0 ? 'th' : 'td')
          td.textContent = cell
          tr.appendChild(td)
        }
        tbl.appendChild(tr)
      }
      wrap.appendChild(tbl)
      canvas.appendChild(wrap)
    }
  }

  card.appendChild(canvas)
  return card
}

export async function renderPresentationDocument({ buffer, hostEl, t }) {
  hostEl.innerHTML = ''
  const deck = await parsePptxBuffer(buffer)
  const slides = deck.slides || []

  let mode = 'deck' // 'deck' | 'scroll'
  let activeSlide = 0
  let showNotes = true
  let zoomPct = 100

  const root = document.createElement('div')
  root.className = 'ov-ppt-root'

  const subbar = document.createElement('div')
  subbar.className = 'ov-subbar'

  const leftCtrls = document.createElement('div')
  leftCtrls.className = 'ov-ppt-controls'
  const btnModeDeck = document.createElement('button')
  btnModeDeck.className = 'ov-btn-sm active'
  btnModeDeck.textContent = t('modeSlide')
  const btnModeScroll = document.createElement('button')
  btnModeScroll.className = 'ov-btn-sm'
  btnModeScroll.textContent = t('modeScroll')
  const btnPrev = document.createElement('button')
  btnPrev.className = 'ov-btn-sm'
  btnPrev.textContent = `← ${t('prevSlide')}`
  const pageIndicator = document.createElement('span')
  pageIndicator.className = 'ov-subbar-meta'
  const btnNext = document.createElement('button')
  btnNext.className = 'ov-btn-sm'
  btnNext.textContent = `${t('nextSlide')} →`
  leftCtrls.append(btnModeDeck, btnModeScroll, btnPrev, pageIndicator, btnNext)

  const rightCtrls = document.createElement('div')
  rightCtrls.className = 'ov-ppt-controls'
  const btnNotes = document.createElement('button')
  btnNotes.className = 'ov-btn-sm active'
  btnNotes.textContent = t('speakerNotes')
  rightCtrls.append(btnNotes)

  subbar.append(leftCtrls, rightCtrls)

  const stage = document.createElement('div')
  stage.className = 'ov-ppt-stage'

  const notesBox = document.createElement('div')
  notesBox.className = 'ov-ppt-notes'

  root.append(subbar, stage, notesBox)
  hostEl.appendChild(root)

  function renderStage() {
    stage.innerHTML = ''
    btnModeDeck.classList.toggle('active', mode === 'deck')
    btnModeScroll.classList.toggle('active', mode === 'scroll')
    btnNotes.classList.toggle('active', showNotes)

    if (slides.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'ov-empty-inline'
      empty.textContent = t('noSlides')
      stage.appendChild(empty)
      pageIndicator.textContent = '0 / 0'
      notesBox.classList.add('hidden')
      return
    }

    pageIndicator.textContent = `${activeSlide + 1} / ${slides.length}`
    btnPrev.disabled = mode !== 'deck' || activeSlide <= 0
    btnNext.disabled = mode !== 'deck' || activeSlide >= slides.length - 1

    if (mode === 'deck') {
      const s = slides[activeSlide]
      const card = createSlideDom(s, deck.aspectRatio)
      card.style.width = `${Math.min(100, zoomPct)}%`
      stage.appendChild(card)
      if (showNotes) {
        notesBox.classList.remove('hidden')
        notesBox.innerHTML = `<div class="ov-notes-title">${t('speakerNotes')} (${s.index}/${slides.length})</div><div class="ov-notes-body"></div>`
        notesBox.querySelector('.ov-notes-body').textContent = s.notes || t('noNotes')
      } else {
        notesBox.classList.add('hidden')
      }
    } else {
      notesBox.classList.add('hidden')
      for (const s of slides) {
        const wrap = document.createElement('div')
        wrap.className = 'ov-slide-scroll-item'
        wrap.style.width = `${Math.min(100, zoomPct)}%`
        const head = document.createElement('div')
        head.className = 'ov-slide-num-tag'
        head.textContent = `#${s.index} · ${s.title}`
        wrap.append(head, createSlideDom(s, deck.aspectRatio))
        if (showNotes && s.notes) {
          const n = document.createElement('div')
          n.className = 'ov-slide-inline-note'
          n.textContent = `${t('speakerNotes')}: ${s.notes}`
          wrap.appendChild(n)
        }
        stage.appendChild(wrap)
      }
    }
  }

  function goToSlide(idx) {
    if (slides.length === 0) return
    activeSlide = Math.max(0, Math.min(slides.length - 1, idx))
    if (mode === 'deck') {
      renderStage()
    } else {
      const card = stage.querySelector(`[data-slide-index="${activeSlide + 1}"]`)
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  btnModeDeck.addEventListener('click', () => {
    mode = 'deck'
    renderStage()
  })
  btnModeScroll.addEventListener('click', () => {
    mode = 'scroll'
    renderStage()
  })
  btnPrev.addEventListener('click', () => goToSlide(activeSlide - 1))
  btnNext.addEventListener('click', () => goToSlide(activeSlide + 1))
  btnNotes.addEventListener('click', () => {
    showNotes = !showNotes
    renderStage()
  })

  const onKeyDown = (e) => {
    if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return
    if (mode === 'deck') {
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault()
        goToSlide(activeSlide - 1)
      } else if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault()
        goToSlide(activeSlide + 1)
      }
    }
  }
  window.addEventListener('keydown', onKeyDown)

  renderStage()

  const outline = slides.map((s, idx) => ({
    level: 1,
    text: `${s.index}. ${s.title}`,
    onSelect: () => goToSlide(idx),
  }))

  let totalChars = 0
  let totalImages = 0
  let totalNotes = 0
  for (const s of slides) {
    totalChars += (s.plainText || '').replace(/\s+/g, '').length
    if (s.notes) totalNotes++
    for (const el of s.elements || []) {
      if (el.kind === 'image') totalImages++
    }
  }

  return {
    category: 'presentation',
    scalable: false,
    outline,
    stats: {
      slides: slides.length,
      images: totalImages,
      notesSlides: totalNotes,
      charsNoSpace: totalChars,
    },
    setZoomPct(nextPct) {
      zoomPct = Math.max(50, Math.min(100, nextPct))
      renderStage()
    },
    getPlainText() {
      return slides
        .map((s) => `# Slide ${s.index}: ${s.title}\n${s.plainText}${s.notes ? `\n[Notes] ${s.notes}` : ''}`)
        .join('\n\n')
    },
    cleanup() {
      window.removeEventListener('keydown', onKeyDown)
      hostEl.innerHTML = ''
    },
  }
}
