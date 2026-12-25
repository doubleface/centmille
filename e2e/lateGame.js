import { Game } from '../src/game/Game.js'
import { makeManualSavePayload } from '../src/storage/storage.js'

export const PLAYERS = ['Alice', 'Bob', 'Chloé', 'David']
const TURN_SCORES = [200, 300, 500, 700, 1000, 1500]

const seededRng = (seed) => {
  let state = seed
  return () => {
    state = (state * 48271) % 2147483647
    return state / 2147483647
  }
}

const settle = (game) => {
  while (game.pendingInteractions.length > 0) {
    const interaction = game.pendingInteractions[0]
    game.resolvePendingInteraction(
      interaction.choices ? { cardId: interaction.choices[0] } : { skip: true }
    )
  }
}

/**
 * Plays a four-player Cent Mille game through the real engine until the player
 * about to play is within one big turn of winning, so the sheet is as long as
 * it gets and a single turn can end the game.
 */
export const playLateGame = ({ diceMode = 'physical', seed = 7 } = {}) => {
  const rng = seededRng(seed)
  const game = new Game(PLAYERS, {
    mode: 'cent-mille',
    escalationEnabled: true,
    allowOvershootWin: true,
    rng,
  })

  for (let turn = 0; turn < 2000; turn += 1) {
    if (turn > 120 && game.getCurrentPlayer().score >= 80000) break
    if (rng() < 0.3) {
      game.recordBust()
    } else {
      const score = TURN_SCORES[Math.floor(rng() * TURN_SCORES.length)]
      const projected = game.getCurrentPlayer().score + score * game.getEffectiveTurnMultiplier()
      if (projected >= game.targetScore || !game.getCurrentPlayer().hasOpened) {
        if (projected >= game.targetScore) game.recordBust()
        else game.recordTurn(Math.max(score, 500))
      } else {
        game.recordTurn(score)
      }
    }
    settle(game)
  }

  if (diceMode === 'virtual') game.setDiceMode('virtual')
  return makeManualSavePayload(game.getSnapshot(), [])
}
