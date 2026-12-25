// Read outline text as data. The importer previews these suggestions before saving.
function rows(text) {
  return String(text ?? '')
    .replace(/\f/g, '\n')
    .replace(/(\p{L})-[ \t]*\r?\n\s*(?=\p{Ll})/gu, '$1')
    .split(/[\r\n]+/)
    .map(row => row.replace(/\s+/g, ' ').trim())
    .filter(row => row && !/^(?:page )?\d+(?: of \d+)?$/i.test(row))
}

const content = /^(?:\d+(?:\.\d+)*\.? )?(?:(?:detailed |weekly |indicative )?(?:course |module |subject |unit )?(?:contents?|outline|description|syllabus|topics?|chapters?|units?|schedule)|lecture (?:plan|topics))\s*:?$/i
const end = /^(?:\d+(?:\.\d+)*\.? )?(?:(?:student |course |module |continuous |summative )?(?:assessments?|evaluation|polic(?:y|ies)|rules|examinations?|aims?|objectives?|requirements?)|(?:learning )?outcomes?|on successful completion|references|bibliography|(?:prescribed|recommended|further) (?:and recommended )?(?:books?|textbooks?|readings?)|reading list|important dates|grading|lecturing (?:and|&) practical plan)\b/i
const labelled = /^(?:chapter|ch\.?|unit|module|topic|lesson|lecture)\s+(?:no\.?\s*)?(?:\d+(?:\.\d+)*|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten)\b\s*[.:)–—-]?\s*(.*)$/i
const numbered = /^(\d{1,2}(?:\.\d{1,2})*)[.)\s:–—-]+(.+)$/
const bullet = /^(?:[•▪○●\-*–]\s*|(?:\(?(?:[a-z]|\d+)[.)]|\d+(?:\.\d+)+\.?)\s+)/i
const skip = /^(?:(?:major )?(?:test|quiz|assignment|exam)\s*\d+\b|(?:mid[- ]?term|mid|semester) break|review week|week\s+\d+\b|https?:\/\/)/i

function chapter(title, lines) {
  const topics = []
  for (const row of lines) {
    if (skip.test(row.replace(bullet, '')) || content.test(row) || row.includes('@')) continue
    if (topics.length && !bullet.test(row) && !/[.;!?]$/.test(topics.at(-1))) {
      topics[topics.length - 1] += ' ' + row
    } else {
      topics.push(row.replace(bullet, '').replace(/^(?:topics?|contents?|subtopics?)\s*:\s*/i, ''))
    }
  }
  return {
    id: crypto.randomUUID(),
    title: title.replace(/\s+week\s*\d.*$/i, '').replace(/[:;]+$/, '').trim(),
    topics: topics.flatMap(line => line.split(/\s*[;•▪●]\s*/)).map(s => s.trim()).filter(Boolean),
    done: false,
  }
}

function fromHeadings(lines, matchTitle) {
  const chapters = []
  let title = ''
  let body = []
  for (const line of lines) {
    const next = matchTitle(line)
    if (next) {
      // PDF renderers can place a raised variable just above a heading.
      const exponent = /\b[A-Z]$/.test(next) && /^[a-z]$/.test(body.at(-1)) ? body.pop() : ''
      if (title) chapters.push(chapter(title, body))
      const [heading, ...rest] = next.split(/:\s+/)
      title = exponent ? heading + '^' + exponent : heading
      body = rest.length ? [rest.join(': ')] : []
    } else if (title) {
      if (end.test(line)) {
        chapters.push(chapter(title, body))
        title = ''
        body = []
      } else if (!body.length && /\b[A-Z]$/.test(title) && /^[a-z]$/.test(line)) title += '^' + line
      else body.push(line)
    }
  }
  if (title) chapters.push(chapter(title, body))
  return chapters.filter(item => item.title && !skip.test(item.title))
}

// Some outlines use a prose description with inline "Topic: details" pairs.
function fromDescription(lines) {
  const text = lines.join('\n')
  const labels = [...text.matchAll(/(?:^|[.;,]\s+|\n)(\p{Lu}[^:;,.]{1,70}?)\s*:\s+/gu)]
  return labels.map((label, index) => {
    const detail = text.slice(label.index + label[0].length, labels[index + 1]?.index)
    return chapter(label[1].replaceAll('\n', ' '), detail.split('\n'))
  })
}

export function extractChapters(text) {
  const source = rows(text)
  // PDF text extraction sometimes puts a chapter number above its title.
  const lines = []
  for (let i = 0; i < source.length; i++) {
    let line = source[i]
    if (line.match(labelled)?.[1] === '' && source[i + 1] &&
        !end.test(source[i + 1]) && !labelled.test(source[i + 1])) {
      line += ' ' + source[++i]
    }
    const colon = line.indexOf(':')
    const prefix = line.slice(0, colon)
    if (colon > 0 && colon < line.length - 1 && content.test(prefix) &&
        /(?:description|contents?)\s*$/i.test(prefix)) {
      lines.push(line.slice(0, colon), line.slice(colon + 1).trim())
    } else lines.push(line)
  }
  const explicit = fromHeadings(lines, line => line.match(labelled)?.[1])
  if (explicit.length) return explicit

  // Only interpret plain numbered lists and prose inside a syllabus section.
  // Otherwise administrative rules and reading lists often look like chapters.
  for (let i = 0; i < lines.length; i++) {
    if (!content.test(lines[i])) continue
    let stop = i + 1
    while (stop < lines.length && !end.test(lines[stop]) && !content.test(lines[stop])) stop++
    const section = lines.slice(i + 1, stop)
    const first = section.find(line => numbered.test(line))?.match(numbered)
    if (first) {
      const depth = first[1].split('.').length
      const chapters = fromHeadings(section, line => {
        const match = line.match(numbered)
        return match?.[1].split('.').length === depth ? match[2] : ''
      })
      if (chapters.length) return chapters
    }
    const descriptions = fromDescription(section)
    if (descriptions.length) return descriptions
    const list = section.filter(line => bullet.test(line))
    if (list.length > 1) {
      return fromHeadings(section, line => bullet.test(line) ? line.replace(bullet, '') : '')
    }
  }
  return []
}

const staff = /^(?:responsible |course |module |lead |senior |assistant |main )?(lecturer|instructor|co-?ordinator|tutor|technologist|teaching assistant|facilitator|professor|leader|faculty contact)s?\b(?:['’]s)?\s*(?:no\b\.?\s*)?\d*\s*[:–—=-]?\s*(.*)$/i
const emailPattern = /[\w.+%-]{1,64}@[a-z\d.-]+\.[a-z]{2,}\b/i
const phonePattern = /(?:^|[\s:;,|])((?:\+\s*)?\(?\d(?:[ ()\d.-]{4,22})\d)\b/
const honorific = /^(?:dr|prof|mr|ms|mrs|miss|mx|eng)\.?\s/i
const field = /\b(?:e-?mail|tel(?:ephone)?|phone|cell|mobile|office|room|consultation|contact details)\b/i

function readName(value) {
  const name = value.split(field)[0].split(emailPattern)[0].split(phonePattern)[0]
    .split(/[,;|(<>]/)[0].trim().replace(/[\s:–—-]+$/, '')
  if (!/^[\p{L}][\p{L}\p{M} '’.-]{1,80}$/u.test(name)) return ''
  if (/^(?:contact|name|staff|department|faculty|student|class|support|hours|office|details|information|help)\b/i.test(name)) return ''
  return name
}

function fillContact(person, line) {
  const email = line.match(emailPattern)?.[0]
  const phone = line.match(phonePattern)?.[1]
  if (email) person.email ||= email
  if (phone && phone.replace(/\D/g, '').length >= 7 && !/^\d{4}-\d{2}-\d{2}$/.test(phone)) {
    person.phone ||= phone
  }
  const office = line.match(/\b(?:office|room)\b(?! hours?\b)(?: (?:no\b\.?|number))?\s*:?\s*([^,;|:]{1,60})/i)?.[1]
  if (office && !office.startsWith(')')) {
    person.office ||= office.split(/\s+(?=e-?mail\b|tel\b|phone\b|mobile\b|office hours\b)/i)[0].trim()
  }
  person.office ||= line.match(/[,;|]\s*([a-z]{1,5}\d{2,5}[a-z]?)\s*(?=[,;|]|$)/i)?.[1] ?? ''
  const hours = line.match(/(?:consultation(?: (?:hours?|times?))?|office hours?)\s*:\s*(.+)/i)
  if (hours) person.hours = hours[1].split(field)[0].trim()
  const lecture = line.match(/^(?:lecture (?:periods|times|venue)|class venue)\s*:\s*(.+)/i)
  if (lecture) person.lectures = [person.lectures, lecture[1]].filter(Boolean).join(' · ')
}

/** Contacts have no courseId until the importer assigns them to a course. */
export function extractContacts(text) {
  const contacts = []
  let current
  let role = ''
  let timetable
  for (const line of rows(text)) {
    if (/^teaching timetable\b/i.test(line)) {
      const instructors = contacts.filter(c => /lecturer|instructor|professor/i.test(c.role))
      timetable = instructors.length === 1 ? instructors[0] : null
      continue
    }
    if (timetable && /^(?:mon|tue|wed|thu|fri|sat|sun)\w*:?\s+\d{1,2}[:h]\d{2}/i.test(line)) {
      timetable.lectures = [timetable.lectures, line].filter(Boolean).join(', ')
      continue
    }
    timetable = null
    const heading = line.match(staff)
    if (heading) {
      current = null
      role = heading[1].charAt(0).toUpperCase() + heading[1].slice(1).toLowerCase()
      if (!heading[2]) continue
    } else if (end.test(line) || content.test(line) || /^\d+\.?\s/.test(line)) {
      current = null
      role = ''
      continue
    }

    const row = (heading?.[2] ?? line).replace(/^name\s*:\s*/i, '')
    const candidate = role || honorific.test(row) || emailPattern.test(row) || phonePattern.test(row)
    const name = candidate && readName(row)
    if (name && (role || honorific.test(name) || name.includes(' '))) {
      current = {
        id: crypto.randomUUID(), name, role: role || 'Lecturer',
        email: '', phone: '', office: '', hours: '', lectures: '',
      }
      if (/\(co-?ordinator\)/i.test(row)) current.role += ' and coordinator'
      contacts.push(current)
      role = ''
    }
    if (current) fillContact(current, row)
  }
  const seen = new Set()
  return contacts.filter(person => {
    const key = (person.email || person.name).toLowerCase()
    if (seen.has(key) || !(person.email || person.phone || person.office || person.hours)) return false
    seen.add(key)
    return true
  })
}
