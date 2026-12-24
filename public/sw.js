const CACHE_NAME = '__SW_CACHE_NAME__'
const CORE_ASSETS = [
  './manifest.webmanifest',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './fonts/caveat-latin.woff2',
  './fonts/caveat-latin-ext.woff2',
  './fonts/kalam-400-latin.woff2',
  './fonts/kalam-400-latin-ext.woff2',
  './fonts/kalam-700-latin.woff2',
  './fonts/kalam-700-latin-ext.woff2',
]
// Filled in by the build.
const CARD_PICTURES = '__SW_CARD_PICTURES__'.split(' ').filter(Boolean)
const MATCH_OPTIONS = { ignoreSearch: true, ignoreVary: true }

// The browser's HTTP cache may still hold the previous publication; storing that under this
// build's name would pin the phone to it.
const fresh = (url) => new Request(url, { cache: 'reload' })

const cacheShell = async (cache) => {
  const shell = await fetch(fresh('./'))
  // index.html carries its build's cache name. Failing the install leaves the previous version
  // in service and lets the browser try again later.
  if (!shell.ok || !(await shell.clone().text()).includes(CACHE_NAME)) {
    throw new Error(`The published page does not belong to ${CACHE_NAME}`)
  }
  await cache.put('./', shell)
}

// Only this build's cache: while an update waits, the next build's cache sits beside it.
const matchCached = async (request) =>
  (await caches.open(CACHE_NAME)).match(request, MATCH_OPTIONS)

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})

self.addEventListener('install', (event) => {
  const isFirstInstall = !self.registration.active
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(async (cache) => {
        await cache.addAll(CORE_ASSETS.map(fresh))
        if (!(await cache.match('./', MATCH_OPTIONS))) {
          await cacheShell(cache)
        }
        // Activation drops the previous build's cache, pictures included, so this one needs its
        // own before the phone goes offline. A picture that fails must not refuse the update.
        await Promise.allSettled(CARD_PICTURES.map((url) => cache.add(fresh(url))))
      })
      .then(() => {
        if (isFirstInstall) return self.skipWaiting()
        return undefined
      })
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        // Other apps on this origin keep their caches in the same list.
        Promise.all(
          keys
            .filter((key) => key.startsWith('centmille-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin) return

  event.respondWith(
    matchCached(event.request).then(async (cached) => {
      if (cached) return cached
      if (event.request.mode === 'navigate') {
        const shell = await matchCached('./')
        if (shell) return shell
      }

      return fetch(event.request, { cache: 'no-cache' })
        .then(async (response) => {
          if (!response.ok) {
            if (event.request.mode === 'navigate') {
              return (await matchCached('./')) || response
            }
            return response
          }
          const copy = response.clone()
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy))
          return response
        })
        .catch(async () => {
          if (event.request.mode === 'navigate') {
            return (await matchCached('./')) || Response.error()
          }
          return Response.error()
        })
    })
  )
})
