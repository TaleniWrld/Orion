import assert from 'node:assert/strict'
import test from 'node:test'
import { demoData } from '../src/demo.js'
import { insightsReport, markHistory, practiceTrend, workloadForecast } from '../src/insights.js'

test('markHistory computes average, spread and latest change chronologically', () => {
  const h = markHistory([
    { id: '2', date: '2026-09-20', time: '10:00', score: 60, total: 100, missed: false },
    { id: '1', date: '2026-09-01', time: '10:00', score: 80, total: 100, missed: false },
    { id: '3', date: '', time: '', score: 50, total: 100, missed: false },
  ])
  assert.equal(h.dated.length, 2)
  assert.equal(h.undated.length, 1)
  assert.equal(h.average, 70)
  assert.equal(h.change, -20)
  assert.equal(h.spread, 10)
})

test('insightsReport ranks struggling courses ahead of on-track courses', () => {
  const now = new Date('2026-09-01T10:00:00')
  const demo = demoData(now)
  const report = insightsReport(demo, demo.term, now)
  assert.equal(report.rows[0].course.id, 'code')
  assert.ok(report.rows[0].priority >= 2)
  assert.ok(report.rows[0].actions.length > 0)
  assert.ok(report.attention >= 1)
})

test('workloadForecast detects heavy and peak weeks and includes active assessments', () => {
  const now = new Date('2026-09-01T10:00:00')
  const demo = demoData(now)
  const weeks = workloadForecast(demo, now, 6)
  assert.equal(weeks.length, 6)
  assert.ok(weeks.some(w => w.warning), 'Expected at least one Heavy or Peak week in demo forecast')
  const examWeek = weeks.find(w => w.exams.length > 0)
  assert.ok(examWeek)
  assert.equal(examWeek.warning, true)
})

test('practiceTrend separates timed attempts and tracks averages cleanly', () => {
  const demo = demoData(new Date('2026-09-01T10:00:00'))
  const trend = practiceTrend(demo, 'math')
  assert.equal(trend.attempts.length, 2)
  assert.equal(trend.timedCount, 1)
  assert.equal(trend.timedAverage, 64)
  assert.equal(trend.best, 72)
})
