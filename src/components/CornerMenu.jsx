import { useCallback, useEffect, useRef, useState } from 'react'

const DICE_CHOICES = [
  { value: 'physical', label: 'Dés physiques' },
  { value: 'virtual', label: 'Dés virtuels' },
]

export const CornerMenu = ({
  onUndo,
  onResetGame,
  canUndo = true,
  hasGrimoire = false,
  isCentMille = false,
  onOpenGrimoire = null,
  isMuted = false,
  onToggleMute = null,
  onOpenRules = null,
  onOpenLog = null,
  diceMode = 'physical',
  onSetDiceMode = null,
  diceChoiceLocked = false,
  diceTurnInProgress = false,
  hasDiceCarry = false,
}) => {
  const [isOpen, setIsOpen] = useState(false)
  const [isConfirmingReset, setIsConfirmingReset] = useState(false)
  const containerRef = useRef(null)

  const closeMenu = useCallback(() => {
    setIsOpen(false)
    setIsConfirmingReset(false)
  }, [])

  useEffect(() => {
    if (!isOpen) return undefined

    const handleClickOutside = (event) => {
      if (!containerRef.current?.contains(event.target)) {
        closeMenu()
      }
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        closeMenu()
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('touchstart', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('touchstart', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, closeMenu])

  const handleUndo = () => {
    onUndo()
    closeMenu()
  }

  const handleResetClick = () => {
    setIsConfirmingReset(true)
  }

  const handleResetConfirm = () => {
    onResetGame()
    closeMenu()
  }

  return (
    <div ref={containerRef}>
      <button
        type="button"
        className="dogear"
        aria-label="Menu de la partie"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((value) => !value)}
      />

      {isOpen ? (
        <div className="corner-menu" role="menu">
          {!isConfirmingReset ? (
            <>
              <button
                type="button"
                className="corner-menu__item"
                role="menuitem"
                onClick={handleUndo}
                disabled={!canUndo}
              >
                <span className="corner-menu__icon">↺</span>
                Annuler le dernier tour
              </button>

              {(hasGrimoire || isCentMille) && onOpenGrimoire ? (
                <button
                  type="button"
                  data-testid="menu-open-grimoire"
                  className="corner-menu__item"
                  role="menuitem"
                  onClick={() => {
                    onOpenGrimoire()
                    closeMenu()
                  }}
                >
                  <span className="corner-menu__icon">📖</span>
                  Grimoire
                </button>
              ) : null}

              {onOpenRules ? (
                <button
                  type="button"
                  data-testid="menu-open-rules"
                  className="corner-menu__item"
                  role="menuitem"
                  onClick={() => {
                    onOpenRules()
                    closeMenu()
                  }}
                >
                  <span className="corner-menu__icon">📜</span>
                  Règles &amp; barème
                </button>
              ) : null}

              {onOpenLog ? (
                <button
                  type="button"
                  data-testid="menu-open-log"
                  className="corner-menu__item"
                  role="menuitem"
                  onClick={() => {
                    onOpenLog()
                    closeMenu()
                  }}
                >
                  <span className="corner-menu__icon">🗒️</span>
                  Journal
                </button>
              ) : null}

              {onToggleMute ? (
                <button
                  type="button"
                  data-testid="menu-toggle-mute"
                  className="corner-menu__item"
                  role="menuitem"
                  onClick={onToggleMute}
                >
                  <span className="corner-menu__icon">{isMuted ? '🔇' : '🔊'}</span>
                  {isMuted ? 'Activer le son' : 'Couper le son'}
                </button>
              ) : null}

              {onSetDiceMode ? (
                <>
                  <div className="corner-menu__sep" />
                  {DICE_CHOICES.map((choice) => (
                    <button
                      key={choice.value}
                      type="button"
                      className="corner-menu__item"
                      role="menuitemradio"
                      aria-checked={diceMode === choice.value}
                      disabled={diceChoiceLocked || diceTurnInProgress}
                      onClick={() => {
                        if (diceMode !== choice.value) onSetDiceMode(choice.value)
                        closeMenu()
                      }}
                    >
                      <span className="corner-menu__icon">
                        {diceMode === choice.value ? '✓' : ''}
                      </span>
                      {choice.label}
                    </button>
                  ))}
                  {hasDiceCarry ? (
                    <p className="corner-menu__note">
                      Passer aux dés physiques abandonne la reprise proposée.
                    </p>
                  ) : null}
                  {diceTurnInProgress ? (
                    <p className="corner-menu__note">
                      Choix des dés bloqué pendant le tour. Annulation possible uniquement pour la
                      dernière carte, avant toute relance.
                    </p>
                  ) : null}
                </>
              ) : null}

              <div className="corner-menu__sep" />
              <button
                type="button"
                className="corner-menu__item corner-menu__item--danger"
                role="menuitem"
                onClick={handleResetClick}
              >
                <span className="corner-menu__icon">✗</span>
                Recommencer la partie
              </button>
            </>
          ) : (
            <div className="corner-menu__confirm">
              <p className="corner-menu__confirm-title">Recommencer la partie ?</p>
              <div className="corner-menu__confirm-actions">
                <button type="button" className="btn btn--danger" onClick={handleResetConfirm}>
                  Confirmer
                </button>
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => setIsConfirmingReset(false)}
                >
                  Annuler
                </button>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </div>
  )
}
