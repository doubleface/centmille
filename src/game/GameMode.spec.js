import { describe, expect, it } from 'vitest'
import {
  CENT_MILLE,
  CENT_MILLE_ESCALATION_STEPS,
  DIX_MILLE_BONUS,
  getEffectiveTableMultiplier,
  isBonusMode,
  QUICK_10K,
  resolveGameMode,
} from './GameMode.js'

describe('GameMode', () => {
  it('defines QUICK_10K mode with accurate presets', () => {
    expect(QUICK_10K).toEqual({
      id: 'quick-10k',
      targetScore: 10000,
      openingScore: 500,
      tierInterval: null,
      tiers: [],
      jokersEnabled: false,
      magicNumbersEnabled: false,
      achievementsEnabled: false,
      tableEventsEnabled: false,
      redZoneEnabled: false,
      redZoneThreshold: null,
      shopEnabled: false,
      handLimit: 3,
      rarityWeights: {
        common: 0.6,
        rare: 0.3,
        legendary: 0.1,
      },
      deckCardIds: null,
      allowedTableEventIds: null,
      allowedAchievementIds: null,
      periodicTableEventsEnabled: false,
      periodicTableEventInterval: 10,
      crownEnabled: false,
      redZoneSabotageEnabled: false,
      redZoneSabotageMaxRecipients: null,
      consolationProbability: 0,
      consolationCollisionOnly: false,
      pickpocketAmount: 1000,
      welcomeCardThreshold: null,
      escalationEnabled: false,
      escalationSteps: [],
      tierFloorEnabled: false,
      allowOvershootWin: false,
    })
  })

  it('defines CENT_MILLE mode with accurate presets', () => {
    expect(CENT_MILLE).toEqual({
      id: 'cent-mille',
      targetScore: 100000,
      openingScore: 500,
      tierInterval: 20000,
      tiers: [20000, 40000, 60000, 80000],
      jokersEnabled: true,
      magicNumbersEnabled: true,
      achievementsEnabled: true,
      tableEventsEnabled: true,
      redZoneEnabled: true,
      redZoneThreshold: 90000,
      shopEnabled: true,
      handLimit: 3,
      rarityWeights: {
        common: 0.6,
        rare: 0.3,
        legendary: 0.1,
      },
      deckCardIds: null,
      allowedTableEventIds: null,
      allowedAchievementIds: null,
      periodicTableEventsEnabled: true,
      periodicTableEventInterval: 10,
      crownEnabled: true,
      redZoneSabotageEnabled: true,
      redZoneSabotageMaxRecipients: null,
      consolationProbability: 1 / 3,
      consolationCollisionOnly: false,
      pickpocketAmount: 1000,
      welcomeCardThreshold: null,
      escalationEnabled: false,
      escalationSteps: [],
      tierFloorEnabled: false,
      allowOvershootWin: false,
    })
  })

  it('defines DIX_MILLE_BONUS mode with accurate presets', () => {
    expect(DIX_MILLE_BONUS).toEqual({
      id: 'dix-mille-bonus',
      targetScore: 10000,
      openingScore: 500,
      tierInterval: 5000,
      tiers: [5000],
      jokersEnabled: true,
      magicNumbersEnabled: true,
      achievementsEnabled: true,
      tableEventsEnabled: true,
      redZoneEnabled: true,
      redZoneThreshold: 9000,
      shopEnabled: false,
      handLimit: 2,
      rarityWeights: {
        common: 0.65,
        rare: 0.3,
        legendary: 0.05,
      },
      deckCardIds: [
        'arrondi',
        'convertisseur',
        'reset',
        'effaceur',
        'assurance',
        'petite-suite',
        'annonceur',
        'bouclier',
        'doubleur',
        'seconde-chance',
        'sixieme-sens',
        'gel',
        'malediction',
        'pickpocket',
        'cameleon',
        'miroir',
        'bis',
      ],
      allowedTableEventIds: [
        'happy-hour',
        'tour-eclair',
        'fete-des-2',
        'treve',
        'pluie-de-cartes',
        'sens-inverse',
      ],
      allowedAchievementIds: ['premier-sang', 'miracule', 'coup-declat'],
      periodicTableEventsEnabled: false,
      periodicTableEventInterval: 10,
      crownEnabled: false,
      redZoneSabotageEnabled: false,
      redZoneSabotageMaxRecipients: null,
      consolationProbability: 0.5,
      consolationCollisionOnly: true,
      pickpocketAmount: 500,
      welcomeCardThreshold: 1000,
      escalationEnabled: false,
      escalationSteps: [],
      tierFloorEnabled: false,
      allowOvershootWin: false,
    })
    expect(Object.isFrozen(DIX_MILLE_BONUS)).toBe(true)
    expect(Object.isFrozen(DIX_MILLE_BONUS.tiers)).toBe(true)
    expect(Object.isFrozen(DIX_MILLE_BONUS.rarityWeights)).toBe(true)
    expect(Object.isFrozen(DIX_MILLE_BONUS.deckCardIds)).toBe(true)
    expect(Object.isFrozen(DIX_MILLE_BONUS.allowedTableEventIds)).toBe(true)
    expect(Object.isFrozen(DIX_MILLE_BONUS.allowedAchievementIds)).toBe(true)
  })

  it('resolves default configuration as QUICK_10K without options', () => {
    const config = resolveGameMode()
    expect(config).toEqual(QUICK_10K)
    expect(config.tiers).not.toBe(QUICK_10K.tiers)
  })

  it('resolves QUICK_10K when passing null or empty object', () => {
    expect(resolveGameMode(null)).toEqual(QUICK_10K)
    expect(resolveGameMode({})).toEqual(QUICK_10K)
  })

  it('allows overrides for targetScore and openingScore in default quick-10k mode', () => {
    const config = resolveGameMode({
      targetScore: 5000,
      openingScore: 300,
    })

    expect(config).toEqual({
      ...QUICK_10K,
      targetScore: 5000,
      openingScore: 300,
    })
  })

  it('resolves CENT_MILLE when mode is "cent-mille"', () => {
    const config = resolveGameMode({ mode: 'cent-mille' })
    expect(config).toEqual(CENT_MILLE)
    expect(config.tiers).not.toBe(CENT_MILLE.tiers)
    expect(config.rarityWeights).not.toBe(CENT_MILLE.rarityWeights)
  })

  it('allows overrides for cent-mille mode parameters', () => {
    const config = resolveGameMode({
      mode: 'cent-mille',
      targetScore: 80000,
      openingScore: 1000,
      redZoneEnabled: false,
      shopEnabled: false,
    })

    expect(config).toEqual({
      ...CENT_MILLE,
      targetScore: 80000,
      openingScore: 1000,
      redZoneEnabled: false,
      shopEnabled: false,
    })
  })

  it('enables Recipe A escalation defaults when escalationEnabled is true', () => {
    const config = resolveGameMode({
      mode: 'cent-mille',
      escalationEnabled: true,
      allowOvershootWin: true,
    })
    expect(config.escalationEnabled).toBe(true)
    expect(config.escalationSteps).toEqual([
      { threshold: 10000, multiplier: 2 },
      { threshold: 25000, multiplier: 3 },
      { threshold: 50000, multiplier: 5 },
      { threshold: 75000, multiplier: 8 },
    ])
    expect(config.escalationSteps).toEqual(CENT_MILLE_ESCALATION_STEPS)
    expect(config.tierFloorEnabled).toBe(true)
    expect(config.periodicTableEventInterval).toBe(5)
    expect(config.redZoneSabotageMaxRecipients).toBe(1)
    expect(config.allowOvershootWin).toBe(true)

    const custom = resolveGameMode({
      mode: 'cent-mille',
      escalationEnabled: true,
      redZoneSabotageMaxRecipients: 2,
    })
    expect(custom.redZoneSabotageMaxRecipients).toBe(2)
  })

  it('computes effective table multiplier with precision finish in exact mode', () => {
    expect(getEffectiveTableMultiplier(0, 100000, 1, false)).toBe(1)
    expect(getEffectiveTableMultiplier(0, 100000, 0, false)).toBe(1)
    expect(getEffectiveTableMultiplier(0, 100000, 2.5, false)).toBe(1)
    expect(getEffectiveTableMultiplier(99000, 100000, 8, true)).toBe(8)
    expect(getEffectiveTableMultiplier(96000, 100000, 8, false)).toBe(8)
    expect(getEffectiveTableMultiplier(96100, 100000, 8, false)).toBe(1)
    expect(getEffectiveTableMultiplier(99500, 100000, 2, false)).toBe(1)
    expect(getEffectiveTableMultiplier(99000, 100000, 2, false)).toBe(2)
  })

  it('resolves DIX_MILLE_BONUS when mode is "dix-mille-bonus" with mutable copies', () => {
    const config = resolveGameMode({ mode: 'dix-mille-bonus' })
    expect(config).toEqual(DIX_MILLE_BONUS)
    expect(config.tiers).not.toBe(DIX_MILLE_BONUS.tiers)
    expect(config.rarityWeights).not.toBe(DIX_MILLE_BONUS.rarityWeights)
    expect(config.deckCardIds).not.toBe(DIX_MILLE_BONUS.deckCardIds)
    expect(config.allowedTableEventIds).not.toBe(DIX_MILLE_BONUS.allowedTableEventIds)
    expect(config.allowedAchievementIds).not.toBe(DIX_MILLE_BONUS.allowedAchievementIds)
  })

  it('allows overrides for dix-mille-bonus mode parameters', () => {
    const config = resolveGameMode({
      mode: 'dix-mille-bonus',
      targetScore: 15000,
      openingScore: 1000,
    })

    expect(config.targetScore).toBe(15000)
    expect(config.openingScore).toBe(1000)
    expect(config.tierInterval).toBe(5000)
  })

  describe('isBonusMode', () => {
    it('returns true for bonus modes and false for others', () => {
      expect(isBonusMode('cent-mille')).toBe(true)
      expect(isBonusMode('dix-mille-bonus')).toBe(true)
      expect(isBonusMode('quick-10k')).toBe(false)
      expect(isBonusMode(undefined)).toBe(false)
      expect(isBonusMode('unknown-mode')).toBe(false)
    })
  })
})
