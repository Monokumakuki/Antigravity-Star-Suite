// Cross-platform OS helpers: external open, file manager reveal, native file picker, and legacy Office converters

import { execFile, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const CACHE_DIR = join(tmpdir(), 'antigravity-office-viewer-cache')

function findExecutableOnPath(names) {
  const pathEnv = process.env.PATH || ''
  const sep = process.platform === 'win32' ? ';' : ':'
  const dirs = pathEnv.split(sep).filter(Boolean)
  for (const dir of dirs) {
    for (const name of names) {
      const full = join(dir, name)
      if (existsSync(full)) return full
    }
  }
  return null
}

export function detectConverters() {
  const hasTextutil = process.platform === 'darwin' && existsSync('/usr/bin/textutil')

  let sofficePath = findExecutableOnPath(
    process.platform === 'win32' ? ['soffice.exe', 'soffice.com', 'soffice.bin'] : ['soffice', 'libreoffice']
  )

  if (!sofficePath) {
    const knownPaths =
      process.platform === 'darwin'
        ? ['/Applications/LibreOffice.app/Contents/MacOS/soffice']
        : process.platform === 'win32'
          ? [
              'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
              'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
            ]
          : ['/usr/bin/soffice', '/usr/bin/libreoffice', '/usr/local/bin/soffice']

    for (const p of knownPaths) {
      if (existsSync(p)) {
        sofficePath = p
        break
      }
    }
  }

  return {
    textutil: hasTextutil ? '/usr/bin/textutil' : null,
    libreoffice: sofficePath,
  }
}

export function convertLegacyOfficeFile(realPath, ext, size, mtimeMs) {
  const targetExt = ext === '.doc' ? '.docx' : ext === '.xls' ? '.xlsx' : ext === '.ppt' ? '.pptx' : null
  if (!targetExt) return { servePath: realPath, convertedFrom: null }

  if (!existsSync(CACHE_DIR)) mkdirSync(CACHE_DIR, { recursive: true })
  const key = createHash('sha1').update(`${realPath}|${size}|${mtimeMs}`).digest('hex')
  const cachedTarget = join(CACHE_DIR, `${key}${targetExt}`)
  if (existsSync(cachedTarget)) {
    return { servePath: cachedTarget, convertedFrom: ext.slice(1).toUpperCase() }
  }

  const converters = detectConverters()

  if (ext === '.doc' && converters.textutil) {
    execFileSync(converters.textutil, ['-convert', 'docx', '-output', cachedTarget, realPath], {
      timeout: 30000,
    })
    if (existsSync(cachedTarget)) {
      return { servePath: cachedTarget, convertedFrom: 'DOC' }
    }
  }

  if (converters.libreoffice) {
    const outFormat = targetExt.slice(1)
    const tmpOutDir = join(CACHE_DIR, `lo-${key}`)
    if (!existsSync(tmpOutDir)) mkdirSync(tmpOutDir, { recursive: true })
    execFileSync(
      converters.libreoffice,
      ['--headless', '--norestore', '--convert-to', outFormat, '--outdir', tmpOutDir, realPath],
      { timeout: 45000 }
    )
    const stem = basename(realPath, ext)
    const generated = join(tmpOutDir, `${stem}${targetExt}`)
    if (existsSync(generated)) {
      return { servePath: generated, convertedFrom: ext.slice(1).toUpperCase() }
    }
  }

  const err = new Error(
    ext === '.doc'
      ? `Cannot preview legacy .doc directly without macOS textutil or LibreOffice. Please open with external app.`
      : `Legacy ${ext} files require LibreOffice installed for inline conversion. Please install LibreOffice or open with external app.`
  )
  err.code = 'CONVERTER_UNAVAILABLE'
  throw err
}

export async function openExternal(absPath) {
  if (process.platform === 'darwin') {
    await execFileAsync('/usr/bin/open', [absPath])
    return
  }
  if (process.platform === 'win32') {
    await execFileAsync('cmd.exe', ['/c', 'start', '""', absPath], { windowsHide: true })
    return
  }
  await execFileAsync('xdg-open', [absPath])
}

export async function revealInFileManager(absPath) {
  if (process.platform === 'darwin') {
    await execFileAsync('/usr/bin/open', ['-R', absPath])
    return
  }
  if (process.platform === 'win32') {
    await execFileAsync('explorer.exe', [`/select,${absPath}`], { windowsHide: true })
    return
  }
  await execFileAsync('xdg-open', [dirname(absPath)])
}

export async function pickOfficeFile() {
  if (process.platform === 'darwin') {
    const script =
      'POSIX path of (choose file of type {"org.openxmlformats.wordprocessingml.document", "com.microsoft.word.doc", "org.openxmlformats.spreadsheetml.sheet", "com.microsoft.excel.xls", "public.comma-separated-values-text", "public.tab-separated-values-text", "org.openxmlformats.presentationml.presentation", "com.microsoft.powerpoint.ppt", "com.adobe.pdf"} with prompt "Select an Office or PDF document to preview")'
    try {
      const { stdout } = await execFileAsync('/usr/bin/osascript', ['-e', script], { timeout: 120000 })
      const picked = stdout.trim()
      return picked ? { cancelled: false, path: picked } : { cancelled: true }
    } catch (e) {
      const msg = String(e.stderr || e.message || '')
      if (e.code === 1 || msg.includes('-128') || msg.toLowerCase().includes('cancel')) {
        return { cancelled: true }
      }
      throw e
    }
  }

  if (process.platform === 'win32') {
    const psScript = [
      'Add-Type -AssemblyName System.Windows.Forms',
      '$dlg = New-Object System.Windows.Forms.OpenFileDialog',
      '$dlg.Filter = "Office & PDF Files (*.docx;*.doc;*.xlsx;*.xls;*.csv;*.tsv;*.pptx;*.ppt;*.pdf)|*.docx;*.doc;*.xlsx;*.xls;*.csv;*.tsv;*.pptx;*.ppt;*.pdf|All Files (*.*)|*.*"',
      'if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $dlg.FileName }',
    ].join('; ')
    const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-STA', '-Command', psScript], {
      timeout: 120000,
      windowsHide: true,
    })
    const picked = stdout.trim()
    return picked ? { cancelled: false, path: picked } : { cancelled: true }
  }

  const zenity = findExecutableOnPath(['zenity'])
  if (zenity) {
    try {
      const { stdout } = await execFileAsync(zenity, [
        '--file-selection',
        '--title=Select an Office or PDF document',
        '--file-filter=Office & PDF files | *.docx *.doc *.xlsx *.xls *.csv *.tsv *.pptx *.ppt *.pdf',
      ])
      const picked = stdout.trim()
      return picked ? { cancelled: false, path: picked } : { cancelled: true }
    } catch (e) {
      if (e.code === 1) return { cancelled: true }
      throw e
    }
  }

  const kdialog = findExecutableOnPath(['kdialog'])
  if (kdialog) {
    try {
      const { stdout } = await execFileAsync(kdialog, [
        '--getopenfilename',
        '.',
        '*.docx *.doc *.xlsx *.xls *.csv *.tsv *.pptx *.ppt *.pdf|Office & PDF Files',
      ])
      const picked = stdout.trim()
      return picked ? { cancelled: false, path: picked } : { cancelled: true }
    } catch (e) {
      if (e.code === 1) return { cancelled: true }
      throw e
    }
  }

  return { cancelled: true, unsupported: true }
}
