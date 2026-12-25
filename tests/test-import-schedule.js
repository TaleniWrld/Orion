import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extractIdentity, extractSchedule } from '../src/import-schedule.js'

test('reads explicit labels, headings and course codes without a heading', () => {
  assert.deepEqual(extractIdentity('Course title : Biology II\nCourse code: BIO110 (new)'), {
    name: 'Biology II', code: 'BIO110',
  })
  assert.deepEqual(extractIdentity('MODULE NAME: HS-220 SOCIAL HISTORY'), {
    name: 'Social History', code: 'HS-220',
  })
  assert.deepEqual(extractIdentity('COURSE OUTLINE: X1234P MECHANICS I.'), {
    name: 'Mechanics I', code: 'X1234P',
  })
  assert.deepEqual(extractIdentity('FACULTY OF ARTS\nAH202PR HISTORY OF ART\nCOURSE OUTLINE 2029'), {
    name: 'History of Art', code: 'AH202PR',
  })
  assert.deepEqual(extractIdentity('COURSE OUTLINE 2029\nTest 1: 25 March 2029'), { name: '', code: '' })
})

test('applies shared times to tests only and keeps assessment venues separate', () => {
  const rows = extractSchedule(
    'Lecture venue: X100\nMajor tests will be held on these dates and venues:\n' +
    '• TEST 1: Monday 3rd March 2031 (venue: Main Hall, R7 & X200);\n' +
    '• TEST 2: 22nd April 2031 at 09h30 (Venue:R18)\n' +
    'All major tests take place at 1545hrs–1745hrs.\n' +
    'Tutorial test 1: 2 May 2031\n' +
    'A three-hour exam will be written with the date to be announced.'
  )
  assert.deepEqual(rows.map(({ type, date, time, endTime, venue }) => [type, date, time, endTime, venue]), [
    ['Test', '2031-03-03', '15:45', '17:45', 'Main Hall, R7 & X200'],
    ['Test', '2031-04-22', '09:30', '', 'R18'],
    ['Tutorial', '2031-05-02', '', '', ''],
    ['Exam', '', '', '', ''],
  ])
  assert.equal(new Set(rows.map(row => row.id)).size, rows.length)
  assert.ok(rows.every(row => row.score === null && !row.missed && row.weight === 0 && row.total === 100))
})

test('handles missing years, compact dates, split lines, AM/PM and mixed table rows', () => {
  const rows = extractSchedule(
    'Course information and course outline 2028\n' +
    'Assignment 1 4 September\n' +
    'Project due: 2028-09-15 at 5:30 pm in Hall B\n' +
    'Tutorial quiz 3: Sept. 21st, 2028\n' +
    'Assessment 1\n28/09/2028\n' +
    'Final exam: 27 October 2028 at 9:00-12:00 (room: A104)'
  )
  assert.deepEqual(rows.map(({ type, date, time, venue }) => [type, date, time, venue]), [
    ['Assignment', '2028-09-04', '', ''],
    ['Project', '2028-09-15', '17:30', 'Hall B'],
    ['Quiz', '2028-09-21', '', ''],
    ['Other', '2028-09-28', '', ''],
    ['Exam', '2028-10-27', '09:00', 'A104'],
  ])
})

test('deduplicates ranking labels and keeps conflicting dates in notes', () => {
  const [first, second, ...extra] = extractSchedule(
    'o Major Test 1: 3rd February, 2028 at 10h30\n' +
    'o Test 2: 1st March 2028 at 11h30\n' +
    '01/02/2028 – 05/02/2028 Test 1 (4 February 2028)\n' +
    'Week 5 Test 2 (1 March 2028)'
  )
  assert.equal(first.date, '')
  assert.match(first.notes, /2028-02-03 10:30 or 2028-02-04/)
  assert.equal(second.date, '2028-03-01')
  assert.equal(second.time, '11:30')
  assert.deepEqual(extra, [])
})

test('keeps week ranges, missing years, pending dates and impossible dates undated', () => {
  const rows = extractSchedule(
    'Test 1 WEEK 04 (11-15 March 2029)\n' +
    'Test 2 Week 7 [2 Apr – 6 Apr 2029]\n' +
    'Assignment 1: 16th May\n' +
    'Quiz 3: TBC\n' +
    'Project: 29/02/2029'
  )
  assert.equal(rows.length, 5)
  assert.ok(rows.every(row => row.date === '' && row.notes))
  assert.match(rows[0].notes, /11-15 March/)
})

test('skips lectures, general policies, tutorials, chapter names and bibliography', () => {
  assert.deepEqual(extractSchedule(
    'Lectures start 2 July 2032.\n' +
    'Examination and final mark\n' +
    'The best two tests contribute 70% of CA.\n' +
    'Tutorial tests take place every Thursday.\n' +
    '2. Hypothesis test Week 7 (2 July 2032)\n' +
    'Compulsory reading: Research Methods, 4th edition (2031).'
  ), [])
})

test('separates multiple deadlines, split details, conflicting times and pending venues', () => {
  const rows = extractSchedule(
    'Course outline 2032\n' +
    'Test 01: 1 March, Test 2: 4 March\n' +
    'Test 1: 1 March 2032 13:30\n' +
    'All tests are scheduled for 1700–1900\n' +
    'Assignment 1\nDate: 19/03/2032\nTime: 17:30\nVenue: TBC\n' +
    'Quiz 1: 12 April 2032 14:15\nQuiz 1: 12 April 2032 12:15'
  )
  assert.deepEqual(rows.map(({ title, date, time, endTime, venue }) => [title, date, time, endTime, venue]), [
    ['Test 1', '2032-03-01', '13:30', '', ''],
    ['Test 2', '2032-03-04', '17:00', '19:00', ''],
    ['Assignment 1', '2032-03-19', '17:30', '', ''],
    ['Quiz 1', '2032-04-12', '', '', ''],
  ])
  assert.match(rows[2].notes, /Venue: TBC/)
  assert.match(rows[3].notes, /14:15 or 12:15/)
})
