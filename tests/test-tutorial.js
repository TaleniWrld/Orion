import test from 'node:test'
import assert from 'node:assert/strict'
import {courses, entries, personalWorkspace} from '../src/semester.js'
import {parseBackup} from '../src/portability.js'
import {semesterReport} from '../src/semester-tools.js'
import {buildPlan} from '../src/study-plan.js'
import {cleanAcademics} from '../src/academics.js'

const fixture = () => structuredClone({
  courses, entries, activeId:'calc', contacts:[], term:'Spring', program:'Science', school:'Example'
})

test('a pristine tutorial becomes an empty workspace that can be saved and restored',()=>{
  const clean=personalWorkspace(fixture())
  assert.deepEqual(clean.courses,[])
  assert.deepEqual(clean.entries,[])
  assert.equal(clean.activeId,null)
  assert.equal(semesterReport(clean).term,'Spring')
  assert.deepEqual(buildPlan(clean).sessions,[])
  assert.deepEqual(parseBackup(JSON.stringify(cleanAcademics({...clean,archivedTerms:[]}))),{...clean,archivedTerms:[]})
})
test('a real course called Calculus II survives the old example being removed',()=>{
  const data=fixture()
  data.courses.push({...courses[0],id:'real',term:'Autumn'})
  data.entries.push({...entries[0],courseId:'real',id:'new',score:65})
  const result=personalWorkspace(data)
  assert.equal(result.activeId,'real')
  assert.equal(result.studyTerm,'Autumn')
  assert.equal(result.entries.length,1)
  assert.equal(result.entries[0].score,65)
  assert.equal(result.courses.length,1)
})
test('marks, progress and attached student work keep an edited starter course',()=>{
  for(const edit of [
    d=>d.entries[0].score=0,
    d=>d.courses[0].chapters[0].done=true,
    d=>d.resources=[{courseId:'calc'}],
    d=>d.classes=[{courseId:'calc'}],
    d=>d.courses[0].example=false
  ]){
    const data=fixture()
    edit(data)
    const kept=personalWorkspace(data)
    assert.equal(kept.courses[0].example,false)
    assert.deepEqual(kept.entries,data.entries)
    assert.equal(personalWorkspace(kept),kept)
  }
})
