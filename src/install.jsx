import React, { useEffect, useState } from 'react'
import { Download, CheckCircle2 } from 'lucide-react'

const localFile = location.protocol === 'file:'
const native = localFile || Boolean(window.webkit?.messageHandlers?.studyhall)
const standalone = () => native || matchMedia('(display-mode: standalone)').matches || navigator.standalone
let readyToInstall = null
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault()
  readyToInstall = e
  window.dispatchEvent(new Event('studyhall-ready'))
})
window.addEventListener('appinstalled', () => {
  readyToInstall = null
  window.dispatchEvent(new Event('studyhall-ready'))
})
let waitingWorker = null
function markWaiting(worker) {
  if (!worker) return
  waitingWorker = worker
  window.dispatchEvent(new Event('studyhall-update'))
}
if (import.meta.env.PROD && !native && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').then(reg => {
    if (reg.waiting && navigator.serviceWorker.controller) markWaiting(reg.waiting)
    reg.addEventListener('updatefound', () => {
      const installing = reg.installing
      if (!installing) return
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) markWaiting(installing)
      })
    })
  }).catch(error => console.warn('Offline setup unavailable', error)))
}

export function useSwUpdate() {
  const [updateReady, setUpdateReady] = useState(() => Boolean(waitingWorker))
  useEffect(() => {
    const onUpdate = () => setUpdateReady(Boolean(waitingWorker))
    window.addEventListener('studyhall-update', onUpdate)
    return () => window.removeEventListener('studyhall-update', onUpdate)
  }, [])
  function applyUpdate() {
    if (!waitingWorker) { location.reload(); return }
    let reloaded = false
    navigator.serviceWorker?.addEventListener('controllerchange', () => {
      if (reloaded) return
      reloaded = true
      location.reload()
    })
    waitingWorker.postMessage('SKIP_WAITING')
  }
  return { updateReady, applyUpdate }
}

export function InstallApp() {
  const [, refresh] = useState(0)
  const [offline, setOffline] = useState(native)
  useEffect(() => {
    const rerender = () => refresh(n => n + 1)
    if (!native && import.meta.env.PROD && navigator.serviceWorker) navigator.serviceWorker.ready.then(() => setOffline(true))
    window.addEventListener('studyhall-ready', rerender)
    return () => window.removeEventListener('studyhall-ready', rerender)
  }, [])
  if (localFile) return <p className="hint">Orion runs offline. Use the same browser profile and file location to keep your workspace available. Export a backup before moving it.</p>
  if (native) return <p className="hint">Orion for Mac runs offline. Keep a recent backup before moving to a different device.</p>
  return <div className="install">
    {standalone() ? <h3>Installed on this device</h3> :
      readyToInstall ? <button type="button" className="outline" onClick={async () => {
        const prompt = readyToInstall
        readyToInstall = null
        await prompt.prompt()
        refresh(n => n + 1)
      }}><Download size={17}/>Install Orion</button> : <>
        <h3>Install Orion</h3>
        <p className="hint">Use your browser’s install option. On iPhone or iPad, choose Share → Add to Home Screen in Safari.</p>
      </>}
    {offline && <small><CheckCircle2 size={15}/>Available offline</small>}
    {!import.meta.env.PROD && <small>Offline mode is available in the production build.</small>}
  </div>
}
