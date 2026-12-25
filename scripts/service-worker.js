// The build step injects a unique cache name and the full application shell.
const prefix = 'studyhall-' + self.registration.scope + '-'
const cacheName = prefix + '__VERSION__'
const assets = __ASSETS__
const root = new URL('index.html', self.registration.scope).href
const allowed = new Set(assets.map(path => new URL(path, self.registration.scope).href))

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)))
})
self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting()
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key)))
    await self.clients.claim()
  })())
})
self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  const entry = req.mode === 'navigate' && [self.registration.scope, root].includes(url.origin + url.pathname)
  if (!entry && !allowed.has(req.url)) return
  event.respondWith((async () => {
    const cache = await caches.open(cacheName)
    return await cache.match(entry ? root : req.url) || fetch(req)
  })())
})
self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type:'window'})
    const existing = windows.find(w => w.url.startsWith(self.registration.scope))
    if (existing) return existing.focus()
    return self.clients.openWindow(self.registration.scope)
  })())
})
