import MarkdownIt from 'markdown-it'
import katex from 'katex'
export { validateNotes, pruneNotes, noteFilename, noteSnippet, draftFlashcardFromNote } from './notes-data.js'

const isBoundarySpace = code => code === 0x20 || code === 0x09 || code === 0x0a
const isDigit = code => code >= 0x30 && code <= 0x39

// Parse $...$ and \(...\) inline math while avoiding ordinary currency like "$5 and $10".
function mathInline(state, silent) {
  const src = state.src
  const start = state.pos
  if (src[start] === '\\' && src[start + 1] === '(') {
    const close = src.indexOf('\\)', start + 2)
    if (close === -1) return false
    const content = src.slice(start + 2, close)
    if (!content.trim()) return false
    if (!silent) {
      const token = state.push('math_inline', 'math', 0)
      token.markup = '\\('
      token.content = content
    }
    state.pos = close + 2
    return true
  }
  if (src[start] !== '$' || src[start + 1] === '$') return false
  const next = src.charCodeAt(start + 1)
  if (!next || isBoundarySpace(next)) return false
  let pos = start + 1
  while ((pos = src.indexOf('$', pos)) !== -1) {
    let backslashes = 0
    for (let i = pos - 1; i >= start && src[i] === '\\'; i--) backslashes++
    if (backslashes % 2 === 1) { pos++; continue }
    if (pos === start + 1) return false
    const prev = src.charCodeAt(pos - 1)
    const after = src.charCodeAt(pos + 1)
    if (isBoundarySpace(prev)) { pos++; continue }
    // Avoid matching "$5 and $10" where the closing delimiter is followed by a digit.
    if (Number.isFinite(after) && isDigit(after)) { pos++; continue }
    const content = src.slice(start + 1, pos)
    if (!content.trim()) { pos++; continue }
    if (!silent) {
      const token = state.push('math_inline', 'math', 0)
      token.markup = '$'
      token.content = content
    }
    state.pos = pos + 1
    return true
  }
  return false
}

// Parse $$...$$ and \[...\] display math blocks (single-line or multi-line).
function mathBlock(state, startLine, endLine, silent) {
  const startPos = state.bMarks[startLine] + state.tShift[startLine]
  const startMax = state.eMarks[startLine]
  const first = state.src.slice(startPos, startMax)
  let open, close
  if (first.startsWith('$$')) { open = '$$'; close = '$$' }
  else if (first.startsWith('\\[')) { open = '\\['; close = '\\]' }
  else return false
  if (silent) return true

  let line = startLine
  let content = ''
  const afterOpen = first.slice(open.length)
  const sameLineClose = afterOpen.indexOf(close)
  if (sameLineClose !== -1 && afterOpen.slice(sameLineClose + close.length).trim() === '') {
    content = afterOpen.slice(0, sameLineClose).trim()
    line = startLine + 1
  } else {
    const lines = afterOpen.trim() ? [afterOpen] : []
    let found = false
    for (line = startLine + 1; line < endLine; line++) {
      const pos = state.bMarks[line] + state.tShift[line]
      const max = state.eMarks[line]
      const textLine = state.src.slice(pos, max)
      const closeIndex = textLine.indexOf(close)
      if (closeIndex !== -1 && textLine.slice(closeIndex + close.length).trim() === '') {
        if (textLine.slice(0, closeIndex).trim()) lines.push(textLine.slice(0, closeIndex))
        found = true
        line++
        break
      }
      lines.push(textLine)
    }
    if (!found) return false
    content = lines.join('\n').trim()
  }

  const token = state.push('math_block', 'math', 0)
  token.block = true
  token.content = content
  token.map = [startLine, line]
  token.markup = open
  state.line = line
  return true
}

function renderTex(tex, displayMode) {
  return katex.renderToString(tex, {
    displayMode,
    throwOnError: false,
    trust: false,
    strict: 'ignore',
    output: 'htmlAndMathml',
  })
}

const md = new MarkdownIt({ html: false, linkify: true, typographer: false, breaks: true })
const defaultValidateLink = md.validateLink.bind(md)
md.validateLink = url => {
  if (!defaultValidateLink(url)) return false
  try {
    const parsed = new URL(url, 'https://orion.invalid')
    if (['http:', 'https:', 'mailto:'].includes(parsed.protocol)) return true
  } catch { /* fall through */ }
  return false
}
md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  tokens[idx].attrSet('target', '_blank')
  tokens[idx].attrSet('rel', 'noopener noreferrer')
  return self.renderToken(tokens, idx, options)
}
md.inline.ruler.after('escape', 'math_inline', mathInline)
md.block.ruler.after('blockquote', 'math_block', mathBlock, {
  alt: ['paragraph', 'reference', 'blockquote', 'list'],
})
md.renderer.rules.math_inline = (tokens, idx) => renderTex(tokens[idx].content, false)
md.renderer.rules.math_block = (tokens, idx) =>
  '<div class="math-block">' + renderTex(tokens[idx].content, true) + '</div>\n'

export function renderMarkdown(source) {
  return md.render(typeof source === 'string' ? source : '')
}
