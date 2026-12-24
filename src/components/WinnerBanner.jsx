import { useEffect } from 'react'
import { computeGameSummary } from '../game/gameStats.js'

const RANK_ICONS = {
  1: '🥇',
  2: '🥈',
  3: '🥉',
}

const formatNumber = (value) => Number(value ?? 0).toLocaleString('fr-FR')

export const WinnerBanner = ({
  winner,
  players = [],
  events = [],
  onReplay = null,
  onNewGame = null,
}) => {
  // La victoire peut tomber alors que la page a défilé jusqu'à la main de cartes.
  useEffect(() => {
    if (winner) document.documentElement.scrollTo?.(0, 0)
  }, [winner])

  if (!winner) return null

  const summary = computeGameSummary({ players, events, winnerName: winner })
  const hasStats = summary.turnsPlayed > 0 || summary.cardsPlayedCount > 0

  return (
    <aside className="winner-banner">
      <p className="winner-banner__headline">
        <strong>{winner}</strong> a gagné la partie.
      </p>

      {summary.standings.length > 0 ? (
        <ol className="winner-banner__podium" data-testid="winner-podium">
          {summary.standings.map((entry) => (
            <li key={entry.name} className="winner-banner__rank">
              <span>
                {RANK_ICONS[entry.rank] ?? `#${entry.rank}`} {entry.name}
              </span>
              <strong>{formatNumber(entry.score)} pts</strong>
            </li>
          ))}
        </ol>
      ) : null}

      {hasStats ? (
        <div className="winner-banner__stats" data-testid="winner-stats">
          <span>{summary.turnsPlayed} tours</span>
          <span>{summary.bustCount} broucouille(s)</span>
          <span>{summary.downgradeCount} chute(s)</span>
          {summary.cardsPlayedCount > 0 ? <span>{summary.cardsPlayedCount} carte(s)</span> : null}
          {summary.bestTurn ? (
            <span>
              Record : {summary.bestTurn.player} ({formatNumber(summary.bestTurn.turnScore)} pts)
            </span>
          ) : null}
        </div>
      ) : null}

      {onReplay || onNewGame ? (
        <div className="winner-banner__actions">
          {onReplay ? (
            <button
              type="button"
              className="btn btn--primary"
              data-testid="winner-replay-btn"
              onClick={onReplay}
            >
              🔁 Rejouer (mêmes joueurs)
            </button>
          ) : null}
          {onNewGame ? (
            <button
              type="button"
              className="btn btn--ghost"
              data-testid="winner-new-game-btn"
              onClick={onNewGame}
            >
              Nouvelle partie
            </button>
          ) : null}
        </div>
      ) : null}
    </aside>
  )
}
