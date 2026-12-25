import assert from 'node:assert/strict'
import test from 'node:test'
import { degreeDemo, degreeReport, removeModule, validateDegree } from '../src/degree.js'
import { demoData } from '../src/demo.js'
import { parseBackup } from '../src/portability.js'
import { withoutCourse } from '../src/semester.js'

test('degree report computes credits, core left, readiness and unlocks', () => {
  const demo = demoData(new Date('2026-09-01T10:00:00'))
  const report = degreeReport(demo.degree)
  assert.equal(report.earned, 15)
  assert.equal(report.planned, 90)
  assert.equal(report.remaining, 75)
  assert.equal(report.unplanned, 0)
  assert.equal(report.met, false)
  const ml = report.rows.find(r => r.module.id === 'ml')
  assert.equal(ml.missing.length, 2)
  const math = report.rows.find(r => r.module.id === 'math')
  assert.equal(math.missing.length, 0)
  const old = report.rows.find(r => r.module.id === 'old')
  assert.deepEqual(old.unlocks.map(u => u.id).sort(), ['math', 'stat'])
})

test('degree validator rejects circular dependencies, duplicate codes and duplicate course links', () => {
  const courses = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]
  assert.throws(() => validateDegree({
    courses,
    degree: {
      target: 30,
      requirements: [],
      modules: [
        { id: 'm1', title: 'M1', code: 'C1', courseId: '', kind: 'core', credits: 15, completed: false, requires: ['m2'] },
        { id: 'm2', title: 'M2', code: 'C2', courseId: '', kind: 'core', credits: 15, completed: false, requires: ['m1'] },
      ],
    },
  }), /loop|circular/i)

  assert.throws(() => validateDegree({
    courses,
    degree: {
      target: 30,
      requirements: [],
      modules: [
        { id: 'm1', title: 'M1', code: 'CSC 101', courseId: '', kind: 'core', credits: 15, completed: false, requires: [] },
        { id: 'm2', title: 'M2', code: 'csc101', courseId: '', kind: 'core', credits: 15, completed: false, requires: [] },
      ],
    },
  }), /already exists/i)

  assert.throws(() => validateDegree({
    courses,
    degree: {
      target: 30,
      requirements: [],
      modules: [
        { id: 'm1', title: 'M1', code: 'C1', courseId: 'a', kind: 'core', credits: 15, completed: false, requires: [] },
        { id: 'm2', title: 'M2', code: 'C2', courseId: 'a', kind: 'core', credits: 15, completed: false, requires: [] },
      ],
    },
  }), /linked/i)
})

test('removing a course unlinks its degree module without deleting earned credits', () => {
  const demo = demoData(new Date('2026-09-01T10:00:00'))
  const next = withoutCourse(demo, 'old')
  const parsed = parseBackup(JSON.stringify(next))
  const mod = parsed.degree.modules.find(m => m.id === 'old')
  assert.ok(mod)
  assert.equal(mod.courseId, '')
  assert.equal(mod.completed, true)
  const cleaned = removeModule(parsed.degree, 'old')
  assert.equal(cleaned.modules.find(m => m.id === 'math').requires.length, 0)
})

test('degreeDemo validates inside full backup parsing', () => {
  const demo = demoData(new Date('2026-09-01T10:00:00'))
  assert.doesNotThrow(() => parseBackup(JSON.stringify({ ...demo, degree: degreeDemo(demo.courses) })))
})
