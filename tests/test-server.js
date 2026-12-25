import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Readable} from 'node:stream'
import {randomUUID} from 'node:crypto'
import {syncServer} from '../server/sync.js'

const token=randomUUID(),origin='https://study.example.org'
function fixture(t){
  const folder=mkdtempSync(join(tmpdir(),'studyhall-sync-test-'))
  t.after(()=>rmSync(folder,{recursive:true,force:true}))
  return ()=>syncServer({folder,token,origin,site:null})
}
// Drive the request handler with Node streams without binding a network port.
function request(server,method='GET',extra={},body=''){
  const req=Readable.from([Buffer.from(body)])
  Object.assign(req,{method,url:'/api/workspace',headers:{authorization:'Bearer '+token,origin,...extra}})
  return new Promise(resolve=>{
    const headers={}
    let status
    server.emit('request',req,{setHeader(k,v){headers[k]=v},writeHead(s){status=s},
      end(content){resolve({status,tag:headers.ETag,body:content.toString()})}})
  })
}
test('private sync checks access and requires a matching revision',async t=>{
  const server=fixture(t)()
  assert.equal((await request(server,'GET',{authorization:''})).status,401)
  assert.equal((await request(server,'GET',{origin:'https://unknown.example'})).status,403)
  assert.equal((await request(server,'PUT',{},'x')).status,412)
  assert.equal((await request(server,'GET')).status,204)
  assert.equal((await request(server,'HEAD')).tag,'"empty"')
})
test('simultaneous edits commit only once and the selected snapshot survives restart', async t=>{
  const boot=fixture(t),server=boot()
  const writes=await Promise.all(['left','right'].map(value=>request(server,'PUT',{'if-match':'"empty"'},value)))
  assert.deepEqual(writes.map(r=>r.status).sort(),[204,412])
  const index=writes.findIndex(r=>r.status===204)
  const fresh=await request(boot())
  assert.equal(fresh.body,['left','right'][index])
  assert.equal(fresh.tag,writes[index].tag)
})

