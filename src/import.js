import { extractChapters, extractContacts } from './import-content.js'
import { extractRules, numberedWeights } from './import-grades.js'
import { extractIdentity, extractSchedule } from './import-schedule.js'
import { slots } from './grades.js'

function pending(type, title, notes = '') {
  return {
    id: crypto.randomUUID(), title, type, date: '', time: '', endTime: '', venue: '',
    notes, score: null, total: 100, weight: 0, missed: false,
  }
}

// Fill only the minimum slots described by a formula. Dates must come from the schedule.
export function outlineDraft(source) {
  const text = source.replace(/\r\n?/g, '\n').replace(/\u00ad/g, '').replace(/\u0000/g, '')
  if (!text.trim()) throw new Error('No readable text found. For a scanned outline, use text recognition and paste the result.')
  const id = crypto.randomUUID()
  const rules = extractRules(text)
  const { rule, threshold, examMin, caWeight, goal, weights, evidence } = rules
  const entries = extractSchedule(text)
  const numbered = rule === 'weighted' ? numberedWeights(text) : {}
  const plan = rule === 'weighted' ? Object.keys(weights) : Object.keys(slots(rule))
  for (const type of plan) {
    const group = entries.filter(e => e.type === type)
    const minimum = weights[type]?.count ?? slots(rule)[type]?.[0] ?? 1
    const byNumber = new Map(group.map(row => [Number(row.title.match(/(\d+)$/)?.[1]), row]))
    function add(number) {
      const row = pending(type, type === 'Project' && rule === 'statistics' ? 'Topic presentation' : type + ' ' + number,
        'Included from the grading rules. Confirm the date.')
      entries.push(row)
      group.push(row)
      byNumber.set(number, row)
      return row
    }
    // Keep the right weights even if the schedule lists Test 2 before Test 1.
    for (const [index, weight] of Object.entries(numbered[type] ?? {})) {
      const row = byNumber.get(Number(index)) ?? add(Number(index))
      row.weight = weight
    }
    for (let n = 1; group.length < minimum; n++) {
      if (!byNumber.has(n)) add(n)
    }
    if (weights[type]) {
      const remaining = weights[type].weight - group.reduce((total, row) => total + row.weight, 0)
      const unspecified = group.filter(row => !row.weight)
      for (const row of unspecified) row.weight = Math.max(0, remaining) / unspecified.length
    }
  }
  if ((examMin != null || (caWeight != null && caWeight < 100)) && !entries.some(e => e.type === 'Exam')) {
    entries.push(pending('Exam', 'Final exam'))
  }
  const suggestions = []
  if (threshold === null) suggestions.push('40% minimum CA')
  if (goal === null) suggestions.push('50% final goal')
  if (examMin === null) suggestions.push('no separate exam minimum')
  const notes = []
  if (rule === 'calculus') notes.push('Add each planned tutorial test to track the average. Two missed major tests block exam admission.')
  if (caWeight === null) notes.push('Final weighting unknown. Set the CA share when confirmed.')
  const term = text.match(/\bsemester\s+[12](?:[, ]+20\d{2})?\b/i)?.[0] ?? ''
  return {
    course: {
      id, ...extractIdentity(text), shortName: '', term, rule, color: 'blue',
      threshold: threshold ?? 40, goal: goal ?? 50, examMin: examMin ?? 0, caWeight,
      notes: notes.join(' '), chapters: extractChapters(text),
    },
    contacts: extractContacts(text).map(c => ({ ...c, courseId: id })),
    entries: entries.map(e => ({ ...e, courseId: id })),
    evidence, suggestions,
  }
}
