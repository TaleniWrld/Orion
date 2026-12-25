import React, { useState, useEffect, useRef } from 'react'
import { Bell, BellOff, Check, Download, Plus, X } from 'lucide-react'
import { useDashboard, download } from './model'
import { calendarFile } from './portability'
import { buildReminders, defaultAlerts, alertLabel, presets, deadline } from './reminders'

export const nativeBridge = window.webkit?.messageHandlers?.studyhall
const readPermission = () => nativeBridge ? 'default' : (window.Notification?.permission ?? 'unavailable')
const shortTime = at => new Date(at).toLocaleString('en-GB', { month:'short', day:'numeric', hour:'2-digit', minute:'2-digit' })

// The native app owns its alert queue. In the browser, check due alerts when
// active and on resume. Persist receipts separately to keep other tabs quiet.
export function useAlerts(data, silent=false) {
  const [permission, setPermission] = useState(readPermission)
  const [error, setError] = useState('')
  const [due, setDue] = useState([])
  const seen = useRef(new Map())
  const alerts = data.alerts ?? defaultAlerts
  useEffect(() => {
    if (silent) return
    function nativeStatus(event) {
      setPermission(event.detail.permission)
      setError(event.detail.error || '')
    }
    const refresh = () => {
      if (nativeBridge) nativeBridge.postMessage({action: 'status'})
      else setPermission(readPermission())
    }
    window.addEventListener('studyhall-notifications', nativeStatus)
    window.addEventListener('focus', refresh)
    refresh()
    return () => {
      window.removeEventListener('studyhall-notifications', nativeStatus)
      window.removeEventListener('focus', refresh)
    }
  }, [silent])
  useEffect(() => {
    if (silent) return
    if (nativeBridge) {
      if (permission === 'granted') {
        const reminders = alerts.enabled ? buildReminders(data).map(({id, at, title, body}) => ({id,at,title,body})) : []
        nativeBridge.postMessage({ action:'schedule', reminders })
      }
      return
    }
    if (!alerts.enabled) { setDue([]); return }
    function tick() {
      const now = Date.now()
      const events = buildReminders(data, now, 60 * 60000).filter(r => r.at <= now)
      if (!events.length) return
      const key = 'studyhall:delivered'
      let previous = {}
      try { previous = JSON.parse(localStorage.getItem(key)) || {} } catch { /* in-memory receipts still work */ }
      const arrivals = events.filter(r => !seen.current.has(r.id) && !previous[r.id])
      if (!arrivals.length) return
      setDue(arrivals)
      for (const {id,title,body} of arrivals) {
        seen.current.set(id, now)
        previous[id] = now
        if (permission !== 'granted') continue
        const options = { body, tag:id, icon:document.querySelector('link[rel="icon"]')?.href }
        const fallback = () => setError('System alert unavailable. Check notification permissions.')
        if (navigator.serviceWorker?.controller) {
          navigator.serviceWorker.ready.then(reg => reg.showNotification(title, options)).catch(fallback)
        } else {
          try { new Notification(title, options) } catch { fallback() }
        }
      }
      try {
        localStorage.setItem(key, JSON.stringify(Object.fromEntries(Object.entries(previous).filter(([, t]) => now - t < 86400000))))
      } catch { /* storage may be unavailable */ }
    }
    tick()
    const timer = setInterval(tick, 15000)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick) }
  }, [data, permission, alerts.enabled, silent])
  async function request() {
    if (silent) return
    if (nativeBridge) nativeBridge.postMessage({action:'request'})
    else if (window.Notification?.requestPermission) {
      try { setPermission(await Notification.requestPermission()) }
      catch { setError('This browser could not enable notifications.') }
    }
  }
  return { permission, error, due, request, dismiss: () => setDue([]) }
}

export function AlertBanner() {
  const { alerts, open } = useDashboard()
  if (!alerts.due.length) return null
  return <div className="alert-banner" role="status">
    <Bell size={18}/>
    <button onClick={() => { alerts.dismiss(); open('reminders') }}>
      {alerts.due[0].title} · {alerts.due[0].body}{alerts.due.length > 1 && ' +' + (alerts.due.length - 1)}
    </button>
    <button className="icon" aria-label="Dismiss reminder" onClick={alerts.dismiss}><X/></button>
  </div>
}

function Offsets({ value, onChange }) {
  const [custom, setCustom] = useState(false)
  const [quantity, setQuantity] = useState('2')
  const [unit, setUnit] = useState(1440)
  const minutes = Number(quantity) * unit
  function toggle(n) {
    onChange(value.includes(n) ? value.filter(x => x !== n) : [...value, n].sort((a,b) => b-a))
  }
  return <div className="offsets">
    <div className="alert-options">
      {[...new Set([...presets, ...value])].sort((a,b) => b-a).map(n =>
        <button key={n} type="button" aria-pressed={value.includes(n)} onClick={() => toggle(n)}>
          {value.includes(n) && <Check size={13}/>}{alertLabel(n)}
        </button>)}
      <button type="button" aria-expanded={custom} onClick={() => setCustom(!custom)}><Plus size={14}/>Custom</button>
    </div>
    {custom && <div className="custom-lead">
      <input aria-label="Custom duration" type="number" min="1" step="1" max={525600/unit} value={quantity} onChange={e => setQuantity(e.target.value)}/>
      <select aria-label="Time unit" value={unit} onChange={e => setUnit(Number(e.target.value))}>
        <option value="1440">Days before</option><option value="60">Hours before</option><option value="1">Minutes before</option>
      </select>
      <button type="button" className="soft" disabled={!(Number.isInteger(+quantity) && minutes > 0 && minutes <= 525600) || value.includes(minutes)}
        onClick={() => { toggle(minutes); setCustom(false) }}>Add</button>
    </div>}
    {!value.length && <small>No relative alerts selected.</small>}
  </div>
}

export function EntryAlerts({item, change}) {
  const { data } = useDashboard()
  const prefs = data.alerts ?? defaultAlerts
  const mode = item.alertOffsets === undefined ? 'default' : item.alertMode === 'custom' || item.alertAt || item.alertOffsets.length ? 'custom' : 'off'
  function changeMode(e) {
    const v = e.target.value
    change({ ...item, alertMode:v, alertOffsets: v === 'default' ? undefined : v === 'off' ? [] : [...prefs.offsets], alertAt: '' })
  }
  return <div className="stack reminder-fields">
    <label>Deadline reminders<select value={mode} onChange={changeMode}>
      <option value="default">Use defaults</option>
      <option value="custom">Custom reminders</option>
      <option value="off">Off for this entry</option>
    </select></label>
    {mode === 'custom' && <>
      <Offsets value={item.alertOffsets} onChange={alertOffsets => change({ ...item, alertOffsets })}/>
      <label>Or add an exact date and time<input type="datetime-local" value={item.alertAt || ''} disabled={!item.date}
        max={item.date ? item.date + 'T' + (item.time || prefs.anchor) : undefined}
        onChange={e => change({...item, alertAt:e.target.value})}/></label>
    </>}
    {mode !== 'off' && <small className="hint">{!item.date ? 'Set a date to schedule alerts.' :
      (!prefs.enabled ? 'Turn notifications on from the bell in the top bar. ' : '') +
      (!item.time ? 'No time set. Alerts count back from ' + prefs.anchor + '. ' : '') +
      (mode === 'default' ? prefs.offsets.map(alertLabel).join(', ') : '')}</small>}
  </div>
}

export function ReminderSettings() {
  const { data, alerts, update, close } = useDashboard()
  const [prefs, setPrefs] = useState(data.alerts ?? defaultAlerts)
  const [time, setTime] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setTime(Date.now()), 30000)
    return () => clearInterval(timer)
  }, [])
  const queue = buildReminders({ ...data, alerts:prefs }, time)
  const events = data.entries.filter(e => !data.archivedTerms?.includes(data.courses.find(c=>c.id===e.courseId)?.term||data.term) && deadline(e,prefs) >= time && !e.missed && e.score == null)
  const { permission } = alerts
  function save(e) {
    e.preventDefault()
    update({ alerts:prefs }, 'Reminder settings saved')
    if (prefs.enabled && permission === 'default') alerts.request()
    close()
  }
  return <form className="stack" onSubmit={save}>
    <label className="switch-row"><span>{prefs.enabled ? <Bell size={19}/> : <BellOff size={19}/>}Deadline notifications</span>
      <input type="checkbox" role="switch" checked={prefs.enabled} onChange={e => setPrefs({...prefs,enabled:e.target.checked})}/>
    </label>
    <p className="hint">{nativeBridge ? 'Allow notifications on your Mac to receive scheduled alerts when Orion is closed.' :
      'Web alerts run while Orion is open. For alerts when closed, export upcoming deadlines and import them into a calendar that supports alarms.'}</p>
    {prefs.enabled && permission === 'default' && <p className="hint">When you save, your device may ask for notification permission.</p>}
    {prefs.enabled && permission === 'denied' && <p className="warning">Notifications are blocked. Allow them in {nativeBridge ? 'System Settings' : 'your browser’s site settings'}.</p>}
    {prefs.enabled && permission === 'unavailable' && <p className="warning">This browser only supports in-app reminders.</p>}
    {alerts.error && <p className="error">{alerts.error}</p>}
    <h3>Remind me</h3>
    <Offsets value={prefs.offsets} onChange={offsets => setPrefs({...prefs, offsets})}/>
    <label>Use this time for deadlines without a time<input required type="time" value={prefs.anchor} onChange={e => setPrefs({...prefs, anchor:e.target.value})}/></label>
    <p className="hint">Choose multiple alerts or change them per assessment. Marked work is skipped.</p>
    <div className="alert-list"><h3>{prefs.enabled ? 'Next alerts' : 'Schedule preview'}</h3>
      {!queue.length && <p className="muted">No future reminders. Add a dated assessment or change your timing.</p>}
      {queue.slice(0,5).map(row => <div key={row.id}><span><b>{row.title}</b><small>{row.body}</small></span><time>{shortTime(row.at)}</time></div>)}
    </div>
    <button type="button" className="outline" disabled={!events.length} onClick={() =>
      download('orion-alerts.ics','text/calendar;charset=utf-8', calendarFile(events, data.courses, prefs))}><Download size={16}/>Export upcoming with alerts</button>
    <div className="form-actions"><button type="button" className="outline" onClick={close}>Cancel</button><button className="primary">Save reminders</button></div>
  </form>
}
