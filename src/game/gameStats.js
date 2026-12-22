export const computeGameSummary = ({ players = [], events = [], winnerName = null } = {}) => {
  const safePlayers = Array.isArray(players) ? players : []
  const safeEvents = Array.isArray(events) ? events : []

  const sorted = [...safePlayers].sort((a, b) => {
    const scoreDiff = (b.score ?? 0) - (a.score ?? 0)
    if (scoreDiff !== 0) return scoreDiff
    if (a.name === winnerName) return -1
    if (b.name === winnerName) return 1
    return 0
  })

  const standings = sorted.map((player, index) => ({
    name: player.name,
    score: player.score ?? 0,
    rank: index + 1,
  }))

  let bestTurn = null
  let turnsPlayed = 0
  let bustCount = 0
  let downgradeCount = 0
  let cardsPlayedCount = 0

  for (const event of safeEvents) {
    if (event?.type === 'score') {
      turnsPlayed += 1
      if (!bestTurn || (event.turnScore ?? 0) > bestTurn.turnScore) {
        bestTurn = { player: event.player, turnScore: event.turnScore ?? 0 }
      }
    } else if (event?.type === 'bust') {
      turnsPlayed += 1
      bustCount += 1
    } else if (event?.type === 'downgrade' && event.from !== event.to) {
      downgradeCount += 1
    } else if (event?.type === 'card-played') {
      cardsPlayedCount += 1
    }
  }

  return {
    standings,
    bestTurn,
    turnsPlayed,
    bustCount,
    downgradeCount,
    cardsPlayedCount,
  }
}
