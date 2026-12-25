import React, { useState } from 'react'
import {
  ArrowRight, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight,
  Clock3, Download, Trash2, GraduationCap, Mail, MapPin, Pencil, Phone,
  Plus, BookOpen, Search, CalendarClock, SlidersHorizontal, Share2,
} from 'lucide-react'
import { useDashboard, put, dayLabel, todayString, marked, localDay, percent, scoreOf, schedule, download } from './model'
import { calendarFile } from './portability'
import { classesOn, archived } from './academics'
import { ClassRow } from './schedule'
import { defaultAlerts } from './reminders'
import { ChapterResources } from './resources'
import { progress, setTopicMastery, toggleStudy } from './semester-tools'
import { masteryLabels } from './study-plan'
import { Breakdown, Targets } from './progress'

export function PageTitle({ children, action }) {
  const { course, open } = useDashboard()
  return <div className="page-heading">
    <div><h1>{children || course.name}</h1>{course.code && !children && <small>{course.code}</small>}</div>
    <div className="actions">{action}
      {!children && <button className="outline icon" title="Course settings" aria-label="Course settings" onClick={() => open('course', course)}><SlidersHorizontal/></button>}
    </div>
  </div>
}

function Banner() {
  const { data, course, open } = useDashboard()
  return <section className={'banner course-banner'+(course.name.length > 15 ? ' spacious' : '')}>
    <div className="banner-text">
      <div className="semester">{course.code && <span>{course.code}</span>}{course.term || data.term}</div>
      <h1 className={course.name.length > 22 ? 'long' : ''}>{course.name}</h1>
      <div className="actions">
        <button className="hero-action" onClick={() => open('directory')}><Mail size={16}/>Contact lecturer</button>
        <button className="hero-action share-hero" aria-label="Share course" title="Share course" onClick={() => open('share')}><Share2 size={16}/><span>Share course</span></button>
        <button title="Course settings" className="hero-action" onClick={() => open('course', course)}><Pencil size={15}/>Edit course</button>
        <button className="hero-action course-remove" onClick={() => open('deleteCourse', course)}><Trash2 size={15}/>Delete course</button>
      </div>
    </div>
  </section>
}

export function Overview() {
  return <>
    <Banner/>
    <div className="overview grid">
      <Assessments compact/>
      <Breakdown/>
      <ChapterList compact/>
      <Targets/>
    </div>
  </>
}

function ViewAll({ page }) {
  const { go } = useDashboard()
  return <button className="text-link" aria-label={'View all ' + page.toLowerCase()} onClick={() => go(page)}>View all <ArrowRight size={15}/></button>
}

function DateTile({ date }) {
  return date ? <time className="date-tile" dateTime={date} title={dayLabel(date)}>
    <small>{dayLabel(date, { month: 'short' }).slice(0, 3)}</small>
    <b>{Number(date.slice(-2))}</b>
  </time> : <span className="date-tile unknown"><CalendarClock size={21}/></span>
}

export function MarkButton({ entry }) {
  const { open } = useDashboard()
  const done = marked(entry)
  return <button className={'mark' + (done ? ' recorded' : '')}
    aria-label={(done ? 'Edit mark for ' : 'Add mark for ') + entry.title}
    onClick={() => open('mark', entry)}>
    {done ? entry.missed ? 'Missed' : percent(scoreOf(entry)) : <><Plus size={14}/>Add mark</>}
  </button>
}

export function AssessmentRows({ list, allCourses = false, compact = false }) {
  const { data, open } = useDashboard()
  return list.map(e => {
    const venues = e.venue.split(/,| & /).length
    const time = e.time + (e.endTime ? ' – ' + e.endTime : '')
    const subtitle = allCourses ? data.courses.find(c => c.id === e.courseId).shortName : ''
    return <div key={e.id} className="assessment row">
      <button className="row-main" onClick={() => open('entry', e)}>
        <DateTile date={e.date}/>
        <span className="details">
          <b>{e.title}</b>
          <small>
            {subtitle && <span>{subtitle}</span>}
            {e.date && (!compact || !e.date.startsWith(String(new Date().getFullYear()))) &&
              <span>{e.date.slice(0, 4)}</span>}
            {!e.date && <span>Date to be confirmed</span>}
            {time && <span><Clock3/>{time}</span>}
            {e.date && !time && <span>{e.type}</span>}
            {e.venue && <span className="venue" title={e.venue}><MapPin/>{venues > 2 ? venues + ' venues' : e.venue}</span>}
          </small>
          {e.notes && !compact && <span className="note">{e.notes}</span>}
        </span>
      </button>
      <MarkButton entry={e}/>
      <button className="icon edit-row" aria-label={'Edit ' + e.title} onClick={() => open('entry', e)}><ChevronRight/></button>
    </div>
  })
}

export function Assessments({ compact = false, allEntries = false }) {
  const { data, entries, course, open } = useDashboard()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('All')
  const [all, setAll] = useState(allEntries)
  const items = (all ? schedule(data.entries) : entries).filter(e => {
    if(data.courses.some(c=>c.id===e.courseId&&archived(data,c)))return false
    const matches = [e.title, e.type, e.venue, e.notes].join(' ').toLowerCase().includes(query.toLowerCase())
    return matches && (filter === 'All' || (filter === 'Upcoming' && e.date >= todayString()) ||
      (filter === 'Unscheduled' && !e.date) || (filter === 'Marked' && marked(e)) ||
      (filter === 'Unmarked' && !marked(e)))
  })
  return <div className="assessments">
    {!compact && <PageTitle action={<button className="outline" onClick={() => setAll(!all)}>{all ? course.shortName : 'All courses'}</button>}>{all ? 'All courses' : null}</PageTitle>}
    <section className="panel">
      <div className="panel-head">
        <h2>Assessments <span className="count">{items.length}</span></h2>
        {compact ? <ViewAll page="Assessments"/> :
          <select aria-label="Filter assessments" value={filter} onChange={e => setFilter(e.target.value)}>
            {['All', 'Upcoming', 'Unscheduled', 'Unmarked', 'Marked'].map(f => <option key={f}>{f}</option>)}
          </select>}
      </div>
      {!compact && <label className="find"><Search size={17}/><input type="search" aria-label="Search assessments" placeholder="Search assessments" value={query} onChange={e => setQuery(e.target.value)}/></label>}
      <AssessmentRows list={compact ? items.slice(0, 4) : items} allCourses={all} compact={compact}/>
      {!items.length && <div className="empty"><p>{query || filter !== 'All' ? 'No matching assessments.' : 'No assessments yet.'}</p>
        <button className="text-link" onClick={() => open('entry')}><Plus size={16}/>Add assessment</button></div>}
    </section>
  </div>
}

export function ChapterList({ compact = false }) {
  const { course, updateCourse, open } = useDashboard()
  const { chapters } = course
  const [expanded, setExpanded] = useState({})
  const count = chapters.filter(ch => ch.done).length
  const add = <button className="outline" onClick={() => open('chapter')}><Plus size={16}/>Add chapter</button>
  return <div className="chapters">
    {!compact && <PageTitle action={add}/>}
    <section className="panel">
      <div className="panel-head">
        <h2>Chapters <span className="count">{count}/{chapters.length}</span></h2>
        {compact && <ViewAll page="Chapters"/>}
      </div>
      {!chapters.length && <div className="empty">Add the topics you want to study.{add}</div>}
      {chapters.slice(0, compact ? 4 : undefined).map((ch, i) => {
        const show = expanded[ch.id] === true
        const { total, count: studiedCount, studied } = progress(ch)
        const toggle = topic => updateCourse({ chapters: put(chapters, toggleStudy(ch, topic)) })
        return <div key={ch.id} className="chapter">
          <div className="row">
            <button role="checkbox" aria-checked={studiedCount > 0 && studiedCount < total ? "mixed" : ch.done} aria-label={'Complete chapter ' + (i + 1)}
              className="check" onClick={() => toggle()}>
              {ch.done && <Check size={14} strokeWidth={3}/>}
            </button>
            <button className="expand" aria-expanded={show} onClick={() => setExpanded({ ...expanded, [ch.id]: !show })}>
              <span><small>Chapter {i + 1}{total > 0 && <span className="topic-count">{studiedCount}/{total} studied</span>}</small><b>{ch.title}</b></span><ChevronDown size={17}/>
            </button>
          </div>
          {show && <div className="topics">
            {ch.topics.map((topic, j) => {
              const level = Object.hasOwn(ch.mastery ?? {}, topic) ? ch.mastery[topic] : 0
              return <div key={j} className="topic-item">
                <label className="checkbox topic-row">
                  <input type="checkbox" checked={studied.includes(topic)} onChange={() => toggle(topic)}/><span>{topic}</span>
                </label>
                <select className={'mastery-select m-' + level} aria-label={'Mastery for ' + topic} value={level}
                  onChange={e => updateCourse({ chapters: put(chapters, setTopicMastery(ch, topic, Number(e.target.value))) })}>
                  {masteryLabels.map((label, idx) => <option key={label} value={idx}>{label}</option>)}
                </select>
              </div>
            })}
            <ChapterResources chapter={ch}/>
            <button className="text-link" onClick={() => open('chapter', ch)}><Pencil size={14}/>Edit chapter</button>
          </div>}
        </div>
      })}
    </section>
  </div>
}

export function Lecturers({ compact = false }) {
  const { contacts, open } = useDashboard()
  const add = <button className="outline" onClick={() => open('contact')}><Plus size={16}/>Add lecturer</button>
  return <>
    {!compact && <PageTitle action={add}/>}
    <div className={compact ? 'directory' : 'directory full'}>
      {contacts.map(c => <section key={c.id} className="panel person">
        <div className="person-title"><span className="subject violet"><GraduationCap/></span>
          <div><h3>{c.name}</h3><small>{c.role}</small></div>
          <button className="icon" aria-label={'Edit ' + c.name} onClick={() => open('contact', c)}><Pencil/></button>
        </div>
        <div className="contact-links">
          {c.email && <a href={'mailto:' + encodeURIComponent(c.email).replace('%40', '@')}><Mail/>{c.email}</a>}
          {c.phone && <a href={'tel:' + c.phone.replace(/[^0-9+]/g, '')}><Phone/>{c.phone}</a>}
        </div>
        {c.office && <p><MapPin/>{c.office}</p>}
        {c.hours && <p><Clock3/>{c.hours}</p>}
        {c.lectures && <p><BookOpen/>{c.lectures}</p>}
      </section>)}
      {!contacts.length && <div className="panel empty">No lecturer saved yet. Add their email or phone number.</div>}
      {compact && add}
    </div>
  </>
}

export function Calendar() {
  const { data, open, notify } = useDashboard()
  const [day, setDay] = useState(todayString)
  const [filter, setFilter] = useState('')
  const current = localDay(day)
  const year = current.getFullYear(), month = current.getMonth()
  const dateAt = (n, m = month) => todayString(new Date(year, m, n, 12))
  const start = (localDay(dateAt(1)).getDay() + 6) % 7
  const items = schedule(data.entries.filter(e => e.date && data.courses.some(c=>c.id===e.courseId&&!archived(data,c)) && (!filter || e.courseId === filter)))
  const forDay = d => items.filter(e => e.date === d)
  const classes = d=>classesOn(data,d,filter)
  const selected = forDay(day)
  const closest = items.find(e => e.date >= todayString()) ?? items.at(-1)
  const monthItems = items.filter(e => e.date.startsWith(day.slice(0, 7)))
  const recurring=(data.classes||[]).filter(row=>(!filter||row.courseId===filter)&&data.courses.some(c=>c.id===row.courseId&&!archived(data,c)))
  function exportCalendar() {
    download('orion.ics', 'text/calendar;charset=utf-8', calendarFile(items, data.courses, data.alerts ?? defaultAlerts,recurring))
    notify('Calendar exported')
  }
  return <>
    <PageTitle action={<button className="outline" disabled={!items.length&&!recurring.length} onClick={exportCalendar}><Download size={16}/>Export calendar</button>}>
      <select aria-label="Calendar courses" value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="">All courses</option>
        {data.courses.filter(c=>!archived(data,c)).map(c => <option key={c.id} value={c.id}>{c.shortName}</option>)}
      </select>
    </PageTitle>
    <section className="panel calendar">
      <div className="panel-head">
        <h2>{dayLabel(day, { month: 'long', year: 'numeric' })}</h2>
        <div className="actions">
          <button className="icon" aria-label="Previous month" onClick={() => setDay(dateAt(1, month - 1))}><ChevronLeft/></button>
          <button className="outline" onClick={() => setDay(todayString())}>Today</button>
          <button className="icon" aria-label="Next month" onClick={() => setDay(dateAt(1, month + 1))}><ChevronRight/></button>
        </div>
      </div>
      <div className="month">
        {'Mon Tue Wed Thu Fri Sat Sun'.split(' ').map(d => <small key={d}>{d}</small>)}
        {Array.from({ length: Math.ceil((start + new Date(year, month + 1, 0).getDate()) / 7) * 7 }, (_, i) => {
          const date = dateAt(i - start + 1)
          const events = [...forDay(date), ...classes(date).map(c=>({...c,title:c.start+' '+c.kind+' '+c.room}))]
          return <button key={date} aria-label={dayLabel(date) + ', ' + events.length + ' entries'}
            aria-pressed={date === day} className={(date === todayString() ? 'now ' : '') + (localDay(date).getMonth() !== month ? 'outside' : '')} onClick={() => setDay(date)}>
            {Number(date.slice(-2))}
            <span className="events">{events.map(e => <span key={e.id} title={e.title} className={'event ' + data.courses.find(c => c.id === e.courseId).color}>{e.title}</span>)}</span>
          </button>
        })}
      </div>
    </section>
    <section className="panel agenda">
      <div className="panel-head"><h2>{dayLabel(day)}</h2>
        <button className="text-link" onClick={() => open('entry', null, { date: day, courseId: filter || data.activeId })}><Plus size={16}/>Add entry</button>
      </div>
      {classes(day).map(row=><ClassRow key={row.id} row={row} day={day}/>)}
      <AssessmentRows list={selected} allCourses/>
      {!selected.length && !classes(day).length && <p className="muted">Nothing scheduled for this day.</p>}
      {!monthItems.length && !!items.length && <button className="text-link jump" onClick={() => setDay(closest.date)}><CalendarDays size={16}/>Jump to {dayLabel(closest.date)}</button>}
    </section>
  </>
}
