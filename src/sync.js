import {backupResources,readResourceBackup,restoreResourceFiles} from './resource-store.js'
import {folderRequest} from './drive.js'
import {parseBackup} from './portability.js'

export function endpoint(input) {
  const url=new URL(input)
  const loopback=['localhost','127.0.0.1','[::1]'].includes(url.hostname)
  if((url.protocol!=='https:' && !(loopback&&url.protocol==='http:'))||url.username||url.password||url.pathname!=='/'||url.hash||url.search)
    throw Error('Enter an HTTPS server origin, without a path or account details.')
  return url.origin+'/api/workspace'
}
export async function request(config,method='HEAD',body,revision){
  if(config.kind==='folder')return folderRequest(config,method,body,revision)
  const headers={Authorization:'Bearer '+config.token}
  if(revision)headers['If-Match']=revision
  const response=await fetch(endpoint(config.origin),{headers,method,body,redirect:'error',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(60000)})
  if(response.status===412)throw Error('The server changed during transfer. Check both copies again.')
  if(response.status===401)throw Error('Incorrect sync key.')
  if(response.status===413)throw Error('This workspace exceeds the 64 MB sync limit.')
  const tag=response.headers.get('etag')
  if(!response.ok||!tag||!/^"(empty|[0-9a-f-]{36})"$/.test(tag))throw Error('Orion sync server unavailable. Check the server address.')
  return {response,tag}
}
export async function fingerprint(data){
  const {activeId,studyTerm,...shared}=data
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(shared)))
  return Array.from(new Uint8Array(bytes)).join('-')
}
export function direction(config,hash,tag) {
  if(!config.revision)return tag==='"empty"'?'initialPush':'initialPull'
  if(tag===config.revision)return config.hash===hash?'current':'push'
  if(hash!==config.hash||tag==='"empty"')return 'conflict'
  return 'pull'
}
export async function uploadWorkspace(config,data,tag){
  const {content}=await backupResources(data,undefined,config.kind==='folder',true)
  return (await request(config,'PUT',new Blob([content]),tag)).tag
}
export async function downloadWorkspace(config,tag,local){
  const result=await request(config,'GET')
  if(result.tag!==tag || result.response.status===204)throw Error('Remote copy changed. Check again.')
  const {json,files}=await readResourceBackup(await result.response.blob())
  const data=parseBackup(json)
  const active=data.courses.find(c=>c.id===local.activeId&&!data.archivedTerms?.includes(c.term||data.term))
  if(active){data.activeId=active.id;data.studyTerm=active.term||data.term}
  if(data.alerts)data.alerts.enabled=!!local.alerts?.enabled
  return restoreResourceFiles(data,files)
}
