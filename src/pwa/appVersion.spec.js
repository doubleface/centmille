// @vitest-environment node

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { formatVersion } from './appVersion.js'
import { createScratchRepository } from './scratchRepository.js'

// Stated intent: a player can tell which version is on screen, read it aloud, compare it between
// two devices and find the matching commit; a local development build says it is one.
describe('version line', () => {
  it.each([
    ['2026-12-26 b6f3380', 'Version du 26 décembre 2026 · b6f3380'],
    ['dev b6f3380', 'Version de développement, d’après b6f3380'],
    ['dev', 'Version de développement'],
  ])('reads the stamp "%s" as "%s"', (stamp, line) => {
    expect(formatVersion(stamp)).toBe(line)
  })
})

describe('version stamped by the build', () => {
  let repository
  let first
  let firstCommit

  beforeAll(() => {
    repository = createScratchRepository()
    firstCommit = repository.commit({ date: '2026-12-24T23:30:00+01:00' })
    first = repository.build()
  }, 60_000)
  afterAll(() => repository.remove())

  it('names the date and the commit of a publication', () => {
    expect(first.version).toBe(`2026-12-24 ${firstCommit.slice(0, 7)}`)
  })

  it('says a build made outside the publication is a development one', () => {
    expect(repository.build({ isPublication: false }).version).toBe(
      `dev ${firstCommit.slice(0, 7)}`
    )
  }, 60_000)

  it('is kept by a commit that changes no published file', () => {
    repository.commit({
      date: '2026-12-25T10:00:00+01:00',
      file: 'docs/dix-mille-bonus.md',
      rewrite: (text) => `${text}\nUne précision.\n`,
    })
    expect(repository.build()).toEqual(first)
  }, 60_000)

  // Stated intent: identical content must not trigger an update banner. Browsers announce an
  // update when the worker file differs by a single byte.
  it('changes with a new commit, but leaves the worker alone when the game is the same', () => {
    const commit = repository.commit({
      date: '2026-12-26T09:00:00+01:00',
      file: 'src/main.jsx',
      rewrite: (code) => `// Entry point.\n${code}`,
    })
    const second = repository.build()
    expect(second.version).toBe(`2026-12-26 ${commit.slice(0, 7)}`)
    expect(second.worker).toBe(first.worker)
  }, 60_000)
})
