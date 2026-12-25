// Written into index.html by the build, so it names the cache of the page that is running.
const pageCacheName = () => document.querySelector('meta[name="sw-cache-name"]')?.content

export const prepopulateShellCache = () => {
  if (typeof window === 'undefined' || !('caches' in window)) return Promise.resolve(false)
  const cacheName = pageCacheName()
  if (!cacheName) return Promise.resolve(false)

  const initialHtml = `<!doctype html>\n${document.documentElement.outerHTML}`
  return window.caches
    .open(cacheName)
    .then((cache) =>
      cache.put(
        './',
        new Response(initialHtml, {
          headers: { 'Content-Type': 'text/html;charset=utf-8' },
        })
      )
    )
    .then(() => true)
    .catch(() => false)
}

export const registerServiceWorker = (onUpdate = null) => {
  if (typeof navigator === 'undefined' || !navigator.serviceWorker) {
    return Promise.resolve(null)
  }

  const notifyUpdate = (worker) => {
    if (!worker || typeof onUpdate !== 'function') return
    let refreshing = false
    const applyUpdate = () => {
      navigator.serviceWorker.addEventListener(
        'controllerchange',
        () => {
          if (refreshing) return
          refreshing = true
          window.location.reload()
        },
        { once: true }
      )
      worker.postMessage({ type: 'SKIP_WAITING' })
    }
    onUpdate(applyUpdate)
  }

  return navigator.serviceWorker
    .register('./sw.js')
    .then((registration) => {
      if (registration.waiting) {
        notifyUpdate(registration.waiting)
      }

      const watchInstall = (installing) => {
        if (!installing) return
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            notifyUpdate(installing)
          }
        })
      }

      // The browser's own update check can start installing before register() resolves.
      watchInstall(registration.installing)
      registration.addEventListener?.('updatefound', () => watchInstall(registration.installing))

      return registration
    })
    .catch(() => null)
}
