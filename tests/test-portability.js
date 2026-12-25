import { test } from 'node:test'
import assert from 'node:assert/strict'
import { courses, entries } from '../src/semester.js'
import { calendarFile, parseBackup, serializeBackup } from '../src/portability.js'

function fixture() {
  return structuredClone({
    program: 'Data Science', school: 'University of Namibia', term: 'Semester 2, 2026',
    activeId: courses[0].id, courses, entries,
    contacts: [{
      id: 'one', courseId: courses[0].id, name: 'Example',
      role: '', email: 'teacher@example.org', phone: '', office: '', hours: '', lectures: '',
    }],
  })
}

test('round-trips course data, scores, ungraded assessments and chapter progress', () => {
  const data = fixture()
  data.entries[0].score = 0
  data.entries[1].score = 78.5
  data.entries[2].missed = true
  data.courses[0].chapters[0].done = true
  assert.deepEqual(parseBackup(serializeBackup(data)), data)
})

test('rejects broken JSON, missing records, duplicate IDs and dangling references', () => {
  assert.throws(() => parseBackup('['), /JSON/)
  for (const mutate of [
    data => { data.contacts = {} },
    data => { data.activeId = 'missing' },
    data => { data.contacts[0].courseId = 'missing' },
    data => { data.entries[0].courseId = 'missing' },
    data => { data.entries.push(data.entries[0]) },
    data => { data.courses[0].chapters[0].topics = [null] },
    data => { data.courses[0].rule = 'invalid' },
    data => { data.courses[0].threshold = 101 },
    data => { data.courses[0].goal = -1 },
    data => { data.courses[0].caWeight = '50' },
  ]) {
    const data = fixture()
    mutate(data)
    assert.throws(() => parseBackup(serializeBackup(data)))
  }
})

test('rejects invalid marks, assignment types, dates and times', () => {
  for (const changes of [
    { score: '50' }, { score: -1 }, { total: 0 }, { score: 11, total: 10 },
    { type: 'unknown' }, { missed: 'false' }, { date: '2026-02-29' },
    { time: '24:01' }, { time: '' }, { endTime: '17:00' }, { weight: -1 },
  ]) {
    const data = fixture()
    Object.assign(data.entries[0], changes)
    assert.throws(() => parseBackup(serializeBackup(data)))
  }
})

test('limits each course to a single exam and respects fixed test counts', () => {
  for (const type of ['Exam', 'Test']) {
    const data = fixture()
    data.entries.push({ ...data.entries[0], type, id: 'extra' })
    assert.throws(() => parseBackup(serializeBackup(data)), /at most/)
  }
})

test('limits weighted CA to 100%, excluding the final exam', () => {
  const data = fixture()
  data.courses[0].rule = 'weighted'
  data.entries = data.entries.filter(entry => entry.courseId === data.activeId)
  for (const entry of data.entries) entry.weight = entry.type === 'Exam' ? 100 : 100 / 3
  assert.deepEqual(parseBackup(serializeBackup(data)), data)
  data.entries[0].weight += 0.01
  assert.throws(() => parseBackup(serializeBackup(data)), /100%/)
})

test('calendar includes only dated assessments and omits marks', () => {
  const data = fixture()
  data.entries[0].score = 63.25
  data.entries.push({ ...data.entries[0], id: 'all-day', date: '2026-09-04', time: '', endTime: '' })
  const ics = calendarFile(data.entries, data.courses)
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, data.entries.filter(e => e.date).length)
  assert.match(ics, /^BEGIN:VCALENDAR\r\nVERSION:2.0\r\n/)
  assert.match(ics, /DTSTAMP:\d{8}T\d{6}Z\r\n/)
  assert.match(ics, /DTSTART:20260821T173000\r\nDTEND:20260821T193000\r\n/)
  assert.match(ics, /DTSTART;VALUE=DATE:20260904\r\n/)
  assert.match(ics, /SUMMARY:S3512MC · Major test 1\r\n/)
  assert.match(ics, /END:VCALENDAR\r\n$/)
  assert.doesNotMatch(ics, /63\.25|teacher@example\.org/)
})

test('calendar escapes text, keeps CRLF and folds long lines on UTF-8 boundaries', () => {
  const notes = 'ℝⁿ 🎓'.repeat(57)
  const ics = calendarFile([{
    ...entries[0],
    title: 'Study\\lab;\r\nBEGIN:VEVENT',
    venue: 'A, B',
    notes,
  }], courses)
  for (const line of ics.split('\r\n')) {
    assert.ok(Buffer.byteLength(line) <= 75)
    assert.equal(Buffer.from(line).toString(), line)
  }
  assert.equal(ics.match(/\r\nBEGIN:VEVENT/g).length, 1)
  const unfolded = ics.replaceAll('\r\n ', '')
  assert.ok(unfolded.includes('Study\\\\lab\\;\\nBEGIN:VEVENT\r\n'))
  assert.ok(unfolded.includes('LOCATION:A\\, B\r\n'))
  assert.ok(unfolded.includes('DESCRIPTION:' + notes + '\r\n'))
})
