import { resolveGameMode } from '../game/GameMode.js'
import { useModalA11y } from '../hooks/useModalA11y.js'

const MODE_LABELS = {
  'quick-10k': '⚡ Partie rapide (10 000)',
  'dix-mille-bonus': '🎁 Dix Mille Bonus (10 000)',
  'cent-mille': '👑 Cent Mille (100 000)',
}

const formatNumber = (value) => Number(value ?? 0).toLocaleString('fr-FR')

export function RulesModal({
  isOpen = false,
  onClose,
  mode = 'quick-10k',
  escalationEnabled = false,
  allowOvershootWin = false,
}) {
  const dialogRef = useModalA11y({ isOpen, onClose })
  if (!isOpen) return null

  const config = resolveGameMode({ mode, escalationEnabled, allowOvershootWin })
  const modeLabel = MODE_LABELS[config.id] ?? MODE_LABELS['quick-10k']

  return (
    <div className="modal-overlay" data-testid="rules-modal">
      <div
        ref={dialogRef}
        className="grimoire-modal"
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

        <div className="grimoire-modal__body">
          <section className="grimoire-section">
            <h3 className="grimoire-section__title">🎲 Barème des dés</h3>
            <ul className="rules-list">
              <li>
                <strong>1</strong> isolé : 100 pts · <strong>5</strong> isolé : 50 pts
              </li>
              <li>
                <strong>Brelan de 1</strong> : 1 000 pts · <strong>Brelan 2–6</strong> : face × 100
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
                    <strong>Cartes en main</strong> : maximum {config.handLimit} cartes simultanées
                  </li>
                  <li>
                    <strong>Zone Rouge</strong> :{' '}
                    {config.redZoneEnabled
                      ? `à partir de ${formatNumber(config.redZoneThreshold)} pts (cartes offensives interdites)`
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
                      dès 75 000 (finition pile en ×1 si dépassement désactivé) · paliers sécurisés
                      · événements tous les {config.periodicTableEventInterval} tours de table.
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
      </div>
    </div>
  )
}
