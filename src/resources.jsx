import React, { useEffect, useRef, useState } from 'react'
import {
  Archive, ChevronLeft, ChevronRight, Download, ExternalLink, FileText, FileUp,
  FolderOpen, Image, Link2, Paperclip, Pencil, Plus, Search, Trash2, X,
} from 'lucide-react'
import { archived } from './academics'
import { useDashboard, download, put, uid } from './model'
import {
  categories, cleanupResources, readResourceFile, validateResources, webAddress, writeResourceFiles,
} from './resource-store'
import './resources.css'

function bytes(size) {
  if (size < 1024) return size + ' B'
  if (size < 1024 ** 2) return Math.ceil(size / 1024) + ' KB'
  return Number((size / 1024 ** 2).toFixed(1)) + ' MB'
}

function documentType(name) {
  if (/\.pdf$/i.test(name)) return 'PDF'
  if (/\.docx?$/i.test(name)) return 'Word'
  if (/\.(png|gif|jpe?g|webp|avif)$/i.test(name)) return 'Image'
  if (/\.(txt|md|csv|tsv)$/i.test(name)) return 'Text'
  return 'File'
}

function PdfReader({ file }) {
  const [pdf, setPdf] = useState(null)
  const [number, setNumber] = useState(1)
  const [error, setError] = useState(false)
  const canvas = useRef()

  useEffect(() => {
    let task, active = true
    async function load() {
      // Reuse the outline reader's bundled worker. Only draw the page pixels.
      await import('./pdf')
      const { getDocument } = await import('pdfjs-dist')
      const data = new Uint8Array(await file.arrayBuffer())
      if (!active) return
      task = getDocument({ data, useWorkerFetch: false, disableFontFace: true })
      const document = await task.promise
      if (active) setPdf(document)
    }
    load().catch(() => { if (active) setError(true) })
    return () => { active = false; task?.destroy() }
  }, [file])

  useEffect(() => {
    if (!pdf) return
    let active = true, job
    async function render() {
      const page = await pdf.getPage(number)
      if (!active) return
      const base = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: Math.min(1350 / base.width, 2400 / base.height) })
      canvas.current.width = viewport.width
      canvas.current.height = viewport.height
      job = page.render({ canvas: canvas.current, viewport })
      await job.promise
      page.cleanup()
    }
    render().catch(() => { if (active) setError(true) })
    return () => { active = false; job?.cancel() }
  }, [pdf, number])

  if (error) return <p className="hint">PDF preview unavailable. Download a copy to read it.</p>
  if (!pdf) return <p className="hint">Loading PDF…</p>
  return <>
    <div className="pdf-controls">
      <button className="icon" disabled={number === 1} aria-label="Previous page" onClick={() => setNumber(number - 1)}><ChevronLeft/></button>
      <span aria-live="polite">Page {number} of {pdf.numPages}</span>
      <button className="icon" disabled={number === pdf.numPages} aria-label="Next page" onClick={() => setNumber(number + 1)}><ChevronRight/></button>
    </div>
    <canvas key={number} ref={canvas} aria-label={'PDF page ' + number}/>
  </>
}

// Files never become live web pages. Text is escaped by React and only
// raster images get an object URL for display.
function FileContents({ name, type, file }) {
  const [content, setContent] = useState(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    let active = true, url
    async function load() {
      if (type === 'Image') {
        const extension = name.split('.').pop().toLowerCase().replace(/^jpg$/, 'jpeg')
        url = URL.createObjectURL(file.slice(0, file.size, 'image/' + extension))
        setContent(url)
      } else if (type === 'Text' || type === 'Word') {
        const text = type === 'Text' ? await file.text() : await (await import('./word')).wordText(file)
        if (active) setContent(text)
      }
    }
    load().catch(() => { if (active) setError(true) })
    return () => { active = false; if (url) URL.revokeObjectURL(url) }
  }, [file, name, type])
  if (error || type === 'File') return <p className="hint">Download this file to open it in another app.</p>
  if (type === 'PDF') return <PdfReader file={file}/>
  if (content === null) return <p className="hint">Opening file…</p>
  if (type === 'Image') return <img alt="Attached study material" src={content} onError={() => setError(true)}/>
  return <div className="reading-text">{content || 'This file is empty.'}</div>
}

function FilePreview({ row, file, close }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} aria-label={row.title} className="modal wide resource-preview" onCancel={close}
    onClick={event => { if (event.target === ref.current) close() }}>
    <div>
      <div className="dialog-head">
        <div><h2>{row.title}</h2><small>{row.filename} · {bytes(row.size)}</small></div>
        <button className="icon" aria-label="Download file" title="Download file"
          onClick={() => download(row.filename, 'application/octet-stream', file)}><Download/></button>
        <button className="icon" aria-label="Close" onClick={close}><X/></button>
      </div>
      <div className="dialog-body">
        <FileContents name={row.filename} type={documentType(row.filename)} file={file}/>
      </div>
    </div>
  </dialog>
}

function ResourceRow({ row, compact = false }) {
  const { open } = useDashboard()
  const [file, setFile] = useState(null)
  const [error, setError] = useState('')
  const link = row.kind === 'link' && webAddress(row.url)
  const type = link ? 'Link' : documentType(row.filename)
  const Icon = link ? Link2 : type === 'Image' ? Image : type === 'File' ? Archive : FileText
  async function access(save) {
    setError('')
    try {
      const content = await readResourceFile(row)
      if (save) download(row.filename, 'application/octet-stream', content)
      else setFile(content)
    } catch (err) { setError(err.message) }
  }
  const label = <>
    <span className={'subject ' + (link ? 'blue' : type === 'Image' ? 'green' : 'violet')}><Icon/></span>
    <span className="resource-label"><b>{row.title}</b>
      <small>{!compact && row.category && row.category + ' · '}{link ? link.hostname : type + ' · ' + bytes(row.size)}</small>
    </span>
  </>
  return <div className="resource-item">
    <div className="resource-row">
      {link ? <a className="resource-main" href={link.href} target="_blank" rel="noopener noreferrer" title={link.href}>
        {label}<ExternalLink size={16}/></a> :
        <>
          <button className="resource-main" aria-label={'Open ' + row.title} onClick={() => access(false)}>{label}</button>
          <button className="icon" title="Download" aria-label={'Download ' + row.title} onClick={() => access(true)}><Download size={17}/></button>
        </>}
      {row.category==='Past paper'&&<button className="text-link" onClick={()=>open('attempt',null,{resource:row})}>Log attempt</button>}
      <button className="icon" title="Edit resource" aria-label={'Edit resource ' + row.title} onClick={() => open('resource', row)}><Pencil size={16}/></button>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {file && <FilePreview row={row} file={file} close={() => setFile(null)}/>}
  </div>
}

export function ChapterResources({ chapter }) {
  const { data, course, open } = useDashboard()
  const items = (data.resources ?? []).filter(r => r.courseId === course.id && r.chapterId === chapter.id)
  return <div className="chapter-resources">
    <div className="resource-chapter-title">
      <b><Paperclip size={15}/>Resources {items.length > 0 && <span className="count">{items.length}</span>}</b>
      <button className="text-link" onClick={() => open('resource', null, { chapterId: chapter.id })}><Plus size={15}/>Add resource</button>
    </div>
    {items.map(row => <ResourceRow key={row.id} row={row} compact/>)}
  </div>
}

export function Resources() {
  const { data, course, open } = useDashboard()
  const [courseId, setCourseId] = useState(course.id)
  const [chapterId, setChapterId] = useState('')
  const [category, setCategory] = useState('')
  const [query, setQuery] = useState('')
  const selected = data.courses.find(c => c.id === courseId)
  const list = data.resources ?? []
  const groups = []
  for (const c of selected ? [selected] : data.courses.filter(c=>!archived(data,c))) {
    const chapters = [{ id: '', title: 'General' }, ...c.chapters]
    for (const ch of chapters) {
      if (chapterId && ch.id !== chapterId) continue
      const rows = list.filter(r => r.courseId === c.id && r.chapterId === ch.id &&
        (!category || (r.category || 'Other') === category) &&
        [r.title, r.filename, r.url, r.category, c.name, c.code, ch.title].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
      if (rows.length) groups.push({ c, ch, rows: rows.reverse() })
    }
  }
  const total = groups.reduce((count, group) => count + group.rows.length, 0)
  const filtered = Boolean(category || chapterId || query.trim())
  function add() { open('resource', null, { chapterId, courseId: selected?.id || course.id, category }) }
  return <div className="library">
    <div className="page-heading">
      <div><h1>Study resources</h1><small>{selected?.name || 'All courses'}</small></div>
      <button className="primary" onClick={add}><Plus size={17}/>Add resource</button>
    </div>
    <section className="panel">
      <div className="library-filters">
        <label className="find"><Search size={17}/><input type="search" aria-label="Search resources"
          placeholder="Search files and links" value={query} onChange={e => setQuery(e.target.value)}/></label>
        <select aria-label="Filter by course" value={courseId} onChange={e => { setCourseId(e.target.value); setChapterId('') }}>
          <option value="">All courses</option>{data.courses.filter(c=>!archived(data,c)).map(c => <option key={c.id} value={c.id}>{c.shortName || c.name}</option>)}
        </select>
        {selected && <select aria-label="Filter by chapter" value={chapterId} onChange={e => setChapterId(e.target.value)}>
          <option value="">All chapters</option>
          {selected.chapters.map((ch, i) => <option key={ch.id} value={ch.id}>Chapter {i + 1} · {ch.title}</option>)}
        </select>}
        <select aria-label="Filter by category" value={category} onChange={e => setCategory(e.target.value)}>
          <option value="">All categories</option>{categories.map(name => <option key={name}>{name}</option>)}
        </select>
      </div>
      {groups.map(({ c, ch, rows }) => <section className="library-group" key={JSON.stringify([c.id, ch.id])}>
        <div className="resource-chapter-title">
          <h2>{!selected && (c.shortName || c.name) + ' · '}{ch.title}<span className="count">{rows.length}</span></h2>
        </div>
        {rows.map(row => <ResourceRow key={row.id} row={row}/>)}
      </section>)}
      {!total && <div className="library-blank">
        <span><FolderOpen size={28}/></span>
        <h2>{filtered ? 'No matching resources' : 'Keep your study materials together'}</h2>
        {filtered
          ? <button className="text-link" onClick={() => { setQuery(''); setCategory(''); setChapterId('') }}>Clear filters</button>
          : <p>Use Add resource to save notes, past papers and links for a course or chapter.</p>}
      </div>}
    </section>
    <p className="hint">Files are saved locally and included in backups. Enabling cloud sync also copies them to your linked folder or server.</p>
  </div>
}

function fileTitle(name) {
  return name.replace(/\.[^.]+$/, '').replaceAll('_', ' ').trim() || name
}

export function ResourceEditor({ item, chapterId, courseId, category }) {
  const { data, course, update, close, demo } = useDashboard()
  const [draft, change] = useState(() => item || {
    id: uid(), courseId: courseId || course.id, chapterId: chapterId || '', kind: 'file',
    title: '', category: category || categories[0], filename: '', url: '', fileId: '', size: 0,
  })
  const [files, setFiles] = useState([])
  const [deleting, setDeleting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const selected = data.courses.find(c => c.id === draft.courseId)
  const input = useRef()
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])
  const existing = data.resources ?? []
  const isLink = draft.kind === 'link'

  function selectFiles(chosen) {
    if (!chosen.length) return
    setFiles([...chosen].map(file => ({ id: uid(), file, name: fileTitle(file.name) })))
    setError('')
    if (!item) change({ ...draft, title: '' })
  }

  async function save(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      let resources
      const pairs = []
      const title = draft.title.trim()
      if (isLink) {
        const link = webAddress(draft.url)
        if (!link) throw new Error('Enter a full web address starting with https:// or http://.')
        resources = put(existing, { ...draft, title: title || link.hostname, url: link.href, filename: '', fileId: '', size: 0 })
      } else if (files.length) {
        resources = existing
        for (const { file, id, name } of files) {
          const fileId = uid()
          pairs.push([fileId, file])
          resources = put(resources, { ...draft, id: item?.id || id, title: title || name, url: '',
            filename: file.name, fileId, size: file.size })
        }
      } else if (draft.fileId) {
        resources = put(existing, { ...draft, title: title || fileTitle(draft.filename), url: '' })
      } else throw new Error('Choose a file to attach.')
      validateResources({ courses: data.courses, resources })
      await writeResourceFiles(pairs,demo)
      // Dismissing the modal during a large write must not commit a stale
      // resource list or dismiss another dialog opened in the meantime.
      if (!active.current) {
        await cleanupResources({ resources }, data)
        return
      }
      update({ resources }, item ? 'Resource updated' : files.length > 1 && !isLink ? 'Resources added' : 'Resource added')
      close()
    } catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }

  function remove() {
    update({ resources: existing.filter(row => row.id !== item.id) }, 'Resource removed')
    close()
  }

  if (deleting) return <div className="stack">
    <p>Remove “{item.title}” from your library? {item.kind === 'file' && 'This deletes the saved copy from this device.'}</p>
    <div className="form-actions">
      <button className="outline" onClick={() => setDeleting(false)}>Cancel</button>
      <button className="danger" onClick={remove}>Remove resource</button>
    </div>
  </div>

  return <form className="stack library-editor" onSubmit={save}>
    <div className="library-switch">
      <button type="button" aria-pressed={!isLink} onClick={() => change({ ...draft, kind: 'file' })}><FileUp size={16}/>File</button>
      <button type="button" aria-pressed={isLink} onClick={() => change({ ...draft, kind: 'link' })}><Link2 size={16}/>Web link</button>
    </div>
    {isLink ? <label>Web address<input type="url" placeholder="https://…" required value={draft.url} onChange={e => change({ ...draft, url: e.target.value })}/></label>
      : <>
        <button className="dropzone" type="button" onClick={() => input.current.click()}
          onDragOver={e => e.preventDefault()} onDrop={e => {
            e.preventDefault()
            const dropped = e.dataTransfer.files
            if (item && dropped.length > 1) setError('Choose one replacement file.')
            else selectFiles(dropped)
          }}>
          <FileUp size={22}/>
          <b>{files.length > 1 ? files.length + ' files selected' : files[0]?.file.name || draft.filename || 'Choose files or drop them here'}</b>
          <small>{files.length || draft.filename ? 'Choose a replacement' : 'Notes, past papers, slides and other study materials'}</small>
        </button>
        <input ref={input} aria-label="Attach files" hidden type="file" multiple={!item}
          onChange={e => { selectFiles(e.target.files); e.target.value = '' }}/>
      </>}
    {files.length > 1 && !isLink
      ? <div className="resource-batch">{files.map(row => <div key={row.id}>
        <span>{row.file.name}</span><button type="button" className="icon" aria-label={'Remove ' + row.file.name}
          onClick={() => setFiles(files.filter(f => f.id !== row.id))}><X size={15}/></button>
      </div>)}</div>
      : <label>Title<input value={draft.title} placeholder={isLink ? 'Use website name' : files[0]?.name || 'Use file name'}
          onChange={e => change({ ...draft, title: e.target.value })}/></label>}
    <div className="form-grid">
      <label>Course<select value={draft.courseId} onChange={e => change({ ...draft, courseId: e.target.value, chapterId: '' })}>
        {data.courses.filter(c=>!archived(data,c)).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select></label>
      <label>Category<select value={draft.category || 'Other'} onChange={e => change({ ...draft, category: e.target.value })}>
        {categories.map(name => <option key={name}>{name}</option>)}
      </select></label>
      <label className="span">Chapter<select value={draft.chapterId} onChange={e => change({ ...draft, chapterId: e.target.value })}>
        <option value="">General course material</option>
        {selected.chapters.map((ch, i) => <option key={ch.id} value={ch.id}>Chapter {i + 1} · {ch.title}</option>)}
      </select></label>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="form-actions">
      {item && <button type="button" aria-label="Remove resource" className="icon delete" onClick={() => setDeleting(true)} disabled={busy}><Trash2 size={17}/></button>}
      <button type="button" className="outline" onClick={close} disabled={busy}>Cancel</button>
      <button className="primary" disabled={busy}>{busy ? 'Saving…' : item ? 'Save changes' : files.length > 1 && !isLink ? 'Save resources' : 'Save resource'}</button>
    </div>
  </form>
}
