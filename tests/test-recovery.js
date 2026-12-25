import assert from 'node:assert/strict'
import test from 'node:test'
import { demoData } from '../src/demo.js'
import { createRecoveryStore } from '../src/recovery.js'
import { withoutCourse } from '../src/semester.js'

function memoryBackend() {
  const snapshots = new Map()
  const blobs = new Map()
  return {
    snapshots,
    blobs,
    listSnapshots: async () => [...snapshots.values()],
    getSnapshot: async id => snapshots.get(id),
    putSnapshot: async snap => { snapshots.set(snap.id, snap) },
    deleteSnapshot: async id => { snapshots.delete(id) },
    hasBlob: async key => blobs.has(key),
    getBlob: async key => blobs.get(key),
    putBlob: async (key, bytes) => { blobs.set(key, bytes) },
    deleteBlob: async key => { blobs.delete(key) },
    listBlobKeys: async () => [...blobs.keys()],
  }
}

test('recovery snapshots deduplicate blobs and restore deleted courses with attached files intact', async () => {
  const backend = memoryBackend()
  const payload = new TextEncoder().encode('fake pdf content bytes')
  const liveFiles = new Map([['file-1', new Blob([payload])]])
  let clock = 1_700_000_000_000
  let seq = 0
  const store = createRecoveryStore(backend, {
    now: () => (clock += 10000),
    makeId: () => 'snap-' + (++seq),
    readFile: async row => liveFiles.get(row.fileId),
    writeFiles: async pairs => { for (const [id, blob] of pairs) liveFiles.set(id, blob) },
  })

  const demo = demoData(new Date('2026-09-01T10:00:00'))
  const withFile = {
    ...demo,
    resources: [{
      id: 'res-1', courseId: 'math', chapterId: 'math0', title: 'Lecture PDF',
      category: 'Lecture notes', kind: 'file', fileId: 'file-1', filename: 'lecture.pdf',
      size: payload.byteLength, url: '',
    }],
  }

  const snap1 = await store.captureSnapshot(withFile, 'Before deleting Applied Mathematics', { force: true })
  assert.equal(snap1.fileCount, 1)
  assert.equal(backend.blobs.size, 1)

  // Capturing again reuses the existing blob without duplicating bytes.
  const snap2 = await store.captureSnapshot({ ...withFile, term: 'Semester 2, 2026' }, 'Automatic backup', { force: true })
  assert.ok(snap2)
  assert.equal(backend.blobs.size, 1)

  // Deleting the course and live file must leave the snapshot recoverable.
  const deleted = withoutCourse(withFile, 'math')
  liveFiles.delete('file-1')
  assert.ok(!deleted.courses.some(c => c.id === 'math'))

  const { data: restored } = await store.restoreSnapshot(snap1.id)
  assert.ok(restored.courses.some(c => c.id === 'math'))
  const restoredRes = restored.resources.find(r => r.id === 'res-1')
  assert.ok(restoredRes)
  assert.notEqual(restoredRes.fileId, 'file-1')
  const bytes = new Uint8Array(await liveFiles.get(restoredRes.fileId).arrayBuffer())
  assert.deepEqual(bytes, payload)

  // Export snapshot produces a ZIP backup containing the preserved file.
  const exported = await store.exportSnapshot(snap1.id)
  assert.equal(exported.extension, 'zip')
  assert.ok(exported.content.byteLength > payload.byteLength)

  // Deleting the snapshots garbage-collects unreferenced blobs.
  await store.deleteSnapshot(snap1.id)
  assert.equal(backend.blobs.size, 1)
  await store.deleteSnapshot(snap2.id)
  assert.equal(backend.blobs.size, 0)
})
