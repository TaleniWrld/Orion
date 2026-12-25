import React, { useEffect, useRef, useState } from 'react'
import { Download, FileUp, Search, Trash2, Upload, X, ChevronRight, Zap, Timer, Plus } from 'lucide-react'
import { useDashboard, uid, put, download, todayString, maxEntries, marked, percent, types } from './model'
import { calculate, optionalNumber } from './grades'
import { parseBackup } from './portability'
import { Lecturers } from './views'
import { Planner, Rules } from './progress'
import { EntryFields, ChapterFields, ContactFields, CourseFields, MarkFields, emptyContact, emptyEntry, emptyCourse, normalizeCourse } from './fields'
import { ShareCourse } from './share'
import { Appearance } from './theme'
import { Tour } from './guide'
import { UploadOutline } from './upload'
import { EntryAlerts, ReminderSettings } from './notifications'
import { ResourceEditor } from './resources'
import { backupResources, readResourceBackup, restoreResourceFiles } from './resource-store'
import { editTopics } from './semester-tools'
import { CloudSettings, CloudButton } from './cloud'
import { PracticeEditor, ExamSimForm } from './practice'
import { ClassForm } from './schedule'
import { TimerForm } from './focus'
import { ModuleEditor, DegreeTargetForm } from './degree-view'
import { RecoveryPanel } from './recovery-view'
import { captureSnapshot } from './recovery'
import { withoutCourse } from './semester'
import { archived } from './academics'
import { buildPlan } from './study-plan'
import { InstallApp } from './install'

function Dialog({ title, children, wide }) {
  const ref = useRef()
  const { close } = useDashboard()
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    const focus = dialog.querySelector('input:not([type=hidden],[type=file],[type=range],[type=color]),textarea')
    if (focus && !matchMedia('(pointer: coarse)').matches) focus.focus({ preventScroll: true })
    return () => dialog.close()
  }, [])
  return <dialog aria-labelledby="dialog-title" ref={ref} className={'modal' + (wide ? ' wide' : '')}
    onCancel={close} onClick={e => { if (e.target === ref.current && !wide) close() }}>
    <div>
      <div className="dialog-head">
        <h2 id="dialog-title">{title}</h2>
        <button type="button" className="icon" aria-label="Close" onClick={close}><X/></button>
      </div>
      <div className="dialog-body">{children}</div>
    </div>
  </dialog>
}

function DeleteCourse({item, cancel}) {
  const {data,update,close,go,cloud,focus,demo}=useDashboard()
  const [error,setError]=useState('')
  const target=data.courses.find(c=>c.id===item.id)
  if(!target)return <p>This course is no longer in your workspace.</p>
  const next=withoutCourse(data,item.id)
  const restored=data.archivedTerms?.includes(next.studyTerm) && next.activeId
  const belongs=row=>row.courseId===item.id
  const entries=data.entries.filter(belongs)
  const files=(data.resources||[]).filter(r=>belongs(r)&&r.kind==='file')
  async function remove(){
    if(!demo) await captureSnapshot(data, 'Before deleting ' + target.name, { force: true }).catch(() => {})
    if(update(next,'Course deleted',false,{requireSave:true})===false){
      setError('Could not save the deletion. Your course is still here. Check device storage and try again.')
      return
    }
    if(focus.timer?.session.courseId===item.id)focus.set(null)
    go('Semester')
  }
  return <div className="stack delete-confirm">
    <div><h3>{target.name}</h3><small>{[target.code,target.term||data.term].filter(Boolean).join(' · ')}</small></div>
    <p>Delete this course and its assessments, marks, chapters, contacts, timetable, practice records, study progress and resources?</p>
    <p className="hint">{entries.length} assessments · {entries.filter(marked).length} marked · {files.length} attached files</p>
    {restored&&<p className="warning">This is your last active course. Orion will restore {next.studyTerm} from the archive so you have an active semester.</p>}
    <p className="warning">{demo?'This change only affects the demo.':'This cannot be undone.'}{cloud.config?' Deletion will also sync to your linked devices.':''}</p>
    {error&&<p role="alert" className="error">{error}</p>}
    <div className="form-actions">
      <button className="outline" onClick={cancel||close}>Cancel</button>
      <button className="danger" onClick={remove}><Trash2 size={16}/>Delete course</button>
    </div>
  </div>
}

function Editor({ kind, item, courseId, date, focusAlerts }) {
  useEffect(() => {
    if (!focusAlerts) return
    const id = requestAnimationFrame(() => {
      const el = document.querySelector('dialog .reminder-fields select')
      el?.scrollIntoView({block:'center'})
      el?.focus({preventScroll:true})
    })
    return () => cancelAnimationFrame(id)
  }, [focusAlerts])
  const { course, data, update, updateCourse, go, open, close } = useDashboard()
  const initial = {
    course: { ...emptyCourse, term: data.studyTerm || data.term }, chapter: { title: '', topics: [], done: false },
    contact: emptyContact, entry: { ...emptyEntry, courseId: courseId || course?.id, date: date || '',
      type: course && (courseId || course.id) === course.id && course.rule === 'calculus' ? 'Tutorial' : 'Assignment' },
  }
  const [draft, change] = useState(() => {
    if (item && kind === 'course') return { ...item, term: item.term || data.term }
    return item || { ...initial[kind], id: uid() }
  })
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const chosen = data.courses.find(c => c.id === draft.courseId) || course
  const other = data.entries.filter(e => e.courseId === chosen?.id && e.id !== draft.id)
  const normalized = { ...draft, total: Number(draft.total), score: optionalNumber(draft.score), weight: draft.type === 'Exam' ? 0 : Number(draft.weight) }
  const canDelete = item && kind !== 'mark'
  const noun = ({ entry: 'entry', mark: 'mark', course: 'course', contact: 'lecturer', chapter: 'chapter' })[kind]

  function save(e) {
    e.preventDefault()
    try {
      let patch
      if (kind === 'chapter') {
        const chapters = put(course.chapters, editTopics(draft, item))
        updateCourse({ chapters }, 'Chapter saved')
        close()
        return
      }
      if (kind === 'contact') {
        if (!draft.email.trim() && !draft.phone.trim()) throw new Error('Add an email address or a phone number.')
        patch = { contacts: put(data.contacts, { ...draft, courseId: course.id }) }
      } else if (kind === 'course') {
        patch = { courses: put(data.courses, normalizeCourse(draft)), activeId: draft.id, studyTerm: draft.term || data.term }
      } else {
        if (other.filter(row => row.type === draft.type).length >= maxEntries(chosen, draft.type)) throw new Error('All slots for this type are in use. Choose a different type or edit the existing entry.')
        patch = { entries: put(data.entries, normalized) }
        if (!item) patch.activeId = draft.courseId
      }
      parseBackup(JSON.stringify({ ...data, ...patch }))
      update(patch, kind === 'mark' ? 'Mark updated' : item ? 'Changes saved' : 'Added ' + noun)
      if (kind === 'course' && !item) go('Overview')
      else close()
    } catch (err) { setError(err.message) }
  }
  function remove() {
    const without = list => list.filter(i => i.id !== item.id)
    if (kind === 'chapter') updateCourse({ chapters: without(course.chapters) }, 'Chapter deleted')
    else if (kind === 'contact') update({ contacts: without(data.contacts) }, 'Lecturer removed')
    else update({ entries: without(data.entries) }, 'Entry deleted')
    close()
  }
  if (deleting && kind==='course') return <DeleteCourse item={item} cancel={()=>setDeleting(false)}/>
  if (deleting) return <div className="stack">
    <p>Delete {draft.title || draft.name}? This cannot be undone.</p>
    <div className="form-actions"><button className="outline" onClick={() => setDeleting(false)}>Cancel</button><button className="danger" onClick={remove}>Delete {noun}</button></div>
  </div>
  const props = { item: draft, change }
  return <form className="stack" onSubmit={save}>
    {kind === 'course' && <>
      {!item && <button className="soft" type="button" onClick={() => open('upload')}><FileUp size={17}/>Upload outline instead</button>}
      <CourseFields {...props}/>
    </>}
    {kind === 'entry' && <>
      <label>Course<select value={chosen.id} onChange={e => change({ ...draft, courseId: e.target.value, weight: 0, chapterIds: [] })}>
        {data.courses.filter(c=>!archived(data,c)).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <EntryFields {...props} course={chosen} others={other}/>
      <EntryAlerts {...props}/>
      <MarkFields {...props}/>
    </>}
    {kind === 'mark' && <>
      <h3>{draft.title}</h3>
      <MarkFields {...props}/>
      <p className="hint">Leave the mark blank to keep it pending. Enter 0 for a recorded zero.</p>
      {normalized.total > 0 && normalized.score <= normalized.total &&
        <div className="preview">CA after this change <b>{percent(calculate(chosen, [...other, normalized]).current)}</b></div>}
    </>}
    {kind === 'chapter' && <ChapterFields {...props}/>}
    {kind === 'contact' && <ContactFields {...props}/>}
    {error && <p className="error" role="alert">{error}</p>}
    {kind==='course' && item && <button className="text-link remove course-remove" type="button" onClick={()=>setDeleting(true)}><Trash2 size={16}/>Delete course</button>}
    <div className="form-actions">
      {canDelete && kind!=='course' && <button type="button" className="icon delete" aria-label={'Delete ' + noun} onClick={() => setDeleting(true)}><Trash2 size={17}/></button>}
      <button type="button" className="outline" onClick={close}>Cancel</button>
      <button className="primary">{item && kind !== 'mark' ? 'Save changes' : 'Save ' + noun}</button>
    </div>
  </form>
}

function Settings() {
  const { data, close, update, go, demo, switchDemo } = useDashboard()
  const [backup, setBackup] = useState(null)
  const [error, setError] = useState('')
  const file = useRef()
  const [busy, setBusy] = useState(false)
  async function exportData() {
    setBusy(true)
    setError('')
    try {
      const { content, extension, mime } = await backupResources(data)
      download('orion-' + todayString() + '.backup.' + extension, mime, content)
    } catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }
  async function restore() {
    setBusy(true)
    try {
      if(!demo && data.courses.length) await captureSnapshot(data, 'Before restore', { force: true }).catch(() => {})
      const incoming = await restoreResourceFiles(backup.data, backup.files)
      update(incoming, 'Backup restored', true)
      go('Semester')
    } catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }
  async function importBackup(e) {
    const selected = e.target.files[0]
    if (!selected) return
    try {
      const {json, files} = await readResourceBackup(selected)
      setBackup({ data:parseBackup(json), files })
      setError('')
    } catch (err) { setError(err.message) }
    e.target.value = ''
  }
  function save(e) {
    e.preventDefault()
    update(Object.fromEntries(new FormData(e.currentTarget)), 'Settings saved')
    close()
  }
  if (backup) return <div className="stack"><p>Replace your current data with {backup.data.courses.length} courses and {backup.data.entries.length} entries from this backup?</p>
    {error && <p className="error">{error}</p>}
    <div className="form-actions"><button className="outline" onClick={() => setBackup(null)}>Cancel</button>
      <button className="danger" disabled={busy} onClick={restore}>Replace data</button></div></div>
  return <form className="stack" onSubmit={save}>
    <button className="soft" type="button" onClick={switchDemo}>{demo?'Exit demo':'Try interactive demo'}</button>
    <CloudButton/>
    <Appearance/>
    <InstallApp/>
    <label>Programme<input name="program" required defaultValue={data.program}/></label>
    <label>School<input name="school" required defaultValue={data.school}/></label>
    <label>Default term<input name="term" required defaultValue={data.term}/></label>
    {!demo&&<><h3>Backups</h3>
    <p className="hint">Data stays local unless you link a folder or server. Backups include marks, contacts and resources. Keep them private and export one before switching devices or clearing data.</p>
    <div className="actions">
      <button type="button" className="outline" disabled={busy} onClick={exportData}><Download size={16}/>Export backup</button>
      <button type="button" className="outline" disabled={busy} onClick={() => file.current.click()}><Upload size={16}/>Restore</button>
      <input ref={file} hidden type="file" accept=".json,.zip" onChange={importBackup}/>
    </div>
    <RecoveryPanel/>
    {error && <p className="error">{error}</p>}</>}
    <div className="form-actions"><button type="button" className="outline" onClick={close}>Cancel</button><button className="primary">Save settings</button></div>
  </form>
}

function QuickCapture({ initialTab = 'note' }) {
  const { data, course, update, close, go } = useDashboard()
  const activeCourses = data.courses.filter(c => !archived(data, c))
  const [tab, setTab] = useState(activeCourses.length ? initialTab : 'note')
  const [courseId, setCourseId] = useState(course?.id || activeCourses[0]?.id || '')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [entryType, setEntryType] = useState('Assignment')
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [error, setError] = useState('')

  function submitNote(openAfter = false) {
    if (!title.trim() && !body.trim()) { setError('Add a title or note text.'); return }
    const note = {
      id: uid(),
      courseId: courseId || '',
      chapterId: '',
      title: title.trim() || body.trim().slice(0, 48),
      body: body.trim(),
      updatedAt: new Date().toISOString(),
    }
    update({ notes: put(data.notes ?? [], note) }, 'Note saved')
    if (openAfter) go('Notes', { noteId: note.id })
    else close()
  }

  function submitDeadline(e) {
    e.preventDefault()
    if (!title.trim()) { setError('Enter a deadline title.'); return }
    const chosen = activeCourses.find(c => c.id === courseId) || activeCourses[0]
    if (!chosen) { setError('Add a course first.'); return }
    try {
      const others = data.entries.filter(row => row.courseId === chosen.id)
      if (others.filter(row => row.type === entryType).length >= maxEntries(chosen, entryType)) {
        throw new Error('All slots for this type are in use for ' + chosen.name + '.')
      }
      const entry = {
        ...emptyEntry, id: uid(), courseId: chosen.id, title: title.trim(),
        type: entryType, date, time: date ? time : '', notes: body.trim(),
      }
      parseBackup(JSON.stringify({ ...data, entries: put(data.entries, entry) }))
      update({ entries: put(data.entries, entry) }, 'Deadline saved')
      close()
    } catch (err) { setError(err.message) }
  }

  return <div className="stack">
    <div className="modes practice-tabs" role="tablist" aria-label="Quick capture type">
      <button type="button" role="tab" aria-pressed={tab === 'note'} onClick={() => { setTab('note'); setError('') }}>Note</button>
      <button type="button" role="tab" aria-pressed={tab === 'deadline'} disabled={!activeCourses.length} onClick={() => { setTab('deadline'); setError('') }}>Deadline</button>
    </div>
    {tab === 'note' ? <form className="stack" onSubmit={e => { e.preventDefault(); submitNote(false) }}>
      <label>Course (optional)<select value={courseId} onChange={e => setCourseId(e.target.value)}>
        <option value="">General</option>
        {activeCourses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select></label>
      <label>Title<input value={title} onChange={e => setTitle(e.target.value)} placeholder="Quick summary or formula title"/></label>
      <label>Note (Markdown &amp; LaTeX)<textarea rows="4" value={body} onChange={e => setBody(e.target.value)} placeholder="Jot an idea, derivation or $E=mc^2$…"/></label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="outline" onClick={() => submitNote(true)}>Save &amp; open</button>
        <button className="primary"><Plus size={15}/>Save note</button>
      </div>
    </form> : <form className="stack" onSubmit={submitDeadline}>
      <label>Course<select value={courseId} onChange={e => setCourseId(e.target.value)}>
        {activeCourses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select></label>
      <label>Title<input required value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Lab report 3"/></label>
      <div className="form-grid">
        <label>Type<select value={entryType} onChange={e => setEntryType(e.target.value)}>
          {types.map(t => <option key={t}>{t}</option>)}
        </select></label>
        <label>Date<input type="date" value={date} onChange={e => setDate(e.target.value)}/></label>
        <label className="span">Time (optional)<input type="time" disabled={!date} value={time} onChange={e => setTime(e.target.value)}/></label>
      </div>
      <label>Notes (optional)<textarea rows="2" value={body} onChange={e => setBody(e.target.value)}/></label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="outline" onClick={close}>Cancel</button>
        <button className="primary"><Plus size={15}/>Save deadline</button>
      </div>
    </form>}
    <small className="hint">Tip: Press <b>C</b> anywhere to open Quick capture, <b>N</b> for Notes, <b>T</b> for a focus timer, or <b>⌘/Ctrl+K</b> for the palette.</small>
  </div>
}

function SearchAll() {
  const { data, choose, open, go } = useDashboard()
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)

  const pageNames = ['Semester', 'Study planner', 'Insights', 'Degree', 'Notes', 'Assessments', 'Calendar', 'Timetable', 'Practice', 'Gradebook', 'Chapters', 'Resources', 'Lecturers', 'Archive', 'Widgets', 'Guide']
  const nextSession = buildPlan(data).days.flatMap(d => d.sessions).find(s => !s.done)

  const actions = [
    ['Quick capture · Note or deadline', 'Action · Press C', () => open('capture'), 'capture add deadline note idea'],
    ['New note', 'Action · Press N', () => open('capture', null, { initialTab: 'note' }), 'write markdown latex'],
    ['Add deadline / entry', 'Action', () => open('entry'), 'assessment test assignment'],
    nextSession
      ? ['Start focus timer · ' + nextSession.title, 'Action · Press T', () => open('timer', nextSession), 'pomodoro study timer']
      : ['Open study planner', 'Action · Press T', () => go('Study planner'), 'timer focus study'],
    ...(data.courses.length ? [['Start timed exam simulation', 'Action', () => open('examSim'), 'mock past paper timer']] : []),
    ['Upload course outline', 'Action', () => open('upload'), 'pdf word docx import'],
    ['Add course', 'Action', () => open('course'), 'new module'],
  ]

  const pageItems = pageNames.map(name => [name, 'Go to page', () => go(name), 'page navigate'])

  const records = [
    ...data.courses.filter(c=>!archived(data,c)).flatMap(c => [
      [c.name, c.code, () => choose(c.id, 'Overview')],
      ...data.entries.filter(e => e.courseId === c.id).map(e => [e.title, c.shortName, () => open('entry', e), e.venue]),
      ...(data.resources ?? []).filter(r => r.courseId === c.id).map(r => [r.title, 'Resource · ' + c.shortName, () => { choose(c.id, 'Resources'); open('resource', r) }, r.filename, r.url]),
      ...c.chapters.map(ch => [ch.title, 'Chapter · ' + c.shortName, () => { choose(c.id, 'Chapters'); open('chapter', ch) }, ...ch.topics]),
      ...data.contacts.filter(p => p.courseId === c.id).map(p => [p.name, 'Lecturer · ' + c.shortName, () => { choose(c.id, 'Lecturers'); open('directory') }, p.email]),
    ]),
    ...(data.notes ?? []).map(n => [n.title || 'Untitled note', 'Note', () => go('Notes', { noteId: n.id }), n.body]),
    ...(data.degree?.modules ?? []).map(m => [m.title, 'Degree · ' + (m.code || m.kind), () => go('Degree'), m.code]),
  ]

  const q = query.trim().toLowerCase()
  const pool = q ? [...actions, ...pageItems, ...records] : [...actions, ...pageItems.slice(0, 6), ...records.slice(0, 8)]
  const results = pool.filter(([name, tag, , ...other]) =>
    !q || [name, tag, ...other].join(' ').toLowerCase().includes(q))
  const safeIndex = Math.min(activeIndex, Math.max(0, results.length - 1))

  function onKeyDown(e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex(i => Math.min(results.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex(i => Math.max(0, i - 1))
    } else if (e.key === 'Enter' && results[safeIndex]) {
      e.preventDefault()
      results[safeIndex][2]()
    }
  }

  return <div className="stack">
    <label className="find"><Search size={17}/>
      <input type="search" placeholder="Jump to pages, run actions, or search Orion…" value={query}
        onChange={e => { setQuery(e.target.value); setActiveIndex(0) }} onKeyDown={onKeyDown}/>
    </label>
    <div className="results" role="listbox" aria-label="Command palette results">
      {results.map(([name, tag, click], i) =>
        <button key={i} type="button" role="option" aria-selected={i === safeIndex}
          className={i === safeIndex ? 'active-result' : ''} onMouseEnter={() => setActiveIndex(i)} onClick={click}>
          <span>{name}<small>{tag}</small></span>
          {tag.startsWith('Action') ? (name.includes('timer') ? <Timer size={15}/> : <Zap size={15}/>) : <ChevronRight size={16}/>}
        </button>)}
      {!results.length && <p>No results.</p>}
    </div>
    <small className="hint">↑↓ Navigate · Enter Open · Esc Close · Shortcuts: <b>C</b> Capture · <b>N</b> Notes · <b>T</b> Timer</small>
  </div>
}

export function Modals(props) {
  const { kind, item } = props
  const titles = {
    cloud:'Cloud sync',class:item?'Edit recurring class':'Add class',timer:'Study timer',examSim:'Timed exam simulation',
    module:item?'Edit module':'Add module', degreeTarget:'Degree credit target', recovery:'Recovery snapshots',
    capture:'Quick capture',
    card:item?'Edit card':'New flashcard',attempt:item?'Edit attempt':'Log attempt',
    deleteCourse:'Delete course', tour: 'Welcome to Orion', share: 'Share course',
    reminders: 'Deadline reminders', resource: item ? 'Edit resource' : 'Add resource',
    upload: 'Upload outline', directory: 'Contact lecturer', planner: 'What-if calculator', rules: 'How CA works',
    search: 'Command palette', settings: 'Settings', course: item ? 'Course settings' : 'Add course',
    entry: item ? 'Edit entry' : 'Add entry', chapter: item ? 'Edit chapter' : 'Add chapter',
    contact: item ? 'Edit lecturer' : 'Add lecturer', mark: item && marked(item) ? 'Edit mark' : 'Add mark',
  }
  const content = { deleteCourse:kind==='deleteCourse' && <DeleteCourse item={item}/>, cloud:<CloudSettings/>,card:<PracticeEditor {...props}/>,attempt:<PracticeEditor {...props}/>,timer:<TimerForm session={item}/>,examSim:<ExamSimForm {...props}/>,module:<ModuleEditor item={item}/>,degreeTarget:<DegreeTargetForm/>,recovery:<RecoveryPanel standalone/>,capture:<QuickCapture initialTab={props.initialTab}/>,class:<ClassForm {...props}/>, tour:<Tour/>, share:<ShareCourse/>, resource: <ResourceEditor item={item} chapterId={props.chapterId} courseId={props.courseId}/>, reminders: <ReminderSettings/>, directory: <Lecturers compact/>, planner: <Planner/>, rules: <Rules/>, search: <SearchAll/>, settings: <Settings/>, upload: <UploadOutline/> }
  return <Dialog title={titles[kind]} wide={kind === 'upload'}>{content[kind] || <Editor {...props}/>}</Dialog>
}
