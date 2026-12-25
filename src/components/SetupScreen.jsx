import { useRef, useState } from 'react'
import { buildStartOptions } from '../game/gameSetup.js'
import { loadLastPlayers, loadLastSetup, saveLastPlayers } from '../storage/storage.js'

const MIN_PLAYERS = 2

export const ANDROID_APK_URL =
  'https://github.com/doubleface/centmille/releases/latest/download/centmille.apk'

export const isStandaloneApp = () =>
  document.referrer.startsWith('android-app://') ||
  window.navigator.standalone === true ||
  Boolean(window.matchMedia?.('(display-mode: standalone)').matches)

const buildInitialPlayers = () => {
  const saved = loadLastPlayers()
  const names = saved ?? ['Joueur 1', 'Joueur 2']
  return names.map((name, index) => ({ id: index + 1, name }))
}

export const SetupScreen = ({
  onStart,
  preloadStatus = null,
  onOpenGrimoire = null,
  onOpenRules = null,
  rng = Math.random,
}) => {
  const [players, setPlayers] = useState(buildInitialPlayers)
  const nextPlayerIdRef = useRef(players.length + 1)
  const [lastSetup] = useState(loadLastSetup)
  const [mode, setMode] = useState(lastSetup.mode ?? 'quick-10k')
  const [redZoneEnabled, setRedZoneEnabled] = useState(lastSetup.redZoneEnabled ?? true)
  const [shopEnabled, setShopEnabled] = useState(lastSetup.shopEnabled ?? true)
  const [escalationEnabled, setEscalationEnabled] = useState(lastSetup.escalationEnabled ?? true)
  const [allowOvershootWin, setAllowOvershootWin] = useState(lastSetup.allowOvershootWin ?? false)
  const [diceMode, setDiceMode] = useState(lastSetup.diceMode ?? 'physical')

  const handlePlayerChange = (index, value) => {
    setPlayers((previous) =>
      previous.map((player, itemIndex) =>
        itemIndex === index ? { ...player, name: value } : player
      )
    )
  }

  const handleAddPlayer = () => {
    const id = nextPlayerIdRef.current
    nextPlayerIdRef.current += 1
    setPlayers((previous) => {
      const existing = new Set(previous.map((player) => player.name.trim().toLowerCase()))
      let nextNumber = previous.length + 1
      while (existing.has(`joueur ${nextNumber}`)) {
        nextNumber += 1
      }
      return [...previous, { id, name: `Joueur ${nextNumber}` }]
    })
  }

  const handleShufflePlayers = () => {
    setPlayers((previous) => {
      const shuffled = [...previous]
      for (let i = shuffled.length - 1; i > 0; i -= 1) {
        const j = Math.floor(rng() * (i + 1))
        ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
      }
      return shuffled
    })
  }

  const handleRemovePlayer = (index) => {
    setPlayers((previous) => previous.filter((_, itemIndex) => itemIndex !== index))
  }

  const trimmedPlayers = players.map((player) => player.name.trim()).filter(Boolean)
  const normalizedPlayers = trimmedPlayers.map((name) => name.toLowerCase())
  const hasDuplicateNames = new Set(normalizedPlayers).size !== normalizedPlayers.length
  const canStart = trimmedPlayers.length >= MIN_PLAYERS && !hasDuplicateNames

  const handleSubmit = (event) => {
    event.preventDefault()
    if (canStart) {
      saveLastPlayers(trimmedPlayers)
      const options = buildStartOptions({
        mode,
        diceMode,
        redZoneEnabled,
        shopEnabled,
        escalationEnabled,
        allowOvershootWin,
      })
      if (options) {
        onStart(trimmedPlayers, options)
      } else {
        onStart(trimmedPlayers)
      }
    }
  }

  return (
    <section className="sheet-screen">
      <h1 className="sheet-screen__title">Nouvelle partie</h1>
      <form onSubmit={handleSubmit}>
        <div className="mode-selector">
          <button
            type="button"
            data-testid="mode-quick-10k"
            className={`mode-card ${mode === 'quick-10k' ? 'mode-card--active' : ''}`}
            onClick={() => setMode('quick-10k')}
          >
            <span className="mode-card__title">⚡ Partie rapide (10 000)</span>
            <span className="mode-card__desc">Règles classiques, sans bonus</span>
          </button>
          <button
            type="button"
            data-testid="mode-dix-mille-bonus"
            className={`mode-card ${mode === 'dix-mille-bonus' ? 'mode-card--active' : ''}`}
            onClick={() => setMode('dix-mille-bonus')}
          >
            <span className="mode-card__title">🎁 Dix Mille Bonus (10 000)</span>
            <span className="mode-card__desc">Avant-goût : cartes, nombres magiques et succès</span>
          </button>
          <button
            type="button"
            data-testid="mode-cent-mille"
            className={`mode-card ${mode === 'cent-mille' ? 'mode-card--active' : ''}`}
            onClick={() => setMode('cent-mille')}
          >
            <span className="mode-card__title">👑 Cent Mille (100 000)</span>
            <span className="mode-card__desc">
              Soirée complète, cartes jokers, événements & surprises
            </span>
          </button>
        </div>

        {mode === 'cent-mille' && (
          <div className="mode-options">
            <label className="mode-option">
              <input
                type="checkbox"
                data-testid="toggle-escalation"
                checked={escalationEnabled}
                onChange={(event) => setEscalationEnabled(event.target.checked)}
              />
              <span>⚡ Rythme Escalade (×1→×8, paliers sécurisés, événements /5 tours)</span>
            </label>
            <label className="mode-option">
              <input
                type="checkbox"
                data-testid="toggle-allow-overshoot"
                checked={allowOvershootWin}
                onChange={(event) => setAllowOvershootWin(event.target.checked)}
              />
              <span>🏁 Victoire dès ≥ 100 000 (dépassement autorisé)</span>
            </label>
            <label className="mode-option">
              <input
                type="checkbox"
                data-testid="toggle-red-zone"
                checked={redZoneEnabled}
                onChange={(event) => setRedZoneEnabled(event.target.checked)}
              />
              <span>🚨 Zone rouge (à partir de 90 000 pts)</span>
            </label>
            <label className="mode-option">
              <input
                type="checkbox"
                data-testid="toggle-shop"
                checked={shopEnabled}
                onChange={(event) => setShopEnabled(event.target.checked)}
              />
              <span>🛒 Boutique aux paliers (20k, 40k, 60k, 80k)</span>
            </label>
          </div>
        )}

        <fieldset className="dice-mode">
          <legend>Dés de la partie</legend>
          <label>
            <input
              type="radio"
              name="dice-mode"
              value="physical"
              checked={diceMode === 'physical'}
              onChange={() => setDiceMode('physical')}
            />
            Physiques
          </label>
          <label>
            <input
              type="radio"
              name="dice-mode"
              value="virtual"
              checked={diceMode === 'virtual'}
              onChange={() => setDiceMode('virtual')}
            />
            Virtuels
          </label>
        </fieldset>
        {players.map((player, index) => (
          <div key={player.id} className="field">
            <label className="field__label" htmlFor={`player-input-${index}`}>
              Joueur {index + 1}
            </label>
            <input
              className="field__input"
              id={`player-input-${index}`}
              name={`player-${index}`}
              value={player.name}
              onFocus={(event) => event.target.select()}
              onChange={(event) => handlePlayerChange(index, event.target.value)}
            />
            {players.length > MIN_PLAYERS ? (
              <button
                type="button"
                className="field__remove"
                aria-label={`Supprimer joueur ${index + 1}`}
                onClick={() => handleRemovePlayer(index)}
              >
                ✗
              </button>
            ) : null}
          </div>
        ))}
        {hasDuplicateNames ? (
          <p className="turn__error" role="alert" data-testid="duplicate-players-error">
            Les noms des joueurs doivent être différents.
          </p>
        ) : null}
        <div className="btn-row">
          <button type="button" className="btn btn--ghost" onClick={handleAddPlayer}>
            + Ajouter un joueur
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            data-testid="shuffle-players-btn"
            onClick={handleShufflePlayers}
          >
            🎲 Mélanger l’ordre
          </button>
          <button type="submit" className="btn btn--primary" disabled={!canStart}>
            Commencer la partie
          </button>
        </div>
      </form>
      {onOpenGrimoire || onOpenRules ? (
        <div className="setup-utilities">
          {onOpenGrimoire ? (
            <button
              type="button"
              className="btn btn--ghost"
              data-testid="setup-open-grimoire"
              onClick={onOpenGrimoire}
            >
              📖 Grimoire
            </button>
          ) : null}
          {onOpenRules ? (
            <>
              <button
                type="button"
                className="btn btn--ghost rules-present-btn"
                data-testid="setup-present-rules"
                onClick={() =>
                  onOpenRules({
                    mode,
                    escalationEnabled,
                    allowOvershootWin,
                    redZoneEnabled,
                    shopEnabled,
                    view: 'slides',
                  })
                }
              >
                🎬 Présenter les règles
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                data-testid="setup-open-rules"
                onClick={() =>
                  onOpenRules({
                    mode,
                    escalationEnabled,
                    allowOvershootWin,
                    redZoneEnabled,
                    shopEnabled,
                    view: 'summary',
                  })
                }
              >
                📜 Règles &amp; barème
              </button>
            </>
          ) : null}
        </div>
      ) : null}
      {preloadStatus && preloadStatus.total > 0 ? (
        <div
          className={`offline-status ${preloadStatus.done ? 'offline-status--done' : ''}`}
          data-testid="offline-preload-status"
        >
          {preloadStatus.done
            ? `✅ Prêt hors-ligne (${preloadStatus.loaded} / ${preloadStatus.total} illustrations en cache)`
            : `📥 Mise en cache hors-ligne : ${preloadStatus.processed} / ${preloadStatus.total} cartes…`}
        </div>
      ) : null}
      {!isStandaloneApp() ? (
        <div className="apk-download">
          <a
            href={ANDROID_APK_URL}
            download="centmille.apk"
            rel="noopener noreferrer"
            className="apk-download__link"
            data-testid="apk-download-link"
          >
            🤖 Télécharger l’application Android (.apk)
          </a>
        </div>
      ) : null}
    </section>
  )
}
