// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest'
import {
  buildCollisionReviewQueue,
  buildRevealQueue,
  buildRowsByPlayer,
  playDowngradeSound,
  preloadCardImages,
  REVEALABLE_EVENT_TYPES,
} from './App.jsx'
import { Game } from './game/Game.js'
import soundPlayer from './sound/soundPlayer.js'

// Bob holds the bomb and Chloé plays the last turn before it explodes.
const gameBeforeBomb = ({ bobLines = [3000, 4000, 5000], hand = [], storm = false } = {}) => {
  const game = new Game(['Alice', 'Bob', 'Chloé'], { mode: 'cent-mille', rng: () => 0.5 })
  for (const [index, lines] of [[1200], bobLines, [4200]].entries()) {
    const player = game.players[index]
    player.hasOpened = true
    player.score = lines.at(-1)
    player.checkpointHistory = [0, ...lines]
    player.previousCheckpointScore = lines.at(-2) ?? 0
    for (const cumulative of lines) {
      game.events.push({ type: 'score', player: player.name, turnScore: 0, cumulative })
    }
  }
  game.players[1].hand = [...hand]
  game.currentPlayerIndex = 2
  game.turnsPlayedInRound = 2
  game.bombState = { holderIndex: 1, remainingTableRounds: 1 }
  if (storm) game.activeTableEvent = { id: 'tempete', remainingTurns: 5 }
  return game
}
const NO_COLLISION = 700
const COLLISION_WITH_BOB = 800

const defend = (game, cards) => {
  for (const cardId of cards) {
    game.resolvePendingInteraction(cardId === 'skip' ? { skip: true } : { cardId })
  }
  expect(game.pendingInteractions).toEqual([])
}

const bobSheet = (game) =>
  buildRowsByPlayer(game.getSnapshot())
    .Bob.map((row) => (row.isDowngraded ? `~${row.label}~` : row.label))
    .join(' ')

describe('score sheet after the bomb', () => {
  it.each([
    ['nobody defends', [], '3000 4000 ~5000~'],
    ['a parachute eases the fall', ['parachute'], '3000 4000 ~5000~ 4500'],
    ['a shield cancels the fall', ['bouclier'], '3000 4000 5000'],
  ])('crosses out only the lost score when %s', (_, cards, expected) => {
    const game = gameBeforeBomb({ hand: cards })
    game.recordTurn(NO_COLLISION)
    defend(game, cards)

    expect(bobSheet(game)).toBe(expected)

    game.recordBust()
    game.recordTurn(600)
    expect(bobSheet(game)).toBe(`${expected} ${game.players[1].score}`)
  })

  it('keeps the lost score crossed out when the player reaches it again', () => {
    const game = gameBeforeBomb()
    game.recordTurn(NO_COLLISION)
    game.recordBust()
    game.recordTurn(1000)

    expect(bobSheet(game)).toBe('3000 4000 ~5000~ 5000')
  })

  it('crosses out the only score of a player sent back to zero', () => {
    const game = gameBeforeBomb({ bobLines: [2000] })
    game.recordTurn(NO_COLLISION)

    expect(game.players[1].score).toBe(0)
    expect(bobSheet(game)).toBe('~2000~')
  })

  it.each([
    [['bouclier', 'parachute'], '3000 4000 ~5000~ 4500'],
    [['skip', 'parachute'], '3000 ~4000~ ~5000~ 3500'],
    [['skip', 'bouclier'], '3000 4000 ~5000~'],
    [['parachute', 'parachute'], '3000 ~4000~ ~5000~ 4000 4300'],
  ])('follows a collision then the bomb answered with %j', (cards, expected) => {
    const game = gameBeforeBomb({ hand: cards.filter((cardId) => cardId !== 'skip') })
    game.recordTurn(COLLISION_WITH_BOB)
    defend(game, cards)

    expect(bobSheet(game)).toBe(expected)
  })

  it('uncrosses every score a shield gives back after a storm collision and the bomb', () => {
    const game = gameBeforeBomb({ hand: ['bouclier'], storm: true })
    game.recordTurn(COLLISION_WITH_BOB)
    expect(game.players[1].score).toBe(0)
    defend(game, ['bouclier'])

    expect(game.players[1].checkpointHistory).toEqual([0, 3000, 4000])
    expect(bobSheet(game)).toBe('3000 4000 ~5000~')
  })

  it('leaves the lost score crossed out when a shield blocks a collision in a later turn', () => {
    const game = gameBeforeBomb()
    game.recordTurn(NO_COLLISION)
    game.recordBust()
    game.recordTurn(1500)
    game.players[1].hand = ['bouclier']
    game.recordTurn(600)
    defend(game, ['bouclier'])

    expect(bobSheet(game)).toBe('3000 4000 ~5000~ 5500')
  })
})

describe('buildRowsByPlayer', () => {
  it('bars a score without re-displaying the previous score', () => {
    const snapshot = {
      players: [{ name: 'Alice' }, { name: 'Bob' }],
      events: [
        { type: 'score', player: 'Alice', cumulative: 1200 },
        { type: 'bust', player: 'Alice' },
        { type: 'bust', player: 'Alice' },
        { type: 'bust', player: 'Alice' },
        { type: 'downgrade', player: 'Alice', from: 1200, to: 500 },
      ],
    }

    const rowsByPlayer = buildRowsByPlayer(snapshot)

    // No re-display: single row, score barred, bust marks cleared
    expect(rowsByPlayer.Alice).toHaveLength(1)
    expect(rowsByPlayer.Alice[0]).toMatchObject({
      label: '1200',
      isDowngraded: true,
      bustCount: 0,
    })
  })

  it('bars a score and clears the bust marks on that score', () => {
    const snapshot = {
      players: [{ name: 'Alice' }, { name: 'Bob' }],
      events: [
        { type: 'score', player: 'Alice', cumulative: 1200 },
        { type: 'bust', player: 'Alice' },
        { type: 'bust', player: 'Alice' },
        { type: 'bust', player: 'Alice' },
        { type: 'downgrade', player: 'Alice', from: 1200, to: 1200 },
      ],
    }

    const rowsByPlayer = buildRowsByPlayer(snapshot)

    // Score is barred, bust marks are cleared
    expect(rowsByPlayer.Alice).toHaveLength(1)
    expect(rowsByPlayer.Alice[0]).toMatchObject({
      label: '1200',
      isDowngraded: true,
      bustCount: 0,
    })
  })

  it('handles shield-used by restoring isDowngraded to false', () => {
    const snapshot = {
      players: [{ name: 'Alice', score: 1200 }],
      events: [
        { type: 'score', player: 'Alice', cumulative: 1200 },
        { type: 'downgrade', player: 'Alice', from: 1200, to: 500 },
        { type: 'shield-used', player: 'Alice', restoredScore: 1200 },
      ],
    }

    const rowsByPlayer = buildRowsByPlayer(snapshot)
    expect(rowsByPlayer.Alice).toHaveLength(1)
    expect(rowsByPlayer.Alice[0]).toMatchObject({
      label: '1200',
      isDowngraded: false,
    })
  })

  it('handles parachute-used by pushing a new row with the cushioned score', () => {
    const snapshot = {
      players: [{ name: 'Alice', score: 800 }],
      events: [
        { type: 'score', player: 'Alice', cumulative: 1200 },
        { type: 'downgrade', player: 'Alice', from: 1200, to: 500 },
        { type: 'parachute-used', player: 'Alice', score: 800 },
      ],
    }

    const rowsByPlayer = buildRowsByPlayer(snapshot)
    expect(rowsByPlayer.Alice).toHaveLength(2)
    expect(rowsByPlayer.Alice[0]).toMatchObject({
      label: '1200',
      isDowngraded: true,
    })
    expect(rowsByPlayer.Alice[1]).toMatchObject({
      label: '800',
      isDowngraded: false,
    })
  })

  it('adjusts active row when player.score differs from last active row (e.g. pickpocket, boutique)', () => {
    const snapshot = {
      players: [
        { name: 'Alice', score: 1100 },
        { name: 'Bob', score: 400 },
      ],
      events: [
        { type: 'score', player: 'Alice', cumulative: 1000 },
        { type: 'score', player: 'Bob', cumulative: 500 },
      ],
    }

    // Alice gained 100 (vampire), Bob lost 100
    const rowsByPlayer = buildRowsByPlayer(snapshot)

    expect(rowsByPlayer.Alice).toHaveLength(2)
    expect(rowsByPlayer.Alice[0].isDowngraded).toBe(true)
    expect(rowsByPlayer.Alice[1]).toMatchObject({ label: '1100', isDowngraded: false })

    expect(rowsByPlayer.Bob).toHaveLength(2)
    expect(rowsByPlayer.Bob[0].isDowngraded).toBe(true)
    expect(rowsByPlayer.Bob[1]).toMatchObject({ label: '400', isDowngraded: false })
  })

  it('clears displayed bust marks when effaceur is played and resumes counting from 0', () => {
    const snapshot = {
      players: [
        { name: 'Alice', score: 1200, failedTurnsInRow: 1 },
        { name: 'Bob', score: 0 },
      ],
      events: [
        { type: 'score', player: 'Alice', cumulative: 1200 },
        { type: 'bust', player: 'Alice' },
        { type: 'bust', player: 'Alice' },
        { type: 'card-played', player: 'Alice', cardId: 'effaceur' },
        { type: 'bust', player: 'Alice' },
      ],
    }

    const rowsByPlayer = buildRowsByPlayer(snapshot)

    expect(rowsByPlayer.Alice).toHaveLength(1)
    expect(rowsByPlayer.Alice[0]).toMatchObject({
      label: '1200',
      isDowngraded: false,
      bustCount: 1,
    })
  })

  it('builds a collision review queue for effective downgrades', () => {
    const actionEvents = [
      { type: 'score', player: 'Alice', cumulative: 1200 },
      { type: 'downgrade', player: 'Bob', from: 1800, to: 1000 },
      { type: 'downgrade', player: 'Charly', from: 500, to: 500 },
      { type: 'downgrade', player: 'Alice', from: 1200, to: 900 },
    ]

    expect(buildCollisionReviewQueue(actionEvents)).toEqual([
      { player: 'Bob', from: 1800, to: 1000 },
      { player: 'Alice', from: 1200, to: 900 },
    ])
    expect(buildCollisionReviewQueue(null)).toEqual([])
  })

  it('builds reveal queue filtering only revealable events', () => {
    expect(buildRevealQueue(null)).toEqual([])

    const actionEvents = [
      { type: 'card-drawn', player: 'Alice', cardId: 'bouclier' },
      { type: 'score', player: 'Alice', cumulative: 1000 },
      { type: 'magic-number', player: 'Alice', magicId: 'ascending' },
      { type: 'table-event', eventId: 'happy-hour' },
      { type: 'achievement', achievementId: 'premier-sang' },
      { type: 'consolation', player: 'Bob', cardId: 'reset' },
      { type: 'bounty-claimed', hunter: 'Alice', leader: 'Bob' },
      { type: 'crown-changed', player: 'Alice' },
      { type: 'red-zone', player: 'Alice' },
      { type: 'bomb-exploded', player: 'Bob' },
      { type: 'pandora-curse', player: 'Alice' },
      { type: 'boomerang', player: 'Alice', attacker: 'Bob' },
      { type: 'card-played', player: 'Alice', cardId: 'gel' },
      { type: 'escalation-changed', player: 'Alice', multiplier: 2, threshold: 20000 },
      { type: 'downgrade', player: 'Bob', from: 1000, to: 500 },
    ]

    const queue = buildRevealQueue(actionEvents)
    expect(queue).toHaveLength(13)
    expect(queue.map((e) => e.type)).toEqual([
      'card-drawn',
      'magic-number',
      'table-event',
      'achievement',
      'consolation',
      'bounty-claimed',
      'crown-changed',
      'red-zone',
      'bomb-exploded',
      'pandora-curse',
      'boomerang',
      'card-played',
      'escalation-changed',
    ])
    expect(REVEALABLE_EVENT_TYPES).toHaveLength(13)
  })

  it('handles null snapshot and initial bust before any score', () => {
    expect(buildRowsByPlayer(null)).toEqual({})

    const rowsByPlayer = buildRowsByPlayer({
      players: [{ name: 'Alice' }, { name: 'Bob' }],
      events: [{ type: 'bust', player: 'Alice' }],
    })
    expect(rowsByPlayer.Alice).toEqual([
      { label: '—', variant: 'normal', isDowngraded: false, bustCount: 1 },
    ])
  })

  it('delegates downgrade sound playback to shared soundPlayer', () => {
    const playSpy = vi.spyOn(soundPlayer, 'play').mockReturnValue(true)

    playDowngradeSound()

    expect(playSpy).toHaveBeenCalledWith('downgrade', undefined)
    playSpy.mockRestore()
  })

  it('preloads card images sequentially one by one and reports progress', () => {
    const loadedUrls = []
    const progressEvents = []
    const originalImage = window.Image

    window.Image = class {
      set src(url) {
        loadedUrls.push(url)
        if (url === '/cards/fail.jpg') {
          this.onerror?.()
        } else {
          this.onload?.()
        }
      }
    }

    preloadCardImages(
      [
        { image: '/cards/one.jpg' },
        { image: '' },
        { image: '/cards/fail.jpg' },
        { image: '/cards/two.jpg' },
      ],
      (status) => progressEvents.push(status)
    )

    expect(loadedUrls).toEqual(['/cards/one.jpg', '/cards/fail.jpg', '/cards/two.jpg'])
    expect(progressEvents).toEqual([
      { loaded: 0, processed: 0, total: 3, done: false },
      { loaded: 1, processed: 1, total: 3, done: false },
      { loaded: 1, processed: 2, total: 3, done: false },
      { loaded: 2, processed: 3, total: 3, done: true },
    ])

    window.Image = null
    preloadCardImages([{ image: '/cards/three.jpg' }])
    expect(loadedUrls).toHaveLength(3)

    window.Image = originalImage
  })
})
