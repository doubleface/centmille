import { describe, expect, it } from 'vitest'
import { computeGameSummary } from './gameStats.js'

describe('computeGameSummary', () => {
  it('ranks players descending and keeps winnerName first on tie', () => {
    const summary = computeGameSummary({
      players: [
        { name: 'Bob', score: 10000 },
        { name: 'Alice', score: 10000 },
        { name: 'Charlie', score: 4500 },
      ],
      winnerName: 'Alice',
      events: [
        { type: 'score', player: 'Alice', turnScore: 1500 },
        { type: 'score', player: 'Bob', turnScore: 2200 },
        { type: 'bust', player: 'Charlie' },
        { type: 'downgrade', player: 'Charlie', from: 1000, to: 500 },
        { type: 'downgrade', player: 'Bob', from: 500, to: 500 },
        { type: 'card-played', player: 'Alice', cardId: 'doubleur' },
      ],
    })

    expect(summary.standings).toEqual([
      { name: 'Alice', score: 10000, rank: 1 },
      { name: 'Bob', score: 10000, rank: 2 },
      { name: 'Charlie', score: 4500, rank: 3 },
    ])
    expect(summary.bestTurn).toEqual({ player: 'Bob', turnScore: 2200 })
    expect(summary.turnsPlayed).toBe(3)
    expect(summary.bustCount).toBe(1)
    expect(summary.downgradeCount).toBe(1)
    expect(summary.cardsPlayedCount).toBe(1)
  })

  it('handles empty or non-array inputs safely', () => {
    expect(computeGameSummary()).toEqual({
      standings: [],
      bestTurn: null,
      turnsPlayed: 0,
      bustCount: 0,
      downgradeCount: 0,
      cardsPlayedCount: 0,
    })

    const summary = computeGameSummary({ players: null, events: null })
    expect(summary.standings).toEqual([])
    expect(summary.bestTurn).toBeNull()
  })

  it('handles tie when winner is second and when two non-winners tie', () => {
    const summary = computeGameSummary({
      players: [
        { name: 'Alice', score: 10000 },
        { name: 'Bob', score: 5000 },
        { name: 'Charlie', score: 5000 },
        { name: 'Dana', score: 10000 },
      ],
      winnerName: 'Dana',
      events: [],
    })

    expect(summary.standings.map((entry) => entry.name)).toEqual([
      'Dana',
      'Alice',
      'Bob',
      'Charlie',
    ])
  })
})
