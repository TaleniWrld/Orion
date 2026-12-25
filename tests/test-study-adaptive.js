import assert from 'node:assert/strict'
import test from 'node:test'
import { demoData } from '../src/demo.js'
import { parseBackup } from '../src/portability.js'
import { editTopics, setTopicMastery } from '../src/semester-tools.js'
import { buildPlan, studyStats, toggleSession } from '../src/study-plan.js'

test('missed study sessions roll into today until completed', () => {
  const now = new Date('2026-09-01T09:00:00')
  const demo = demoData(now)
  const plan = buildPlan(demo, now)
  assert.ok(plan.moved >= 1 || plan.waiting >= 1)
  const moved = plan.sessions.find(s => s.missedOn)
  assert.ok(moved, 'Expected demo missed session to be rescheduled')
  const patch = toggleSession(demo, moved, now)
  const after = buildPlan({ ...demo, ...patch }, now)
  assert.equal(after.moved, 0)
})

test('mastery ratings steer planner priority and prune when topics are deleted', () => {
  const now = new Date('2026-09-01T09:00:00')
  const ch = { id: 'c1', title: 'Ch', topics: ['Easy', 'Hard'], studied: [], done: false }
  const rated = setTopicMastery(setTopicMastery(ch, 'Easy', 5), 'Hard', 1)
  assert.deepEqual(rated.mastery, { Easy: 5, Hard: 1 })
  const pruned = editTopics({ ...rated, topics: ['Easy'] }, rated)
  assert.deepEqual(pruned.mastery, { Easy: 5 })
  const cleared = setTopicMastery(pruned, 'Easy', 0)
  assert.equal(cleared.mastery, undefined)

  const plan = buildPlan({
    courses: [{ id: 'c', name: 'Math', shortName: 'Math', code: '', color: 'blue', rule: 'weighted', notes: '', threshold: 40, goal: 60, examMin: 0, caWeight: 50, chapters: [rated] }],
    entries: [], contacts: [], activeId: 'c', term: 'T1', program: 'P', school: 'S',
    studyPrefs: { dailyMinutes: [60, 60, 60, 60, 60, 60, 60], sessionMinutes: 30, goalMinutes: 30 },
  }, now)
  assert.equal(plan.sessions[0].topic, 'Hard')
})

test('studyStats calculates current streak, longest streak and heatmap cells', () => {
  const now = new Date('2026-09-10T10:00:00')
  const data = {
    studyPrefs: { dailyMinutes: [60, 60, 60, 60, 60, 60, 60], sessionMinutes: 30, goalMinutes: 30 },
    studyHistory: [
      { id: '1', date: '2026-09-10', completedOn: '2026-09-10', courseId: 'c', chapterId: '', topic: '', entryId: 'e', kind: 'prepare', minutes: 30, updatedTopic: false },
      { id: '2', date: '2026-09-09', completedOn: '2026-09-09', courseId: 'c', chapterId: '', topic: '', entryId: 'e', kind: 'prepare', minutes: 45, updatedTopic: false },
      { id: '3', date: '2026-09-08', completedOn: '2026-09-08', courseId: 'c', chapterId: '', topic: '', entryId: 'e', kind: 'prepare', minutes: 15, updatedTopic: false },
      { id: '4', date: '2026-09-01', completedOn: '2026-09-01', courseId: 'c', chapterId: '', topic: '', entryId: 'e', kind: 'prepare', minutes: 30, updatedTopic: false },
      { id: '5', date: '2026-09-02', completedOn: '2026-09-02', courseId: 'c', chapterId: '', topic: '', entryId: 'e', kind: 'prepare', minutes: 30, updatedTopic: false },
      { id: '6', date: '2026-09-03', completedOn: '2026-09-03', courseId: 'c', chapterId: '', topic: '', entryId: 'e', kind: 'prepare', minutes: 30, updatedTopic: false },
    ],
  }
  const stats = studyStats(data, now, 112)
  assert.equal(stats.streak, 2)
  assert.equal(stats.longest, 3)
  assert.equal(stats.goalMetToday, true)
  assert.equal(stats.days.length, 112)
})

test('timed past paper attempts validate inside backups', () => {
  const demo = demoData(new Date('2026-09-01T10:00:00'))
  assert.doesNotThrow(() => parseBackup(JSON.stringify(demo)))
  assert.throws(() => parseBackup(JSON.stringify({
    ...demo,
    attempts: [{ ...demo.attempts[0], usedMinutes: -5 }],
  })))
})
