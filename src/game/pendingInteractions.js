import { applyCollisionChain } from './collisionChain.js'

const SHOP_COSTS = { common: 1000, rare: 2000, legendary: 4000 }

// A queued window goes stale when an earlier window or a table event changes the hand, so
// the one at the head of the queue is re-read against the hand before it opens.
export function settlePendingInteractions(game) {
  const queue = game.pendingInteractions
  while (queue.length > 0) {
    const [interaction] = queue
    if (interaction.type === 'hand-overflow') {
      const player = game.players[interaction.playerIndex]
      if (player.hand.length >= game.modeConfig.handLimit) {
        interaction.choices = [...player.hand, interaction.incomingCardId]
        return
      }
      player.hand.push(interaction.incomingCardId)
    } else if (interaction.type === 'defensive-reaction') {
      const { hand } = game.players[interaction.victimIndex]
      interaction.availableCards = hand.filter((id) => interaction.availableCards.includes(id))
      if (interaction.availableCards.length > 0) return
    } else {
      return
    }
    queue.shift()
  }
}

// A card acts on its own fall only, so all that happened to its owner since is taken again,
// in order, from the score it gives back: the falls still queued, and the points won or
// spent around them, which are the gap between where one fall ended and the next one began.
function replaySinceFall(game, interaction, scoreBeforeCard) {
  const victim = game.players[interaction.victimIndex]
  const keepPoints = (points) => {
    if (points !== 0) victim.adjustScore(points)
  }
  let scoreAfterFall = interaction.to
  for (const fall of game.pendingInteractions) {
    if (fall.type !== 'defensive-reaction' || fall.victimIndex !== interaction.victimIndex) continue
    keepPoints(fall.from - scoreAfterFall)
    scoreAfterFall = fall.to
    fall.checkpointHistoryBefore = [...victim.checkpointHistory]
    fall.from = victim.score
    // A game saved by an earlier version has no dropCount.
    victim.dropMultipleCheckpoints(fall.dropCount ?? 1, { floor: game.getPlayerFloor(victim) })
    fall.to = victim.score
  }
  keepPoints(scoreBeforeCard - scoreAfterFall)
}

export function validatePendingInteractionChoice(game, interaction, choice = {}) {
  switch (interaction.type) {
    case 'architect': {
      const cardId = choice.cardId
      if (!interaction.choices.includes(cardId)) {
        throw new Error(`Invalid architect card choice: ${cardId}`)
      }
      break
    }
    case 'answer-42': {
      const cardId = choice.cardId
      if (!interaction.choices.includes(cardId)) {
        throw new Error(`Invalid answer-42 card choice: ${cardId}`)
      }
      break
    }
    case 'hand-overflow': {
      const discardId = choice.discardedCardId ?? choice.cardId
      if (!interaction.choices.includes(discardId)) {
        throw new Error(`Invalid card choice to discard: ${discardId}`)
      }
      break
    }
    case 'defensive-reaction': {
      if (choice.skip !== true) {
        const cardId = choice.cardId
        if (!interaction.availableCards.includes(cardId)) {
          throw new Error(`Invalid defensive card: ${cardId}`)
        }
      }
      break
    }
    case 'shop': {
      if (choice.skip !== true) {
        const cost = SHOP_COSTS[choice.rarity]
        if (!cost) {
          throw new Error(`Invalid shop rarity: ${choice.rarity}`)
        }
        const player = game.players[interaction.playerIndex]
        if (player.score < cost) {
          throw new Error('Not enough points for shop purchase')
        }
      }
      break
    }
  }
}

export function applyPendingInteractionChoice(game, interaction, choice = {}, actionEvents) {
  switch (interaction.type) {
    case 'architect': {
      const cardId = choice.cardId
      game.giveCardToPlayer(interaction.recipientPlayerIndex, cardId, actionEvents, 'architect')
      actionEvents.push({
        type: 'architect-resolved',
        architect: game.players[interaction.architectPlayerIndex].name,
        recipient: game.players[interaction.recipientPlayerIndex].name,
        cardId,
      })
      break
    }
    case 'answer-42': {
      const cardId = choice.cardId
      game.giveCardToPlayer(interaction.playerIndex, cardId, actionEvents, 'answer-42')
      actionEvents.push({
        type: 'answer-42-resolved',
        player: game.players[interaction.playerIndex].name,
        cardId,
      })
      break
    }
    case 'hand-overflow': {
      const discardId = choice.discardedCardId ?? choice.cardId
      const player = game.players[interaction.playerIndex]
      if (discardId === interaction.incomingCardId) {
        actionEvents.push({
          type: 'card-discarded',
          player: player.name,
          cardId: discardId,
        })
      } else {
        player.hand.splice(player.hand.indexOf(discardId), 1)
        player.hand.push(interaction.incomingCardId)
        actionEvents.push({
          type: 'card-discarded',
          player: player.name,
          cardId: discardId,
        })
      }
      break
    }
    case 'defensive-reaction': {
      const victim = game.players[interaction.victimIndex]
      if (choice.skip === true) {
        actionEvents.push({
          type: 'defensive-reaction-skipped',
          player: victim.name,
        })
        break
      }

      const cardId = choice.cardId
      const cardIdx = victim.hand.indexOf(cardId)
      if (cardIdx !== -1) {
        victim.hand.splice(cardIdx, 1)
      }

      const scoreBeforeCard = victim.score
      if (cardId === 'bouclier') {
        victim.checkpointHistory = [...interaction.checkpointHistoryBefore]
        victim.score = victim.checkpointHistory.at(-1) ?? 0
        victim.previousCheckpointScore = victim.checkpointHistory.at(-2) ?? 0
        replaySinceFall(game, interaction, scoreBeforeCard)
        actionEvents.push({
          type: 'shield-used',
          player: victim.name,
          restoredScore: victim.score,
          soundId: 'rarity-rare',
        })
      } else if (cardId === 'parachute') {
        victim.checkpointHistory = [...interaction.checkpointHistoryBefore]
        victim.score = victim.checkpointHistory.at(-1) ?? 0
        victim.previousCheckpointScore = victim.checkpointHistory.at(-2) ?? 0
        victim.dropHalfGap({ floor: game.getPlayerFloor(victim) })
        replaySinceFall(game, interaction, scoreBeforeCard)
        actionEvents.push({
          type: 'parachute-used',
          player: victim.name,
          score: victim.score,
          soundId: 'rarity-rare',
        })
      } else if (cardId === 'miroir') {
        actionEvents.push({
          type: 'mirror-used',
          player: victim.name,
          soundId: 'mirror',
        })
        if (interaction.attackerIndex !== null && interaction.attackerIndex !== undefined) {
          const attacker = game.players[interaction.attackerIndex]
          const attackerFrom = attacker.score
          const attackerCheckpointsBefore = [...attacker.checkpointHistory]
          attacker.dropMultipleCheckpoints(1, { floor: game.getPlayerFloor(attacker) })
          const attackerTo = attacker.score
          if (attackerFrom !== attackerTo) {
            actionEvents.push({
              type: 'downgrade',
              player: attacker.name,
              from: attackerFrom,
              to: attackerTo,
            })
            game.handleConsolation(interaction.attackerIndex, actionEvents, 'collision')
            const attackerDefensive = attacker.hand.filter((id) =>
              ['bouclier', 'parachute'].includes(id)
            )
            if (attackerDefensive.length > 0) {
              game.pendingInteractions.push({
                type: 'defensive-reaction',
                victimIndex: interaction.attackerIndex,
                attackerIndex: null,
                from: attackerFrom,
                to: attackerTo,
                checkpointHistoryBefore: attackerCheckpointsBefore,
                availableCards: attackerDefensive,
              })
            }

            const isTempete = game.activeTableEvent?.id === 'tempete'
            const isTreve = game.activeTableEvent?.id === 'treve'
            const cascadeDropCount = isTempete ? 2 : 1
            const cascades = applyCollisionChain(game.players, interaction.attackerIndex, {
              truce: isTreve,
              directDropCount: cascadeDropCount,
              cascadeDropCount,
              tierFloorEnabled: Boolean(game.modeConfig.tierFloorEnabled),
            })
            for (const cascade of cascades) {
              actionEvents.push({
                type: 'downgrade',
                player: cascade.player,
                from: cascade.from,
                to: cascade.to,
              })
              game.handleConsolation(cascade.victimIndex, actionEvents, 'collision')
              const cascadedVictim = game.players[cascade.victimIndex]
              const victimDefensive = cascadedVictim.hand.filter((id) =>
                ['bouclier', 'parachute', 'miroir'].includes(id)
              )
              if (victimDefensive.length > 0) {
                game.pendingInteractions.push({
                  type: 'defensive-reaction',
                  victimIndex: cascade.victimIndex,
                  attackerIndex: cascade.attackerIndex,
                  from: cascade.from,
                  to: cascade.to,
                  dropCount: cascade.dropCount,
                  checkpointHistoryBefore: cascade.checkpointHistoryBefore,
                  availableCards: victimDefensive,
                })
              }
            }
          }
        }
      }
      break
    }
    case 'shop': {
      const player = game.players[interaction.playerIndex]
      if (choice.skip === true) {
        actionEvents.push({
          type: 'shop-skipped',
          player: player.name,
        })
      } else {
        const cost = SHOP_COSTS[choice.rarity]
        player.adjustScore(-cost)
        const card = game.drawModeCardByRarity(choice.rarity)
        if (card) {
          game.giveCardToPlayer(interaction.playerIndex, card.id, actionEvents, 'shop')
        }
        actionEvents.push({
          type: 'shop-purchased',
          player: player.name,
          rarity: choice.rarity,
          cardId: card?.id,
          cost,
          soundId: 'shop',
        })
      }
      break
    }
    default:
      throw new Error(`Unknown pending interaction type: ${interaction.type}`)
  }
}
