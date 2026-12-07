// Word (.docx) renderer using docx-preview + outline & document statistics extraction

import { renderAsync } from 'docx-preview'
import JSZip from 'jszip'

if (typeof globalThis.JSZip === 'undefined') {
  globalThis.JSZip = JSZip
}

export function extractWordOutline(container) {
  const items = []
  const seen = new Set()
  const candidates = container.querySelectorAll('h1, h2, h3, h4, p')

  for (const node of candidates) {
    const text = (node.textContent || '').replace(/\s+/g, ' ').trim()
    if (!text || text.length > 90) continue
    const tag = node.tagName.toLowerCase()
    let level = 0
    if (tag === 'h1') level = 1
    else if (tag === 'h2') level = 2
    else if (tag === 'h3' || tag === 'h4') level = 3
    else {
      const style = window.getComputedStyle(node)
      const isCentered = style.textAlign === 'center'
      const isHeadingPattern = /^(第[一二三四五六七八九十百零\d]+[章节部分条款]|[一二三四五六七八九十]+、|（[一二三四五六七八九十]+）|\d+\.\d*\s+\S)/.test(
        text
      )
      const hasStrong = Boolean(node.querySelector('strong, b')) || Number(style.fontWeight) >= 600
      if (isCentered && text.length <= 45) level = 1
      else if (isHeadingPattern && (hasStrong || text.length <= 42)) level = text.startsWith('（') ? 3 : 2
    }
    if (!level) continue
    const key = `${level}:${text}`
    if (seen.has(key)) continue
    seen.add(key)
    items.push({ level, text, node })
    if (items.length >= 100) break
  }
  return items
}

export function computeWordStats(container) {
  const pages = container.querySelectorAll('section.docx').length || 1
  const paragraphs = container.querySelectorAll('p').length
  const tables = container.querySelectorAll('table').length
  const rawText = container.innerText || container.textContent || ''
  const charsNoSpace = rawText.replace(/\s+/g, '').length
  const cjkCount = (rawText.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) || []).length
  const latinWords = (rawText.replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, ' ').match(/[A-Za-z0-9_'-]+/g) || []).length
  return {
    pages,
    paragraphs,
    tables,
    charsNoSpace,
    wordsApprox: cjkCount + latinWords,
  }
}

export async function renderWordDocument({ buffer, hostEl, styleEl }) {
  styleEl.innerHTML = ''
  hostEl.innerHTML = ''

  await renderAsync(buffer, hostEl, styleEl, {
    className: 'docx',
    inWrapper: true,
    ignoreWidth: false,
    ignoreHeight: false,
    ignoreFonts: false,
    breakPages: true,
    useBase64URL: true,
    renderHeaders: true,
    renderFooters: true,
    renderFootnotes: true,
    renderEndnotes: true,
  })

  const outline = extractWordOutline(hostEl)
  const stats = computeWordStats(hostEl)

  return {
    category: 'word',
    scalable: true,
    outline,
    stats,
    getNaturalSize() {
      const sections = hostEl.querySelectorAll('section.docx')
      const wrapper = hostEl.querySelector('.docx-wrapper')
      if (sections.length > 0) {
        let maxW = 0
        for (const sec of sections) maxW = Math.max(maxW, sec.offsetWidth || sec.scrollWidth || 0)
        return {
          w: maxW || 794,
          h: (wrapper ? wrapper.scrollHeight : hostEl.scrollHeight) || 1123,
        }
      }
      return {
        w: hostEl.scrollWidth || 794,
        h: hostEl.scrollHeight || 1123,
      }
    },
    getPlainText() {
      return hostEl.innerText || hostEl.textContent || ''
    },
    cleanup() {
      styleEl.innerHTML = ''
      hostEl.innerHTML = ''
    },
  }
}
