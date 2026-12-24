// @vitest-environment node

import fs from 'node:fs'
import { describe, expect, it } from 'vitest'

const BASE = 'https://example.org/centmille/'
const source = fs
  .readFileSync('public/sw.js', 'utf8')
  .replaceAll('__SW_CACHE_NAME__', 'centmille-3f9a1c0b7d2e')
const builtPage = (name) =>
  `<!doctype html><meta name="sw-cache-name" content="${name}"><title>Centmille</title>`

// Runs the published worker against an in-memory Cache API and a network answering `page`.
const install = async (page) => {
  const listeners = {}
  const entries = new Map()
  const requests = []
  const cache = {
    addAll: async (list) => requests.push(...list),
    match: async (url) => entries.get(url),
    put: async (url, response) => entries.set(url, response),
  }
  class ScopedRequest extends Request {
    constructor(url, init) {
      super(new URL(url, BASE), init)
    }
  }
  const network = async (request) => {
    requests.push(request)
    return new Response(page)
  }
  const worker = {
    registration: { active: {} },
    addEventListener: (type, listener) => {
      listeners[type] = listener
    },
  }
  new Function('self', 'caches', 'fetch', 'Request', source)(
    worker,
    { open: async () => cache },
    network,
    ScopedRequest
  )
  let done
  listeners.install({
    waitUntil: (promise) => {
      done = promise
    },
  })
  return { done, entries, requests }
}

// Stated intent: a cache error must not leave phones on a broken or stale version.
describe('service worker install', () => {
  it('fetches every file past the HTTP cache and keeps its own page', async () => {
    const { done, entries, requests } = await install(builtPage('centmille-3f9a1c0b7d2e'))
    await done
    expect(await entries.get('./').text()).toBe(builtPage('centmille-3f9a1c0b7d2e'))
    expect(requests.map((request) => request.url)).toContain(BASE)
    expect(requests.filter((request) => request.cache !== 'reload')).toEqual([])
  })

  it('refuses to install over the page of another build', async () => {
    const { done, entries } = await install(builtPage('centmille-000000000000'))
    await expect(done).rejects.toThrow('does not belong to centmille-3f9a1c0b7d2e')
    expect(entries.size).toBe(0)
  })
})
