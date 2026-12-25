import React, { useMemo, useState } from 'react'
import { Check, CheckCircle2, Lock, Pencil, Plus, Trash2, Unlock } from 'lucide-react'
import { useDashboard, percent, put, uid } from './model'
import { calculate } from './grades'
import { degreeReport, emptyDegree, removeModule, validateDegree } from './degree'
import './features.css'

export function DegreeTargetForm() {
  const { data, update, close } = useDashboard()
  const degree = data.degree ?? emptyDegree
  const [target, setTarget] = useState(String(degree.target || ''))
  const [error, setError] = useState('')
  function save(e) {
    e.preventDefault()
    try {
      const next = { ...degree, target: Number(target || 0) }
      validateDegree({ degree: next, courses: data.courses })
      update({ degree: next }, 'Credit target updated')
      close()
    } catch (err) { setError(err.message) }
  }
  return <form className="stack" onSubmit={save}>
    <label>Total credits required to graduate
      <input type="number" min="0" max="10000" step="0.01" required value={target} onChange={e => setTarget(e.target.value)} placeholder="e.g. 360"/>
    </label>
    <p className="hint">Use 0 if your programme does not track a fixed credit total.</p>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="form-actions">
      <button type="button" className="outline" onClick={close}>Cancel</button>
      <button className="primary">Save target</button>
    </div>
  </form>
}

export function ModuleEditor({ item }) {
  const { data, update, close } = useDashboard()
  const degree = data.degree ?? emptyDegree
  const [draft, setDraft] = useState(() => item ? { ...item, credits: String(item.credits) } : {
    id: uid(), title: '', code: '', courseId: '', kind: 'core', credits: '15', completed: false, requires: [],
  })
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')
  const otherModules = degree.modules.filter(m => m.id !== draft.id)
  const usedCourses = new Set(otherModules.map(m => m.courseId).filter(Boolean))

  function onCoursePick(courseId) {
    const course = data.courses.find(c => c.id === courseId)
    setDraft(prev => ({
      ...prev,
      courseId,
      title: prev.title || course?.name || '',
      code: prev.code || course?.code || '',
    }))
  }
  function save(e) {
    e.preventDefault()
    try {
      const normalized = {
        ...draft,
        title: draft.title.trim(),
        code: draft.code.trim(),
        credits: Number(draft.credits),
      }
      const next = { ...degree, modules: put(degree.modules, normalized) }
      validateDegree({ degree: next, courses: data.courses })
      update({ degree: next }, item ? 'Module updated' : 'Module added')
      close()
    } catch (err) { setError(err.message) }
  }
  function remove() {
    update({ degree: removeModule(degree, item.id) }, 'Module deleted')
    close()
  }
  return <form className="stack" onSubmit={save}>
    <label>Link to an Orion course (optional)
      <select value={draft.courseId} onChange={e => onCoursePick(e.target.value)}>
        <option value="">Not linked (future or transferred module)</option>
        {data.courses.map(c => <option key={c.id} value={c.id} disabled={usedCourses.has(c.id)}>
          {c.name}{c.code ? ' (' + c.code + ')' : ''}{usedCourses.has(c.id) ? ' — linked' : ''}
        </option>)}
      </select>
    </label>
    <div className="form-grid">
      <label className="span">Module title<input required value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} placeholder="e.g. Machine Learning"/></label>
      <label>Code<input value={draft.code} onChange={e => setDraft({ ...draft, code: e.target.value })} placeholder="e.g. DS 301"/></label>
      <label>Credits<input type="number" min="0" max="1000" step="0.01" required value={draft.credits} onChange={e => setDraft({ ...draft, credits: e.target.value })}/></label>
      <label className="span">Type<select value={draft.kind} onChange={e => setDraft({ ...draft, kind: e.target.value })}>
        <option value="core">Core</option>
        <option value="elective">Elective</option>
      </select></label>
    </div>
    <label className="checkbox">
      <input type="checkbox" checked={draft.completed} onChange={e => setDraft({ ...draft, completed: e.target.checked })}/>
      Confirm passed / transfer credit awarded
    </label>
    {!!otherModules.length && <details className="coverage" open={draft.requires.length > 0}>
      <summary>Prerequisites ({draft.requires.length})</summary>
      <p className="hint">Select modules that must be passed before taking this module. Circular dependencies are blocked.</p>
      {otherModules.map(m => <label key={m.id} className="checkbox">
        <input type="checkbox" checked={draft.requires.includes(m.id)}
          onChange={e => setDraft({
            ...draft,
            requires: e.target.checked ? [...draft.requires, m.id] : draft.requires.filter(id => id !== m.id),
          })}/>
        {[m.code, m.title].filter(Boolean).join(' · ')}
      </label>)}
    </details>}
    {error && <p className="error" role="alert">{error}</p>}
    <div className="form-actions">
      {item && <button type="button" className="text-link remove" onClick={() => deleting ? remove() : setDeleting(true)}>
        <Trash2 size={14}/>{deleting ? 'Confirm delete' : 'Delete'}
      </button>}
      <button type="button" className="outline" onClick={close}>Cancel</button>
      <button className="primary">{item ? 'Save module' : 'Add module'}</button>
    </div>
  </form>
}

function computeTiers(modules) {
  const byId = new Map(modules.map(m => [m.id, m]))
  const depth = new Map()
  const visit = id => {
    if (depth.has(id)) return depth.get(id)
    const mod = byId.get(id)
    if (!mod || !mod.requires.length) { depth.set(id, 0); return 0 }
    const d = 1 + Math.max(...mod.requires.map(visit))
    depth.set(id, d)
    return d
  }
  modules.forEach(m => visit(m.id))
  const tiers = []
  for (const m of modules) {
    const d = depth.get(m.id) ?? 0
    if (!tiers[d]) tiers[d] = []
    tiers[d].push(m)
  }
  return tiers
}

export function Degree() {
  const { data, update, open } = useDashboard()
  const degree = data.degree ?? emptyDegree
  const report = useMemo(() => degreeReport(degree), [degree])
  const [filter, setFilter] = useState('all')
  const [focused, setFocused] = useState(null)
  const [reqTitle, setReqTitle] = useState('')
  const tiers = useMemo(() => computeTiers(degree.modules), [degree.modules])
  const focusRow = focused ? report.rows.find(r => r.module.id === focused) : null
  const pct = degree.target > 0 ? Math.min(100, Math.round((report.earned / degree.target) * 100)) : 0

  const filtered = report.rows.filter(r => {
    if (filter === 'ready') return !r.module.completed && !r.missing.length
    if (filter === 'locked') return !r.module.completed && r.missing.length > 0
    if (filter === 'core') return r.module.kind === 'core' && !r.module.completed
    if (filter === 'done') return r.module.completed
    return true
  })

  function toggleModule(id) {
    const modules = degree.modules.map(m => m.id === id ? { ...m, completed: !m.completed } : m)
    update({ degree: { ...degree, modules } }, 'Degree plan updated')
  }
  function addRequirement(e) {
    e.preventDefault()
    if (!reqTitle.trim()) return
    const requirements = [...degree.requirements, { id: uid(), title: reqTitle.trim(), done: false }]
    update({ degree: { ...degree, requirements } }, 'Requirement added')
    setReqTitle('')
  }
  function toggleRequirement(id) {
    const requirements = degree.requirements.map(r => r.id === id ? { ...r, done: !r.done } : r)
    update({ degree: { ...degree, requirements } })
  }
  function deleteRequirement(id) {
    update({ degree: { ...degree, requirements: degree.requirements.filter(r => r.id !== id) } }, 'Requirement removed')
  }

  return <div className="stack feature">
    <div className="page-heading">
      <div>
        <h1>Degree progress</h1>
        <small>{data.program}{data.school ? ' · ' + data.school : ''}</small>
      </div>
      <div className="actions">
        <button className="outline" onClick={() => open('degreeTarget')}>Credit target</button>
        <button className="primary" onClick={() => open('module')}><Plus size={15}/>Add module</button>
      </div>
    </div>

    <section className="panel degree-summary">
      <div className="panel-head">
        <h2>{degree.target ? `${report.earned} / ${degree.target} credits earned` : `${report.earned} credits earned`}</h2>
        {report.met && degree.target > 0 && <span className="pill ok"><CheckCircle2 size={13}/>Requirements met</span>}
      </div>
      {degree.target > 0 && <div className="degree-progress-bar">
        <progress max={degree.target} value={Math.min(report.earned, degree.target)} aria-label="Degree credit progress"/>
        <b>{pct}%</b>
      </div>}
      <div className="kpi-strip">
        <div className="kpi-card"><small>Planned credits</small><b>{report.planned}</b></div>
        <div className="kpi-card"><small>Credits remaining</small><b>{report.remaining ?? '—'}</b></div>
        <div className="kpi-card"><small>Unplanned gap</small><b>{report.unplanned ?? '—'}</b></div>
        <div className="kpi-card"><small>Core / Requirements left</small><b>{report.coreLeft.length} / {report.outstanding.length}</b></div>
      </div>
      <p className="hint">Credits count only when you confirm a pass or transfer. Modules stay in your plan even if a linked course is deleted.</p>
    </section>

    {degree.modules.length > 0 && <section className="panel">
      <div className="panel-head">
        <h2>Prerequisite pathway</h2>
        {focusRow && <button className="text-link" onClick={() => setFocused(null)}>Clear highlight</button>}
      </div>
      <p className="hint">Select any module to highlight what it requires and which future modules depend on passing it.</p>
      <div className="pathway-wrap"><div className="pathway-tiers">
        {tiers.map((mods, tierIdx) => <div key={tierIdx} className="pathway-tier">
          <small className="tier-label">Stage {tierIdx + 1}</small>
          <div className="tier-nodes">
            {mods.map(m => {
              const row = report.rows.find(r => r.module.id === m.id)
              const isSelected = focused === m.id
              const isReq = focusRow?.prerequisites.some(p => p.id === m.id)
              const isUnlock = focusRow?.unlocks.some(u => u.id === m.id)
              const state = m.completed ? 'completed' : row.missing.length ? 'locked' : 'ready'
              return <button key={m.id} type="button"
                aria-pressed={isSelected}
                className={`node ${state}${isSelected ? ' selected' : ''}${isReq ? ' is-req' : ''}${isUnlock ? ' is-unlock' : ''}`}
                onClick={() => setFocused(isSelected ? null : m.id)}>
                <span>{m.code || m.title}</span>
                <b>{m.title}</b>
                <small>{m.credits} cr · {m.completed ? 'Passed' : row.missing.length ? `Needs ${row.missing.length}` : 'Ready'}</small>
              </button>
            })}
          </div>
        </div>)}
      </div></div>
      {focusRow && <div className="pathway-detail">
        <b>{focusRow.module.title}</b>
        <div>
          <span>Requires: {focusRow.prerequisites.length ? focusRow.prerequisites.map(p => p.code || p.title).join(', ') : 'None'}</span>
          <span>Unlocks: {focusRow.unlocks.length ? focusRow.unlocks.map(u => u.code || u.title).join(', ') : 'None pending'}</span>
        </div>
      </div>}
    </section>}

    <div className="feature-columns">
      <section className="panel">
        <div className="panel-head">
          <h2>Modules <span className="count">{filtered.length}</span></h2>
        </div>
        <div className="filter-chips" role="group" aria-label="Filter modules">
          {[['all', 'All'], ['ready', 'Ready'], ['locked', 'Locked'], ['core', 'Core left'], ['done', 'Completed']].map(([k, label]) =>
            <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>{label}</button>)}
        </div>
        {filtered.map(({ module: m, prerequisites, missing, unlocks }) => {
          const linked = m.courseId ? data.courses.find(c => c.id === m.courseId) : null
          const grades = linked ? calculate(linked, data.entries) : null
          return <div key={m.id} className={'degree-mod' + (m.completed ? ' completed' : '')}>
            <button className="check" role="checkbox" aria-checked={m.completed} aria-label={'Mark ' + m.title + ' passed'}
              onClick={() => toggleModule(m.id)}>{m.completed && <Check size={13} strokeWidth={3}/>}</button>
            <div className="degree-mod-body">
              <div className="degree-mod-head">
                <b>{m.title}</b>
                {m.code && <small className="mod-code">{m.code}</small>}
                <span className="pill neutral">{m.kind} · {m.credits} cr</span>
                {m.completed ? <span className="pill ok">Passed</span>
                  : missing.length ? <span className="pill warn"><Lock size={11}/>Locked</span>
                    : <span className="pill info"><Unlock size={11}/>Ready</span>}
              </div>
              {linked && grades && <small className="linked-course">
                Linked: {linked.name} · CA {percent(grades.current)}{grades.final != null ? ' · Final ' + percent(grades.final) : ''}
              </small>}
              {(prerequisites.length > 0 || unlocks.length > 0) && <div className="dep-chips">
                {prerequisites.map(p => <span key={p.id} className={'dep-chip ' + (p.completed ? 'met' : 'missing')}>
                  Requires {p.code || p.title}
                </span>)}
                {unlocks.map(u => <span key={u.id} className="dep-chip unlocks">
                  Unlocks {u.code || u.title}
                </span>)}
              </div>}
            </div>
            <button className="icon" aria-label={'Edit ' + m.title} onClick={() => open('module', m)}><Pencil size={15}/></button>
          </div>
        })}
        {!filtered.length && <div className="empty">
          <p>{degree.modules.length ? 'No modules match this filter.' : 'Add completed, current and future modules to track credits and prerequisites.'}</p>
          {!degree.modules.length && <button className="text-link" onClick={() => open('module')}><Plus size={15}/>Add first module</button>}
        </div>}
      </section>

      <section className="panel">
        <div className="panel-head"><h2>Graduation requirements</h2></div>
        <p className="hint">Track non-credit milestones such as placements, theses, community service or language checks.</p>
        <form className="req-add" onSubmit={addRequirement}>
          <input value={reqTitle} onChange={e => setReqTitle(e.target.value)} placeholder="e.g. Industry placement" aria-label="New graduation requirement"/>
          <button className="outline" disabled={!reqTitle.trim()}><Plus size={15}/>Add</button>
        </form>
        {degree.requirements.map(r => <div key={r.id} className="req-row">
          <label className="checkbox">
            <input type="checkbox" checked={r.done} onChange={() => toggleRequirement(r.id)}/>
            <span className={r.done ? 'done-text' : ''}>{r.title}</span>
          </label>
          <button className="icon" aria-label={'Delete ' + r.title} onClick={() => deleteRequirement(r.id)}><Trash2 size={14}/></button>
        </div>)}
        {!degree.requirements.length && <p className="muted">No requirements added yet.</p>}
      </section>
    </div>
  </div>
}
