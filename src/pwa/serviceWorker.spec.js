// @vitest-environment node

import fs from 'node:fs'
import { describe, expect, it } from 'vitest'

const BASE = 'https://example.org/centmille/'
const NAME = 'centmille-3f9a1c0b7d2e'
const NEXT = 'centmille-8b2e4d6a9c01'
const PICTURES = ['./cards/aimant.jpg', './cards/bombe.jpg']
const source = fs
  .readFileSync('public/sw.js', 'utf8')
  .replaceAll('__SW_CACHE_NAME__', NAME)
  .replace('__SW_CARD_PICTURES__', PICTURES.join(' '))
const builtPage = (name) =>
  `<!doctype html><meta name="sw-cache-name" content="${name}"><title>Centmille</title>`

class ScopedRequest extends Request {
  constructor(url, init) {
    super(new URL(url, BASE), init)
  }
}
const absolute = (request) => new URL(request.url ?? request, BASE).href

// Runs the published worker against an in-memory CacheStorage and a stand-in network.
const startWorker = (network) => {
  const stores = new Map()
  const fetched = []
  const fetchThrough = async (request, init) => {
    fetched.push({ url: absolute(request), cache: init?.cache ?? request.cache })
    return network(absolute(request))
  }
  const open = async (name) => {
    if (!stores.has(name)) stores.set(name, new Map())
    const entries = stores.get(name)
    const add = async (request) => {
      const response = await fetchThrough(request)
      if (!response.ok) throw new TypeError(`Bad response for ${request.url}`)
      entries.set(absolute(request), response)
    }
    return {
      add,
      addAll: (list) => Promise.all(list.map(add)),
      match: async (request) => entries.get(absolute(request))?.clone(),
      put: async (request, response) => entries.set(absolute(request), response),
    }
  }
  const caches = {
    open,
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
  }
  const listeners = {}
  const self = {
    location: new URL(BASE),
    registration: { active: {} },
    clients: { claim: async () => {} },
    addEventListener: (type, listener) => {
      listeners[type] = listener
    },
  }
  new Function('self', 'caches', 'fetch', 'Request', source)(
    self,
    caches,
    fetchThrough,
    ScopedRequest
  )
  const dispatch = (type, event = {}) => {
    let result
    const keep = (promise) => {
      result = promise
    }
    listeners[type]({ ...event, waitUntil: keep, respondWith: keep })
    return result
  }
  return { dispatch, stores, fetched, open }
}

const publication =
  (page, missing = []) =>
  (url) =>
    missing.some((path) => url.endsWith(path))
      ? new Response('', { status: 404 })
      : new Response(url === BASE ? page : `published ${url}`)

// Stated intent: a cache error must not leave phones on a broken or stale version.
describe('service worker install', () => {
  it('fetches every file past the HTTP cache and keeps its own page', async () => {
    const worker = startWorker(publication(builtPage(NAME)))
    await worker.dispatch('install')
    expect(await worker.stores.get(NAME).get(BASE).text()).toBe(builtPage(NAME))
    expect(worker.fetched.map((request) => request.url)).toContain(BASE)
    expect(worker.fetched.filter((request) => request.cache !== 'reload')).toEqual([])
  })

  it('refuses to install over the page of another build', async () => {
    const worker = startWorker(publication(builtPage(NEXT)))
    await expect(worker.dispatch('install')).rejects.toThrow(`does not belong to ${NAME}`)
    expect(worker.stores.get(NAME).has(BASE)).toBe(false)
  })

  // Stated intent: offline play stays as it was, card pictures included.
  it('keeps the card pictures, and installs even when one is not served', async () => {
    const worker = startWorker(publication(builtPage(NAME), ['cards/aimant.jpg']))
    await worker.dispatch('install')
    expect(worker.stores.get(NAME).has(`${BASE}cards/bombe.jpg`)).toBe(true)
    expect(worker.stores.get(NAME).has(`${BASE}cards/aimant.jpg`)).toBe(false)
  })
})

describe('service worker activation', () => {
  // Stated intent: publishing centmille must not take offline data from anything else.
  it("deletes this app's earlier caches and leaves other apps' caches", async () => {
    const worker = startWorker(publication(builtPage(NAME)))
    for (const name of ['centmille-v13', 'autre-jeu-v2', NAME]) await worker.open(name)
    await worker.dispatch('activate')
    expect([...worker.stores.keys()]).toEqual(['autre-jeu-v2', NAME])
  })
})

describe('service worker fetch', () => {
  const request = { method: 'GET', mode: 'no-cors', url: `${BASE}cards/bombe.jpg` }

  // Stated intent: a phone runs one published version, not a mix with the one waiting.
  it("answers from its own build's cache, not from the one waiting beside it", async () => {
    const worker = startWorker(publication(builtPage(NAME)))
    // The other build's cache comes first, where a search across all caches would find it.
    await (await worker.open(NEXT)).put(request, new Response('next picture'))
    await (await worker.open(NAME)).put(request, new Response('own picture'))
    const response = await worker.dispatch('fetch', { request })
    expect(await response.text()).toBe('own picture')
    expect(worker.fetched).toEqual([])
  })

  // Stated intent: a cache error must not leave phones on a broken or stale version.
  it('revalidates a file it does not hold, then keeps it', async () => {
    const worker = startWorker(publication(builtPage(NAME)))
    await (await worker.open(NEXT)).put(request, new Response('next picture'))
    const response = await worker.dispatch('fetch', { request })
    expect(await response.text()).toBe(`published ${request.url}`)
    expect(worker.fetched).toEqual([{ url: request.url, cache: 'no-cache' }])
    await expect.poll(() => worker.stores.get(NAME)?.has(request.url)).toBe(true)
  })
})
