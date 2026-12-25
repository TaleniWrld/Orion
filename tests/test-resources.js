import test from 'node:test'
import assert from 'node:assert/strict'
import { zipSync } from 'fflate'
import {
  backupResources, cleanupResources, pruneResources, readResourceBackup, restoreResourceFiles,
  validateResources, webAddress,
} from '../src/resource-store.js'

const courses = [{ id: 'math', chapters: [{ id: 'limits' }] }, { id: 'art', chapters: [] }]
const link = {
  id: 'guide', courseId: 'math', chapterId: 'limits', title: 'Study guide', kind: 'link',
  url: 'https://example.org/guide', fileId: '', filename: '', size: 0, category: 'Reading',
}
const file = {
  id: 'paper', courseId: 'art', chapterId: '', title: 'Past paper', kind: 'file',
  fileId: 'first-file', filename: 'Π-studies.pdf', size: 4, url: '', category: 'Past paper',
}

test('only ordinary web links are accepted, including when restoring downloaded backups', () => {
  assert.equal(webAddress(' https://example.org/guide ').hostname, 'example.org')
  assert.equal(webAddress('http://example.org/').protocol, 'http:')
  for (const url of ['not a link', 'data:text/html,example', 'javascript:void(0)', 'file:///temp', 'https://teacher@example.org/']) {
    assert.equal(webAddress(url), null)
    assert.throws(() => validateResources({ courses, resources: [{ ...link, url }] }))
  }
})

test('rejects malformed metadata, dangling chapters and reused attachment keys', () => {
  const other = { ...file, id: 'duplicate' }
  for (const resources of [
    [file, other], [link, link], [{ ...link, title: ' ' }], [{ ...file, size: -2 }],
    [{ ...file, courseId: 'removed' }], [{ ...file, chapterId: 'limits' }],
    [{ ...file, filename: '../invalid' }], [{ ...file, fileId: 'invalid/path' }],
  ]) assert.throws(() => validateResources({ courses, resources }))
})

test('deleting a chapter moves materials to General, deleting a course drops its resources', () => {
  const before = { courses, resources: [link, file] }
  const updated = pruneResources({ ...before, courses: [{ id: 'math', chapters: [] }] })
  assert.deepEqual(updated.resources, [{ ...link, chapterId: '' }])
  assert.equal(before.resources[0].chapterId, 'limits')
  assert.doesNotThrow(() => validateResources(updated))
})

test('old backups and link libraries use JSON without filesystem or IndexedDB access', async () => {
  for (const data of [{ courses }, { courses, resources: [link] }]) {
    const { extension, content } = await backupResources(data)
    assert.equal(extension, 'json')
    const { json, files } = await readResourceBackup(new Blob([content]))
    assert.deepEqual(await restoreResourceFiles(JSON.parse(json), files), data)
    await cleanupResources(data, data)
  }
})

test('ZIP restoration keeps original file names and bytes, without overwriting prior files', async () => {
  const state = { courses, resources: [link, file] }
  const bytes = Uint8Array.of(0, 127, 194, 255)
  const backup = await backupResources(state, async () => new Blob([bytes]))
  assert.equal(backup.extension, 'zip')
  const { json, files } = await readResourceBackup(new Blob([backup.content]))
  const draft = JSON.parse(json)
  assert.deepEqual(draft, state)
  let saved
  const restored = await restoreResourceFiles(draft, files, async pairs => { saved = pairs })
  assert.equal(saved.length, 1)
  assert.notEqual(saved[0][0], file.fileId)
  assert.deepEqual(new Uint8Array(await saved[0][1].arrayBuffer()), bytes)
  assert.deepEqual(restored.resources, [link, { ...file, fileId: saved[0][0] }])
  assert.deepEqual(draft.resources, [link, file])
})

test('incomplete backups fail before writing and a failed save does not alter the source', async () => {
  const state = { courses, resources: [file] }
  const json = JSON.stringify(state)
  const badZip = zipSync({ 'studyhall.json': new TextEncoder().encode(json) }, { level: 0 })
  await assert.rejects(readResourceBackup(new Blob([badZip])), /complete ZIP/)
  await assert.rejects(readResourceBackup(new Blob([json])), /full ZIP/)
  await assert.rejects(restoreResourceFiles(state, {}, () => assert.fail('must not write')), /missing/)
  const files = { 'files/first-file': Uint8Array.of(1, 2, 3, 4) }
  await assert.rejects(restoreResourceFiles(state, files, async () => { throw new Error('No space') }), /No space/)
  assert.equal(JSON.stringify(state), json)
})

test('Studyhall and Orion archives restore without mixing manifests', async()=>{
  const data = { courses, resources:[link] }
  const payload = new TextEncoder().encode(JSON.stringify(data))
  for(const name of ['studyhall.json','orion.json']){
    const zip = zipSync({[name]:payload},{level:0})
    const {json}=await readResourceBackup(new Blob([zip]))
    assert.deepEqual(JSON.parse(json),data)
  }
  const mixed=zipSync({'orion.json':payload,'studyhall.json':payload},{level:0})
  await assert.rejects(readResourceBackup(new Blob([mixed])),/complete ZIP/)
})
