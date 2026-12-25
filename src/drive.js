// The user grants access to a directory. Only this single file is read or written.
const filename = 'Orion.sync.zip'
const limit = 64 * 1024 * 1024
const bridge = () => globalThis.webkit?.messageHandlers?.drive
const androidBridge = () => globalThis.OrionAndroid?.driveRequest ? globalThis.OrionAndroid : null
export const supportsFolder = () => !!bridge() || !!androidBridge() || typeof globalThis.showDirectoryPicker === 'function'
let androidSeq = 0
const androidPending = new Map()
if (typeof globalThis !== 'undefined') {
  globalThis.__orionDriveCallback = (id, resultJson, errorMsg) => {
    const entry = androidPending.get(id)
    if (!entry) return
    androidPending.delete(id)
    if (errorMsg) entry.reject(Error(errorMsg))
    else {
      try { entry.resolve(resultJson ? JSON.parse(resultJson) : null) }
      catch { entry.reject(Error('Invalid response from Android folder bridge.')) }
    }
  }
}
function callAndroid(payload) {
  return new Promise((resolve, reject) => {
    const reqId = 'd-' + (++androidSeq)
    androidPending.set(reqId, { resolve, reject })
    try { androidBridge().driveRequest(reqId, JSON.stringify(payload)) }
    catch (err) { androidPending.delete(reqId); reject(err) }
  })
}
const changed = 'The folder copy changed. Check both copies again.'
const tooBig = 'This workspace exceeds the 64 MB sync limit.'

function handleStore(mode, operation) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('studyhall-folders', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('handles')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      try {
        const tx = db.transaction('handles', mode)
        const request = operation(tx.objectStore('handles'))
        tx.oncomplete = () => resolve(request.result)
        tx.onabort = () => reject(tx.error)
      } catch (err) { reject(err) }
      finally { db.close() }
    }
  })
}

export async function chooseFolder() {
  let target
  if (bridge()) {
    target = await bridge().postMessage({action:'pick'})
    if (!target) return null
  } else if (androidBridge()) {
    target = await callAndroid({action:'pick'})
    if (!target) return null
  } else {
    const folder = await globalThis.showDirectoryPicker({mode:'readwrite'})
    target = {id:crypto.randomUUID(), name:folder.name}
    await handleStore('readwrite', store => store.put(folder, target.id))
  }
  return {kind:'folder', id:target.id, origin:'Folder · ' + target.name}
}

export async function forgetFolder(config) {
  if (config?.kind !== 'folder') return
  if (bridge()) return bridge().postMessage({action:'forget', id:config.id})
  if (androidBridge()) return callAndroid({action:'forget', id:config.id})
  await handleStore('readwrite', store => store.delete(config.id))
}

async function directory(config, interactive) {
  const folder = await handleStore('readonly', store => store.get(config.id))
  if (!folder) throw Error('Reconnect your synced folder in Settings.')
  const mode = {mode:'readwrite'}
  if (await folder.queryPermission(mode) !== 'granted' &&
      !(interactive && await folder.requestPermission(mode) === 'granted')) {
    throw Error('Folder access paused. Choose Sync now to allow access.')
  }
  return folder
}

export async function renewAccess(config) {
  if (config.kind === 'folder' && !bridge() && !androidBridge()) await directory(config, true)
}

async function digest(file) {
  if (file.size > limit) throw Error(tooBig)
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))
  return '"' + Array.from(bytes, b => b.toString(16).padStart(2,'0')).join('') + '"'
}

async function snapshot(folder) {
  let handle
  // Keep existing links on one file, including older installations.
  for (const name of [filename, 'Studyhall.sync.zip']) {
    try {
      const candidate = await folder.getFileHandle(name)
      if (handle) throw Error('Two sync archives found. Keep just one in this folder before continuing.')
      handle = candidate
    } catch (err) {
      if (err.name !== 'NotFoundError') throw err
    }
  }
  if (!handle) return {tag:'"empty"'}
  const file = await handle.getFile()
  return {handle, file, tag:await digest(file)}
}

export async function browserTransfer(folder, method, body, revision) {
  const current = await snapshot(folder)
  if (method === 'HEAD') return {tag:current.tag}
  if (method === 'GET') return {tag:current.tag, response:current.file ? new Response(current.file) : new Response(null,{status:204})}
  if (method !== 'PUT' || current.tag !== revision) throw Error(changed)
  const tag = await digest(body)
  const handle = current.handle || await folder.getFileHandle(filename, {create:true})
  const writer = await handle.createWritable({mode:'exclusive'})
  try {
    await writer.write(body)
    // The new bytes remain staged until close. Check the live copy once more.
    const live = await snapshot(folder)
    if (current.handle ? live.tag !== revision : live.file?.size !== 0) throw Error(changed)
    await writer.close()
  } catch (err) {
    await writer.abort().catch(()=>{})
    throw err
  }
  return {tag}
}

function encode(blob) {
  return new Promise((resolve,reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export async function folderRequest(config, method, body, revision) {
  if (body?.size > limit) throw Error(tooBig)
  if (!bridge() && !androidBridge()) {
    const folder = await directory(config, false)
    return browserTransfer(folder, method, body, revision)
  }
  const message = {action:method, id:config.id}
  if (method === 'PUT') Object.assign(message, {revision, content:await encode(body)})
  const {tag,content} = bridge()
    ? await bridge().postMessage(message)
    : await callAndroid(message)
  if (method !== 'GET') return {tag}
  if (content == null) return {tag, response:new Response(null,{status:204})}
  const binary = atob(content)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return {tag, response:new Response(bytes)}
}
