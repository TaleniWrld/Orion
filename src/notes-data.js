const id = value => typeof value === 'string' && /^[\w-]+$/.test(value)
const text = value => typeof value === 'string'
const isoDate = value => text(value) && Number.isFinite(Date.parse(value))

export function validateNotes({ courses = [], notes = [] }) {
  if (notes === undefined) return
  if (!Array.isArray(notes)) throw new Error('Invalid notes list.')
  const seen = new Set()
  for (const note of notes) {
    if (!id(note?.id) || seen.has(note.id)) throw new Error('Invalid or duplicate note ID.')
    seen.add(note.id)
    if (!text(note.title) || !text(note.body) || !text(note.courseId) || !text(note.chapterId) ||
        !isoDate(note.updatedAt)) {
      throw new Error('Check your note details.')
    }
    if (note.courseId) {
      const course = courses.find(c => c.id === note.courseId)
      if (!course) throw new Error('A note refers to a missing course.')
      if (note.chapterId && !course.chapters.some(ch => ch.id === note.chapterId)) {
        throw new Error('A note refers to a missing chapter.')
      }
    } else if (note.chapterId) {
      throw new Error('Choose a course before linking a chapter to a note.')
    }
  }
}

export function pruneNotes(data) {
  if (!data.notes?.length) return data
  const notes = data.notes.flatMap(note => {
    if (!note.courseId) return [note]
    const course = data.courses.find(c => c.id === note.courseId)
    if (!course) return []
    if (note.chapterId && !course.chapters.some(ch => ch.id === note.chapterId)) {
      return [{ ...note, chapterId: '' }]
    }
    return [note]
  })
  return { ...data, notes }
}

export function noteFilename(title) {
  const slug = (title || 'note').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  return (slug || 'note') + '.md'
}

export function noteSnippet(body) {
  return (body || '')
    .replace(/\$\$[\s\S]*?\$\$/g, '[equation]')
    .replace(/\\\[[\s\S]*?\\\]/g, '[equation]')
    .replace(/\\\(([^)]*?)\\\)/g, '$1')
    .replace(/\$([^$\n]+?)\$/g, '$1')
    .replace(/\\[a-zA-Z]+/g, '')
    .replace(/[{}`#*_>~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90)
}

export function draftFlashcardFromNote(note, selection = '', courses = [], activeId = '') {
  if (!note) return null
  const courseId = note.courseId || activeId || courses[0]?.id
  if (!courseId) return null
  const course = courses.find(c => c.id === courseId)
  const chapter = course?.chapters?.find(ch => ch.id === note.chapterId)
  const topic = chapter?.topics?.[0] || ''
  const chosen = (selection || note.body || '').trim()
  const isEquation = /^\s*(\$\$|\$|\\\(|\\\[)/.test(chosen) || /\\[a-zA-Z]+/.test(chosen)
  const front = isEquation
    ? `Write or explain: ${note.title || 'this equation'}`
    : (chosen.length <= 160 && chosen.includes('?') ? chosen : `Explain: ${note.title || chosen.slice(0, 60)}`)
  const back = chosen.slice(0, 1200)
  return { courseId, topic, front, back, noteId: note.id }
}
