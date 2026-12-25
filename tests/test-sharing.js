import { test } from 'node:test'
import assert from 'node:assert/strict'
import { courses, entries } from '../src/semester.js'
import { courseFile, readCourseFile } from '../src/sharing.js'

const original = structuredClone({courses, entries, term:'2026', contacts:[{phone:'SECRET'}]})
Object.assign(original.courses[0], {goal:91, notes:'SECRET', extra:'SECRET', difficulty:3})
Object.assign(original.courses[0].chapters[0], {done:true, studied:['SECRET']})
Object.assign(original.entries[0], {score:79, missed:true, notes:'SECRET', alertOffsets:[20], chapterIds:['calc-2']})
original.entries.push({courseId:'other', title:'SECRET'})
const file = courseFile(original, 'calc')
test('share files contain one course and omit personal records, marks and identifiers', () => {
  assert.doesNotMatch(file, /SECRET|"(score|goal|missed|id|courseId|notes|studied|done|alertOffsets|difficulty)"/)
  assert.equal(JSON.parse(file).entries.length, entries.length)
})
test('independent imports preserve rules and chapter links with fresh IDs', () => {
  const first = readCourseFile(file)
  const second = readCourseFile(file)
  assert.notEqual(first.course.id, second.course.id)
  assert.equal(first.course.rule, 'calculus')
  assert.deepEqual(first.entries[0].chapterIds,[first.course.chapters[1].id])
  assert.deepEqual(first.course.chapters[1].topics, courses[0].chapters[1].topics)
  assert.equal(first.entries[0].score, null)
  assert.equal(first.course.chapters[0].done, false)
})
test('a modified file cannot supply marks, links to missing chapters or a backup', () => {
  const edited = JSON.parse(file)
  Object.assign(edited.entries[0], {score:12, missed:true})
  const entry = readCourseFile(JSON.stringify(edited)).entries[0]
  assert.equal(entry.score,null)
  assert.equal(entry.missed,false)
  edited.entries[0].coverage = [1000]
  assert.throws(() => readCourseFile(JSON.stringify(edited)), /coverage/)
  assert.throws(() => readCourseFile(JSON.stringify(original)), /backup/)
})

test('Orion reads older Studyhall shared courses with the same privacy rules',()=>{
  assert.equal(JSON.parse(file).format, 'orion-course')
  const old = readCourseFile(file.replace('orion-course','studyhall-course'))
  assert.equal(old.course.name,original.courses[0].name)
  assert.equal(old.entries[0].score,null)
})
