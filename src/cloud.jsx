import React,{useEffect,useRef,useState} from 'react'
import {Cloud,FolderOpen} from 'lucide-react'
import {useDashboard,storeKey} from './model'
import {request,direction,fingerprint,downloadWorkspace,uploadWorkspace,endpoint} from './sync'
import {cleanupResources} from './resource-store'
import {captureSnapshot} from './recovery'
import {chooseFolder,forgetFolder,renewAccess,supportsFolder} from './drive'
const key='studyhall:cloud-v1'
function load(){
  try{return JSON.parse(localStorage.getItem(key))||null}catch{return null}
}
export function useCloud(data,update,disabled,modal){
  const [config,save]=useState(()=>disabled?null:load())
  const [status,show]=useState('')
  const [busy,setBusy]=useState(false)
  const [pending,ask]=useState(null)
  const working=useRef(false)
  const latest=useRef()
  latest.current={data,modal,disabled}
  function reset(){
    if(!config)forgetFolder(pending?.config).catch(()=>{})
    ask(null);show('')
  }
  function disconnect(){
    forgetFolder(config).catch(()=>{})
    localStorage.removeItem(key)
    save(null);ask(null);show('')
  }
  async function run(c=config,choice=null,auto=false){
    if(!c||working.current||disabled)return
    working.current=true
    setBusy(true)
    const stale=()=>!latest.current||latest.current.disabled||latest.current.data!==data||(auto&&latest.current.modal)
    try{
      if(!auto)await renewAccess(c)
      const connection=localStorage.getItem(key)
      const localBefore=localStorage.getItem(storeKey)
      const hash=await fingerprint(data)
      const {tag}=await request(c)
      let action=direction(c,hash,tag)
      if(stale())return
      if(choice){
        if(pending?.tag!==tag||pending.hash!==hash){
          ask({...pending,tag,hash,action:config?'conflict':action})
          show('A copy changed during review. Check both copies and choose again.')
          return
        }
        action=choice
      }
      if(!['push','pull','current'].includes(action)){
        ask({config:c,tag,hash,action})
        show('Choose a copy to continue')
        return
      }
      if(localBefore!==localStorage.getItem(storeKey))throw Error('Local changes detected. Check again.')
      let revision=tag
      let nextHash=hash
      if(action==='push'){
        revision=await uploadWorkspace(c,data,tag)
      }else if(action==='pull'){
        const incoming=await downloadWorkspace(c,tag,data)
        nextHash=await fingerprint(incoming)
        if(stale()||localBefore!==localStorage.getItem(storeKey)){
          await cleanupResources(incoming,data)
          throw Error('Local changes detected. Check again.')
        }
        if(data.courses.length) await captureSnapshot(data, 'Before sync pull', { force: true }).catch(() => {})
        if(!update(incoming,'Synced from cloud',true))throw Error('Cannot save the cloud copy locally. Check device storage.')
      }
      if(!latest.current||localStorage.getItem(key)!==connection)return
      const linked={...c,hash:nextHash,revision,at:Date.now()}
      localStorage.setItem(key,JSON.stringify(linked))
      save(linked);ask(null);show('')
    }catch(err){
      if(!config&&!pending)forgetFolder(c).catch(()=>{})
      show(c.kind==='folder'?(err.message||String(err)):err.name==='TypeError'?'Could not reach the sync server. Check the URL and connection.':err.message)}
    finally{working.current=false;setBusy(false)}
  }
  useEffect(()=>()=>{latest.current=null},[])
  useEffect(()=>{
    function changed(e){if(e.key===key){save(load());ask(null);show('')}}
    window.addEventListener('storage',changed)
    return ()=>window.removeEventListener('storage',changed)
  },[])
  useEffect(()=>{
    if(disabled||!config||modal||pending)return
    const sync=()=>{if(document.visibilityState==='visible'&&(config.kind==='folder'||navigator.onLine))run(config,null,true)}
    const delay=setTimeout(sync,2200)
    const poll=setInterval(sync,45000)
    window.addEventListener('online',sync)
    window.addEventListener('focus',sync)
    return ()=>{clearTimeout(delay);clearInterval(poll);window.removeEventListener('online',sync);window.removeEventListener('focus',sync)}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[data,disabled,modal,pending,config?.id,config?.origin,config?.revision,config?.hash])
  return {config,status,busy,pending,run,disconnect,disabled,reset}
}
export function CloudSettings(){
  const {cloud,data}=useDashboard()
  const {config,pending,status,busy,disconnect,run,reset,disabled}=cloud
  const [origin,setOrigin]=useState((!pending?.config.kind&&pending?.config.origin)||(!window.webkit?.messageHandlers?.studyhall?location.origin:''))
  const [token,setToken]=useState(pending?.config.token||'')
  const [error,setError]=useState('')
  const [confirm,setConfirm]=useState('')
  const folder=(config||pending?.config)?.kind==='folder'
  const [picking,setPicking]=useState(false)
  async function pick(){
    reset();setError('');setPicking(true)
    try{
      const selected=await chooseFolder()
      if(selected)await run(selected)
    }catch(err){if(err.name!=='AbortError')setError(err.message||String(err))}
    finally{setPicking(false)}
  }
  function connect(e){
    e.preventDefault()
    try{endpoint(origin);setError('');run({origin:new URL(origin).origin,token:token.trim()})}catch(err){setError(err.message)}
  }
  function choose(action){
    if(confirm!==action&&pending.action!=='initialPush'){setConfirm(action);return}
    run(pending.config,action);setConfirm('')
  }
  return <div className="stack">
    {(!config&&!pending||folder)&&<>
      <h3>Sync with a folder</h3>
      <p>Choose the same private folder in iCloud Drive, OneDrive, Google Drive or Proton Drive on each device. Your drive app syncs <b>Orion.sync.zip</b>. Existing Studyhall folders keep their original filename. Wait for it to finish before switching devices.</p>
      {!supportsFolder()&&<p className="warning">This browser can’t link a folder. Use Settings → Restore to open the ZIP from Files, export a backup to move changes back, or use a private server for automatic sync.</p>}
    </>}
    <p className="hint">Sync runs while Orion is open. The full backup includes marks, contacts and files up to 64 MB in total. Anyone with access can read it. Export a backup before connecting.</p>
    {disabled?<p className="warning">Sync is unavailable in the demo or when storage is unavailable.</p>:<>
      {!config&&!pending&&<>
        {supportsFolder()&&<button className="primary" disabled={busy||picking} onClick={pick}><FolderOpen size={17}/>Choose synced folder</button>}
        {location.protocol==='file:'?<small>For private server sync, open the website served by your Orion server. The offline Windows version uses a synced folder or backups.</small>:<details className="coverage" open={!supportsFolder()||undefined}>
        <summary>Use a private server</summary>
        <form className="stack" onSubmit={connect}>
        <small>Use the same trusted server and key on each device. The key stays in local storage until you disconnect.</small>
        <label>Server address<input type="url" required value={origin} placeholder="https://study.example.org" onChange={e=>setOrigin(e.target.value)}/></label>
        <label>Private sync key<input required type="password" autoComplete="off" minLength={32} value={token} onChange={e=>setToken(e.target.value)}/></label>
        <button className="primary" disabled={busy||picking}>Check server</button>
        <small>Hosting your own server? The source package includes a Docker setup and configuration guide.</small>
      </form></details>}</>}
      {config&&<><b>{config.origin}</b><small>{folder?'Folder checked':'Last checked'} {new Date(config.at).toLocaleString()}</small></>}
      {pending?<div className="stack">
        <b>{pending.config.origin} · {data.courses.length} local courses</b>
        <p className="warning">{pending.action==='initialPush'?(folder?'No Orion backup found. On a second device, wait for the file to appear before connecting.':'This server is empty. Upload this workspace to start syncing.'):
        pending.action==='initialPull'?'An existing workspace was found. Back up this device before replacing its data.':
        'Both copies changed. Automatic sync is paused. Back up both devices before choosing one copy to keep.'}</p>
        {pending.action!=='initialPull'&&<button disabled={busy} className="primary" onClick={()=>choose('push')}>{pending.action==='initialPush'?(folder?'Save and connect':'Upload and connect'):confirm==='push'?'Confirm replace cloud copy':'Keep this device’s copy'}</button>}
        {pending.tag!=='"empty"'&&<button className="outline" disabled={busy} onClick={()=>choose('pull')}>{confirm==='pull'?'Confirm replace local data':'Use cloud copy'}</button>}
        <button className="text-link" disabled={busy} onClick={()=>{setConfirm('');reset()}}>Cancel</button>
      </div>:config&&<button className="primary" disabled={busy} onClick={()=>run()}>Sync now</button>}
      {busy&&<p role="status">Checking workspace…</p>}
      {(error||status)&&<p role="alert" className="hint">{error||status}</p>}
      {config&&folder&&<small>Check your drive app for upload status. Disconnect keeps the ZIP in your folder.</small>}
      {config&&<button disabled={busy} className="text-link remove" onClick={disconnect}>Disconnect this device</button>}
    </>}
  </div>
}

export function CloudButton(){
  const {cloud,open,demo}=useDashboard()
  return !demo&&<button type="button" className="outline" onClick={()=>open('cloud')}><Cloud size={16}/>Cloud sync{cloud.config?' · Connected':''}</button>
}
