// @vitest-environment node

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { build } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'centmille-build-'))

afterAll(() => fs.rmSync(workDir, { recursive: true, force: true }))

const publish = async (name, { publicDir, plugins = [] } = {}) => {
  const outDir = path.join(workDir, name)
  await build({ logLevel: 'silent', publicDir, plugins, build: { outDir } })
  const read = (file) => fs.readFileSync(path.join(outDir, file), 'utf8')
  return {
    worker: read('sw.js').match(/const CACHE_NAME = '(.*)'/)[1],
    page: read('index.html').match(/<meta name="sw-cache-name" content="(.*?)"/)[1],
  }
}

// Stated intent: every published build gets its own cache name, derived from its content.
describe('cache name of a published build', () => {
  let first
  beforeAll(async () => {
    first = await publish('first')
  }, 60_000)

  it('is the same in the worker and the page, and stable for identical content', async () => {
    expect(first.worker).toMatch(/^centmille-[0-9a-f]{12}$/)
    expect(first.page).toBe(first.worker)
    expect(await publish('again')).toEqual(first)
  }, 60_000)

  // Stated intent: offline play stays as it was, card pictures included.
  it('tells the worker to keep every card picture', () => {
    const worker = fs.readFileSync(path.join(workDir, 'first', 'sw.js'), 'utf8')
    const listed = worker.match(/const CARD_PICTURES = '(.*)'\.split/)[1].split(' ')
    expect(listed).toEqual(
      fs
        .readdirSync('public/cards')
        .sort()
        .map((file) => `./cards/${file}`)
    )
  })

  it('differs when the page differs', async () => {
    const retitle = {
      name: 'retitle',
      transformIndexHtml: (html) => html.replace('Centmille — Score', 'Centmille — Feuille'),
    }
    const second = await publish('page', { plugins: [retitle] })
    expect(second.worker).not.toBe(first.worker)
    expect(second.page).toBe(second.worker)
  }, 60_000)

  it('differs when only a published file beside the page differs', async () => {
    const publicDir = path.join(workDir, 'public')
    fs.cpSync('public', publicDir, { recursive: true })
    fs.copyFileSync('public/cards/bombe.jpg', path.join(publicDir, 'cards/aimant.jpg'))
    expect((await publish('asset', { publicDir })).worker).not.toBe(first.worker)
  }, 60_000)
})
