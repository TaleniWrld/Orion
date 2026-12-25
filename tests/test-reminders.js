import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultAlerts, reminderTimes, buildReminders, validateAlerts, alarmLines } from '../src/reminders.js'
const event = { title: 'Quiz', id: 'quiz', date: '2030-05-06', time: '11:15', score: null }
const when = str => new Date('2030-05-' + str).getTime()
const data = { entries: [event], courses: [] }
test('default, per-entry, custom and date-only reminders use local times', () => {
  assert.deepEqual(reminderTimes(event), [when('05T11:15'), when('06T10:15')])
  assert.deepEqual(reminderTimes({ ...event, time: '', alertOffsets: [0, 90, 90], alertAt: '2030-05-05T13:40' }),
    [when('05T13:40'), when('06T07:30'), when('06T09:00')])
  assert.equal(buildReminders(data, when('06T10:14')).length, 1)
  assert.equal(buildReminders(data, when('06T10:16')).length, 0)
  assert.equal(buildReminders(data, when('06T10:16'), 120000).length, 1)
})
test('never schedule graded, missed, disabled or undated assessments', () => {
  for (const changes of [{score:0},{missed:true},{date:''},{alertOffsets:[]}]) {
    assert.deepEqual(reminderTimes({ ...event, ...changes }), [])
  }
  assert.throws(() => validateAlerts({ ...data, alerts: { ...defaultAlerts, offsets: [-1] } }))
  assert.throws(() => validateAlerts({ ...data, entries: [{...event,alertOffsets:'no'}] }))
})
test('calendar alarms have absolute time and respect entry overrides', () => {
  assert.equal(alarmLines(event, defaultAlerts).filter(line => line==='BEGIN:VALARM').length,2)
  assert.deepEqual(alarmLines({ ...event, alertOffsets: [] }, defaultAlerts), [])
  assert.match(alarmLines(event, defaultAlerts).join(' '), /TRIGGER;VALUE=DATE-TIME:\d{8}T\d{6}Z/)
})
