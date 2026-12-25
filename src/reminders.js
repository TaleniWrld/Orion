// Lead times are measured in minutes. Date-only deadlines use a configurable
// reminder anchor, without inventing a submission time in the schedule.
export const defaultAlerts = { offsets: [1440, 60], anchor: '09:00', enabled: false }
export const presets = [10080, 4320, 1440, 180, 60, 30, 15, 0]

export function alertLabel(minutes) {
  if (minutes === 0) return 'At deadline'
  const [unit, factor] = minutes % 1440 === 0 ? ['day', 1440] : minutes % 60 === 0 ? ['hour', 60] : ['minute', 1]
  const count = minutes / factor
  return count + ' ' + unit + (count === 1 ? '' : 's') + ' before'
}

export function validOffsets(offsets) {
  return Array.isArray(offsets) && offsets.every(n => Number.isInteger(n) && n >= 0 && n <= 525600)
}

export function validateAlerts(data) {
  if (data.alerts !== undefined && (!validOffsets(data.alerts?.offsets) || typeof data.alerts.enabled !== 'boolean'
      || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(data.alerts.anchor))) throw new Error('Invalid reminder preferences.')
  for (const e of data.entries) {
    if (e.alertOffsets !== undefined && !validOffsets(e.alertOffsets)) throw new Error('Invalid deadline reminder.')
    if (e.alertAt && (typeof e.alertAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(e.alertAt)
      || !Number.isFinite(Date.parse(e.alertAt)))) throw new Error('Invalid custom alert date.')
  }
}

export function deadline(entry, alerts = defaultAlerts) {
  return entry.date ? new Date(entry.date + 'T' + (entry.time || alerts.anchor)).getTime() : null
}

export function reminderTimes(entry, alerts = defaultAlerts) {
  if (!entry.date || entry.missed || entry.score != null) return []
  const due = deadline(entry, alerts)
  const offsets = entry.alertOffsets ?? alerts.offsets
  const times = offsets.map(offset => due - offset * 60000)
  const custom = entry.alertAt && Date.parse(entry.alertAt)
  if (custom && custom <= due) times.push(custom)
  return [...new Set(times)].sort((a, b) => a - b)
}

export function buildReminders(data, now = Date.now(), grace = 0) {
  const prefs = data.alerts ?? defaultAlerts
  const results = []
  for (const e of data.entries) {
    const due = deadline(e, prefs)
    if (due === null || due < now - grace) continue
    const course = data.courses.find(c => c.id === e.courseId)
    if (data.archivedTerms?.includes(course?.term||data.term)) continue
    const when = new Date(due).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short',
      ...(e.time ? { hour: '2-digit', minute: '2-digit' } : {}) })
    for (const at of reminderTimes(e, prefs)) {
      if (at < now - grace) continue
      results.push({ at, id: e.id + '-' + at, entryId: e.id, title: e.title, body: [course?.shortName || course?.name, when, e.venue].filter(Boolean).join(' · ') })
    }
  }
  return results.sort((a, b) => a.at - b.at)
}

// Use absolute UTC triggers so a date-only VEVENT does not fire at midnight.
export function alarmLines(entry, alerts) {
  if (!alerts && !entry.alertOffsets && !entry.alertAt) return []
  return reminderTimes(entry, alerts).flatMap(at => [
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Orion deadline',
    'TRIGGER;VALUE=DATE-TIME:' + new Date(at).toISOString().replace(/[-:]|\.\d{3}/g, ''), 'END:VALARM',
  ])
}
