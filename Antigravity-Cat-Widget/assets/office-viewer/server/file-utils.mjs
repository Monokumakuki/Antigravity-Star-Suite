// Cross-platform Office file validation, safe path resolution, directory browsing, and recent history

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const OFFICE_FORMAT_TABLE = Object.freeze({
  '.docx': {
    category: 'word',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    legacy: false,
    targetExt: '.docx',
  },
  '.doc': {
    category: 'word',
    mime: 'application/msword',
    legacy: true,
    targetExt: '.docx',
  },
  '.xlsx': {
    category: 'spreadsheet',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    legacy: false,
    targetExt: '.xlsx',
  },
  '.xls': {
    category: 'spreadsheet',
    mime: 'application/vnd.ms-excel',
    legacy: true,
    targetExt: '.xlsx',
  },
  '.csv': {
    category: 'spreadsheet',
    mime: 'text/csv; charset=utf-8',
    legacy: false,
    targetExt: '.csv',
  },
  '.tsv': {
    category: 'spreadsheet',
    mime: 'text/tab-separated-values; charset=utf-8',
    legacy: false,
    targetExt: '.tsv',
  },
  '.pptx': {
    category: 'presentation',
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    legacy: false,
    targetExt: '.pptx',
  },
  '.ppt': {
    category: 'presentation',
    mime: 'application/vnd.ms-powerpoint',
    legacy: true,
    targetExt: '.pptx',
  },
  '.pdf': {
    category: 'pdf',
    mime: 'application/pdf',
    legacy: false,
    targetExt: '.pdf',
  },
})

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'Library',
  'AppData',
  '.Trash',
  '__pycache__',
  '$RECYCLE.BIN',
  'System Volume Information',
])

const SENSITIVE_BASENAMES = new Set([
  '.env',
  '.npmrc',
  '.pypirc',
  '.netrc',
  '.git-credentials',
  'credentials.json',
  'secrets.json',
  'id_rsa',
  'id_ed25519',
  'id_ecdsa',
  'id_dsa',
])

const SENSITIVE_DIRS = new Set(['.ssh', '.gnupg', '.aws', '.kube'])

export function ensureDir(dir) {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
}

export function isSensitivePath(targetPath) {
  const normalized = String(targetPath || '').replace(/\\/g, '/').toLowerCase()
  const base = basename(normalized)
  if (!base) return false
  if (base === '.env' || base.startsWith('.env.') || SENSITIVE_BASENAMES.has(base)) return true
  const segs = normalized.split('/')
  return segs.some((seg) => SENSITIVE_DIRS.has(seg))
}

export function resolveUserPath(raw) {
  if (typeof raw !== 'string') throw new Error('Path must be a string')
  let s = raw.trim()
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1).trim()
  }
  if (!s) throw new Error('Path cannot be empty')
  if (s.includes('\0')) throw new Error('Invalid null byte in path')

  if (s.startsWith('file://')) {
    try {
      s = fileURLToPath(s)
    } catch {
      s = decodeURIComponent(s.replace(/^file:\/\//, ''))
    }
  } else if (s === '~') {
    s = homedir()
  } else if (s.startsWith('~/') || s.startsWith('~\\')) {
    s = join(homedir(), s.slice(2))
  }
  return resolve(s)
}

export function getOfficeFormat(fileNameOrPath) {
  const name = basename(String(fileNameOrPath || ''))
  if (!name || name.startsWith('~$')) return null
  const ext = extname(name).toLowerCase()
  return OFFICE_FORMAT_TABLE[ext] ? { ext, ...OFFICE_FORMAT_TABLE[ext] } : null
}

export function isOfficeFileName(name, categoryFilter = 'all') {
  const fmt = getOfficeFormat(name)
  if (!fmt) return false
  if (!categoryFilter || categoryFilter === 'all') return true
  return fmt.category === categoryFilter
}

export function validateOfficeFile(rawPath) {
  const abs = resolveUserPath(rawPath)
  if (isSensitivePath(abs)) {
    throw new Error('Access to sensitive path is blocked')
  }
  if (!existsSync(abs)) {
    throw new Error(`File not found: ${abs}`)
  }
  const realPath = realpathSync(abs)
  if (isSensitivePath(realPath)) {
    throw new Error('Access to sensitive target is blocked')
  }
  const st = statSync(realPath)
  if (!st.isFile()) {
    throw new Error(`Target is not a file: ${realPath}`)
  }
  const name = basename(realPath)
  if (name.startsWith('~$')) {
    throw new Error(`Temporary Office lock file cannot be previewed: ${name}`)
  }
  const fmt = getOfficeFormat(name)
  if (!fmt) {
    const ext = extname(name).toLowerCase()
    throw new Error(`Unsupported file type (${ext || 'no extension'}). Supported: .docx, .doc, .xlsx, .xls, .csv, .tsv, .pptx, .ppt, .pdf`)
  }
  return {
    realPath,
    name,
    ext: fmt.ext,
    category: fmt.category,
    mime: fmt.mime,
    legacy: fmt.legacy,
    targetExt: fmt.targetExt,
    size: st.size,
    mtimeMs: st.mtimeMs,
  }
}

export function loadRecent(recentFilePath) {
  try {
    if (!existsSync(recentFilePath)) return []
    const parsed = JSON.parse(readFileSync(recentFilePath, 'utf8'))
    if (!Array.isArray(parsed)) return []
    const valid = []
    let changed = false
    for (const item of parsed) {
      if (item && typeof item.path === 'string' && existsSync(item.path)) {
        const fmt = getOfficeFormat(item.path)
        if (fmt) {
          try {
            const st = statSync(item.path)
            if (st.isFile()) {
              valid.push({
                path: item.path,
                name: basename(item.path),
                dir: dirname(item.path),
                ext: fmt.ext,
                category: fmt.category,
                size: st.size,
                mtimeMs: st.mtimeMs,
                openedAt: item.openedAt || new Date().toISOString(),
              })
              continue
            }
          } catch {}
        }
      }
      changed = true
    }
    if (changed) saveRecent(recentFilePath, valid)
    return valid.slice(0, 30)
  } catch {
    return []
  }
}

export function saveRecent(recentFilePath, list) {
  try {
    ensureDir(dirname(recentFilePath))
    writeFileSync(recentFilePath, JSON.stringify(list.slice(0, 30), null, 2), 'utf8')
  } catch {}
}

export function recordRecent(recentFilePath, meta) {
  const list = loadRecent(recentFilePath).filter((item) => item.path !== meta.path)
  list.unshift({
    path: meta.path,
    name: meta.name,
    dir: meta.dir,
    ext: meta.ext,
    category: meta.category,
    size: meta.size,
    mtimeMs: meta.mtimeMs,
    openedAt: new Date().toISOString(),
  })
  saveRecent(recentFilePath, list)
}

export function getShortcutDirs() {
  const home = homedir()
  const candidates = [
    { labelKey: 'shortcutDocs', label: 'Documents', path: join(home, 'Documents') },
    { labelKey: 'shortcutDesktop', label: 'Desktop', path: join(home, 'Desktop') },
    { labelKey: 'shortcutDownloads', label: 'Downloads', path: join(home, 'Downloads') },
    { labelKey: 'shortcutHome', label: 'Home', path: home },
  ]
  const optionalWorkspaces = [
    { label: '律师工作区', path: join(home, '律师工作区') },
    { label: '锋AI工作室', path: join(home, '锋AI工作室') },
  ]
  const all = [...optionalWorkspaces, ...candidates]
  const out = []
  const seen = new Set()
  for (const c of all) {
    try {
      if (existsSync(c.path) && statSync(c.path).isDirectory()) {
        const real = realpathSync(c.path)
        if (!seen.has(real)) {
          seen.add(real)
          out.push({ label: c.label, labelKey: c.labelKey || '', path: real })
        }
      }
    } catch {}
  }
  return out
}

export function listSiblingOfficeFiles(dirPath, limit = 100) {
  const files = []
  let entries = []
  try {
    entries = readdirSync(dirPath, { withFileTypes: true })
  } catch {
    return files
  }
  for (const entry of entries) {
    if (!entry.isFile()) continue
    const fmt = getOfficeFormat(entry.name)
    if (!fmt) continue
    const full = join(dirPath, entry.name)
    try {
      const st = statSync(full)
      if (!st.isFile()) continue
      files.push({
        name: entry.name,
        path: full,
        ext: fmt.ext,
        category: fmt.category,
        size: st.size,
        mtimeMs: st.mtimeMs,
      })
    } catch {}
  }
  files.sort((a, b) => b.mtimeMs - a.mtimeMs || a.name.localeCompare(b.name))
  return files.slice(0, limit)
}

export function browseDirectory(rawDir, { query = '', recursive = false, category = 'all' } = {}) {
  const absDir = resolveUserPath(rawDir)
  if (isSensitivePath(absDir)) throw new Error('Access to sensitive directory is blocked')
  if (!existsSync(absDir)) throw new Error(`Directory not found: ${absDir}`)
  const realDir = realpathSync(absDir)
  if (!statSync(realDir).isDirectory()) throw new Error(`Target is not a directory: ${realDir}`)

  const q = typeof query === 'string' ? query.trim().toLowerCase() : ''
  const useRecursive = Boolean(recursive || q)
  const cat = category || 'all'
  const parent = dirname(realDir) !== realDir ? dirname(realDir) : null

  if (!useRecursive) {
    const dirs = []
    const files = []
    let entries = []
    try {
      entries = readdirSync(realDir, { withFileTypes: true })
    } catch (e) {
      throw new Error(`Cannot read directory ${realDir}: ${e.message}`)
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue
      const full = join(realDir, entry.name)
      try {
        const st = statSync(full)
        if (st.isDirectory()) {
          dirs.push({ name: entry.name, path: full })
        } else if (st.isFile() && isOfficeFileName(entry.name, cat)) {
          const fmt = getOfficeFormat(entry.name)
          files.push({
            name: entry.name,
            path: full,
            ext: fmt.ext,
            category: fmt.category,
            size: st.size,
            mtimeMs: st.mtimeMs,
          })
        }
      } catch {}
    }
    dirs.sort((a, b) => a.name.localeCompare(b.name))
    files.sort((a, b) => b.mtimeMs - a.mtimeMs || a.name.localeCompare(b.name))
    return {
      dir: realDir,
      parent,
      recursive: false,
      query: q,
      category: cat,
      dirs,
      files: files.slice(0, 200),
      truncated: files.length > 200,
    }
  }

  const maxDepth = 4
  const maxFiles = 200
  const files = []
  let truncated = false

  function walk(currentDir, depth) {
    if (files.length >= maxFiles) {
      truncated = true
      return
    }
    let entries
    try {
      entries = readdirSync(currentDir, { withFileTypes: true })
    } catch {
      return
    }
    const subDirs = []
    for (const entry of entries) {
      if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue
      const full = join(currentDir, entry.name)
      try {
        const st = statSync(full)
        if (st.isDirectory()) {
          if (depth < maxDepth) subDirs.push(full)
        } else if (st.isFile() && isOfficeFileName(entry.name, cat)) {
          const rel = relative(realDir, full).split(sep).join('/')
          if (!q || entry.name.toLowerCase().includes(q) || rel.toLowerCase().includes(q)) {
            const fmt = getOfficeFormat(entry.name)
            files.push({
              name: entry.name,
              path: full,
              relPath: rel,
              ext: fmt.ext,
              category: fmt.category,
              size: st.size,
              mtimeMs: st.mtimeMs,
            })
            if (files.length >= maxFiles) {
              truncated = true
              return
            }
          }
        }
      } catch {}
    }
    for (const sub of subDirs) {
      if (files.length >= maxFiles) {
        truncated = true
        return
      }
      walk(sub, depth + 1)
    }
  }

  walk(realDir, 0)
  files.sort((a, b) => b.mtimeMs - a.mtimeMs || a.name.localeCompare(b.name))
  return {
    dir: realDir,
    parent,
    recursive: true,
    query: q,
    category: cat,
    dirs: [],
    files,
    truncated,
  }
}
