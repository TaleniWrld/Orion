import {activeTerm, semesterReport} from './semester-tools.js'
import {archived, classesOn, dayKey, shift} from './academics.js'
import {defaultStudyPrefs} from './study-plan.js'

const number = n => Number(n.toFixed(1))
const percent = n => number(n)+'%'
const toMinutes = hhmm => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

export function markHistory(entries){
  const marks = entries.filter(e=>e.missed || e.score!=null && e.score!=='' && e.total>0)
    .map(entry=>({entry,score:entry.missed?0:100*entry.score/entry.total}))
  const dated = marks.filter(m=>m.entry.date).sort((a,b)=>
    (a.entry.date+(a.entry.time||'23:59')).localeCompare(b.entry.date+(b.entry.time||'23:59')))
  const undated = marks.filter(m=>!m.entry.date)
  const count = dated.length
  const average = count ? dated.reduce((s,m)=>s+m.score,0)/count : null
  const spread = count>1 ? Math.sqrt(dated.reduce((s,m)=>s+(m.score-average)**2,0)/count) : null
  const change = count>1 ? dated.at(-1).score-dated.at(-2).score : null
  return {dated,undated,average,spread,change}
}

// Keep hard eligibility rules separate from early warnings and personal goals.
function advice(row, history, entries, weakCount = 0){
  const {course,grades:g,next,topics}=row
  const exam = entries.find(e=>e.type==='Exam')
  const examMarked = exam && (exam.missed || exam.score!=null)
  const actions=[]
  let status = row.status
  let priority = 0
  if (g.disqualified){
    priority=3
    actions.push(['Two missed tests block exam admission under this grading rule. Verify the attendance records and ask your lecturer about a make-up test.','Lecturers'])
  } else if(g.needed===null){
    priority=3
    actions.push(['Even full marks on the remaining work would give '+percent(g.maximum)+' CA against a '+percent(course.threshold)+' requirement. Check missing marks and ask about reassessment.','Lecturers'])
  } else if(!g.qualified){
    if(g.current!==null && g.current<course.threshold) priority=2
    if(g.needed>=75 && !priority){
      priority=1
      status='High CA target'
    }
    actions.push(['Aim for at least '+percent(g.needed)+' on each remaining CA assessment to reach '+percent(course.threshold)+' CA.','Gradebook'])
  }
  if (row.status==='Exam below minimum'){
    priority=3
    actions.unshift(['The exam mark falls short of the '+percent(course.examMin)+' minimum. Check the result and ask about a supplementary exam.','Lecturers'])
  } else if (row.status==='Below final goal'){
    priority=2
    actions.push(['Your final mark was '+percent(g.final)+' against your '+percent(course.goal)+' goal. Rework the lowest-scoring assessment and record challenging topics.','Practice'])
  } else if (!examMarked && course.caWeight!=null && course.caWeight<100 && course.goal!=null && g.current!==null && priority<3){
    if (g.examNeeded===null){
      if(!priority) status='Review final goal'
      priority=Math.max(priority,1)
      actions.push(['At your current CA, even a full exam score falls short of the '+percent(course.goal)+' final goal. '+
        (g.complete?'Review your goal and the course requirements.':'Focus on raising CA before the exam.'),'Gradebook'])
    } else if (g.examNeeded>=80){
      if(!priority) status='High exam target'
      priority=Math.max(priority,1)
      actions.push(['At your current CA you need '+percent(g.examNeeded)+' on the exam for your '+percent(course.goal)+' goal and exam minimum. Try a timed paper and retest weak areas.','Practice'])
    }
  }
  if (g.final===null && priority<3 && history.change<=-15) {
    if(!priority) status='Recent drop'
    priority=Math.max(priority,1)
    actions.push(['Your latest dated result fell by '+number(-history.change)+' points. Compare the two assessments and redo the questions you missed.','Practice'])
  }
  if (weakCount > 0 && g.final===null && priority<3) {
    actions.push([weakCount+' topic'+(weakCount===1?'':'s')+' flagged on past papers. Target them with flashcards and a short review session.','Practice'])
  }
  if (g.assignedWeight<100 && priority<3) {
    actions.push([percent(100-g.assignedWeight)+' of CA weight is unassigned. Check your outline and add the remaining assessments.','Assessments'])
  }
  if (priority<3 && g.final===null) {
    if(next) actions.push(['Schedule a revision session before “'+next.title+'”. Start with the parts you found hardest.','Study planner'])
    else if (topics.count<topics.total) actions.push(['Review the '+(topics.total-topics.count)+' unstudied topic'+(topics.total-topics.count===1?'':'s')+' and update your progress.','Chapters'])
  }
  if (!actions.length) actions.push([g.final===null?'Verify outstanding marks and check your course weighting.':'Check your final result before confirming credits in your degree plan.','Gradebook'])
  return {priority,status,actions}
}

export function insightsReport(data, term=activeTerm(data), now=new Date()){
  // Archived semesters remain available for analysis without switching workspace.
  const report = semesterReport({...data,archivedTerms:[],studyTerm:term},now)
  const rows=report.rows.map(row=>{
    const entries=data.entries.filter(e=>e.courseId===row.course.id)
    const history=markHistory(entries)
    const weakCount=new Set((data.attempts||[]).filter(a=>a.courseId===row.course.id).flatMap(a=>a.weak)).size
    return {...row,history,weakCount,...advice(row,history,entries,weakCount)}
  }).sort((a,b)=>b.priority-a.priority)
  return {...report,rows,attention:rows.filter(r=>r.priority>0).length}
}

const effortMinutes = entry => {
  const base = ({ Exam: 240, Project: 180, Test: 120, Assignment: 90, Tutorial: 45, Quiz: 45, Other: 60 })[entry.type] ?? 60
  return entry.weight >= 25 ? Math.round(base * 1.35) : base
}

export function workloadForecast(data, now = new Date(), weeks = 6) {
  const today = dayKey(now)
  const activeCourses = new Map(data.courses.filter(c => !archived(data, c)).map(c => [c.id, c]))
  const prefs = data.studyPrefs ?? defaultStudyPrefs
  const upcoming = data.entries.filter(e =>
    activeCourses.has(e.courseId) && e.date && e.score === null && !e.missed)
  const result = []
  for (let w = 0; w < weeks; w++) {
    const start = shift(today, w * 7)
    const end = shift(start, 6)
    const entries = upcoming.filter(e => e.date >= start && e.date <= end)
      .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')))
    const exams = entries.filter(e => e.type === 'Exam')
    const major = entries.filter(e => ['Exam', 'Test', 'Project'].includes(e.type) || e.weight >= 20)
    let classMinutes = 0
    let budgetMinutes = 0
    for (let d = 0; d < 7; d++) {
      const date = shift(start, d)
      const dow = new Date(date + 'T12:00:00').getDay()
      budgetMinutes += prefs.dailyMinutes[dow] ?? 0
      for (const cls of classesOn(data, date)) {
        classMinutes += Math.max(0, toMinutes(cls.end) - toMinutes(cls.start))
      }
    }
    const estimatedStudyMinutes = entries.reduce((sum, e) => sum + effortMinutes(e), 0)
    const assessmentLoad = entries.reduce((sum, e) =>
      sum + (e.type === 'Exam' ? 4 : ['Test', 'Project'].includes(e.type) ? 2 : 1), 0)
    const loadScore = Math.round(assessmentLoad + classMinutes / 360)
    const ratio = budgetMinutes > 0 ? estimatedStudyMinutes / budgetMinutes : estimatedStudyMinutes > 0 ? 2 : 0
    let level = 'Light'
    if (exams.length >= 2 || (exams.length >= 1 && major.length >= 3) || loadScore >= 10 || (estimatedStudyMinutes > 0 && ratio >= 1.5)) {
      level = 'Peak'
    } else if (exams.length >= 1 || major.length >= 2 || loadScore >= 6 || (estimatedStudyMinutes > 0 && ratio >= 1.0)) {
      level = 'Heavy'
    } else if (entries.length >= 1 || classMinutes > 0) {
      level = 'Steady'
    }
    const parts = []
    if (exams.length) parts.push(exams.length + ' exam' + (exams.length === 1 ? '' : 's'))
    const other = entries.length - exams.length
    if (other) parts.push(other + ' assessment' + (other === 1 ? '' : 's'))
    if (estimatedStudyMinutes > budgetMinutes && budgetMinutes > 0) {
      parts.push('needs ~' + number((estimatedStudyMinutes - budgetMinutes) / 60) + 'h over budget')
    } else if (estimatedStudyMinutes > 0 && budgetMinutes === 0) {
      parts.push('no study time budgeted')
    }
    const note = level === 'Peak' || level === 'Heavy'
      ? (parts.join(', ') || 'High class load') + ' — start revision early.'
      : parts.join(', ') || (classMinutes ? number(classMinutes / 60) + 'h of classes' : 'Open week')
    result.push({
      index: w, start, end, entries, exams, major, classMinutes, budgetMinutes,
      estimatedStudyMinutes, loadScore, ratio: Number(ratio.toFixed(2)), level,
      warning: level === 'Heavy' || level === 'Peak', note,
    })
  }
  return result
}

export function practiceTrend(data, courseId = '') {
  const attempts = (data.attempts || [])
    .filter(a => !courseId || a.courseId === courseId)
    .map(a => ({ ...a, percent: (a.score * 100) / a.total }))
    .sort((a, b) => a.date.localeCompare(b.date))
  const timed = attempts.filter(a => a.timed)
  const avg = list => list.length ? list.reduce((s, a) => s + a.percent, 0) / list.length : null
  return {
    attempts,
    timedCount: timed.length,
    average: avg(attempts),
    timedAverage: avg(timed),
    best: attempts.length ? Math.max(...attempts.map(a => a.percent)) : null,
  }
}
