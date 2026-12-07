#!/usr/bin/env node
// Antigravity Office Viewer — Zero-dependency MCP Server & MCP App Host

import { createHash, randomBytes } from 'node:crypto'
import { createReadStream, existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  browseDirectory,
  getShortcutDirs,
  isSensitivePath,
  listSiblingOfficeFiles,
  loadRecent,
  OFFICE_FORMAT_TABLE,
  recordRecent,
  resolveUserPath,
  validateOfficeFile,
} from './file-utils.mjs'
import {
  convertLegacyOfficeFile,
  detectConverters,
  openExternal,
  pickOfficeFile,
  revealInFileManager,
} from './platform.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const APP_URI = 'ui://office-viewer/app.html'
const SUPPORTED_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05']

function parseDataDir(overrideDir) {
  if (overrideDir) return overrideDir
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith('--data_dir=')) {
      const val = arg.slice('--data_dir='.length).trim()
      if (val) return val
    }
  }
  return join(homedir(), '.gemini', 'config', 'plugin-data', 'office-viewer')
}

async function startFileServer(fileRegistry) {
  const token = randomBytes(12).toString('hex')
  const prefix = `/${token}`
  const server = createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405)
      return res.end('method not allowed')
    }
    const url = new URL(req.url || '/', 'http://127.0.0.1')
    const pathname = decodeURIComponent(url.pathname)
    if (!pathname.startsWith(prefix + '/file/')) {
      res.writeHead(404)
      return res.end('not found')
    }
    const fileId = pathname.slice((prefix + '/file/').length)
    const entry = fileRegistry.get(fileId)
    if (!entry || !existsSync(entry.servePath)) {
      res.writeHead(404)
      return res.end('not found')
    }
    let st
    try {
      st = statSync(entry.servePath)
    } catch {
      res.writeHead(404)
      return res.end('not found')
    }
    res.writeHead(200, {
      'content-type': entry.serveMime || 'application/octet-stream',
      'content-length': st.size,
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
    })
    if (req.method === 'HEAD') return res.end()
    createReadStream(entry.servePath).pipe(res)
  })

  await new Promise((resolvePromise, rejectPromise) => {
    server.once('error', rejectPromise)
    server.listen(0, '127.0.0.1', resolvePromise)
  })
  const { port } = server.address()
  const origin = `http://127.0.0.1:${port}`
  return {
    server,
    origin,
    baseUrl: `${origin}${prefix}`,
    close: () => new Promise((resolvePromise) => server.close(() => resolvePromise())),
  }
}

function readAppHtml(customHtmlPath) {
  const htmlPath =
    customHtmlPath ||
    process.env.OFFICE_VIEWER_APP_HTML ||
    join(ROOT, 'dist', 'office-viewer.html')
  if (!existsSync(htmlPath)) {
    throw new Error(`Office Viewer bundle missing at ${htmlPath}. Run: npm run build`)
  }
  return readFileSync(htmlPath, 'utf8')
}

export const TOOL_DEFINITIONS = [
  {
    name: 'preview_office',
    title: 'Office 预览',
    description:
      '在 Antigravity 右侧边栏离线预览本地 Word（.docx/.doc）、Excel（.xlsx/.xls/.csv/.tsv）、PowerPoint（.pptx/.ppt）与 PDF（.pdf）文档。传入 path 直接打开预览，或传入 dir / 空参浏览目录。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        path: {
          type: 'string',
          description: '可选：本地 Office 或 PDF 文档绝对路径（支持 file:// URI 或 ~/ 路径）',
        },
        dir: {
          type: 'string',
          description: '可选：默认浏览的目录绝对路径',
        },
      },
    },
    _meta: {
      ui: { resourceUri: APP_URI },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: 'Office 预览' },
          { type: 'global', title: 'Office 预览' },
        ],
      },
    },
  },
  {
    name: 'office_app_open_file',
    title: 'Open Office file in viewer',
    description: 'Internal UI-only tool for office-viewer MCP App.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['path'],
      properties: {
        path: { type: 'string' },
      },
    },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'office_app_list_dir',
    title: 'List directory Office files',
    description: 'Internal UI-only tool for office-viewer MCP App.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        dir: { type: 'string' },
        query: { type: 'string' },
        recursive: { type: 'boolean' },
        category: { type: 'string', enum: ['all', 'word', 'spreadsheet', 'presentation', 'pdf'] },
      },
    },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'office_app_get_state',
    title: 'Get viewer state',
    description: 'Internal UI-only tool for office-viewer MCP App.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {},
    },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'office_app_system_action',
    title: 'Run local file action',
    description: 'Internal UI-only tool for office-viewer MCP App.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['action'],
      properties: {
        action: { type: 'string', enum: ['open_external', 'reveal_in_finder', 'pick_file'] },
        path: { type: 'string' },
      },
    },
    _meta: { ui: { visibility: ['app'] } },
  },
]

export async function createMcpRuntime(options = {}) {
  const dataDir = parseDataDir(options.dataDir)
  const recentFile = join(dataDir, 'recent.json')
  const fileRegistry = new Map()
  const fileServer = await startFileServer(fileRegistry)

  let pkgVersion = '1.0.0'
  try {
    pkgVersion = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version || '1.0.0'
  } catch {}

  const resourceMeta = () => ({
    ui: {
      prefersBorder: false,
      csp: {
        connectDomains: [fileServer.origin],
        resourceDomains: [fileServer.origin],
      },
    },
  })

  function registerOfficeFile(rawPath, { convertLegacy = true } = {}) {
    const info = validateOfficeFile(rawPath)
    let servePath = info.realPath
    let serveMime = info.mime
    let convertedFrom = null
    let effectiveExt = info.ext

    if (info.legacy && convertLegacy) {
      const conv = convertLegacyOfficeFile(info.realPath, info.ext, info.size, info.mtimeMs)
      servePath = conv.servePath
      convertedFrom = conv.convertedFrom
      effectiveExt = info.targetExt
      serveMime = OFFICE_FORMAT_TABLE[effectiveExt]?.mime || info.mime
    }

    const fileId = createHash('sha1').update(info.realPath).digest('hex').slice(0, 16)
    const dir = dirname(info.realPath)
    const entry = {
      fileId,
      name: info.name,
      path: info.realPath,
      dir,
      ext: info.ext,
      effectiveExt,
      category: info.category,
      size: info.size,
      mtimeMs: info.mtimeMs,
      convertedFrom,
      servePath,
      serveMime,
    }
    fileRegistry.set(fileId, entry)
    recordRecent(recentFile, entry)

    return {
      fileId,
      name: entry.name,
      path: entry.path,
      dir: entry.dir,
      ext: entry.ext,
      effectiveExt: entry.effectiveExt,
      category: entry.category,
      size: entry.size,
      mtimeMs: entry.mtimeMs,
      convertedFrom: entry.convertedFrom,
      fetchUrl: `${fileServer.baseUrl}/file/${fileId}?v=${Math.floor(info.mtimeMs)}`,
    }
  }

  async function callTool(name, args = {}) {
    if (name === 'preview_office') {
      if (args.path && String(args.path).trim()) {
        // 仅校验与记录元信息；由前端打开时再按需执行老格式转码，确保预览链接快速返回
        const info = validateOfficeFile(String(args.path))
        const fileId = createHash('sha1').update(info.realPath).digest('hex').slice(0, 16)
        const dir = dirname(info.realPath)
        recordRecent(recentFile, {
          name: info.name,
          path: info.realPath,
          dir,
          ext: info.ext,
          category: info.category,
          size: info.size,
          mtimeMs: info.mtimeMs,
        })
        let targetDir = dir
        if (args.dir && String(args.dir).trim()) {
          try {
            targetDir = realpathSync(resolveUserPath(String(args.dir)))
          } catch {}
        }
        return {
          content: [
            {
              type: 'text',
              text: `已在右侧边栏打开 Office 预览：${info.name}（${info.realPath}）`,
            },
          ],
          structuredContent: {
            mode: 'file',
            file: {
              fileId,
              name: info.name,
              path: info.realPath,
              dir,
              ext: info.ext,
              category: info.category,
              size: info.size,
              mtimeMs: info.mtimeMs,
            },
            dir: targetDir,
          },
        }
      }

      let dir = null
      if (args.dir && String(args.dir).trim()) {
        const abs = resolveUserPath(String(args.dir))
        if (isSensitivePath(abs)) throw new Error('Access to sensitive directory is blocked')
        if (!existsSync(abs) || !statSync(abs).isDirectory()) {
          throw new Error(`Directory not found: ${abs}`)
        }
        dir = realpathSync(abs)
      }
      return {
        content: [
          {
            type: 'text',
            text: dir ? `已在侧边栏打开 Office 预览器（目录：${dir}）` : '已在侧边栏打开 Office 预览器。',
          },
        ],
        structuredContent: {
          mode: 'browse',
          dir,
        },
      }
    }

    if (name === 'office_app_open_file') {
      const reg = registerOfficeFile(String(args.path || ''), { convertLegacy: true })
      const siblings = listSiblingOfficeFiles(reg.dir, 100)
      return {
        content: [{ type: 'text', text: JSON.stringify({ ok: true, path: reg.path }) }],
        structuredContent: {
          ok: true,
          file: reg,
          siblings,
        },
      }
    }

    if (name === 'office_app_list_dir') {
      const shortcuts = getShortcutDirs()
      if (!args.dir || !String(args.dir).trim()) {
        return {
          content: [{ type: 'text', text: JSON.stringify({ shortcuts: shortcuts.length }) }],
          structuredContent: {
            ok: true,
            dir: null,
            shortcuts,
            dirs: [],
            files: [],
          },
        }
      }
      const listing = browseDirectory(String(args.dir), {
        query: args.query || '',
        recursive: Boolean(args.recursive),
        category: args.category || 'all',
      })
      return {
        content: [{ type: 'text', text: JSON.stringify({ dir: listing.dir, files: listing.files.length }) }],
        structuredContent: {
          ok: true,
          shortcuts,
          ...listing,
        },
      }
    }

    if (name === 'office_app_get_state') {
      const state = {
        ok: true,
        recent: loadRecent(recentFile),
        shortcuts: getShortcutDirs(),
        homeDir: homedir(),
        platform: process.platform,
        converters: detectConverters(),
      }
      return {
        content: [{ type: 'text', text: JSON.stringify({ recent: state.recent.length }) }],
        structuredContent: state,
      }
    }

    if (name === 'office_app_system_action') {
      const action = String(args.action || '')
      if (action === 'open_external') {
        const info = validateOfficeFile(String(args.path || ''))
        await openExternal(info.realPath)
        return {
          content: [{ type: 'text', text: `Opened externally: ${info.name}` }],
          structuredContent: { ok: true, action, path: info.realPath },
        }
      }
      if (action === 'reveal_in_finder') {
        const abs = resolveUserPath(String(args.path || ''))
        if (isSensitivePath(abs)) throw new Error('Access to sensitive path is blocked')
        if (!existsSync(abs)) throw new Error(`Path not found: ${abs}`)
        const real = realpathSync(abs)
        await revealInFileManager(real)
        return {
          content: [{ type: 'text', text: `Revealed: ${real}` }],
          structuredContent: { ok: true, action, path: real },
        }
      }
      if (action === 'pick_file') {
        const picked = await pickOfficeFile()
        if (picked.cancelled) {
          return {
            content: [{ type: 'text', text: 'Cancelled' }],
            structuredContent: {
              ok: true,
              cancelled: true,
              unsupported: Boolean(picked.unsupported),
            },
          }
        }
        const reg = registerOfficeFile(picked.path, { convertLegacy: true })
        const siblings = listSiblingOfficeFiles(reg.dir, 100)
        return {
          content: [{ type: 'text', text: `Selected: ${reg.name}` }],
          structuredContent: { ok: true, cancelled: false, file: reg, siblings },
        }
      }
      throw new Error(`Unsupported action: ${action}`)
    }

    throw Object.assign(new Error(`Unknown tool: ${name}`), { code: -32602 })
  }

  async function handleMessage(msg) {
    if (!msg || typeof msg !== 'object') return null
    const { id, method, params } = msg
    const isNotification = id === undefined || id === null

    const ok = (result) => (isNotification ? null : { jsonrpc: '2.0', id, result })
    const err = (code, message) => (isNotification ? null : { jsonrpc: '2.0', id, error: { code, message } })

    try {
      if (method === 'initialize') {
        const reqVer = params?.protocolVersion
        const protocolVersion = SUPPORTED_VERSIONS.includes(reqVer) ? reqVer : SUPPORTED_VERSIONS[0]
        return ok({
          protocolVersion,
          capabilities: {
            tools: {},
            resources: {},
          },
          serverInfo: {
            name: 'office-viewer',
            version: pkgVersion,
          },
        })
      }
      if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
        return null
      }
      if (method === 'ping') {
        return ok({})
      }
      if (method === 'tools/list') {
        return ok({ tools: TOOL_DEFINITIONS })
      }
      if (method === 'tools/call') {
        try {
          const result = await callTool(params?.name, params?.arguments || {})
          return ok(result)
        } catch (e) {
          if (e.code && typeof e.code === 'number') return err(e.code, e.message)
          return ok({
            isError: true,
            content: [{ type: 'text', text: e.message || String(e) }],
            structuredContent: { ok: false, code: e.code || 'TOOL_ERROR', error: e.message || String(e) },
          })
        }
      }
      if (method === 'resources/list') {
        return ok({
          resources: [
            {
              uri: APP_URI,
              name: 'Office Viewer',
              description: 'Offline Word, Excel, CSV, and PowerPoint viewer in the Antigravity side pane.',
              mimeType: 'text/html;profile=mcp-app',
              _meta: resourceMeta(),
            },
          ],
        })
      }
      if (method === 'resources/read') {
        if (params?.uri !== APP_URI) return err(-32002, `Resource not found: ${params?.uri}`)
        return ok({
          contents: [
            {
              uri: APP_URI,
              mimeType: 'text/html;profile=mcp-app',
              text: readAppHtml(options.htmlPath),
              _meta: resourceMeta(),
            },
          ],
        })
      }
      return err(-32601, `Method not found: ${method}`)
    } catch (e) {
      return err(-32603, e.message || String(e))
    }
  }

  return {
    fileServer,
    handleMessage,
    close: fileServer.close,
  }
}

async function main() {
  const runtime = await createMcpRuntime()
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity })

  const send = (obj) => {
    if (obj) process.stdout.write(JSON.stringify(obj) + '\n')
  }

  rl.on('line', async (line) => {
    const trimmed = line.trim()
    if (!trimmed) return
    let msg
    try {
      msg = JSON.parse(trimmed)
    } catch {
      send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
      return
    }
    const resp = await runtime.handleMessage(msg)
    send(resp)
  })

  const shutdown = async () => {
    await runtime.close().catch(() => {})
    process.exit(0)
  }
  rl.on('close', shutdown)
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main().catch((e) => {
    process.stderr.write(`[office-viewer] fatal: ${e.stack || e.message}\n`)
    process.exit(1)
  })
}
