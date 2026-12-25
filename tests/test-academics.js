import test from 'node:test'
import assert from 'node:assert/strict'
import {demoData} from '../src/demo.js'
import {archiveReport, classesOn, reviewCard, exams,cleanAcademics} from '../src/academics.js'
import {parseBackup} from '../src/portability.js'
import {termOptions} from '../src/semester-tools.js'
import {buildReminders} from '../src/reminders.js'
import {buildPlan} from '../src/study-plan.js'
import {proposeLinks,revise} from '../src/revision.js'
import {readCourseFile,courseFile} from '../src/sharing.js'
import {direction,fingerprint,endpoint} from '../src/sync.js'

const now=new Date('2026-12-23T10:00:00')
const fixture=()=>demoData(now)
const today='2026-12-23'
test('synthetic demo includes a closed semester and is safe to restore',()=>{
  const data=fixture()
  assert.deepEqual(parseBackup(JSON.stringify(data)),data)
  assert.deepEqual(termOptions(data),[data.term])
  assert.equal(archiveReport(data,data.archivedTerms[0]).graded,1)
  assert.equal(archiveReport(data,data.term).rows.length,3)
})
test('classes repeat by weekday, respect end dates and skip one meeting',()=>{
  const data=fixture()
  assert.equal(classesOn(data,today).length,3)
  data.classes[0].skip.push(today)
  assert.equal(classesOn(data,today,'math').length,0)
  assert.equal(classesOn(data,'2026-12-30','math').length,1)
  assert.equal(classesOn(data,'2027-02-03','math').length,0)
})
test('archive excludes classes, study sessions and alerts without deleting them',()=>{
  const data=fixture()
  data.archivedTerms=[data.term]
  assert.equal(classesOn(data,today).length,0)
  assert.equal(buildPlan(data,now).sessions.length,0)
  assert.equal(buildReminders(data,now.getTime()).length,0)
  data.archivedTerms=[]
  assert.ok(buildReminders(data,now.getTime()).length)
})
test('exam countdown respects weak topics, coverage and completion',()=>{
  const data=fixture()
  const math=exams(data,now).find(r=>r.course.id==='math')
  assert.equal(math.days,11)
  assert.equal(math.topics[0].topic,'Gradient vectors')
  math.entry.chapterIds=['math2']
  assert.equal(exams(data,now).find(r=>r.course.id==='math').left,3)
  math.entry.score=70
  assert.ok(!exams(data,now).some(r=>r.course.id==='math'))
})
test('spaced recall increases intervals and allows retrying the same day',()=>{
  const first=reviewCard(fixture().cards[0],'good',today)
  assert.equal(first.due,'2026-12-25')
  assert.equal(reviewCard(first,'easy',first.due).due,'2027-01-01')
  assert.equal(reviewCard(first,'again',today).due,today)
})
test('past papers affect study prioritisation but never enter the gradebook',()=>{
  const data=fixture()
  const before=archiveReport(data,data.term).average
  assert.ok(buildPlan(data,now).sessions.some(s=>s.reason.includes('Weak area')))
  data.attempts[0].score=0
  assert.equal(archiveReport(data,data.term).average,before)
})
test('reject malformed new data and prune rows for deleted courses',()=>{
  for(const key of ['attempts','cards','classes','templates']){
    assert.throws(()=>parseBackup(JSON.stringify({...fixture(),[key]:[{}]})))
  }
  const data=fixture()
  data.courses.shift()
  const clean=cleanAcademics(data)
  assert.equal(clean.cards.length+clean.attempts.length,0)
  assert.equal(clean.classes.length,2)
})
test('revised outline preserves earned marks, reminders, completed topics and personal coursework',()=>{
  const data=fixture(), old=data.entries[0]
  old.alertOffsets=[60]
  old.total=90
  old.notes='private'
  const incoming=readCourseFile(courseFile(data,'math'))
  incoming.entries[0].date=today
  incoming.entries[0].title='Midterm 1'
  incoming.entries[0].total=200
  incoming.entries.pop()
  incoming.course.chapters[0].topics.push('More practice')
  incoming.course.threshold=90
  const links=proposeLinks(incoming.entries,data.entries.filter(e=>e.courseId==='math'))
  const {patch,changes,retained}=revise(data,'math',incoming,links)
  assert.equal(patch.entries[0].score,old.score)
  assert.equal(patch.entries[0].total,90)
  assert.equal(patch.entries[0].date,today)
  assert.equal(patch.entries[0].notes,'private')
  assert.deepEqual(patch.entries[0].alertOffsets,[60])
  assert.equal(patch.courses[0].chapters[0].studied.length,3)
  assert.equal(patch.courses[0].chapters[0].done,false)
  assert.equal(patch.courses[0].threshold,40)
  assert.equal(revise(data,'math',incoming,links,true).patch.courses[0].threshold,90)
  assert.ok(changes.length>=3)
  assert.deepEqual(retained,['Final exam'])
  parseBackup(JSON.stringify({...data,...patch}))
})
test('sync rejects unsecured non-local hosts and requires conflict review',async()=>{
  assert.throws(()=>endpoint('http://example.org'))
  assert.throws(()=>endpoint('https://example.org/untrusted'))
  const data=fixture()
  const hash=await fingerprint(data)
  assert.equal(hash,await fingerprint({...data,activeId:'stat'}))
  const c={revision:'v1',hash}
  assert.equal(direction(c,hash,'v2'),'pull')
  assert.equal(direction(c,'new','v1'),'push')
  assert.equal(direction(c,'new','v2'),'conflict')
  assert.equal(direction({},hash,'"empty"'),'initialPush')
})


test('timetable export includes meeting days, skipped dates and room details',async()=>{
  const {calendarFile}=await import('../src/portability.js')
  const data=fixture()
  data.classes[0].skip=[today]
  const ics=calendarFile([],data.courses,undefined,data.classes)
  assert.match(ics,/RRULE:FREQ=WEEKLY;BYDAY=WE,FR;UNTIL=20270113T235900/)
  assert.match(ics,/EXDATE:20261223T080000/)
  assert.match(ics,/LOCATION:Hall B/)
})
