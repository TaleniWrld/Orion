import assert from 'node:assert/strict'
import test from 'node:test'
import { calculate, slots, optionalNumber } from '../src/grades.js'

test('saving a blank mark preserves pending status and an explicit zero counts', () => {
  for (const value of [null, undefined, '']) assert.equal(optionalNumber(value), null)
  for (const value of [0, '0']) assert.equal(optionalNumber(value), 0)
  assert.equal(optionalNumber('15.5'), 15.5)
})

const calculus = { id: 'math', rule: 'calculus', threshold: 40, goal: 50, caWeight: 50, examMin: 0 }
const weighted = { ...calculus, rule: 'weighted' }
const programming = { ...calculus, rule: 'programming' }
const statistics = { ...calculus, rule: 'statistics' }
const learning = { ...calculus, rule: 'learning', threshold: 50, examMin: 50, caWeight: null }
const entry = (type, score, options = {}) => ({ courseId: 'math', type, score, total: 100, ...options })
const marks = (type, ...scores) => scores.map(score => entry(type, score))

test('fixed rules define the required and optional assessment slots', () => {
  assert.deepEqual(slots('weighted'), {})
  assert.deepEqual(slots('calculus'), { Test: [3, 3], Tutorial: [1, Infinity] })
  assert.deepEqual(slots('statistics'), { Test: [2, 2], Quiz: [8, Infinity], Project: [1, 1] })
  assert.deepEqual(slots('programming'), { Test: [2, 3], Assignment: [2, 2] })
  assert.deepEqual(slots('learning'), { Test: [2, 2], Assignment: [2, 2] })
})

test('unplanned work stays available and a blank mark differs from a zero', () => {
  for (const course of [calculus, programming, statistics, learning, weighted]) {
    const result = calculate(course, [entry('Test', null)])
    assert.equal(result.current, null)
    assert.equal(result.banked, 0)
    assert.equal(result.maximum, 100)
    assert.equal(result.needed, course.threshold)
    assert.equal(result.examNeeded, course.examMin || null)
    assert.equal(result.complete, false)
    assert.equal(result.final, null)
  }
  const zero = calculate(calculus, marks('Test', 0))
  assert.equal(zero.current, 0)
  assert.equal(zero.gradedWeight, 40)
  assert.equal(zero.disqualified, false)
})

test('Calculus II targets account for a first test being overtaken by later marks', () => {
  const low = calculate(calculus, marks('Test', 20))
  assert.equal(low.current, 20)
  assert.equal(low.banked, 8)
  assert.equal(low.maximum, 92)
  assert.equal(low.needed, 42.3)
  const high = calculate(calculus, marks('Test', 80))
  assert.equal(high.banked, 32)
  assert.equal(high.maximum, 98)
  assert.equal(high.needed, 13.4)
})

test('planned tutorials split 30% equally, even with different mark totals', () => {
  const result = calculate(calculus, [
    ...marks('Test', 60, 40),
    entry('Tutorial', 9, { total: 10 }), entry('Tutorial', null),
    entry('Other', 100, { weight: 30 }),
  ])
  assert.equal(result.gradedWeight, 75)
  assert.equal(result.banked, 45.5)
  assert.equal(result.current, 45.5 * 100 / 75)
  assert.equal(result.maximum, 84.5)
  assert.equal(result.qualified, true)
  assert.equal(result.needed, 0)
  assert.equal(result.examNeeded, 39.4)
  assert.equal(result.complete, false)
})

test('final uses ranked percentages and an arithmetic mean of tutorial percentages', () => {
  const entries = [
    entry('Test', 6, { total: 10 }), entry('Test', 30), entry('Test', 45, { total: 50 }),
    entry('Tutorial', 50), entry('Tutorial', 4, { total: 5 }),
  ]
  const result = calculate(calculus, entries)
  assert.equal(result.current, 70.5)
  assert.equal(result.maximum, 70.5)
  assert.equal(result.complete, true)
  assert.equal(result.examNeeded, 29.5)
  assert.equal(result.final, null)
  assert.equal(calculate(calculus, [...entries.reverse(), entry('Exam', 65)]).final, 67.75)
})

test('two missed major tests block qualification even with enough points', () => {
  const entries = [entry('Test', 100), entry('Tutorial', 100)]
  const missed = entry('Test', null, { missed: true })
  const blocked = calculate(calculus, [...entries, missed, missed])
  assert.equal(blocked.banked, 70)
  assert.equal(blocked.disqualified, true)
  assert.equal(blocked.qualified, false)
  assert.equal(blocked.needed, null)
  assert.equal(blocked.examNeeded, null)
  assert.equal(calculate(calculus, [...entries, missed, entry('Test', 0)]).qualified, true)
})

test('unreachable CA and final goals have no required score', () => {
  const result = calculate({ ...calculus, goal: 70 }, marks('Test', 0, 0, 0))
  assert.equal(result.maximum, 30)
  assert.equal(result.needed, null)
  assert.equal(result.examNeeded, null)
})

test('a scheduled third Programming test can still improve fully weighted work', () => {
  const entries = [...marks('Test', 20, 40), ...marks('Assignment', 40, 40)]
  const two = calculate(programming, entries)
  assert.equal(two.current, 33)
  assert.equal(two.complete, true)
  assert.equal(two.needed, null)
  const three = calculate(programming, [...entries, entry('Test', null)])
  assert.equal(three.gradedWeight, 100)
  assert.equal(three.current, 33)
  assert.equal(three.complete, false)
  assert.equal(three.needed, 40)
  assert.equal(three.maximum, 61)
  assert.equal(calculate(programming, [...entries, entry('Test', 90)]).current, 57.5)
})

test('Statistics reserves eight quiz slots and accommodates additional quizzes', () => {
  const entries = [...marks('Test', 50, 60), entry('Project', 80), entry('Quiz', 100)]
  const first = calculate(statistics, entries)
  assert.equal(first.gradedWeight, 82.5)
  assert.equal(first.banked, 54)
  assert.equal(first.maximum, 71.5)
  const ten = calculate(statistics, [...entries, ...marks('Quiz', ...Array(9).fill(0))])
  assert.equal(ten.current, 53.5)
  assert.equal(ten.complete, true)
})

test('an exam minimum applies independently of a known final grade split', () => {
  const entries = [...marks('Test', 80, 100), ...marks('Assignment', 40, 90), entry('Exam', 65)]
  const unknown = calculate(learning, entries)
  assert.equal(unknown.current, 80)
  assert.equal(unknown.examNeeded, 50)
  assert.equal(unknown.final, null)
  const configured = { ...learning, caWeight: 60 }
  const known = calculate(configured, entries)
  assert.equal(known.examNeeded, 50)
  assert.equal(known.final, 74)
  assert.equal(calculate({ ...configured, goal: 80 }, entries).examNeeded, 80)
  assert.equal(calculate({ ...configured, goal: 90 }, entries).examNeeded, null)
})

test('weighted courses reserve unassigned weight and isolate exams and other courses', () => {
  const result = calculate(weighted, [
    entry('Test', 10, { total: 20, weight: 30 }), entry('Project', null, { weight: 40 }),
    entry('Exam', 100, { weight: 50 }), entry('Quiz', 100, { courseId: 'other', weight: 30 }),
  ])
  assert.equal(result.gradedWeight, 30)
  assert.equal(result.assignedWeight, 70)
  assert.equal(result.banked, 15)
  assert.equal(result.maximum, 85)
  assert.equal(result.current, 50)
  assert.equal(result.needed, 35.8)
  assert.equal(result.examNeeded, 50)
  assert.equal(result.final, null)
})

test('CA-only courses and exact threshold equality do not require an exam', () => {
  const result = calculate({ ...weighted, caWeight: 100 }, [
    entry('Test', 100, { weight: 40 }), entry('Quiz', null, { weight: 60, missed: true }),
  ])
  assert.equal(result.qualified, true)
  assert.equal(result.examNeeded, null)
  assert.equal(result.needed, 0)
  assert.equal(result.final, 40)
})
