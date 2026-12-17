const CACHE_NAME = 'daily-tracker-v14'
const scope = self.registration.scope
const index = new URL('index.html', scope).href
const core = ['index.html', 'manifest.json', 'icons/icon.svg', 'alarms/sunrise.wav', 'alarms/chime.wav', 'alarms/pulse.wav']

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const assets = new URL('offline-assets.json', scope)
    const response = await fetch(assets, { cache: 'reload' })
    if (!response.ok) throw new Error('The offline asset manifest is unavailable.')
    const files = [...new Set([...core, ...await response.json()])]
    const cache = await caches.open(CACHE_NAME)
    await cache.addAll(files.map(file => new Request(new URL(file, scope), { cache: 'reload' })))
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter(key => key.startsWith('daily-tracker-v') && key !== CACHE_NAME)
      .map(key => caches.delete(key)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME)
    if (request.mode === 'navigate') {
      try {
        const response = await fetch(request)
        if (response.ok) return response
      } catch {}
      return await cache.match(index) || Response.error()
    }
    return await cache.match(request) || fetch(request)
  })())
})
