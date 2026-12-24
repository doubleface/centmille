import { useMemo, useState } from 'react'
import { Game } from '../game/Game.js'
import {
  clearCurrentGame,
  clearGrimoireIds,
  loadCurrentGame,
  loadGrimoireIds,
  mergeGrimoireIds,
  saveCurrentGame,
} from '../storage/storage.js'

const restoreGameFromStorage = () => {
  const payload = loadCurrentGame()
  if (!payload) return null

  try {
    const restored = Game.fromSnapshot(payload.snapshot)
    restored.restoreUndoHistory(payload.undoStack)
    return restored
  } catch {
    clearCurrentGame()
    return null
  }
}

export const useGame = () => {
  const [game, setGame] = useState(() => restoreGameFromStorage())
  const [grimoireIds, setGrimoireIds] = useState(() => {
    const restored = restoreGameFromStorage()
    return restored?.discoveredIds?.length
      ? mergeGrimoireIds(restored.discoveredIds)
      : loadGrimoireIds()
  })
  const [revision, setRevision] = useState(0)

  const syncGrimoire = (targetGame) => {
    const nextIds = mergeGrimoireIds(targetGame.discoveredIds)
    setGrimoireIds((prev) =>
      prev.length === nextIds.length && prev.every((id, idx) => id === nextIds[idx])
        ? prev
        : nextIds
    )
  }

  const persistGame = (targetGame, snapshotOverride = null) => {
    saveCurrentGame(snapshotOverride ?? targetGame.getSnapshot(), targetGame.getUndoHistory())
  }

  const snapshot = useMemo(() => {
    if (!game) return null
    void revision
    return game.getSnapshot()
  }, [game, revision])

  const startGame = (playerNames, options = {}) => {
    const nextGame = new Game(playerNames, { ...options, discoveredIds: grimoireIds })
    if (options.diceMode === 'virtual') nextGame.setDiceMode('virtual')
    persistGame(nextGame)
    setGame(nextGame)
    setRevision((value) => value + 1)

    return nextGame.getSnapshot()
  }

  const recordTurn = (turnScore, turnOptions = {}) => {
    if (!game) throw new Error('No active game')

    const actionEvents = game.recordTurn(turnScore, turnOptions)
    syncGrimoire(game)
    persistGame(game)
    setRevision((value) => value + 1)

    return actionEvents
  }

  const recordBust = (bustOptions = {}) => {
    if (!game) throw new Error('No active game')

    const actionEvents = game.recordBust(bustOptions)
    syncGrimoire(game)
    persistGame(game)
    setRevision((value) => value + 1)

    return actionEvents
  }

  const playCard = (cardId, payload = {}) => {
    if (!game) throw new Error('No active game')

    const actionEvents = game.playCard(cardId, payload)
    syncGrimoire(game)
    persistGame(game)
    setRevision((value) => value + 1)

    return actionEvents
  }

  const resolvePendingInteraction = (choice = {}) => {
    if (!game) throw new Error('No active game')

    const actionEvents = game.resolvePendingInteraction(choice)
    syncGrimoire(game)
    persistGame(game)
    setRevision((value) => value + 1)

    return actionEvents
  }

  const undoLastEvent = () => {
    if (!game) throw new Error('No active game')

    const restoredSnapshot = game.undoLastEvent()
    if (!restoredSnapshot) return null

    persistGame(game, restoredSnapshot)
    setRevision((value) => value + 1)

    return restoredSnapshot
  }

  const setDiceMode = (mode) => {
    if (!game) throw new Error('No active game')
    game.setDiceMode(mode)
    persistGame(game)
    setRevision((value) => value + 1)
  }

  const rollDice = (options) => {
    if (!game) throw new Error('No active game')
    game.rollDice(options)
    persistGame(game)
    setRevision((value) => value + 1)
  }

  const finishDiceTurn = (turnOptions) => {
    if (!game) throw new Error('No active game')
    const actionEvents =
      turnOptions !== undefined ? game.finishDiceTurn(turnOptions) : game.finishDiceTurn()
    syncGrimoire(game)
    persistGame(game)
    setRevision((value) => value + 1)
    return actionEvents
  }

  const resetGrimoire = () => {
    clearGrimoireIds()
    setGrimoireIds([])
    if (game) {
      game.discoveredIds = []
      persistGame(game)
      setRevision((value) => value + 1)
    }
  }

  const resetGame = () => {
    clearCurrentGame()
    setGame(null)
    setRevision(0)
  }

  return {
    game,
    snapshot,
    grimoireIds,
    startGame,
    recordTurn,
    recordBust,
    undoLastEvent,
    resetGame,
    resetGrimoire,
    playCard,
    resolvePendingInteraction,
    setDiceMode,
    rollDice,
    finishDiceTurn,
  }
}
