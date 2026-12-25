// Calculate in percentage points, comparing before display rounding.
const meets = (value, target) => value >= target - 1e-10
const sum = values => values.reduce((total, value) => total + value, 0)
// A new form starts with null. Clearing an input yields the empty string.
export const optionalNumber = value => value == null || value === '' ? null : Number(value)

// Fixed rank weights run from best to worst. A group with a variable
// number of entries instead splits one weight across all planned marks.
const rules = {
  calculus: {
    Test: { ranks: [40, 20, 10] },
    Tutorial: { minimum: 1, weight: 30 },
  },
  programming: {
    Test: { ranks: [35, 35], maximum: 3 },
    Assignment: { ranks: [15, 15] },
  },
  statistics: {
    Test: { ranks: [25, 25] },
    Project: { ranks: [30] },
    Quiz: { minimum: 8, weight: 20 },
  },
  learning: {
    Test: { ranks: [30, 30] },
    Assignment: { ranks: [20, 20] },
  },
}

/** Contributing CA entry types mapped to [minimum slots, maximum slots]. */
export function slots(rule) {
  const limits = {}
  for (const [type, group] of Object.entries(rules[rule] ?? {})) {
    limits[type] = group.ranks
      ? [group.ranks.length, group.maximum ?? group.ranks.length]
      : [group.minimum, Infinity]
  }
  return limits
}

function mark(entry) {
  if (entry?.missed) return 0
  if (entry?.score == null || entry.score === '' || !(entry.total > 0)) return null
  return (entry.score * 100) / entry.total
}

function weightedPlan(entries) {
  let assignedWeight = 0
  let gradedWeight = 0
  let points = 0
  for (const entry of entries) {
    const weight = Number(entry.weight) || 0
    assignedWeight += weight
    const score = mark(entry)
    if (score !== null) {
      gradedWeight += weight
      points += score * weight / 100
    }
  }
  // Weight yet to be scheduled is also work still to come.
  return {
    assignedWeight, gradedWeight, complete: meets(gradedWeight, 100),
    project: remaining => points + remaining * (100 - gradedWeight) / 100,
  }
}

function groupPlan({ ranks, minimum, weight }, entries) {
  const scores = entries.map(mark).filter(score => score !== null)
  const count = Math.max(entries.length, minimum ?? ranks.length)
  const remaining = count - scores.length
  if (!ranks) {
    const total = sum(scores)
    return {
      complete: remaining === 0,
      gradedWeight: weight * scores.length / count,
      project: score => weight * (total + remaining * score) / count / 100,
    }
  }
  return {
    complete: remaining === 0,
    gradedWeight: sum(ranks.slice(0, scores.length)),
    project(score) {
      // Re-rank every scenario. A future high score can overtake a known test.
      const ranked = [...scores, ...Array(remaining).fill(score)]
      ranked.sort((a, b) => b - a)
      return sum(ranks.map((weight, i) => weight * ranked[i])) / 100
    },
  }
}

function fixedPlan(rule, entries) {
  const groups = Object.entries(rules[rule]).map(([type, group]) =>
    groupPlan(group, entries.filter(entry => entry.type === type)))
  return {
    assignedWeight: 100,
    gradedWeight: sum(groups.map(group => group.gradedWeight)),
    // In Programming, an optional third test may improve a fully weighted CA.
    complete: groups.every(group => group.complete),
    project: score => sum(groups.map(group => group.project(score))),
  }
}

// Find the lowest attainable score in tenths. All grading rules are
// monotone, even where the ranking of the three major tests changes.
function required(project, target) {
  if (!meets(project(100), target)) return null
  let low = 0
  let high = 1000
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    if (meets(project(mid / 10), target)) high = mid
    else low = mid + 1
  }
  return low / 10
}

/**
 * Entries must have valid scores and totals, at most one exam, and respect
 * the limits from slots() or non-exam weights adding to at most 100.
 * Explicit misses earn zero. Undated and unscheduled slots still count.
 *
 * current normalizes earned CA points by graded weight. The best available
 * test ranks go to the graded tests, and planned tutorials share 30% equally.
 * banked and maximum assume 0 and 100 respectively on all remaining work.
 * needed assumes the same mark on all remaining work to reach the CA threshold.
 * examNeeded assumes current CA holds and targets the student's final goal,
 * falling back to a specified exam minimum if the grade split is unknown.
 * Both targets round up to a tenth, or return null when unavailable.
 */
export function calculate(course, entries) {
  const own = entries.filter(entry => entry.courseId === course.id)
  const exam = mark(own.find(entry => entry.type === 'Exam'))
  const coursework = own.filter(entry => entry.type !== 'Exam')
  const { project, gradedWeight, assignedWeight, complete } = course.rule === 'weighted'
    ? weightedPlan(coursework) : fixedPlan(course.rule, coursework)
  const disqualified = course.rule === 'calculus' &&
    coursework.filter(entry => entry.type === 'Test' && entry.missed).length >= 2

  const banked = project(0)
  const maximum = project(100)
  const current = complete ? banked : gradedWeight > 0 ? banked * 100 / gradedWeight : null
  const qualified = !disqualified && meets(banked, course.threshold)
  const hasExam = course.caWeight !== 100
  const finalWith = score => (current * course.caWeight + score * (100 - course.caWeight)) / 100
  let examNeeded = null
  if (hasExam && !disqualified) {
    if (current === null || course.caWeight == null || course.goal == null) {
      examNeeded = course.examMin > 0 ? course.examMin : null
    } else {
      const target = required(finalWith, course.goal)
      if (target !== null) examNeeded = Math.max(target, course.examMin ?? 0)
    }
  }

  return {
    current, banked, maximum, gradedWeight, assignedWeight, complete, qualified, disqualified, examNeeded,
    needed: disqualified ? null : required(project, course.threshold),
    final: complete && course.caWeight != null && (!hasExam || exam !== null) ? finalWith(exam ?? 0) : null,
  }
}
