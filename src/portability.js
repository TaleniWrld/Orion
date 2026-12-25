import { alarmLines, validateAlerts } from './reminders.js'
import { validateResources } from './resource-store.js'
import { validateStudyPlan } from './study-plan.js'
import { validateAcademics, shift, weekday } from './academics.js'
import { validateDegree } from './degree.js'
import { validateNotes } from './notes-data.js'
import { slots } from './grades.js'

const rules = ['calculus', 'statistics', 'programming', 'learning', 'weighted']
const colors = ['violet', 'blue', 'green', 'orange', 'pink', 'indigo']
const types = ['Test', 'Tutorial', 'Assignment', 'Project', 'Quiz', 'Exam', 'Other']
const text = value => typeof value === 'string'
const percentage = value => Number.isFinite(value) && value >= 0 && value <= 100
const time = value => text(value) && (value === '' || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value))

function date(value) {
  if (value === '') return true
  if (!text(value) || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(value + 'T00:00:00Z')
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(value)
}

function check(valid, message) {
  if (!valid) throw new Error(message)
}

function records(items, label, fields) {
  check(Array.isArray(items), `Expected a list of ${label} records.`)
  const ids = new Set()
  for (const item of items) {
    check(text(item?.id) && /^[\w-]+$/.test(item.id), `Invalid ${label} ID.`)
    check(!ids.has(item.id), `Duplicate ${label} ID.`)
    ids.add(item.id)
    for (const field of fields) {
      check(text(item[field]), `Invalid ${label} field “${field}”.`)
    }
  }
}

// Validate the entire backup before the caller replaces any saved data.
export function parseBackup(jsonString) {
  let state
  try {
    state = JSON.parse(jsonString)
  } catch {
    throw new Error('Choose a valid Orion JSON backup.')
  }
  check(text(state?.program) && text(state.school) && text(state.term), 'Missing study details.')
  const { courses, entries, contacts, activeId } = state
  records(courses, 'course', ['name', 'shortName', 'code', 'notes'])
  records(entries, 'entry', ['title', 'notes', 'venue'])
  records(contacts, 'contact', ['name', 'role', 'email', 'phone', 'office', 'hours', 'lectures'])

  const plans = new Map()
  for (const course of courses) {
    check((course.term === undefined || text(course.term)) && course.name.trim() && colors.includes(course.color) && rules.includes(course.rule),
      'Invalid course name, colour or grading rule.')
    check([course.threshold, course.goal, course.examMin].every(percentage) &&
      (course.caWeight === null || percentage(course.caWeight)), 'Invalid grading percentages.')
    check(course.difficulty === undefined || [1, 2, 3].includes(course.difficulty), 'Invalid course difficulty.')
    records(course.chapters, 'chapter', ['title'])
    for (const chapter of course.chapters) {
      check(chapter.studied === undefined || (Array.isArray(chapter.studied) && chapter.studied.every(text)), 'Invalid topic progress.')
      check(chapter.title.trim() && typeof chapter.done === 'boolean' &&
        Array.isArray(chapter.topics) && chapter.topics.every(text), 'Invalid chapter or topics.')
    }
    plans.set(course.id, {
      limits: { ...slots(course.rule), Exam: [0, 1] },
      counts: new Map(),
      weighted: course.rule === 'weighted',
      assigned: 0,
    })
  }
  check(courses.length ? plans.has(activeId) : activeId === null, 'The selected course is missing from this backup.')
  for (const contact of contacts) {
    check(contact.name.trim() && plans.has(contact.courseId), 'Missing contact name or course.')
  }
  for (const entry of entries) {
    const plan = plans.get(entry.courseId)
    check(plan, 'An entry refers to a missing course.')
    check(entry.chapterIds === undefined || (Array.isArray(entry.chapterIds) && entry.chapterIds.every(text)), 'Invalid coverage.')
    check(entry.title.trim() && types.includes(entry.type), 'Invalid entry title or type.')
    check(date(entry.date) && time(entry.time) && time(entry.endTime) &&
      (!entry.endTime || (entry.time && entry.endTime > entry.time)), 'Invalid entry date or time.')
    check(typeof entry.missed === 'boolean' && Number.isFinite(entry.total) && entry.total > 0 &&
      (entry.score === null || (Number.isFinite(entry.score) && entry.score >= 0 &&
        entry.score <= entry.total)), 'Invalid assessment mark or total.')
    check(percentage(entry.weight), 'Invalid assessment weight.')
    const count = (plan.counts.get(entry.type) ?? 0) + 1
    plan.counts.set(entry.type, count)
    const limit = plan.limits[entry.type]?.[1] ?? Infinity
    check(count <= limit, `The course allows at most ${limit} entries of type ${entry.type}.`)
    if (plan.weighted && entry.type !== 'Exam') {
      plan.assigned += entry.weight
      check(plan.assigned <= 100 + 1e-10, 'CA weights exceed 100% in a course.')
    }
  }
  check(state.studyTerm === undefined || text(state.studyTerm), 'Invalid semester.')
  validateAcademics(state)
  check(!courses.length || courses.some(c=>!state.archivedTerms?.includes(c.term||state.term)), 'Restore at least one active semester.')
  validateAlerts(state)
  validateResources(state)
  validateStudyPlan(state)
  validateDegree(state)
  validateNotes(state)
  check(state.autoBackup === undefined || typeof state.autoBackup === 'boolean', 'Invalid backup setting.')
  return state
}

export function serializeBackup(state) {
  return JSON.stringify(state, null, 2)
}

function escapeText(value) {
  return value.replace(/\\/g, '\\\\')
    .replace(/\r\n?|\n/g, '\\n')
    .replace(/[,;]/g, '\\$&')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
}

// iCalendar folds content lines at 75 octets including the continuation space.
// Iterate Unicode code points so a fold never bisects a UTF-8 character.
function fold(line) {
  let result = ''
  let size = 0
  for (const char of line) {
    const code = char.codePointAt(0)
    const bytes = code < 128 ? 1 : code < 2048 ? 2 : code < 65536 ? 3 : 4
    if (size + bytes > 75) {
      result += '\r\n '
      size = 1
    }
    result += char
    size += bytes
  }
  return result
}

/** Floating local times preserve the wall clock time in the course outline. */
export function calendarFile(entries, courses, alerts, classes=[]) {
  const byId = new Map(courses.map(course => [course.id, course]))
  const stamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '')
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Orion//Assessments//EN']
  for (const entry of entries) {
    if (!entry.date || !date(entry.date)) continue
    const course = byId.get(entry.courseId)
    const title = [course?.code || course?.name, entry.title].filter(Boolean).join(' · ')
    const day = entry.date.replaceAll('-', '')
    const at = value => day + 'T' + value.replace(':', '') + '00'
    lines.push('BEGIN:VEVENT', 'UID:' + escapeText(entry.id) + '@studyhall.local', 'DTSTAMP:' + stamp)
    if (entry.time && time(entry.time)) {
      lines.push('DTSTART:' + at(entry.time))
      if (entry.endTime > entry.time && time(entry.endTime)) lines.push('DTEND:' + at(entry.endTime))
    } else {
      lines.push('DTSTART;VALUE=DATE:' + day)
    }
    lines.push('SUMMARY:' + escapeText(title))
    if (entry.venue) lines.push('LOCATION:' + escapeText(entry.venue))
    if (entry.notes) lines.push('DESCRIPTION:' + escapeText(entry.notes))
    lines.push(...alarmLines(entry, alerts), 'END:VEVENT')
  }
  for (const row of classes) {
    const first = shift(row.from,Math.min(...row.days.map(day=>(day-weekday(row.from)+7)%7)))
    if(first>row.until)continue
    const c=byId.get(row.courseId)
    const at=(day,time)=>day.replaceAll('-','')+'T'+time.replace(':','')+'00'
    const days=row.days.map(n=>['MO','TU','WE','TH','FR','SA','SU'][n]).join(',')
    lines.push('BEGIN:VEVENT','UID:class-'+escapeText(row.id)+'@studyhall.local','DTSTAMP:'+stamp,
      'DTSTART:'+at(first,row.start),'DTEND:'+at(first,row.end),
      'RRULE:FREQ=WEEKLY;BYDAY='+days+';UNTIL='+at(row.until,'23:59'),
      'SUMMARY:'+escapeText((c?.name||'Class')+' · '+row.kind))
    if(row.room)lines.push('LOCATION:'+escapeText(row.room))
    for(const skip of row.skip)lines.push('EXDATE:'+at(skip,row.start))
    lines.push('END:VEVENT')
  }
  return [...lines, 'END:VCALENDAR', ''].map(fold).join('\r\n')
}
