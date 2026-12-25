// Keep each value attached to its label. A percentage near a course title,
// lecture attendance requirement or test date is not a grading rule.
const raw = String.raw
const ca = raw`\(?\b(?:C\.?\s*A|continuous assessment|coursework)\b(?: (?:marks?|grade|score))?(?: ?\(CA\))?\)?`
const exam = raw`\b(?:(?:final )?exam(?:ination)?s?|E\.?\s*M)\b(?: (?:marks?|grade|score))?`
const overall = raw`\b(?:overall|final|course|module) (?:pass )?(?:mark|grade|score)\b`
const percent = raw`(?<![\d.])(100|\d{1,2}(?:\.\d+)?)\s*%`
const min = raw`(?:at least|not less than|minimum(?: (?:mark|score|grade))?(?: of)?|>=|≥)`
const link = raw`\s*(?:(?:in|of|on|from|for)\s+)?(?:the |your )?\(?`

function minimum(label, extra = []) {
  return [
    raw`${label}\s*(?:(?:must|should) be |of |is |: ?)?(?:a )?${min}\s*[:=]?\s*${percent}`,
    raw`(?:minimum|minimum required|required|pass) ${label}(?: for (?:exam(?:ination)? )?admission)?\s*(?:of|is|:|=)?\s*${percent}`,
    raw`${label} (?:pass mark|minimum|threshold|required)\s*(?:of|is|:|=)?\s*${percent}`,
    raw`${min}\s*${percent}${link}${label}`,
    raw`${percent} (?:minimum|or more)${link}${label}`,
    raw`${percent}${link}${label} (?:is required|to qualify|to pass|is needed)`,
    ...extra,
  ]
}

function numberFrom(source, patterns, evidence) {
  for (const pattern of patterns) {
    const match = source.match(new RegExp(pattern, 'im'))
    if (!match) continue
    evidence.add(match[0].trim())
    return Number(match[1])
  }
  return null
}

// Require a labelled split or a clear contribution statement. In particular,
// a CA admission minimum cannot double as the CA share of the final grade.
function finalWeight(source, evidence) {
  const coefficient = raw`(0?\.\d+|1|\d{1,3}\s*%)\s*[×*x]?\s*`
  const ratio = raw`(\d{1,3})\s*[:/]\s*(\d{1,3})`
  const separator = raw`\s*(?:\+|,|and|&|to|:|/)\s*`
  const pairs = (first, second) => [
    raw`${coefficient}${first}${separator}${coefficient}${second}`,
    raw`${ratio}\s+(?:ratio )?(?:of |for )?${first}${separator}${second}`,
    raw`${first}${separator}${second}\s*(?:ratio )?(?:is|=|:|-)?\s*${ratio}`,
    raw`${first}\s*[:=(\-]?\s*${percent}\)?[\s.,+/&-]*(?:and )?${second}\s*[:=(\-]?\s*${percent}`,
  ]
  for (const [first, second] of [[ca, exam], [exam, ca]]) {
    for (const pattern of pairs(first, second)) {
      const match = source.match(new RegExp(pattern, 'i'))
      if (!match || /(?:minimum|at least|required)(?: of)? $/i.test(source.slice(0, match.index))) continue
      const [a, b] = match.slice(1).map(token =>
        token.includes('.') && !token.includes('%') ? Number(token + 'e2') : parseFloat(token))
      if (Math.abs(a + b - 100) > 1e-8) continue
      evidence.add(match[0])
      return first === ca ? a : b
    }
  }
  return numberFrom(source, [
    raw`${ca} (?:contributes?|accounts? for|carries|constitutes?|counts? for|makes up|(?:is )?worth|weight(?:ing)?(?: is)?)\s*[:=]?\s*${percent}`,
    raw`${ca}\s*[:=(\-]?\s*${percent}\)? (?:of|towards?) (?:the )?${overall}`,
    raw`^(?:\d+[.)] *)?${ca} *(?:\(|:|=|-) *${percent}\)? *$`,
    raw`^(?:\d+[.)] *)?${ca} *\(${percent}\)\s*:`,
    raw`^(?:\d+[.)] *)?${ca}\n${percent}(?= *\(|$)`,
  ], evidence)
}

const counts = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const quantity = raw`(?:[1-9]\d?|${counts.slice(1).join('|')})`
const category = raw`(?:tutorial (?:quizzes|quiz|tests?)|(?:major |class )?tests?|quizzes|quiz|tutorials?|assignments?|projects?|presentations?)`
const item = raw`\b(?:best )?(?:(${quantity}) +(?:x *)?)?(${category})\b(?: +#?(\d{1,2})\b(?! *%))?`
const connection = raw` *[:=(\-]? *(?:(?:contributing|contribute|worth|of|weighted at|count for|carrying|carry) )?`

// Flattened PDF and Word tables often put a date column before the weight.
// Accept a date and optional time on this row only, never surrounding prose.
const column = raw`(?: +| *[|:;-] *)`
const month = raw`(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?`
const day = raw`\d{1,2}(?:st|nd|rd|th)?`
const date = raw`(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4}|(?:${day}[ -]${month}|${month}[ -]${day})(?:,?[ -]\d{4})?)`
const dateColumn = raw`${column}(?:(?:on|due) )?${date}(?:${column}\d{1,2}[:h]\d{2})?${column}(?:weight(?:ing)? *)?`

function groupWeights(source, evidence) {
  const weights = {}
  const numbered = {}
  const ambiguous = { weights: {}, numbered: {} }
  // Allow both "2 tests (60%)" and "60% tests" without consuming the
  // same percentage twice when several table columns share a line.
  const amount = raw`(?:${percent} *[×*x]?|(?<![\d.])(0?\.\d+) *[×*x])`
  const pattern = new RegExp(raw`${item}(?: *\((${quantity})\))?(?:${dateColumn})?${connection}${percent}\)?|${amount} *${item}`, 'gi')
  for (const match of source.matchAll(pattern)) {
    const [literal, count, type, index, bracketCount, value, before, factor, reverseCount, reverseType, reverseIndex] = match
    const prefix = source.slice(Math.max(0, match.index - 40), match.index)
    if (!count && /(minimum|need|obtain|at least|pass mark|must score)( of)?\s*$/i.test(prefix)) continue
    const label = type ?? reverseType
    const key = /quiz/i.test(label) ? 'Quiz' : /tutorial/i.test(label) ? 'Tutorial'
      : /project|presentation/i.test(label) ? 'Project' : /assignment/i.test(label) ? 'Assignment' : 'Test'
    const number = (count ?? bracketCount ?? reverseCount)?.toLowerCase()
    const n = number ? Number(number) || counts.indexOf(number) : null
    const itemNumber = Number(index ?? reverseIndex)
    const each = /^\s*each\b/i.test(source.slice(match.index + literal.length))
    const weight = Number(value ?? before ?? (factor + 'e2')) * (each && n ? n : 1)
    if (!weight || weight > 100) continue
    evidence.add(literal.trim() + (each ? ' each' : ''))
    if (itemNumber) {
      // A grading table and the schedule can repeat the same row.
      const byNumber = numbered[key] ??= {}
      if (byNumber[itemNumber] != null && byNumber[itemNumber] !== weight) return ambiguous
      byNumber[itemNumber] = weight
    } else {
      const previous = weights[key]
      if (previous && previous.weight !== weight) return ambiguous
      weights[key] = { count: n ?? previous?.count ?? null, weight }
    }
  }
  for (const [type, byNumber] of Object.entries(numbered)) {
    const listed = Object.values(byNumber)
    const sum = listed.reduce((total, weight) => total + weight, 0)
    const group = weights[type]
    if (!group) weights[type] = { count: listed.length, weight: sum }
    else {
      if (sum > group.weight + 1e-8 || (group.count && listed.length > group.count)) return ambiguous
      if (!group.count && Math.abs(sum - group.weight) < 1e-8) group.count = listed.length
    }
  }
  const total = Object.values(weights).reduce((sum, group) => sum + group.weight, 0)
  return total <= 100 + 1e-8 ? { weights, numbered } : ambiguous
}

function assessmentPlan(source, evidence) {
  const byRank = /\bC\s*A\s*=\s*(?:0?\.4|40\s*%)\s*[×*x]?\s*B\s*M\s*T\s*1\s*\+\s*(?:0?\.2|20\s*%)\s*[×*x]?\s*B\s*M\s*T\s*2\s*\+\s*(?:0?\.1|10\s*%)\s*[×*x]?\s*B\s*M\s*T\s*3\s*\+\s*(?:0?\.3|30\s*%)\s*[×*x]?\s*A\s*T\s*T\b/i
  const byRatio = /\b(?:two|2) tests?\b[^.%]{0,35}(?:presentation|project)[^.%]{0,25}(?:8|eight) (?:tutorial )?quizzes\b[^.%]{0,75}50\s*:\s*30\s*:\s*20\b/i
  for (const [rule, formula] of [['calculus', byRank], ['statistics', byRatio]]) {
    const match = source.match(formula)
    if (match) {
      evidence.add(match[0])
      return { rule, weights: {} }
    }
  }

  const { weights, numbered } = groupWeights(source, evidence)
  // The fixed rules below assume equally weighted entries in each category.
  for (const [type, byNumber] of Object.entries(numbered)) {
    const group = weights[type]
    if (Object.values(byNumber).some(w => Math.abs(w * group.count - group.weight) > 1e-8)) {
      return { rule: 'weighted', weights }
    }
  }
  const { Test, Assignment, Project, Quiz } = weights
  if (Test?.count === 2 && Assignment?.count === 2 && Object.keys(weights).length === 2) {
    if (Test.weight === 60 && Assignment.weight === 40) return { rule: 'learning', weights: {} }
    if (Test.weight === 70 && Assignment.weight === 30 && /\bbest (?:two|2) (?:class )?tests?\b/i.test(source)) {
      return { rule: 'programming', weights: {} }
    }
  }
  if (Test?.count === 2 && Test.weight === 50 && Project?.weight === 30 && (Project.count ?? 1) === 1 &&
      Quiz?.count === 8 && Quiz.weight === 20) return { rule: 'statistics', weights: {} }
  return { rule: 'weighted', weights }
}

function normalize(text) {
  return text.normalize('NFKC').replace(/[^\S\n]+/g, ' ').replace(/ *\n[\n ]*/g, '\n')
    .replace(/[–—−]/g, '-').replace(/(\d),(\d)/g, '$1.$2').replace(/(\d)(?=CA\b|EM\b)/gi, '$1 ')
}

/** Per-item CA percentages indexed by assessment type and number. */
export function numberedWeights(text) {
  return groupWeights(normalize(text), new Set()).numbered
}

/** Extract only labelled grading rules. Null means the user must confirm it. */
export function extractRules(text) {
  const source = normalize(text)
  const evidence = new Set()
  const plan = assessmentPlan(source, evidence)
  const threshold = numberFrom(source, minimum(ca, [
    raw`${ca} (?:mark )?of ${percent} (?:is required|to qualify|for admission)`,
  ]), evidence)
  const examMin = numberFrom(source, minimum(exam), evidence)
  const goal = numberFrom(source, minimum(raw`(?:${overall}|overall\b)`, [
    raw`(?:^|[.!?] |(?:overall|module|course|final) )(?:the )?pass mark\s*(?:is|:|=|of)?\s*${percent}`,
  ]), evidence)
  const caWeight = finalWeight(source, evidence)
  return { ...plan, threshold, examMin, caWeight, goal, evidence: [...evidence].map(s => s.replace(/\s+/g, ' ')) }
}
