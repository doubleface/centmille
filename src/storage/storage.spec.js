// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clearCurrentGame,
  clearGrimoireIds,
  GRIMOIRE_STORAGE_KEY,
  LAST_PLAYERS_STORAGE_KEY,
  LAST_SETUP_STORAGE_KEY,
  loadCurrentGame,
  loadGrimoireIds,
  loadLastPlayers,
  loadLastSetup,
  makeManualSavePayload,
  mergeGrimoireIds,
  STORAGE_KEY,
  saveCurrentGame,
  saveGrimoireIds,
  saveLastPlayers,
  saveLastSetup,
} from './storage.js'

afterEach(() => {
  window.localStorage.clear()
  vi.restoreAllMocks()
})

describe('web storage', () => {
  it('builds, saves and loads a manual payload', () => {
    const snapshot = { players: [{ name: 'Alice' }, { name: 'Bob' }] }
    const payload = makeManualSavePayload(snapshot)

    expect(payload.metadata.mode).toBe('manual')

    const saved = saveCurrentGame(snapshot)
    expect(saved?.metadata.game).toBe('centmille')

    const loaded = loadCurrentGame()
    expect(loaded?.snapshot).toEqual(snapshot)
  })

  it('returns null for invalid payload variants', () => {
    window.localStorage.setItem(STORAGE_KEY, '{invalid')
    expect(loadCurrentGame()).toBeNull()

    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ metadata: {}, snapshot: {} }))
    expect(loadCurrentGame()).toBeNull()

    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        metadata: { game: 'centmille', formatVersion: 2, mode: 'manual' },
        snapshot: null,
      })
    )
    expect(loadCurrentGame()).toBeNull()
  })

  it('clears persisted game', () => {
    saveCurrentGame({ players: [] })
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeTruthy()

    clearCurrentGame()
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('saves, merges, validates and clears persistent grimoire IDs', () => {
    expect(loadGrimoireIds()).toEqual([])

    saveGrimoireIds(['card:bouclier', 'card:bouclier', '', 42])
    expect(loadGrimoireIds()).toEqual(['card:bouclier'])

    mergeGrimoireIds(['magic:jackpot', 'card:bouclier'])
    expect(loadGrimoireIds()).toEqual(['card:bouclier', 'magic:jackpot'])

    window.localStorage.setItem(GRIMOIRE_STORAGE_KEY, '{bad')
    expect(loadGrimoireIds()).toEqual([])

    window.localStorage.setItem(GRIMOIRE_STORAGE_KEY, JSON.stringify({ not: 'array' }))
    expect(loadGrimoireIds()).toEqual([])

    clearGrimoireIds()
    expect(window.localStorage.getItem(GRIMOIRE_STORAGE_KEY)).toBeNull()
  })

  it('saves, loads and validates last players list', () => {
    expect(loadLastPlayers()).toBeNull()
    expect(saveLastPlayers(['OnlyOne'])).toBeNull()
    expect(saveLastPlayers(null)).toBeNull()

    expect(saveLastPlayers([' Alice ', 'Bob'])).toEqual(['Alice', 'Bob'])
    expect(loadLastPlayers()).toEqual(['Alice', 'Bob'])

    window.localStorage.setItem(LAST_PLAYERS_STORAGE_KEY, '{bad')
    expect(loadLastPlayers()).toBeNull()

    window.localStorage.setItem(LAST_PLAYERS_STORAGE_KEY, JSON.stringify(['Alice']))
    expect(loadLastPlayers()).toBeNull()

    window.localStorage.setItem(LAST_PLAYERS_STORAGE_KEY, JSON.stringify(['Alice', ' alice ']))
    expect(loadLastPlayers()).toBeNull()

    window.localStorage.setItem(LAST_PLAYERS_STORAGE_KEY, JSON.stringify(['Alice', '  ']))
    expect(loadLastPlayers()).toBeNull()
  })

  it('persists undoStack alongside snapshot and falls back without undoStack on quota error', () => {
    const snapshot = { players: [{ name: 'Alice' }, { name: 'Bob' }] }
    const undoStack = [{ previousSnapshot: { players: [{ name: 'Alice' }, { name: 'Bob' }] } }]
    const saved = saveCurrentGame(snapshot, undoStack)
    expect(saved?.undoStack).toEqual(undoStack)
    expect(loadCurrentGame()?.undoStack).toEqual(undoStack)

    const origSetItem = Storage.prototype.setItem
    let calls = 0
    Storage.prototype.setItem = function setItem(key, value) {
      calls += 1
      if (calls === 1) throw new Error('QuotaExceededError')
      return origSetItem.call(this, key, value)
    }
    try {
      const fallback = saveCurrentGame(snapshot, undoStack)
      expect(fallback?.undoStack).toEqual([])
      expect(loadCurrentGame()?.snapshot).toEqual(snapshot)
    } finally {
      Storage.prototype.setItem = origSetItem
    }
  })
})

// Intent (improvement 6, "replay keeps the settings"): the last setup is kept on the device, and a
// stored value the app does not know never reaches the home screen.
describe('last setup storage', () => {
  it('ignores unreadable and unknown stored values', () => {
    expect(loadLastSetup()).toEqual({})

    window.localStorage.setItem(LAST_SETUP_STORAGE_KEY, '{bad')
    expect(loadLastSetup()).toEqual({})

    window.localStorage.setItem(
      LAST_SETUP_STORAGE_KEY,
      JSON.stringify({ mode: 'poker', diceMode: 'virtual', shopEnabled: 'no', extra: 1 })
    )
    expect(loadLastSetup()).toEqual({ diceMode: 'virtual' })
  })

  it('does not throw when the storage is full', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })

    expect(saveLastSetup({ mode: 'cent-mille' })).toBeNull()
  })
})
