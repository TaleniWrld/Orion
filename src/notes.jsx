import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Eye, FileText, Layers, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import 'katex/dist/katex.min.css'
import { useDashboard, download, put, uid } from './model'
import { noteFilename, noteSnippet, renderMarkdown } from './notes'
import './notes.css'

const toolbarItems = [
  ['H2', '## Heading\n'],
  ['Bold', '**bold**'],
  ['Italic', '*italic*'],
  ['List', '\n- Item\n'],
  ['Code', '`code`'],
  ['$x$', '$x^2$'],
  ['$$', '\n$$\n\\frac{a}{b}\n$$\n'],
  ['∫', '$\\int_{a}^{b} f(x)\\,dx$'],
  ['∑', '$\\sum_{i=1}^{n} x_i$'],
  ['Matrix', '\n$$\n\\begin{pmatrix}\na & b \\\\\nc & d\n\\end{pmatrix}\n$$\n'],
]

export function Notes({ noteTarget }) {
  const { data, update, notify, open } = useDashboard()
  const notes = data.notes ?? []
  const [courseFilter, setCourseFilter] = useState('')
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState(() => noteTarget?.id
    ?? notes.reduce((latest, n) => !latest || n.updatedAt > latest.updatedAt ? n : latest, null)?.id ?? null)
  useEffect(() => {
    if (!noteTarget) return
    setSelectedId(noteTarget.id)
    setCourseFilter('')
    setQuery('')
  }, [noteTarget])
  const [mode, setMode] = useState('split') // 'edit' | 'split' | 'preview'
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [selection, setSelection] = useState('')
  const textareaRef = useRef(null)
  const previewRef = useRef(null)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return notes
      .filter(n => !courseFilter || (courseFilter === '_general' ? !n.courseId : n.courseId === courseFilter))
      .filter(n => !q || (n.title + ' ' + n.body).toLowerCase().includes(q))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }, [notes, courseFilter, query])

  const active = notes.find(n => n.id === selectedId) || filtered[0] || null
  const rendered = useMemo(() => renderMarkdown(active?.body ?? ''), [active?.body])
  const activeCourse = active?.courseId ? data.courses.find(c => c.id === active.courseId) : null

  function createNote() {
    const courseId = courseFilter && courseFilter !== '_general' ? courseFilter : (data.activeId || '')
    const note = {
      id: uid(),
      courseId,
      chapterId: '',
      title: 'Untitled note',
      body: '## Key idea\n\nWrite Markdown and math inline like $E = mc^2$ or as a block:\n\n$$\nf\'(x) = \\lim_{h \\to 0} \\frac{f(x+h) - f(x)}{h}\n$$\n',
      updatedAt: new Date().toISOString(),
    }
    update({ notes: put(notes, note) }, 'Note created')
    setSelectedId(note.id)
    setConfirmDelete(false)
  }

  function patchActive(changes) {
    if (!active) return
    const next = { ...active, ...changes, updatedAt: new Date().toISOString() }
    update({ notes: put(notes, next) })
  }

  function deleteActive() {
    if (!active) return
    if (!confirmDelete) { setConfirmDelete(true); return }
    const remaining = notes.filter(n => n.id !== active.id)
    update({ notes: remaining }, 'Note deleted')
    setSelectedId(remaining[0]?.id ?? null)
    setConfirmDelete(false)
  }

  function insertSnippet(snippet) {
    const el = textareaRef.current
    if (!el || !active) return
    const start = el.selectionStart ?? active.body.length
    const end = el.selectionEnd ?? start
    const nextBody = active.body.slice(0, start) + snippet + active.body.slice(end)
    patchActive({ body: nextBody })
    requestAnimationFrame(() => {
      el.focus()
      const pos = start + snippet.length
      el.setSelectionRange(pos, pos)
    })
  }

  function captureTextareaSelection() {
    const el = textareaRef.current
    if (!el) return
    const text = el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0).trim()
    setSelection(text)
  }

  function capturePreviewSelection() {
    const sel = window.getSelection?.()
    if (!sel || !previewRef.current) return
    const text = sel.toString().trim()
    if (text && previewRef.current.contains(sel.anchorNode)) {
      setSelection(text)
    }
  }

  function makeFlashcard() {
    if (!active) return
    const courseId = active.courseId || data.activeId || data.courses[0]?.id
    if (!courseId) { notify?.('Add a course first to save flashcards'); return }
    const course = data.courses.find(c => c.id === courseId)
    const chapter = course?.chapters.find(ch => ch.id === active.chapterId)
    const topic = chapter?.topics?.[0] || ''
    const chosen = selection || active.body.trim()
    const isEquation = /^\s*(\$\$|\$|\\\(|\\\[)/.test(chosen) || /\\[a-zA-Z]+/.test(chosen)
    const front = isEquation
      ? `Write or explain: ${active.title || 'this equation'}`
      : (chosen.length <= 160 && chosen.includes('?') ? chosen : `Explain: ${active.title || chosen.slice(0, 60)}`)
    const back = chosen.slice(0, 1200)
    open('card', null, { prefill: { courseId, topic, front, back } })
  }

  function exportMd() {
    if (!active) return
    const header = `# ${active.title || 'Untitled note'}\n\n`
    download(noteFilename(active.title), 'text/markdown;charset=utf-8', header + active.body)
    notify('Note exported')
  }

  return <div className="stack feature notes-page">
    <div className="page-heading">
      <div><h1>Notes</h1><small>Markdown with offline LaTeX equations</small></div>
      <button className="primary" onClick={createNote}><Plus size={15}/>New note</button>
    </div>

    <div className="notes-layout">
      <section className="panel notes-sidebar">
        <label className="find"><Search size={16}/><input type="search" aria-label="Search notes" placeholder="Search notes" value={query} onChange={e => setQuery(e.target.value)}/></label>
        <select aria-label="Filter notes by course" value={courseFilter} onChange={e => setCourseFilter(e.target.value)}>
          <option value="">All notes ({notes.length})</option>
          <option value="_general">General notes</option>
          {data.courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <div className="notes-list">
          {filtered.map(n => {
            const c = data.courses.find(row => row.id === n.courseId)
            const ch = c?.chapters.find(row => row.id === n.chapterId)
            return <button key={n.id} type="button" className={'note-item' + (active?.id === n.id ? ' active' : '')}
              onClick={() => { setSelectedId(n.id); setConfirmDelete(false) }}>
              <b>{n.title || 'Untitled note'}</b>
              <small>{[c?.shortName || 'General', ch?.title].filter(Boolean).join(' · ')}</small>
              <span className="note-snippet">{noteSnippet(n.body) || 'Empty note'}</span>
            </button>
          })}
          {!filtered.length && <div className="empty">
            <p>{notes.length ? 'No matching notes.' : 'No notes yet.'}</p>
            <button className="text-link" onClick={createNote}><Plus size={14}/>Create your first note</button>
          </div>}
        </div>
      </section>

      <section className="panel notes-editor-panel">
        {active ? <>
          <div className="note-header">
            <input className="note-title-input" aria-label="Note title" value={active.title}
              onChange={e => patchActive({ title: e.target.value })} placeholder="Note title"/>
            <div className="actions">
              <div className="modes note-modes" role="group" aria-label="Editor layout">
                <button type="button" aria-pressed={mode === 'edit'} onClick={() => setMode('edit')}><Pencil size={13}/>Edit</button>
                <button type="button" aria-pressed={mode === 'split'} onClick={() => setMode('split')} className="split-btn">Split</button>
                <button type="button" aria-pressed={mode === 'preview'} onClick={() => setMode('preview')}><Eye size={13}/>Preview</button>
              </div>
              <button type="button" className="outline flashcard-btn" title={selection ? 'Turn selection into a flashcard' : 'Create flashcard from this note'} onClick={makeFlashcard}>
                <Layers size={14}/><span>{selection ? 'Selection → Card' : 'To card'}</span>
              </button>
              <button type="button" className="icon" title="Export Markdown" aria-label="Export Markdown" onClick={exportMd}><Download size={16}/></button>
              <button type="button" className={confirmDelete ? 'danger' : 'icon delete'} aria-label="Delete note" onClick={deleteActive}>
                {confirmDelete ? 'Confirm' : <Trash2 size={16}/>}
              </button>
            </div>
          </div>

          <div className="note-links">
            <label>Course
              <select value={active.courseId} onChange={e => patchActive({ courseId: e.target.value, chapterId: '' })}>
                <option value="">General</option>
                {data.courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label>Chapter
              <select value={active.chapterId} disabled={!activeCourse?.chapters.length}
                onChange={e => patchActive({ chapterId: e.target.value })}>
                <option value="">None</option>
                {(activeCourse?.chapters ?? []).map(ch => <option key={ch.id} value={ch.id}>{ch.title}</option>)}
              </select>
            </label>
          </div>

          {mode !== 'preview' && <div className="math-toolbar" role="toolbar" aria-label="Formatting and math">
            {toolbarItems.map(([label, snippet]) =>
              <button key={label} type="button" onClick={() => insertSnippet(snippet)}>{label}</button>)}
          </div>}

          <div className={'note-panes mode-' + mode}>
            {mode !== 'preview' && <textarea ref={textareaRef} className="note-textarea" aria-label="Note Markdown editor"
              value={active.body} onChange={e => patchActive({ body: e.target.value })}
              onSelect={captureTextareaSelection} onKeyUp={captureTextareaSelection} onMouseUp={captureTextareaSelection}
              placeholder="Write Markdown with inline $x^2$ or block $$...$$ equations…"/>}
            {mode !== 'edit' && <div ref={previewRef} className="note-preview" aria-label="Rendered note preview"
              onMouseUp={capturePreviewSelection} onKeyUp={capturePreviewSelection}
              dangerouslySetInnerHTML={{ __html: rendered }}/>}
          </div>
          <small className="note-meta">Saved locally · Updated {new Date(active.updatedAt).toLocaleString()} · Raw HTML is disabled for safety.</small>
        </> : <div className="empty note-empty">
          <FileText size={32}/>
          <p>Create a note to capture lecture summaries, derivations and LaTeX equations offline.</p>
          <button className="primary" onClick={createNote}><Plus size={15}/>New note</button>
        </div>}
      </section>
    </div>
  </div>
}
