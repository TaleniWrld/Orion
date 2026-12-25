import React, { useState } from 'react'
import { Sun, Moon, Monitor, Check, Pipette } from 'lucide-react'

const themes = {Glacier:'#86dcff', Violet:'#6545dc', Ocean:'#1861c2', Forest:'#087460', Rose:'#b52f68', Ember:'#b14b15'}
const modes = {System:Monitor, Light:Sun, Dark:Moon}
const key = 'studyhall:appearance'
const system = matchMedia('(prefers-color-scheme: dark)')
let current = {mode:'System', color:themes.Glacier}
try {
  const saved = JSON.parse(localStorage.getItem(key))
  if (Object.hasOwn(modes, saved?.mode) && /^#[a-f0-9]{6}$/i.test(saved.color)) current = saved
} catch { /* Use defaults */ }

// Preserve hue while keeping accent text readable even for very light or dark custom colours.
function readable(rgb, dark) {
  let channels = rgb
  for (let i = 0; i < 32; i++) {
    const [r,g,b] = channels.map(c => c <= 10 ? c/3294.6 : ((c/255+0.055)/1.055)**2.4)
    const l = 0.2126*r + 0.7152*g + 0.0722*b
    if (dark ? l >= 0.52 : l <= 0.145) break
    channels = channels.map(c => Math.round(c*0.92 + (dark ? 20.4 : 0)))
  }
  return 'rgb(' + channels.join(',') + ')'
}
function apply() {
  const dark = current.mode === 'Dark' || (current.mode === 'System' && system.matches)
  const root = document.documentElement
  root.dataset.mode = dark ? 'dark' : 'light'
  const rgb = current.color.slice(1).match(/../g).map(c => parseInt(c,16))
  const glacier = current.color.toLowerCase() === themes.Glacier
  root.dataset.palette = glacier ? 'glacier' : 'custom'
  root.style.setProperty('--accent-text', glacier ? (dark ? themes.Glacier : '#00699b') : readable(rgb,dark))
  root.style.setProperty('--solid', glacier ? (dark ? themes.Glacier : '#0a2947') : readable(rgb,false))
  document.querySelector('meta[name="theme-color"]').content = dark || glacier ? '#071b31' : current.color
}
apply()
system.addEventListener('change', apply)
window.addEventListener('storage', e => {
  if (e.key !== key || !e.newValue) return
  try {
    const next = JSON.parse(e.newValue)
    if (Object.hasOwn(modes,next.mode) && /^#[a-f0-9]{6}$/i.test(next.color)) { current = next; apply() }
  } catch { /* Keep current colours */ }
})

export function Appearance() {
  const [prefs, setPrefs] = useState(current)
  function change(values) {
    current = {...current, ...values}
    setPrefs(current)
    apply()
    try { localStorage.setItem(key,JSON.stringify(current)) } catch { /* Session only */ }
  }
  return <section className="appearance">
    <h3>Appearance</h3>
    <div className="modes">{Object.entries(modes).map(([mode,Icon]) =>
      <button type="button" key={mode} aria-pressed={prefs.mode === mode} onClick={() => change({mode})}>
        <Icon size={16}/>{mode}
      </button>)}</div>
    <div className="swatches">
      {Object.entries(themes).map(([name,color]) =>
        <button key={name} type="button" aria-pressed={prefs.color === color} aria-label={name} title={name}
          style={{background:color,color:name==='Glacier'?'#071b31':'white'}} onClick={() => change({color})}>{prefs.color === color && <Check size={17}/>}</button>)}
      <label title="Custom accent"><Pipette size={16}/>Custom<input type="color" aria-label="Custom accent" value={prefs.color}
        onChange={e => change({color:e.target.value})}/></label>
    </div>
    <small>Appearance changes save automatically on this device.</small>
  </section>
}
