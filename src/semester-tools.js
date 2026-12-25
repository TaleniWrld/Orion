import { calculate } from './grades.js'

export function progress(chapter) {
  const studied = chapter.studied ?? (chapter.done ? chapter.topics : [])
  return { total: chapter.topics.length, count: chapter.topics.filter(t => studied.includes(t)).length, studied }
}

export function topicProgress(course) {
  return course.chapters.map(progress).reduce((acc, part) =>
    ({ total: acc.total + part.total, count: acc.count + part.count }), { total: 0, count: 0 })
}

export function editTopics(chapter, previous) {
  const topics = [...new Set(chapter.topics.map(t => t.trim()).filter(Boolean))]
  const before = previous ? progress(previous).studied : []
  const studied = topics.filter(t => before.includes(t))
  const prevMastery = previous?.mastery
  let mastery
  if (prevMastery) {
    const entries = topics.filter(t => Object.hasOwn(prevMastery, t)).map(t => [t, prevMastery[t]])
    if (entries.length) mastery = Object.fromEntries(entries)
  }
  const next = { ...chapter, topics, studied, done: topics.length ? studied.length === topics.length : chapter.done }
  if (mastery) next.mastery = mastery
  else delete next.mastery
  return next
}

export function setTopicMastery(chapter, topic, level) {
  const mastery = { ...(chapter.mastery ?? {}) }
  if (!level) delete mastery[topic]
  else mastery[topic] = level
  const next = { ...chapter }
  if (Object.keys(mastery).length) next.mastery = mastery
  else delete next.mastery
  return next
}

export function toggleStudy(chapter, topic) {
  const before = progress(chapter).studied
  if (topic === undefined) return { ...chapter, done: !chapter.done, studied: chapter.done ? [] : chapter.topics.slice() }
  const studied = before.includes(topic) ? before.filter(t => t !== topic) : [...before, topic]
  return { ...chapter, studied, done: chapter.topics.every(t => studied.includes(t)) }
}

export function termOptions(data, all=false) {
  return [...new Set(data.courses.map(course => course.term || data.term))].filter(t=>all||!data.archivedTerms?.includes(t))
}

export function activeTerm(data) {
  const options = termOptions(data)
  return [data.studyTerm, data.term, ...options].find(term => options.includes(term)) ?? data.term
}

export function semesterReport(data, now = new Date()) {
  const term = activeTerm(data)
  let courses = data.courses.filter(course => (course.term || data.term) === term)
  if (courses.length > 1) courses = courses.filter(c => c.id !== 'calc'||c.example===false)
  const entries = data.entries.filter(entry => courses.some(course => course.id === entry.courseId))
  const upcoming = entries.filter(e => e.date && e.score === null && !e.missed &&
    new Date(e.date + 'T' + (e.time || '23:59') + ':59') >= now)
    .sort((a, b) => (a.date + (a.time || '23:59')).localeCompare(b.date + (b.time || '23:59')))
  const pending = entries.filter(e => e.score === null && !e.missed && !e.date)
  const rows = courses.map(course => {
    const grades = calculate(course, entries)
    const topics = topicProgress(course)
    const next = upcoming.find(e => e.courseId === course.id)
    let status = 'Awaiting marks'
    if (grades.disqualified) status = 'Exam blocked'
    else if (grades.needed === null) status = 'CA out of reach'
    else if (grades.current != null && grades.current < course.threshold) status = 'Below target'
    else if (grades.qualified) status = 'CA secured'
    else if (grades.current !== null) status = 'On track'
    const exam = entries.find(e => e.courseId === course.id && e.type === 'Exam')
    if (!grades.disqualified && exam && (exam.missed || (exam.score !== null && exam.score * 100 / exam.total < course.examMin))) {
      status = 'Exam below minimum'
    } else if (grades.qualified && grades.final !== null) {
      status = grades.final < course.goal ? 'Below final goal' : 'Goal reached'
    }
    const risk = !['Awaiting marks', 'CA secured', 'On track', 'Goal reached'].includes(status)
    return { course, topics, next, grades, status, risk }
  })
  const scored = rows.filter(r => r.grades.current !== null)
  const average = scored.length ? scored.reduce((sum, r) => sum + r.grades.current, 0) / scored.length : null
  return { term, rows, upcoming, pending, average, risk: rows.filter(r => r.risk).length,
    total: rows.reduce((n, r) => n + r.topics.total, 0), studied: rows.reduce((n, r) => n + r.topics.count, 0) }
}
