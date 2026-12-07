// Pure JS PowerPoint (.pptx) parser via JSZip + xml-lite

import JSZip from 'jszip'
import { findAll, findChild, findChildren, getText, parseXml } from './xml-lite.js'

const DEFAULT_SLIDE_W = 9144000
const DEFAULT_SLIDE_H = 5143500

const IMAGE_MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
}

async function readZipText(zip, path) {
  const file = zip.file(path) || zip.file(path.replace(/^\/+/, ''))
  if (!file) return null
  return await file.async('string')
}

function parseRelationships(xmlText) {
  const map = new Map()
  if (!xmlText) return map
  const doc = parseXml(xmlText)
  for (const rel of findAll(doc, 'Relationship')) {
    if (rel.attrs.Id && rel.attrs.Target) {
      map.set(rel.attrs.Id, { target: rel.attrs.Target, type: rel.attrs.Type || '' })
    }
  }
  return map
}

function resolvePptPath(baseDir, target) {
  if (!target) return ''
  const clean = target.replace(/\\/g, '/')
  if (clean.startsWith('/')) return clean.slice(1)
  const stack = baseDir ? baseDir.split('/').filter(Boolean) : []
  for (const seg of clean.split('/')) {
    if (!seg || seg === '.') continue
    if (seg === '..') stack.pop()
    else stack.push(seg)
  }
  return stack.join('/')
}

function parseThemeColors(xmlText) {
  const colors = {
    dk1: '#1F2328',
    lt1: '#FFFFFF',
    dk2: '#1F497D',
    lt2: '#EEECE1',
    accent1: '#4472C4',
    accent2: '#ED7D31',
    accent3: '#A5A5A5',
    accent4: '#FFC000',
    accent5: '#5B9BD5',
    accent6: '#70AD47',
    tx1: '#1F2328',
    bg1: '#FFFFFF',
  }
  if (!xmlText) return colors
  const doc = parseXml(xmlText)
  const clrScheme = findAll(doc, 'clrScheme')[0]
  if (!clrScheme) return colors
  for (const child of clrScheme.children) {
    const srgb = findChild(child, 'srgbClr')
    const sys = findChild(child, 'sysClr')
    const hex = srgb?.attrs.val || sys?.attrs.lastClr
    if (hex && /^[0-9a-fA-F]{6}$/.test(hex)) {
      colors[child.local] = `#${hex}`
    }
  }
  colors.tx1 = colors.dk1
  colors.bg1 = colors.lt1
  return colors
}

function resolveColorNode(fillNode, themeColors) {
  if (!fillNode) return ''
  const solid = fillNode.local === 'solidFill' ? fillNode : findChild(fillNode, 'solidFill')
  if (!solid) return ''
  const srgb = findChild(solid, 'srgbClr')
  if (srgb?.attrs.val && /^[0-9a-fA-F]{6}$/.test(srgb.attrs.val)) {
    return `#${srgb.attrs.val}`
  }
  const scheme = findChild(solid, 'schemeClr')
  if (scheme?.attrs.val && themeColors[scheme.attrs.val]) {
    return themeColors[scheme.attrs.val]
  }
  return ''
}

function extractTransform(node, slideW, slideH) {
  const spPr = findChild(node, 'spPr')
  const xfrm = findChild(spPr, 'xfrm') || findChild(node, 'xfrm')
  if (!xfrm) return null
  const off = findChild(xfrm, 'off')
  const ext = findChild(xfrm, 'ext')
  if (!off || !ext) return null
  const x = parseInt(off.attrs.x || '0', 10)
  const y = parseInt(off.attrs.y || '0', 10)
  const cx = parseInt(ext.attrs.cx || '0', 10)
  const cy = parseInt(ext.attrs.cy || '0', 10)
  if (!cx && !cy) return null
  return {
    x: Number(((x / slideW) * 100).toFixed(2)),
    y: Number(((y / slideH) * 100).toFixed(2)),
    w: Number(((cx / slideW) * 100).toFixed(2)),
    h: Number(((cy / slideH) * 100).toFixed(2)),
  }
}

function parseParagraphs(txBody, themeColors) {
  if (!txBody) return []
  const paras = []
  for (const p of findChildren(txBody, 'p')) {
    const pPr = findChild(p, 'pPr')
    const algn = pPr?.attrs.algn || ''
    const align = algn === 'ctr' ? 'center' : algn === 'r' ? 'right' : 'left'
    const hasBullet = Boolean(findChild(pPr, 'buChar') || findChild(pPr, 'buAutoNum'))
    const buChar = findChild(pPr, 'buChar')?.attrs.char || (hasBullet ? '•' : '')

    const runs = []
    for (const child of p.children) {
      if (child.local === 'r') {
        const rPr = findChild(child, 'rPr')
        const tNode = findChild(child, 't')
        const text = getText(tNode)
        if (!text) continue
        const szRaw = parseInt(rPr?.attrs.sz || '0', 10)
        const fontSizePt = szRaw > 0 ? Math.round(szRaw / 100) : 0
        const bold = rPr?.attrs.b === '1' || rPr?.attrs.b === 'true'
        const italic = rPr?.attrs.i === '1' || rPr?.attrs.i === 'true'
        const color = resolveColorNode(rPr, themeColors)
        runs.push({ text, fontSizePt, bold, italic, color })
      } else if (child.local === 'br') {
        runs.push({ text: '\n', fontSizePt: 0, bold: false, italic: false, color: '' })
      } else if (child.local === 'fld') {
        const text = getText(findChild(child, 't'))
        if (text) runs.push({ text, fontSizePt: 0, bold: false, italic: false, color: '' })
      }
    }

    const plain = runs.map((r) => r.text).join('')
    if (plain.trim() || paras.length > 0) {
      paras.push({ align, bullet: buChar, runs, text: plain })
    }
  }
  return paras
}

async function resolveImageDataUrl(zip, rels, baseDir, embedId) {
  if (!embedId) return ''
  const rel = rels.get(embedId)
  if (!rel) return ''
  const mediaPath = resolvePptPath(baseDir, rel.target)
  const file = zip.file(mediaPath)
  if (!file) return ''
  const ext = mediaPath.split('.').pop()?.toLowerCase() || ''
  const mime = IMAGE_MIME[ext]
  if (!mime) return ''
  const b64 = await file.async('base64')
  return `data:${mime};base64,${b64}`
}

async function parseShapeTree(treeNode, ctx) {
  const { zip, rels, slideDir, slideW, slideH, themeColors } = ctx
  const elements = []
  if (!treeNode?.children) return elements

  for (const child of treeNode.children) {
    if (child.local === 'sp') {
      const box = extractTransform(child, slideW, slideH)
      if (!box) continue
      const nvSpPr = findChild(child, 'nvSpPr')
      const ph = findAll(nvSpPr, 'ph')[0]
      const placeholderType = ph?.attrs.type || ''
      const spPr = findChild(child, 'spPr')
      const fill = resolveColorNode(spPr, themeColors)
      const ln = findChild(spPr, 'ln')
      const stroke = resolveColorNode(ln, themeColors)
      const txBody = findChild(child, 'txBody')
      const paragraphs = parseParagraphs(txBody, themeColors)
      const plainText = paragraphs.map((p) => p.text).join('\n').trim()
      if (!plainText && !fill && !stroke) continue
      elements.push({
        kind: 'shape',
        placeholderType,
        ...box,
        fill,
        stroke,
        paragraphs,
        plainText,
      })
    } else if (child.local === 'pic') {
      const box = extractTransform(child, slideW, slideH)
      if (!box) continue
      const blipFill = findChild(child, 'blipFill')
      const blip = findChild(blipFill, 'blip')
      const embedId = blip?.attrs['r:embed'] || blip?.attrs.embed || ''
      const dataUrl = await resolveImageDataUrl(zip, rels, slideDir, embedId)
      if (dataUrl) {
        elements.push({ kind: 'image', ...box, src: dataUrl })
      }
    } else if (child.local === 'graphicFrame') {
      const box = extractTransform(child, slideW, slideH)
      const tbl = findAll(child, 'tbl')[0]
      if (box && tbl) {
        const rows = []
        for (const tr of findChildren(tbl, 'tr')) {
          const rowCells = []
          for (const tc of findChildren(tr, 'tc')) {
            const paras = parseParagraphs(findChild(tc, 'txBody'), themeColors)
            rowCells.push(paras.map((p) => p.text).join('\n').trim())
          }
          rows.push(rowCells)
        }
        elements.push({ kind: 'table', ...box, rows })
      }
    } else if (child.local === 'grpSp') {
      const nested = await parseShapeTree(child, ctx)
      elements.push(...nested)
    }
  }
  return elements
}

export async function parsePptxBuffer(arrayBuffer) {
  const zip = await JSZip.loadAsync(arrayBuffer)
  const presXml = await readZipText(zip, 'ppt/presentation.xml')
  const presRels = parseRelationships(await readZipText(zip, 'ppt/_rels/presentation.xml.rels'))
  const themeColors = parseThemeColors(await readZipText(zip, 'ppt/theme/theme1.xml'))

  let slideWidth = DEFAULT_SLIDE_W
  let slideHeight = DEFAULT_SLIDE_H
  const slidePaths = []

  if (presXml) {
    const pDoc = parseXml(presXml)
    const sldSz = findAll(pDoc, 'sldSz')[0]
    if (sldSz) {
      const cx = parseInt(sldSz.attrs.cx || '', 10)
      const cy = parseInt(sldSz.attrs.cy || '', 10)
      if (cx > 0 && cy > 0) {
        slideWidth = cx
        slideHeight = cy
      }
    }
    for (const sldId of findAll(pDoc, 'sldId')) {
      const rid = sldId.attrs['r:id'] || sldId.attrs.id
      const rel = presRels.get(rid)
      if (rel?.target) {
        slidePaths.push(resolvePptPath('ppt', rel.target))
      }
    }
  }

  if (slidePaths.length === 0) {
    const discovered = Object.keys(zip.files)
      .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
      .sort((a, b) => {
        const na = parseInt(a.match(/(\d+)\.xml$/)?.[1] || '0', 10)
        const nb = parseInt(b.match(/(\d+)\.xml$/)?.[1] || '0', 10)
        return na - nb
      })
    slidePaths.push(...discovered)
  }

  const slides = []
  for (let i = 0; i < slidePaths.length; i++) {
    const slidePath = slidePaths[i]
    const slideXml = await readZipText(zip, slidePath)
    if (!slideXml) continue

    const slideFile = slidePath.split('/').pop()
    const slideDir = slidePath.split('/').slice(0, -1).join('/')
    const relsPath = `${slideDir}/_rels/${slideFile}.rels`
    const rels = parseRelationships(await readZipText(zip, relsPath))

    const sDoc = parseXml(slideXml)
    const bgNode = findAll(sDoc, 'bg')[0]
    const bgPr = findChild(bgNode, 'bgPr')
    const background = resolveColorNode(bgPr, themeColors) || '#FFFFFF'

    const spTree = findAll(sDoc, 'spTree')[0]
    const elements = await parseShapeTree(spTree, {
      zip,
      rels,
      slideDir,
      slideW: slideWidth,
      slideH: slideHeight,
      themeColors,
    })

    // Notes slide
    let notes = ''
    for (const rel of rels.values()) {
      if (rel.type.includes('notesSlide') || rel.target.includes('notesSlide')) {
        const notesPath = resolvePptPath(slideDir, rel.target)
        const notesXml = await readZipText(zip, notesPath)
        if (notesXml) {
          const nDoc = parseXml(notesXml)
          const txBodies = findAll(nDoc, 'txBody')
          const parts = []
          for (const tb of txBodies) {
            const t = parseParagraphs(tb, themeColors)
              .map((p) => p.text)
              .join('\n')
              .trim()
            if (t && !/^\d+$/.test(t)) parts.push(t)
          }
          notes = parts.join('\n\n').trim()
        }
        break
      }
    }

    // Derive slide title from title/ctrTitle placeholder or first non-empty text
    let title = ''
    for (const el of elements) {
      if (el.kind === 'shape' && (el.placeholderType === 'title' || el.placeholderType === 'ctrTitle') && el.plainText) {
        title = el.plainText.split('\n')[0].trim()
        break
      }
    }
    if (!title) {
      const firstTextEl = elements.find((el) => el.kind === 'shape' && el.plainText)
      if (firstTextEl) title = firstTextEl.plainText.split('\n')[0].trim()
    }

    const plainText = elements
      .map((el) => {
        if (el.kind === 'shape') return el.plainText
        if (el.kind === 'table') return el.rows.map((r) => r.join(' ')).join('\n')
        return ''
      })
      .filter(Boolean)
      .join('\n')

    slides.push({
      index: i + 1,
      title: title || `Slide ${i + 1}`,
      background,
      elements,
      notes,
      plainText,
    })
  }

  return {
    slideWidth,
    slideHeight,
    aspectRatio: Number((slideWidth / slideHeight).toFixed(4)),
    slides,
  }
}
