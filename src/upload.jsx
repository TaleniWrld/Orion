import React, { useState, useRef } from 'react'
import { FileUp, Plus, Trash2, ChevronDown, FileText } from 'lucide-react'
import { useDashboard, uid, dayLabel } from './model'
import { pruneResources } from './resource-store'
import { readCourseFile } from './sharing'
import { outlineDraft } from './import'
import { proposeLinks, revise } from './revision'
import { archived } from './academics'
import { parseBackup } from './portability'
import { ChapterFields, ContactFields, CourseFields, EntryFields, emptyContact, emptyEntry, normalizeCourse, colors } from './fields'

function ReviewList({ title, addLabel, rows, change, fields: Fields, blank, course }) {
  return <div id={'review-' + title} className="review-list">
    <h3>{title} <span className="count">{rows.length}</span></h3>
    {rows.map((row, index) => <details key={row.id} open={row.isNew || undefined}>
      <summary>
        <span>{row.name || row.title || addLabel}</span>
        <small>{row.type ? dayLabel(row.date) : row.email || row.phone || (row.topics?.length || 0) + (row.topics?.length === 1 ? ' topic' : ' topics')}</small>
        <ChevronDown size={15}/>
      </summary>
      <div className="stack">
        <Fields item={row} change={value => change(rows.map((e, i) => i === index ? value : e))} course={course} review/>
        <button type="button" className="text-link remove" onClick={() => change(rows.filter(e => e.id !== row.id))}><Trash2 size={14}/>Remove</button>
      </div>
    </details>)}
    <button type="button" className="text-link" onClick={() => change([...rows, { ...blank, id: uid(), isNew: true }])}><Plus size={15}/>{addLabel}</button>
  </div>
}

function Review({ draft, setDraft, filename, back }) {
  const { data, update, go } = useDashboard()
  const { course, entries, contacts, evidence, suggestions } = draft
  const [error, setError] = useState('')
  const [target,pick]=useState('')
  const [overrides,match]=useState({})
  const [rules,apply]=useState(false)
  const originals=data.entries.filter(e=>e.courseId===target)
  const links={...proposeLinks(entries,originals),...overrides}
  const build=()=>revise(data,target,{
    course:normalizeCourse(course),contacts,entries:entries.map(e=>({...e,weight:course.rule==='weighted'&&e.type!=='Exam'?Number(e.weight):0}))
  },links,rules)
  let diff,problem
  if(target)try{diff=build()}catch(err){problem=err.message}
  const duplicate = data.courses.some(c => c.code && course.code && c.code.toLowerCase() === course.code.toLowerCase())
  const change = changes => setDraft({ ...draft, ...changes })
  function save(e) {
    e.preventDefault()
    function bind({ isNew, ...row }) { return { ...row, courseId: course.id } }
    const c = normalizeCourse(course)
    c.chapters = c.chapters.map(({ isNew, ...ch }) => ({ ...ch, topics: ch.topics.map(s => s.trim()).filter(Boolean) }))
    if(target){
      try {
        const {patch}=build()
        parseBackup(JSON.stringify({...data,...patch}))
        update(patch,'Outline updated · marks retained')
        go('Overview')
      } catch(err){setError(err.message+' Check the assessment matches and weights.')}
      return
    }
    const next = {
      ...data, activeId: c.id, studyTerm: c.term || data.term,
      courses: [...data.courses, c],
      entries: [...data.entries, ...entries.map(row => ({
        ...bind(row), weight: c.rule === 'weighted' && row.type !== 'Exam' ? Number(row.weight) : 0,
      }))],
      contacts: [...data.contacts, ...contacts.map(bind)],
    }
    try {
      parseBackup(JSON.stringify(pruneResources(next)))
      update(next, 'Course imported')
      go('Overview')
    } catch (err) { setError(err.message + ' Check the extracted fields before saving.') }
  }
  return <form className="stack review" onSubmit={save} onInvalid={e => {
    const block = e.target.closest('details')
    if (block) block.open = true
  }}>
    <div className="review-title"><FileText size={21}/><b>{filename}</b><button type="button" className="text-link" onClick={back}>Change</button></div>
    <h3>Review your course</h3>
    <label>Import as<select aria-label="Import as" value={target} onChange={e=>{pick(e.target.value);match({});setError('');apply(false)}}>
      <option value="">New course</option>
      {data.courses.filter(c=>!archived(data,c)).map(c=><option value={c.id} key={c.id}>Update {c.name} · {c.term||data.term}</option>)}
    </select></label>
    <div className="review-summary">
      {[[entries, 'Assessments'], [course.chapters, 'Chapters'], [contacts, 'Lecturers']].map(([rows, title]) =>
        <button type="button" key={title} onClick={() => document.getElementById('review-' + title).scrollIntoView({ block: 'start' })}>
          <b>{rows.length}</b>{title}
        </button>)}
    </div>
    <p className="hint">Check dates, weights and contact details before saving. Expand any row to edit it.</p>
    {suggestions.length > 0 && <p className="warning">Suggested defaults to confirm — {suggestions.join(', ')}.</p>}
    {evidence.length > 0 && <details className="evidence">
      <summary>Grading text found in the outline</summary>
      <ul>{evidence.map((line, i) => <li key={i}>{line}</li>)}</ul>
    </details>}
    <CourseFields item={course} change={course => change({ course })} review/>
    {course.rule === 'weighted' && <p className="warning">Review the CA weight on each entry. Group totals are shared equally unless individual weights are listed. Missing weights start at 0%.</p>}
    <ReviewList title="Assessments" rows={entries} fields={EntryFields} change={entries => change({ entries })} blank={emptyEntry} course={course} addLabel="Add entry"/>
    <ReviewList title="Chapters" rows={course.chapters} fields={ChapterFields} change={chapters => change({ course: { ...course, chapters } })} blank={{ title: '', topics: [], done: false }} addLabel="Add chapter"/>
    <ReviewList title="Lecturers" rows={contacts} fields={ContactFields} change={contacts => change({ contacts })} blank={emptyContact} addLabel="Add lecturer"/>
    {target&&<div className="stack revision">
      <h3>Match assessments</h3>
      <p className="hint">Match renamed work to keep marks and totals. Existing course details, study progress, notes and reminders stay in place. Missing items are kept. Remove unwanted additions above.</p>
      {entries.map(row=><label key={row.id}>{row.title}<select value={links[row.id]||''} onChange={e=>match({...overrides,[row.id]:e.target.value})}>
        <option value="">Add new assessment</option><option value="skip">Skip</option>
        {originals.filter(o=>o.type===row.type).map(o=><option key={o.id} value={o.id}>{o.title} · {o.missed?'Missed':o.score===null?'Pending':o.score+'/'+o.total}</option>)}
      </select></label>)}
      <label className="checkbox"><input type="checkbox" checked={rules} onChange={e=>apply(e.target.checked)}/>Update CA rules, minimums and matched weights</label>
      <h3>Review changes · {diff?.changes.length||0}</h3>
      {problem&&<p className="error">{problem}</p>}
      {diff?.changes.map((t,i)=><p key={i}>{t}</p>)}
      {!problem&&!diff?.changes.length&&<p>No changes detected.</p>}
      {!!diff?.retained.length&&<p className="hint">Kept separately · {diff.retained.join(', ')}</p>}
    </div>}
    {duplicate && !target && <p className="warning">That course code already exists. Import creates a separate course.</p>}
    {error && <p className="error" role="alert">{error}</p>}
    <div className="form-actions">
      <button type="button" className="outline" onClick={back}>Back</button>
      <button className="primary" disabled={!!target&&!diff?.changes.length}>{target?'Apply changes':'Import course'}</button>
    </div>
  </form>
}

export function UploadOutline() {
  const { data, open } = useDashboard()
  const input = useRef()
  const [draft, setDraft] = useState(null)
  const [filename, setFilename] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [drag, setDrag] = useState(false)
  function preview(source, name) {
    try {
      const result = name.toLowerCase().endsWith('.json') ? readCourseFile(source) : outlineDraft(source)
      result.course.term ||= data.studyTerm || data.term
      result.course.color = colors[data.courses.length % colors.length]
      setDraft(result)
      input.current?.closest('dialog')?.scrollTo(0, 0)
      setFilename(name)
      setError('')
    } catch (err) { setError(err.message) }
  }
  async function read(file) {
    if (!file || busy) return
    setError('')
    setBusy('Reading outline…')
    try {
      let source
      if (/\.pdf$/i.test(file.name)) {
        const { pdfText } = await import('./pdf')
        source = await pdfText(file, (n, count) => setBusy('Reading page ' + n + ' of ' + count + '…'))
      } else if (/\.docx?$/i.test(file.name)) {
        const { wordText } = await import('./word')
        source = await wordText(file)
      } else if (/\.(txt|json)$/i.test(file.name)) source = await file.text()
      else throw new Error('Choose an outline or a shared Orion course file.')
      preview(source, file.name)
    } catch (err) {
      setError(err.name === 'PasswordException' ? 'Unlock the PDF before importing it.' : (err.message || 'Could not read this file.') + ' You can paste the outline text below.')
    } finally { setBusy('') }
  }
  if (draft) return <Review draft={draft} setDraft={setDraft} filename={filename} back={() => setDraft(null)}/>
  return <div className="stack">
    <p className="muted">Upload an outline or a course shared by a classmate. Review everything before saving.</p>
    <button className={'dropzone' + (drag ? ' dragging' : '')} disabled={!!busy}
      onClick={() => input.current.click()} onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
      onDrop={e => { e.preventDefault(); setDrag(false); read(e.dataTransfer.files[0]) }}>
      <FileUp size={30}/><b>{busy || 'Choose a file or drop it here'}</b><small>PDF, Word (.docx, .doc), plain text or .course.json</small>
    </button>
    <input hidden type="file" aria-label="Outline file" accept=".pdf,.docx,.doc,.txt,.json" ref={input} onChange={e => { read(e.target.files[0]); e.target.value = '' }}/>
    <p className="hint">Only the extracted fields are saved. Scanned pages need text recognition first.</p>
    {error && <p className="error" role="alert">{error}</p>}
    <details className="paste"><summary>Paste outline text</summary>
      <textarea rows="7" aria-label="Outline text" value={text} onChange={e => setText(e.target.value)}/>
      <button className="primary" disabled={!!busy || !text.trim()} onClick={() => preview(text, 'Pasted text')}>Review outline</button>
    </details>
    <button className="text-link" onClick={() => open('course')}>Enter course manually <ChevronDown size={15}/></button>
  </div>
}
