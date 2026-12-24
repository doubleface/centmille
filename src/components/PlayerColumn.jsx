import { useEffect, useRef } from 'react'
import { ScoreRow } from './ScoreRow.jsx'

export const PlayerColumn = ({
  name,
  rows,
  badges = [],
  isCurrentPlayer = false,
  isCollisionTarget = false,
  shouldAutoScroll = false,
  score = null,
  targetScore = null,
  tiers = [],
  redZoneThreshold = null,
}) => {
  const className =
    `player-column ${isCurrentPlayer ? 'player-column--current' : ''} ${isCollisionTarget ? 'player-column--collision-target' : ''}`.trim()
  const articleRef = useRef(null)
  const rowsRef = useRef(null)

  // La zone des lignes est en column-reverse : 0 est la dernière ligne, pas la première.
  // biome-ignore lint/correctness/useExhaustiveDependencies: rows change is the trigger
  useEffect(() => {
    rowsRef.current.scrollTop = 0
  }, [rows])

  useEffect(() => {
    if (!shouldAutoScroll || !articleRef.current) return
    const column = articleRef.current
    const scroller = column.parentElement
    if (!scroller || typeof scroller.scrollTo !== 'function') return
    const target = column.offsetLeft - (scroller.clientWidth - column.offsetWidth) / 2
    scroller.scrollTo({ left: target, behavior: 'smooth' })
  }, [shouldAutoScroll])

  const showProgress =
    typeof score === 'number' && typeof targetScore === 'number' && targetScore > 0
  const progressPct = showProgress ? Math.min(100, Math.max(0, (score / targetScore) * 100)) : 0
  const remaining = showProgress ? Math.max(0, targetScore - score) : 0
  const nextTier = showProgress ? tiers.find((tier) => tier > score) : null
  // Avec un palier à afficher, « Reste 45 000 » ne tient plus dans une colonne de téléphone.
  const remainingText = nextTier
    ? `${(remaining / 1000).toLocaleString('fr-FR')}k`
    : remaining.toLocaleString('fr-FR')

  return (
    <article ref={articleRef} className={className}>
      <div ref={rowsRef} className="player-column__rows">
        <div className="player-column__lines">
          {rows.length === 0 ? <ScoreRow label="—" /> : null}
          {rows.map((row, index) => (
            <ScoreRow
              // biome-ignore lint/suspicious/noArrayIndexKey: score rows are append-only and can repeat values
              key={`${name}-row-${index}`}
              label={row.label}
              variant={row.variant}
              isDowngraded={row.isDowngraded}
              bustCount={row.bustCount}
            />
          ))}
        </div>
      </div>
      <h2 className="player-column__header">
        <span>{name}</span>
        {badges.length > 0 ? (
          <span className="player-column__badges" data-testid={`badges-${name}`}>
            {badges.map((badge) => (
              <span key={badge.id} className="player-column__badge" title={badge.title}>
                {badge.icon}
              </span>
            ))}
          </span>
        ) : null}
      </h2>
      {showProgress ? (
        <div className="player-column__progress" data-testid={`progress-${name}`}>
          <div className="player-column__bar">
            <div className="player-column__bar-fill" style={{ width: `${progressPct}%` }} />
            {tiers.map((tier) => (
              <span
                key={`tier-${tier}`}
                className="player-column__bar-tick"
                style={{ left: `${(tier / targetScore) * 100}%` }}
                title={`Palier ${tier.toLocaleString('fr-FR')}`}
              />
            ))}
            {redZoneThreshold && redZoneThreshold < targetScore ? (
              <span
                className="player-column__bar-tick player-column__bar-tick--red-zone"
                style={{ left: `${(redZoneThreshold / targetScore) * 100}%` }}
                title={`Zone rouge ${redZoneThreshold.toLocaleString('fr-FR')}`}
              />
            ) : null}
          </div>
          <span className="player-column__progress-text">
            {remaining === 0 ? '🏆 Objectif atteint' : `Reste ${remainingText}`}
            {nextTier ? ` ⚑${nextTier / 1000}k` : ''}
          </span>
        </div>
      ) : null}
    </article>
  )
}
