import { describe, expect, it } from 'vitest'
import { Game } from './Game.js'

describe('Cent Mille Escalade (Recette A)', () => {
  it('escalates tableMultiplier monotonically at 10k, 25k, 50k and 75k with snapshot & undo', () => {
    const game = new Game(['Alice', 'Bob', 'Charlie'], {
      mode: 'cent-mille',
      escalationEnabled: true,
      allowOvershootWin: true,
      rng: () => 0.99,
    })

    expect(game.tableMultiplier).toBe(1)
    expect(game.modeConfig.tierFloorEnabled).toBe(true)
    expect(game.modeConfig.periodicTableEventInterval).toBe(5)
    expect(game.modeConfig.redZoneSabotageMaxRecipients).toBe(1)

    // Reach 10k -> escalates to x2
    game.players[0].hasOpened = true
    game.players[0].score = 9000
    game.players[0].checkpointHistory = [0, 9000]
    const ev10 = game.recordTurn(1000)
    expect(game.tableMultiplier).toBe(2)
    expect(ev10).toContainEqual(
      expect.objectContaining({
        type: 'escalation-changed',
        player: 'Alice',
        multiplier: 2,
        threshold: 10000,
      })
    )

    // Snapshot roundtrip preserves escalation state
    const restored = Game.fromSnapshot(game.getSnapshot())
    expect(restored.tableMultiplier).toBe(2)
    expect(restored.modeConfig.escalationEnabled).toBe(true)
    expect(restored.modeConfig.allowOvershootWin).toBe(true)

    // Bob validates 1000 -> doubled to 2000 automatically!
    const bobEv = game.recordTurn(1000)
    expect(game.players[1].score).toBe(2000)
    expect(bobEv[0]).toMatchObject({ type: 'score', turnScore: 2000, cumulative: 2000 })

    // Undo restores Bob's turn and keeps tableMultiplier at 2; second undo rolls back multiplier to 1
    game.undoLastEvent()
    expect(game.players[1].score).toBe(0)
    expect(game.tableMultiplier).toBe(2)
    game.undoLastEvent()
    expect(game.tableMultiplier).toBe(1)

    // Reach 25k -> x3, 50k -> x5, then 75k -> x8
    game.tableMultiplier = 2
    game.players[0].score = 23000
    game.players[0].checkpointHistory = [0, 10000, 23000]
    const ev25 = game.recordTurn(1000) // +2000 = 25000
    expect(game.tableMultiplier).toBe(3)
    expect(ev25).toContainEqual(
      expect.objectContaining({ type: 'escalation-changed', multiplier: 3, threshold: 25000 })
    )

    game.players[1].hasOpened = true
    game.players[1].score = 47000
    game.players[1].checkpointHistory = [0, 47000]
    const ev50 = game.recordTurn(1000) // +3000 = 50000
    expect(game.tableMultiplier).toBe(5)
    expect(ev50).toContainEqual(
      expect.objectContaining({ type: 'escalation-changed', multiplier: 5, threshold: 50000 })
    )

    game.players[2].hasOpened = true
    game.players[2].score = 70000
    game.players[2].checkpointHistory = [0, 70000]
    const ev75 = game.recordTurn(1000) // +5000 = 75000
    expect(game.tableMultiplier).toBe(8)
    expect(ev75).toContainEqual(
      expect.objectContaining({ type: 'escalation-changed', multiplier: 8, threshold: 75000 })
    )
  })

  it('stacks arrondi, tableMultiplier and doubleur without compounding virtual diceCarry', () => {
    const game = new Game(['Alice', 'Bob'], {
      mode: 'cent-mille',
      escalationEnabled: true,
      rng: () => 0.99,
    })
    game.tableMultiplier = 2
    game.players[0].hasOpened = true
    game.players[0].hand = ['arrondi', 'doubleur']
    game.setDiceMode('virtual')
    game.playCard('arrondi')
    game.playCard('doubleur')
    game.rng = (() => {
      const faces = [1, 5, 2, 3, 6].map((face) => (face - 0.5) / 6)
      return () => faces.shift() ?? 0.99
    })()
    game.rollDice()
    expect(game.diceTurn.total).toBe(150)
    // arrondi(150)=200 -> *2 (escalation)=400 -> *2 (doubleur)=800
    game.finishDiceTurn()
    expect(game.players[0].score).toBe(800)
    // diceCarry stores un-escalated value (800 / 2 = 400) so Bob won't compound x2 -> x4
    expect(game.diceCarry.total).toBe(400)
  })

  it('enforces tier floor safety net on busts, collisions, bombs, devil, miroir and parachute', () => {
    const game = new Game(['Alice', 'Bob', 'Charlie'], {
      mode: 'cent-mille',
      escalationEnabled: true,
      rng: () => 0.99,
    })
    const [alice, bob] = game.players
    alice.hasOpened = true
    alice.score = 22000
    alice.highestTierReached = 20000
    alice.checkpointHistory = [0, 15000, 22000]
    alice.previousCheckpointScore = 15000
    alice.failedTurnsInRow = 2

    // 3rd bust drops Alice to floor 20000 (not 15000)
    game.recordBust()
    expect(alice.score).toBe(20000)

    // Parachute with floor 20000 keeps Alice >= 20000
    alice.score = 22000
    alice.checkpointHistory = [0, 15000, 22000]
    alice.previousCheckpointScore = 15000
    alice.hand = ['parachute']
    game.pendingInteractions.push({
      type: 'defensive-reaction',
      victimIndex: 0,
      attackerIndex: null,
      from: 22000,
      to: 20000,
      checkpointHistoryBefore: [0, 15000, 22000],
      availableCards: ['parachute'],
    })
    game.resolvePendingInteraction({ cardId: 'parachute' })
    expect(alice.score).toBe(21000)

    // Miroir respects attacker's tier floor
    alice.score = 21000
    alice.checkpointHistory = [0, 15000, 21000]
    bob.hand = ['miroir']
    game.pendingInteractions.push({
      type: 'defensive-reaction',
      victimIndex: 1,
      attackerIndex: 0,
      from: 10000,
      to: 5000,
      checkpointHistoryBefore: [0, 5000, 10000],
      availableCards: ['miroir'],
    })
    game.resolvePendingInteraction({ cardId: 'miroir' })
    expect(alice.score).toBe(20000)

    // Bomb explosion respects floor
    alice.score = 21000
    alice.checkpointHistory = [0, 15000, 21000]
    game.bombState = { holderIndex: 0, remainingTableRounds: 1 }
    game.currentPlayerIndex = 2
    game.turnsPlayedInRound = 2
    game.advanceTurn()
    expect(alice.score).toBe(20000)
  })

  it('triggers periodic table event every 5 rounds and caps Red Zone sabotage to top rival', () => {
    const game = new Game(['Alice', 'Bob', 'Charlie', 'Dana'], {
      mode: 'cent-mille',
      escalationEnabled: true,
      allowOvershootWin: true,
      rng: () => 0.99,
    })

    // Periodic event every 5 rounds
    game.tableRoundCount = 4
    game.turnsPlayedInRound = 3
    game.currentPlayerIndex = 3
    game.advanceTurn()
    expect(game.tableRoundCount).toBe(5)
    expect(game.activeTableEvent).not.toBeNull()

    // Red Zone sabotage goes only to Bob (highest-scoring opponent)
    game.players[0].hasOpened = true
    game.players[0].score = 89000
    game.players[0].highestTierReached = 80000
    game.players[0].checkpointHistory = [0, 80000, 89000]
    game.players[1].score = 50000 // top rival
    game.players[2].score = 30000
    game.players[3].score = 10000
    game.crossedGlobalTiers = [20000, 40000, 60000, 80000]
    game.currentPlayerIndex = 0
    game.tableMultiplier = 1

    const events = game.recordTurn(1500)
    const sabotageEvents = events.filter((event) => event.reason === 'red-zone-sabotage')
    expect(sabotageEvents).toHaveLength(1)
    expect(sabotageEvents[0].player).toBe('Bob')
  })

  it('allows winning on overshoot >= 100000 in physical, virtual and card effects', () => {
    // Physical turn overshoot wins
    const g1 = new Game(['Alice', 'Bob'], {
      mode: 'cent-mille',
      escalationEnabled: true,
      allowOvershootWin: true,
      rng: () => 0.99,
    })
    g1.players[0].hasOpened = true
    g1.players[0].score = 99500
    g1.players[0].highestTierReached = 80000
    g1.recordTurn(1000)
    expect(g1.players[0].score).toBe(100500)
    expect(g1.winner).toBe(g1.players[0])

    // Virtual dice overshoot is allowed and wins
    const g2 = new Game(['Alice', 'Bob'], {
      mode: 'cent-mille',
      escalationEnabled: true,
      allowOvershootWin: true,
      rng: () => 0.99,
    })
    g2.players[0].hasOpened = true
    g2.players[0].score = 99500
    g2.players[0].highestTierReached = 80000
    g2.setDiceMode('virtual')
    g2.rng = (() => {
      const faces = [1, 1, 1, 2, 3].map((face) => (face - 0.5) / 6)
      return () => faces.shift() ?? 0.99
    })()
    g2.rollDice()
    g2.finishDiceTurn()
    expect(g2.players[0].score).toBe(100500)
    expect(g2.winner).toBe(g2.players[0])

    // Pickpocket triggers escalation & overshoot win
    const g3 = new Game(['Alice', 'Bob'], {
      mode: 'cent-mille',
      escalationEnabled: true,
      allowOvershootWin: true,
      redZoneEnabled: false,
      rng: () => 0.99,
    })
    g3.players[0].hasOpened = true
    g3.players[0].score = 99500
    g3.players[0].hand = ['pickpocket']
    g3.players[1].score = 5000
    g3.playCard('pickpocket')
    expect(g3.players[0].score).toBe(100500)
    expect(g3.winner).toBe(g3.players[0])
  })

  it('switches to x1 precision finish when exact target is within 500 * tableMultiplier', () => {
    const game = new Game(['Alice', 'Bob'], {
      mode: 'cent-mille',
      escalationEnabled: true,
      allowOvershootWin: false,
      rng: () => 0.99,
    })
    game.tableMultiplier = 8
    const [alice, bob] = game.players
    alice.hasOpened = true
    bob.hasOpened = true

    // Gap = 4000 == 500 * 8 -> still uses x8 and wins on 500
    alice.score = 96000
    alice.highestTierReached = 80000
    alice.checkpointHistory = [0, 80000, 96000]
    expect(game.getEffectiveTurnMultiplier(alice)).toBe(8)
    game.recordTurn(500)
    expect(alice.score).toBe(100000)
    expect(game.winner).toBe(alice)

    // Gap = 3900 < 500 * 8 -> switches to x1 (virtual dice + diceCarry match x1)
    const g2 = new Game(['Alice', 'Bob'], {
      mode: 'cent-mille',
      escalationEnabled: true,
      allowOvershootWin: false,
      rng: () => 0.99,
    })
    g2.tableMultiplier = 8
    g2.players[0].hasOpened = true
    g2.players[0].score = 96100
    g2.players[0].highestTierReached = 80000
    g2.players[0].checkpointHistory = [0, 80000, 96100]
    g2.players[1].hasOpened = true
    expect(g2.getEffectiveTurnMultiplier(g2.players[0])).toBe(1)

    g2.setDiceMode('virtual')
    g2.rng = (() => {
      const faces = [1, 1, 1, 2, 3].map((face) => (face - 0.5) / 6)
      return () => faces.shift() ?? 0.99
    })()
    g2.rollDice()
    g2.finishDiceTurn()
    expect(g2.players[0].score).toBe(97100)
    expect(g2.diceCarry.total).toBe(1000)

    // Exact finish to 100000 succeeds in x1
    g2.setDiceMode('physical')
    g2.currentPlayerIndex = 0
    g2.recordTurn(2900)
    expect(g2.players[0].score).toBe(100000)
    expect(g2.winner).toBe(g2.players[0])
  })

  it('prevents passive and card bonus gains from overshooting target in exact mode', () => {
    // 1. Parieur bet-won capped at exact target; exact hit wins immediately
    const gBet = new Game(['Alice', 'Bob'], {
      mode: 'cent-mille',
      escalationEnabled: true,
      allowOvershootWin: false,
      rng: () => 0.99,
    })
    gBet.players[0].score = 99900
    gBet.players[1].hasOpened = true
    gBet.activeBets = [{ betterIndex: 0, targetIndex: 1 }]
    gBet.currentPlayerIndex = 1
    gBet.setDiceMode('virtual')
    gBet.rng = (() => {
      const faces = [2, 2, 3, 4, 6].map((face) => (face - 0.5) / 6)
      return () => faces.shift() ?? 0.99
    })()
    gBet.rollDice()
    const betEvents = gBet.finishDiceTurn()
    expect(gBet.players[0].score).toBe(99900)
    expect(betEvents.filter((e) => e.type === 'bet-won')).toHaveLength(0)
    expect(gBet.winner).toBeNull()
    // Next turn for Alice is NOT soft-locked
    expect(() => gBet.rollDice()).not.toThrow()

    const gBetWin = new Game(['Alice', 'Bob'], {
      mode: 'cent-mille',
      escalationEnabled: true,
      allowOvershootWin: false,
      rng: () => 0.99,
    })
    gBetWin.players[0].score = 99000
    gBetWin.activeBets = [{ betterIndex: 0, targetIndex: 1 }]
    gBetWin.currentPlayerIndex = 1
    const winBetEvents = gBetWin.recordBust()
    expect(gBetWin.players[0].score).toBe(100000)
    expect(gBetWin.winner).toBe(gBetWin.players[0])
    expect(winBetEvents).toContainEqual(
      expect.objectContaining({ type: 'bet-won', player: 'Alice', amount: 1000 })
    )

    // 2. Duel skips bonus when winner would overshoot (both challenger & target branches)
    const gDuel1 = new Game(['Alice', 'Bob'], {
      mode: 'cent-mille',
      allowOvershootWin: false,
      rng: () => 0.99,
    })
    gDuel1.players[0].score = 99500
    gDuel1.players[1].score = 5000
    gDuel1.activeDuels = [
      { challengerIndex: 0, targetIndex: 1, challengerScore: 1000, targetScore: null },
    ]
    gDuel1.resolveDuels(1, 500, [])
    expect(gDuel1.players[0].score).toBe(99500)
    expect(gDuel1.players[1].score).toBe(4000)

    const gDuel2 = new Game(['Alice', 'Bob'], {
      mode: 'cent-mille',
      allowOvershootWin: false,
      rng: () => 0.99,
    })
    gDuel2.players[0].score = 5000
    gDuel2.players[1].score = 99500
    gDuel2.activeDuels = [
      { challengerIndex: 0, targetIndex: 1, challengerScore: 500, targetScore: null },
    ]
    gDuel2.resolveDuels(1, 1000, [])
    expect(gDuel2.players[1].score).toBe(99500)
    expect(gDuel2.players[0].score).toBe(4000)

    // 3. Percepteur tax skipped when collector would overshoot
    const gTax = new Game(['Alice', 'Bob'], {
      mode: 'cent-mille',
      allowOvershootWin: false,
      rng: () => 0.99,
    })
    gTax.players[0].hasOpened = true
    gTax.players[0].score = 5000
    gTax.players[1].score = 99900
    gTax.activeTaxCollector = { collectorIndex: 1, remainingTurns: 2 }
    const taxEvents = gTax.recordTurn(1000)
    expect(gTax.players[1].score).toBe(99900)
    expect(gTax.players[0].score).toBe(6000)
    expect(taxEvents.filter((e) => e.type === 'tax-paid')).toHaveLength(0)

    // 4. Pickpocket rejected when it would exceed targetScore in exact mode
    const gPick = new Game(['Alice', 'Bob'], {
      mode: 'cent-mille',
      allowOvershootWin: false,
      redZoneEnabled: false,
      rng: () => 0.99,
    })
    gPick.players[0].score = 99500
    gPick.players[0].hand = ['pickpocket']
    gPick.players[1].score = 5000
    expect(() => gPick.playCard('pickpocket')).toThrow('Pickpocket would exceed target score')
  })
})
