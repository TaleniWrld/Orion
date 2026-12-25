import { test } from 'node:test'
import assert from 'node:assert/strict'
import { demoData } from '../src/demo.js'
import { withoutCourse } from '../src/semester.js'
import { parseBackup } from '../src/portability.js'
import { archiveReport } from '../src/academics.js'

test('removing a course keeps unrelated courses and prior grades intact',()=>{
  const data=demoData()
  const active=data.activeId
  const snapshot=structuredClone(data)
  const result=withoutCourse(data,'stat')
  assert.equal(result.activeId,active)
  assert.equal(result.courses.length,data.courses.length-1)
  for (const key of ['entries','contacts','classes','cards','attempts']) {
    assert.deepEqual(result[key],data[key].filter(row=>row.courseId!=='stat'))
  }
  assert.deepEqual(archiveReport(result,data.archivedTerms[0]).average,archiveReport(data,data.archivedTerms[0]).average)
  assert.deepEqual(data,snapshot)
  assert.deepEqual(parseBackup(JSON.stringify(result)),result)
})
test('removing the active course drops all linked data and selects a course in the current term',()=>{
  const data=demoData()
  data.contacts=[{id:'x',courseId:'math'}]
  data.resources=[{id:'y',courseId:'math'}]
  data.studyHistory=[{id:'z',courseId:'math'}]
  const next=withoutCourse(data,'math')
  assert.equal(next.activeId,'stat')
  for(const key of ['entries','contacts','classes','cards','attempts','resources','studyHistory']){
    assert.ok(next[key].every(row=>row.courseId!=='math'),key)
  }
  assert.deepEqual(parseBackup(JSON.stringify(next)),next)
})
test('deleting the only course produces an empty, restorable workspace',()=>{
  let data=demoData()
  for(const id of ['old','code','stat','math'])data=withoutCourse(data,id)
  assert.equal(data.activeId,null)
  assert.equal(data.courses.length,0)
  assert.deepEqual(parseBackup(JSON.stringify(data)),data)
  assert.throws(()=>withoutCourse(data,'missing'),/no longer exists/)
})
test('when only archived courses remain, one term becomes active and keeps its marks',()=>{
  let data=demoData()
  const old=data.archivedTerms[0]
  for(const id of ['stat','code','math'])data=withoutCourse(data,id)
  assert.equal(data.activeId,'old')
  assert.equal(data.studyTerm,old)
  assert.deepEqual(data.archivedTerms,[])
  assert.equal(archiveReport(data,old).graded,1)
  assert.deepEqual(parseBackup(JSON.stringify(data)),data)
})
