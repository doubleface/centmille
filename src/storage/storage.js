const STORAGE_KEY = 'centmille:current-game'
const GRIMOIRE_STORAGE_KEY = 'centmille:grimoire'
const LAST_PLAYERS_STORAGE_KEY = 'centmille:last-players'
const LAST_SETUP_STORAGE_KEY = 'centmille:last-setup'

const SETUP_VALUES = {
  mode: ['quick-10k', 'dix-mille-bonus', 'cent-mille'],
  diceMode: ['physical', 'virtual'],
  redZoneEnabled: [true, false],
  shopEnabled: [true, false],
  escalationEnabled: [true, false],
  allowOvershootWin: [true, false],
}

const getStorage = () => {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null
  }

  return window.localStorage
}

export const makeManualSavePayload = (snapshot, undoStack = []) => ({
  metadata: {
    formatVersion: 2,
    mode: 'manual',
    game: 'centmille',
    savedAt: new Date().toISOString(),
    source: 'web',
  },
  snapshot,
  undoStack: Array.isArray(undoStack) ? undoStack : [],
})

export const loadCurrentGame = () => {
  const storage = getStorage()
  if (!storage) return null

  const rawPayload = storage.getItem(STORAGE_KEY)
  if (!rawPayload) return null

  try {
    const payload = JSON.parse(rawPayload)
    if (!payload || typeof payload !== 'object') return null
    if (!payload.metadata || typeof payload.metadata !== 'object') return null
    if (payload.metadata.game !== 'centmille') return null
    if (payload.metadata.formatVersion !== 2) return null
    if (payload.metadata.mode !== 'manual') return null
    if (!payload.snapshot || typeof payload.snapshot !== 'object') return null

    return payload
  } catch {
    return null
  }
}

export const saveCurrentGame = (snapshot, undoStack = []) => {
  const storage = getStorage()
  if (!storage) return null

  const payload = makeManualSavePayload(snapshot, undoStack)
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(payload))
    return payload
  } catch {
    const fallbackPayload = makeManualSavePayload(snapshot, [])
    storage.setItem(STORAGE_KEY, JSON.stringify(fallbackPayload))
    return fallbackPayload
  }
}

export const clearCurrentGame = () => {
  const storage = getStorage()
  if (!storage) return
  storage.removeItem(STORAGE_KEY)
}

export const loadGrimoireIds = () => {
  const storage = getStorage()
  if (!storage) return []

  const raw = storage.getItem(GRIMOIRE_STORAGE_KEY)
  if (!raw) return []

  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return [...new Set(parsed.filter((id) => typeof id === 'string' && id.length > 0))]
  } catch {
    return []
  }
}

export const saveGrimoireIds = (ids) => {
  const uniqueIds = Array.isArray(ids)
    ? [...new Set(ids.filter((id) => typeof id === 'string' && id.length > 0))]
    : []
  const storage = getStorage()
  if (!storage) return uniqueIds

  storage.setItem(GRIMOIRE_STORAGE_KEY, JSON.stringify(uniqueIds))
  return uniqueIds
}

export const mergeGrimoireIds = (ids = []) => {
  const existing = loadGrimoireIds()
  const incoming = Array.isArray(ids) ? ids : []
  return saveGrimoireIds([...existing, ...incoming])
}

export const clearGrimoireIds = () => {
  const storage = getStorage()
  if (!storage) return
  storage.removeItem(GRIMOIRE_STORAGE_KEY)
}

export const loadLastPlayers = () => {
  const storage = getStorage()
  if (!storage) return null

  const raw = storage.getItem(LAST_PLAYERS_STORAGE_KEY)
  if (!raw) return null

  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed) || parsed.length < 2) return null
    const cleaned = parsed
      .filter((name) => typeof name === 'string')
      .map((name) => name.trim())
      .filter(Boolean)
    if (cleaned.length < 2) return null
    const normalized = cleaned.map((name) => name.toLowerCase())
    if (new Set(normalized).size !== normalized.length) return null
    return cleaned
  } catch {
    return null
  }
}

export const saveLastPlayers = (names) => {
  const storage = getStorage()
  if (!storage || !Array.isArray(names)) return null

  const cleaned = names
    .filter((name) => typeof name === 'string')
    .map((name) => name.trim())
    .filter(Boolean)
  if (cleaned.length < 2) return null

  storage.setItem(LAST_PLAYERS_STORAGE_KEY, JSON.stringify(cleaned))
  return cleaned
}

const keepKnownSettings = (setup) =>
  Object.fromEntries(
    Object.entries(SETUP_VALUES)
      .filter(([key, values]) => values.includes(setup?.[key]))
      .map(([key]) => [key, setup[key]])
  )

export const loadLastSetup = () => {
  const storage = getStorage()
  if (!storage) return {}

  try {
    return keepKnownSettings(JSON.parse(storage.getItem(LAST_SETUP_STORAGE_KEY)))
  } catch {
    return {}
  }
}

// Merged over the stored setup: a 10 000 game has no Cent Mille options and must not erase them.
export const saveLastSetup = (setup) => {
  const storage = getStorage()
  if (!storage) return null

  const merged = { ...loadLastSetup(), ...keepKnownSettings(setup) }
  try {
    storage.setItem(LAST_SETUP_STORAGE_KEY, JSON.stringify(merged))
  } catch {
    // A full storage must not crash a running game over a home screen preference.
    return null
  }
  return merged
}

export { GRIMOIRE_STORAGE_KEY, LAST_PLAYERS_STORAGE_KEY, LAST_SETUP_STORAGE_KEY, STORAGE_KEY }
