import React, { Suspense, useMemo, useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Bell, ListChecks, FolderOpen, BookOpen, CalendarDays, ChartNoAxesCombined, ChartColumn, ClipboardList,
  CodeXml, ContactRound, GraduationCap, LayoutGrid, Menu, Network, PanelLeft, Plus, Search,
  Settings, Sigma, X, Check, NotebookPen, FileUp, CircleHelp, CalendarRange, Layers, Archive, PanelsTopLeft,
  Activity, Route, FileText, Zap,
} from 'lucide-react'
import '@fontsource-variable/dm-sans/wght.css'
import './styles.css'
import { Store, useDashboard, load, tutorial, personalData, storeKey, dayLabel, todayString, schedule, put } from './model'
import { calculate } from './grades'
import { parseBackup } from './portability'
import { Overview, Assessments, ChapterList, Lecturers, Calendar } from './views'
import { Modals } from './forms'
import { buildPlan, pruneStudyHistory } from './study-plan'
import { Semester } from './semester-view'
import { activeTerm } from './semester-tools'
import { useAlerts, AlertBanner } from './notifications'
import { clearDemoFiles, cleanupResources, pruneResources } from './resource-store'
import './app.css'
import { Guide, firstVisit, finishTour } from './guide'
import './theme.css'
import './extras.css'
import { archived, cleanAcademics } from './academics'
import { demoData } from './demo'
import { Practice, useExamSim, ExamSimBar } from './practice'
import { pruneNotes } from './notes-data'
import { useSwUpdate } from './install'
const lazy = (load, name) => React.lazy(() => load().then(m => ({ default: m[name] })))
const Gradebook = lazy(() => import('./progress'), 'Gradebook')
const Resources = lazy(() => import('./resources'), 'Resources')
const StudyPlan = lazy(() => import('./study'), 'StudyPlan')
const Timetable = lazy(() => import('./schedule'), 'Timetable')
const ArchivePage = lazy(() => import('./schedule'), 'ArchivePage')
const Insights = lazy(() => import('./insights-view'), 'Insights')
const Degree = lazy(() => import('./degree-view'), 'Degree')
const Notes = lazy(() => import('./notes.jsx'), 'Notes')
import { captureSnapshot } from './recovery'
import { useCloud } from './cloud'
import { useFocus, FocusBar, Widgets } from './focus'
const widgetMode = new URLSearchParams(location.search).has('widgets')

const pages = {
  Semester: [LayoutGrid, Semester], 'Study planner': [ListChecks, StudyPlan],
  Insights: [Activity, Insights], Degree: [Route, Degree], Notes: [FileText, Notes],
  Assessments: [ClipboardList, Assessments],
  Calendar: [CalendarDays, Calendar], Timetable:[CalendarRange,Timetable], Practice:[Layers,Practice], Gradebook: [ChartNoAxesCombined, Gradebook],
  Chapters: [BookOpen, ChapterList], Resources: [FolderOpen, Resources], Lecturers: [ContactRound, Lecturers],
  Archive:[Archive,ArchivePage], Widgets:[PanelsTopLeft,Widgets],
}

function Sidebar({ mobile, setMobile }) {
  const { data, course, page, go, open, choose } = useDashboard()
  const drawer = useRef(null)
  useEffect(() => {
    if (!mobile) return
    const el = drawer.current
    el.showModal()
    const mq = matchMedia('(max-width: 880px)')
    const close = () => setMobile(false)
    mq.addEventListener('change', close)
    return () => { mq.removeEventListener('change', close); el.close() }
  }, [mobile, setMobile])
  const content = <>
    <div className="brand"><span className="brand-mark" aria-hidden="true"/>Orion
      {mobile && <button className="icon" aria-label="Close menu" onClick={() => setMobile(false)}><X/></button>}
    </div>
    <nav aria-label="Pages">
      {Object.entries(pages).map(([name, [Icon]]) =>
        <button key={name} aria-current={page === name ? 'page' : undefined} onClick={() => go(name)}>
          <Icon/>{name}
        </button>)}
    </nav>
    <div className="nav-rule"/>
    <div className="course-label">My courses
      <button className="icon" title="Add course" aria-label="Add course" onClick={() => open('course')}><Plus/></button>
    </div>
    <nav className="course-nav" aria-label="My courses">
      {data.courses.filter(c=>!archived(data,c)).map(c => {
        const Icon = ({ calculus: Sigma, statistics: ChartColumn, programming: CodeXml, learning: Network })[c.rule] || NotebookPen
        return <button key={c.id} title={c.name} aria-pressed={c.id === course.id} aria-label={c.shortName || c.name} onClick={() => choose(c.id, ['Semester','Study planner','Insights','Degree','Calendar','Guide','Widgets','Timetable','Archive'].includes(page) ? 'Overview' : page)}>
          <span className={'subject ' + c.color}><Icon/></span>
          <span className="short">{c.shortName || c.name}</span>
          {c.id === 'calc' && c.example!==false && c.name === 'Calculus II' ? <small className="sample">Example</small>
            : c.id === course.id && <i className="dot"/>}
        </button>
      })}
    </nav>
    <button className="upload-side" onClick={() => open('upload')}><FileUp size={17}/>Upload outline</button>
    <div className="nav-bottom">
      <nav><button aria-current={page === 'Guide' ? 'page' : undefined} onClick={() => go('Guide')}><CircleHelp/>Guide</button>
        <button onClick={() => open('settings')}><Settings/>Settings</button></nav>
      <div className="nav-rule"/>
      <button className="profile" onClick={() => open('settings')}>
        <span className="profile-icon"><GraduationCap size={21}/></span>
        <span><b>{data.program}</b><small>{data.school}</small></span>
      </button>
    </div>
  </>
  return mobile
    ? <dialog className="drawer" aria-label="Navigation" ref={drawer} onCancel={() => setMobile(false)}
        onClick={e => { if (e.target === drawer.current) setMobile(false) }}><aside>{content}</aside></dialog>
    : <aside className="desktop">{content}</aside>
}

function TopBar({ toggle, setMobile }) {
  const { page, go, open, data, alerts } = useDashboard()
  const [today, setToday] = useState(todayString)
  useEffect(() => {
    const timer = setInterval(() => setToday(todayString()), 60000)
    return () => clearInterval(timer)
  }, [])
  return <header className="topbar">
    <button className="icon desktop collapse" aria-label="Toggle sidebar" onClick={toggle}><PanelLeft/></button>
    <button className="icon mobile" aria-label="Open menu" onClick={() => setMobile(true)}><Menu/></button>
    <span className="top-divider"/>
    <strong>{page === 'Overview' ? 'Course overview' : page}</strong>
    <button className="today" onClick={() => go('Calendar')} title="Open calendar"><CalendarDays size={17}/>
      {dayLabel(today, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
    </button>
    <button className="icon search-button desktop" title="Quick capture (C)" aria-label="Quick capture" onClick={() => open('capture')}><Zap/></button>
    <button className="icon search-button" title="Command palette (⌘/Ctrl K)" aria-label="Search" onClick={() => open('search')}><Search/></button>
    <button className="icon search-button bell" title="Deadline reminders" aria-label="Deadline reminders" onClick={() => open('reminders')}><Bell/>
      {(alerts.error || (data.alerts?.enabled && alerts.permission === 'denied')) && <i/>}
    </button>
    {data.courses.length ? <button className="primary" onClick={() => open('entry')}><Plus size={18}/>Add entry</button>
      : <button className="primary" onClick={() => open('course')}><Plus size={18}/>Add course</button>}
  </header>
}

function FirstCourse() {
  const {data,open} = useDashboard()
  return <section className="banner first-course spacious">
    <div className="banner-text">
      <div className="semester"><GraduationCap size={18}/>{data.studyTerm || data.term}</div>
      <h1>Add your first course</h1>
      <p>Import a course outline or enter the details yourself.</p>
      <div className="actions">
        <button className="primary" onClick={()=>open('upload')}><FileUp size={16}/>Upload outline</button>
        <button className="hero-action" onClick={()=>open('course')}>Enter manually</button>
      </div>
    </div>
  </section>
}

function App({demo,switchDemo}) {
  const [initial] = useState(()=>demo?{data:demoData()}:load())
  const [personal, setData] = useState(initial.data)
  const [storageError, setStorageError] = useState(initial.error)
  const protectUnreadableData = useRef(initial.error)
  const [page, setPage] = useState('Semester')
  const [allEntries, setAllEntries] = useState(false)
  const [noteTarget, setNoteTarget] = useState(null)
  const alerts = useAlerts(personal,demo||widgetMode)
  const focus = useFocus(demo||widgetMode)
  const examSim = useExamSim(demo||widgetMode)
  const [modal, setModal] = useState(() => !demo && !widgetMode && firstVisit() ? { kind:'tour' } : null)
  const cloud=useCloud(personal,update,demo||widgetMode||storageError,modal)
  const swUpdate = useSwUpdate()
  // The example is a view behind the guide, never part of a personal save.
  const data = useMemo(
    () => modal?.kind==='tour' && !personal.courses.length ? {...personal,...tutorial} : personal,
    [modal?.kind, personal]
  )
  const [toast, setToast] = useState('')
  const timer = useRef()
  const [mobile, setMobile] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const course = data.courses.find(c => c.id === data.activeId)
  const entries = schedule(data.entries.filter(e => e.courseId === data.activeId))
  const contacts = data.contacts.filter(c => c.courseId === data.activeId)
  const grades = course ? calculate(course, entries) : null
  const View = page === 'Overview' ? Overview : page === 'Guide' ? Guide : pages[page][1]
  function notify(message) {
    setToast(message)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setToast(''), 2350)
  }
  function open(kind, item, options = {}) {
    setMobile(false)
    if (!personal.courses.length && ['entry','share','class','resource','directory'].includes(kind)) kind='course'
    setModal({ kind, item, ...options })
  }
  function go(target, options) {
    setAllEntries(options?.allEntries ?? false)
    setNoteTarget(options?.noteId ? { id: options.noteId } : null)
    setModal(null)
    setMobile(false)
    setPage(target)
    window.scrollTo(0, 0)
  }
  function update(patch, message, replace = false, {requireSave=false} = {}) {
    const next = cleanAcademics(pruneNotes(pruneResources(replace ? personalData({ ...patch }) : { ...personal, ...patch })))
    next.studyTerm = activeTerm(next)
    if (next.courses.length && patch.studyTerm && !patch.activeId) {
      const group = next.courses.filter(c => (c.term || next.term) === next.studyTerm)
      next.activeId = (group.find(c => c.id === next.activeId) || group.find(c => c.id !== 'calc'||c.example===false) || group[0]).id
    }
    if (patch.courses || patch.entries) {
      if (next.studyHistory) next.studyHistory = pruneStudyHistory(next)
      next.entries = next.entries.map(e => e.chapterIds?.length ? { ...e,
        chapterIds:e.chapterIds.filter(id => next.courses.find(c => c.id === e.courseId)?.chapters.some(ch => ch.id === id))
      } : e)
    }
    if(next.courses.length&&archived(next,next.courses.find(c=>c.id===next.activeId)||{})) next.activeId=next.courses.find(c=>!archived(next,c)).id
    if(demo){setData(next);if(message)notify(message);return true}
    if(requireSave && protectUnreadableData.current)return false
    if(!requireSave)setData(next)
    if (!protectUnreadableData.current || replace) {
      try {
        localStorage.setItem(storeKey, JSON.stringify(next))
        if(requireSave)setData(next)
        protectUnreadableData.current = false
        setStorageError(false)
        cleanupResources(personal, next).catch(() => notify('Could not clear removed files'))
      } catch { setStorageError(true); return false }
    }
    if (message) notify(message)
    return !protectUnreadableData.current
  }
  function choose(id, target = page) {
    const term = data.courses.find(c => c.id === id)?.term || data.term
    update({ activeId: id, studyTerm: term })
    go(target)
  }
  function updateCourse(changes, message) {
    update({ courses: put(data.courses, { ...course, ...changes }) }, message)
  }

  useEffect(() => {
    document.title = [!course || ['Semester','Study planner'].includes(page) ? activeTerm(data) : course.shortName || course.name, page, 'Orion'].join(' · ')
  }, [data, course, page])
  useEffect(() => {
    function onKey(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (modal?.kind === 'search') close()
        else if (!modal) open('search')
        return
      }
      if (modal || e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target
      const typing = target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)
      if (typing) return
      const k = e.key.toLowerCase()
      if (k === '/') { e.preventDefault(); open('search') }
      else if (k === 'c') { e.preventDefault(); open('capture') }
      else if (k === 'n') { e.preventDefault(); go('Notes') }
      else if (k === 't') {
        e.preventDefault()
        const next = buildPlan(data).days.flatMap(d => d.sessions).find(s => !s.done)
        if (next) open('timer', next)
        else go('Study planner')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modal, data])
  useEffect(() => {
    if(demo)return
    function sync(e) {
      if (e.key === storeKey && e.newValue) {
        try { setData(personalData(parseBackup(e.newValue))); setModal(null); notify('Updated from another tab') }
        catch { setStorageError(true) }
      }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [demo])

  useEffect(() => {
    if (demo || widgetMode || storageError || personal.autoBackup === false || !personal.courses.length) return
    const timerId = setTimeout(() => {
      captureSnapshot(personal, 'Automatic backup', { onlyIfDue: true }).catch(() => {})
    }, 5000)
    return () => clearTimeout(timerId)
  }, [personal, demo, storageError])

  function close() {
    if (modal?.kind === 'tour' && !demo) finishTour()
    setModal(null)
  }
  const value = { cloud,demo,switchDemo,focus,examSim,data, alerts, course, entries, contacts, grades, page, go, choose, open, close, update, updateCourse, notify }
  if(widgetMode)return <Store.Provider value={value}><div className="floating"><Widgets standalone/></div></Store.Provider>
  return <Store.Provider value={value}>
    <div className={'app' + (collapsed ? ' collapsed' : '')}>
      <Sidebar mobile={mobile} setMobile={setMobile}/>
      <main>
        <TopBar toggle={() => setCollapsed(!collapsed)} setMobile={setMobile}/>
        <div className="workspace">
          {storageError && <p role="alert" className="error">Browser storage unavailable. Changes are temporary. Export a backup or <button className="text-link" onClick={() => open('recovery')}>restore a recovery snapshot</button>.</p>}
          {demo&&<div className="demo-bar"><b>Interactive demo</b><span>Changes are temporary</span><button className="text-link" onClick={switchDemo}>Exit demo</button></div>}
          {swUpdate.updateReady && <button className="alert-banner" onClick={swUpdate.applyUpdate}>New version available · Reload to update</button>}
          {cloud.config&&cloud.status&&<button className="alert-banner" onClick={()=>open('cloud')}>Cloud sync · {cloud.status}</button>}
          {course && <FocusBar/>}
          <ExamSimBar/>
          <AlertBanner/>
          {course || ['Guide','Widgets','Degree','Notes'].includes(page)
            ? <Suspense fallback={<div className="panel"><p className="muted">Loading…</p></div>}><View key={course?.id || 'empty'} allEntries={allEntries} noteTarget={noteTarget} /></Suspense>
            : <FirstCourse/>}
        </div>
      </main>
      <nav className="bottom-tabs" aria-label="Quick navigation">
        {['Semester','Study planner','Calendar','Resources'].map(name => {
          const Icon = pages[name][0]
          return <button key={name} aria-current={page===name?'page':undefined} onClick={() => go(name)}><Icon/>{name === 'Study planner' ? 'Planner' : name}</button>
        })}
        <button onClick={() => setMobile(true)}><Menu/>More</button>
      </nav>
    </div>
    {modal && <Modals key={modal.kind} {...modal}/>}
    <div className={'toast' + (toast ? ' visible' : '')} role="status">{toast && <><Check size={17}/>{toast}</>}</div>
  </Store.Provider>
}

function Root(){
  const [demo,set]=useState(()=>!widgetMode&&new URLSearchParams(location.search).has('demo'))
  function switchDemo(){
    clearDemoFiles()
    const url = new URL(location.href)
    url.search = demo ? '' : '?demo'
    history.replaceState(null,'',url.href)
    window.scrollTo(0,0)
    set(!demo)
  }
  return <App key={String(demo)} demo={demo} switchDemo={switchDemo}/>
}
createRoot(document.getElementById('root')).render(<Root/>)
