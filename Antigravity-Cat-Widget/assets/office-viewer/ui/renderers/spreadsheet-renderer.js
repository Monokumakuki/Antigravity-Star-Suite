// Spreadsheet (.xlsx / .csv / .tsv) renderer with multi-sheet tabs, sorting, filter, merges, and CSV export

import { parseDelimitedText, parseXlsxBuffer } from '../parsers/xlsx-parser.js'

function colIndexToLetters(idx) {
  let n = idx + 1
  let s = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    s = String.fromCharCode(65 + rem) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

function escapeCsvCell(val) {
  const s = String(val ?? '')
  if (/[",\r\n]/.test(s)) {
    return `"${s.replaceAll('"', '""')}"`
  }
  return s
}

function buildMergeMap(merges = []) {
  const origins = new Map()
  const hidden = new Set()
  for (const m of merges) {
    const rowSpan = m.eRow - m.sRow + 1
    const colSpan = m.eCol - m.sCol + 1
    if (rowSpan <= 1 && colSpan <= 1) continue
    origins.set(`${m.sRow}:${m.sCol}`, { rowSpan, colSpan })
    for (let r = m.sRow; r <= m.eRow; r++) {
      for (let c = m.sCol; c <= m.eCol; c++) {
        if (r === m.sRow && c === m.sCol) continue
        hidden.add(`${r}:${c}`)
      }
    }
  }
  return { origins, hidden }
}

export async function renderSpreadsheetDocument({ buffer, ext, fileName, hostEl, t, onToast, onCopyText }) {
  hostEl.innerHTML = ''
  const lowerExt = String(ext || '').toLowerCase()
  const parsed =
    lowerExt === '.csv' || lowerExt === '.tsv'
      ? parseDelimitedText(new TextDecoder('utf-8').decode(buffer), lowerExt, fileName || 'Table')
      : await parseXlsxBuffer(buffer)

  const sheets = parsed.sheets || []
  let activeIdx = 0
  let sortCol = -1
  let sortDir = 0 // 0=none, 1=asc, -1=desc
  let rowFilter = ''

  const root = document.createElement('div')
  root.className = 'ov-sheet-root'

  const subbar = document.createElement('div')
  subbar.className = 'ov-subbar'

  const tabsWrap = document.createElement('div')
  tabsWrap.className = 'ov-sheet-tabs'

  const actionsWrap = document.createElement('div')
  actionsWrap.className = 'ov-sheet-actions'

  const filterInput = document.createElement('input')
  filterInput.type = 'search'
  filterInput.className = 'ov-sheet-filter'
  filterInput.placeholder = t('searchPlaceholder')

  const metaSpan = document.createElement('span')
  metaSpan.className = 'ov-subbar-meta'

  const btnCopy = document.createElement('button')
  btnCopy.className = 'ov-btn-sm'
  btnCopy.textContent = t('copyTable')

  const btnExport = document.createElement('button')
  btnExport.className = 'ov-btn-sm'
  btnExport.textContent = t('exportCsv')

  actionsWrap.append(filterInput, metaSpan, btnCopy, btnExport)
  subbar.append(tabsWrap, actionsWrap)

  const scrollBox = document.createElement('div')
  scrollBox.className = 'ov-sheet-scroll'

  root.append(subbar, scrollBox)
  hostEl.appendChild(root)

  function getActiveSheet() {
    return sheets[activeIdx] || { name: 'Sheet1', rows: [], rowCount: 0, colCount: 0, nonEmptyCount: 0, merges: [] }
  }

  function renderActiveSheet() {
    tabsWrap.innerHTML = ''
    sheets.forEach((s, i) => {
      const btn = document.createElement('button')
      btn.className = `ov-sheet-tab${i === activeIdx ? ' active' : ''}`
      btn.textContent = s.name
      btn.addEventListener('click', () => {
        activeIdx = i
        sortCol = -1
        sortDir = 0
        renderActiveSheet()
      })
      tabsWrap.appendChild(btn)
    })

    const sheet = getActiveSheet()
    const truncText = sheet.truncated
      ? t('sheetTruncated', { shown: sheet.rowCount, total: sheet.totalRows })
      : ''
    metaSpan.textContent =
      t('sheetRowsCols', { rows: sheet.rowCount, cols: sheet.colCount }) + truncText

    scrollBox.innerHTML = ''
    if (!sheet.rows || sheet.rows.length === 0 || sheet.colCount === 0) {
      const empty = document.createElement('div')
      empty.className = 'ov-empty-inline'
      empty.textContent = t('emptySheet')
      scrollBox.appendChild(empty)
      return
    }

    const canMerge = sortDir === 0 && !rowFilter && sheet.merges?.length > 0
    const { origins, hidden } = canMerge ? buildMergeMap(sheet.merges) : { origins: new Map(), hidden: new Set() }

    const table = document.createElement('table')
    table.className = 'ov-sheet-table'

    const thead = document.createElement('thead')
    const headRow = document.createElement('tr')
    const corner = document.createElement('th')
    corner.className = 'ov-col-idx'
    corner.textContent = '#'
    headRow.appendChild(corner)

    for (let c = 0; c < sheet.colCount; c++) {
      const th = document.createElement('th')
      const arrow = sortCol === c ? (sortDir === 1 ? ' ▲' : sortDir === -1 ? ' ▼' : '') : ''
      th.textContent = colIndexToLetters(c) + arrow
      if (sheet.colWidths?.[c]) th.style.minWidth = `${sheet.colWidths[c]}px`
      th.addEventListener('click', () => {
        if (sortCol !== c) {
          sortCol = c
          sortDir = 1
        } else if (sortDir === 1) {
          sortDir = -1
        } else {
          sortCol = -1
          sortDir = 0
        }
        renderActiveSheet()
      })
      headRow.appendChild(th)
    }
    thead.appendChild(headRow)
    table.appendChild(thead)

    // Prepare row indices (keep row 0 pinned when sorting so header labels stay on top)
    let rowOrder = sheet.rows.map((_, idx) => idx)
    if (sortCol >= 0 && sortDir !== 0 && sheet.rows.length > 1) {
      const headerIdx = rowOrder[0]
      const bodyIndices = rowOrder.slice(1)
      bodyIndices.sort((aIdx, bIdx) => {
        const av = sheet.rows[aIdx]?.[sortCol] ?? ''
        const bv = sheet.rows[bIdx]?.[sortCol] ?? ''
        const an = Number(av)
        const bn = Number(bv)
        if (av !== '' && bv !== '' && Number.isFinite(an) && Number.isFinite(bn)) {
          return (an - bn) * sortDir
        }
        return String(av).localeCompare(String(bv)) * sortDir
      })
      rowOrder = [headerIdx, ...bodyIndices]
    }

    const q = rowFilter.trim().toLowerCase()
    if (q) {
      rowOrder = rowOrder.filter((rIdx, pos) => {
        if (pos === 0) return true
        return (sheet.rows[rIdx] || []).some((cell) => String(cell).toLowerCase().includes(q))
      })
    }

    const tbody = document.createElement('tbody')
    for (const rIdx of rowOrder) {
      const tr = document.createElement('tr')
      if (rIdx === 0) tr.className = 'ov-row-header'
      const idxTd = document.createElement('td')
      idxTd.className = 'ov-col-idx'
      idxTd.textContent = String(rIdx + 1)
      tr.appendChild(idxTd)

      const row = sheet.rows[rIdx] || []
      for (let c = 0; c < sheet.colCount; c++) {
        const key = `${rIdx}:${c}`
        if (hidden.has(key)) continue
        const td = document.createElement('td')
        const val = row[c] ?? ''
        td.textContent = val
        td.title = val
        if (val !== '' && !Number.isNaN(Number(val)) && rIdx > 0) {
          td.classList.add('ov-num')
        }
        const merge = origins.get(key)
        if (merge) {
          if (merge.rowSpan > 1) td.rowSpan = merge.rowSpan
          if (merge.colSpan > 1) td.colSpan = merge.colSpan
        }
        tr.appendChild(td)
      }
      tbody.appendChild(tr)
    }

    table.appendChild(tbody)
    scrollBox.appendChild(table)
  }

  filterInput.addEventListener('input', () => {
    rowFilter = filterInput.value
    renderActiveSheet()
  })

  btnCopy.addEventListener('click', () => {
    const sheet = getActiveSheet()
    const tsv = (sheet.rows || []).map((r) => r.join('\t')).join('\n')
    onCopyText(tsv)
  })

  btnExport.addEventListener('click', () => {
    const sheet = getActiveSheet()
    const csv = '\uFEFF' + (sheet.rows || []).map((r) => r.map(escapeCsvCell).join(',')).join('\r\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${sheet.name || 'sheet'}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1200)
    onToast(t('exportCsv'))
  })

  renderActiveSheet()

  const outline = sheets.map((s, idx) => ({
    level: 1,
    text: `${s.name} (${s.rowCount}×${s.colCount})`,
    onSelect: () => {
      activeIdx = idx
      renderActiveSheet()
    },
  }))

  let totalCells = 0
  let totalRows = 0
  let maxCols = 0
  for (const s of sheets) {
    totalCells += s.nonEmptyCount || 0
    totalRows += s.rowCount || 0
    if (s.colCount > maxCols) maxCols = s.colCount
  }

  return {
    category: 'spreadsheet',
    scalable: false,
    outline,
    stats: {
      sheets: sheets.length,
      rows: totalRows,
      cols: maxCols,
      nonEmptyCells: totalCells,
    },
    getNaturalSize: null,
    getPlainText() {
      return (getActiveSheet().rows || []).map((r) => r.join('\t')).join('\n')
    },
    cleanup() {
      hostEl.innerHTML = ''
    },
  }
}
