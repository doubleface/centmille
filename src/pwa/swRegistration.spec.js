// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest'
import { SW_CACHE_VERSION } from './cacheVersion.js'
import { prepopulateShellCache, registerServiceWorker } from './swRegistration.js'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('swRegistration', () => {
  it('prepopulates shell cache and handles missing/failing Cache API', async () => {
    const put = vi.fn().mockResolvedValue(undefined)
    const open = vi.fn().mockResolvedValue({ put })
    Object.defineProperty(window, 'caches', { value: { open }, configurable: true })

    expect(await prepopulateShellCache()).toBe(true)
    expect(open).toHaveBeenCalledWith(SW_CACHE_VERSION)
    expect(put).toHaveBeenCalledWith('./', expect.any(Response))

    open.mockRejectedValueOnce(new Error('quota'))
    expect(await prepopulateShellCache()).toBe(false)

    delete window.caches
    expect(await prepopulateShellCache()).toBe(false)
  })

  it('returns null when serviceWorker is unavailable or registration fails', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker')
    try {
      Object.defineProperty(navigator, 'serviceWorker', { value: undefined, configurable: true })
      expect(await registerServiceWorker()).toBeNull()

      Object.defineProperty(navigator, 'serviceWorker', {
        value: { register: vi.fn().mockRejectedValue(new Error('blocked')) },
        configurable: true,
      })
      expect(await registerServiceWorker(vi.fn())).toBeNull()
    } finally {
      if (original) Object.defineProperty(navigator, 'serviceWorker', original)
    }
  })

  it('notifies update for waiting worker and reloads on controllerchange after SKIP_WAITING', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker')
    const reloadMock = vi.fn()
    const originalLocation = window.location
    try {
      Object.defineProperty(window, 'location', {
        value: { ...originalLocation, reload: reloadMock },
        configurable: true,
      })

      let controllerChangeCb = null
      const postMessage = vi.fn()
      const waiting = { postMessage }
      const registration = { waiting, addEventListener: vi.fn() }

      Object.defineProperty(navigator, 'serviceWorker', {
        value: {
          register: vi.fn().mockResolvedValue(registration),
          addEventListener: (event, cb) => {
            if (event === 'controllerchange') controllerChangeCb = cb
          },
          controller: {},
        },
        configurable: true,
      })

      let applyUpdate = null
      await registerServiceWorker((fn) => {
        applyUpdate = fn
      })
      expect(typeof applyUpdate).toBe('function')

      applyUpdate()
      expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
      controllerChangeCb()
      controllerChangeCb()
      expect(reloadMock).toHaveBeenCalledTimes(1)
    } finally {
      if (original) Object.defineProperty(navigator, 'serviceWorker', original)
      Object.defineProperty(window, 'location', { value: originalLocation, configurable: true })
    }
  })

  it('detects newly installed worker via updatefound event', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker')
    try {
      let updateFoundCb = null
      let stateChangeCb = null
      const installing = {
        state: 'installing',
        postMessage: vi.fn(),
        addEventListener: (event, cb) => {
          if (event === 'statechange') stateChangeCb = cb
        },
      }
      const registration = {
        waiting: null,
        installing,
        addEventListener: (event, cb) => {
          if (event === 'updatefound') updateFoundCb = cb
        },
      }

      Object.defineProperty(navigator, 'serviceWorker', {
        value: {
          register: vi.fn().mockResolvedValue(registration),
          addEventListener: vi.fn(),
          controller: {},
        },
        configurable: true,
      })

      const onUpdate = vi.fn()
      await registerServiceWorker(onUpdate)
      updateFoundCb()
      installing.state = 'installed'
      stateChangeCb()
      expect(onUpdate).toHaveBeenCalledTimes(1)
    } finally {
      if (original) Object.defineProperty(navigator, 'serviceWorker', original)
    }
  })
})
