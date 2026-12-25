import { newDiceTurn, restoreDiceTurn } from './DiceTurn.js'
import { PlayerState } from './PlayerState.js'
import { settlePendingInteractions } from './pendingInteractions.js'

export function serializeGame(game) {
  const winnerIndex = game.winner ? game.players.indexOf(game.winner) : null

  return {
    targetScore: game.targetScore,
    openingScore: game.openingScore,
    mode: game.mode,
    diceMode: game.diceMode,
    diceTurn: game.diceTurn ? structuredClone(game.diceTurn) : null,
    diceCarry: game.diceCarry ? structuredClone(game.diceCarry) : null,
    diceBustCarry: game.diceBustCarry ? structuredClone(game.diceBustCarry) : null,
    canUndoDiceCard: game.canUndoDiceCard(),
    redZoneEnabled: game.modeConfig.redZoneEnabled,
    redZoneThreshold: game.modeConfig.redZoneThreshold,
    shopEnabled: game.modeConfig.shopEnabled,
    escalationEnabled: game.modeConfig.escalationEnabled,
    tierFloorEnabled: game.modeConfig.tierFloorEnabled,
    allowOvershootWin: game.modeConfig.allowOvershootWin,
    periodicTableEventInterval: game.modeConfig.periodicTableEventInterval,
    redZoneSabotageMaxRecipients: game.modeConfig.redZoneSabotageMaxRecipients,
    tableMultiplier: game.tableMultiplier,
    handLimit: game.modeConfig.handLimit,
    currentPlayerIndex: game.currentPlayerIndex,
    players: game.players.map((player) => player.toSnapshot()),
    winnerIndex,
    events: game.events.map((event) => ({ ...event })),
    crossedGlobalTiers: [...game.crossedGlobalTiers],
    crownHolderIndex: game.crownHolderIndex,
    crownBountyAvailable: game.crownBountyAvailable,
    activeTableEvent: game.activeTableEvent ? { ...game.activeTableEvent } : null,
    turnDirection: game.turnDirection,
    turnsPlayedInRound: game.turnsPlayedInRound,
    tableRoundCount: game.tableRoundCount,
    firstBloodAwarded: game.firstBloodAwarded,
    coupDeclatAwarded: game.coupDeclatAwarded,
    lastPlayedCardId: game.lastPlayedCardId,
    lastTurnWasBust: game.lastTurnWasBust,
    welcomeCardGivenTo: [...game.welcomeCardGivenTo],
    activeTurnModifiers: {
      ...game.activeTurnModifiers,
      declarativeCards: [...game.activeTurnModifiers.declarativeCards],
    },
    activeBets: game.activeBets.map((b) => ({ ...b })),
    activeDuels: game.activeDuels.map((d) => ({ ...d })),
    activeTaxCollector: game.activeTaxCollector ? { ...game.activeTaxCollector } : null,
    bombState: game.bombState ? { ...game.bombState } : null,
    pendingInteractions: game.pendingInteractions.map((pi) => ({
      ...pi,
      choices: pi.choices ? [...pi.choices] : undefined,
      availableCards: pi.availableCards ? [...pi.availableCards] : undefined,
      checkpointHistoryBefore: pi.checkpointHistoryBefore
        ? [...pi.checkpointHistoryBefore]
        : undefined,
    })),
    pendingInteraction: game.pendingInteractions[0] ?? null,
    discoveredIds: [...game.discoveredIds],
  }
}

export function deserializeGame(GameClass, snapshot) {
  if (!snapshot || typeof snapshot !== 'object') {
    throw new Error('Snapshot must be an object')
  }

  if (!Array.isArray(snapshot.players) || snapshot.players.length < 2) {
    throw new Error('Snapshot must contain at least 2 players')
  }

  const playerNames = snapshot.players.map((player) => player.name)
  const game = new GameClass(playerNames, {
    mode: snapshot.mode,
    targetScore: snapshot.targetScore,
    openingScore: snapshot.openingScore,
    redZoneEnabled: snapshot.redZoneEnabled,
    shopEnabled: snapshot.shopEnabled,
    escalationEnabled: snapshot.escalationEnabled,
    tierFloorEnabled: snapshot.tierFloorEnabled,
    allowOvershootWin: snapshot.allowOvershootWin,
    periodicTableEventInterval: snapshot.periodicTableEventInterval,
    redZoneSabotageMaxRecipients: snapshot.redZoneSabotageMaxRecipients,
  })
  game.tableMultiplier =
    Number.isInteger(snapshot.tableMultiplier) && snapshot.tableMultiplier >= 1
      ? snapshot.tableMultiplier
      : 1

  if (snapshot.diceMode === 'virtual') {
    game.setDiceMode('virtual')
    game.diceTurn = restoreDiceTurn(snapshot.diceTurn)
    if (snapshot.diceCarry) {
      newDiceTurn(snapshot.diceCarry)
      game.diceCarry = structuredClone(snapshot.diceCarry)
    }
    if (snapshot.diceBustCarry) {
      newDiceTurn(snapshot.diceBustCarry)
      game.diceBustCarry = structuredClone(snapshot.diceBustCarry)
    }
  }
  game.currentPlayerIndex = snapshot.currentPlayerIndex

  for (const [index, playerSnapshot] of snapshot.players.entries()) {
    game.players[index] = PlayerState.fromSnapshot(playerSnapshot)
  }

  game.winner = snapshot.winnerIndex === null ? null : game.players[snapshot.winnerIndex]
  game.events = Array.isArray(snapshot.events) ? snapshot.events.map((event) => ({ ...event })) : []

  game.crossedGlobalTiers = Array.isArray(snapshot.crossedGlobalTiers)
    ? [...snapshot.crossedGlobalTiers]
    : []
  game.crownHolderIndex = snapshot.crownHolderIndex ?? null
  game.crownBountyAvailable = Boolean(snapshot.crownBountyAvailable)
  game.activeTableEvent = snapshot.activeTableEvent ? { ...snapshot.activeTableEvent } : null
  game.turnDirection = snapshot.turnDirection ?? 1
  game.turnsPlayedInRound = snapshot.turnsPlayedInRound ?? 0
  game.tableRoundCount = snapshot.tableRoundCount ?? 0
  game.firstBloodAwarded = Boolean(snapshot.firstBloodAwarded)
  game.coupDeclatAwarded = Boolean(snapshot.coupDeclatAwarded)
  game.lastPlayedCardId = snapshot.lastPlayedCardId ?? null
  game.lastTurnWasBust = Boolean(snapshot.lastTurnWasBust)
  game.activeTurnModifiers = snapshot.activeTurnModifiers
    ? {
        ...snapshot.activeTurnModifiers,
        declarativeCards: Array.isArray(snapshot.activeTurnModifiers.declarativeCards)
          ? [...snapshot.activeTurnModifiers.declarativeCards]
          : [],
      }
    : game.createDefaultTurnModifiers()
  game.activeBets = Array.isArray(snapshot.activeBets)
    ? snapshot.activeBets.map((b) => ({ ...b }))
    : []
  game.activeDuels = Array.isArray(snapshot.activeDuels)
    ? snapshot.activeDuels.map((d) => ({ ...d }))
    : []
  game.activeTaxCollector = snapshot.activeTaxCollector ? { ...snapshot.activeTaxCollector } : null
  game.bombState = snapshot.bombState ? { ...snapshot.bombState } : null
  game.pendingInteractions = Array.isArray(snapshot.pendingInteractions)
    ? snapshot.pendingInteractions.map((pi) => ({
        ...pi,
        choices: pi.choices ? [...pi.choices] : undefined,
        availableCards: pi.availableCards ? [...pi.availableCards] : undefined,
        checkpointHistoryBefore: pi.checkpointHistoryBefore
          ? [...pi.checkpointHistoryBefore]
          : undefined,
      }))
    : snapshot.pendingInteraction
      ? [{ ...snapshot.pendingInteraction }]
      : []
  game.discoveredIds = Array.isArray(snapshot.discoveredIds) ? [...snapshot.discoveredIds] : []
  game.welcomeCardGivenTo = Array.isArray(snapshot.welcomeCardGivenTo)
    ? [...snapshot.welcomeCardGivenTo]
    : []
  settlePendingInteractions(game)

  return game
}
