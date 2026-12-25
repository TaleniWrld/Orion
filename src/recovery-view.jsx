import React, { useEffect, useState } from 'react'
import { Download, History, RotateCcw, Save, Trash2 } from 'lucide-react'
import { useDashboard, download } from './model'
import { captureSnapshot, deleteSnapshot, listSnapshots, restoreSnapshot, exportSnapshot } from './recovery'

const formatBytes = size => {
  if (size < 1024) return size + ' B'
  if (size < 1024 ** 2) return Math.ceil(size / 1024) + ' KB'
  return Number((size / 1024 ** 2).toFixed(1)) + ' MB'
}

export function RecoveryPanel({ standalone = false }) {
  const { data, update, go, demo, notify } = useDashboard()
  const [snapshots, setSnapshots] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmId, setConfirmId] = useState(null)

  async function refresh() {
    try {
      setSnapshots(await listSnapshots())
      setError('')
    } catch (err) {
      setError(err.message)
    }
  }

  useEffect(() => { if (!demo) refresh() }, [demo])

  if (demo) return null

  const enabled = data.autoBackup !== false

  async function saveNow() {
    setBusy(true)
    setError('')
    try {
      await captureSnapshot(data, 'Manual backup', { force: true })
      await refresh()
      notify?.('Recovery snapshot saved')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function restore(id) {
    if (confirmId !== id) { setConfirmId(id); return }
    setBusy(true)
    setError('')
    try {
      if (data.courses.length) {
        await captureSnapshot(data, 'Before recovery', { force: true }).catch(() => {})
      }
      const { data: restored } = await restoreSnapshot(id)
      update(restored, 'Snapshot restored', true)
      setConfirmId(null)
      go('Semester')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function downloadSnap(id) {
    setBusy(true)
    setError('')
    try {
      const { content, mime, filename } = await exportSnapshot(id)
      download(filename, mime, content)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function remove(id) {
    setBusy(true)
    setError('')
    try {
      await deleteSnapshot(id)
      await refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return <div className={standalone ? 'stack' : 'stack recovery-section'}>
    {!standalone && <h3><History size={16}/> Automatic backups &amp; recovery</h3>}
    {!standalone && <label className="switch-row">
      <span>Save automatic local snapshots</span>
      <input type="checkbox" checked={enabled} onChange={e => update({ autoBackup: e.target.checked })}/>
    </label>}
    <p className="hint">Orion keeps rolling local snapshots and saves a safety point before deleting a course, restoring a backup or pulling cloud changes. Attached files are preserved inside recovery snapshots.</p>
    <div className="actions">
      <button type="button" className="outline" disabled={busy} onClick={saveNow}>
        <Save size={15}/>Save snapshot now
      </button>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {snapshots.length > 0 ? <div className="recovery-list">
      {snapshots.map(s => <div key={s.id} className="recovery-item">
        <div>
          <b>{s.reason}</b>
          <small>{new Date(s.createdAt).toLocaleString()} · {s.courseCount} course{s.courseCount === 1 ? '' : 's'} · {s.entryCount} entries{s.noteCount ? ' · ' + s.noteCount + ' notes' : ''}{s.fileCount ? ' · ' + s.fileCount + ' file' + (s.fileCount === 1 ? '' : 's') : ''} · {formatBytes(s.size)}</small>
        </div>
        <div className="recovery-actions">
          <button type="button" className={confirmId === s.id ? 'danger' : 'outline'} disabled={busy} onClick={() => restore(s.id)}>
            <RotateCcw size={13}/>{confirmId === s.id ? 'Confirm restore' : 'Restore'}
          </button>
          <button type="button" className="icon" title="Export snapshot" aria-label="Export snapshot" disabled={busy} onClick={() => downloadSnap(s.id)}>
            <Download size={15}/>
          </button>
          <button type="button" className="icon delete" title="Delete snapshot" aria-label="Delete snapshot" disabled={busy} onClick={() => remove(s.id)}>
            <Trash2 size={15}/>
          </button>
        </div>
      </div>)}
    </div> : <p className="muted">No local recovery snapshots saved yet.</p>}
  </div>
}
