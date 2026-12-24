import { useMemo, useState } from 'react'
import { getEffectiveTableMultiplier } from '../game/GameMode.js'
import { TurnRules } from '../game/TurnRules.js'

const turnRules = new TurnRules()
const QUICK_STEPS = [50, 100, 300, 400, 500]
const formatNumber = (value) => Number(value ?? 0).toLocaleString('fr-FR')

export const ScoreInput = ({
  currentPlayer,
  onValidate,
  onBust,
  errorMessage,
  isLocked = false,
  lockMessage = null,
  allowNonMultipleOf100 = false,
  assuranceActive = false,
  bombHolder = false,
  players = [],
  currentPlayerIndex = 0,
  openingScore = 500,
  activeTurnModifiers = {},
  tableMultiplier = 1,
  allowOvershootWin = false,
  targetScore = 10000,
  tiers = [],
  truceActive = false,
}) => {
  const [rawTurnScore, setRawTurnScore] = useState('')
  const [selectedBombTarget, setSelectedBombTarget] = useState(null)

  const effectiveTableMultiplier = getEffectiveTableMultiplier(
    currentPlayer?.score ?? 0,
    targetScore,
    tableMultiplier,
    allowOvershootWin
  )

  const effectiveModifiers = useMemo(
    () => ({ ...activeTurnModifiers, tableMultiplier: effectiveTableMultiplier }),
    [activeTurnModifiers, effectiveTableMultiplier]
  )

  const turnScore = useMemo(() => Number.parseInt(rawTurnScore, 10), [rawTurnScore])
  const isScoreInteger = Number.isInteger(turnScore)
  const isPositiveStep = isScoreInteger && turnScore >= 50 && turnScore % 50 === 0
  const isStepValid = allowNonMultipleOf100
    ? isPositiveStep
    : isPositiveStep && turnScore % 100 === 0

  const needsOpening = Boolean(currentPlayer && !currentPlayer.hasOpened)
  const effectiveScore = isScoreInteger ? turnRules.computeScore(turnScore, effectiveModifiers) : 0
  const isOpeningBlocked = needsOpening && effectiveScore < openingScore
  const canValidate = isStepValid && !isOpeningBlocked && !isLocked

  const targetCandidates = players
    .map((player, index) => ({
      index,
      name: typeof player === 'string' ? player : (player?.name ?? `Joueur ${index + 1}`),
      score: typeof player === 'object' ? (player?.score ?? null) : null,
      isGhost: Boolean(typeof player === 'object' && player?.status?.ghost),
    }))
    .filter((entry) => entry.index !== currentPlayerIndex)

  const effectiveBombTargetIndex =
    selectedBombTarget !== null && targetCandidates.some((c) => c.index === selectedBombTarget)
      ? selectedBombTarget
      : (targetCandidates[0]?.index ?? null)

  const shouldShowBombPicker =
    bombHolder && isScoreInteger && turnScore >= 1000 && players.length > 1

  const preview = useMemo(() => {
    if (!rawTurnScore) return null
    // Refusals precede the outcome warnings below: Valider is disabled, so no outcome can happen.
    if (!isStepValid) {
      return {
        tone: 'warning',
        text: `Score refusé : saisissez un multiple de ${allowNonMultipleOf100 ? 50 : 100}.`,
      }
    }
    if (isOpeningBlocked) {
      return {
        tone: 'warning',
        text: `Ouverture non atteinte : ${formatNumber(effectiveScore)} pts, minimum ${formatNumber(openingScore)}.`,
      }
    }

    const projectedScore = (currentPlayer?.score ?? 0) + effectiveScore
    const contratFailed =
      activeTurnModifiers?.contratTarget !== null &&
      activeTurnModifiers?.contratTarget !== undefined &&
      turnScore !== activeTurnModifiers.contratTarget
    const toutOuRienFailed = Boolean(activeTurnModifiers?.toutOuRien && turnScore < 1000)
    const cursedFailed = Boolean(currentPlayer?.status?.cursed && turnScore < 500)
    const overshoots = !allowOvershootWin && projectedScore > targetScore

    if (contratFailed) {
      return {
        tone: 'warning',
        text: `Contrat manqué : objectif exact ${formatNumber(activeTurnModifiers.contratTarget)} pts (entraîne un échec).`,
      }
    }
    if (toutOuRienFailed) {
      return {
        tone: 'warning',
        text: 'Tout ou Rien manqué : moins de 1 000 pts (2 bâtons d’échec).',
      }
    }
    if (cursedFailed) {
      return {
        tone: 'warning',
        text: 'Malédiction : moins de 500 pts (entraîne un échec).',
      }
    }
    if (overshoots) {
      return {
        tone: 'warning',
        text: `Dépassement : ${formatNumber(projectedScore)} > ${formatNumber(targetScore)} pts.`,
      }
    }

    const parts = [
      effectiveScore !== turnScore
        ? `${formatNumber(turnScore)} → ${formatNumber(effectiveScore)} pts · Total : ${formatNumber(projectedScore)}`
        : `Nouveau total : ${formatNumber(projectedScore)} pts`,
    ]
    let tone = 'normal'

    if (allowOvershootWin ? projectedScore >= targetScore : projectedScore === targetScore) {
      parts.push(allowOvershootWin ? '🏆 Victoire !' : '🏆 Victoire exacte !')
      tone = 'success'
    }
    if (!truceActive) {
      const victims = targetCandidates
        .filter((candidate) => !candidate.isGhost && candidate.score === projectedScore)
        .map((candidate) => candidate.name)
      if (victims.length > 0) {
        parts.push(`💥 Collision avec ${victims.join(', ')} !`)
        tone = 'success'
      }
    }
    const reachedTier = tiers.find(
      (tier) => projectedScore >= tier && (currentPlayer?.highestTierReached ?? 0) < tier
    )
    if (reachedTier) {
      parts.push(`🏁 Palier ${formatNumber(reachedTier)} !`)
      tone = 'success'
    }

    return { tone, text: parts.join(' · ') }
  }, [
    activeTurnModifiers,
    allowNonMultipleOf100,
    allowOvershootWin,
    currentPlayer,
    effectiveScore,
    isOpeningBlocked,
    isStepValid,
    openingScore,
    rawTurnScore,
    targetCandidates,
    targetScore,
    tiers,
    truceActive,
    turnScore,
  ])

  const handleQuickAdd = (delta) => {
    if (isLocked) return
    setRawTurnScore((previous) => {
      const parsed = Number.parseInt(previous, 10)
      const base = Number.isInteger(parsed) && parsed > 0 ? parsed : 0
      return String(base + delta)
    })
  }

  const handleValidate = () => {
    if (!canValidate) return
    if (shouldShowBombPicker && effectiveBombTargetIndex !== null) {
      onValidate(turnScore, { bombTargetIndex: effectiveBombTargetIndex })
    } else {
      onValidate(turnScore)
    }
    setRawTurnScore('')
  }

  const handleBust = () => {
    if (assuranceActive && isPositiveStep) {
      onBust({ accumulatedPoints: turnScore })
      setRawTurnScore('')
    } else {
      onBust()
    }
  }

  return (
    <section className="turn">
      <p className="turn__player">
        Tour de <strong>{currentPlayer?.name ?? '—'}</strong>
        {needsOpening ? <span className="label-tag">ouverture {openingScore}</span> : null}
      </p>

      <div className="turn__score">
        <label className="turn__score-label" htmlFor="turn-score">
          Score du tour
        </label>
        <input
          disabled={isLocked}
          id="turn-score"
          name="turnScore"
          type="tel"
          className="turn__score-input"
          inputMode="numeric"
          pattern="[0-9]*"
          placeholder="0"
          value={rawTurnScore}
          onChange={(event) => setRawTurnScore(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            handleValidate()
          }}
        />
      </div>

      <div className="score-quick-row" data-testid="score-quick-buttons">
        {QUICK_STEPS.map((step) => (
          <button
            key={step}
            type="button"
            className="score-quick-btn"
            disabled={isLocked}
            onClick={() => handleQuickAdd(step)}
          >
            +{step}
          </button>
        ))}
        {rawTurnScore ? (
          <button
            type="button"
            className="score-quick-btn score-quick-btn--clear"
            aria-label="Effacer le score"
            disabled={isLocked}
            onClick={() => setRawTurnScore('')}
          >
            C
          </button>
        ) : null}
      </div>

      {preview ? (
        <p
          className={`score-preview${preview.tone !== 'normal' ? ` score-preview--${preview.tone}` : ''}`}
          data-testid="score-preview"
          aria-live="polite"
        >
          {preview.text}
        </p>
      ) : null}

      {shouldShowBombPicker ? (
        <div className="turn__bomb-target">
          <label htmlFor="bomb-target-select" className="turn__score-label">
            Transmettre la bombe à :
          </label>
          <select
            id="bomb-target-select"
            data-testid="bomb-target-select"
            className="turn__select"
            value={effectiveBombTargetIndex ?? ''}
            onChange={(event) => setSelectedBombTarget(Number(event.target.value))}
          >
            {targetCandidates.map((candidate) => (
              <option key={candidate.index} value={candidate.index}>
                {candidate.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {errorMessage ? <p className="turn__error">{errorMessage}</p> : null}
      {isLocked && lockMessage ? <p className="turn__error">{lockMessage}</p> : null}

      <div className="btn-row">
        <button
          type="button"
          className="btn btn--primary"
          onClick={handleValidate}
          disabled={!canValidate}
        >
          Valider
        </button>
        <button type="button" className="btn btn--danger" onClick={handleBust} disabled={isLocked}>
          Échec
        </button>
      </div>
    </section>
  )
}
