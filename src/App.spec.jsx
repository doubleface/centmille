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

const gameWithLines = (linesByPlayer, { turn = 0, hands = {}, ...options } = {}) => {
  const game = new Game(['Alice', 'Bob', 'Chloé'], {
    mode: 'cent-mille',
    rng: () => 0.5,
    ...options,
  })
  for (const [index, lines] of linesByPlayer.entries()) {
    const player = game.players[index]
    player.hasOpened = lines.length > 0
    player.score = lines.at(-1) ?? 0
    player.checkpointHistory = [0, ...lines]
    player.previousCheckpointScore = lines.at(-2) ?? 0
    player.hand = [...(hands[player.name] ?? [])]
    for (const [line, cumulative] of lines.entries()) {
      const turnScore = cumulative - (lines[line - 1] ?? 0)
      game.events.push({ type: 'score', player: player.name, turnScore, cumulative })
    }
  }
  game.currentPlayerIndex = turn
  return game
}

// Bob holds the bomb and Chloé plays the last turn before it explodes.
const gameBeforeBomb = ({ bobLines = [3000, 4000, 5000], hand = [], storm = false } = {}) => {
  const game = gameWithLines([[1200], bobLines, [4200]], { turn: 2, hands: { Bob: hand } })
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

const sheetOf = (name, game) =>
  buildRowsByPlayer(game.getSnapshot())
    [name].map((row) => (row.isDowngraded ? `~${row.label}~` : row.label))
    .join(' ')
const bobSheet = (game) => sheetOf('Bob', game)

const bustUntilTurnOf = (name, game) => {
  while (game.getCurrentPlayer().name !== name) game.recordBust()
}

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

  it('crosses out the score a theft left to the player', () => {
    const game = gameBeforeBomb({ bobLines: [3000, 4500, 5000] })
    game.getCurrentPlayer().hand = ['pickpocket']
    game.playCard('pickpocket')
    game.recordTurn(NO_COLLISION)

    expect(bobSheet(game)).toBe('3000 ~4500~ ~5000~ ~4000~')
  })

  it('leaves the dash of a player who has not opened', () => {
    const game = gameBeforeBomb({ bobLines: [] })
    game.currentPlayerIndex = 1
    game.turnsPlayedInRound = 1
    game.recordBust()
    game.recordBust()

    expect(game.events.some((event) => event.type === 'bomb-exploded')).toBe(true)
    expect(bobSheet(game)).toBe('—')
  })

  it.each([
    [['bouclier', 'parachute'], '3000 4000 ~5000~ 4500'],
    [['skip', 'parachute'], '3000 ~4000~ ~5000~ 3500'],
    [['skip', 'bouclier'], '3000 4000 ~5000~'],
    [['parachute', 'parachute'], '3000 ~4000~ ~5000~ 4000 4300'],
    [['parachute', 'bouclier'], '3000 ~4000~ ~5000~ 4000 4500'],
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

describe('score sheet when points move outside a score', () => {
  const steal = (game) => game.playCard('pickpocket')
  const refuseGage = (game) => game.playCard('main-faible', { targetIndex: 1, refuseGage: true })
  const bet = (game) => {
    game.playCard('parieur', { targetIndex: 2 })
    game.recordBust()
    game.recordBust()
  }
  const drain = (game) => {
    game.players[1].status.vampire = true
    game.recordTurn(800)
  }
  const payTax = (game) => {
    game.activeTaxCollector = { collectorIndex: 2, remainingTurns: 3 }
    game.recordTurn(1000)
  }
  const loseDuel = (game) => {
    game.activeDuels = [
      { challengerIndex: 0, targetIndex: 1, challengerScore: 900, targetScore: null },
    ]
    game.recordTurn(600)
  }

  it.each([
    ['is robbed', [3000, 4500, 5000], 2, ['pickpocket'], steal, '3000 ~4500~ ~5000~ 4000'],
    ['robs another', [3000, 4500], 1, ['pickpocket'], steal, '3000 ~4500~ 5500'],
    [
      'refuses a dare',
      [3000, 4000, 4400],
      0,
      ['main-faible'],
      refuseGage,
      '3000 ~4000~ ~4400~ 3900',
    ],
    ['wins a bet', [3000, 4500], 1, ['parieur'], bet, '3000 ~4500~ 5500'],
    ['drains points in a collision', [3000, 5500], 1, [], drain, '3000 5500 ~6300~ 6800'],
    ['pays the tax', [3000, 4500], 1, [], payTax, '3000 4500 ~5500~ 5300'],
    ['loses a duel', [3000, 4500], 1, [], loseDuel, '3000 ~4500~ ~5100~ 4100'],
  ])('crosses out only the scores no longer held when Bob %s', (_, bobLines, turn, hand, act, expected) => {
    const game = gameWithLines([[1200], bobLines, [6300]], { turn })
    game.getCurrentPlayer().hand = [...hand]
    act(game)
    expect(bobSheet(game)).toBe(expected)

    bustUntilTurnOf('Bob', game)
    game.recordTurn(700)
    expect(bobSheet(game)).toBe(`${expected} ${game.players[1].score}`)
  })

  it('gives a score its own line when the player reaches a lost score again', () => {
    const game = gameWithLines([[1200], [3000, 4500, 5500], [4700]], {
      turn: 2,
      hands: { Chloé: ['pickpocket'] },
    })
    game.recordTurn(800)
    expect(bobSheet(game)).toBe('3000 4500 ~5500~')

    bustUntilTurnOf('Bob', game)
    game.recordTurn(2000)
    game.playCard('pickpocket')
    expect(bobSheet(game)).toBe('3000 4500 ~5500~ ~6500~ 5500')
  })

  it('crosses out a score that came from a gain when the player then falls', () => {
    const game = gameWithLines([[1200], [3000, 5500], [6300]], { turn: 1 })
    drain(game)
    game.recordTurn(1300)
    expect(sheetOf('Chloé', game)).toBe('~6300~ 1300')
    game.recordTurn(5600)

    expect(bobSheet(game)).toBe('3000 5500 ~6300~ ~6800~')
  })

  const marksOf = (name, game) =>
    buildRowsByPlayer(game.getSnapshot())[name].map((row) => `${row.label}:${row.bustCount}`)

  it('moves the failure marks to the new line when a gain changes the score', () => {
    const game = gameWithLines([[2000, 3000], [4200], [6300]], { hands: { Alice: ['parieur'] } })
    game.playCard('parieur', { targetIndex: 1 })
    game.recordBust()
    game.recordBust()
    expect(marksOf('Alice', game)).toEqual(['2000:0', '3000:0', '4000:1'])

    game.recordBust()
    game.recordTurn(700)
    expect(marksOf('Alice', game)).toEqual(['2000:0', '3000:0', '4000:1', '4700:0'])
  })

  it('keeps a failure made after a fall beside the last line', () => {
    const game = gameWithLines([[1200], [3000, 5000], [4200]], { turn: 2 })
    game.recordTurn(800)
    bustUntilTurnOf('Bob', game)
    game.recordBust()
    bustUntilTurnOf('Bob', game)
    game.recordTurn(700)

    expect(bobSheet(game)).toBe('3000 ~5000~ 3700')
    expect(marksOf('Bob', game)).toEqual(['3000:0', '5000:1', '3700:0'])
  })
})

describe('score sheet after several falls between two scores', () => {
  it.each([
    'quick-10k',
    'cent-mille',
  ])('keeps both scores crossed out after a second collision in %s', (mode) => {
    const game = gameWithLines([[3400], [3000, 4000, 5000], [4200]], { mode, turn: 2 })
    game.recordTurn(800)
    game.recordTurn(600)
    expect(bobSheet(game)).toBe('3000 ~4000~ ~5000~')

    game.recordTurn(700)
    expect(bobSheet(game)).toBe('3000 ~4000~ ~5000~ 3700')
  })

  it('keeps both scores crossed out after a collision during La Tempête', () => {
    const game = gameWithLines([[1200], [3000, 4000, 5000], [4200]], { turn: 2 })
    game.activeTableEvent = { id: 'tempete', remainingTurns: 5 }
    game.recordTurn(800)
    expect(bobSheet(game)).toBe('3000 ~4000~ ~5000~')

    game.recordBust()
    game.recordTurn(700)
    expect(bobSheet(game)).toBe('3000 ~4000~ ~5000~ 3700')
  })

  it('crosses out every score of a player sent back to zero by La Tempête', () => {
    const game = gameWithLines([[1200], [4000, 5000], [4200]], { turn: 2 })
    game.activeTableEvent = { id: 'tempete', remainingTurns: 5 }
    game.recordTurn(800)

    expect(game.players[1].score).toBe(0)
    expect(bobSheet(game)).toBe('~4000~ ~5000~')
  })

  it('keeps the older scores after a purchase between a fall and its shield', () => {
    const game = gameWithLines([
      [15000, 19500],
      [8000, 12000],
      [7000, 10000],
    ])
    game.turnsPlayedInRound = 2
    game.bombState = { holderIndex: 0, remainingTableRounds: 1 }
    game.recordTurn(500)
    while (game.pendingInteractions[0].type !== 'shop') {
      game.resolvePendingInteraction({ cardId: game.pendingInteractions[0].choices[0] })
    }
    game.buyShopCard('common')
    expect(sheetOf('Alice', game)).toBe('15000 ~19500~ ~20000~ 18500')

    game.resolvePendingInteraction({ cardId: 'bouclier' })
    expect(sheetOf('Alice', game)).toBe('15000 ~19500~ ~20000~ 19000')
  })
})

describe('score sheet when a third failure costs no points', () => {
  it('leaves the score uncrossed on a tier the player cannot fall below', () => {
    const game = gameWithLines([[15000, 20000], [8000], [7000]], { tierFloorEnabled: true })
    game.players[0].highestTierReached = 20000
    game.players[0].failedTurnsInRow = 2
    game.recordBust()

    expect(game.players[0].score).toBe(20000)
    expect(sheetOf('Alice', game)).toBe('15000 20000')
  })

  it('crosses out the dash of a player who has not opened', () => {
    const game = new Game(['Alice', 'Bob'])
    for (let turn = 0; turn < 5; turn += 1) game.recordBust()

    expect(sheetOf('Alice', game)).toBe('~—~')
    expect(bobSheet(game)).toBe('—')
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
      players: [{ name: 'Alice', score: 1200, checkpointHistory: [0, 1200] }],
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
      players: [{ name: 'Alice', score: 800, checkpointHistory: [0, 800] }],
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
        { name: 'Alice', score: 1100, checkpointHistory: [0, 1100] },
        { name: 'Bob', score: 400, checkpointHistory: [0, 400] },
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
        { name: 'Alice', score: 1200, checkpointHistory: [0, 1200], failedTurnsInRow: 1 },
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
