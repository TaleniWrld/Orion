import React, { useEffect, useState } from 'react'
import { Plus, BookOpen, Pause, Pencil, Play, Timer, Trash2, X, CheckCircle2, Clock3 } from 'lucide-react'
import { useDashboard, uid, put, percent, todayString, dayLabel } from './model'
import { progress } from './semester-tools'
import { reviewCard, archived } from './academics'

const simKey = 'studyhall:exam-sim'

export function useExamSim(disabled) {
  const [sim, setSim] = useState(() => {
    if (!disabled) try {
      const saved = JSON.parse(localStorage.getItem(simKey))
      if (saved?.id && typeof saved.paper === 'string' && Number.isFinite(saved.left) && Number.isFinite(saved.durationMinutes)) {
        return saved
      }
    } catch { /* ignore */ }
    return null
  })
  function set(value) {
    setSim(value)
    if (!disabled) try {
      if (value) localStorage.setItem(simKey, JSON.stringify(value))
      else localStorage.removeItem(simKey)
    } catch { /* ignore */ }
  }
  return { sim, set }
}

const formatClock = secs => {
  const h = Math.floor(secs / 3600)
  const m = Math.floor((secs % 3600) / 60)
  const s = secs % 60
  const pad = n => String(n).padStart(2, '0')
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

function remainingOf(sim, now = Date.now()) {
  if (!sim) return 0
  return sim.until ? Math.max(0, Math.min(sim.left, sim.until - now)) : sim.left
}

function usedMinutesOf(sim, now = Date.now()) {
  const totalMs = sim.durationMinutes * 60000
  const leftMs = remainingOf(sim, now)
  return Math.max(1, Math.min(sim.durationMinutes, Math.ceil((totalMs - leftMs) / 60000)))
}

export function ExamSimForm({ courseId, paper = '', total = 100 }) {
  const { data, course: active, examSim, close, go } = useDashboard()
  const [targetCourseId, setCourseId] = useState(courseId || active.id)
  const [title, setTitle] = useState(paper)
  const [minutes, setMinutes] = useState(120)
  const [outOf, setOutOf] = useState(total)
  const [allowPause, setAllowPause] = useState(true)
  const course = data.courses.find(c => c.id === targetCourseId) || active
  const suggestions = [...new Set([
    ...(data.resources || []).filter(r => r.courseId === course.id && r.category === 'Past paper').map(r => r.title),
    ...(data.attempts || []).filter(a => a.courseId === course.id).map(a => a.paper),
  ])]
  function start(e) {
    e.preventDefault()
    const duration = Math.max(5, Math.min(480, Math.round(Number(minutes))))
    const now = Date.now()
    examSim.set({
      id: uid(),
      courseId: course.id,
      paper: title.trim(),
      total: Math.max(1, Number(outOf)),
      durationMinutes: duration,
      allowPause,
      left: duration * 60000,
      until: now + duration * 60000,
      notes: '',
    })
    close()
    go('Practice', { tab: 'papers' })
  }
  return <form className="stack" onSubmit={start}>
    <label>Course<select value={course.id} onChange={e => setCourseId(e.target.value)}>
      {data.courses.filter(c => !archived(data, c)).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select></label>
    <label>Past paper<input required list="sim-papers" value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. 2025 June exam"/></label>
    <datalist id="sim-papers">{suggestions.map(p => <option key={p}>{p}</option>)}</datalist>
    <div className="form-grid">
      <label>Duration (minutes)<input type="number" min="5" max="480" required value={minutes} onChange={e => setMinutes(e.target.value)}/></label>
      <label>Out of (marks)<input type="number" min="1" step="any" required value={outOf} onChange={e => setOutOf(e.target.value)}/></label>
    </div>
    <label className="checkbox"><input type="checkbox" checked={allowPause} onChange={e => setAllowPause(e.target.checked)}/>Allow pausing during the exam</label>
    <p className="hint">Timed attempts stay separate from CA marks. When you finish, enter your self-marked score and flag weak topics.</p>
    {examSim.sim && <p className="warning">Starting a new simulation replaces your active exam timer.</p>}
    <div className="form-actions">
      <button type="button" className="outline" onClick={close}>Cancel</button>
      <button className="primary" disabled={!title.trim()}>Start simulation</button>
    </div>
  </form>
}

export function ExamSimBar() {
  const { examSim, data, open, choose, page } = useDashboard()
  const { sim, set } = examSim
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!sim?.until) return
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [sim])
  if (!sim || page === 'Practice') return null
  const left = remainingOf(sim, now)
  const secs = Math.ceil(left / 1000)
  const course = data.courses.find(c => c.id === sim.courseId)
  const urgency = secs <= 300 ? ' critical' : secs <= 900 ? ' low' : ''
  function finish() {
    const usedMinutes = usedMinutesOf(sim, now)
    const prefill = {
      courseId: sim.courseId,
      paper: sim.paper,
      total: sim.total,
      timed: true,
      durationMinutes: sim.durationMinutes,
      usedMinutes,
      notes: sim.notes || '',
    }
    set(null)
    open('attempt', null, { prefill })
  }
  return <div className={'focus-bar exam-sim-bar' + urgency} role="region" aria-label="Active exam simulation">
    <Timer size={20}/>
    <div>
      <b>Exam simulation · {sim.paper}</b>
      <small>{course?.shortName || 'Course'} · {secs ? (sim.until ? 'Running' : 'Paused') : 'Time is up'}</small>
    </div>
    <strong>{formatClock(secs)}</strong>
    {!!secs && sim.allowPause && <button className="icon" aria-label={sim.until ? 'Pause exam' : 'Resume exam'}
      onClick={() => set({ ...sim, left, until: sim.until ? 0 : Date.now() + left })}>{sim.until ? <Pause/> : <Play/>}</button>}
    {course && <button className="text-link" onClick={() => choose(course.id, 'Practice')}>Open</button>}
    <button className="soft" onClick={finish}>Finish &amp; log</button>
    <button className="icon" aria-label="Discard exam simulation" onClick={() => set(null)}><X/></button>
  </div>
}

export function PracticeEditor({ kind, item, topic = '', resource, prefill }) {
  const { data, course: active, update, close } = useDashboard()
  const targetCourseId = prefill?.courseId || resource?.courseId || item?.courseId || active.id
  const course = data.courses.find(c => c.id === targetCourseId) || active
  const card = kind === 'card'
  const key = card ? 'cards' : 'attempts'
  const [draft, set] = useState(() => item || {
    id: uid(),
    courseId: course.id,
    ...(card ? {
      topic: prefill?.topic ?? topic,
      front: prefill?.front ?? (topic ? 'Explain ' + topic + ' in your own words.' : ''),
      back: prefill?.back ?? '',
      ...(prefill?.noteId ? { noteId: prefill.noteId } : {}),
      gap: 0, reviews: 0, due: todayString(),
    } : {
      paper: prefill?.paper ?? resource?.title ?? '',
      date: todayString(),
      score: '',
      total: prefill?.total ?? 100,
      notes: prefill?.notes ?? '',
      weak: [],
      ...(prefill?.timed ? {
        timed: true,
        durationMinutes: prefill.durationMinutes,
        usedMinutes: prefill.usedMinutes,
      } : {}),
    }),
  })
  const [deleting, remove] = useState(false)
  const field = k => ({ value: draft[k] ?? '', onChange: e => set({ ...draft, [k]: e.target.value }) })
  const topics = [...new Set(course.chapters.flatMap(ch => ch.topics))]
  function save(rows) { update({ [key]: rows }, card ? 'Flashcards updated' : 'Paper history updated'); close() }
  return <form className="stack" onSubmit={e => {
    e.preventDefault()
    if (card) { save(put(data[key] || [], draft)); return }
    const cleaned = {
      ...draft,
      score: +draft.score,
      total: +draft.total,
      ...(draft.timed ? {
        timed: true,
        durationMinutes: Number(draft.durationMinutes) || 0,
        usedMinutes: Number(draft.usedMinutes) || 0,
      } : {}),
    }
    save(put(data[key] || [], cleaned))
  }}>
    <b>{course.name}{draft.timed && <span className="timed-badge">Timed · {draft.usedMinutes}/{draft.durationMinutes} min</span>}</b>
    {card ? <>
      <label>Topic<select {...field('topic')}><option value="">General</option>{topics.map(t => <option key={t}>{t}</option>)}</select></label>
      <label>Question<textarea rows="3" required {...field('front')}/></label>
      <label>Answer<textarea rows="4" required {...field('back')} placeholder="Write the answer you want to recall."/></label>
    </> : <>
      <label>Past paper<input required list="papers" {...field('paper')} placeholder="e.g. 2025 June exam"/></label>
      <datalist id="papers">{[...new Set([...(data.resources || []).filter(r => r.courseId === course.id && r.category === 'Past paper').map(r => r.title),
        ...(data.attempts || []).filter(a => a.courseId === course.id).map(a => a.paper)])].map(p => <option key={p}>{p}</option>)}</datalist>
      <label>Attempt date<input type="date" required max={todayString()} {...field('date')}/></label>
      <div className="form-grid">
        <label>Score<input type="number" min="0" step="any" required max={draft.total} {...field('score')}/></label>
        <label>Out of<input type="number" min="0.001" step="any" required {...field('total')}/></label>
      </div>
      {draft.timed && <div className="form-grid">
        <label>Time allowed (min)<input type="number" min="1" max="1440" value={draft.durationMinutes ?? ''} onChange={e => set({ ...draft, durationMinutes: e.target.value })}/></label>
        <label>Time used (min)<input type="number" min="1" max="1440" value={draft.usedMinutes ?? ''} onChange={e => set({ ...draft, usedMinutes: e.target.value })}/></label>
      </div>}
      {!!topics.length && <details className="coverage"><summary>Weak topics ({draft.weak.length})</summary>
        {topics.map(t => <label key={t} className="checkbox"><input type="checkbox" checked={draft.weak.includes(t)}
          onChange={e => set({ ...draft, weak: e.target.checked ? [...draft.weak, t] : draft.weak.filter(x => x !== t) })}/>{t}</label>)}</details>}
      <label>Weak areas and notes<textarea rows="3" {...field('notes')}/></label>
    </>}
    <div className="form-actions">
      {item && <button type="button" className="text-link remove" onClick={() => deleting ? save(data[key].filter(r => r.id !== item.id)) : remove(true)}>
        <Trash2 size={14}/>{deleting ? 'Confirm delete' : 'Delete'}</button>}
      <button className="primary" disabled={card ? !draft.front.trim() || !draft.back.trim() : !draft.paper.trim()}>Save {card ? 'card' : 'attempt'}</button>
    </div>
  </form>
}

function ActiveExamPanel() {
  const { examSim, data, open } = useDashboard()
  const { sim, set } = examSim
  const [now, setNow] = useState(Date.now)
  const [abandon, setAbandon] = useState(false)
  useEffect(() => {
    if (!sim?.until) return
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [sim])
  if (!sim) return null
  const left = remainingOf(sim, now)
  const secs = Math.ceil(left / 1000)
  const totalMs = sim.durationMinutes * 60000
  const pct = Math.max(0, Math.min(100, 100 * (1 - left / Math.max(1, totalMs))))
  const course = data.courses.find(c => c.id === sim.courseId)
  const urgency = secs <= 300 ? ' critical' : secs <= 900 ? ' low' : ''
  function finish() {
    const usedMinutes = usedMinutesOf(sim, now)
    const prefill = {
      courseId: sim.courseId,
      paper: sim.paper,
      total: sim.total,
      timed: true,
      durationMinutes: sim.durationMinutes,
      usedMinutes,
      notes: sim.notes || '',
    }
    set(null)
    open('attempt', null, { prefill })
  }
  return <section className={'panel exam-sim-card' + urgency} aria-label="Timed exam simulation">
    <div className="panel-head">
      <h2><Timer size={19}/>{sim.paper}</h2>
      <span className="timed-badge">{course?.shortName || 'Course'} · {sim.durationMinutes} min</span>
    </div>
    <div className="exam-clock">
      <strong>{formatClock(secs)}</strong>
      <small role="status">{secs ? (sim.until ? 'Time remaining' : 'Paused') : 'Time is up — stop writing and log your score'}</small>
      <progress max="100" value={pct} aria-label="Exam time elapsed"/>
    </div>
    <label>Scratchpad notes (carried into your attempt log)
      <textarea rows="3" value={sim.notes || ''} onChange={e => set({ ...sim, notes: e.target.value })} placeholder="Flag tricky questions or reminders for review…"/>
    </label>
    <div className="actions exam-sim-actions">
      {!!secs && sim.allowPause && <button className="outline" onClick={() => set({ ...sim, left, until: sim.until ? 0 : Date.now() + left })}>
        {sim.until ? <><Pause size={15}/>Pause</> : <><Play size={15}/>Resume</>}
      </button>}
      <button className="primary" onClick={finish}><CheckCircle2 size={16}/>Finish &amp; log score</button>
      <button className="text-link remove" onClick={() => abandon ? set(null) : setAbandon(true)}>
        {abandon ? 'Confirm discard' : 'Discard'}
      </button>
    </div>
  </section>
}

export function Practice() {
  const { data, course, open, update, choose, go, examSim } = useDashboard()
  const [renderMd, setRenderMd] = useState(null)
  useEffect(() => {
    let alive = true
    import('./notes.js').then(m => { if (alive) setRenderMd(() => m.renderMarkdown) })
    return () => { alive = false }
  }, [])
  const [papers, setPapers] = useState(Boolean(examSim?.sim))
  const simId = examSim?.sim?.id
  useEffect(() => { if (simId) setPapers(true) }, [simId])
  const [answer, flip] = useState(false)
  const [again, queue] = useState([])
  const [filter, setFilter] = useState('')
  const today = todayString()
  const topics = [...new Set(course.chapters.flatMap(ch => progress(ch).studied))]
  const cards = (data.cards || []).filter(c => c.courseId === course.id && (!filter || c.topic === filter))
  const due = cards.filter(c => c.due <= today).sort((a, b) => again.indexOf(a.id) - again.indexOf(b.id) || a.due.localeCompare(b.due))
  const current = due[0]
  const attempts = (data.attempts || []).filter(a => a.courseId === course.id).reverse().sort((a, b) => b.date.localeCompare(a.date))
  const timedAttempts = attempts.filter(a => a.timed)
  const score = a => a.score * 100 / a.total
  const weak = [...new Set(attempts.flatMap(a => a.weak))]
  const missing = topics.filter(t => !(data.cards || []).some(c => c.courseId === course.id && c.topic === t))
  return <div className="stack feature">
    <div className="page-heading">
      <div><h1>Practice</h1><select aria-label="Practice course" value={course.id} onChange={e => choose(e.target.value, 'Practice')}>
        {data.courses.filter(c => !archived(data, c)).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
      <div className="actions">
        {papers && <button className="outline" onClick={() => open('examSim', null, { courseId: course.id })}><Timer size={15}/>Timed exam</button>}
        <button className="primary" onClick={() => open(papers ? 'attempt' : 'card')}><Plus size={15}/>{papers ? 'Log attempt' : 'Add card'}</button>
      </div>
    </div>
    <div className="modes practice-tabs">
      <button aria-pressed={!papers} onClick={() => setPapers(false)}>Flashcards · {cards.length}</button>
      <button aria-pressed={papers} onClick={() => setPapers(true)}>Past papers · {attempts.length}</button>
    </div>
    {examSim?.sim && <ActiveExamPanel/>}
    {papers ? <div className="feature-columns">
      <section className="panel"><div className="panel-head"><h2>Attempt history</h2><button className="text-link" onClick={() => go('Resources')}>Open resources</button></div>
        <p className="hint">Practice scores stay separate from CA. Run a timed exam simulation or log a completed paper manually.</p>
        {attempts.map(a => <button key={a.id} className="simple-row" onClick={() => open('attempt', a)}>
          <span>
            <b>{a.paper}{a.timed && <span className="timed-badge"><Clock3 size={11}/>Timed{a.usedMinutes ? ' · ' + a.usedMinutes + 'm' : ''}</span>}</b>
            <small>{dayLabel(a.date)} · {a.score}/{a.total}</small>
            <small>{[...a.weak, a.notes].filter(Boolean).join(' · ')}</small>
          </span>
          <strong>{percent(score(a))}</strong><Pencil size={14}/>
        </button>)}
        {!attempts.length && <div className="actions">
          <button className="soft" onClick={() => open('examSim', null, { courseId: course.id })}><Timer size={15}/>Start timed exam</button>
          <button className="outline" onClick={() => open('attempt')}>Log first attempt</button>
        </div>}
      </section>
      <section className="panel"><div className="panel-head"><h2>Revision priorities</h2></div>
        {!!attempts.length && <div className="stats-line">
          <span>Average<b>{percent(attempts.reduce((s, a) => s + score(a), 0) / attempts.length)}</b></span>
          <span>Best<b>{percent(Math.max(...attempts.map(score)))}</b></span>
          {!!timedAttempts.length && <span>Timed avg ({timedAttempts.length})<b>{percent(timedAttempts.reduce((s, a) => s + score(a), 0) / timedAttempts.length)}</b></span>}
        </div>}
        <p className="hint">Topics flagged on past papers receive extra priority in your study plan. Select one to write a card.</p>
        {weak.map(t => <button key={t} className="simple-row" onClick={() => open('card', null, { topic: t })}>{t}<Plus size={15}/></button>)}
      </section></div> : <div className="feature-columns">
      <div className="stack"><section className="panel">
        <div className="panel-head"><h2>{due.length} due today</h2>
          <select value={filter} aria-label="Filter cards" onChange={e => { setFilter(e.target.value); flip(false) }}><option value="">All topics</option>
            {[...new Set((data.cards || []).filter(c => c.courseId === course.id && c.topic).map(c => c.topic))].map(t => <option key={t}>{t}</option>)}</select></div>
        {current ? <div className="recall">
          <small>{current.topic || course.name}</small>
          {current.noteId && (() => {
            const source = (data.notes || []).find(n => n.id === current.noteId)
            return source ? <button type="button" className="text-link" onClick={() => go('Notes', { noteId: source.id })}>From note: {source.title || 'Untitled note'}</button> : null
          })()}
          <div className="recall-math" dangerouslySetInnerHTML={renderMd ? { __html: renderMd(current.front) } : undefined}>{renderMd ? null : current.front}</div>
          {!answer ? <button className="primary" onClick={() => flip(true)}>Reveal answer</button> : <>
            <div className="recall-answer" dangerouslySetInnerHTML={renderMd ? { __html: renderMd(current.back) } : undefined}>{renderMd ? null : current.back}</div>
            <div className="ratings">{['again', 'hard', 'good', 'easy'].map(r => {
              const next = reviewCard(current, r, today)
              return <button key={r} className="outline" onClick={() => {
                update({ cards: put(data.cards, next) })
                queue([...again.filter(id => id !== current.id), current.id]); flip(false)
              }}>{r}<small>{next.gap ? next.gap + 'd' : 'Now'}</small></button>
            })}</div></>}
        </div> : <div className="recall"><BookOpen/><h2>{cards.length ? 'All caught up' : 'Build your first deck'}</h2>
          <p>{cards.length ? 'Next review on ' + dayLabel(cards.map(c => c.due).sort()[0]) : 'Start with a studied topic or write a question and answer.'}</p></div>}
      </section>
      {!!cards.length && <section className="panel"><div className="panel-head"><h2>Deck</h2></div>{cards.map(c =>
        <button className="simple-row" key={c.id} onClick={() => open('card', c)}><span>{c.front}<small>{c.reviews} reviews · Due {dayLabel(c.due)}</small></span><Pencil size={14}/></button>)}</section>}</div>
      <section className="panel"><div className="panel-head"><h2>Studied topics</h2><button className="text-link" onClick={() => go('Chapters')}>Chapters</button></div>
        <p className="hint">Pick a topic to turn it into a question. Rate your recall to schedule its next review.</p>
        {!missing.length && <p className="muted">{topics.length ? 'Each studied topic has a card.' : 'Tick a topic in Chapters to see it here.'}</p>}
        {missing.map(t => <button key={t} className="simple-row" onClick={() => open('card', null, { topic: t })}>{t}<Plus size={15}/></button>)}
      </section></div>}
  </div>
}
