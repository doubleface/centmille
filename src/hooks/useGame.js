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
    return Game.fromSnapshot(payload.snapshot)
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

  const snapshot = useMemo(() => {
    if (!game) return null
    void revision
    return game.getSnapshot()
  }, [game, revision])

  const startGame = (playerNames, options = {}) => {
    const nextGame = new Game(playerNames, { ...options, discoveredIds: grimoireIds })
    saveCurrentGame(nextGame.getSnapshot())
    setGame(nextGame)
    setRevision((value) => value + 1)

    return nextGame.getSnapshot()
  }

  const recordTurn = (turnScore, turnOptions = {}) => {
    if (!game) throw new Error('No active game')

    const actionEvents = game.recordTurn(turnScore, turnOptions)
    syncGrimoire(game)
    saveCurrentGame(game.getSnapshot())
    setRevision((value) => value + 1)

    return actionEvents
  }

  const recordBust = (bustOptions = {}) => {
    if (!game) throw new Error('No active game')

    const actionEvents = game.recordBust(bustOptions)
    syncGrimoire(game)
    saveCurrentGame(game.getSnapshot())
    setRevision((value) => value + 1)

    return actionEvents
  }

  const playCard = (cardId, payload = {}) => {
    if (!game) throw new Error('No active game')

    const actionEvents = game.playCard(cardId, payload)
    syncGrimoire(game)
    saveCurrentGame(game.getSnapshot())
    setRevision((value) => value + 1)

    return actionEvents
  }

  const resolvePendingInteraction = (choice = {}) => {
    if (!game) throw new Error('No active game')

    const actionEvents = game.resolvePendingInteraction(choice)
    syncGrimoire(game)
    saveCurrentGame(game.getSnapshot())
    setRevision((value) => value + 1)

    return actionEvents
  }

  const undoLastEvent = () => {
    if (!game) throw new Error('No active game')

    const restoredSnapshot = game.undoLastEvent()
    if (!restoredSnapshot) return null

    saveCurrentGame(restoredSnapshot)
    setRevision((value) => value + 1)

    return restoredSnapshot
  }

  const setDiceMode = (mode) => {
    if (!game) throw new Error('No active game')
    game.setDiceMode(mode)
    saveCurrentGame(game.getSnapshot())
    setRevision((value) => value + 1)
  }

  const rollDice = (options) => {
    if (!game) throw new Error('No active game')
    game.rollDice(options)
    saveCurrentGame(game.getSnapshot())
    setRevision((value) => value + 1)
  }

  const finishDiceTurn = () => {
    if (!game) throw new Error('No active game')
    const actionEvents = game.finishDiceTurn()
    syncGrimoire(game)
    saveCurrentGame(game.getSnapshot())
    setRevision((value) => value + 1)
    return actionEvents
  }

  const resetGrimoire = () => {
    clearGrimoireIds()
    setGrimoireIds([])
    if (game) {
      game.discoveredIds = []
      saveCurrentGame(game.getSnapshot())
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
