// Only compact metadata goes into the semester state. Files use separate,
// immutable IndexedDB keys so an interrupted edit cannot replace a good file.
export const categories = ['Lecture notes', 'Past paper', 'Reading', 'Exercises', 'Recording', 'Other']
const id = value => typeof value === 'string' && /^[\w-]+$/.test(value)

export function webAddress(value) {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value.trim())
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url
  } catch { /* Incomplete address */ }
  return null
}

export function validateResources({ courses, resources = [] }) {
  if (!Array.isArray(resources)) throw new Error('Invalid study resource list.')
  const seen = new Set()
  const files = new Set()
  for (const row of resources) {
    if (!id(row?.id) || seen.has(row.id)) throw new Error('Invalid or duplicate resource ID.')
    seen.add(row.id)
    const course = courses.find(c => c.id === row.courseId)
    if (!course || (row.chapterId !== '' && !course.chapters.some(ch => ch.id === row.chapterId))) {
      throw new Error('A resource refers to a missing chapter or course.')
    }
    if (typeof row.title !== 'string' || !row.title.trim() ||
      (row.category !== undefined && !categories.includes(row.category))) {
      throw new Error('Check the resource title and category.')
    }
    if (row.kind === 'link') {
      if (!webAddress(row.url) || row.fileId !== '' || row.filename !== '' || row.size !== 0) {
        throw new Error('Use an http or https link without a username or password.')
      }
    } else {
      if (row.kind !== 'file' || !id(row.fileId) || files.has(row.fileId) || row.url !== '' ||
        !Number.isSafeInteger(row.size) || row.size < 0 || typeof row.filename !== 'string' ||
        !row.filename.trim() || /[\\/\x00-\x1f]/.test(row.filename)) {
        throw new Error('Check the attached file and its name.')
      }
      files.add(row.fileId)
    }
  }
}

// A deleted chapter's files still belong to its course.
export function pruneResources(data) {
  if (!data.resources?.length) return data
  const resources = data.resources.flatMap(row => {
    const course = data.courses.find(c => c.id === row.courseId)
    if (!course) return []
    if (row.chapterId && !course.chapters.some(ch => ch.id === row.chapterId)) return [{ ...row, chapterId: '' }]
    return [row]
  })
  return { ...data, resources }
}

function withFiles(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('studyhall-resources', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('files')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      let transaction
      try {
        transaction = db.transaction('files', mode)
        const request = run(transaction.objectStore('files'))
        transaction.oncomplete = () => resolve(request?.result)
        transaction.onabort = () => reject(transaction.error)
      } catch (error) {
        transaction?.abort()
        reject(error)
      } finally {
        db.close()
      }
    }
  }).catch(error => {
    if (error?.name === 'QuotaExceededError') {
      throw new Error('File storage is full. Free some space on this device and try again.')
    }
    throw new Error('File storage is unavailable. Allow local storage or save a web link instead.')
  })
}

const demoFiles=new Map()
export function clearDemoFiles(){demoFiles.clear()}
export async function readResourceFile(row) {
  if(demoFiles.has(row.fileId))return demoFiles.get(row.fileId)
  const file = await withFiles('readonly', store => store.get(row.fileId))
  if (!file || file.size !== row.size) {
    throw new Error('“' + row.title + '” is missing from this device. Reattach the file or restore a backup.')
  }
  return file
}

// Use one transaction for the whole batch. Never rely on a file's declared
// MIME type to decide whether its contents can be displayed.
export function writeResourceFiles(pairs, demo=false) {
  if(demo){for(const [id,file] of pairs)demoFiles.set(id,file);return Promise.resolve()}
  if (!pairs.length) return Promise.resolve()
  return withFiles('readwrite', store => {
    for (const [key, file] of pairs) store.add(file.slice(0, file.size, 'application/octet-stream'), key)
  })
}

const attachments = data => (data.resources ?? []).filter(r => r.kind === 'file')

// Call after the new metadata has been persisted, including after restore.
export async function cleanupResources(previous, next) {
  const live = new Set(attachments(next).map(r => r.fileId))
  const removed = attachments(previous).filter(r => !live.has(r.fileId))
  if (removed.length) await withFiles('readwrite', store => {
    for (const row of removed) store.delete(row.fileId)
  })
}

const archiveKey = row => 'files/' + row.fileId
const manifest = 'orion.json'
const previousManifest = 'studyhall.json'

export async function backupResources(data, read = readResourceFile, forceZip = false, compatible = false) {
  validateResources(data)
  const json = JSON.stringify(data, null, 2)
  const files = attachments(data)
  if (!files.length && !forceZip) return { content: json, extension: 'json', mime: 'application/json' }
  const { zipSync } = await import('fflate')
  const entries = { [compatible ? previousManifest : manifest]: new TextEncoder().encode(json) }
  for (const row of files) {
    const file = await read(row)
    entries[archiveKey(row)] = new Uint8Array(await file.arrayBuffer())
  }
  // Files are usually compressed already. Storing bytes verbatim also lets
  // the importer bound memory usage by the actual size of the archive.
  return { content: zipSync(entries, { level: 0 }), extension: 'zip', mime: 'application/zip' }
}

function checkFiles(data, files) {
  for (const row of attachments(data)) {
    if (files[archiveKey(row)]?.byteLength !== row.size) {
      throw new Error('The backup is missing a file or contains an incomplete attachment.')
    }
  }
}

// Reading a backup has no side effects. The caller validates the returned JSON
// with parseBackup and asks for confirmation before restoreResourceFiles.
export async function readResourceBackup(file) {
  const prefix = new Uint8Array(await file.slice(0, 2).arrayBuffer())
  if (prefix[0] !== 80 || prefix[1] !== 75) {
    const json = await file.text()
    let data
    try { data = JSON.parse(json) } catch { throw new Error('Choose a Orion JSON or ZIP backup.') }
    if (Array.isArray(data?.resources) && data.resources.some(row => row?.kind === 'file')) {
      throw new Error('Choose the full ZIP backup so the attached files are included.')
    }
    return { json, files: {} }
  }
  const { unzipSync } = await import('fflate')
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    let remaining = bytes.length
    const files = unzipSync(bytes, {
      filter(entry) {
        if (entry.name !== manifest && entry.name !== previousManifest && !/^files\/[\w-]+$/.test(entry.name)) return false
        remaining -= entry.size
        return remaining >= 0 && entry.compression === 0 && entry.originalSize === entry.size
      },
    })
    if (!!files[manifest] === !!files[previousManifest]) throw new Error()
    const json = new TextDecoder('utf-8', { fatal: true }).decode(files[manifest] ?? files[previousManifest])
    delete files[manifest]
    delete files[previousManifest]
    checkFiles(JSON.parse(json), files)
    return { json, files }
  } catch {
    throw new Error('Choose a complete ZIP backup exported from Orion.')
  }
}

export async function restoreResourceFiles(data, files = {}, write = writeResourceFiles) {
  validateResources(data)
  if (!attachments(data).length) return data
  checkFiles(data, files)
  const pairs = []
  const resources = data.resources.map(row => {
    if (row.kind === 'link') return row
    const fileId = crypto.randomUUID()
    pairs.push([fileId, new Blob([files[archiveKey(row)]])])
    return { ...row, fileId }
  })
  await write(pairs)
  return { ...data, resources }
}
