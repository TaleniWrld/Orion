import React, { useMemo, useState } from 'react'
import { AlertTriangle, ArrowRight, CheckCircle2, TrendingDown, TrendingUp } from 'lucide-react'
import { useDashboard, dayLabel, percent } from './model'
import { activeTerm, termOptions } from './semester-tools'
import { archiveReport, archived } from './academics'
import { insightsReport, markHistory, practiceTrend, workloadForecast } from './insights'
import './features.css'

const shortRange = (a, b) => dayLabel(a, { day: 'numeric', month: 'short' }) + ' – ' + dayLabel(b, { day: 'numeric', month: 'short' })
const hrs = min => (min ? Number((min / 60).toFixed(1)) + 'h' : '0h')
const priorityLabel = p => (['On track', 'Watch', 'At risk', 'Critical'])[p] || 'On track'
const consistencyLabel = spread => spread == null ? '—' : spread <= 8 ? 'Consistent' : spread <= 15 ? 'Moderate' : 'Variable'

function ScoreLineChart({ series, goal, threshold, label }) {
  const [hover, setHover] = useState(null)
  const w = 620, h = 210, padL = 40, padR = 18, padT = 18, padB = 30
  const plotW = w - padL - padR, plotH = h - padT - padB
  const allPoints = series.flatMap(s => s.points)
  if (!allPoints.length) return <p className="muted">Record dated marks to plot performance over time.</p>
  const sortedDates = [...new Set(allPoints.map(p => p.date))].sort()
  const xDate = date => sortedDates.length === 1 ? padL + plotW / 2 : padL + (sortedDates.indexOf(date) / (sortedDates.length - 1)) * plotW
  const yFor = score => padT + (1 - Math.max(0, Math.min(100, score)) / 100) * plotH
  const active = hover ?? allPoints.at(-1)
  return <div className="chart-box">
    <svg className="analytics-svg" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
      {[0, 25, 50, 75, 100].map(v => <g key={v}>
        <line x1={padL} x2={w - padR} y1={yFor(v)} y2={yFor(v)} className="grid-line"/>
        <text x={padL - 8} y={yFor(v) + 4} textAnchor="end" className="axis-text">{v}%</text>
      </g>)}
      {threshold != null && <line x1={padL} x2={w - padR} y1={yFor(threshold)} y2={yFor(threshold)} className="ref-line threshold"/>}
      {goal != null && <line x1={padL} x2={w - padR} y1={yFor(goal)} y2={yFor(goal)} className="ref-line goal"/>}
      {series.map(s => {
        const pts = s.points.map(p => `${xDate(p.date)},${yFor(p.score)}`).join(' ')
        return <g key={s.id} className={s.color}>
          {s.points.length > 1 && <polyline fill="none" points={pts} className="series-line"/>}
          {s.points.map(p => <circle key={p.id} cx={xDate(p.date)} cy={yFor(p.score)}
            r={active?.id === p.id ? 6 : 4.5}
            className={'series-dot' + (p.timed ? ' timed' : '')}
            tabIndex="0" role="button"
            aria-label={`${p.title} (${dayLabel(p.date)}): ${percent(p.score)}`}
            onMouseEnter={() => setHover(p)} onFocus={() => setHover(p)} onClick={() => setHover(p)}/>)}
        </g>
      })}
      {sortedDates.length <= 8 ? sortedDates.map((d, i) =>
        <text key={d + i} x={xDate(d)} y={h - 6} textAnchor="middle" className="axis-text">{dayLabel(d, { day: 'numeric', month: 'short' })}</text>)
        : [0, Math.floor((sortedDates.length - 1) / 2), sortedDates.length - 1].map(i =>
          <text key={i} x={xDate(sortedDates[i])} y={h - 6} textAnchor="middle" className="axis-text">{dayLabel(sortedDates[i], { day: 'numeric', month: 'short' })}</text>)}
    </svg>
    {active && <div className="chart-readout">
      <b>{active.title}</b>
      <span>{active.sub}</span>
      <strong>{percent(active.score)}</strong>
    </div>}
    {series.length === 1 && (goal != null || threshold != null) && <div className="chart-legend">
      {threshold != null && <span className="legend-threshold">Min CA {percent(threshold)}</span>}
      {goal != null && <span className="legend-goal">Goal {percent(goal)}</span>}
    </div>}
  </div>
}

export function Insights() {
  const { data, choose, go } = useDashboard()
  const terms = termOptions(data, true)
  const [term, setTerm] = useState(() => activeTerm(data))
  const selectedTerm = terms.includes(term) ? term : activeTerm(data)
  const isArchived = data.archivedTerms?.includes(selectedTerm)
  const now = useMemo(() => new Date(), [data])
  const report = useMemo(() => insightsReport(data, selectedTerm, now), [data, selectedTerm, now])
  const forecast = useMemo(() => workloadForecast(data, now, 6), [data, now])
  const [courseFilter, setCourseFilter] = useState('')
  const activeCourse = report.rows.find(r => r.course.id === courseFilter) ? courseFilter : ''

  const analyticsRows = activeCourse ? report.rows.filter(r => r.course.id === activeCourse) : report.rows
  const lineSeries = analyticsRows.map(r => ({
    id: r.course.id, color: r.course.color,
    points: r.history.dated.map(m => ({
      id: m.entry.id, date: m.entry.date, score: m.score, title: m.entry.title,
      sub: r.course.shortName + ' · ' + dayLabel(m.entry.date),
    })),
  })).filter(s => s.points.length)
  const flatEntries = analyticsRows.flatMap(r => data.entries.filter(e => e.courseId === r.course.id))
  const aggregate = markHistory(flatEntries)
  const selectedRow = activeCourse ? report.rows.find(r => r.course.id === activeCourse) : null
  const practice = practiceTrend(data, activeCourse)
  const practiceSeries = practice.attempts.length ? [{
    id: 'practice', color: 'blue',
    points: practice.attempts.map(a => ({
      id: a.id, date: a.date, score: a.percent, title: a.paper,
      timed: a.timed,
      sub: (a.timed ? 'Timed (' + (a.usedMinutes || a.durationMinutes || '?') + 'm) · ' : 'Untimed · ') + dayLabel(a.date),
    })),
  }] : []
  const maxWeekMinutes = Math.max(...forecast.map(w => Math.max(w.estimatedStudyMinutes, w.budgetMinutes)), 60)
  const heavyWeeks = forecast.filter(w => w.warning)
  const termSummaries = terms.map(t => archiveReport(data, t))

  function navigateAction(courseId, label) {
    if (isArchived) return
    if (label === 'Study planner') go('Study planner')
    else choose(courseId, label)
  }

  return <div className="stack feature">
    <div className="page-heading">
      <div>
        <h1>Insights</h1>
        {terms.length > 1
          ? <select aria-label="Insights term" value={selectedTerm} onChange={e => { setTerm(e.target.value); setCourseFilter('') }}>
              {terms.map(t => <option key={t} value={t}>{t}{data.archivedTerms?.includes(t) ? ' (Archived)' : ''}</option>)}
            </select>
          : <small>{selectedTerm}</small>}
      </div>
    </div>

    <div className="kpi-strip">
      <div className="kpi-card">
        <small>Courses needing attention</small>
        <b className={report.attention ? 'warn-text' : 'ok-text'}>{report.attention} / {report.rows.length}</b>
      </div>
      <div className="kpi-card">
        <small>Mean CA</small>
        <b>{percent(report.average)}</b>
      </div>
      <div className="kpi-card">
        <small>Heavy / peak weeks ahead</small>
        <b className={heavyWeeks.length ? 'warn-text' : 'ok-text'}>{heavyWeeks.length} of {forecast.length}</b>
      </div>
      <div className="kpi-card">
        <small>Overall mark spread</small>
        <b>{aggregate.spread == null ? '—' : Number(aggregate.spread.toFixed(1)) + ' pts'}</b>
      </div>
    </div>

    <section className="panel">
      <div className="panel-head">
        <h2>Academic risk &amp; recovery</h2>
        {report.attention === 0 && <span className="pill ok"><CheckCircle2 size={13}/>All courses on track</span>}
      </div>
      <p className="hint">Prioritises eligibility rules, unreachable targets, steep mark drops and flagged weak areas before personal goals.</p>
      <div className="risk-list">
        {report.rows.map(row => <article key={row.course.id} className={'risk-card p-' + row.priority + ' ' + row.course.color}>
          <div className="risk-head">
            <span className="course-dot"/>
            <div>
              <b>{row.course.name}</b>
              <small>{row.course.code || row.course.term || data.term} · CA {percent(row.grades.current)}{row.grades.final != null ? ' · Final ' + percent(row.grades.final) : ''}</small>
            </div>
            <span className={'pill ' + (row.priority >= 2 ? 'bad' : row.priority === 1 ? 'warn' : 'ok')}>
              {priorityLabel(row.priority)} · {row.status}
            </span>
          </div>
          {row.history.change != null && <div className="trend-chip">
            {row.history.change >= 0 ? <TrendingUp size={14}/> : <TrendingDown size={14}/>}
            <span>Latest change: {row.history.change > 0 ? '+' : ''}{Number(row.history.change.toFixed(1))} pts</span>
          </div>}
          <ul className="action-list">
            {row.actions.map(([text, target], i) => <li key={i}>
              <span>{text}</span>
              {!isArchived && <button className="text-link" onClick={() => navigateAction(row.course.id, target)}>
                {target}<ArrowRight size={13}/>
              </button>}
            </li>)}
          </ul>
        </article>)}
      </div>
    </section>

    <section className="panel">
      <div className="panel-head">
        <h2>Workload forecast</h2>
        <small>Next 6 weeks</small>
      </div>
      <p className="hint">Compares estimated prep time for upcoming active assessments against your weekly study budget and scheduled class hours.</p>
      <div className="forecast-grid">
        {forecast.map(w => <div key={w.start} className={'forecast-week ' + w.level.toLowerCase()}>
          <div className="forecast-head">
            <b>{w.index === 0 ? 'This week' : w.index === 1 ? 'Next week' : shortRange(w.start, w.end)}</b>
            <span className={'pill ' + (w.level === 'Peak' ? 'bad' : w.level === 'Heavy' ? 'warn' : w.level === 'Steady' ? 'info' : 'ok')}>
              {w.warning && <AlertTriangle size={11}/>}{w.level}
            </span>
          </div>
          <small>{shortRange(w.start, w.end)}</small>
          <div className="forecast-bars" aria-label={`Estimated ${hrs(w.estimatedStudyMinutes)} versus budget ${hrs(w.budgetMinutes)}`}>
            <div className="bar-track">
              <i className="bar-fill" style={{ width: Math.min(100, 100 * w.estimatedStudyMinutes / maxWeekMinutes) + '%' }}/>
              <span className="bar-budget" style={{ left: Math.min(100, 100 * w.budgetMinutes / maxWeekMinutes) + '%' }} title={'Budget ' + hrs(w.budgetMinutes)}/>
            </div>
            <div className="bar-meta">
              <span>Est. {hrs(w.estimatedStudyMinutes)}</span>
              <span>Budget {hrs(w.budgetMinutes)}</span>
              {w.classMinutes > 0 && <span>{hrs(w.classMinutes)} class</span>}
            </div>
          </div>
          <p className="forecast-note">{w.note}</p>
        </div>)}
      </div>
    </section>

    <section className="panel">
      <div className="panel-head">
        <h2>Performance analytics</h2>
        <select aria-label="Analytics course" value={activeCourse} onChange={e => setCourseFilter(e.target.value)}>
          <option value="">All courses in term</option>
          {report.rows.map(r => <option key={r.course.id} value={r.course.id}>{r.course.name}</option>)}
        </select>
      </div>
      <div className="stats-line">
        <span>Average<b>{percent(aggregate.average)}</b></span>
        {selectedRow && <span>Trend<b>{aggregate.change == null ? '—' : (aggregate.change > 0 ? '+' : '') + Number(aggregate.change.toFixed(1)) + ' pts'}</b></span>}
        <span>Consistency<b>{consistencyLabel(aggregate.spread)}</b></span>
        <span>Best<b>{aggregate.dated.length ? percent(Math.max(...aggregate.dated.map(m => m.score))) : '—'}</b></span>
        <span>Dated marks<b>{aggregate.dated.length}{aggregate.undated.length ? ' (+' + aggregate.undated.length + ' undated)' : ''}</b></span>
      </div>
      <ScoreLineChart series={lineSeries}
        threshold={selectedRow?.course.threshold}
        goal={selectedRow?.course.goal}
        label="Dated assessment marks over time"/>
    </section>

    <div className="feature-columns">
      <section className="panel">
        <div className="panel-head"><h2>Course comparison</h2></div>
        <div className="compare-bars">
          {report.rows.map(r => <div key={r.course.id} className={'compare-row ' + r.course.color}>
            <div className="compare-label">
              <b>{r.course.shortName || r.course.name}</b>
              <span>{percent(r.grades.current)}</span>
            </div>
            <div className="compare-track">
              <i style={{ width: (r.grades.current ?? 0) + '%' }}/>
              <span className="goal-tick" style={{ left: r.course.goal + '%' }} title={'Goal ' + percent(r.course.goal)}/>
            </div>
          </div>)}
        </div>
      </section>

      <section className="panel">
        <div className="panel-head"><h2>Practice paper trend</h2><small>Separate from CA</small></div>
        {practice.attempts.length ? <>
          <div className="stats-line">
            <span>Average<b>{percent(practice.average)}</b></span>
            <span>Best<b>{percent(practice.best)}</b></span>
            <span>Timed ({practice.timedCount})<b>{percent(practice.timedAverage)}</b></span>
          </div>
          <ScoreLineChart series={practiceSeries} label="Past paper practice scores over time"/>
        </> : <p className="muted">Log past paper attempts in Practice to track exam readiness separately from CA.</p>}
      </section>
    </div>

    {termSummaries.length > 1 && <section className="panel">
      <div className="panel-head"><h2>Semester-over-semester trend</h2></div>
      <div className="compare-bars">
        {termSummaries.map(s => <div key={s.term} className="compare-row blue">
          <div className="compare-label">
            <b>{s.term}{archived(data, s.rows[0]?.course ?? {}) ? ' (Archived)' : ''}</b>
            <span>CA {percent(s.average)}{s.final != null ? ' · Final ' + percent(s.final) : ''}</span>
          </div>
          <div className="compare-track">
            <i style={{ width: (s.average ?? 0) + '%' }}/>
          </div>
        </div>)}
      </div>
    </section>}
  </div>
}
