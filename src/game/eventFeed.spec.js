import { describe, expect, it } from 'vitest'
import { buildFeedEntries, buildFullLogEntries, formatFeedEvent } from './eventFeed.js'

describe('eventFeed', () => {
  it('formats all silent events into French messages', () => {
    const events = [
      { type: 'tax-paid', from: 'Alice', to: 'Bob', amount: 200 },
      { type: 'bet-won', player: 'Alice', target: 'Bob', amount: 1000 },
      { type: 'duel-resolved', winner: 'Alice', loser: 'Bob' },
      { type: 'pickpocket', thief: 'Alice', victim: 'Bob', amount: 500 },
      {
        type: 'teleporteur',
        player: 'Alice',
        target: 'Bob',
        playerScore: 4000,
        targetScore: 2000,
      },
      { type: 'troc', player: 'Alice', target: 'Bob' },
      { type: 'vampire-drain', player: 'Alice', amount: 500 },
      { type: 'bomb-passed', from: 'Alice', to: 'Bob' },
      { type: 'turn-skipped-frozen', player: 'Bob' },
      { type: 'gage', player: 'Bob', cardId: 'annonceur' },
      { type: 'gage', player: 'Bob', cardId: 'custom-gage' },
      { type: 'gage-refused', player: 'Bob', penalty: 500 },
      { type: 'mutinerie-theft', thief: 'Bob', victim: 'Alice' },
      { type: 'tier-crossed', player: 'Alice', tier: 20000 },
      { type: 'cards-expired', player: 'Alice' },
      { type: 'shield-used', player: 'Bob', restoredScore: 2000 },
      { type: 'parachute-used', player: 'Bob', score: 1500 },
      { type: 'mirror-used', player: 'Bob' },
      { type: 'shop-purchased', player: 'Alice', cost: 2000 },
    ]

    const entries = buildFeedEntries(events)
    expect(entries).toHaveLength(events.length)
    expect(entries[0]).toContain('verse 200 pts de taxe')
    expect(entries[9]).toContain("L'Annonceur")
    expect(entries[10]).toContain('custom-gage')
    expect(entries[17]).toContain('Miroir')
    expect(entries[18]).toContain('boutique (-2000 pts)')
  })

  it('formats full log entries in reverse chronological order and ignores unknown/noop events', () => {
    const events = [
      { type: 'score', player: 'Alice', turnScore: 600, cumulative: 600 },
      { type: 'bust', player: 'Bob' },
      { type: 'downgrade', player: 'Alice', from: 600, to: 600 },
      { type: 'downgrade', player: 'Alice', from: 600, to: 0 },
      { type: 'card-played', player: 'Alice', cardId: 'gel' },
      { type: 'card-played', player: 'Alice', cardId: 'unknown-card' },
      { type: 'magic-number', player: 'Alice', name: 'Jackpot' },
      { type: 'magic-number', player: 'Alice' },
      { type: 'table-event', eventId: 'happy-hour', name: 'Happy Hour' },
      { type: 'table-event', eventId: 'happy-hour' },
      { type: 'table-event', eventId: 'unknown-event' },
      { type: 'achievement', player: 'Alice', achievementId: 'premier-sang', name: 'Premier sang' },
      { type: 'achievement', player: 'Alice', achievementId: 'premier-sang' },
      { type: 'achievement', player: 'Alice', achievementId: 'unknown-ach' },
      { type: 'red-zone', player: 'Alice' },
      { type: 'bomb-exploded', player: 'Bob', from: 2000, to: 1000 },
      { type: 'crown-changed', player: 'Alice' },
      { type: 'bounty-claimed', hunter: 'Bob', leader: 'Alice' },
      { type: 'boomerang', player: 'Bob', attacker: 'Alice' },
      { type: 'pandora-curse', player: 'Alice' },
      { type: 'escalation-changed', player: 'Alice', multiplier: 2, threshold: 20000 },
      { type: 'unknown-event' },
    ]

    const log = buildFullLogEntries(events)
    expect(log[0].message).toContain('Escalade ×2')
    expect(log[1].message).toContain('malédiction de Pandore')
    expect(log.at(-1).message).toContain('Alice valide +600 pts')
    expect(log.some((entry) => entry.message.includes('chute de 600 à 600'))).toBe(false)
    expect(log.some((entry) => entry.message.includes('unknown-card'))).toBe(true)
    expect(log.some((entry) => entry.message.includes('un nombre magique'))).toBe(true)
    expect(log.some((entry) => entry.message.includes('Happy Hour'))).toBe(true)
    expect(log.some((entry) => entry.message.includes('Premier sang'))).toBe(true)

    expect(formatFeedEvent(null)).toBeNull()
    expect(buildFeedEntries(null)).toEqual([])
    expect(buildFullLogEntries(null)).toEqual([])
  })
})
