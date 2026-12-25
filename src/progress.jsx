import React, { useState } from 'react'
import { ArrowRight, Calculator, CheckCircle2, CircleAlert, Info, Pencil, Plus, Target } from 'lucide-react'
import { calculate, slots } from './grades'
import { useDashboard, marked, percent, scoreOf, weights, weighs } from './model'
import { MarkButton, PageTitle } from './views'

export const ruleLabels = {
  calculus: 'Ranked tests (40/20/10) + tutorials (30)',
  programming: 'Best two tests (70) + assignments (30)',
  statistics: 'Tests (50) + presentation (30) + quizzes (20)',
  learning: 'Two tests (60) + two assignments (40)',
  weighted: 'Set a CA weight for each entry',
}
const palette = ['#7154e8', '#65a0fa', '#ffb454', '#45c3a2', '#ed87ae', '#ab85ef', '#81c5df']

function Donut({ parts, ca }) {
  let offset = 0
  return <div className="donut">
    <svg viewBox="0 0 120 120" aria-hidden="true">
      {parts.map(([name, weight], i) => {
        const gap = parts.length === 1 ? 0 : Math.min(0.85, weight / 3)
        const start = offset + gap / 2
        offset += weight
        return <circle key={name} cx="60" cy="60" r="52" strokeWidth="14" fill="none"
          stroke={name === 'Unassigned' ? '#e5e5ee' : palette[i]} pathLength="100"
          strokeDasharray={[Math.max(0, weight - gap), 100].join(' ')} strokeDashoffset={-start}/>
      })}
    </svg>
    <div><strong>{ca == null ? '—' : percent(ca)}</strong><small>Current CA</small></div>
  </div>
}

function TargetNote({ course, grades }) {
  const Icon = grades.qualified ? CheckCircle2 : grades.needed === null ? CircleAlert : Target
  const threshold = percent(course.threshold)
  return <div className={'target-note' + (grades.needed == null ? ' problem' : '')}>
    <Icon size={21}/>
    <span>{grades.disqualified ? 'Two missed major tests block exam admission.' :
      grades.qualified ? <>You’ve secured the <b>{threshold} CA</b> target for the current plan.</> :
      grades.needed === null ? <>Your highest possible CA is <b>{percent(grades.maximum)}</b>, below {threshold}.</> :
      <>Aim for <b>{percent(grades.needed)}</b> on each remaining assessment to reach <b>{threshold} CA</b>.</>}</span>
  </div>
}

export function Breakdown() {
  const { course, entries, grades, open, go, page } = useDashboard()
  const parts = weights(course, entries)
  return <section className="panel breakdown">
    <div className="panel-head">
      <h2>CA breakdown <button aria-label="How CA works" title="How CA works" className="info icon" onClick={() => open('rules')}><Info size={16}/></button></h2>
      {page === 'Overview' && <button className="text-link" aria-label="Open gradebook" onClick={() => go('Gradebook')}>Gradebook <ArrowRight size={15}/></button>}
    </div>
    <div className="chart-area">
      <Donut parts={parts} ca={grades.current}/>
      <ul className="legend">
        {parts.map(([label, w], i) => <li key={label}><i style={{ background: label === 'Unassigned' ? '#e5e5ee' : palette[i] }}/>
          {label}<b>{percent(w)}</b></li>)}
      </ul>
    </div>
    <TargetNote course={course} grades={grades}/>
  </section>
}

function examText(course, grades) {
  if (grades.disqualified || grades.needed === null) return 'Ineligible'
  if (grades.examNeeded != null) return percent(grades.examNeeded)
  return grades.current == null || course.caWeight == null ? 'Pending' : 'Above 100%'
}

export function Targets() {
  const { course, grades, open, entries } = useDashboard()
  const exam = entries.find(e => e.type === 'Exam')
  const showExam = course.caWeight !== 100
  return <section className="panel targets">
    <div className="panel-head"><h2>Grade targets</h2>
      <button className="icon" aria-label="Edit targets" onClick={() => open('course', course)}><Pencil size={16}/></button>
    </div>
    <dl>
      <div><dt>Minimum CA</dt><dd>{percent(course.threshold)}</dd></div>
      <div><dt>Secured CA points</dt><dd>{Number(grades.banked.toFixed(1))} / 100</dd></div>
      {course.caWeight !== null && <div><dt>Final mark goal</dt><dd>{percent(course.goal)}</dd></div>}
      {showExam && <div><dt>{exam && marked(exam) ? 'Exam mark' : course.caWeight == null ? 'Exam minimum' : 'Exam needed at current CA'}</dt>
        <dd>{exam && marked(exam) ? percent(scoreOf(exam)) : examText(course, grades)}</dd></div>}
      {grades.final !== null && <div><dt>Final mark</dt><dd>{percent(grades.final)}</dd></div>}
    </dl>
    {exam && marked(exam) && scoreOf(exam) < course.examMin && <p className="error">Below the {percent(course.examMin)} exam minimum.</p>}
    <button className="soft" onClick={() => open('planner')}><Calculator size={17}/>What-if calculator</button>
  </section>
}

export function Gradebook() {
  const { course, entries, grades, open } = useDashboard()
  const ca = entries.filter(e => weighs(course, e))
  const legend = course.rule === 'weighted' ? 'CA weights assigned' : 'CA weight marked'
  return <>
    <PageTitle action={<button className="outline" onClick={() => open('rules')}><Info size={16}/>Grading rules</button>}/>
    <div className="grid book-grid"><Breakdown/><Targets/></div>
    <section className="panel marks-panel">
      <div className="panel-head"><h2>Marks <span className="count">{ca.filter(marked).length}/{ca.length} CA</span></h2>
        <button className="text-link" onClick={() => open('entry')}><Plus size={16}/>Add assessment</button>
      </div>
      <p className="muted">{percent(course.rule === 'weighted' ? grades.assignedWeight : grades.gradedWeight)} {legend}. {course.rule === 'calculus' && 'Add every planned tutorial test so the average reflects the whole term.'}</p>
      {entries.map(e => <div className="row grade-row" key={e.id}>
        <button className="row-main" onClick={() => open('entry', e)}>
          <span className="details"><b>{e.title}</b><small>{e.type === 'Exam' ? 'Final examination' :
            !weighs(course, e) ? 'Excluded from CA' : course.rule === 'weighted' ? percent(e.weight) + ' of CA' : e.type}</small></span>
        </button>
        <span className="muted">{e.score ?? '—'} / {e.total}</span>
        <MarkButton entry={e}/>
      </div>)}
    </section>
    {course.notes && <section className="panel notes"><h2>Course notes</h2><p>{course.notes}</p></section>}
  </>
}

export function Rules() {
  const { course, grades } = useDashboard()
  return <div className="prose">
    <h3>{course.name}</h3>
    <p>{ruleLabels[course.rule]}. {course.rule === 'calculus' && 'Tests are ranked by percentage, highest first. Tutorial marks are averaged as percentages.'}</p>
    <p>Current CA is your weighted average on marked work. It can move as new marks change the ranking. So far, you’ve secured <b>{percent(grades.banked)}</b> towards your full CA, assuming zeros for blanks in this plan.</p>
    <p>Targets assume the same percentage on every remaining CA item. Mark a missed assessment only if it counts as zero. Leave pending results blank.</p>
    {course.caWeight == null ? <p>No final weighting has been set.</p> : <p>Your final mark combines {course.caWeight}% CA and {Number((100 - course.caWeight).toFixed(2))}% exam. The exam estimate assumes your current CA holds and you qualify. Your {course.goal}% final goal is editable.</p>}
    {course.notes && <p>{course.notes}</p>}
  </div>
}

export function Planner() {
  const { course, entries } = useDashboard()
  const [values, setValues] = useState({})
  const rows = entries.filter(e => weighs(course, e))
  for (const [type, [minimum]] of Object.entries(slots(course.rule))) {
    for (let n = rows.filter(e => e.type === type).length; n < minimum; n++) {
      rows.push({ id: 'extra-' + type + n, title: type === 'Tutorial' ? 'Tutorial average' : type + ' ' + (n + 1), type, courseId: course.id, score: null })
    }
  }
  const free = 100 - calculate(course, entries).assignedWeight
  if (free > 0.00001) rows.push({ id: 'free', title: 'Unassigned CA weight', type: 'Other', weight: free, courseId: course.id, score: null })
  if (course.caWeight !== 100) rows.push(entries.find(e => e.type === 'Exam') ?? { id: 'exam', courseId: course.id, title: 'Exam', type: 'Exam', score: null })
  const simulated = rows.map(e => ({ ...e, total: 100, missed: e.missed && values[e.id] == null,
    score: values[e.id] ?? scoreOf(e) ?? 50 }))
  const result = calculate(course, simulated)
  return <div className="planner">
    <p className="muted">Try scores without saving them. Blank marks start at 50% here.</p>
    <div className="forecast">
      <div><small>Projected CA</small><b>{percent(result.current)}</b></div>
      {course.caWeight !== 100 && <div><small>Exam needed</small><b>{examText(course, result)}</b></div>}
      {course.caWeight != null && <div><small>Final mark</small><b>{percent(result.final)}</b></div>}
    </div>
    <TargetNote course={course} grades={result}/>
    {simulated.map((e, i) => <label className="slider" key={e.id}>
      <span>{e.title}{marked(rows[i]) && <small>Recorded {percent(scoreOf(rows[i]))}</small>}</span>
      <input type="range" min="0" max="100" step="0.1" value={e.score} onChange={ev => setValues({ ...values, [e.id]: Number(ev.target.value) })}/>
      <b>{percent(e.score)}</b>
    </label>)}
    <button className="outline" onClick={() => setValues({})}>Reset preview</button>
  </div>
}
