#!/usr/bin/env node
// Cross-platform installer script: links (or copies with --copy) this repo into ~/.gemini/config/plugins/office-viewer

import { cpSync, existsSync, lstatSync, mkdirSync, symlinkSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const pluginsDir = join(homedir(), '.gemini', 'config', 'plugins')
const targetDir = join(pluginsDir, 'office-viewer')
const useCopy = process.argv.includes('--copy')

mkdirSync(pluginsDir, { recursive: true })

if (existsSync(targetDir)) {
  const st = lstatSync(targetDir)
  console.log(`Target already exists at ${targetDir} (${st.isSymbolicLink() ? 'symlink' : 'directory'}).`)
  console.log('Remove it manually first if you want to reinstall.')
  process.exit(0)
}

if (useCopy) {
  cpSync(ROOT, targetDir, {
    recursive: true,
    filter: (src) => !src.includes('node_modules') && !src.includes(`${join(ROOT, '.git')}`),
  })
  console.log(`Copied plugin to ${targetDir}`)
} else {
  const type = process.platform === 'win32' ? 'junction' : 'dir'
  symlinkSync(ROOT, targetDir, type)
  console.log(`Linked ${ROOT} -> ${targetDir}`)
}

console.log('Antigravity will auto-discover office-viewer on the next turn (no restart required).')
