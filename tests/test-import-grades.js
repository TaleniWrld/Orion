import assert from 'node:assert/strict'
import test from 'node:test'
import { extractRules, numberedWeights } from '../src/import-grades.js'
import { outlineDraft } from '../src/import.js'

const empty = { rule: 'weighted', threshold: null, examMin: null, caWeight: null, goal: null, weights: {} }
function check(text, expected) {
  const { evidence, ...result } = extractRules(text)
  assert.deepEqual(result, { ...empty, ...expected })
  assert.equal(evidence.length > 0, Object.keys(expected).length > 0)
}

test('titles, dates, attendance rules and unlabeled ratios cannot establish grading rules', () => {
  check('Programming and Statistics\nCalculus II\nTests 21 August 2026\nAttendance must be at least 80% to sit for the exam. Ratio 40:60.', {})
  check('CA = 0.4 × BMT1 + 0.2 × BMT2 + 0.4 × ATT', {})
  check('Machine learning\nAt least 70% tutorial attendance is required.', {})
})

test('ranked major tests, admission mark and final formula', () => {
  check('CA = 0.4 × BMT₁ + 0.2 × BMT₂ + 0.1 × BMT₃ + 0.3 × ATT\n(CA) must be at least 40%. FM = 0.5CA + 0.5EM.',
    { rule: 'calculus', threshold: 40, caWeight: 50 })
})

test('best-two selection is required for programming', () => {
  check('Continuous assessment (50%)\nThe best 2 tests (contributing 70%) + 2 assignments (contributing 30%)',
    { rule: 'programming', caWeight: 50 })
  check('2 tests (70%) and 2 assignments (30%)',
    { weights: { Test: { count: 2, weight: 70 }, Assignment: { count: 2, weight: 30 } } })
})

test('assessment ratios and final grade ratios have distinct labels', () => {
  check('Two tests, a presentation and at least eight tutorial quizzes\nfor CA based on a 50:30:20 ratio. Final split 50:50 of CA and EM.',
    { rule: 'statistics', caWeight: 50 })
})

test('exam and CA minimums do not imply a final grade split or goal', () => {
  check('2 Test (60%)\nTest 1 4 September 2026\n2 Assignments (40%)\nA minimum of 50% continuous assessment to qualify for examination and\n50% minimum from the examination to pass.',
    { rule: 'learning', threshold: 50, examMin: 50 })
})

test('generic category counts, per-item weights, split and separate thresholds', () => {
  check('Continuous Assessment (CA): 40%\nFinal examination: 60%\nTwo tests: 25% each\nProject 30%\nQuizzes 20%\nMinimum CA for admission: 45%. Exam pass mark: 35%. Overall pass mark 50%.', {
    weights: { Test: { count: 2, weight: 50 }, Project: { count: null, weight: 30 }, Quiz: { count: null, weight: 20 } },
    threshold: 45, examMin: 35, goal: 50, caWeight: 40,
  })
})

test('formulas with decimal factors and reversed exam weighting', () => {
  check('CA = 0.45 × Tests + 0.55 × Project\nFinal mark = 70% Exam + 30% CA', {
    weights: { Test: { count: null, weight: 45 }, Project: { count: null, weight: 55 } }, caWeight: 30,
  })
})

test('numbered table rows accumulate and impossible totals remain unassigned', () => {
  check('Test 1 20%\nTest 2 30%\n1 Assignment 50%', {
    weights: { Test: { count: 2, weight: 50 }, Assignment: { count: 1, weight: 50 } },
  })
  assert.deepEqual(extractRules('Tests 90% and assignments 30%').weights, {})
})

test('numbered weights follow the assessment number, regardless of listing order', () => {
  const source = 'Test 2: 16 June 2026\nTest 1: 2 June 2026\nTest 1 (20%)\n30% Test 2\nTest 1 (20%)\n1 Project 50%'
  assert.deepEqual(numberedWeights(source), { Test: { 1: 20, 2: 30 } })
  const { entries } = outlineDraft(source)
  assert.deepEqual(entries.map(row => [row.title, row.date, row.weight]), [
    ['Test 2', '2026-06-16', 30], ['Test 1', '2026-06-02', 20], ['Project 1', '', 50],
  ])
})

test('an explicit weight inside a group leaves only its remainder to split', () => {
  const { entries } = outlineDraft('3 tests (70%)\nTest 3: 40%\n2 Assignments: 30%')
  assert.deepEqual(Object.fromEntries(entries.map(row => [row.title, row.weight])), {
    'Test 1': 15, 'Test 2': 15, 'Test 3': 40, 'Assignment 1': 15, 'Assignment 2': 15,
  })
})

test('unequal test weights preclude fixed equal-weight rules', () => {
  const { course, entries } = outlineDraft('2 Tests 60%\nTest 1: 15%\nTest 2: 45%\n2 Assignments 40%')
  assert.equal(course.rule, 'weighted')
  assert.deepEqual(entries.map(entry => entry.weight), [15, 45, 20, 20])
  assert.deepEqual(numberedWeights('Test 1 10%\nTest 1 20%'), {})
})

test('weight columns after dates survive pipe-delimited and flattened tables', () => {
  for (const separator of [' | ', ' ', '\t']) {
    const table = [
      ['Assessment', 'Date', 'CA weight'],
      ['Test 1', '5 March 2027', '20%'],
      ['Test 2', '5 April 2027', '30%'],
      ['Project', '4 May 2027', '50%'],
    ].map(row => row.join(separator)).join('\n')
    assert.deepEqual(numberedWeights(table), { Test: { 1: 20, 2: 30 } })
    const { entries } = outlineDraft(table)
    assert.deepEqual(entries.map(row => [row.title, row.date, row.weight]), [
      ['Test 1', '2027-03-05', 20], ['Test 2', '2027-04-05', 30], ['Project', '2027-05-04', 50],
    ])
  }
})

test('dated weights allow a time column but exclude marks and eligibility requirements', () => {
  const text = 'Quiz 1 | 07/05/2027 | 09:30 | 10%\nAssignment 2 2027-06-03 15%\nProject 24th Jun 2027 (25%)'
  assert.deepEqual(extractRules(text).weights, {
    Quiz: { count: 1, weight: 10 }, Assignment: { count: 1, weight: 15 }, Project: { count: null, weight: 25 },
  })
  check('Test 1 5 March 2027 pass mark 50%\nTest 2 | 2 June 2027 | attendance 80%\nProject 4 May 2027\n60%', {})
})
