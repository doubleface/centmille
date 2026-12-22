import { SW_CACHE_VERSION } from './cacheVersion.js'

export const prepopulateShellCache = (cacheName = SW_CACHE_VERSION) => {
  if (typeof window === 'undefined' || !('caches' in window)) return Promise.resolve(false)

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

      registration.addEventListener?.('updatefound', () => {
        const installing = registration.installing
        if (!installing) return
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            notifyUpdate(installing)
          }
        })
      })

      return registration
    })
    .catch(() => null)
}
