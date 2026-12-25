import { evaluateAchievements } from './achievements.js'
import { applyCardEffect, validatePlayCard } from './cardEffects.js'
import { drawCardByRarity, drawDistinctCards, drawRandomCard, findCard } from './cardsCatalog.js'
import { applyCollisionChain } from './collisionChain.js'
import {
  changeLastDiceRoll,
  diceStopReason,
  diceToRoll,
  diceTurnScore,
  newDiceTurn,
  resetDiceTurn,
  retryDiceTurn,
  rollDiceTurn,
  setDiceCapacity,
} from './DiceTurn.js'
import { getEffectiveTableMultiplier, resolveGameMode } from './GameMode.js'
import { deserializeGame, serializeGame } from './gameSnapshot.js'
import { checkMagicNumber } from './magicNumbers.js'
import { PlayerState } from './PlayerState.js'
import {
  applyPendingInteractionChoice,
  settlePendingInteractions,
  validatePendingInteractionChoice,
} from './pendingInteractions.js'
import { TurnRules } from './TurnRules.js'
import { drawTableEvent } from './tableEvents.js'

export const MAX_PERSISTED_UNDO = 10

export class Game {
  constructor(playerNames, options = {}) {
    if (!Array.isArray(playerNames) || playerNames.length < 2) {
      throw new Error('Game requires at least 2 players')
    }

    const hasInvalidPlayerName = playerNames.some(
      (name) => typeof name !== 'string' || name.trim().length === 0
    )
    if (hasInvalidPlayerName) {
      throw new Error('Player names must be non-empty strings')
    }

    const normalizedNames = playerNames.map((name) => name.trim().toLowerCase())
    if (new Set(normalizedNames).size !== normalizedNames.length) {
      throw new Error('Player names must be unique')
    }

    this.modeConfig = resolveGameMode(options)
    this.mode = this.modeConfig.id
    this.targetScore = this.modeConfig.targetScore
    this.openingScore = this.modeConfig.openingScore

    if (!Number.isInteger(this.targetScore) || this.targetScore <= 0) {
      throw new Error('targetScore must be a positive integer')
    }

    if (!Number.isInteger(this.openingScore) || this.openingScore < 0) {
      throw new Error('openingScore must be a non-negative integer')
    }

    this.rng = options?.rng ?? Math.random

    this.players = playerNames.map((name) => new PlayerState(name))
    this.currentPlayerIndex = 0
    this.winner = null
    this.events = []

    this.turnRules = new TurnRules({
      targetScore: this.targetScore,
      openingScore: this.openingScore,
    })
    this.undoStack = []
    this.diceMode = 'physical'
    this.diceTurn = null
    this.diceCarry = null
    this.diceBustCarry = null

    this.crossedGlobalTiers = []
    this.crownHolderIndex = null
    this.crownBountyAvailable = false
    this.activeTableEvent = null
    this.turnDirection = 1
    this.turnsPlayedInRound = 0
    this.tableRoundCount = 0
    this.tableMultiplier = 1
    this.firstBloodAwarded = false
    this.coupDeclatAwarded = false
    this.lastPlayedCardId = null
    this.lastTurnWasBust = false
    this.welcomeCardGivenTo = []

    this.activeTurnModifiers = this.createDefaultTurnModifiers()
    this.activeBets = []
    this.activeDuels = []
    this.activeTaxCollector = null
    this.bombState = null
    this.pendingInteractions = []
    this.discoveredIds = Array.isArray(options?.discoveredIds)
      ? [...new Set(options.discoveredIds)]
      : []
  }

  createDefaultTurnModifiers() {
    return {
      arrondi: false,
      doubleur: false,
      sniper: false,
      assurance: false,
      toutOuRien: false,
      contratTarget: null,
      aimantFace: null,
      declarativeCards: [],
    }
  }

  getCurrentPlayer() {
    return this.players[this.currentPlayerIndex]
  }

  getEffectiveTurnMultiplier(player = this.getCurrentPlayer()) {
    return getEffectiveTableMultiplier(
      player.score,
      this.targetScore,
      this.tableMultiplier,
      this.modeConfig.allowOvershootWin
    )
  }

  getEffectiveTurnModifiers() {
    return {
      ...this.activeTurnModifiers,
      tableMultiplier: this.getEffectiveTurnMultiplier(),
    }
  }

  getPlayerFloor(player) {
    return this.modeConfig.tierFloorEnabled ? (player.highestTierReached ?? 0) : 0
  }

  hasReachedWin(score) {
    return this.modeConfig.allowOvershootWin
      ? score >= this.targetScore
      : score === this.targetScore
  }

  isBlockedByOvershoot(score) {
    return !this.modeConfig.allowOvershootWin && score > this.targetScore
  }

  canGrantBonusPoints(player, amount) {
    return this.modeConfig.allowOvershootWin || player.score + amount <= this.targetScore
  }

  grantBonusPoints(player, amount) {
    if (!this.canGrantBonusPoints(player, amount)) return false
    player.adjustScore(amount)
    if (!this.winner && this.hasReachedWin(player.score)) {
      this.winner = player
    }
    return true
  }

  updateTableMultiplier(player, actionEvents) {
    if (!this.modeConfig.escalationEnabled) return
    const steps = this.modeConfig.escalationSteps ?? []
    let nextMultiplier = this.tableMultiplier
    let reachedThreshold = null

    for (const step of steps) {
      if (player.score >= step.threshold && step.multiplier > nextMultiplier) {
        nextMultiplier = step.multiplier
        reachedThreshold = step.threshold
      }
    }

    if (nextMultiplier > this.tableMultiplier) {
      this.tableMultiplier = nextMultiplier
      actionEvents.push({
        type: 'escalation-changed',
        player: player.name,
        multiplier: nextMultiplier,
        threshold: reachedThreshold,
        soundId: 'tier-crossed',
      })
    }
  }

  setDiceMode(mode) {
    if (this.winner) throw new Error('Game is already over')
    if (!['physical', 'virtual'].includes(mode)) throw new Error('Mode de dés invalide.')
    if (
      mode === 'virtual' &&
      this.activeTurnModifiers.declarativeCards.includes('aimant') &&
      ![1, 5].includes(this.activeTurnModifiers.aimantFace)
    ) {
      throw new Error(
        'Ancien Aimant sans valeur enregistrée : terminez ce tour avec les dés physiques.'
      )
    }
    if (this.diceTurn && this.diceTurn.phase !== 'ready') {
      throw new Error('Terminez le tour avant de changer de dés.')
    }
    this.diceMode = mode
    this.diceTurn =
      mode === 'virtual'
        ? newDiceTurn(
            [],
            this.activeTurnModifiers.declarativeCards.includes('sixieme-sens') ? 6 : 5
          )
        : null
    this.diceCarry = null
    this.diceBustCarry = null
  }

  rollDice({ takeOver = false } = {}) {
    if (this.winner) throw new Error('Game is already over')
    if (this.diceMode !== 'virtual') throw new Error('Activez les dés virtuels.')
    if (takeOver && (!this.diceCarry || this.diceTurn.phase !== 'ready')) {
      throw new Error('Aucune reprise disponible pour ce tour.')
    }
    if (
      this.isBlockedByOvershoot(
        this.getCurrentPlayer().score +
          diceTurnScore(this.diceTurn, this.getEffectiveTurnModifiers())
      )
    ) {
      throw new Error('La cible est dépassée : confirmez l’échec.')
    }
    if (this.pendingInteractions.length > 0)
      throw new Error('Terminez les confirmations avant de lancer.')
    const turn = takeOver ? newDiceTurn(this.diceCarry, this.diceTurn.diceCount) : this.diceTurn
    const faces = Array.from({ length: diceToRoll(turn) }, () => Math.floor(this.rng() * 6) + 1)
    this.diceTurn = rollDiceTurn(turn, faces, {
      eventId: this.activeTableEvent?.id,
      magnetFace: this.activeTurnModifiers.aimantFace,
    })
    this.diceCarry = null
    this.diceBustCarry = null
  }

  finishDiceTurn(turnOptions = {}) {
    if (this.diceMode !== 'virtual') throw new Error('Activez les dés virtuels.')
    if (this.diceTurn.phase === 'bust')
      return this.recordBust({ accumulatedPoints: this.diceTurn.lost })
    if (
      this.isBlockedByOvershoot(
        this.getCurrentPlayer().score +
          diceTurnScore(this.diceTurn, this.getEffectiveTurnModifiers())
      )
    ) {
      return this.recordBust()
    }
    const reason = diceStopReason(
      this.diceTurn,
      this.getCurrentPlayer(),
      this.openingScore,
      this.getEffectiveTurnModifiers()
    )
    if (reason) throw new Error(reason)
    return this.recordTurn(this.diceTurn.total, turnOptions)
  }

  createDiceCarry(total, turn = this.diceTurn) {
    if (this.diceMode !== 'virtual' || this.winner) return null
    return {
      total,
      diceCount: turn.diceCount,
      rolls: [...turn.inheritedRolls, ...turn.rolls].map((faces) => [...faces]),
      actions: structuredClone(turn.actions),
    }
  }

  previewDiceCard(cardId, payload) {
    if (this.diceMode !== 'virtual') return null
    const turn = this.diceTurn
    if (
      this.isBlockedByOvershoot(
        this.getCurrentPlayer().score + diceTurnScore(turn, this.getEffectiveTurnModifiers())
      )
    ) {
      throw new Error('La cible est dépassée : confirmez l’échec.')
    }
    if (
      [
        'doubleur',
        'tout-ou-rien',
        'contrat',
        'assurance',
        'sixieme-sens',
        'aspirateur',
        'aimant',
      ].includes(cardId) &&
      turn.phase !== 'ready'
    ) {
      throw new Error('Annoncez cette carte avant le premier lancer.')
    }
    if (cardId === 'sixieme-sens') return setDiceCapacity(turn, 6)
    if (cardId === 'aspirateur') {
      if (!this.lastTurnWasBust || !this.diceBustCarry)
        throw new Error('Aucune broucouille virtuelle à reprendre.')
      return newDiceTurn(this.diceBustCarry, turn.diceCount)
    }
    if (cardId === 'reset') return resetDiceTurn(turn)
    if (['convertisseur', 'cameleon', 'petite-suite', 'seconde-chance'].includes(cardId)) {
      if (cardId === 'seconde-chance') {
        const previous = retryDiceTurn(turn)
        const faces = Array.from(
          { length: diceToRoll(previous) },
          () => Math.floor(this.rng() * 6) + 1
        )
        return rollDiceTurn(previous, faces, {
          eventId: this.activeTableEvent?.id,
          magnetFace: this.activeTurnModifiers.aimantFace,
        })
      }
      return changeLastDiceRoll(turn, cardId, payload)
    }
    return null
  }

  canUndoDiceCard() {
    const last = this.undoStack.at(-1)
    return Boolean(
      last?.diceActionsAfter &&
        JSON.stringify(last.diceActionsAfter) === JSON.stringify(this.diceTurn?.actions)
    )
  }

  markDiscovered(key) {
    if (!this.discoveredIds.includes(key)) {
      this.discoveredIds.push(key)
      return true
    }
    return false
  }

  drawModeCardByRarity(rarity, excludeIds = []) {
    return drawCardByRarity(rarity, this.rng, excludeIds, this.modeConfig.deckCardIds)
  }

  drawModeRandomCard(excludeIds = []) {
    return drawRandomCard(this.rng, excludeIds, {
      weights: this.modeConfig.rarityWeights,
      allowedIds: this.modeConfig.deckCardIds,
    })
  }

  drawModeDistinctCards(count) {
    return drawDistinctCards(count, this.rng, {
      weights: this.modeConfig.rarityWeights,
      allowedIds: this.modeConfig.deckCardIds,
    })
  }

  giveCardToPlayer(playerIndex, cardId, actionEvents = this.events, reason = 'draw') {
    const card = findCard(cardId)
    if (!card) return

    const player = this.players[playerIndex]
    if (!player) return

    const firstDiscovery = this.markDiscovered(`card:${cardId}`)
    const handLimit = this.modeConfig.handLimit ?? 3
    if (player.hand.length < handLimit) {
      player.hand.push(cardId)
      actionEvents.push({
        type: 'card-drawn',
        player: player.name,
        cardId,
        rarity: card.rarity,
        soundId: card.soundId,
        reason,
        firstDiscovery,
      })
    } else {
      this.pendingInteractions.push({
        type: 'hand-overflow',
        playerIndex,
        player: player.name,
        incomingCardId: cardId,
        choices: [...player.hand, cardId],
      })
      actionEvents.push({
        type: 'card-drawn',
        player: player.name,
        cardId,
        rarity: card.rarity,
        soundId: card.soundId,
        reason,
        firstDiscovery,
        overflow: true,
      })
    }
  }

  findPickpocketTarget() {
    const player = this.getCurrentPlayer()
    const amount = this.modeConfig.pickpocketAmount ?? 1000
    let leader = null
    for (const candidate of this.players) {
      if (
        candidate !== player &&
        candidate.score >= amount &&
        (!leader || candidate.score > leader.score)
      )
        leader = candidate
    }
    return leader
  }

  findTeleportTarget() {
    const player = this.getCurrentPlayer()
    let target = null
    for (const candidate of this.players) {
      if (
        candidate !== player &&
        candidate.score > player.score &&
        candidate.score <= player.score + 3000 &&
        (!target || candidate.score < target.score)
      )
        target = candidate
    }
    return target
  }

  playCard(cardId, payload = {}) {
    const { cardIndex, effectCardId, nextDiceTurn } = validatePlayCard(this, cardId, payload)
    const player = this.getCurrentPlayer()
    const previousSnapshot = this.getSnapshot()
    player.hand.splice(cardIndex, 1)

    const actionEvents = []
    this.executeCardEffect(cardId, payload, actionEvents)
    if (nextDiceTurn) {
      this.diceTurn = nextDiceTurn
      if (effectCardId === 'aspirateur') this.diceCarry = null
    }

    if (cardId !== 'echo') {
      this.lastPlayedCardId = cardId
    }

    this.updateTableMultiplier(player, actionEvents)

    if (this.hasReachedWin(player.score)) {
      this.winner = player
    }

    this.events.push(...actionEvents)
    this.undoStack.push({
      previousSnapshot,
      eventsAdded: actionEvents.length,
      diceActionsAfter: this.diceTurn ? structuredClone(this.diceTurn.actions) : null,
    })

    return actionEvents
  }

  executeCardEffect(cardId, payload, actionEvents) {
    applyCardEffect(this, cardId, payload, actionEvents)
  }

  isUniqueLast(playerIndex) {
    const target = this.players[playerIndex]
    return this.players.every((p, idx) => idx === playerIndex || target.score < p.score)
  }

  isUniqueFirst(playerIndex) {
    const target = this.players[playerIndex]
    return this.players.every((p, idx) => idx === playerIndex || target.score > p.score)
  }

  resolveDuels(playerIndex, turnScore, actionEvents) {
    const remainingDuels = []
    for (const duel of this.activeDuels) {
      if (duel.challengerIndex === playerIndex && duel.challengerScore === null) {
        duel.challengerScore = turnScore
      } else if (duel.targetIndex === playerIndex && duel.targetScore === null) {
        duel.targetScore = turnScore
      }

      if (duel.challengerScore !== null && duel.targetScore !== null) {
        const challenger = this.players[duel.challengerIndex]
        const target = this.players[duel.targetIndex]
        if (duel.challengerScore > duel.targetScore) {
          if (this.grantBonusPoints(challenger, 1000)) {
            this.updateTableMultiplier(challenger, actionEvents)
          }
          target.adjustScore(-1000)
          actionEvents.push({
            type: 'duel-resolved',
            winner: challenger.name,
            loser: target.name,
          })
        } else if (duel.targetScore > duel.challengerScore) {
          if (this.grantBonusPoints(target, 1000)) {
            this.updateTableMultiplier(target, actionEvents)
          }
          challenger.adjustScore(-1000)
          actionEvents.push({
            type: 'duel-resolved',
            winner: target.name,
            loser: challenger.name,
          })
        }
      } else {
        remainingDuels.push(duel)
      }
    }
    this.activeDuels = remainingDuels
  }

  handleConsolation(playerIndex, actionEvents, source = 'drop') {
    if (!this.modeConfig.jokersEnabled) return
    if (this.modeConfig.consolationCollisionOnly && source !== 'collision') return

    const player = this.players[playerIndex]
    const prob = this.modeConfig.consolationProbability ?? 1 / 3
    if (player.unrewardedDrops >= 2 || this.rng() < prob) {
      player.unrewardedDrops = 0
      const card = this.drawModeCardByRarity('common')
      if (card) {
        this.giveCardToPlayer(playerIndex, card.id, actionEvents, 'consolation')
        actionEvents.push({
          type: 'consolation',
          player: player.name,
          cardId: card.id,
          soundId: 'consolation',
        })
      }
    } else {
      player.unrewardedDrops += 1
    }
  }

  handlePlayerDrop(playerIndex, attackerIndex, dropCount, actionEvents, reason) {
    const player = this.players[playerIndex]
    const from = player.score
    const checkpointsBefore = [...player.checkpointHistory]

    player.dropMultipleCheckpoints(dropCount, { floor: this.getPlayerFloor(player) })
    const to = player.score

    if (from !== to) {
      actionEvents.push({
        type: 'downgrade',
        player: player.name,
        from,
        to,
        reason,
      })
      const source = attackerIndex !== null && attackerIndex !== undefined ? 'collision' : 'drop'
      this.handleConsolation(playerIndex, actionEvents, source)

      const availableCards = player.hand.filter((id) =>
        attackerIndex !== null && attackerIndex !== undefined
          ? ['bouclier', 'parachute', 'miroir'].includes(id)
          : ['bouclier', 'parachute'].includes(id)
      )

      if (availableCards.length > 0) {
        this.pendingInteractions.push({
          type: 'defensive-reaction',
          victimIndex: playerIndex,
          attackerIndex: attackerIndex ?? null,
          from,
          to,
          dropCount,
          checkpointHistoryBefore: checkpointsBefore,
          availableCards,
        })
      }
    }
  }

  checkTiersCrossed(playerIndex, actionEvents) {
    const player = this.players[playerIndex]
    const tiers = this.modeConfig.tiers ?? []

    for (const tier of tiers) {
      if (player.score >= tier && player.highestTierReached < tier) {
        if (player.hand.length > 0) {
          actionEvents.push({
            type: 'cards-expired',
            player: player.name,
            cards: [...player.hand],
          })
          player.hand = []
        }
        player.status.ghost = false
        player.status.vampire = false
        player.highestTierReached = tier

        actionEvents.push({
          type: 'tier-crossed',
          player: player.name,
          tier,
          soundId: 'tier-crossed',
        })

        if (!this.crossedGlobalTiers.includes(tier)) {
          this.crossedGlobalTiers.push(tier)
          let recipientPlayerIndex = -1
          let lowestScore = Infinity
          for (const [idx, p] of this.players.entries()) {
            if (idx !== playerIndex && p.score < lowestScore) {
              lowestScore = p.score
              recipientPlayerIndex = idx
            }
          }
          if (recipientPlayerIndex !== -1) {
            const cards = this.drawModeDistinctCards(3)
            this.pendingInteractions.push({
              type: 'architect',
              tier,
              architectPlayerIndex: playerIndex,
              recipientPlayerIndex,
              choices: cards.map((c) => c.id),
            })
          }
          this.triggerRandomTableEvent(actionEvents)
        }

        if (this.modeConfig.shopEnabled && player.score >= 1000) {
          this.pendingInteractions.push({
            type: 'shop',
            playerIndex,
            tier,
          })
        }
      }
    }
  }

  triggerRandomTableEvent(actionEvents = this.events) {
    if (!this.modeConfig.tableEventsEnabled) return
    const event = drawTableEvent(this.rng, this.modeConfig.allowedTableEventIds)
    if (!event) return

    this.activeTableEvent = {
      id: event.id,
      name: event.name,
      emoji: event.emoji,
      description: event.description,
      type: event.type,
      remainingTurns: this.players.length,
    }

    const firstDiscovery = this.markDiscovered(`event:${event.id}`)
    actionEvents.push({
      type: 'table-event',
      eventId: event.id,
      name: event.name,
      description: event.description,
      soundId: event.soundId,
      firstDiscovery,
    })

    if (event.id === 'sens-inverse') {
      this.turnDirection *= -1
    } else if (event.id === 'pluie-de-cartes') {
      for (let i = 0; i < this.players.length; i++) {
        const card = this.drawModeCardByRarity('common')
        if (card) {
          this.giveCardToPlayer(i, card.id, actionEvents, 'table-event')
        }
      }
    } else if (event.id === 'mutinerie') {
      const sortedIndices = [...this.players.keys()].sort(
        (a, b) => this.players[a].score - this.players[b].score
      )
      const lastPlayerIndex = sortedIndices[0]
      const firstPlayerIndex = sortedIndices[sortedIndices.length - 1]
      const firstPlayer = this.players[firstPlayerIndex]
      const lastPlayer = this.players[lastPlayerIndex]
      if (firstPlayerIndex !== lastPlayerIndex && firstPlayer.hand.length > 0) {
        const cardIndex = Math.floor(this.rng() * firstPlayer.hand.length)
        const [stolenCardId] = firstPlayer.hand.splice(cardIndex, 1)
        this.giveCardToPlayer(lastPlayerIndex, stolenCardId, actionEvents, 'mutinerie')
        actionEvents.push({
          type: 'mutinerie-theft',
          victim: firstPlayer.name,
          thief: lastPlayer.name,
          cardId: stolenCardId,
        })
      }
    }
  }

  recordTurn(turnScore, turnOptions = {}) {
    if (this.winner) throw new Error('Game is already over')
    const assuranceSave =
      this.diceMode === 'virtual' &&
      this.activeTurnModifiers.assurance &&
      this.diceTurn.phase === 'bust' &&
      turnScore === Math.floor(this.diceTurn.lost / 200) * 100 &&
      turnScore > 0
    if (this.diceMode === 'virtual' && !assuranceSave) {
      const reason = diceStopReason(
        this.diceTurn,
        this.getCurrentPlayer(),
        this.openingScore,
        this.getEffectiveTurnModifiers()
      )
      if (reason) throw new Error(reason)
      if (turnScore !== this.diceTurn.total) throw new Error('Validez le cumul calculé des dés.')
    }
    if (!Number.isInteger(turnScore) || turnScore <= 0) {
      throw new Error('turnScore must be a positive integer')
    }

    if (!this.modeConfig.jokersEnabled) {
      if (!this.turnRules.canStop(turnScore)) {
        throw new Error('Cannot stop on a non-multiple of 100')
      }

      const player = this.getCurrentPlayer()
      if (!player.hasOpened && turnScore < this.openingScore) {
        throw new Error(`Cannot open below ${this.openingScore} points`)
      }

      if (player.score + turnScore > this.targetScore) {
        throw new Error(`Cannot overshoot ${this.targetScore} points`)
      }

      const previousSnapshot = this.getSnapshot()
      const currentPlayerIndex = this.currentPlayerIndex
      const scoreEvent = {
        type: 'score',
        player: player.name,
        turnScore,
        cumulative: player.score + turnScore,
      }

      const scoresBeforeCollision = this.players.map((candidate) => candidate.score)

      player.validateTurn(turnScore)
      applyCollisionChain(this.players, currentPlayerIndex)

      const actionEvents = [scoreEvent]
      for (const [index, candidate] of this.players.entries()) {
        const previousScore = scoresBeforeCollision[index]
        if (candidate.score !== previousScore && candidate !== player) {
          actionEvents.push({
            type: 'downgrade',
            player: candidate.name,
            from: previousScore,
            to: candidate.score,
          })
        }
      }

      this.events.push(...actionEvents)

      if (player.score === this.targetScore) {
        this.winner = player
      }

      this.undoStack.push({
        previousSnapshot,
        eventsAdded: actionEvents.length,
      })

      this.diceCarry = this.createDiceCarry(turnScore)
      this.advanceTurn()

      return actionEvents
    }

    const player = this.getCurrentPlayer()

    if (
      this.activeTurnModifiers.contratTarget !== null &&
      turnScore !== this.activeTurnModifiers.contratTarget
    ) {
      return this.recordBust()
    }

    if (this.activeTurnModifiers.toutOuRien && turnScore < 1000) {
      return this.recordBust({ extraPenalty: 1 })
    }

    if (player.status.cursed && turnScore < 500) return this.recordBust()

    if (
      !this.turnRules.canStop(turnScore, {
        allowNonMultipleOf100: this.activeTurnModifiers.arrondi,
      })
    ) {
      throw new Error('Cannot stop on a non-multiple of 100')
    }

    const effectiveModifiers = this.getEffectiveTurnModifiers()
    const turnMultiplier = this.getEffectiveTurnMultiplier(player)
    const effectiveScore = this.turnRules.computeScore(turnScore, effectiveModifiers)

    if (!player.hasOpened && effectiveScore < this.openingScore) {
      throw new Error(`Cannot open below ${this.openingScore} points`)
    }

    if (this.isBlockedByOvershoot(player.score + effectiveScore)) {
      throw new Error(`Cannot overshoot ${this.targetScore} points`)
    }

    const wasUniqueLastBeforeTurn = this.isUniqueLast(this.currentPlayerIndex)
    const failedTurnsBeforeTurn = player.failedTurnsInRow
    const scoreBeforeLastDrop = player.scoreBeforeLastDrop
    const recoveredFromDrop =
      scoreBeforeLastDrop !== null &&
      effectiveScore >= 2000 &&
      player.score + effectiveScore >= scoreBeforeLastDrop

    const previousSnapshot = this.getSnapshot()
    const currentPlayerIndex = this.currentPlayerIndex

    // Only once the turn is accepted and photographed: undo and refusals keep the curse.
    player.status.cursed = false
    player.validateTurn(effectiveScore)
    player.scoreBeforeLastDrop = null

    const actionEvents = [
      {
        type: 'score',
        player: player.name,
        turnScore: effectiveScore,
        cumulative: player.score,
      },
    ]

    if (
      this.activeTaxCollector &&
      this.activeTaxCollector.collectorIndex !== currentPlayerIndex &&
      effectiveScore >= 1000 &&
      player.score >= 200 &&
      player.score < this.targetScore
    ) {
      const collector = this.players[this.activeTaxCollector.collectorIndex]
      if (this.grantBonusPoints(collector, 200)) {
        player.adjustScore(-200)
        this.updateTableMultiplier(collector, actionEvents)
        actionEvents.push({
          type: 'tax-paid',
          from: player.name,
          to: collector.name,
          amount: 200,
        })
      }
    }

    if (this.bombState?.holderIndex === currentPlayerIndex && effectiveScore >= 1000) {
      let nextHolder = turnOptions.bombTargetIndex
      if (
        !Number.isInteger(nextHolder) ||
        nextHolder < 0 ||
        nextHolder >= this.players.length ||
        nextHolder === currentPlayerIndex
      ) {
        nextHolder = (currentPlayerIndex + 1) % this.players.length
      }
      this.bombState.holderIndex = nextHolder
      actionEvents.push({
        type: 'bomb-passed',
        from: player.name,
        to: this.players[nextHolder].name,
      })
    }

    this.resolveDuels(currentPlayerIndex, effectiveScore, actionEvents)

    this.activeBets = this.activeBets.filter((bet) => bet.targetIndex !== currentPlayerIndex)

    this.checkTiersCrossed(currentPlayerIndex, actionEvents)

    if (
      typeof this.modeConfig.welcomeCardThreshold === 'number' &&
      player.score >= this.modeConfig.welcomeCardThreshold &&
      !this.welcomeCardGivenTo.includes(currentPlayerIndex)
    ) {
      this.welcomeCardGivenTo.push(currentPlayerIndex)
      const card = this.drawModeCardByRarity('common')
      if (card) {
        this.giveCardToPlayer(currentPlayerIndex, card.id, actionEvents, 'welcome')
      }
    }

    if (this.modeConfig.magicNumbersEnabled) {
      const magic = checkMagicNumber(player.score, this.mode)
      const isClaimedExactTier =
        magic?.id === 'exact-tier' && player.exactTiersClaimed.includes(player.score)
      if (magic && !isClaimedExactTier) {
        if (magic.id === 'exact-tier') {
          player.exactTiersClaimed.push(player.score)
        }
        const firstDiscovery = this.markDiscovered(`magic:${magic.id}`)
        actionEvents.push({
          type: 'magic-number',
          player: player.name,
          magicId: magic.id,
          name: magic.name,
          soundId: magic.soundId,
          firstDiscovery,
        })
        switch (magic.id) {
          case 'lucky-repdigit': {
            const card = this.drawModeRandomCard()
            if (card) {
              this.giveCardToPlayer(currentPlayerIndex, card.id, actionEvents, 'magic-number')
            }
            break
          }
          case 'ascending':
            this.grantBonusPoints(player, 1000)
            break
          case 'exact-tier':
            this.giveCardToPlayer(currentPlayerIndex, 'bouclier', actionEvents, 'magic-number')
            break
          case 'devil':
            this.handlePlayerDrop(currentPlayerIndex, null, 1, actionEvents, 'devil')
            break
          case 'answer-42': {
            const choices = this.drawModeDistinctCards(2)
            this.pendingInteractions.push({
              type: 'answer-42',
              playerIndex: currentPlayerIndex,
              choices: choices.map((c) => c.id),
            })
            break
          }
          case 'black-cat':
            player.status.cursed = true
            break
          case 'jackpot': {
            const card = this.drawModeCardByRarity('legendary')
            if (card) {
              this.giveCardToPlayer(currentPlayerIndex, card.id, actionEvents, 'magic-number')
            }
            break
          }
        }
      }
    }

    const isTempete = this.activeTableEvent?.id === 'tempete'
    const isTreve = this.activeTableEvent?.id === 'treve'
    const directDropCount = this.activeTurnModifiers.sniper || isTempete ? 2 : 1
    const cascadeDropCount = isTempete ? 2 : 1

    const collisions = applyCollisionChain(this.players, currentPlayerIndex, {
      truce: isTreve,
      directDropCount,
      cascadeDropCount,
      tierFloorEnabled: Boolean(this.modeConfig.tierFloorEnabled),
    })

    for (const collision of collisions) {
      actionEvents.push({
        type: 'downgrade',
        player: collision.player,
        from: collision.from,
        to: collision.to,
      })

      if (
        player.status.vampire &&
        collision.attackerIndex === currentPlayerIndex &&
        this.grantBonusPoints(player, 500)
      ) {
        actionEvents.push({
          type: 'vampire-drain',
          player: player.name,
          amount: 500,
        })
      }

      if (
        this.modeConfig.crownEnabled &&
        this.crownHolderIndex === collision.victimIndex &&
        this.crownBountyAvailable &&
        collision.attackerIndex !== collision.victimIndex
      ) {
        this.crownBountyAvailable = false
        const rareCard = this.drawModeCardByRarity('rare')
        if (rareCard) {
          this.giveCardToPlayer(collision.attackerIndex, rareCard.id, actionEvents, 'crown-bounty')
        }
        actionEvents.push({
          type: 'bounty-claimed',
          hunter: this.players[collision.attackerIndex].name,
          leader: collision.player,
          soundId: 'crown',
        })
      }

      this.handleConsolation(collision.victimIndex, actionEvents, 'collision')

      const victim = this.players[collision.victimIndex]
      const availableCards = victim.hand.filter((id) =>
        ['bouclier', 'parachute', 'miroir'].includes(id)
      )
      if (availableCards.length > 0) {
        this.pendingInteractions.push({
          type: 'defensive-reaction',
          victimIndex: collision.victimIndex,
          attackerIndex: collision.attackerIndex,
          from: collision.from,
          to: collision.to,
          dropCount: collision.dropCount,
          checkpointHistoryBefore: collision.checkpointHistoryBefore,
          availableCards,
        })
      }
    }

    if (
      this.modeConfig.redZoneEnabled &&
      player.score >= this.modeConfig.redZoneThreshold &&
      !player.hasEnteredRedZoneBefore
    ) {
      player.hasEnteredRedZoneBefore = true
      actionEvents.push({
        type: 'red-zone',
        player: player.name,
        soundId: 'red-zone',
        threshold: this.modeConfig.redZoneThreshold,
        sabotage: Boolean(this.modeConfig.redZoneSabotageEnabled),
      })
      if (this.modeConfig.redZoneSabotageEnabled) {
        const sabotageCards = ['malediction', 'gel', 'bombe']
        const opponents = this.players
          .map((candidate, idx) => ({ idx, score: candidate.score }))
          .filter((entry) => entry.idx !== currentPlayerIndex)
        const maxRecipients = this.modeConfig.redZoneSabotageMaxRecipients
        const recipients =
          typeof maxRecipients === 'number'
            ? [...opponents].sort((a, b) => b.score - a.score).slice(0, maxRecipients)
            : opponents
        for (const { idx } of recipients) {
          const cardId = sabotageCards[idx % sabotageCards.length]
          this.giveCardToPlayer(idx, cardId, actionEvents, 'red-zone-sabotage')
        }
      }
    }

    if (this.modeConfig.achievementsEnabled) {
      const isFirstBloodOfGame = !this.firstBloodAwarded && collisions.length > 0
      const unlocked = evaluateAchievements({
        turnScore: effectiveScore,
        collisionsCount: collisions.length,
        isFirstBloodOfGame,
        recoveredFromDrop,
        wasUniqueLastBeforeTurn,
        isUniqueFirstAfterTurn: this.isUniqueFirst(currentPlayerIndex),
        failedTurnsBeforeTurn,
        alreadyUnlockedIds: player.achievements,
        coupDeclatAlreadyAwarded: this.coupDeclatAwarded,
        allowedIds: this.modeConfig.allowedAchievementIds,
      })

      if (isFirstBloodOfGame) {
        this.firstBloodAwarded = true
      }
      if (unlocked.some((a) => a.id === 'coup-declat')) {
        this.coupDeclatAwarded = true
      }

      for (const ach of unlocked) {
        player.achievements.push(ach.id)
        const firstDiscovery = this.markDiscovered(`achievement:${ach.id}`)
        actionEvents.push({
          type: 'achievement',
          player: player.name,
          achievementId: ach.id,
          name: ach.name,
          soundId: 'achievement',
          firstDiscovery,
        })
        const bonusCard = this.drawModeCardByRarity('common')
        if (bonusCard) {
          this.giveCardToPlayer(currentPlayerIndex, bonusCard.id, actionEvents, 'achievement')
        }
      }
    }

    this.updateTableMultiplier(player, actionEvents)

    this.activeTurnModifiers = this.createDefaultTurnModifiers()
    this.lastTurnWasBust = false
    this.diceBustCarry = null

    if (this.hasReachedWin(player.score)) {
      this.winner = player
    }

    this.events.push(...actionEvents)
    this.undoStack.push({
      previousSnapshot,
      eventsAdded: actionEvents.length,
    })

    this.diceCarry = assuranceSave ? null : this.createDiceCarry(effectiveScore / turnMultiplier)
    this.advanceTurn()
    settlePendingInteractions(this)

    return actionEvents
  }

  recordBust(bustOptions = {}) {
    if (this.winner) throw new Error('Game is already over')
    if (this.diceMode === 'virtual' && this.diceTurn.phase !== 'bust') {
      const overshoots = this.isBlockedByOvershoot(
        this.getCurrentPlayer().score +
          diceTurnScore(this.diceTurn, this.getEffectiveTurnModifiers())
      )
      const ruleFailure =
        (this.activeTurnModifiers.contratTarget !== null &&
          this.diceTurn.total !== this.activeTurnModifiers.contratTarget) ||
        (this.activeTurnModifiers.toutOuRien && this.diceTurn.total < 1000) ||
        (this.getCurrentPlayer().status.cursed && this.diceTurn.total < 500)
      if (this.diceTurn.phase !== 'playing' || (!overshoots && !ruleFailure)) {
        throw new Error('Le lancer ne constitue pas une broucouille.')
      }
    }

    if (
      this.activeTurnModifiers.assurance &&
      Number.isInteger(bustOptions.accumulatedPoints) &&
      bustOptions.accumulatedPoints >= 200
    ) {
      const accumulated =
        this.diceMode === 'virtual' ? this.diceTurn.lost : bustOptions.accumulatedPoints
      const savedScore = Math.floor(accumulated / 200) * 100
      const effective = this.turnRules.computeScore(savedScore, this.getEffectiveTurnModifiers())
      // Assurance stays set until recordTurn accepts the score: undo and refusals must keep it.
      if (this.diceMode !== 'virtual') return this.recordTurn(savedScore)
      if (
        this.diceTurn.phase === 'bust' &&
        savedScore > 0 &&
        (this.getCurrentPlayer().hasOpened || effective >= this.openingScore) &&
        !this.isBlockedByOvershoot(this.getCurrentPlayer().score + effective) &&
        (this.activeTurnModifiers.contratTarget === null ||
          savedScore === this.activeTurnModifiers.contratTarget) &&
        (!this.activeTurnModifiers.toutOuRien || savedScore >= 1000) &&
        (!this.getCurrentPlayer().status.cursed || savedScore >= 500)
      )
        return this.recordTurn(savedScore)
    }

    const previousSnapshot = this.getSnapshot()
    this.diceBustCarry =
      this.diceMode === 'virtual' && this.diceTurn.phase === 'bust'
        ? {
            ...this.createDiceCarry(this.diceTurn.lost, retryDiceTurn(this.diceTurn)),
            fromBust: true,
            failedFaces: [...this.diceTurn.rolls.at(-1)],
          }
        : null
    this.diceCarry = null
    const player = this.getCurrentPlayer()
    const currentPlayerIndex = this.currentPlayerIndex
    const actionEvents = [{ type: 'bust', player: player.name }]

    for (const bet of this.activeBets) {
      if (bet.targetIndex === currentPlayerIndex) {
        const better = this.players[bet.betterIndex]
        if (this.grantBonusPoints(better, 1000)) {
          this.updateTableMultiplier(better, actionEvents)
          actionEvents.push({
            type: 'bet-won',
            player: better.name,
            target: player.name,
            amount: 1000,
          })
        }
      }
    }
    this.activeBets = this.activeBets.filter((bet) => bet.targetIndex !== currentPlayerIndex)

    this.resolveDuels(currentPlayerIndex, 0, actionEvents)

    const scoreBeforeFailure = player.score
    const checkpointsBefore = [...player.checkpointHistory]
    const extraPenalty = this.activeTurnModifiers.toutOuRien ? 1 : (bustOptions.extraPenalty ?? 0)
    player.status.cursed = false
    const failureResult = player.failTurn({ extraPenalty, floor: this.getPlayerFloor(player) })

    if (failureResult.checkpointDrop) {
      actionEvents.push({
        type: 'downgrade',
        player: player.name,
        from: scoreBeforeFailure,
        to: player.score,
      })

      if (this.modeConfig.jokersEnabled) {
        this.handleConsolation(currentPlayerIndex, actionEvents, 'drop')
        const availableCards = player.hand.filter((id) => ['bouclier', 'parachute'].includes(id))
        if (availableCards.length > 0 && player.score !== scoreBeforeFailure) {
          this.pendingInteractions.push({
            type: 'defensive-reaction',
            victimIndex: currentPlayerIndex,
            attackerIndex: null,
            from: scoreBeforeFailure,
            to: player.score,
            checkpointHistoryBefore: checkpointsBefore,
            availableCards,
          })
        }
      }
    }

    this.activeTurnModifiers = this.createDefaultTurnModifiers()
    this.lastTurnWasBust = true

    this.events.push(...actionEvents)
    this.undoStack.push({
      previousSnapshot,
      eventsAdded: actionEvents.length,
    })

    this.advanceTurn()
    settlePendingInteractions(this)

    return actionEvents
  }

  updateCrownAtEndOfRound() {
    if (!this.modeConfig.crownEnabled) return

    let highestScore = 0
    let leaderIndex = null
    let countWithMax = 0

    for (const [index, player] of this.players.entries()) {
      if (player.score > highestScore) {
        highestScore = player.score
        leaderIndex = index
        countWithMax = 1
      } else if (player.score === highestScore && highestScore > 0) {
        countWithMax += 1
      }
    }

    if (countWithMax === 1 && leaderIndex !== null && leaderIndex !== this.crownHolderIndex) {
      this.crownHolderIndex = leaderIndex
      this.crownBountyAvailable = true
      this.events.push({
        type: 'crown-changed',
        player: this.players[leaderIndex].name,
        soundId: 'crown',
      })
    }
  }

  advanceTurn() {
    if (this.diceMode === 'virtual') this.diceTurn = newDiceTurn()
    if (!this.modeConfig.jokersEnabled) {
      this.currentPlayerIndex = (this.currentPlayerIndex + 1) % this.players.length
      return
    }

    const currentPlayer = this.getCurrentPlayer()
    if (currentPlayer.status.extraTurn) {
      currentPlayer.status.extraTurn = false
      return
    }

    if (this.activeTableEvent) {
      this.activeTableEvent.remainingTurns -= 1
      if (this.activeTableEvent.remainingTurns <= 0) {
        this.activeTableEvent = null
        this.turnDirection = 1
      }
    }

    if (this.activeTaxCollector) {
      this.activeTaxCollector.remainingTurns -= 1
      if (this.activeTaxCollector.remainingTurns <= 0) {
        this.activeTaxCollector = null
      }
    }

    this.turnsPlayedInRound += 1
    this.currentPlayerIndex =
      (this.currentPlayerIndex + this.turnDirection + this.players.length) % this.players.length

    if (this.turnsPlayedInRound >= this.players.length) {
      this.turnsPlayedInRound = 0
      this.tableRoundCount += 1
      if (this.modeConfig.crownEnabled) {
        this.updateCrownAtEndOfRound()
      }

      if (this.bombState) {
        this.bombState.remainingTableRounds -= 1
        if (this.bombState.remainingTableRounds <= 0) {
          const holderIndex = this.bombState.holderIndex
          const holder = this.players[holderIndex]
          const from = holder.score
          const checkpointsBefore = [...holder.checkpointHistory]
          holder.dropMultipleCheckpoints(1, { floor: this.getPlayerFloor(holder) })
          const to = holder.score
          this.events.push({
            type: 'bomb-exploded',
            player: holder.name,
            from,
            to,
            soundId: 'bomb',
          })
          this.handleConsolation(holderIndex, this.events, 'drop')
          const availableCards = holder.hand.filter((id) => ['bouclier', 'parachute'].includes(id))
          if (availableCards.length > 0 && from !== to) {
            this.pendingInteractions.push({
              type: 'defensive-reaction',
              victimIndex: holderIndex,
              attackerIndex: null,
              from,
              to,
              checkpointHistoryBefore: checkpointsBefore,
              availableCards,
            })
          }
          this.bombState = null
        }
      }

      const periodicInterval = this.modeConfig.periodicTableEventInterval ?? 10
      if (
        this.modeConfig.tableEventsEnabled &&
        this.modeConfig.periodicTableEventsEnabled &&
        this.tableRoundCount > 0 &&
        this.tableRoundCount % periodicInterval === 0 &&
        !this.activeTableEvent
      ) {
        this.triggerRandomTableEvent(this.events)
      }
    }

    let frozenSkipCount = 0
    while (this.getCurrentPlayer().status.frozen && frozenSkipCount < this.players.length) {
      frozenSkipCount += 1
      const frozenPlayer = this.getCurrentPlayer()
      frozenPlayer.status.frozen = false
      this.events.push({
        type: 'turn-skipped-frozen',
        player: frozenPlayer.name,
      })

      if (this.activeTableEvent) {
        this.activeTableEvent.remainingTurns -= 1
        if (this.activeTableEvent.remainingTurns <= 0) {
          this.activeTableEvent = null
          this.turnDirection = 1
        }
      }

      if (this.activeTaxCollector) {
        this.activeTaxCollector.remainingTurns -= 1
        if (this.activeTaxCollector.remainingTurns <= 0) {
          this.activeTaxCollector = null
        }
      }

      this.turnsPlayedInRound += 1
      this.currentPlayerIndex =
        (this.currentPlayerIndex + this.turnDirection + this.players.length) % this.players.length

      if (this.turnsPlayedInRound >= this.players.length) {
        this.turnsPlayedInRound = 0
        this.tableRoundCount += 1
        if (this.modeConfig.crownEnabled) {
          this.updateCrownAtEndOfRound()
        }
      }
    }
  }

  resolvePendingInteraction(choice = {}) {
    if (this.pendingInteractions.length === 0) {
      throw new Error('No pending interaction to resolve')
    }

    const interaction = this.pendingInteractions[0]
    validatePendingInteractionChoice(this, interaction, choice)

    const previousSnapshot = this.getSnapshot()
    this.pendingInteractions.shift()
    const actionEvents = []
    applyPendingInteractionChoice(this, interaction, choice, actionEvents)
    settlePendingInteractions(this)

    this.events.push(...actionEvents)
    this.undoStack.push({
      previousSnapshot,
      eventsAdded: actionEvents.length,
    })

    return actionEvents
  }

  resolveArchitectChoice(cardId) {
    return this.resolvePendingInteraction({ cardId })
  }

  resolveHandOverflow(discardedCardId) {
    return this.resolvePendingInteraction({ discardedCardId })
  }

  buyShopCard(rarity) {
    return this.resolvePendingInteraction({ rarity })
  }

  skipShop() {
    return this.resolvePendingInteraction({ skip: true })
  }

  undoLastEvent() {
    if (this.diceTurn && this.diceTurn.phase !== 'ready' && !this.canUndoDiceCard()) {
      throw new Error('Un lancer est en cours : terminez le tour avant d’annuler le précédent.')
    }
    const lastAction = this.undoStack.pop()
    if (!lastAction) return null

    const restored = Game.fromSnapshot(lastAction.previousSnapshot)
    this.players = restored.players
    this.diceMode = restored.diceMode
    this.diceTurn = restored.diceTurn
    this.diceCarry = restored.diceCarry
    this.diceBustCarry = restored.diceBustCarry
    this.currentPlayerIndex = restored.currentPlayerIndex
    this.winner = restored.winner
    this.events = restored.events
    this.crossedGlobalTiers = restored.crossedGlobalTiers
    this.crownHolderIndex = restored.crownHolderIndex
    this.crownBountyAvailable = restored.crownBountyAvailable
    this.activeTableEvent = restored.activeTableEvent
    this.turnDirection = restored.turnDirection
    this.turnsPlayedInRound = restored.turnsPlayedInRound
    this.tableRoundCount = restored.tableRoundCount
    this.tableMultiplier = restored.tableMultiplier
    this.firstBloodAwarded = restored.firstBloodAwarded
    this.coupDeclatAwarded = restored.coupDeclatAwarded
    this.lastPlayedCardId = restored.lastPlayedCardId
    this.lastTurnWasBust = restored.lastTurnWasBust
    this.activeTurnModifiers = restored.activeTurnModifiers
    this.activeBets = restored.activeBets
    this.activeDuels = restored.activeDuels
    this.activeTaxCollector = restored.activeTaxCollector
    this.bombState = restored.bombState
    this.pendingInteractions = restored.pendingInteractions
    this.discoveredIds = restored.discoveredIds
    this.welcomeCardGivenTo = restored.welcomeCardGivenTo

    return this.getSnapshot()
  }

  getUndoHistory(limit = MAX_PERSISTED_UNDO) {
    const safeLimit = Math.max(0, Math.floor(limit))
    if (safeLimit === 0) return []
    return this.undoStack.slice(-safeLimit).map((entry) => structuredClone(entry))
  }

  restoreUndoHistory(entries) {
    if (!Array.isArray(entries)) {
      this.undoStack = []
      return
    }
    this.undoStack = entries
      .filter((entry) => entry && typeof entry === 'object' && entry.previousSnapshot)
      .slice(-MAX_PERSISTED_UNDO)
      .map((entry) => structuredClone(entry))
  }

  getSnapshot() {
    return serializeGame(this)
  }

  static fromSnapshot(snapshot) {
    return deserializeGame(Game, snapshot)
  }
}
