import { semesterReport, progress } from './semester-tools.js'

export const dayKey = d => [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
export function shift(day, n) {
  const date = new Date(day+'T12:00:00')
  date.setDate(date.getDate()+n)
  return dayKey(date)
}
export const daysBetween = (from,to) => Math.round((Date.parse(to)-Date.parse(from))/86400000)
export const weekday = day => (new Date(day+'T12:00:00').getDay()+6)%7
export const archived = (data,c) => data.archivedTerms?.includes(c.term || data.term)
export function classesOn(data, day, filter='') {
  return (data.classes || []).filter(r=> (!filter || filter===r.courseId) && r.from<=day && day<=r.until &&
    r.days.includes(weekday(day)) && !r.skip.includes(day) &&
    data.courses.some(c=>c.id===r.courseId && !archived(data,c)))
    .sort((a,b)=>a.start.localeCompare(b.start))
}
export function archiveReport(data, term) {
  const report = semesterReport({...data,archivedTerms:[],studyTerm:term})
  const finals = report.rows.map(r=>r.grades.final).filter(v=>v!==null)
  return {...report, final:finals.length ? finals.reduce((a,b)=>a+b,0)/finals.length : null, graded:finals.length}
}
export function exams(data, now=new Date()) {
  const report = semesterReport(data,now)
  const today = dayKey(now)
  return report.upcoming.filter(e=>e.type==='Exam').map(entry=>{
    const {course,grades} = report.rows.find(r=>r.course.id===entry.courseId)
    const chapters=course.chapters.filter(ch=>!entry.chapterIds?.length || entry.chapterIds.includes(ch.id))
    const lessons=chapters.flatMap(ch=>ch.topics.map(t=>({topic:t,studied:progress(ch).studied.includes(t)})))
    const weak=new Set((data.attempts||[]).filter(a=>a.courseId===course.id).flatMap(a=>a.weak))
    const topics=lessons.sort((a,b)=>Number(weak.has(b.topic))-Number(weak.has(a.topic)) || Number(a.studied)-Number(b.studied))
    const left=topics.filter(t=>!t.studied).length
    const days=daysBetween(today,entry.date)
    const remaining = Math.max(0,Math.ceil((new Date(entry.date+'T'+(entry.time||'23:59:59'))-now)/60000))
    const daily=Math.ceil(left/Math.max(1,days))
    return {entry,course,grades,days,remaining,left,daily,topics,weak,
      priority:(1+left/Math.max(1,topics.length)+Math.min(1,weak.size/3)+(grades.examNeeded||0)/100)/(1+days)}
  }).sort((a,b)=>b.priority-a.priority)
}

export function reviewCard(card, rating, today) {
  const gap = rating==='again' ? 0 : rating==='hard' ? Math.max(1,Math.ceil(card.gap*1.2)) :
    rating==='good' ? (card.gap ? Math.ceil(card.gap*2.3) : 2) : Math.max(4,Math.ceil(card.gap*3.5))
  return {...card, gap:Math.min(gap,365), due:shift(today,Math.min(gap,365)), reviews:card.reviews+1}
}

export function cleanAcademics(data) {
  const terms = new Set(data.courses.map(c=>c.term||data.term))
  const result={...data}
  if(data.archivedTerms) result.archivedTerms=data.archivedTerms.filter(t=>terms.has(t))
  if(terms.size && result.archivedTerms?.length===terms.size) result.archivedTerms=result.archivedTerms.filter(t=>t!==(data.courses[0].term||data.term))
  for(const key of ['classes','attempts','cards','studyQueue']) if(data[key]) result[key]=data[key].filter(row=>data.courses.some(c=>c.id===row.courseId))
  return result
}

const text = x => typeof x==='string'
const strings = a => Array.isArray(a) && a.every(text)
const date = x => text(x) && /^\d{4}-\d\d-\d\d$/.test(x) && Number.isFinite(Date.parse(x)) && new Date(x).toISOString().startsWith(x)
const time = x => text(x) && /^([01]\d|2[0-3]):[0-5]\d$/.test(x)
const natural = n=>Number.isSafeInteger(n)&&n>=0
const optionalMinutes = n => n === undefined || (Number.isFinite(n) && n >= 0 && n <= 1440)
export function validateAcademics(data) {
  if(data.archivedTerms!==undefined && !strings(data.archivedTerms)) throw Error('Invalid archive.')
  const validators={
    classes:r=>date(r.from)&&date(r.until)&&r.from<=r.until&&time(r.start)&&time(r.end)&&r.start<r.end&&
      text(r.kind)&&text(r.room)&&Array.isArray(r.days)&&r.days.length&&r.days.every(n=>natural(n)&&n<7)&&strings(r.skip)&&r.skip.every(date),
    cards:r=>text(r.topic)&&text(r.front)&&text(r.back)&&date(r.due)&&natural(r.gap)&&natural(r.reviews),
    attempts:r=>text(r.paper)&&date(r.date)&&Number.isFinite(r.score)&&Number.isFinite(r.total)&&r.score>=0&&r.total>0&&r.score<=r.total&&strings(r.weak)&&text(r.notes)&&
      (r.timed===undefined||typeof r.timed==='boolean')&&optionalMinutes(r.durationMinutes)&&optionalMinutes(r.usedMinutes),
    templates:r=>text(r.label)&&text(r.school)&&['weighted','calculus','programming','statistics','learning'].includes(r.rule)&&
      [r.threshold,r.goal,r.examMin,r.caWeight??0].every(n=>Number.isFinite(n)&&n>=0&&n<=100)
  }
  for(const [key,valid] of Object.entries(validators)){
    const rows=data[key]
    if(rows===undefined)continue
    const seen=new Set()
    if(!Array.isArray(rows))throw Error('Invalid '+key)
    for(const r of rows){
      if(!text(r?.id)||!r.id||seen.has(r.id)||(key!=='templates'&&!text(r.courseId))||!valid(r))throw Error('Invalid '+key+' record.')
      seen.add(r.id)
    }
  }
}
