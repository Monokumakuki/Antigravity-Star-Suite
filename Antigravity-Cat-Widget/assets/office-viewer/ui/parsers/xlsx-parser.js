// Pure JS parser for .xlsx (via JSZip + xml-lite) and .csv / .tsv (RFC4180)

import JSZip from 'jszip'
import { findAll, findChild, findChildren, getText, parseXml } from './xml-lite.js'

const MAX_ROWS_PER_SHEET = 5000
const MAX_COLS_PER_SHEET = 100

// Built-in OOXML date/time number format IDs
const BUILTIN_DATE_NUMFMT_IDS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47])

export function parseDelimitedText(text, ext = '.csv', sheetName = 'Sheet1') {
  const raw = String(text || '').replace(/^\uFEFF/, '')
  const normalizedExt = String(ext || '').toLowerCase()
  let delim = normalizedExt === '.tsv' ? '\t' : ''

  if (!delim) {
    const nl = raw.indexOf('\n')
    const sample = nl >= 0 ? raw.slice(0, nl) : raw.slice(0, 2048)
    const tabs = (sample.match(/\t/g) || []).length
    const commas = (sample.match(/,/g) || []).length
    const semis = (sample.match(/;/g) || []).length
    if (tabs > commas && tabs >= semis) delim = '\t'
    else if (semis > commas && commas === 0) delim = ';'
    else delim = ','
  }

  const rows = []
  let row = []
  let field = ''
  let inQuotes = false
  let nonEmptyCount = 0

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]
    if (inQuotes) {
      if (ch === '"') {
        if (raw[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
      continue
    }
    if (ch === '"' && field === '') {
      inQuotes = true
      continue
    }
    if (ch === delim) {
      if (field.trim()) nonEmptyCount++
      row.push(field)
      field = ''
      continue
    }
    if (ch === '\r') {
      if (raw[i + 1] === '\n') i++
      if (field.trim()) nonEmptyCount++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
      if (rows.length >= MAX_ROWS_PER_SHEET) break
      continue
    }
    if (ch === '\n') {
      if (field.trim()) nonEmptyCount++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
      if (rows.length >= MAX_ROWS_PER_SHEET) break
      continue
    }
    field += ch
  }

  if (rows.length < MAX_ROWS_PER_SHEET && (field.length > 0 || row.length > 0)) {
    if (field.trim()) nonEmptyCount++
    row.push(field)
    rows.push(row)
  }

  // Drop trailing blank line if empty
  if (rows.length > 1) {
    const last = rows[rows.length - 1]
    if (last.length === 1 && last[0] === '') rows.pop()
  }

  let colCount = 0
  for (const r of rows) {
    if (r.length > colCount) colCount = r.length
  }
  colCount = Math.min(colCount, MAX_COLS_PER_SHEET)

  return {
    sheets: [
      {
        name: sheetName,
        rows: rows.map((r) => r.slice(0, colCount)),
        rowCount: rows.length,
        totalRows: rows.length,
        colCount,
        nonEmptyCount,
        merges: [],
        colWidths: [],
        truncated: false,
      },
    ],
  }
}

function colRefToIndex(colLetters) {
  let idx = 0
  const s = colLetters.toUpperCase()
  for (let i = 0; i < s.length; i++) {
    idx = idx * 26 + (s.charCodeAt(i) - 64)
  }
  return idx - 1
}

export function parseCellRef(ref) {
  const m = String(ref || '').match(/^([A-Za-z]+)(\d+)$/)
  if (!m) return null
  return {
    col: colRefToIndex(m[1]),
    row: parseInt(m[2], 10) - 1,
  }
}

export function excelSerialToDateString(serial) {
  const num = Number(serial)
  if (!Number.isFinite(num) || num < 0) return String(serial)
  // Excel 1900 leap-year bug adjustment
  const utcDays = Math.floor(num - (num > 59 ? 25569 : 25568))
  const d = new Date(utcDays * 86400000)
  if (Number.isNaN(d.getTime())) return String(serial)
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function isDateFormatCode(code) {
  if (!code) return false
  const cleaned = String(code)
    .replace(/"[^"]*"/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .toLowerCase()
  return /[ymdh]/.test(cleaned) && !cleaned.includes('0.0')
}

async function readZipText(zip, path) {
  const file = zip.file(path) || zip.file(path.replace(/^\/+/, ''))
  if (!file) return null
  return await file.async('string')
}

function parseSharedStrings(xmlText) {
  if (!xmlText) return []
  const doc = parseXml(xmlText)
  const siNodes = findAll(doc, 'si')
  return siNodes.map((si) => {
    const tDirect = findChild(si, 't')
    if (tDirect) return getText(tDirect)
    const runs = findChildren(si, 'r')
    if (runs.length > 0) {
      return runs.map((r) => getText(findChild(r, 't'))).join('')
    }
    return getText(si)
  })
}

function parseDateStyleIndices(xmlText) {
  const dateStyleIds = new Set()
  if (!xmlText) return dateStyleIds
  const doc = parseXml(xmlText)
  const customDateNumFmtIds = new Set()
  for (const numFmt of findAll(doc, 'numFmt')) {
    const id = parseInt(numFmt.attrs.numFmtId || '', 10)
    if (Number.isFinite(id) && isDateFormatCode(numFmt.attrs.formatCode)) {
      customDateNumFmtIds.add(id)
    }
  }
  const cellXfs = findAll(doc, 'cellXfs')[0]
  if (cellXfs) {
    const xfs = findChildren(cellXfs, 'xf')
    xfs.forEach((xf, idx) => {
      const fmtId = parseInt(xf.attrs.numFmtId || '', 10)
      if (BUILTIN_DATE_NUMFMT_IDS.has(fmtId) || customDateNumFmtIds.has(fmtId)) {
        dateStyleIds.add(idx)
      }
    })
  }
  return dateStyleIds
}

function parseRelationships(xmlText) {
  const rels = new Map()
  if (!xmlText) return rels
  const doc = parseXml(xmlText)
  for (const rel of findAll(doc, 'Relationship')) {
    if (rel.attrs.Id && rel.attrs.Target) {
      rels.set(rel.attrs.Id, rel.attrs.Target)
    }
  }
  return rels
}

function resolveSheetZipPath(target) {
  const clean = String(target || '').replace(/^\/+/, '')
  if (clean.startsWith('xl/')) return clean
  return `xl/${clean.replace(/^\.\//, '')}`
}

export async function parseXlsxBuffer(arrayBuffer) {
  const zip = await JSZip.loadAsync(arrayBuffer)
  const workbookXml = await readZipText(zip, 'xl/workbook.xml')
  if (!workbookXml) throw new Error('Invalid .xlsx archive: missing xl/workbook.xml')

  const relsXml = await readZipText(zip, 'xl/_rels/workbook.xml.rels')
  const rels = parseRelationships(relsXml)
  const sharedStrings = parseSharedStrings(await readZipText(zip, 'xl/sharedStrings.xml'))
  const dateStyles = parseDateStyleIndices(await readZipText(zip, 'xl/styles.xml'))

  const wbDoc = parseXml(workbookXml)
  const sheetNodes = findAll(wbDoc, 'sheet')
  const sheets = []

  for (let sIdx = 0; sIdx < sheetNodes.length; sIdx++) {
    const sNode = sheetNodes[sIdx]
    const name = sNode.attrs.name || `Sheet${sIdx + 1}`
    const rid = sNode.attrs['r:id'] || sNode.attrs.id
    const target = rels.get(rid) || `worksheets/sheet${sIdx + 1}.xml`
    const sheetPath = resolveSheetZipPath(target)
    const sheetXml = await readZipText(zip, sheetPath)
    if (!sheetXml) continue

    const sDoc = parseXml(sheetXml)

    const colWidths = []
    for (const colNode of findAll(sDoc, 'col')) {
      const min = parseInt(colNode.attrs.min || '1', 10) - 1
      const max = parseInt(colNode.attrs.max || '1', 10) - 1
      const width = parseFloat(colNode.attrs.width || '0')
      if (width > 0) {
        for (let c = min; c <= Math.min(max, MAX_COLS_PER_SHEET - 1); c++) {
          colWidths[c] = Math.round(Math.min(Math.max(width * 8, 56), 340))
        }
      }
    }

    const merges = []
    for (const mc of findAll(sDoc, 'mergeCell')) {
      const ref = mc.attrs.ref || ''
      const [startStr, endStr] = ref.split(':')
      const s = parseCellRef(startStr)
      const e = parseCellRef(endStr)
      if (s && e && s.row < MAX_ROWS_PER_SHEET && s.col < MAX_COLS_PER_SHEET) {
        merges.push({
          sRow: s.row,
          sCol: s.col,
          eRow: Math.min(e.row, MAX_ROWS_PER_SHEET - 1),
          eCol: Math.min(e.col, MAX_COLS_PER_SHEET - 1),
        })
      }
    }

    const rowNodes = findAll(sDoc, 'row')
    const totalRows = rowNodes.length
    const grid = []
    let maxCol = 0
    let maxRow = 0
    let nonEmptyCount = 0
    let truncated = false

    for (let rIdx = 0; rIdx < rowNodes.length; rIdx++) {
      const rowNode = rowNodes[rIdx]
      const rAttr = parseInt(rowNode.attrs.r || '', 10)
      const rowNum = Number.isFinite(rAttr) && rAttr > 0 ? rAttr - 1 : rIdx
      if (rowNum >= MAX_ROWS_PER_SHEET) {
        truncated = true
        continue
      }
      if (!grid[rowNum]) grid[rowNum] = []
      const cells = findChildren(rowNode, 'c')
      let fallbackCol = 0
      for (const cell of cells) {
        const refPos = parseCellRef(cell.attrs.r)
        const colNum = refPos ? refPos.col : fallbackCol
        fallbackCol = colNum + 1
        if (colNum < 0 || colNum >= MAX_COLS_PER_SHEET) continue

        const cellType = cell.attrs.t || ''
        const styleIdx = parseInt(cell.attrs.s || '', 10)
        const vNode = findChild(cell, 'v')
        const isNode = findChild(cell, 'is')
        let val = ''

        if (cellType === 's') {
          const idx = parseInt(getText(vNode), 10)
          val = Number.isFinite(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : ''
        } else if (cellType === 'inlineStr') {
          val = getText(isNode)
        } else if (cellType === 'b') {
          val = getText(vNode) === '1' ? 'TRUE' : 'FALSE'
        } else if (cellType === 'str' || cellType === 'e') {
          val = getText(vNode)
        } else {
          const rawVal = getText(vNode)
          if (rawVal !== '' && Number.isFinite(styleIdx) && dateStyles.has(styleIdx) && !Number.isNaN(Number(rawVal))) {
            val = excelSerialToDateString(Number(rawVal))
          } else {
            val = rawVal
          }
        }

        if (val !== '') {
          nonEmptyCount++
          if (colNum + 1 > maxCol) maxCol = colNum + 1
          if (rowNum + 1 > maxRow) maxRow = rowNum + 1
        }
        grid[rowNum][colNum] = val
      }
    }

    const normalizedRows = []
    for (let r = 0; r < maxRow; r++) {
      const srcRow = grid[r] || []
      const outRow = new Array(maxCol)
      for (let c = 0; c < maxCol; c++) {
        outRow[c] = srcRow[c] !== undefined ? srcRow[c] : ''
      }
      normalizedRows.push(outRow)
    }

    sheets.push({
      name,
      rows: normalizedRows,
      rowCount: normalizedRows.length,
      totalRows: Math.max(totalRows, normalizedRows.length),
      colCount: maxCol,
      nonEmptyCount,
      merges,
      colWidths,
      truncated,
    })
  }

  return { sheets }
}
