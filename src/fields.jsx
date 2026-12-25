import React from 'react'
import { Templates } from './templates'
import { ruleLabels } from './progress'
import { types, maxEntries } from './model'
import { slots, optionalNumber } from './grades'

export const colors = ['violet', 'blue', 'green', 'orange', 'pink', 'indigo']
export const emptyCourse = {
  name: '', shortName: '', code: '', rule: 'weighted', color: 'blue', notes: '', term: '',
  threshold: 40, goal: 50, caWeight: 50, examMin: 0, chapters: [],
}
export const emptyEntry = {
  type: 'Assignment', title: '', date: '', time: '', endTime: '', notes: '', venue: '',
  missed: false, score: null, total: 100, weight: 0,
}
export const emptyContact = {
  name: '', email: '', phone: '', role: 'Lecturer', office: '', hours: '', lectures: '',
}
export function normalizeCourse(draft) {
  return {
    ...draft, name: draft.name.trim(), shortName: draft.shortName?.trim() || draft.name.trim(),
    code: draft.code.trim(), threshold: Number(draft.threshold), goal: Number(draft.goal),
    examMin: Number(draft.examMin), caWeight: optionalNumber(draft.caWeight),
  }
}

function fields(item, change) {
  return key => ({ value: item[key] ?? '', onChange: e => change({ ...item, [key]: e.target.value }) })
}

export function CourseFields({ item, change, review = false }) {
  const field = fields(item, change)
  const num = { type: 'number', min: 0, max: 100, step: 'any' }
  return <>
    <div className="form-grid">
      <label className="span">Course name<input required pattern=".*\S.*" {...field('name')} placeholder="e.g. Applied statistics"/></label>
      <label>Course code<input {...field('code')} placeholder="Optional"/></label>
      <label>Term<input {...field('term')} placeholder="Default term"/></label>
      {!review && <label className="span">Sidebar name<input {...field('shortName')} placeholder="Use the full name"/></label>}
      <label className="span">Study difficulty<select value={item.difficulty ?? 2} onChange={e => change({...item, difficulty:Number(e.target.value)})}>
        <option value={1}>Easy</option><option value={2}>Moderate</option><option value={3}>Challenging</option>
      </select></label>
      <label className="span">CA calculation<select {...field('rule')}>
        {Object.entries(ruleLabels).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
      </select></label>
      <label>Minimum CA (%)<input {...num} required {...field('threshold')}/></label>
      <label>Final mark goal (%)<input {...num} required {...field('goal')}/></label>
      <label>CA share of final (%)<input {...num} {...field('caWeight')} placeholder="Unknown"/></label>
      <label>Minimum exam (%)<input {...num} required {...field('examMin')}/></label>
    </div>
    <Templates item={item} change={change}/>
    {!review && <p className="hint">Use 100 for CA-only grading or leave the CA share blank if unknown. A zero exam minimum means no separate minimum is applied.</p>}
    <label>Course notes<textarea {...field('notes')} rows="2" placeholder="Attendance, deadlines and special rules"/></label>
    <div className="colors" aria-label="Course colour">{colors.map(color =>
      <button key={color} type="button" className={color} aria-label={color} aria-pressed={color === item.color} onClick={() => change({ ...item, color })}/>)}</div>
  </>
}

export function EntryFields({ item, change, course, others = [], review = false }) {
  const field = fields(item, change)
  const excluded = course.rule !== 'weighted' && !slots(course.rule)[item.type] && item.type !== 'Exam'
  const available = 100 - others.reduce((sum, row) => sum + (row.type === 'Exam' ? 0 : Number(row.weight)), 0)
  const weighted = course.rule === 'weighted' && item.type !== 'Exam'
  return <>
    <div className="form-grid">
      <label className="span">Title<input required pattern=".*\S.*" {...field('title')} placeholder="e.g. Group project"/></label>
      <label>Type<select {...field('type')}>{types.map(t => {
        const full = !review && others.filter(row => row.type === t).length >= maxEntries(course, t)
        return <option key={t} value={t} disabled={full}>{t}{full ? ' (all scheduled)' : ''}</option>
      })}</select></label>
      <label>Date<input type="date" min="0001-01-01" max="9999-12-31" {...field('date')}/></label>
      <label>Start time<input type="time" {...field('time')}/></label>
      <label>End time<input type="time" {...field('endTime')}/></label>
      <label className={weighted ? '' : 'span'}>Venue<input {...field('venue')} placeholder="Optional"/></label>
      {weighted && <label>CA weight (%)<input type="number" min="0" max="100" step="any" required {...field('weight')}/></label>}
    </div>
    {weighted && !review && <p className="hint">Up to {Number(available.toFixed(4))}% available. Use 0 for unweighted work.</p>}
    {excluded && <p className="hint">This type is for scheduling only under the selected CA rule. You can still record a mark.</p>}
    {course.chapters.length > 0 && <details className="coverage">
      <summary>Chapters covered <small>{item.chapterIds?.length || 'All'}</small></summary>
      <p className="hint">Link specific chapters to guide your study plan. Leave all unchecked for the whole course.</p>
      {course.chapters.map(ch => <label key={ch.id} className="checkbox"><input type="checkbox" checked={item.chapterIds?.includes(ch.id) ?? false}
        onChange={e => change({ ...item, chapterIds:e.target.checked ? [...(item.chapterIds || []), ch.id] : item.chapterIds.filter(id => id !== ch.id) })}/>{ch.title}</label>)}
    </details>}
    <label>Notes<textarea {...field('notes')} rows="2" placeholder="Topics, instructions or a reminder"/></label>
  </>
}

export function MarkFields({ item, change }) {
  const field = fields(item, change)
  return <>
    <div className="form-grid">
      <label>Mark<input type="number" step="any" min="0" max={item.total} disabled={item.missed} placeholder="Pending" {...field('score')}/></label>
      <label>Out of<input type="number" step="any" min="0.000001" required {...field('total')}/></label>
    </div>
    <label className="checkbox"><input type="checkbox" checked={item.missed} onChange={e => change({ ...item, missed: e.target.checked, score: null })}/>Missed, count as zero</label>
  </>
}

export function ContactFields({ item, change }) {
  const field = fields(item, change)
  return <div className="form-grid">
    <label>Name<input required pattern=".*\S.*" {...field('name')}/></label>
    <label>Role<input {...field('role')}/></label>
    <label>Email<input type="email" {...field('email')}/></label>
    <label>Phone<input type="tel" {...field('phone')}/></label>
    <label className="span">Office<input {...field('office')}/></label>
    <label className="span">Consultation hours<input {...field('hours')}/></label>
    <label className="span">Lectures<input {...field('lectures')}/></label>
  </div>
}

export function ChapterFields({ item, change }) {
  return <>
    <label>Chapter title<input required pattern=".*\S.*" value={item.title} onChange={e => change({ ...item, title: e.target.value })}/></label>
    <label>Topics, one per line<textarea rows="5" value={item.topics.join('\n')} onChange={e => change({ ...item, topics: e.target.value.split('\n') })}/></label>
  </>
}
