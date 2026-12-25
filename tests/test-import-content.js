import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extractChapters, extractContacts } from '../src/import-content.js'

test('recognises labelled units, detached chapter titles and topic lists', () => {
  const chapters = extractChapters(`
    CHAPTER I
    Field notes
    • Data collection
    • Identifi-
    cation keys
    Unit 2 – Field equipment
    2.1 Magnification
    2.2 Calibration
    Module 3: Analysis
    Plotting; Comparisons
    Topic four. Reporting
    - Presenting findings
    Assessment
    Test 1 worth 30%
  `)
  assert.deepEqual(chapters.map(c => [c.title, c.topics]), [
    ['Field notes', ['Data collection', 'Identification keys']],
    ['Field equipment', ['Magnification', 'Calibration']],
    ['Analysis', ['Plotting', 'Comparisons']],
    ['Reporting', ['Presenting findings']],
  ])
  assert.ok(chapters.every(c => c.id && !c.done))
  assert.equal(new Set(chapters.map(c => c.id)).size, 4)
})

test('avoids unrelated numbered rules, assessments and reading lists', () => {
  const chapters = extractChapters(`
    2. Rules
    1. Attend all sessions
    3 Course content
    3.1 Language Week 2 (July)
    a. Grammar
    b. Usage
    Test 1 Week 03
    3.2 Composition
    A practical exercise.
    References
    1. A sample title.
  `)
  assert.deepEqual(chapters.map(c => [c.title, c.topics]), [
    ['Language', ['Grammar', 'Usage']],
    ['Composition', ['A practical exercise.']],
  ])
  assert.deepEqual(extractChapters('Rules\n1. Attend class\n2. Do the work'), [])
})

test('distinguishes the cover title from the content heading and restores a raised variable', () => {
  const chapters = extractChapters(
    'Course outline: EX100 Science\n1. Introduction\n2. Rules\n3 Course outline\n' +
    '3.1 Atoms\nElements\nn\n3.2 Powers of X\nExponents\n4 Student assessment')
  assert.deepEqual(chapters.map(c => [c.title, c.topics]), [
    ['Atoms', ['Elements']], ['Powers of X^n', ['Exponents']],
  ])
})

test('resumes parsing later chapters after an intervening block of outcomes', () => {
  const chapters = extractChapters(
    'Unit I: Start\nTopics: Setup; Tools\nLearning Outcomes\nNot a topic\nUnit II: Finish\nDelivery')
  assert.deepEqual(chapters.map(c => [c.title, c.topics]), [
    ['Start', ['Setup', 'Tools']], ['Finish', ['Delivery']],
  ])
  assert.deepEqual(extractChapters('Course content\n- Test 1\n- Test 2\nAssessment'), [])
})

test('finds inline headings and wraps prose without swallowing the next section', () => {
  const chapters = extractChapters(`
    Course description:
    Musical instruments: Strings; Brass; Percussion. Arranging
    music: a score for
    reference in rehearsal.
    Recording: Editing; Mixing.
    Learning outcomes
    1. Play a tune
  `)
  assert.deepEqual(chapters.map(c => [c.title, c.topics]), [
    ['Musical instruments', ['Strings', 'Brass', 'Percussion']],
    ['Arranging music', ['a score for reference in rehearsal']],
    ['Recording', ['Editing', 'Mixing.']],
  ])
})

test('separates multi-line staff records and keeps missing values blank', () => {
  const contacts = extractContacts(`
    Lecturer 1 : Dr A. Example (Coordinator)
    Office No. : B401
    Lecture periods: Monday 10:30
    Lecture venue: Hall B
    Consultation time: Friday 14:00–16:00
    Contact details: a@example.org, Tel. +1 (555) 123-4567
    Lecturer 2: Lee Sample
    Email: lee@example.org
    Course outline
    1. Course introductions
  `)
  assert.deepEqual(contacts.map(({ id, ...rest }) => rest), [
    {
      name: 'Dr A. Example', role: 'Lecturer and coordinator',
      email: 'a@example.org', phone: '+1 (555) 123-4567',
      office: 'B401', hours: 'Friday 14:00–16:00', lectures: 'Monday 10:30 · Hall B',
    },
    {
      name: 'Lee Sample', role: 'Lecturer', email: 'lee@example.org',
      phone: '', office: '', hours: '', lectures: '',
    },
  ])
  assert.notEqual(contacts[0].id, contacts[1].id)
})

test('reads compact staff rows, local phone numbers and a split timetable', () => {
  const contacts = extractContacts(`
    Instructor: P. Example E-mail: p@example.org Telephone (Office) 555 0123
    Technologist: T Sample; C201; 011 555 0000; t@example.org
    Teaching timetable (slot):
    Monday 11h30
    Wednesday: 14:00-16:00
    Course content:
  `)
  assert.equal(contacts.length, 2)
  assert.equal(contacts[0].name, 'P. Example')
  assert.equal(contacts[0].phone, '555 0123')
  assert.equal(contacts[0].office, '')
  assert.equal(contacts[0].lectures, 'Monday 11h30, Wednesday: 14:00-16:00')
  assert.equal(contacts[1].role, 'Technologist')
  assert.equal(contacts[1].office, 'C201')
  assert.equal(contacts[1].email, 't@example.org')
  assert.equal(contacts[1].phone, '011 555 0000')
  assert.equal(contacts[1].lectures, '')
})

test('supports phone-only staff, ignores repeated addresses and unrelated notices', () => {
  const contacts = extractContacts(`
    Course coordinator:
    Name: Jo Example
    Mobile: 555-0101
    Teaching assistant: R Sample | r@example.org
    Teaching assistant: R Sample | r@example.org
    Assessment
    Support email: office@example.org
  `)
  assert.deepEqual(contacts.map(c => [c.name, c.email, c.phone]), [
    ['Jo Example', '', '555-0101'],
    ['R Sample', 'r@example.org', ''],
  ])
  assert.deepEqual(extractContacts('See the support desk for registration.'), [])
})
