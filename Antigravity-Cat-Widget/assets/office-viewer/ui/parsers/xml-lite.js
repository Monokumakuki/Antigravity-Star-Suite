// Lightweight, dependency-free XML parser for OOXML (Word / Excel / PowerPoint)

export function decodeXmlEntities(str) {
  if (!str || !str.includes('&')) return str || ''
  return str.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos|nbsp);/g, (full, ent) => {
    switch (ent) {
      case 'amp':
        return '&'
      case 'lt':
        return '<'
      case 'gt':
        return '>'
      case 'quot':
        return '"'
      case 'apos':
        return "'"
      case 'nbsp':
        return ' '
      default: {
        if (ent.startsWith('#x')) {
          const code = parseInt(ent.slice(2), 16)
          if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
            try {
              return String.fromCodePoint(code)
            } catch {
              return full
            }
          }
        } else if (ent.startsWith('#')) {
          const code = parseInt(ent.slice(1), 10)
          if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
            try {
              return String.fromCodePoint(code)
            } catch {
              return full
            }
          }
        }
        return full
      }
    }
  })
}

function parseAttributes(rawAttrStr) {
  const attrs = {}
  if (!rawAttrStr) return attrs
  const re = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
  let m
  while ((m = re.exec(rawAttrStr)) !== null) {
    const key = m[1]
    const val = decodeXmlEntities(m[2] !== undefined ? m[2] : m[3] || '')
    attrs[key] = val
    const colon = key.indexOf(':')
    if (colon > 0) {
      const localKey = key.slice(colon + 1)
      if (!(localKey in attrs)) attrs[localKey] = val
    }
  }
  return attrs
}

export function parseXml(xmlText) {
  const src = String(xmlText || '').replace(/^\uFEFF/, '')
  const root = { tag: '#root', local: '#root', attrs: {}, children: [], text: '' }
  const stack = [root]
  let pos = 0
  const len = src.length

  while (pos < len) {
    const lt = src.indexOf('<', pos)
    if (lt < 0) {
      const tail = decodeXmlEntities(src.slice(pos))
      if (tail) stack[stack.length - 1].text += tail
      break
    }
    if (lt > pos) {
      const txt = decodeXmlEntities(src.slice(pos, lt))
      if (txt) stack[stack.length - 1].text += txt
    }

    if (src.startsWith('<!--', lt)) {
      const end = src.indexOf('-->', lt + 4)
      pos = end < 0 ? len : end + 3
      continue
    }
    if (src.startsWith('<![CDATA[', lt)) {
      const end = src.indexOf(']]>', lt + 9)
      if (end < 0) {
        stack[stack.length - 1].text += src.slice(lt + 9)
        break
      }
      stack[stack.length - 1].text += src.slice(lt + 9, end)
      pos = end + 3
      continue
    }
    if (src.startsWith('<?', lt)) {
      const end = src.indexOf('?>', lt + 2)
      pos = end < 0 ? len : end + 2
      continue
    }
    if (src.startsWith('<!', lt)) {
      const end = src.indexOf('>', lt + 2)
      pos = end < 0 ? len : end + 1
      continue
    }

    // Find closing '>' respecting quotes
    let gt = lt + 1
    let quote = 0
    while (gt < len) {
      const ch = src.charCodeAt(gt)
      if (quote) {
        if (ch === quote) quote = 0
      } else if (ch === 34 || ch === 39) {
        quote = ch
      } else if (ch === 62) {
        break
      }
      gt++
    }
    if (gt >= len) break

    const inside = src.slice(lt + 1, gt).trim()
    pos = gt + 1
    if (!inside) continue

    if (inside.startsWith('/')) {
      const closeTag = inside.slice(1).trim()
      const closeLocal = closeTag.includes(':') ? closeTag.split(':').pop() : closeTag
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i].tag === closeTag || stack[i].local === closeLocal) {
          stack.length = i
          break
        }
      }
      continue
    }

    const selfClosing = inside.endsWith('/')
    const body = selfClosing ? inside.slice(0, -1).trim() : inside
    const spaceIdx = body.search(/[\s\r\n\t]/)
    const tag = spaceIdx < 0 ? body : body.slice(0, spaceIdx)
    const rawAttrs = spaceIdx < 0 ? '' : body.slice(spaceIdx + 1)
    const local = tag.includes(':') ? tag.split(':').pop() : tag
    const node = {
      tag,
      local,
      attrs: parseAttributes(rawAttrs),
      children: [],
      text: '',
    }
    stack[stack.length - 1].children.push(node)
    if (!selfClosing) {
      stack.push(node)
    }
  }

  return root
}

export function findChild(node, localName) {
  if (!node?.children) return null
  for (const child of node.children) {
    if (child.local === localName) return child
  }
  return null
}

export function findChildren(node, localName) {
  if (!node?.children) return []
  return node.children.filter((c) => c.local === localName)
}

export function findAll(node, localName, out = []) {
  if (!node?.children) return out
  for (const child of node.children) {
    if (child.local === localName) out.push(child)
    if (child.children?.length) findAll(child, localName, out)
  }
  return out
}

export function getText(node) {
  if (!node) return ''
  let out = node.text || ''
  if (node.children?.length) {
    for (const child of node.children) {
      out += getText(child)
    }
  }
  return out
}
