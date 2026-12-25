import { parseBackup } from './portability.js'
import { backupResources, readResourceFile, restoreResourceFiles, writeResourceFiles } from './resource-store.js'

const MAX_AUTO = 12
const MAX_SAFETY = 8
const DAY_MS = 24 * 60 * 60 * 1000
const COOLDOWN_MS = 5 * 60 * 1000

async function sha256(text) {
  const bytes = new TextEncoder().encode(text)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
}

const isAutoReason = reason => reason === 'Daily backup' || reason === 'Automatic backup'
const metaOf = ({ data, ...rest }) => rest

export function createRecoveryStore(backend, {
  readFile = readResourceFile,
  writeFiles = writeResourceFiles,
  now = () => Date.now(),
  makeId = () => crypto.randomUUID(),
} = {}) {
  async function garbageCollect() {
    const snapshots = await backend.listSnapshots()
    const keep = new Set()
    for (const snap of snapshots) {
      for (const ref of snap.fileRefs ?? []) keep.add(ref.fileId)
    }
    const blobKeys = await backend.listBlobKeys()
    for (const key of blobKeys) {
      if (!keep.has(key)) await backend.deleteBlob(key)
    }
  }

  async function prune() {
    const all = (await backend.listSnapshots()).sort((a, b) => b.createdAt - a.createdAt)
    const auto = []
    const safety = []
    for (const snap of all) {
      if (snap.auto) auto.push(snap)
      else safety.push(snap)
    }
    const remove = [...auto.slice(MAX_AUTO), ...safety.slice(MAX_SAFETY)]
    for (const snap of remove) await backend.deleteSnapshot(snap.id)
    if (remove.length) await garbageCollect()
  }

  async function listSnapshots() {
    const all = await backend.listSnapshots()
    return all.map(metaOf).sort((a, b) => b.createdAt - a.createdAt)
  }

  async function captureSnapshot(data, reason = 'Manual backup', { force = false, onlyIfDue = false } = {}) {
    const json = JSON.stringify(data)
    const hash = await sha256(json)
    const existing = (await backend.listSnapshots()).sort((a, b) => b.createdAt - a.createdAt)
    const latest = existing[0]
    const timestamp = now()
    if (!force) {
      if (latest && latest.hash === hash) return null
      if (onlyIfDue && latest) {
        const elapsed = timestamp - latest.createdAt
        const latestAuto = existing.find(s => s.auto)
        if (elapsed < COOLDOWN_MS) return null
        if (latestAuto && timestamp - latestAuto.createdAt < DAY_MS && latestAuto.hash === hash) return null
      }
    }
    const attachments = (data.resources ?? []).filter(r => r.kind === 'file')
    const fileRefs = []
    let bytes = json.length
    for (const row of attachments) {
      const present = await backend.hasBlob(row.fileId)
      if (!present) {
        const file = await readFile(row)
        const buffer = new Uint8Array(await file.arrayBuffer())
        await backend.putBlob(row.fileId, buffer)
      }
      fileRefs.push({ fileId: row.fileId, size: row.size })
      bytes += row.size
    }
    const snap = {
      id: makeId(),
      createdAt: timestamp,
      reason,
      auto: isAutoReason(reason),
      courseCount: data.courses?.length ?? 0,
      entryCount: data.entries?.length ?? 0,
      noteCount: data.notes?.length ?? 0,
      fileCount: attachments.length,
      size: bytes,
      hash,
      fileRefs,
      data: json,
    }
    await backend.putSnapshot(snap)
    await prune()
    return metaOf(snap)
  }

  async function restoreSnapshot(id) {
    const snap = await backend.getSnapshot(id)
    if (!snap) throw new Error('That recovery snapshot is no longer available.')
    const parsed = parseBackup(snap.data)
    const files = {}
    for (const ref of snap.fileRefs ?? []) {
      const blob = await backend.getBlob(ref.fileId)
      if (!blob || blob.byteLength !== ref.size) {
        throw new Error('A file attached to this snapshot is missing or incomplete.')
      }
      files['files/' + ref.fileId] = blob
    }
    const restored = await restoreResourceFiles(parsed, files, writeFiles)
    return { data: restored, snapshot: metaOf(snap) }
  }

  async function exportSnapshot(id) {
    const snap = await backend.getSnapshot(id)
    if (!snap) throw new Error('That recovery snapshot is no longer available.')
    const parsed = parseBackup(snap.data)
    const readFromBlobs = async row => {
      const blob = await backend.getBlob(row.fileId)
      if (!blob || blob.byteLength !== row.size) {
        throw new Error('A file attached to this snapshot is missing or incomplete.')
      }
      return new Blob([blob])
    }
    const packed = await backupResources(parsed, readFromBlobs)
    const date = new Date(snap.createdAt).toISOString().slice(0, 10)
    return { ...packed, filename: `orion-recovery-${date}.${packed.extension}` }
  }

  async function deleteSnapshot(id) {
    await backend.deleteSnapshot(id)
    await garbageCollect()
  }

  async function clearSnapshots() {
    for (const snap of await backend.listSnapshots()) await backend.deleteSnapshot(snap.id)
    await garbageCollect()
  }

  return { listSnapshots, captureSnapshot, restoreSnapshot, exportSnapshot, deleteSnapshot, clearSnapshots }
}

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('studyhall-recovery', 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains('snapshots')) db.createObjectStore('snapshots', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs')
    }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => resolve(req.result)
  })
}

async function runTx(storeName, mode, fn) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    let tx
    try {
      tx = db.transaction(storeName, mode)
      const request = fn(tx.objectStore(storeName))
      tx.oncomplete = () => { db.close(); resolve(request?.result) }
      tx.onabort = () => { db.close(); reject(tx.error) }
      tx.onerror = () => { db.close(); reject(tx.error) }
    } catch (err) {
      tx?.abort()
      db.close()
      reject(err)
    }
  }).catch(error => {
    if (error?.name === 'QuotaExceededError') {
      throw new Error('Local recovery storage is full. Delete old snapshots or export a backup.')
    }
    throw new Error('Local recovery storage is unavailable on this browser.')
  })
}

const indexedBackend = {
  listSnapshots: () => runTx('snapshots', 'readonly', s => s.getAll()),
  getSnapshot: id => runTx('snapshots', 'readonly', s => s.get(id)),
  putSnapshot: snap => runTx('snapshots', 'readwrite', s => s.put(snap)),
  deleteSnapshot: id => runTx('snapshots', 'readwrite', s => s.delete(id)),
  hasBlob: async key => (await runTx('blobs', 'readonly', s => s.getKey(key))) !== undefined,
  getBlob: key => runTx('blobs', 'readonly', s => s.get(key)),
  putBlob: (key, bytes) => runTx('blobs', 'readwrite', s => s.put(bytes, key)),
  deleteBlob: key => runTx('blobs', 'readwrite', s => s.delete(key)),
  listBlobKeys: () => runTx('blobs', 'readonly', s => s.getAllKeys()),
}

const defaultStore = createRecoveryStore(indexedBackend)

export const listSnapshots = (...args) => defaultStore.listSnapshots(...args)
export const captureSnapshot = (...args) => defaultStore.captureSnapshot(...args)
export const restoreSnapshot = (...args) => defaultStore.restoreSnapshot(...args)
export const exportSnapshot = (...args) => defaultStore.exportSnapshot(...args)
export const deleteSnapshot = (...args) => defaultStore.deleteSnapshot(...args)
export const clearSnapshots = (...args) => defaultStore.clearSnapshots(...args)
