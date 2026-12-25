import { calculate } from './grades.js'
import { progress, semesterReport, toggleStudy } from './semester-tools.js'

// Date.getDay() indexes Sunday first. Daily minutes are limits, not quotas.
export const defaultStudyPrefs = { dailyMinutes: [0, 60, 60, 60, 60, 60, 90], sessionMinutes: 30, goalMinutes: 30 }
export const masteryLabels = ['Unrated', 'Unfamiliar', 'Learning', 'Familiar', 'Confident', 'Mastered']

export const dayKey = date => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'),
  String(date.getDate()).padStart(2, '0')].join('-')
const distance = (a, b) => (Date.parse(a) - Date.parse(b)) / 86400000
const text = value => typeof value === 'string'
const validMinutes = n => Number.isInteger(n) && n >= 0 && n <= 1440
const validDate = value => text(value) && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value
const format = n => Number(n.toFixed(1))
const workTypes = ['Assignment', 'Project', 'Other']
const duration = (list, match = () => true) => list.reduce((sum, s) => sum + (match(s) ? s.minutes : 0), 0)

export function validateStudyPlan(data) {
  const prefs = data.studyPrefs
  if (prefs !== undefined && (!Array.isArray(prefs?.dailyMinutes) || prefs.dailyMinutes.length !== 7 ||
    !prefs.dailyMinutes.every(validMinutes) || !validMinutes(prefs.sessionMinutes) || prefs.sessionMinutes < 5 ||
    (prefs.goalMinutes !== undefined && (!validMinutes(prefs.goalMinutes) || prefs.goalMinutes < 5)))) {
    throw new Error('Check the daily study limits, goal and session length.')
  }
  for (const { mastery } of (data.courses ?? []).flatMap(c => c.chapters ?? [])) {
    if (mastery !== undefined && (!mastery || typeof mastery !== 'object' || Array.isArray(mastery) ||
      Object.values(mastery).some(n => !Number.isInteger(n) || n < 1 || n > 5))) {
      throw new Error('Invalid topic mastery rating.')
    }
  }
  for (const field of ['studyHistory', 'studyQueue']) {
    if (data[field] === undefined) continue
    if (!Array.isArray(data[field])) throw new Error('Invalid study sessions.')
    const ids = new Set()
    for (const s of data[field]) {
      if (!text(s?.id) || !s.id || ids.has(s.id) || !text(s.courseId) || !validDate(s.date) ||
        ![s.topic, s.chapterId, s.entryId].every(text) || !['learn', 'review', 'prepare'].includes(s.kind) ||
        !validMinutes(s.minutes) || s.minutes < 1 || (s.completedOn !== undefined && !validDate(s.completedOn)) ||
        (s.missedOn !== undefined && (!validDate(s.missedOn) || s.missedOn > s.date)) ||
        (field === 'studyHistory' && typeof s.updatedTopic !== 'boolean')) {
        throw new Error('Invalid study session.')
      }
      ids.add(s.id)
    }
  }
}

// Sessions already checked off need to survive changes to the upcoming plan,
// but should disappear with the original course, assessment or topic.
export function pruneStudyHistory(data) {
  const courses = new Map(data.courses.map(c => [c.id, c]))
  const entries = new Map(data.entries.map(e => [e.id, e.courseId]))
  return (data.studyHistory ?? []).flatMap(session => {
    const course = courses.get(session.courseId)
    if (!course) return []
    const hasEntry = entries.get(session.entryId) === course.id
    if (session.kind === 'prepare') return hasEntry ? [session] : []
    const chapter = course.chapters.find(ch => ch.id === session.chapterId)
    if (!chapter || (session.topic ? !chapter.topics.includes(session.topic) : chapter.topics.length)) return []
    return [!session.entryId || hasEntry ? session : { ...session, entryId: '' }]
  })
}

function lessonsFor(course) {
  return course.chapters.flatMap((ch, index) => {
    const { studied } = progress(ch)
    return (ch.topics.length ? [...new Set(ch.topics)] : ['']).map(topic => ({
      chapterId: ch.id, number: index + 1, topic,
      name: topic || ch.title, studied: topic ? studied.includes(topic) : ch.done,
      mastery: Object.hasOwn(ch.mastery ?? {}, topic) ? ch.mastery[topic] : 0,
    }))
  })
}

function weightFor(entry, row, own) {
  if (entry.type === 'Exam') {
    const share = row.course.caWeight == null ? null : 100 - row.course.caWeight
    return { impact: share ?? 40, label: share == null ? '' : format(share) + '% of final mark' }
  }
  if (row.course.rule === 'weighted') return {
    impact: entry.weight, label: entry.weight ? format(entry.weight) + '% of CA' : '',
  }
  // Reuse the grade engine so ranked tests and shared tutorial weights are
  // evaluated against the student's marks, without hard-coding a rank.
  const possible = calculate(row.course, own.map(e => e.id === entry.id ? { ...e, score: e.total } : e))
  const points = Math.max(0, possible.banked - row.grades.banked)
  return { impact: points, label: format(points) > 0 ? 'up to ' + format(points) + ' CA points' : '' }
}

function prepareRow(row, report, data) {
  const { course, grades } = row
  const weak=new Set((data.attempts||[]).filter(a=>a.courseId===course.id).flatMap(a=>a.weak))
  const lessons = lessonsFor(course).map(l=>({...l,weak:weak.has(l.topic)}))
  const own = data.entries.filter(e => e.courseId === course.id)
  const deadlines = report.upcoming.filter(e => e.courseId === course.id)
    .map(entry => ({ entry, ...weightFor(entry, row, own) }))
  if (!lessons.length && !deadlines.length) {
    for (const entry of report.pending.filter(e => e.courseId === course.id)) {
      deadlines.push({ entry, ...weightFor(entry, row, own) })
    }
  }
  const difficulty = course.difficulty ?? 2
  const shortfall = grades.current == null ? 0 : Math.max(0, course.threshold - grades.current)
  const remaining = lessons.filter(lesson => !lesson.studied).length
  const backlog = lessons.length ? remaining / lessons.length : 0
  const need = 1 + Math.min(shortfall / 30, 1) + (shortfall ? 0.5 : 0)
    + (grades.current == null ? 0 : (100 - grades.current) / 250)
  const priority = [0, 0.8, 1, 1.35][difficulty] * need * (1 + backlog * 0.35)
  return { ...row, lessons, deadlines, difficulty, shortfall, remaining, priority, entries: own }
}

function activeDeadline(item, date, now, elapsed) {
  if (!item.entry.date) return { ...item, urgency: 0, days: Infinity }
  // When a time is listed, never suggest using minutes already past the event.
  const days = distance(item.entry.date, date)
  if (days < 0) return null
  const time = new Date(item.entry.date + 'T' + (item.entry.time || '23:59:59'))
  const left = Math.floor((time - now) / 60000) - elapsed
  if (left < 5) return null
  // A near deadline takes precedence, with extra time for high-impact work.
  const urgency = (1 + Math.min(item.impact / 50, 1.5)) * 8 / (days + 1)
  return { ...item, days, urgency, left }
}

function sameTopic(session, lesson) {
  return session.chapterId === lesson.chapterId && session.topic === lesson.topic
}

// Consolidate repeats of the same topic or assessment after several days away.
// Once moved, a task keeps its original missed date until it is completed.
const taskKey = s => JSON.stringify([s.courseId, s.chapterId, s.topic, s.chapterId ? '' : s.entryId])
function missedTasks(data, rows, history, start) {
  const tasks = new Map()
  for (const item of data.studyQueue ?? []) {
    const missedOn = item.missedOn ?? item.date
    if (missedOn >= start) continue
    const row = rows.find(r => r.course.id === item.courseId)
    if (!row || (row.grades.final != null && !row.deadlines.length)) continue
    if (item.entryId && !row.deadlines.some(d => d.entry.id === item.entryId)) continue
    const lesson = row.lessons.find(l => sameTopic(item, l))
    if (item.kind === 'prepare' ? !item.entryId : !lesson || (item.kind === 'learn' && lesson.studied)) continue
    const key = taskKey(item)
    if (history.some(s => taskKey(s) === key && (s.completedOn ?? s.date) >= missedOn)) continue
    if (!tasks.has(key) || tasks.get(key).missedOn > missedOn) tasks.set(key, { ...item, missedOn })
  }
  return tasks
}

// One pass per available block. Reduce the priority after allocating time so a
// single difficult course cannot consume every block in a multi-course week.
function nextFocus(row, date, now, elapsed, allocated, block, missed) {
  if (row.grades.final != null && !row.deadlines.length) return null
  const own = allocated.filter(s => s.courseId === row.course.id)
  const today = own.filter(s => s.date === date)
  const shared = row.priority / (1 + duration(today) / block + duration(own) / (block * 4))
  const due = row.deadlines.map(item => activeDeadline(item, date, now, elapsed)).filter(Boolean)
    .sort((a, b) => b.urgency - a.urgency)
  let best = null
  function consider(kind, lesson, deadline, factor) {
    const key = taskKey({ courseId: row.course.id, chapterId: lesson?.chapterId ?? '',
      topic: lesson?.topic ?? '', entryId: deadline?.entry.id ?? '' })
    const missedOn = missed.get(key)?.missedOn
    const score = shared * factor * (1 + (deadline?.urgency ?? 0)) + (missedOn ? 4 : 0)
    if (!best || score > best.score) best = { kind, lesson, deadline, score, row, missedOn }
  }

  for (const item of due) {
    if (!workTypes.includes(item.entry.type) && row.lessons.length) continue
    if (today.some(s => s.kind === 'prepare' && s.entryId === item.entry.id)) continue
    if (item.days > 7 && own.some(s => s.kind === 'prepare' && s.entryId === item.entry.id)) continue
    consider('prepare', null, item, 1.2)
  }

  for (const lesson of row.lessons) {
    const previous = own.filter(s => sameTopic(s, lesson))
    const last = previous.at(-1)
    // A covered topic can return for recall after a gap, never as new material.
    const review = lesson.studied || !!last
    if (last && distance(date, last.date) < 2) continue
    const deadline = due.find(({ entry }) => entry.chapterIds?.length
      ? entry.chapterIds.includes(lesson.chapterId)
      : !workTypes.includes(entry.type))
    const reviewFactor = (deadline?.days <= 2 ? 0.65 : 0.3) / (1 + previous.length)
    const masteryFactor = [1, 1.8, 1.4, 1, 0.65, 0.3][lesson.mastery]
    consider(review ? 'review' : 'learn', lesson, deadline, (review ? reviewFactor : 1) * (lesson.weak ? 1.9 : 1) * masteryFactor)
  }
  return best
}

function explain(focus) {
  const { row, deadline, lesson, kind } = focus
  const parts = []
  if (deadline) {
    const { entry, label } = deadline
    const day = entry.date ? new Date(entry.date + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : 'Confirm the date'
    parts.push([entry.title, day + (entry.time ? ' at ' + entry.time : ''), label].filter(Boolean).join(' · '))
  }
  if (lesson?.weak) parts.push('Weak area from a past paper')
  if (lesson?.mastery) parts.push('Rated ' + masteryLabels[lesson.mastery].toLowerCase())
  if (row.shortfall) parts.push('CA ' + format(row.grades.current) + '%, below ' + row.course.threshold + '%')
  else if (kind === 'review') parts.push('Recall this topic without your notes')
  else if (row.difficulty === 3) parts.push('Extra time for a difficult course')
  else if (!deadline && lesson) {
    const left = row.lessons.filter(l => l.chapterId === lesson.chapterId && !l.studied).length
    parts.push('Chapter ' + lesson.number + ' · ' + (lesson.topic ? left + (left === 1 ? ' topic left' : ' topics left') : 'Read and summarise this chapter'))
  }
  return parts.join('. ')
}

function makeSession(focus, date, minutes) {
  const { row, lesson, deadline, kind } = focus
  const courseId = row.course.id
  const chapterId = lesson?.chapterId ?? ''
  const topic = lesson?.topic ?? ''
  const entryId = deadline?.entry.id ?? ''
  const id = JSON.stringify([date, courseId, chapterId, topic, lesson ? '' : entryId])
  const title = kind === 'prepare' ? 'Prepare for ' + deadline.entry.title :
    (kind === 'review' ? 'Review ' : '') + lesson.name
  return { id, date, courseId, chapterId, topic, entryId, kind, minutes, title, reason: explain(focus), done: false,
    ...(focus.missedOn && { missedOn: focus.missedOn }) }
}

function completedToday(history, rows, date) {
  return history.filter(s => s.date === date).flatMap(session => {
    const row = rows.find(r => r.course.id === session.courseId)
    if (!row) return []
    const lesson = row.lessons.find(item => sameTopic(session, item))
    if (session.chapterId && !lesson) return []
    const entry = row.entries.find(e => e.id === session.entryId)
    if (!lesson && !entry) return []
    const title = lesson ? (session.kind === 'review' ? 'Review ' : '') + lesson.name : 'Prepare for ' + entry.title
    return [{ ...session, title, reason: '', done: true }]
  })
}

export function buildPlan(data, now = new Date()) {
  const report = semesterReport(data, now)
  const prefs = data.studyPrefs ?? defaultStudyPrefs
  const rows = report.rows.map(row => prepareRow(row, report, data))
  const history = pruneStudyHistory(data)
  const days = []
  const sessions = []
  const start = dayKey(now)
  const missed = missedTasks(data, rows, history, start)
  const yesterday = history.filter(s => distance(start, s.date) === 1)
  const recent = [...yesterday]
  for (let i = 0; i < 7; i++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)
    const date = dayKey(day)
    const budget = prefs.dailyMinutes[day.getDay()]
    const list = completedToday(history, rows, date)
    const completed = duration(list)
    recent.push(...list)
    let left = budget - completed
    while (left >= 5) {
      const limit = i ? 1440 : Math.floor((new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1) - now) / 60000)
      const elapsed = budget - completed - left
      const available = Math.min(limit - elapsed, left, prefs.sessionMinutes)
      if (available < 5) break
      const focus = rows.map(row => nextFocus(row, date, i ? day : now, elapsed, recent, prefs.sessionMinutes, missed))
        .filter(Boolean).sort((a, b) => b.score - a.score)[0]
      if (!focus) break
      const minutes = Math.min(available, focus.deadline?.left ?? available)
      const session = makeSession(focus, date, minutes)
      missed.delete(taskKey(session))
      list.push(session)
      recent.push(session)
      left -= minutes
    }
    sessions.push(...list)
    days.push({ date, sessions: list, budget, completed, planned: duration(list) })
  }
  const inactive = new Set(data.courses.filter(c => !rows.some(r => r.course.id === c.id)).map(c => c.id))
  const queue = [
    ...(data.studyQueue ?? []).filter(item => inactive.has(item.courseId)),
    ...missed.values(),
    ...sessions.filter(s => !s.done).map(({ title, reason, done, ...item }) => item),
  ]
  return {
    term: report.term, courses: rows.map(row => row.course), rows, prefs, days, sessions,
    queue, waiting: missed.size, moved: sessions.filter(s => s.missedOn).length,
    completed: duration(sessions, s => s.done), planned: duration(sessions),
    budget: days.reduce((sum, day) => sum + day.budget, 0),
  }
}

// Return a regular dashboard patch. Undo only a topic tick made by this action.
export function toggleSession(data, session, now = new Date()) {
  const { id, date, courseId, chapterId, topic, entryId, kind, minutes } = session
  const history = data.studyHistory ?? []
  const record = history.find(s => s.id === id)
  let updatedTopic = false
  const courses = data.courses.map(course => {
    if (course.id !== courseId || kind !== 'learn' || (record && !record.updatedTopic)) return course
    const chapters = course.chapters.map(chapter => {
      if (chapter.id !== chapterId || (topic && !chapter.topics.includes(topic))) return chapter
      const studied = topic ? progress(chapter).studied.includes(topic) : chapter.done
      if (studied !== !!record) return chapter
      updatedTopic = true
      return toggleStudy(chapter, topic || undefined)
    })
    return { ...course, chapters }
  })
  const studyHistory = record ? history.filter(s => s.id !== id) :
    [...history, { id, date, courseId, chapterId, topic, entryId, kind, minutes, updatedTopic, completedOn: dayKey(now) }]
  return { courses, studyHistory }
}

const shiftDay = (date, delta) => {
  const d = new Date(date + 'T12:00:00')
  d.setDate(d.getDate() + delta)
  return dayKey(d)
}

export function studyStats(data, now = new Date(), heatmapDays = 112) {
  const today = dayKey(now)
  const goal = data.studyPrefs?.goalMinutes ?? defaultStudyPrefs.goalMinutes
  const byDay = new Map()
  const countByDay = new Map()
  for (const s of data.studyHistory ?? []) {
    const key = s.completedOn ?? s.date
    byDay.set(key, (byDay.get(key) ?? 0) + s.minutes)
    countByDay.set(key, (countByDay.get(key) ?? 0) + 1)
  }
  const todayMinutes = byDay.get(today) ?? 0
  const goalMetToday = todayMinutes >= goal
  let streak = 0
  let cursor = goalMetToday ? today : shiftDay(today, -1)
  while ((byDay.get(cursor) ?? 0) >= goal) {
    streak++
    cursor = shiftDay(cursor, -1)
  }
  const metDays = [...byDay.entries()].filter(([, mins]) => mins >= goal).map(([d]) => d).sort()
  let longest = 0, run = 0, prev = null
  for (const d of metDays) {
    run = prev && distance(d, prev) === 1 ? run + 1 : 1
    if (run > longest) longest = run
    prev = d
  }
  // Align start to Monday so each column in the heatmap represents Mon–Sun.
  const endDow = (now.getDay() + 6) % 7
  const weeks = Math.max(1, Math.ceil(heatmapDays / 7))
  const start = shiftDay(today, -(weeks - 1) * 7 - endDow)
  const days = []
  let activeLast30 = 0
  let minutesLast30 = 0
  const monthAgo = shiftDay(today, -29)
  for (let i = 0; i < weeks * 7; i++) {
    const date = shiftDay(start, i)
    const minutes = byDay.get(date) ?? 0
    const sessions = countByDay.get(date) ?? 0
    const future = date > today
    const level = future || !minutes ? 0 : minutes < goal * 0.5 ? 1 : minutes < goal ? 2 : minutes < goal * 2 ? 3 : 4
    if (!future && date >= monthAgo && minutes > 0) {
      activeLast30++
      minutesLast30 += minutes
    }
    days.push({ date, minutes, sessions, future, level, goalMet: minutes >= goal })
  }
  return { today, goal, todayMinutes, goalMetToday, streak, longest, activeLast30, minutesLast30, weeks, days, byDay }
}
