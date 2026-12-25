import React, { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ArrowRight, BookOpen, Check, Clock3, Flame, FolderOpen, RotateCcw, SlidersHorizontal, Target } from 'lucide-react'
import { useDashboard, dayLabel, localDay, percent } from './model'
import { termOptions } from './semester-tools'
import { ExamList } from './schedule'
import { buildPlan, defaultStudyPrefs, studyStats, toggleSession } from './study-plan'
import { workloadForecast } from './insights'
import './study.css'

function usePlan(persistQueue = false) {
  const { data, update } = useDashboard()
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const refresh = () => setNow(new Date())
    const timer = setInterval(refresh, 60000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  const plan = useMemo(() => buildPlan(data, now), [data, now])
  useEffect(() => {
    if (!persistQueue || !data.courses.length) return
    const current = data.studyQueue ?? []
    if (!current.length && !plan.queue.length) return
    if (JSON.stringify(current) !== JSON.stringify(plan.queue)) {
      update({ studyQueue: plan.queue })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persistQueue, data.courses.length, data.studyQueue, plan.queue])
  return { plan, now }
}

function duration(minutes) {
  const h = Math.floor(minutes / 60)
  const rest = minutes % 60
  return h ? h + 'h' + (rest ? ' ' + rest + 'm' : '') : rest + ' min'
}

const shortDay = date => dayLabel(date, { weekday: 'short', day: 'numeric', month: 'short' })
const dayName = (day, plan) => day === plan.days[0] ? 'Today' : day === plan.days[1] ? 'Tomorrow' : shortDay(day.date)
const weekdayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

function Session({ session, course, compact }) {
  const { data, update, choose, open } = useDashboard()
  const { done, title, kind, reason, chapterId, missedOn } = session
  const label = kind === 'learn' ? 'Study' : kind === 'review' ? 'Review' : 'Prepare'
  function complete() {
    const action = toggleSession(data, session)
    const changed = action.studyHistory.find(s => s.id === session.id)?.updatedTopic
    update(action, done ? 'Session reopened' : changed ? 'Studied and saved to Chapters' : 'Session completed')
  }
  return <div className={'study-session ' + course.color + (done ? ' finished' : '')}>
    <button className="check" role="checkbox" aria-checked={done} aria-label={'Complete ' + title}
      title={kind === 'learn' ? 'Update this session and its topic' : 'Update this session'} onClick={complete}>
      {done && <Check size={13} strokeWidth={3}/>}
    </button>
    <div className="study-description">
      <div className="study-meta">
        <button title={'Open ' + course.name} onClick={() => choose(course.id, 'Overview')}>{course.shortName || course.name}</button>
        {!compact && <span>{label}</span>}
        {missedOn && !done && <span className="moved-pill" title={'Originally scheduled for ' + dayLabel(missedOn)}>
          <RotateCcw size={11}/>Moved {dayLabel(missedOn, { day: 'numeric', month: 'short' })}
        </span>}
        <span className="study-time"><Clock3 size={13}/>{duration(session.minutes)}</span>
      </div>
      <b>{title}</b>
      {!done && !compact && <>
        <p>{reason}</p>
        <div className="study-actions">
          <button className="text-link" onClick={() => open('timer', session)}><Clock3 size={14}/>Timer</button>
          {chapterId && <button className="text-link" onClick={() => choose(course.id, 'Chapters')}><BookOpen size={14}/>Chapters</button>}
          <button className="text-link" onClick={() => choose(course.id, 'Resources')}><FolderOpen size={14}/>Resources</button>
        </div>
      </>}
    </div>
  </div>
}

function EmptyState({ plan, compact = false, edit }) {
  const { choose, go } = useDashboard()
  const course = plan.courses[0]
  const noTime = plan.days.every(day => day.budget < 5)
  const needsContent = !plan.rows.some(row => row.lessons.length || row.deadlines.length)
  if (!course) return <p className="muted">Add a course to start planning.</p>
  if (plan.rows.every(row => row.grades.final != null && !row.deadlines.length)) {
    return <p className="muted">This semester’s courses have final marks and no upcoming assessments.</p>
  }
  if (noTime) return <div className="study-empty">
    <p>Set aside at least five minutes on one day to get recommendations.</p>
    {!compact && <button className="text-link" onClick={edit}>Set availability</button>}
  </div>
  if (needsContent) return <div className="study-empty">
    <p>Add topics or upcoming assessments to build your study plan.</p>
    <button className="text-link" onClick={() => choose(course.id, 'Chapters')}>Open chapters <ArrowRight size={14}/></button>
  </div>
  return <div className="study-empty"><p>{plan.completed ? 'All planned sessions complete.' : 'No more sessions planned for the next seven days.'}</p>
    {!compact && <button className="text-link" onClick={() => go('Calendar')}>Check deadlines <ArrowRight size={14}/></button>}
  </div>
}

export function StudyPreview() {
  const { data, go } = useDashboard()
  const { plan, now } = usePlan(true)
  const stats = useMemo(() => studyStats(data, now, 56), [data, now])
  const day = plan.days.find(d => d.sessions.some(s => !s.done))
  return <section className="panel study-preview">
    <div className="panel-head">
      <h2>Study plan</h2>
      <button className="text-link" onClick={() => go('Study planner')}>View plan <ArrowRight size={15}/></button>
    </div>
    <div className="streak-inline">
      <span><Flame size={14}/>{stats.streak}d streak</span>
      <span><Target size={14}/>{duration(stats.todayMinutes)} / {duration(stats.goal)}</span>
      {plan.moved > 0 && <span className="moved-pill"><RotateCcw size={11}/>{plan.moved} moved</span>}
    </div>
    {day ? <>
      <div className="study-preview-line">
        <span>{dayName(day, plan)}</span>
        <span>{duration(day.planned - day.completed)} left</span>
      </div>
      {day.sessions.filter(s => !s.done).slice(0, 2).map(s =>
        <Session key={s.id} session={s} course={plan.courses.find(c => c.id === s.courseId)} compact/>)}
    </> : <EmptyState plan={plan} compact/>}
  </section>
}

function StreakHeatmap({ data, now }) {
  const stats = useMemo(() => studyStats(data, now, 112), [data, now])
  const [selected, setSelected] = useState(null)
  const columns = Array.from({ length: stats.weeks }, (_, w) => stats.days.slice(w * 7, w * 7 + 7))
  const goalPct = Math.min(100, Math.round(100 * stats.todayMinutes / Math.max(1, stats.goal)))
  const picked = selected ? stats.days.find(d => d.date === selected) : null
  const pickedSessions = picked ? (data.studyHistory ?? []).filter(s => (s.completedOn ?? s.date) === picked.date) : []
  return <section className="panel study-consistency">
    <div className="panel-head">
      <h2>Goals &amp; consistency</h2>
      <span className={'goal-badge' + (stats.goalMetToday ? ' met' : '')}>
        {stats.goalMetToday ? 'Daily goal met' : duration(stats.goal - stats.todayMinutes) + ' left today'}
      </span>
    </div>
    <div className="streak-grid">
      <div className="streak-metric">
        <span className="streak-icon"><Flame size={18}/></span>
        <div><small>Current streak</small><b>{stats.streak} {stats.streak === 1 ? 'day' : 'days'}</b></div>
      </div>
      <div className="streak-metric">
        <span className="streak-icon"><Target size={18}/></span>
        <div><small>Today’s goal</small><b>{duration(stats.todayMinutes)} / {duration(stats.goal)}</b></div>
        <progress max={stats.goal} value={Math.min(stats.todayMinutes, stats.goal)} aria-label="Daily study goal progress"/>
      </div>
      <div className="streak-metric">
        <div><small>Longest streak</small><b>{stats.longest} {stats.longest === 1 ? 'day' : 'days'}</b></div>
      </div>
      <div className="streak-metric">
        <div><small>Last 30 days</small><b>{duration(stats.minutesLast30)} · {stats.activeLast30}d active</b></div>
      </div>
    </div>
    <div className="heatmap-wrap" role="region" aria-label="Study activity heatmap over the last 16 weeks">
      <div className="heatmap-labels" aria-hidden="true">
        <span>Mon</span><span>Wed</span><span>Fri</span>
      </div>
      <div className="heatmap-grid">
        {columns.map((week, i) => <div className="heatmap-col" key={i}>
          {week.map(d => <button key={d.date} type="button" disabled={d.future}
            className={'heat level-' + d.level + (selected === d.date ? ' selected' : '')}
            aria-label={dayLabel(d.date) + ': ' + (d.future ? 'upcoming' : d.minutes ? duration(d.minutes) + ', ' + d.sessions + ' session' + (d.sessions === 1 ? '' : 's') : 'no study logged')}
            title={dayLabel(d.date) + (d.future ? '' : ' · ' + (d.minutes ? duration(d.minutes) : '0 min'))}
            onClick={() => setSelected(selected === d.date ? null : d.date)}/>)}
        </div>)}
      </div>
    </div>
    <div className="heatmap-footer">
      <small>{goalPct}% of today’s {duration(stats.goal)} goal</small>
      <div className="heatmap-legend" aria-hidden="true">
        <small>Less</small>
        {[0, 1, 2, 3, 4].map(l => <i key={l} className={'heat level-' + l}/>)}
        <small>More</small>
      </div>
    </div>
    {picked && <div className="heatmap-detail">
      <b>{dayLabel(picked.date)}</b> — {picked.minutes ? duration(picked.minutes) + ' across ' + picked.sessions + ' session' + (picked.sessions === 1 ? '' : 's') : 'No sessions logged.'}
      {pickedSessions.length > 0 && <small>{pickedSessions.map(s => (s.topic || 'Study session') + ' (' + s.minutes + 'm)').join(' · ')}</small>}
    </div>}
  </section>
}

function Availability({ prefs, close }) {
  const { update } = useDashboard()
  const [minutes, setMinutes] = useState(prefs.dailyMinutes)
  const [session, setSession] = useState(prefs.sessionMinutes)
  const [goal, setGoal] = useState(prefs.goalMinutes ?? defaultStudyPrefs.goalMinutes)
  function save(e) {
    e.preventDefault()
    update({
      studyPrefs: {
        dailyMinutes: minutes.map(Number),
        sessionMinutes: Number(session),
        goalMinutes: Number(goal),
      },
    }, 'Study plan updated')
    close()
  }
  return <form className="panel study-availability" onSubmit={save}>
    <div className="panel-head"><h2>Weekly availability &amp; daily goal</h2></div>
    <p className="muted">Set minutes per day. Use 0 for a day off. Your daily goal tracks streaks and heatmap intensity.</p>
    <div className="study-minutes">
      {[1, 2, 3, 4, 5, 6, 0].map(day => <label key={day}>{weekdayNames[day].slice(0, 3)}
        <input type="number" inputMode="numeric" min="0" max="1440" required value={minutes[day]}
          aria-label={weekdayNames[day] + ' minutes'} onChange={e => setMinutes(minutes.map((n, i) => i === day ? e.target.value : n))}/>
      </label>)}
      <label>Session (min)
        <input type="number" inputMode="numeric" min="5" max="1440" required value={session} onChange={e => setSession(e.target.value)}/>
      </label>
      <label>Daily goal (min)
        <input type="number" inputMode="numeric" min="5" max="1440" required value={goal} onChange={e => setGoal(e.target.value)}/>
      </label>
    </div>
    <div className="form-actions">
      <button className="outline" type="button" onClick={close}>Cancel</button>
      <button className="primary">Save availability</button>
    </div>
  </form>
}

function CoursePriorities({ plan }) {
  const { data, update, choose } = useDashboard()
  function difficulty(course, value) {
    const courses = data.courses.map(c => c.id === course.id ? { ...c, difficulty: Number(value) } : c)
    update({ courses }, 'Study plan updated')
  }
  return <section className="panel study-priorities">
    <div className="panel-head"><h2>Course priorities</h2></div>
    <p className="muted">Close deadlines, heavier assessments, lower mastery ratings and missed sessions move up automatically.</p>
    {plan.rows.map(({ course, grades, topics, next, difficulty: level, lessons }) => {
      const minutes = plan.sessions.filter(s => s.courseId === course.id).reduce((sum, s) => sum + s.minutes, 0)
      const unfamiliar = lessons.filter(l => l.mastery === 1 || l.mastery === 2).length
      return <div className={'study-priority ' + course.color} key={course.id}>
        <div className="study-course">
          <button onClick={() => choose(course.id, 'Overview')}>{course.shortName || course.name}</button>
          <small>{duration(minutes)}</small>
        </div>
        {next && <p>{next.title} · {shortDay(next.date)}</p>}
        <dl>
          <div><dt>Current CA</dt><dd>{grades.current == null ? 'Pending' : percent(grades.current)}</dd></div>
          <div><dt>Topics studied</dt><dd>{topics.total ? topics.count + ' / ' + topics.total : 'No topics'}</dd></div>
          {unfamiliar > 0 && <div><dt>Low mastery</dt><dd>{unfamiliar} topic{unfamiliar === 1 ? '' : 's'}</dd></div>}
        </dl>
        <label>Difficulty
          <select value={level} onChange={e => difficulty(course, e.target.value)} aria-label={course.name + ' difficulty'}>
            <option value={1}>Easy</option>
            <option value={2}>Moderate</option>
            <option value={3}>Challenging</option>
          </select>
        </label>
      </div>
    })}
  </section>
}

export function StudyPlan() {
  const { data, update, go } = useDashboard()
  const { plan, now } = usePlan(true)
  const [editing, setEditing] = useState(false)
  const [filter, setFilter] = useState('')
  const terms = termOptions(data)
  const selected = plan.days.find(d => d.date === filter)
  const days = selected ? [selected] : plan.days.filter(day => day.planned > 0)
  const heavyWeek = useMemo(() => workloadForecast(data, now, 3).find(w => w.warning), [data, now])
  return <div className="study-page">
    <div className="page-heading">
      <div><h1>Next seven days</h1>
        {terms.length === 1 ? <small>{plan.term}</small> :
          <select aria-label="Planning term" value={plan.term} onChange={e => update({ studyTerm: e.target.value })}>
            {terms.map(term => <option key={term}>{term}</option>)}
          </select>}
      </div>
      <button className="outline" aria-expanded={editing} onClick={() => setEditing(!editing)}>
        <SlidersHorizontal size={16}/>Availability
      </button>
    </div>
    {editing && <Availability prefs={plan.prefs} close={() => setEditing(false)}/>}
    {(plan.moved > 0 || plan.waiting > 0) && <div className="adaptive-banner" role="status">
      <RotateCcw size={16}/>
      <span>
        {plan.moved > 0 && <>{plan.moved} missed session{plan.moved === 1 ? '' : 's'} rescheduled into this week. </>}
        {plan.waiting > 0 && <>{plan.waiting} more waiting for free study time.</>}
      </span>
      <button className="text-link" onClick={() => setEditing(true)}>Adjust time</button>
    </div>}
    {heavyWeek && <div className="workload-banner" role="status">
      <AlertTriangle size={16}/>
      <span><b>{heavyWeek.level} week ahead ({shortDay(heavyWeek.start)}):</b> {heavyWeek.note}</span>
      <button className="text-link" onClick={() => go('Insights')}>View forecast <ArrowRight size={14}/></button>
    </div>}
    <StreakHeatmap data={data} now={now}/>
    <section className="panel study-week">
      <div className="panel-head">
        <h2>{duration(plan.planned)} planned</h2>
        <small>{duration(plan.completed)} complete</small>
      </div>
      <div className="study-strip" role="group" aria-label="Filter by day">
        {plan.days.map(day => <button key={day.date} aria-pressed={selected === day}
          onClick={() => setFilter(selected === day ? '' : day.date)}
          aria-label={shortDay(day.date) + ', ' + duration(day.planned) + ' planned'}>
          <span>{day === plan.days[0] ? 'Today' : weekdayNames[localDay(day.date).getDay()].slice(0, 3)}</span>
          <b>{localDay(day.date).getDate()}</b>
          <span className="study-bar" aria-hidden>
            <i style={{ width: (100 * day.planned / Math.max(...plan.days.map(d => d.planned), 1)) + '%' }}>
              <i style={{ width: (100 * day.completed / (day.planned || 1)) + '%' }}/>
            </i>
          </span>
          <span>{day.planned ? duration(day.planned) : day.budget ? 'Free' : 'Off'}</span>
        </button>)}
      </div>
    </section>
    <div className="study-columns">
      <section className="panel study-agenda">
        <div className="panel-head">
          <h2>{selected ? shortDay(selected.date) : 'Recommended sessions'}</h2>
          {selected && <button className="text-link" onClick={() => setFilter('')}>All days</button>}
        </div>
        {!days.length && <EmptyState plan={plan} edit={() => setEditing(true)}/>}
        {days.length > 0 && !!plan.sessions.length &&
          <p className="muted">Checking off a study session updates Chapters and your streak. Rate topic mastery in Chapters to steer revision time.</p>}
        {days.map(day => <div key={day.date} className="study-day">
          {!selected && <div className="study-day-head"><h3>{dayName(day, plan)}</h3>
            <small>{duration(day.planned)}</small></div>}
          {!day.planned && <div className="study-empty">
            <p>{day.budget < 5 ? 'No study time set for this day.' : 'No session recommended this day.'}</p>
            <button className="text-link" onClick={() => setEditing(true)}>Edit availability</button>
          </div>}
          {day.sessions.map(s => <Session key={s.id} session={s} course={plan.courses.find(c => c.id === s.courseId)}/>)}
        </div>)}
      </section>
      <div className="stack"><ExamList/><CoursePriorities plan={plan}/></div>
    </div>
  </div>
}
