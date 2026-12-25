// Parse candidate entries for review. A blank date is safer than picking a
// deadline from a week range or resolving a disagreement between two tables.
function linesOf(text) {
  return text.replace(/[–—−]/g, '-').split(/[\r\n\f]+/)
    .map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean)
}

const courseCode = /\b(?:[A-Za-z]{1,8}-?\d{3,6}[A-Za-z]{0,4}|[A-Z]{2,5} (?!20\d{2}\b)\d{3,6}[A-Z]{0,4})\b/
function cleanTitle(title) {
  const clean = title.replace(/\b(?:19|20)\d{2}\b.*$/, '')
    .replace(/^[\s:()\-.,]+|[\s:()\-.,]+$/g, '').trim()
  if (clean !== clean.toUpperCase()) return clean
  return clean.replace(/[A-Z]+/g, (word, index) => {
    if (/^(?:[IVX]+|IT|AI|GIS|SQL|CAD|ICT|HTML|CSS|PHP|USA|UK)$/.test(word)) return word
    if (index && /^(?:AND|OF|TO|IN|THE|FOR|WITH|ON)$/.test(word)) return word.toLowerCase()
    return word[0] + word.slice(1).toLowerCase()
  })
}

export function extractIdentity(text) {
  const lines = linesOf(text).slice(0, 40)
  const explicit = lines.find(line => /^(?:course|module|subject)\s+(?:title|name)\b/i.test(line))
  const labelledCode = lines.find(line => /^(?:course|module|subject)\s+code\b/i.test(line))
  const heading = lines.find(line => /^(?:course|module)\s+outline\s*(?:[:\-]|for\b)/i.test(line))
  const standalone = lines.find(line => line.search(courseCode) === 0 && /[a-z]{2}/i.test(line.replace(courseCode, '')))
  const title = explicit || (heading?.match(courseCode) ? heading : standalone || heading) || ''
  const code = (labelledCode || '').match(courseCode)?.[0] ?? title.match(courseCode)?.[0] ?? ''
  const name = cleanTitle(title.replace(/^(?:course|module|subject)\s+(?:title|name|outline(?: for)?)/i, '')
    .replace(/\s*(?:course|module|subject) code\b.*$/i, '').replace(courseCode, ''))
  return { name, code: code.toUpperCase() }
}

const month = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?'
const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')
const day = '\\d{1,2}(?:st|nd|rd|th)?'
const dateToken = new RegExp('\\b(?:\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{4}|' +
  '(?:' + day + '[ -]+(?:' + month + ')\\.?|(?:' + month + ')\\.?[ -]+' + day + ')(?:,?[ -]+\\d{4})?)\\b', 'gi')
const shortRange = new RegExp('\\b' + day + '\\s*(?:-|to)\\s*' + day + '[ -]+(?:' + month + ')\\b', 'i')
const pad = number => String(number).padStart(2, '0')

function isoDate(token, defaultYear) {
  const digits = token.match(/\d+/g).map(Number)
  const letters = token.match(/[a-z]{3}/i)
  let [d, m, y] = digits
  if (letters) {
    m = months.indexOf(letters[0].toLowerCase()) + 1
    y = digits[1] ?? defaultYear
  } else if (/^\d{4}-/.test(token)) {
    ;[y, m, d] = digits
  }
  if (!y) return ''
  const date = [y, pad(m), pad(d)].join('-')
  const parsed = new Date(date + 'T00:00:00Z')
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(date) ? date : ''
}

const clock = /\b([01]?\d|2[0-3])(?:[:h]([0-5]\d)|(?=\s*[ap]m))\s*(am|pm|hrs?)?\b/gi
function times(line) {
  const normalized = line.replace(/\b([01]?\d|2[0-3])([0-5]\d)(?=\s*(?:hrs?|\-|to\b))/gi, '$1:$2')
    .replace(/(\d:\d\d\s*(?:-|to)\s*)([01]?\d|2[0-3])([0-5]\d)\b/gi, '$1$2:$3')
  const values = [...normalized.matchAll(clock)].map(([, h, m, suffix]) => {
    const hour = /[ap]m/i.test(suffix) ? (+h % 12) + (/pm/i.test(suffix) ? 12 : 0) : +h
    return pad(hour) + ':' + (m || '00')
  })
  const [time = '', end = ''] = values
  return { time, endTime: end > time ? end : '' }
}

function location(line) {
  const label = line.match(/\b(?:venues?|locations?|rooms?)\b\s*[:=-]?\s*([^);|]+)/i)
  const inferred = line.match(/\b(?:in|at)\s+((?:the )?[\w -]{0,45}hall(?: [A-Z])?|[A-Z]{1,5}\d{1,4})\b/i)
  const value = (label || inferred)?.[1] || ''
  return value.replace(/\s+(?:at|from|time)\b.*$/i, '').replace(/[.,\s]+$/, '').trim()
}

const assessment = /\b(tutorial quiz|tutorial test|(?:major |class )?test|mid-?term(?: test| exam)?|assignment|project|presentation|quiz|tutorial|assessment|(?:final )?exam(?:ination)?s?)\b/i
const unknown = /\b(?:TBA|TBC|TBD|pending|tentative|provisional|to be (?:confirmed|announced|decided))\b/i
const detailPending = /\b(?:time|venue|room|location)\s*[:=-]?\s*(?:TBA|TBC|TBD|pending|to be (?:confirmed|announced|decided))\b/gi
const numbered = /^\s*(?:no\.?|number|#)?\s*(\d{1,2}|[ivx]+)\b/i

function classify(label) {
  if (/^tutorial quiz/i.test(label)) return 'Quiz'
  if (/^tutorial/i.test(label)) return 'Tutorial'
  if (/test|^mid/i.test(label)) return 'Test'
  if (/exam/i.test(label)) return 'Exam'
  if (/presentation/i.test(label)) return 'Project'
  if (/assessment/i.test(label)) return 'Other'
  return label[0].toUpperCase() + label.slice(1).toLowerCase()
}

function readEntry(line, year) {
  const match = assessment.exec(line)
  if (!match) return
  const type = classify(match[1])
  const before = line.slice(0, match.index)
  const after = line.slice(match.index + match[0].length)
  const number = after.trimStart().search(dateToken) === 0 ? null : numbered.exec(after)
  const rest = after.slice(number?.[0].length || 0)
  // Skip prose about the subject matter (e.g. a chapter on a statistical test).
  if (type === 'Test' && !number && /[a-z]{2,}\s+$/i.test(before) &&
    !/\b(?:first|second|third|fourth|written|online|practical|makeup)\s+$/i.test(before) &&
    !before.match(dateToken)) return
  // Teaching plans frequently put the week's range before the test name
  // and the actual sitting date in parentheses afterwards.
  const dates = rest.match(dateToken) || before.match(dateToken) || []
  const range = shortRange.test(rest) || dates.length > 1
  const pending = unknown.test(rest.replace(detailPending, ''))
  const explicitExam = type === 'Exam' && (/^(?:\d+(?:\.\d+)*[.)]? )?(?:final )?exam(?:ination)?s?\s*[:.-]?$/i.test(line)
    || /\b(?:hours?|hr)\s+(?:final )?exam|\bexam(?:ination)? will be (?:written|held)/i.test(line))
  if (!number && !dates.length && !pending && !explicitExam) return
  if (!dates.length && !explicitExam && !pending && !/\bweek\b/i.test(rest) &&
    (!number || !/^[\s:().-]*$/.test(rest))) return
  if (type === 'Exam' && !explicitExam && before.length > 40 && !dates.length) return

  const date = dates.length && !range && !pending ? isoDate(dates[0], year) : ''
  const label = type === 'Exam' ? 'Final exam' : match[1][0].toUpperCase() + match[1].slice(1).toLowerCase()
  const title = label + (number && type !== 'Exam' ? ' ' + number[1].toUpperCase().replace(/^0(?=\d)/, '') : '')
  const details = rest.replace(dateToken, '').replace(detailPending, '')
  let notes = (rest.match(detailPending) || []).join('. ')
  if (/optional/i.test(line)) notes = (notes + ' Optional.').trim()
  if (!date) notes = dates.length || /\bweek\b/i.test(rest)
    ? 'Confirm the date. ' + line : 'Date to be confirmed.'
  return {
    title, type, date, ...times(details), venue: location(details), notes,
    weight: 0, score: null, total: 100, missed: false,
  }
}

function combine(candidates, shared) {
  const entry = { ...candidates[0], id: crypto.randomUUID() }
  const dated = candidates.filter(row => row.date)
  const dates = new Set(dated.map(row => row.date))
  if (dates.size > 1) {
    entry.notes = 'Conflicting dates. Confirm with your lecturer. ' +
      dated.map(row => [row.date, row.time].filter(Boolean).join(' ')).join(' or ')
    entry.date = entry.time = entry.endTime = entry.venue = ''
  } else if (dated.length) {
    Object.assign(entry, dated.find(row => row.time) || dated[0])
    entry.venue ||= dated.find(row => row.venue)?.venue || ''
    entry.notes = [...new Set(dated.map(row => row.notes).filter(Boolean))].join(' ')
    const times = new Set(dated.map(row => row.time).filter(Boolean))
    if (times.size > 1) {
      entry.notes = (entry.notes + ' Confirm the time. ' + [...times].join(' or ')).trim()
      entry.time = entry.endTime = ''
    } else if (!entry.time && shared && entry.type === 'Test') {
      Object.assign(entry, shared.time)
    }
    if (entry.type === 'Test') entry.venue ||= shared?.venue || ''
  }
  return entry
}

export function extractSchedule(text) {
  const lines = linesOf(text).flatMap(line => line.split(/[;,]\s*(?=(?:test|assignment|project|quiz|tutorial|exam)\b)/i))
  const heading = lines.find(line => /\b(?:outline|semester|academic year|class of|syllabus)\b/i.test(line) && /\b20\d{2}\b/.test(line))
  const year = heading?.match(/\b20\d{2}\b/)?.[0]
  const common = lines.filter(line => /^(?:all )?(?:major |class )?tests\b/i.test(line))
  const commonLine = common.find(line => times(line).time) || common.find(line => location(line) && !line.endsWith(':'))
  const shared = commonLine && { time: times(commonLine), venue: location(commonLine) }
  const groups = new Map()
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i]
    if (!assessment.test(line)) continue
    // Some PDFs put the date, time and venue in separate labelled rows.
    const next = lines[i + 1] || ''
    if (!line.match(dateToken) && !assessment.test(next) &&
      next.replace(/^date\s*:\s*/i, '').search(dateToken) === 0) line += ' ' + lines[++i]
    while (/^(?:time|venue|room|location)\s*:/i.test(lines[i + 1] || '')) line += ' ' + lines[++i]
    const row = readEntry(line, year)
    if (!row) continue
    if (row.date && /\(optional\)$/i.test(lines[i + 1] || '')) row.notes = 'Optional.'
    let key = row.title.replace(/^(?:Major|Class) test/i, 'Test')
    if (row.type !== 'Exam' && !/ (?:\d+|[IVX]+)$/.test(key)) key += ' ' + row.date
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  return Array.from(groups.values(), rows => combine(rows, shared))
}
