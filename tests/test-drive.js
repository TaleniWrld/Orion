import {test} from 'node:test'
import assert from 'node:assert/strict'
import {browserTransfer, folderRequest} from '../src/drive.js'
import {backupResources, readResourceBackup} from '../src/resource-store.js'
import {direction} from '../src/sync.js'
import {parseBackup} from '../src/portability.js'

const empty = '"empty"'
function directory() {
  let file
  const handle = {
    getFile: async () => file,
    async createWritable() {
      let staged
      return {
        write: async blob => { staged = blob; folder.onWrite?.() },
        close: async () => { file = staged },
        abort: async () => { staged = null },
      }
    }
  }
  const folder = {
    async getFileHandle(name, options) {
      if(name==='Studyhall.sync.zip')throw new DOMException('Missing','NotFoundError')
      assert.equal(name,'Orion.sync.zip')
      if (!file && !options?.create) throw new DOMException('Missing','NotFoundError')
      file ??= new Blob()
      return handle
    },
    replace: blob => { file = blob },
  }
  return folder
}

test('folder snapshots stay restorable as ZIPs even with no attachments', async () => {
  const data = {program:'Example',school:'Test',term:'New',activeId:null,courses:[],entries:[],contacts:[]}
  const backup = await backupResources(data, undefined, true)
  assert.equal(backup.extension, 'zip')
  assert.equal((await backupResources(data)).extension,'json')
  const folder = directory()
  const {tag:before} = await browserTransfer(folder,'HEAD')
  assert.equal(before,empty)
  const {tag} = await browserTransfer(folder,'PUT',new Blob([backup.content]),before)
  assert.match(tag,/^"[a-f0-9]{64}"$/)
  const copy = await browserTransfer(folder,'GET')
  assert.equal(copy.tag,tag)
  const {json} = await readResourceBackup(await copy.response.blob())
  assert.deepEqual(parseBackup(json),data)
  assert.equal(direction({},'local',tag),'initialPull')
})

test('stale writes and a change during staging preserve the other copy', async () => {
  const folder = directory()
  const data = new Blob(['one'])
  const {tag} = await browserTransfer(folder,'PUT',data,empty)
  await assert.rejects(browserTransfer(folder,'PUT',data,empty),/changed/)
  folder.onWrite = () => folder.replace(new Blob(['other edit']))
  await assert.rejects(browserTransfer(folder,'PUT',new Blob(['two']),tag),/changed/)
  const remote = await browserTransfer(folder,'GET')
  assert.equal(await remote.response.text(),'other edit')
  const config = {revision:tag,hash:'local'}
  assert.equal(direction(config,'new',remote.tag),'conflict')
  assert.equal(direction(config,'local',empty),'conflict')
})

test('unavailable storage and oversized snapshots never start a write', async () => {
  const denied = {getFileHandle:async()=>{throw new DOMException('Access denied','NotAllowedError')}}
  await assert.rejects(browserTransfer(denied,'HEAD'),/Access denied/)
  const size = 64 * 1024 * 1024 + 1
  await assert.rejects(folderRequest({},'PUT',{size},empty),/64 MB/)
  const folder = directory()
  folder.replace({size})
  await assert.rejects(browserTransfer(folder,'HEAD'),/64 MB/)
})

test('a linked Studyhall folder stays in use and competing filenames stop sync',async()=>{
  const existing=directory()
  await browserTransfer(existing,'PUT',new Blob(['old']),empty)
  const folder={getFileHandle:async name=>{
    if(name==='Orion.sync.zip')throw new DOMException('Missing','NotFoundError')
    return existing.getFileHandle('Orion.sync.zip')
  }}
  const before=await browserTransfer(folder,'GET')
  assert.equal(await before.response.text(),'old')
  await browserTransfer(folder,'PUT',new Blob(['new']),before.tag)
  assert.equal(await (await browserTransfer(folder,'GET')).response.text(),'new')
  folder.getFileHandle=()=>existing.getFileHandle('Orion.sync.zip')
  await assert.rejects(browserTransfer(folder,'HEAD'),/Two sync archives/)
})
