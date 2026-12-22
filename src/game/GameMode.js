export const CENT_MILLE_ESCALATION_STEPS = Object.freeze([
  Object.freeze({ threshold: 10000, multiplier: 2 }),
  Object.freeze({ threshold: 25000, multiplier: 3 }),
  Object.freeze({ threshold: 50000, multiplier: 5 }),
  Object.freeze({ threshold: 75000, multiplier: 8 }),
])

export function getEffectiveTableMultiplier(
  playerScore,
  targetScore,
  tableMultiplier,
  allowOvershootWin
) {
  if (!Number.isInteger(tableMultiplier) || tableMultiplier <= 1) return 1
  if (!allowOvershootWin && targetScore - playerScore < 500 * tableMultiplier) {
    return 1
  }
  return tableMultiplier
}

export const QUICK_10K = Object.freeze({
  id: 'quick-10k',
  targetScore: 10000,
  openingScore: 500,
  tierInterval: null,
  tiers: Object.freeze([]),
  jokersEnabled: false,
  magicNumbersEnabled: false,
  achievementsEnabled: false,
  tableEventsEnabled: false,
  redZoneEnabled: false,
  redZoneThreshold: null,
  shopEnabled: false,
  handLimit: 3,
  rarityWeights: Object.freeze({
    common: 0.6,
    rare: 0.3,
    legendary: 0.1,
  }),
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
  escalationSteps: Object.freeze([]),
  tierFloorEnabled: false,
  allowOvershootWin: false,
})

export const CENT_MILLE = Object.freeze({
  id: 'cent-mille',
  targetScore: 100000,
  openingScore: 500,
  tierInterval: 20000,
  tiers: Object.freeze([20000, 40000, 60000, 80000]),
  jokersEnabled: true,
  magicNumbersEnabled: true,
  achievementsEnabled: true,
  tableEventsEnabled: true,
  redZoneEnabled: true,
  redZoneThreshold: 90000,
  shopEnabled: true,
  handLimit: 3,
  rarityWeights: Object.freeze({
    common: 0.6,
    rare: 0.3,
    legendary: 0.1,
  }),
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
  escalationSteps: Object.freeze([]),
  tierFloorEnabled: false,
  allowOvershootWin: false,
})

export const DIX_MILLE_BONUS = Object.freeze({
  id: 'dix-mille-bonus',
  targetScore: 10000,
  openingScore: 500,
  tierInterval: 5000,
  tiers: Object.freeze([5000]),
  jokersEnabled: true,
  magicNumbersEnabled: true,
  achievementsEnabled: true,
  tableEventsEnabled: true,
  redZoneEnabled: true,
  redZoneThreshold: 9000,
  shopEnabled: false,
  handLimit: 2,
  rarityWeights: Object.freeze({
    common: 0.65,
    rare: 0.3,
    legendary: 0.05,
  }),
  deckCardIds: Object.freeze([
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
  ]),
  allowedTableEventIds: Object.freeze([
    'happy-hour',
    'tour-eclair',
    'fete-des-2',
    'treve',
    'pluie-de-cartes',
    'sens-inverse',
  ]),
  allowedAchievementIds: Object.freeze(['premier-sang', 'miracule', 'coup-declat']),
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
  escalationSteps: Object.freeze([]),
  tierFloorEnabled: false,
  allowOvershootWin: false,
})

function cloneMode(base) {
  return {
    ...base,
    tiers: [...base.tiers],
    rarityWeights: { ...base.rarityWeights },
    deckCardIds: base.deckCardIds ? [...base.deckCardIds] : null,
    allowedTableEventIds: base.allowedTableEventIds ? [...base.allowedTableEventIds] : null,
    allowedAchievementIds: base.allowedAchievementIds ? [...base.allowedAchievementIds] : null,
    escalationSteps: [],
  }
}

export function resolveGameMode(options = {}) {
  const opts = options ?? {}

  if (opts.mode === 'cent-mille') {
    const escalationEnabled = Boolean(opts.escalationEnabled)
    return {
      ...cloneMode(CENT_MILLE),
      targetScore: opts.targetScore ?? CENT_MILLE.targetScore,
      openingScore: opts.openingScore ?? CENT_MILLE.openingScore,
      redZoneEnabled: opts.redZoneEnabled ?? CENT_MILLE.redZoneEnabled,
      shopEnabled: opts.shopEnabled ?? CENT_MILLE.shopEnabled,
      escalationEnabled,
      escalationSteps: escalationEnabled
        ? CENT_MILLE_ESCALATION_STEPS.map((step) => ({ ...step }))
        : [],
      tierFloorEnabled: opts.tierFloorEnabled ?? escalationEnabled,
      allowOvershootWin: opts.allowOvershootWin ?? false,
      periodicTableEventInterval: opts.periodicTableEventInterval ?? (escalationEnabled ? 5 : 10),
      redZoneSabotageMaxRecipients:
        opts.redZoneSabotageMaxRecipients !== undefined
          ? opts.redZoneSabotageMaxRecipients
          : escalationEnabled
            ? 1
            : null,
    }
  }

  if (opts.mode === 'dix-mille-bonus') {
    return {
      ...cloneMode(DIX_MILLE_BONUS),
      targetScore: opts.targetScore ?? DIX_MILLE_BONUS.targetScore,
      openingScore: opts.openingScore ?? DIX_MILLE_BONUS.openingScore,
    }
  }

  return {
    ...cloneMode(QUICK_10K),
    targetScore: opts.targetScore ?? QUICK_10K.targetScore,
    openingScore: opts.openingScore ?? QUICK_10K.openingScore,
  }
}

export const isBonusMode = (modeId) => resolveGameMode({ mode: modeId }).jokersEnabled
