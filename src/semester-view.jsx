import React from 'react'
import { ArrowRight, Bell, CalendarCheck, ChartColumn, ChevronRight, CodeXml, FileUp, GraduationCap, Network, NotebookPen, Sigma, Pencil, Trash2 } from 'lucide-react'
import { useDashboard, dayLabel, percent, marked } from './model'
import { semesterReport, termOptions } from './semester-tools'
import { ExamList } from './schedule'
import { StudyPreview } from './study'
import { MarkButton } from './views'

function CourseRow({ row, managing }) {
  const { choose, open } = useDashboard()
  const { course, topics, grades, status, risk, next } = row
  const Icon = ({ calculus: Sigma, statistics: ChartColumn, programming: CodeXml, learning: Network })[course.rule] || NotebookPen
  return <article className={'semester-course ' + course.color}>
    <button className="semester-title" onClick={() => choose(course.id, 'Overview')}>
      <span className={'subject ' + course.color}><Icon/></span>
      <span><b>{course.name}</b><small>{[course.code, next && 'Next on ' + dayLabel(next.date, {day:'numeric',month:'short'})].filter(Boolean).join(' · ')}</small></span>
      <span className={'course-status ' + (risk ? 'risk' : grades.current == null ? 'pending' : '')}>{status}</span>
      <ChevronRight size={16}/>
    </button>
    {managing ? <div className="actions manage-actions">
      <button className="outline" aria-label={'Edit '+course.name} onClick={()=>open('course',course)}><Pencil size={15}/>Edit course</button>
      <button className="outline course-remove" aria-label={'Delete '+course.name} onClick={()=>open('deleteCourse',course)}><Trash2 size={15}/>Delete course</button>
    </div> : <div className="course-values">
      <button onClick={() => choose(course.id, 'Gradebook')}><small>Current CA</small><b>{percent(grades.current)}</b></button>
      <button onClick={() => choose(course.id, 'Gradebook')} title="Score needed on each remaining assessment to meet the CA target">
        <small>Needed per item</small><b>{grades.qualified ? 'Met' : grades.needed == null ? 'Unreachable' : percent(grades.needed)}</b>
      </button>
      <button className="semester-meter" onClick={() => choose(course.id, 'Chapters')}>
        <span><small>Topics studied</small><b>{topics.count}/{topics.total}</b></span>
        <progress max={topics.total || 1} value={topics.count} aria-label="Topics studied"/>
      </button>
    </div>}
  </article>
}

function DueList({ report }) {
  const { data, go, open } = useDashboard()
  const { upcoming, pending } = report
  const past = data.entries.filter(e => e.date && report.rows.some(r => r.course.id === e.courseId)
    && !marked(e) && !upcoming.includes(e)).sort((a,b) => b.date.localeCompare(a.date))
  const remaining = [...upcoming, ...pending, ...past]
  return <section className="panel semester-due">
    <div className="panel-head">
      <h2>Deadlines</h2>
      <button className="text-link" onClick={() => go('Calendar')}>Calendar <ArrowRight size={15}/></button>
    </div>
    {!upcoming.length && <p className="muted">No upcoming dates scheduled.</p>}
    {remaining.slice(0,5).map(e => {
      const course = report.rows.find(row => row.course.id === e.courseId).course
      const isPast = past.includes(e)
      return <div className="semester-deadline" key={e.id}>
        <button onClick={() => open('entry', e)}>
          <span className={'subject ' + course.color}><CalendarCheck/></span>
          <span><b>{e.title}</b><small>{course.shortName}{isPast ? ' · Awaiting mark' : ''}</small></span>
          {e.date && <span className="when">{dayLabel(e.date, {month:'short',day:'numeric'})}{!isPast && e.time && <small>{e.time}</small>}</span>}
        </button>
        {!e.date ? <button className="mark" onClick={() => open('entry',e)}>Set date</button>
          : isPast ? <MarkButton entry={e}/> : <button className="icon" aria-label={'Edit reminders for '+e.title} onClick={() => open('entry', e, { focusAlerts:true })}><Bell size={16}/></button>}
      </div>
    })}
    {remaining.length > 5 && <button className="text-link" onClick={() => go('Assessments', {allEntries:true})}>All assessments <ArrowRight size={14}/></button>}
  </section>
}

export function Semester() {
  const { data, update, open } = useDashboard()
  const [managing, setManaging] = React.useState(false)
  const [now, setNow] = React.useState(() => new Date())
  React.useEffect(() => {
    const refresh = () => setNow(new Date())
    const timer = setInterval(refresh, 60000)
    window.addEventListener('focus', refresh)
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [])
  const report = semesterReport(data, now)
  const terms = termOptions(data)
  const { rows, risk, studied, total, average, term } = report
  return <>
    <section className={'banner semester-hero' + (term.length > 16 ? ' spacious' : '')}>
      <div className="banner-text">
        <div className="semester"><GraduationCap size={18}/>{data.program}</div>
        <h1 className={term.length > 18 ? 'long' : ''}>{term}</h1>
        <div className="actions">
          <button className="hero-action" onClick={() => open('upload')}><FileUp size={16}/>Upload outline</button>
          {terms.length > 1 && <select aria-label="Switch semester" value={term} onChange={e => update({studyTerm:e.target.value})}>
            {terms.map(t => <option key={t}>{t}</option>)}</select>}
        </div>
      </div>
    </section>
    <div className="semester-grid">
      <div>
        <section className="panel semester-courses">
          <div className="panel-head">
            <h2>My courses <span className="count">{rows.length}</span></h2>
            <div className="actions">
              <button className="text-link" aria-pressed={managing} onClick={()=>setManaging(!managing)}>{managing?'Done':'Manage'}</button>
              <button className="text-link" onClick={() => open('course')}>+ Add course</button>
            </div>
          </div>
          {rows.map(row => <CourseRow row={row} managing={managing} key={row.course.id}/>)}
          {rows.length > 1 && <div className="summary-total"><span title="Mean across courses with recorded marks">Average CA <b>{percent(average)}</b></span>
            <span className={risk ? 'at-risk' : ''}>{risk} at risk</span></div>}
        </section>
        <DueList report={report}/>
      </div>
      <div>
        <StudyPreview/>
        <ExamList compact/>
        <section className="panel study-progress">
          <div className="panel-head"><h2>Semester progress</h2></div>
          <div className="chart-area">
            <div className="donut">
              <svg viewBox="0 0 120 120" aria-hidden="true">
                <circle cx="60" cy="60" r="52" strokeWidth="13" fill="none" stroke="#ede9fd"/>
                <circle cx="60" cy="60" r="52" strokeWidth="13" fill="none" stroke="#7154e8" pathLength="100"
                  strokeDasharray={(total ? studied/total*100 : 0)+' 100'}/>
              </svg>
              <div><strong>{total ? Math.round(100*studied/total) + '%' : '—'}</strong><small>Studied</small></div>
            </div>
            <div className="progress-info"><b>{studied} of {total} topics</b><small>{total-studied} left to study</small>
            <small>{rows.reduce((sum,r) => sum + r.course.chapters.filter(ch=>ch.done).length,0)} chapters complete</small></div>
          </div>
        </section>
      </div>
    </div>
  </>
}
