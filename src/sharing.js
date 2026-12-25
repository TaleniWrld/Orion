import { parseBackup } from './portability.js'

// A share file is an allowlist of teaching material. Never spread saved
// records into it, including nested chapters or assessment objects.
export function courseFile(data, id) {
  const course = data.courses.find(c => c.id === id)
  if (!course) throw Error('Choose a course to share.')
  const { name, code, rule, threshold, examMin, caWeight, chapters } = course
  const indexes = new Map(chapters.map((chapter, i) => [chapter.id, i]))
  const entries = data.entries.filter(e => e.courseId === id).map(e => ({
    title:e.title, type:e.type, date:e.date, time:e.time, endTime:e.endTime,
    venue:e.venue, weight:e.weight, total:e.total,
    coverage:(e.chapterIds || []).map(key => indexes.get(key)).filter(Number.isInteger),
  }))
  return JSON.stringify({
    format:'orion-course', version:1,
    course:{ name, code, rule, threshold, examMin, caWeight, term:course.term || data.term,
      chapters: chapters.map(({title, topics}) => ({title, topics})) },
    entries,
  }, null, 2)
}

export function readCourseFile(json) {
  let file
  try { file = JSON.parse(json) } catch { throw Error('Choose a valid Orion course file.') }
  if (!['orion-course','studyhall-course'].includes(file?.format) || file.version !== 1) {
    throw Error('Choose a shared .course.json file. Personal backups belong in Settings → Restore.')
  }
  if (!Array.isArray(file.course?.chapters) || !Array.isArray(file.entries)) throw Error('Incomplete course file.')
  const { name, code, rule, threshold, examMin, caWeight, term } = file.course
  const id = crypto.randomUUID()
  const chapters = file.course.chapters.map(ch => ({
    id:crypto.randomUUID(), title:ch?.title, topics:ch?.topics, done:false, studied:[],
  }))
  const course = {id, name, shortName:name, code, rule, threshold, examMin, caWeight, term, chapters,
    goal:50, notes:'', color:'blue'}
  const entries = file.entries.map(e => {
    if (!Array.isArray(e?.coverage) || !e.coverage.every(n => Number.isInteger(n) && chapters[n])) {
      throw Error('Invalid chapter coverage in the shared course.')
    }
    return {
      id:crypto.randomUUID(), courseId:id, title:e.title, type:e.type, date:e.date, time:e.time,
      endTime:e.endTime, venue:e.venue, weight:e.weight, total:e.total, notes:'', score:null,
      missed:false, chapterIds:[...new Set(e.coverage)].map(n => chapters[n].id),
    }
  })
  parseBackup(JSON.stringify({program:'', school:'', term, courses:[course], entries, contacts:[], activeId:id}))
  return {course, entries, contacts:[], evidence:[], suggestions:['your final grade goal (50%)']}
}
