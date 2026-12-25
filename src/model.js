import { createContext, useContext } from 'react'
import { courses, entries, personalWorkspace } from './semester'
import { slots } from './grades'
import { parseBackup } from './portability'

export const Store = createContext(null)
export const useDashboard = () => useContext(Store)
export const storeKey = 'studyhall:semester-v1'

const directory = import.meta.env.DEV
  ? import.meta.glob('./contacts.private.js', { eager: true, import: 'default' })
  : {}

const sampleContacts = directory['./contacts.private.js'] ?? []
export const tutorial = { courses:courses.map(c=>({...c,color:'blue'})), entries, contacts: sampleContacts, activeId: courses[0].id }
export const personalData = data => personalWorkspace(data, sampleContacts)

export function load() {
  const initial = {
    courses: [], entries: [], contacts: [],
    term: 'Semester 2, 2026', activeId: null,
    program: 'Data Science', school: 'University of Namibia',
  }
  try {
    const saved = localStorage.getItem(storeKey)
    return { data: saved ? personalData(parseBackup(saved)) : initial }
  } catch {
    return { data: initial, error: true }
  }
}

export const uid = () => crypto.randomUUID()
export function put(list, item) {
  return list.some(row => row.id === item.id)
    ? list.map(row => row.id === item.id ? item : row)
    : [...list, item]
}

export const marked = entry => entry.score !== null || entry.missed
export const scoreOf = entry => entry.missed ? 0 : entry.score === null ? null : 100 * entry.score / entry.total
export const percent = n => n == null ? '—' : Number(n.toFixed(1)) + '%'
export const types = ['Test', 'Tutorial', 'Assignment', 'Project', 'Quiz', 'Exam', 'Other']
export const todayString = (d = new Date()) => {
  const pad = n => String(n).padStart(2, '0')
  return [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-')
}
export const localDay = day => new Date(day + 'T12:00:00')
export const dayLabel = (date, options = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  date ? localDay(date).toLocaleDateString('en-GB', options) : 'Date pending'

export function schedule(items) {
  const today = todayString()
  const rank = item => !item.date ? 2 : item.date < today ? 1 : 0
  return items.slice().sort((a, b) => rank(a) - rank(b)
    || (a.date + a.time).localeCompare(b.date + b.time))
}

export function maxEntries(course, type) {
  return type === 'Exam' ? 1 : slots(course.rule)[type]?.[1] ?? Infinity
}

export const weighs = (course, entry) => entry.type !== 'Exam' &&
  (course.rule === 'weighted' ? entry.weight > 0 : !!slots(course.rule)[entry.type])

export function weights(course, entries) {
  const plans = {
    calculus: [['Best test', 40], ['2nd best test', 20], ['3rd best test', 10], ['Tutorials', 30]],
    programming: [['Best two tests', 70], ['Assignments', 30]],
    statistics: [['Tests', 50], ['Presentation', 30], ['Tutorial quizzes', 20]],
    learning: [['Tests', 60], ['Assignments', 40]],
  }
  if (plans[course.rule]) return plans[course.rule]
  const groups = {}
  let total = 0
  for (const entry of entries) {
    if (!weighs(course, entry)) continue
    groups[entry.type] = (groups[entry.type] ?? 0) + entry.weight
    total += entry.weight
  }
  if (total < 99.999999) groups.Unassigned = 100 - total
  return Object.entries(groups)
}

export function download(name, type, content) {
  const a = document.createElement('a')
  a.download = name
  a.href = URL.createObjectURL(new Blob([content], { type }))
  a.click()
  // Allow time for the Mac save panel to choose a download destination.
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
