import { useEffect, useMemo, useState } from 'react'
import { resolveGameMode } from '../game/GameMode.js'
import { useModalA11y } from '../hooks/useModalA11y.js'
import { readVersionLabel } from '../pwa/appVersion.js'

const MODE_LABELS = {
  'quick-10k': '⚡ Partie rapide (10 000)',
  'dix-mille-bonus': '🎁 Dix Mille Bonus (10 000)',
  'cent-mille': '👑 Cent Mille (100 000)',
}

const PIP_POSITIONS = {
  1: [[20, 20]],
  2: [
    [10, 10],
    [30, 30],
  ],
  3: [
    [10, 10],
    [20, 20],
    [30, 30],
  ],
  4: [
    [10, 10],
    [30, 10],
    [10, 30],
    [30, 30],
  ],
  5: [
    [10, 10],
    [30, 10],
    [20, 20],
    [10, 30],
    [30, 30],
  ],
  6: [
    [10, 10],
    [30, 10],
    [10, 20],
    [30, 20],
    [10, 30],
    [30, 30],
  ],
}

const formatNumber = (value) => Number(value ?? 0).toLocaleString('fr-FR')

function RuleDie({ face }) {
  const pips = PIP_POSITIONS[face]
  return (
    <svg viewBox="0 0 40 40" className="rules-die-svg" aria-hidden="true">
      <rect x="2" y="2" width="36" height="36" rx="7" className="rules-die-svg__face" />
      {pips.map(([cx, cy]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="3.4" className="rules-die-svg__pip" />
      ))}
    </svg>
  )
}

function DiceGroup({ faces, label }) {
  const counts = {}
  return (
    <span className="rules-dice-group" role="img" aria-label={label}>
      {faces.map((face) => {
        counts[face] = (counts[face] ?? 0) + 1
        return <RuleDie key={`${face}-#${counts[face]}`} face={face} />
      })}
    </span>
  )
}

function formatRedZoneText(config) {
  const base = 'Cartes offensives interdites pour finir à la régulière.'
  if (!config.redZoneSabotageEnabled) return base
  const target =
    config.redZoneSabotageMaxRecipients === 1 ? 'le rival en tête' : 'chaque adversaire'
  return `${base} À la 1ʳᵉ entrée, ${target} reçoit un sabotage (Malédiction, Gel ou Bombe).`
}

function buildSlides(config, modeLabel) {
  const slides = [
    {
      id: 'goal',
      kicker: 'Étape 1 · Le principe',
      title: '🎯 Stop ou Encore !',
      content: (
        <>
          <div className="rules-slide__hero">
            <span className="rules-slide__pill">{modeLabel}</span>
            <p className="rules-slide__target">
              Objectif : <strong>{formatNumber(config.targetScore)} pts</strong>
            </p>
            <p className="rules-slide__subtitle">
              {config.allowOvershootWin
                ? `Atteindre ou dépasser ${formatNumber(config.targetScore)} pts`
                : `Atteindre exactement ${formatNumber(config.targetScore)} pts sans dépasser`}
            </p>
          </div>
          <div className="rules-steps">
            <div className="rules-card">
              <span className="rules-card__emoji">🎲</span>
              <strong>1. Lance</strong>
              <span>Jette les 5 dés et repère ceux qui marquent des points.</span>
            </div>
            <div className="rules-card">
              <span className="rules-card__emoji">✋</span>
              <strong>2. Garde</strong>
              <span>Mets de côté au moins un dé marquant à chaque lancer.</span>
            </div>
            <div className="rules-card rules-card--accent">
              <span className="rules-card__emoji">⚖️</span>
              <strong>3. Décide</strong>
              <span>
                Sécurise ton score… ou relance les dés restants au risque de tout perdre !
              </span>
            </div>
          </div>
        </>
      ),
    },
    {
      id: 'scoring',
      kicker: 'Étape 2 · Le barème',
      title: '🎲 Les dés qui rapportent',
      content: (
        <>
          <div className="rules-dice-grid">
            <div className="rules-dice-row">
              <DiceGroup faces={[1]} label="Un 1" />
              <span className="rules-dice-row__desc">1 isolé</span>
              <span className="rules-points-badge">100 pts</span>
            </div>
            <div className="rules-dice-row">
              <DiceGroup faces={[5]} label="Un 5" />
              <span className="rules-dice-row__desc">5 isolé</span>
              <span className="rules-points-badge">50 pts</span>
            </div>
            <div className="rules-dice-row">
              <DiceGroup faces={[1, 1, 1]} label="Trois 1" />
              <span className="rules-dice-row__desc">Brelan de 1</span>
              <span className="rules-points-badge rules-points-badge--gold">1 000 pts</span>
            </div>
            <div className="rules-dice-row">
              <DiceGroup faces={[4, 4, 4]} label="Trois 4" />
              <span className="rules-dice-row__desc">Brelan 2–6 (face × 100)</span>
              <span className="rules-points-badge">ex. 400 pts</span>
            </div>
            <div className="rules-dice-row rules-dice-row--wide">
              <DiceGroup faces={[1, 2, 3, 4, 5]} label="Suite de cinq dés" />
              <span className="rules-dice-row__desc">Suite de 5 (1–5 ou 2–6)</span>
              <span className="rules-points-badge rules-points-badge--gold">1 500 pts</span>
            </div>
          </div>
          <div className="rules-mult-row">
            <span className="rules-mult-chip">
              <strong>Carré</strong> (4 identiques) : ×2
            </span>
            <span className="rules-mult-chip">
              <strong>Quinte</strong> (5 identiques) : ×4
            </span>
            <span className="rules-mult-chip">
              <strong>6 identiques</strong> : ×8
            </span>
          </div>
        </>
      ),
    },
    {
      id: 'turn',
      kicker: 'Étape 3 · Rythme du tour',
      title: '🚪 Ouvrir, s’arrêter & reprendre',
      content: (
        <div className="rules-steps">
          <div className="rules-card">
            <span className="rules-card__emoji">🚪</span>
            <strong>Ouverture</strong>
            <span>
              Réussis au moins <strong>{formatNumber(config.openingScore)} pts</strong> en un seul
              tour pour entrer dans la partie.
            </span>
          </div>
          <div className="rules-card">
            <span className="rules-card__emoji">💯</span>
            <strong>Multiple de 100</strong>
            <span>
              Tu ne peux t’arrêter que sur un multiple de 100 (ex. 300, 400, 600 — pas 150 ni 250).
            </span>
          </div>
          <div className="rules-card rules-card--accent">
            <span className="rules-card__emoji">🔥</span>
            <strong>Plein jeu &amp; Reprise</strong>
            <span>
              Les 5 dés marquent ? Tu relances tout ! Le joueur suivant peut reprendre ton score
              validé avec les dés restants.
            </span>
          </div>
        </div>
      ),
    },
    {
      id: 'danger',
      kicker: 'Étape 4 · Risques & coups bas',
      title: '💥 Broucouilles & Collisions',
      content: (
        <div className="rules-steps">
          <div className="rules-card rules-card--danger">
            <span className="rules-card__emoji">💨</span>
            <strong>Broucouille (0 pt)</strong>
            <span>
              Aucun dé ne marque ? Tu perds tout le tour en cours et tu prends un bâton{' '}
              <strong>|</strong>.
            </span>
          </div>
          <div className="rules-card rules-card--danger">
            <span className="rules-card__emoji">|||</span>
            <strong>3 bâtons d’affilée</strong>
            <span>
              Trois échecs consécutifs font chuter ton score au palier précédent enregistré.
            </span>
          </div>
          <div className="rules-card rules-card--accent">
            <span className="rules-card__emoji">⚔️</span>
            <strong>Collision exacte</strong>
            <span>
              Atterrir pile sur le score d’un adversaire le fait chuter ! Les réactions en chaîne
              sont possibles.
            </span>
          </div>
        </div>
      ),
    },
  ]

  if (config.jokersEnabled) {
    const redZoneText = config.redZoneEnabled ? formatRedZoneText(config) : null
    slides.push({
      id: 'mode-bonus',
      kicker: 'Étape 5 · Spécificités',
      title: `✨ Bonus : ${modeLabel}`,
      content: (
        <>
          <div className={`rules-steps${config.redZoneEnabled ? '' : ' rules-steps--two'}`}>
            <div className="rules-card">
              <span className="rules-card__emoji">🃏</span>
              <strong>Cartes &amp; surprises</strong>
              <span>
                Jusqu’à <strong>{config.handLimit} cartes</strong> en main, nombres magiques, succès
                et événements de table.
              </span>
            </div>
            <div className="rules-card">
              <span className="rules-card__emoji">🏁</span>
              <strong>Paliers{config.shopEnabled ? ' & Boutique' : ''}</strong>
              <span>
                Paliers : {config.tiers.map((tier) => formatNumber(tier)).join(', ')}
                {config.crownEnabled ? ' · Prime de la Couronne active' : ''}.
              </span>
            </div>
            {config.redZoneEnabled ? (
              <div className="rules-card rules-card--danger">
                <span className="rules-card__emoji">🚨</span>
                <strong>Zone Rouge (dès {formatNumber(config.redZoneThreshold)} pts)</strong>
                <span>{redZoneText}</span>
              </div>
            ) : null}
          </div>
          {config.escalationEnabled ? (
            <div className="rules-escalation-box">
              <p className="rules-escalation-box__title">⚡ Rythme Escalade actif</p>
              <div className="rules-escalation-ramp">
                {config.escalationSteps.map((step) => (
                  <span key={step.threshold} className="rules-ramp-chip">
                    {formatNumber(step.threshold)} → <strong>×{step.multiplier}</strong>
                  </span>
                ))}
              </div>
              <p className="rules-escalation-box__note">
                Paliers sécurisés · événements tous les {config.periodicTableEventInterval} tours de
                table
                {!config.allowOvershootWin
                  ? ' · finition pile automatique en ×1 près de la cible'
                  : ''}
                .
              </p>
            </div>
          ) : null}
        </>
      ),
    })
  }

  return slides
}

export function RulesModal({
  isOpen = false,
  onClose,
  mode = 'quick-10k',
  escalationEnabled = false,
  allowOvershootWin = false,
  redZoneEnabled = undefined,
  shopEnabled = undefined,
  initialView = 'summary',
}) {
  const dialogRef = useModalA11y({ isOpen, onClose })
  const [view, setView] = useState(initialView)
  const [slideIndex, setSlideIndex] = useState(0)

  const config = resolveGameMode({
    mode,
    escalationEnabled,
    allowOvershootWin,
    redZoneEnabled,
    shopEnabled,
  })
  const modeLabel = MODE_LABELS[config.id] ?? MODE_LABELS['quick-10k']
  const slides = useMemo(() => buildSlides(config, modeLabel), [config, modeLabel])
  const safeSlideIndex = Math.min(slideIndex, slides.length - 1)
  const currentSlide = slides[safeSlideIndex]
  const isLastSlide = safeSlideIndex === slides.length - 1

  useEffect(() => {
    if (!isOpen) return
    setView(initialView)
    setSlideIndex(0)
  }, [isOpen, initialView])

  useEffect(() => {
    if (!isOpen || view !== 'slides') return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'ArrowRight') {
        setSlideIndex((prev) => Math.min(prev + 1, slides.length - 1))
      } else if (event.key === 'ArrowLeft') {
        setSlideIndex((prev) => Math.max(prev - 1, 0))
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, view, slides.length])

  if (!isOpen) return null

  return (
    <div className="modal-overlay" data-testid="rules-modal">
      <div
        ref={dialogRef}
        className={`grimoire-modal${view === 'slides' ? ' grimoire-modal--slides' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="Règles et barème"
        tabIndex={-1}
      >
        <div className="grimoire-modal__header">
          <h2 className="grimoire-modal__title">📜 Règles &amp; barème</h2>
          <button
            type="button"
            className="grimoire-modal__close"
            data-testid="rules-close"
            onClick={onClose}
            aria-label="Fermer les règles"
          >
            ✕
          </button>
        </div>

        <div className="rules-tabs" data-testid="rules-view-switcher" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'slides'}
            className={`rules-tab${view === 'slides' ? ' rules-tab--active' : ''}`}
            data-testid="rules-tab-slides"
            onClick={() => setView('slides')}
          >
            🎬 Présentation
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'summary'}
            className={`rules-tab${view === 'summary' ? ' rules-tab--active' : ''}`}
            data-testid="rules-tab-summary"
            onClick={() => setView('summary')}
          >
            📋 Mémo complet
          </button>
        </div>

        {view === 'slides' ? (
          <>
            <div className="grimoire-modal__body rules-slide-body">
              <article
                className="rules-slide"
                data-testid="rules-slide"
                data-slide-id={currentSlide.id}
              >
                <div className="rules-slide__header">
                  <span className="rules-slide__kicker">{currentSlide.kicker}</span>
                  <h3 className="rules-slide__title">{currentSlide.title}</h3>
                </div>
                {currentSlide.content}
              </article>
            </div>
            <div className="rules-slide-nav" data-testid="rules-slide-nav">
              <button
                type="button"
                className="btn btn--ghost rules-slide-nav__btn"
                data-testid="rules-slide-prev"
                disabled={safeSlideIndex === 0}
                onClick={() => setSlideIndex((prev) => Math.max(prev - 1, 0))}
              >
                ◀ Précédent
              </button>
              <div className="rules-slide-progress">
                <div className="rules-slide-dots">
                  {slides.map((slide, index) => (
                    <button
                      key={slide.id}
                      type="button"
                      className={`rules-slide-dot${index === safeSlideIndex ? ' rules-slide-dot--active' : ''}`}
                      data-testid={`rules-slide-dot-${index}`}
                      aria-label={`Diapositive ${index + 1}`}
                      aria-current={index === safeSlideIndex ? 'step' : undefined}
                      onClick={() => setSlideIndex(index)}
                    />
                  ))}
                </div>
                <span className="rules-slide-counter" data-testid="rules-slide-counter">
                  {safeSlideIndex + 1} / {slides.length}
                </span>
              </div>
              <button
                type="button"
                className="btn btn--primary rules-slide-nav__btn"
                data-testid="rules-slide-next"
                onClick={() => {
                  if (isLastSlide) {
                    onClose()
                  } else {
                    setSlideIndex((prev) => Math.min(prev + 1, slides.length - 1))
                  }
                }}
              >
                {isLastSlide ? 'C’est parti ! ✓' : 'Suivant ▶'}
              </button>
            </div>
          </>
        ) : (
          <div className="grimoire-modal__body">
            <section className="grimoire-section">
              <h3 className="grimoire-section__title">🎲 Barème des dés</h3>
              <ul className="rules-list">
                <li>
                  <strong>1</strong> isolé : 100 pts · <strong>5</strong> isolé : 50 pts
                </li>
                <li>
                  <strong>Brelan de 1</strong> : 1 000 pts · <strong>Brelan 2–6</strong> : face ×
                  100
                </li>
                <li>
                  <strong>Carré</strong> : ×2 · <strong>Quinte</strong> : ×4 ·{' '}
                  <strong>Six identiques</strong> : ×8
                </li>
                <li>
                  <strong>Suite de 5</strong> (1-2-3-4-5 ou 2-3-4-5-6) : 1 500 pts
                </li>
              </ul>
            </section>

            <section className="grimoire-section">
              <h3 className="grimoire-section__title">📏 Règles de base</h3>
              <ul className="rules-list">
                <li>
                  <strong>Ouverture</strong> : au moins {formatNumber(config.openingScore)} pts pour
                  entrer dans la partie.
                </li>
                <li>
                  <strong>Condition d’arrêt</strong> : cumul multiple de 100 (sauf carte L’Arrondi).
                </li>
                <li>
                  <strong>Reprise</strong> : le joueur suivant peut reprendre le montant validé en
                  relançant les dés restants (ou tous en cas de main pleine).
                </li>
                <li>
                  <strong>3 échecs consécutifs</strong> : chute au palier précédent.
                </li>
                <li>
                  <strong>Collision exacte</strong> : tomber sur le score d’un adversaire le fait
                  chuter (réactions en chaîne possibles).
                </li>
                <li>
                  <strong>Victoire</strong> :{' '}
                  {config.allowOvershootWin
                    ? `atteindre ou dépasser ${formatNumber(config.targetScore)} pts.`
                    : `atteindre exactement ${formatNumber(config.targetScore)} pts sans dépassement.`}
                </li>
              </ul>
            </section>

            <section className="grimoire-section" data-testid="rules-mode-section">
              <h3 className="grimoire-section__title">Mode actif : {modeLabel}</h3>
              <ul className="rules-list">
                <li>
                  <strong>Objectif</strong> : {formatNumber(config.targetScore)} pts
                </li>
                <li>
                  <strong>Paliers</strong> :{' '}
                  {config.tiers.length > 0
                    ? config.tiers.map((tier) => formatNumber(tier)).join(', ')
                    : 'Aucun palier intermédiaire'}
                </li>
                {config.jokersEnabled ? (
                  <>
                    <li>
                      <strong>Cartes en main</strong> : maximum {config.handLimit} cartes
                      simultanées
                    </li>
                    <li>
                      <strong>Zone Rouge</strong> :{' '}
                      {config.redZoneEnabled
                        ? `dès ${formatNumber(config.redZoneThreshold)} pts — ${formatRedZoneText(config)}`
                        : 'désactivée'}
                    </li>
                    <li>
                      <strong>Boutique</strong> :{' '}
                      {config.shopEnabled ? 'ouverte aux paliers' : 'absente'} ·{' '}
                      <strong>Prime de la Couronne</strong> :{' '}
                      {config.crownEnabled ? 'active' : 'absente'}
                    </li>
                    {config.escalationEnabled ? (
                      <li>
                        <strong>Escalade</strong> : ×2 dès 10 000, ×3 dès 25 000, ×5 dès 50 000, ×8
                        dès 75 000 (finition pile en ×1 si dépassement désactivé) · paliers
                        sécurisés · événements tous les {config.periodicTableEventInterval} tours de
                        table.
                      </li>
                    ) : null}
                  </>
                ) : (
                  <li>
                    <strong>Bonus</strong> : désactivés (règles classiques uniquement).
                  </li>
                )}
              </ul>
            </section>
          </div>
        )}

        {view === 'summary' ? (
          <p className="rules-version" data-testid="rules-version">
            {readVersionLabel()}
          </p>
        ) : null}
      </div>
    </div>
  )
}
