import assert from 'node:assert/strict'
import test from 'node:test'
import { demoData } from '../src/demo.js'
import { draftFlashcardFromNote, noteFilename, noteSnippet, pruneNotes, renderMarkdown, validateNotes } from '../src/notes.js'
import { parseBackup } from '../src/portability.js'
import { withoutCourse } from '../src/semester.js'

test('renderMarkdown renders inline and display LaTeX safely without allowing raw HTML', () => {
  const html = renderMarkdown('Energy is $E = mc^2$ and cost is $5 and $10.\n\n$$\n\\frac{a}{b}\n$$\n\n<script>alert(1)</script>\n\n[bad](javascript:alert(1)) [ok](https://example.com)')
  assert.ok(html.includes('katex'))
  assert.ok(html.includes('math-block'))
  assert.ok(html.includes('$5 and $10'))
  assert.ok(!html.includes('<script>'))
  assert.ok(html.includes('&lt;script&gt;'))
  assert.ok(!/href\s*=\s*["']javascript:/i.test(html))
  assert.ok(html.includes('https://example.com'))
  assert.ok(html.includes('rel="noopener noreferrer"'))
})

test('validateNotes and pruneNotes reject invalid refs and remove deleted course notes', () => {
  const demo = demoData(new Date('2026-09-01T10:00:00'))
  assert.doesNotThrow(() => validateNotes(demo))
  assert.throws(() => validateNotes({
    courses: demo.courses,
    notes: [{ id: 'n1', courseId: 'missing', chapterId: '', title: 'T', body: 'B', updatedAt: '2026-09-01T00:00:00Z' }],
  }))
  assert.throws(() => validateNotes({
    courses: demo.courses,
    notes: [{ id: 'n2', courseId: '', chapterId: 'math0', title: 'T', body: 'B', updatedAt: '2026-09-01T00:00:00Z' }],
  }))
  const stripped = pruneNotes({
    ...demo,
    courses: demo.courses.map(c => c.id === 'math' ? { ...c, chapters: c.chapters.filter(ch => ch.id !== 'math1') } : c),
  })
  assert.equal(stripped.notes.find(n => n.id === 'demo-note-1').chapterId, '')
  const afterDelete = withoutCourse(demo, 'math')
  assert.ok(!afterDelete.notes.some(n => n.courseId === 'math'))
  assert.doesNotThrow(() => parseBackup(JSON.stringify(afterDelete)))
  assert.equal(noteFilename('Gradient & Vectors!'), 'gradient-vectors.md')
  const snippet = noteSnippet('Find $f(x)$ using $$\\frac{a}{b}$$ and $\\sigma^2$.')
  assert.ok(!snippet.includes('$'))
  assert.ok(snippet.includes('[equation]'))
  assert.ok(snippet.includes('f(x)'))
})

test('draftFlashcardFromNote handles equations, questions, truncation, and noteId links', () => {
  const courses = [{ id: 'math', chapters: [{ id: 'ch1', topics: ['Chain rule'] }] }]
  const note = { id: 'n1', courseId: 'math', chapterId: 'ch1', title: 'Chain rule', body: 'Full body text' }

  const eq = draftFlashcardFromNote(note, '$$\\frac{d}{dx} f(g(x))$$', courses, 'math')
  assert.equal(eq.courseId, 'math')
  assert.equal(eq.topic, 'Chain rule')
  assert.equal(eq.front, 'Write or explain: Chain rule')
  assert.equal(eq.back, '$$\\frac{d}{dx} f(g(x))$$')
  assert.equal(eq.noteId, 'n1')

  const q = draftFlashcardFromNote(note, 'When does the chain rule apply?', courses, 'math')
  assert.equal(q.front, 'When does the chain rule apply?')

  const long = draftFlashcardFromNote({ ...note, body: 'x'.repeat(2000) }, '', courses, 'math')
  assert.equal(long.back.length, 1200)
  assert.equal(long.front, 'Explain: Chain rule')

  assert.equal(draftFlashcardFromNote({ ...note, courseId: '' }, '', [], ''), null)
})
