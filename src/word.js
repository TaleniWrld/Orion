import CFB from 'cfb'
import { unzipSync } from 'fflate'

const unreadable = 'Could not read this Word document. Save a fresh .docx or export it to PDF and try again.'
const encrypted = 'This Word document is password protected. Save an unprotected copy and try again.'
const limit = 16 * 1024 * 1024
const western = new TextDecoder('windows-1252')
const unicode = new TextDecoder('utf-16le')
const utf8 = new TextDecoder('utf-8', { fatal: true })
class WordError extends Error {}

function decode(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return unicode.decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  try { return utf8.decode(bytes) } catch { return western.decode(bytes) }
}

const entities = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', ndash: '–', mdash: '—', times: '×' }
function unescapeText(value) {
  return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (literal, name) => {
    if (!name.startsWith('#')) return Object.hasOwn(entities, name) ? entities[name] : literal
    const n = parseInt(name.slice(1).replace(/^x/i, '0x'))
    return n <= 0x10ffff ? String.fromCodePoint(n) : literal
  })
}

// Read text tokens only. No document nodes, external entities, embedded
// objects or hyperlinks are attached to the page or resolved by a browser.
function markupText(source, html = false) {
  const parts = []
  let inText = false, inRow = false
  const tokens = /<\/?(?:[\w-]+:)?([\w-]+)\b[^<>]*>|[^<]+/g
  const body = source.replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(?:!doctype|\?xml)\b[^>]*>/gi, '')
    .replace(/<(script|style|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
  for (const [token, name] of body.matchAll(tokens)) {
    if (!name) {
      if (inText || html) parts.push(unescapeText(token.replace(/[\n\r]+/g, ' ')))
      continue
    }
    const tag = name.toLowerCase()
    const close = token.startsWith('</')
    if (tag === 't') inText = !close && !token.endsWith('/>')
    if (tag === 'tr') {
      inRow = !close
      parts.push('\n')
    } else if (tag === 'tab' || (close && /^(?:td|th|tc)$/.test(tag))) {
      parts.push(' ')
    } else if (tag === 'br' || tag === 'cr' || (close && /^(?:p|div|li|h[1-6])$/.test(tag))) {
      parts.push(inRow ? ' ' : '\n')
    }
  }
  return parts.join('')
}

function docx(bytes) {
  if (bytes[6] & 1) throw new WordError(encrypted)
  const target = 'word/document.xml'
  const archive = unzipSync(bytes, {
    filter(entry) {
      if (entry.name !== target) return false
      if (entry.originalSize > limit) throw new WordError('The document text is too large. Import a shorter outline.')
      return true
    },
  })
  const document = archive[target]
  if (!document) throw new WordError(unreadable)
  return markupText(decode(document))
}

// Word 97–2003 stores the main story in pieces. The CLX in the selected
// Table stream maps character positions to byte offsets in WordDocument.
function doc(bytes) {
  const storage = CFB.read(bytes, { type: 'buffer' })
  if (CFB.find(storage, 'EncryptedPackage') || CFB.find(storage, 'EncryptionInfo')) throw new WordError(encrypted)
  const stream = name => {
    const data = CFB.find(storage, name)?.content
    if (!data) throw new WordError(unreadable)
    return data instanceof Uint8Array ? data : Uint8Array.from(data)
  }
  const main = stream('WordDocument')
  const fib = new DataView(main.buffer, main.byteOffset, main.byteLength)
  if (fib.getUint16(0, true) !== 0xa5ec || fib.getUint16(2, true) < 0xc1) throw new WordError(unreadable)
  const flags = fib.getUint16(10, true)
  if (flags & 0x8100) throw new WordError(encrypted)
  const table = stream(flags & 0x200 ? '1Table' : '0Table')
  const characters = fib.getUint32(76, true)
  const start = fib.getUint32(418, true)
  const size = fib.getUint32(422, true)
  if (characters > limit || start + size > table.length) throw new WordError(unreadable)
  const clx = new DataView(table.buffer, table.byteOffset + start, size)
  let pos = 0
  // Skip any variable-length formatting records before the piece table.
  while (clx.getUint8(pos) === 1) pos += 3 + clx.getUint16(pos + 1, true)
  if (clx.getUint8(pos) !== 2) throw new WordError(unreadable)
  const length = clx.getUint32(pos + 1, true)
  const count = (length - 4) / 12
  pos += 5
  if (!Number.isInteger(count) || count < 1 || pos + length > size) throw new WordError(unreadable)
  const descriptors = pos + 4 * (count + 1)
  const parts = []
  for (let i = 0; i < count; i++) {
    const first = clx.getUint32(pos + 4 * i, true)
    if (first >= characters) break // Exclude footnotes, headers and comments.
    const last = Math.min(characters, clx.getUint32(pos + 4 * (i + 1), true))
    const location = clx.getUint32(descriptors + 8 * i + 2, true)
    const compressed = location & 0x40000000
    const offset = (location & 0x3fffffff) / (compressed ? 2 : 1)
    const end = offset + (last - first) * (compressed ? 1 : 2)
    if (last <= first || end > main.length) throw new WordError(unreadable)
    parts.push((compressed ? western : unicode).decode(main.subarray(offset, end)))
  }
  // Keep field display text, dropping instructions such as HYPERLINK.
  return parts.join('').replace(/\x13[^\x14\x15]*[\x14\x15]/g, '')
    .replace(/\x07\x07/g, '\n').replace(/\x07/g, ' ')
}

// Some .doc downloads are RTF. Skip non-display destinations and honour
// RTF Unicode controls together with their legacy fallback character counts.
function richText(source) {
  const parts = [], stack = []
  const words = { par: '\n', line: '\n', row: '\n', cell: ' ', tab: ' ', endash: '–', emdash: '—', bullet: '•' }
  let skip = false, fallback = 1, remaining = 0, inTable = false
  const tokens = /[{}]|\\(?:'([\da-f]{2})|([a-z]+)(-?\d+)? ?|([\s\S]))|[^{}\\\r\n]+/gi
  for (const [token, hex, word, value, symbol] of source.matchAll(tokens)) {
    if (token === '{') stack.push({ skip, fallback, inTable })
    else if (token === '}') {
      if (stack.length) ({ skip, fallback, inTable } = stack.pop())
    } else if (symbol === '*' || /^(?:fonttbl|colortbl|stylesheet|info|pict|object|fldinst|header|footer|listtable|generator)$/.test(word)) {
      skip = true
    } else if (!skip) {
      if (word === 'uc') fallback = Math.max(0, Number(value))
      else if (word === 'u') {
        parts.push(String.fromCharCode(Number(value)))
        remaining = fallback
      } else if (word === 'intbl') inTable = true
      else if (word === 'pard') inTable = false
      else if (word) {
        if (Object.hasOwn(words, word)) parts.push(word === 'par' && inTable ? ' ' : words[word])
      } else {
        const text = hex ? western.decode(Uint8Array.of(parseInt(hex, 16))) : symbol === '~' ? ' ' : symbol || token
        parts.push(text.slice(remaining))
        remaining = Math.max(0, remaining - text.length)
      }
    }
  }
  return parts.join('')
}

export async function wordText(file) {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    let source
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) source = docx(bytes)
    else if (bytes[0] === 0xd0 && bytes[1] === 0xcf) source = doc(bytes)
    else {
      const text = decode(bytes).trimStart()
      if (/^\{\\rtf/i.test(text)) source = richText(text)
      else if (/^<(?:html\b|!doctype html|head\b|body\b|table\b|p\b|\?xml)/i.test(text)) source = markupText(text, true)
      else throw new WordError(unreadable)
    }
    const result = source.replace(/[\r\v\f]/g, '\n').replace(/[\x00-\x08\x0e-\x1f]/g, '')
      .split('\n').map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n')
    if (!result) throw new WordError('No readable text found. Use a Word document with selectable text.')
    return result
  } catch (error) {
    throw error instanceof WordError ? error : new WordError(unreadable)
  }
}
