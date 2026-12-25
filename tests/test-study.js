import test from 'node:test'
import assert from 'node:assert/strict'
import { buildPlan, toggleSession, validateStudyPlan, pruneStudyHistory } from '../src/study-plan.js'

const mon = new Date(2027, 0, 4, 10, 0)
const chapter = (id, topics, extra) => ({ id, title: id, topics, done: false, ...extra })
const course = (id, extra) => ({
  id, name: id, rule: 'weighted', threshold: 40, goal: 50, caWeight: 50, examMin: 0,
  chapters: [chapter('first', ['Units', 'Scale']), chapter('second', ['Data', 'Charts'])],
  ...extra,
})
const assessment = (courseId, extra) => ({
  id: 'test-' + courseId, courseId, title: 'Test 1', date: '2027-01-05', type: 'Test',
  score: null, total: 100, weight: 50, missed: false, ...extra,
})
const state = (courses, entries = []) => ({ term: 'S1', courses, entries })
const mondayOnly = minutes => ({ sessionMinutes: 30, dailyMinutes: [0, minutes, 0, 0, 0, 0, 0] })

test('limits recommendations to the active semester, hiding the sample when a real course exists', () => {
  const data = state([course('calc'), course('real'), course('archived', { term: 'S2' })])
  assert.deepEqual(buildPlan(data, mon).courses.map(c => c.id), ['real'])
  assert.deepEqual(buildPlan({ ...data, studyTerm: 'S2' }, mon).courses.map(c => c.id), ['archived'])
  assert.equal(buildPlan(state([course('calc')]), mon).sessions[0].courseId, 'calc')
})

test('upcoming day, assessment weight and chapter coverage guide the first block', () => {
  const data = state([course('a'), course('b')], [
    assessment('a', { weight: 20 }),
    assessment('b', { weight: 70, chapterIds: ['second'] }),
  ])
  const [first] = buildPlan(data, mon).sessions
  assert.equal(first.courseId, 'b')
  assert.equal(first.chapterId, 'second')
  assert.match(first.reason, /70% of CA/)
  data.entries[1].date = '2027-01-15'
  assert.equal(buildPlan(data, mon).sessions[0].courseId, 'a')
})

test('unmarked ranked tests use their marginal CA points, not an assumed fixed test rank', () => {
  const data = state([course('a', { rule: 'calculus' })], [
    assessment('a', { score: 100 }),
    assessment('a', { id: 'ranked' }),
  ])
  assert.match(buildPlan(data, mon).sessions[0].reason, /up to 20 CA points/)
})

test('past, missed and marked deadlines never create study tasks', () => {
  const data = state([course('a', { chapters: [] })], [
    assessment('a', { date: '2027-01-03' }), assessment('a', { id: 'finished', score: 0 }),
    assessment('a', { id: 'missed', missed: true }), assessment('a', { id: 'morning', date: '2027-01-04', time: '09:00' }),
  ])
  assert.deepEqual(buildPlan(data, mon).sessions, [])
  data.entries.push(assessment('a', { id: 'soon', date: '2027-01-04', time: '10:13' }))
  const plan = buildPlan(data, mon)
  assert.equal(plan.sessions.length, 1)
  assert.equal(plan.sessions[0].minutes, 13)
})

test('low current CA or higher difficulty draws attention without starving other courses', () => {
  const courses = [course('regular'), course('hard', { difficulty: 3 })]
  const a = buildPlan(state(courses), mon)
  assert.equal(a.sessions[0].courseId, 'hard')
  assert.ok(a.sessions.some(s => s.courseId === 'regular'))
  const b = buildPlan(state(courses, [assessment('regular', { score: 15 })]), mon)
  assert.equal(b.sessions[0].courseId, 'regular')
  assert.match(b.sessions[0].reason, /15%, below 40%/)
})

test('remaining topics outrank studied topics, with spaced recall when caught up', () => {
  const c = course('a', { chapters: [
    chapter('old', ['Units'], { done: true }),
    chapter('new', ['Scale', 'Data'], { studied: ['Scale'] }),
  ] })
  const plan = buildPlan(state([c]), mon)
  assert.deepEqual(plan.sessions.filter(s => s.kind === 'learn').map(s => s.topic), ['Data'])
  assert.equal(plan.sessions[0].topic, 'Data')
  assert.ok(plan.sessions.some(s => s.kind === 'review'))
  const covered = buildPlan(state([course('b', { chapters: [chapter('done', ['Units'], { done: true })] })]), mon)
  assert.ok(covered.sessions.every(s => s.kind === 'review'))
  assert.deepEqual(covered.sessions.map(s => s.date), ['2027-01-04', '2027-01-06', '2027-01-08'])
})

test('daily budgets respect days off, short blocks and local date boundaries', () => {
  const data = state([course('a')])
  data.studyPrefs = mondayOnly(42)
  const plan = buildPlan(data, mon)
  assert.deepEqual(plan.sessions.map(s => s.minutes), [30, 12])
  assert.equal(plan.days[0].date, '2027-01-04')
  assert.equal(plan.days[6].date, '2027-01-10')
  assert.equal(plan.budget, 42)
  assert.equal(buildPlan(data, new Date(2027, 0, 4, 23, 50)).planned, 10)
  assert.equal(buildPlan({ ...data, studyPrefs: mondayOnly(4) }, mon).planned, 0)
})

test('session completion counts once, survives a JSON round trip and reverses only its own topic', () => {
  const data = state([course('a', { chapters: [chapter('chapter', ['A', 'B'], { studied: ['A'] })] })])
  data.studyPrefs = mondayOnly(30)
  const [session] = buildPlan(data, mon).sessions
  const done = JSON.parse(JSON.stringify({ ...data, ...toggleSession(data, session) }))
  assert.doesNotThrow(() => validateStudyPlan(done))
  assert.deepEqual(done.courses[0].chapters[0].studied, ['A', 'B'])
  assert.equal(done.courses[0].chapters[0].done, true)
  assert.equal(buildPlan(done, mon).completed, 30)
  assert.equal(buildPlan(done, mon).sessions.length, 1)
  const undone = toggleSession(done, session)
  assert.deepEqual(undone.courses[0].chapters[0].studied, ['A'])
  assert.equal(undone.courses[0].chapters[0].done, false)
  assert.deepEqual(undone.studyHistory, [])
  done.courses[0].chapters = []
  assert.equal(buildPlan(done, mon).completed, 0)
})

test('project work can be recommended without chapters or dates, and never creates a grade', () => {
  const data = state([course('a', { chapters: [] })], [assessment('a', { type: 'Project', title: 'Poster', date: '' })])
  const [session] = buildPlan(data, mon).sessions
  assert.equal(session.kind, 'prepare')
  assert.match(session.title, /Poster/)
  assert.match(session.reason, /Confirm the date/)
  const done = { ...data, ...toggleSession(data, session) }
  assert.equal(done.entries[0].score, null)
  assert.equal(buildPlan(done, mon).sessions.length, 1)
  done.entries = []
  assert.equal(buildPlan(done, mon).sessions.length, 0)
})

test('old data is valid and impossible study preferences or malformed history are rejected', () => {
  assert.doesNotThrow(() => validateStudyPlan({}))
  assert.throws(() => validateStudyPlan({ studyPrefs: mondayOnly(-10) }))
  assert.throws(() => validateStudyPlan({ studyPrefs: { ...mondayOnly(60), sessionMinutes: 0 } }))
  assert.throws(() => validateStudyPlan({ studyHistory: [null] }))
})

test('orphan session history is removed while a completed lesson survives deletion of its deadline', () => {
  const data = state([course('a')], [assessment('a')])
  const done = { ...data, ...toggleSession(data, buildPlan(data, mon).sessions[0]) }
  assert.equal(pruneStudyHistory(done)[0].entryId, 'test-a')
  done.entries = []
  assert.equal(pruneStudyHistory(done)[0].entryId, '')
  done.courses = []
  assert.deepEqual(pruneStudyHistory(done), [])
})

test('a course with its final mark already in gets no new sessions unless there is upcoming work', () => {
  const data = state([course('a', { caWeight: 100 })], [assessment('a', { weight: 100, score: 70 })])
  assert.equal(buildPlan(data, mon).planned, 0)
  data.entries.push(assessment('a', { id: 'future', weight: 0 }))
  assert.ok(buildPlan(data, mon).planned > 0)
})
