import test from 'node:test'
import assert from 'node:assert/strict'
import { courses, entries } from '../src/semester.js'
import { toggleStudy, topicProgress, editTopics, semesterReport } from '../src/semester-tools.js'
const course = { ...courses[0], id: 'real', name: 'Applied maths' }
const state = { courses: [...courses, course], term: 'Fall', entries: entries.map(e => ({ ...e, courseId: 'real' })) }

test('topic and chapter checkboxes agree and legacy progress survives edits', () => {
  const ch = { topics: ['A', 'B'], done: true }
  assert.deepEqual(toggleStudy(ch, 'B').studied, ['A'])
  const edits = editTopics({ ...ch, topics: [' B ', 'C','A','A'] }, ch)
  assert.equal(edits.done, false)
  assert.deepEqual(edits.studied, ['B','A'])
  assert.equal(toggleStudy(edits, 'C').done, true)
  assert.deepEqual(toggleStudy(ch).studied, [])
  assert.deepEqual(topicProgress({ chapters: [ch, edits] }), { count: 4, total: 5 })
})
test('term totals exclude the demo alongside real courses and empty grades from average', () => {
  const report = semesterReport(state, new Date('2026-09-21T17:25'))
  assert.equal(report.rows.length, 1)
  assert.equal(report.upcoming.length, 2)
  assert.equal(report.pending.length, 1)
  assert.equal(report.average, null)
  assert.equal(report.risk, 0)
  const graded = structuredClone(state)
  graded.courses.push({ ...course, id: 'x' }, { ...course, id: 'y', term: 'Other' })
  graded.entries[0].score = 25
  const next = semesterReport(graded, new Date('2026-09-21T17:35'))
  assert.equal(next.rows.length, 2)
  assert.equal(next.upcoming.length, 1)
  assert.equal(next.average, 25)
  assert.equal(next.risk, 1)
  assert.equal(semesterReport({ ...graded, studyTerm: 'Other' }).rows[0].course.id, 'y')
})
