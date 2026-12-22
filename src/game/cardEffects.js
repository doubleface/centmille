import { findCard } from './cardsCatalog.js'
import { diceTurnScore } from './DiceTurn.js'

const INSTANT_TARGET_CARDS = [
  'gel',
  'malediction',
  'parieur',
  'bombe',
  'duel',
  'troc',
  'main-faible',
  'aveugle',
  'annonceur',
]

export function validatePlayCard(game, cardId, payload = {}) {
  if (game.winner) throw new Error('Game is already over')
  if (!game.modeConfig.jokersEnabled) {
    throw new Error('Jokers are not enabled in this mode')
  }

  const player = game.getCurrentPlayer()
  const cardIndex = player.hand.indexOf(cardId)
  if (cardIndex === -1) {
    throw new Error('Card is not in player hand')
  }

  const card = findCard(cardId)
  if (!card) {
    throw new Error(`Unknown card: ${cardId}`)
  }

  if (cardId === 'echo' && game.lastPlayedCardId === null) {
    throw new Error('No previous card to echo')
  }

  const effectCardId = cardId === 'echo' ? game.lastPlayedCardId : cardId
  const effectCard = findCard(effectCardId)

  if (
    game.modeConfig.redZoneEnabled &&
    player.score >= game.modeConfig.redZoneThreshold &&
    (card.isOffensive || effectCard?.isOffensive)
  ) {
    throw new Error('Cannot play offensive card in Red Zone')
  }

  if (effectCardId === 'aspirateur' && !game.lastTurnWasBust) {
    throw new Error('Previous turn was not a bust')
  }

  if (effectCardId === 'aimant' && ![1, 5].includes(payload.face)) {
    throw new Error('Aimant exige le choix de la face 1 ou 5.')
  }

  if (effectCardId === 'contrat') {
    if (
      !Number.isInteger(payload.targetScore) ||
      payload.targetScore < 300 ||
      payload.targetScore % 100 !== 0
    ) {
      throw new Error('Contrat requires targetScore >= 300 and multiple of 100')
    }
  }

  if (INSTANT_TARGET_CARDS.includes(effectCardId)) {
    if (
      !Number.isInteger(payload.targetIndex) ||
      payload.targetIndex < 0 ||
      payload.targetIndex >= game.players.length ||
      payload.targetIndex === game.currentPlayerIndex
    ) {
      throw new Error('Invalid target player')
    }
  }

  if (cardId === 'pickpocket') {
    const amount = game.modeConfig.pickpocketAmount ?? 1000
    if (!game.findPickpocketTarget()) {
      throw new Error(`No opponent with at least ${amount} points`)
    }
    if (!game.canGrantBonusPoints(player, amount)) {
      throw new Error('Pickpocket would exceed target score')
    }
  }

  if (cardId === 'teleporteur') {
    if (!game.findTeleportTarget()) {
      throw new Error('No player ahead within 3000 points')
    }
  }

  const nextDiceTurn = game.previewDiceCard(effectCardId, payload)
  const turn = nextDiceTurn ?? game.diceTurn
  if (game.diceMode === 'virtual' && turn.phase === 'ready') {
    const modifiers = {
      ...game.getEffectiveTurnModifiers(),
      arrondi: game.activeTurnModifiers.arrondi || effectCardId === 'arrondi',
      doubleur: game.activeTurnModifiers.doubleur || effectCardId === 'doubleur',
      toutOuRien: game.activeTurnModifiers.toutOuRien || effectCardId === 'tout-ou-rien',
      contratTarget:
        effectCardId === 'contrat' ? payload.targetScore : game.activeTurnModifiers.contratTarget,
    }
    let projectedScore = player.score
    if (effectCardId === 'teleporteur') {
      projectedScore = game.findTeleportTarget()?.score ?? player.score
    } else if (effectCardId === 'pickpocket' && game.findPickpocketTarget()) {
      projectedScore += game.modeConfig.pickpocketAmount ?? 1000
    }
    // En ready, ni arrêter sans lancer ni relancer après dépassement ne serait légal.
    if (game.isBlockedByOvershoot(projectedScore + diceTurnScore(turn, modifiers))) {
      throw new Error('Cette carte dépasserait la cible avant le lancer obligatoire.')
    }
  }

  return { cardIndex, effectCardId, nextDiceTurn }
}

export function applyCardEffect(game, cardId, payload, actionEvents) {
  const card = findCard(cardId)
  const player = game.getCurrentPlayer()

  actionEvents.push({
    type: 'card-played',
    player: player.name,
    cardId,
    soundId: card?.soundId,
  })

  let targetIndex = payload.targetIndex
  if (card?.isOffensive && Number.isInteger(targetIndex)) {
    const targetCandidate = game.players[targetIndex]
    const boomerangIndex = targetCandidate.hand.indexOf('boomerang')
    if (boomerangIndex !== -1) {
      targetCandidate.hand.splice(boomerangIndex, 1)
      const firstDiscovery = game.markDiscovered('card:boomerang')
      actionEvents.push({
        type: 'boomerang',
        player: targetCandidate.name,
        attacker: player.name,
        cardId,
        soundId: 'rarity-legendary',
        firstDiscovery,
      })
      targetIndex = game.currentPlayerIndex
    }
  }

  const targetPlayer = Number.isInteger(targetIndex) ? game.players[targetIndex] : null

  switch (cardId) {
    case 'arrondi':
      game.activeTurnModifiers.arrondi = true
      break
    case 'doubleur':
      game.activeTurnModifiers.doubleur = true
      break
    case 'sniper':
      game.activeTurnModifiers.sniper = true
      break
    case 'assurance':
      game.activeTurnModifiers.assurance = true
      break
    case 'tout-ou-rien':
      game.activeTurnModifiers.toutOuRien = true
      break
    case 'contrat':
      game.activeTurnModifiers.contratTarget = payload.targetScore
      break
    case 'aspirateur':
    case 'sixieme-sens':
    case 'seconde-chance':
    case 'reset':
    case 'convertisseur':
    case 'cameleon':
    case 'petite-suite':
      game.activeTurnModifiers.declarativeCards.push(cardId)
      break
    case 'aimant':
      game.activeTurnModifiers.aimantFace = payload.face
      if (!game.activeTurnModifiers.declarativeCards.includes(cardId)) {
        game.activeTurnModifiers.declarativeCards.push(cardId)
      }
      break
    case 'gel':
      targetPlayer.status.frozen = true
      break
    case 'malediction':
      targetPlayer.status.cursed = true
      break
    case 'parieur':
      game.activeBets.push({
        betterIndex: game.currentPlayerIndex,
        targetIndex,
      })
      break
    case 'bombe':
      game.bombState = { holderIndex: targetIndex, remainingTableRounds: 3 }
      break
    case 'duel':
      game.activeDuels.push({
        challengerIndex:
          targetIndex === game.currentPlayerIndex ? payload.targetIndex : game.currentPlayerIndex,
        targetIndex,
        challengerScore: null,
        targetScore: null,
      })
      break
    case 'percepteur':
      game.activeTaxCollector = {
        collectorIndex: game.currentPlayerIndex,
        remainingTurns: game.players.length,
      }
      break
    case 'pickpocket': {
      const amount = game.modeConfig.pickpocketAmount ?? 1000
      const leader = game.findPickpocketTarget()
      if (leader) {
        leader.adjustScore(-amount)
        player.adjustScore(amount)
        actionEvents.push({
          type: 'pickpocket',
          thief: player.name,
          victim: leader.name,
          amount,
        })
      }
      break
    }
    case 'teleporteur': {
      const target = game.findTeleportTarget()
      if (target) {
        const oldPlayerScore = player.score
        const oldTargetScore = target.score
        player.adjustScore(oldTargetScore - oldPlayerScore)
        target.adjustScore(oldPlayerScore - oldTargetScore)
        actionEvents.push({
          type: 'teleporteur',
          player: player.name,
          target: target.name,
          playerScore: player.score,
          targetScore: target.score,
        })
      }
      break
    }
    case 'troc': {
      if (player.hand.length > 0 && targetPlayer.hand.length > 0) {
        const pIdx = Math.floor(game.rng() * player.hand.length)
        const tIdx = Math.floor(game.rng() * targetPlayer.hand.length)
        const pCard = player.hand[pIdx]
        const tCard = targetPlayer.hand[tIdx]
        player.hand[pIdx] = tCard
        targetPlayer.hand[tIdx] = pCard
        actionEvents.push({
          type: 'troc',
          player: player.name,
          target: targetPlayer.name,
          givenCardId: pCard,
          receivedCardId: tCard,
        })
      }
      break
    }
    case 'vampire':
      player.status.vampire = true
      break
    case 'effaceur':
      player.failedTurnsInRow = 0
      break
    case 'fantome':
      player.status.ghost = true
      break
    case 'bis':
      player.status.extraTurn = true
      break
    case 'pandore':
      if (game.rng() < 0.5) {
        const legCard = game.drawModeCardByRarity('legendary')
        if (legCard) {
          game.giveCardToPlayer(game.currentPlayerIndex, legCard.id, actionEvents, 'pandora')
        }
      } else {
        player.status.cursed = true
        actionEvents.push({
          type: 'pandora-curse',
          player: player.name,
          soundId: 'curse',
        })
      }
      break
    case 'main-faible':
      if (payload.refuseGage === true) {
        targetPlayer.adjustScore(-500)
        actionEvents.push({
          type: 'gage-refused',
          player: targetPlayer.name,
          cardId: 'main-faible',
          penalty: 500,
        })
      } else {
        actionEvents.push({
          type: 'gage',
          player: targetPlayer.name,
          cardId: 'main-faible',
        })
      }
      break
    case 'aveugle':
    case 'annonceur':
      actionEvents.push({
        type: 'gage',
        player: targetPlayer.name,
        cardId,
      })
      break
    case 'echo':
      if (game.lastPlayedCardId) {
        applyCardEffect(game, game.lastPlayedCardId, payload, actionEvents)
      }
      break
  }
}
