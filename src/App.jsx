import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { EventLogModal } from './components/EventLogModal.jsx'
import { GameScreen } from './components/GameScreen.jsx'
import { GrimoireModal } from './components/GrimoireModal.jsx'
import { RevealModal } from './components/RevealModal.jsx'
import { RulesModal } from './components/RulesModal.jsx'
import { SetupScreen } from './components/SetupScreen.jsx'
import { WinnerBanner } from './components/WinnerBanner.jsx'
import { CARDS } from './game/cardsCatalog.js'
import { formatGameError } from './game/errorMessages.js'
import { buildFeedEntries } from './game/eventFeed.js'
import { resolveGameMode } from './game/GameMode.js'
import { buildStartOptions, readGameSetup } from './game/gameSetup.js'
import { useGame } from './hooks/useGame.js'
import { getPendingUpdate, subscribeUpdate } from './pwa/updateStore.js'
import soundPlayer, { playSound } from './sound/soundPlayer.js'
import { saveLastSetup } from './storage/storage.js'

export const preloadCardImages = (cards = CARDS, onProgress = null) => {
  if (typeof window === 'undefined' || typeof window.Image !== 'function') return

  const urls = cards.map((card) => card.image).filter(Boolean)
  const total = urls.length
  let index = 0
  let loaded = 0
  let processed = 0

  onProgress?.({ loaded: 0, processed: 0, total, done: total === 0 })

  const loadNext = () => {
    if (index >= total) return
    const img = new window.Image()
    const currentUrl = urls[index]
    index += 1
    img.onload = () => {
      loaded += 1
      processed += 1
      onProgress?.({ loaded, processed, total, done: processed >= total })
      loadNext()
    }
    img.onerror = () => {
      processed += 1
      onProgress?.({ loaded, processed, total, done: processed >= total })
      loadNext()
    }
    img.src = currentUrl
  }

  loadNext()
}

export const REVEALABLE_EVENT_TYPES = [
  'card-drawn',
  'card-played',
  'boomerang',
  'magic-number',
  'table-event',
  'achievement',
  'consolation',
  'bounty-claimed',
  'crown-changed',
  'red-zone',
  'bomb-exploded',
  'pandora-curse',
  'escalation-changed',
]

export const buildRevealQueue = (actionEvents) => {
  if (!Array.isArray(actionEvents)) return []
  return actionEvents.filter((event) => REVEALABLE_EVENT_TYPES.includes(event.type))
}

const crossOutRowsAbove = (rows, score) => {
  for (const [index, row] of rows.entries()) {
    if (!row.isDowngraded && Number(row.label) > score) {
      rows[index] = { ...row, isDowngraded: true, bustCount: 0 }
    }
  }
}

const restoreRowsBelow = (rows, score, rowsBeforeBomb) => {
  for (const [index, row] of rowsBeforeBomb.entries()) {
    if (!row.isDowngraded && Number(row.label) < score) rows[index] = row
  }
}

export const buildRowsByPlayer = (snapshot) => {
  if (!snapshot) return {}

  const rowsByPlayer = Object.fromEntries(snapshot.players.map((player) => [player.name, []]))
  // The bomb explodes after the turn's other falls. A card then played against one of those falls
  // gives back scores the bomb had crossed out, so its lines are kept until the next turn.
  let rowsBeforeBomb = {}

  for (const event of snapshot.events) {
    const rows = rowsByPlayer[event.player] ?? []

    if (event.type === 'score' || event.type === 'bust') rowsBeforeBomb = {}

    if (event.type === 'score') {
      rows.push({
        label: String(event.cumulative),
        variant: 'normal',
        isDowngraded: false,
        bustCount: 0,
      })
    }

    if (event.type === 'bust') {
      if (rows.length === 0) {
        rows.push({ label: '—', variant: 'normal', isDowngraded: false, bustCount: 1 })
      } else {
        const lastRow = rows[rows.length - 1]
        rows[rows.length - 1] = { ...lastRow, bustCount: (lastRow.bustCount ?? 0) + 1 }
      }
    }

    if (event.type === 'downgrade') {
      if (rows.length > 0) {
        rows[rows.length - 1] = {
          ...rows[rows.length - 1],
          isDowngraded: true,
          bustCount: 0,
        }
      }
    }

    if (event.type === 'bomb-exploded') {
      rowsBeforeBomb = { [event.player]: [...rows] }
      crossOutRowsAbove(rows, event.to)
    }

    if (event.type === 'shield-used' || event.type === 'parachute-used') {
      const score = event.restoredScore ?? event.score
      restoreRowsBelow(rows, score, rowsBeforeBomb[event.player] ?? [])
      // Restoring again on a second card would leave a score uncrossed twice: a parachute may
      // have written it on a new line since.
      rowsBeforeBomb[event.player] = []
    }

    if (event.type === 'shield-used') {
      // After two falls in one turn, the score given back is not always the last line.
      const restored = rows.findLastIndex((row) => Number(row.label) === event.restoredScore)
      if (restored !== -1) {
        rows[restored] = { ...rows[restored], isDowngraded: false }
      }
    }

    if (event.type === 'parachute-used') {
      rows.push({
        label: String(event.score),
        variant: 'normal',
        isDowngraded: false,
        bustCount: 0,
      })
    }

    if (
      event.type === 'busts-cleared' ||
      (event.type === 'card-played' && event.cardId === 'effaceur')
    ) {
      if (rows.length > 0) {
        rows[rows.length - 1] = {
          ...rows[rows.length - 1],
          bustCount: 0,
        }
      }
    }

    rowsByPlayer[event.player] = rows
  }

  if (Array.isArray(snapshot.players)) {
    for (const player of snapshot.players) {
      const rows = rowsByPlayer[player.name] ?? []

      if (typeof player.score === 'number' && player.score > 0) {
        const lastActive = rows.findLast((r) => !r.isDowngraded && r.label !== '—')

        if (!lastActive || Number(lastActive.label) !== player.score) {
          for (let i = 0; i < rows.length; i++) {
            if (!rows[i].isDowngraded && rows[i].label !== '—') {
              rows[i] = { ...rows[i], isDowngraded: true, bustCount: 0 }
            }
          }
          rows.push({
            label: String(player.score),
            variant: 'normal',
            isDowngraded: false,
            bustCount: player.failedTurnsInRow ?? 0,
          })
        }
      }

      if (typeof player.failedTurnsInRow === 'number' && rows.length > 0) {
        rows[rows.length - 1] = {
          ...rows[rows.length - 1],
          bustCount: player.failedTurnsInRow,
        }
      }

      rowsByPlayer[player.name] = rows
    }
  }

  return rowsByPlayer
}

export const buildCollisionReviewQueue = (actionEvents) => {
  if (!Array.isArray(actionEvents)) return []

  return actionEvents
    .filter((event) => event.type === 'downgrade' && event.from !== event.to)
    .map((event) => ({ player: event.player, from: event.from, to: event.to }))
}

const playEventSound = (event) => {
  if (!event?.soundId) return
  playSound(event.soundId, {
    withCardFlip: event.type === 'card-drawn' || event.type === 'card-played',
  })
}

export const playDowngradeSound = () => playSound('downgrade')

export const App = () => {
  const [errorMessage, setErrorMessage] = useState(null)
  const [collisionReviewQueue, setCollisionReviewQueue] = useState([])
  const [collisionReviewIndex, setCollisionReviewIndex] = useState(0)
  const [revealQueue, setRevealQueue] = useState([])
  const [isGrimoireOpen, setIsGrimoireOpen] = useState(false)
  const [rulesModalState, setRulesModalState] = useState({
    open: false,
    view: 'summary',
    previewOptions: null,
  })
  const [isLogOpen, setIsLogOpen] = useState(false)
  const [recentFeed, setRecentFeed] = useState([])
  const swUpdate = useSyncExternalStore(subscribeUpdate, getPendingUpdate)
  // Kept in memory only: the banner returns at the next opening while the update still waits.
  const [dismissedUpdate, setDismissedUpdate] = useState(null)
  const [isMuted, setIsMuted] = useState(() => soundPlayer.isMuted())
  const [preloadStatus, setPreloadStatus] = useState(() => ({
    loaded: 0,
    processed: 0,
    total: CARDS.length,
    done: false,
  }))

  useEffect(() => {
    const timer = setTimeout(preloadCardImages, 500, CARDS, setPreloadStatus)
    return () => clearTimeout(timer)
  }, [])

  const {
    snapshot,
    grimoireIds,
    startGame,
    recordTurn,
    recordBust,
    undoLastEvent,
    resetGame,
    resetGrimoire,
    playCard,
    resolvePendingInteraction,
    setDiceMode,
    rollDice,
    finishDiceTurn,
  } = useGame()

  const displayedDiscoveredIds = useMemo(
    () =>
      Array.isArray(grimoireIds)
        ? [...new Set([...grimoireIds, ...(snapshot?.discoveredIds ?? [])])]
        : (snapshot?.discoveredIds ?? []),
    [grimoireIds, snapshot?.discoveredIds]
  )

  // Read from the game itself, so a dice switch from the corner menu is remembered too.
  useEffect(() => {
    if (snapshot) saveLastSetup(readGameSetup(snapshot))
  }, [snapshot])

  const players = snapshot ? snapshot.players.map((player) => player.name) : []
  const hasGame = players.length >= 2

  const rowsByPlayer = useMemo(() => buildRowsByPlayer(snapshot), [snapshot])
  const currentPlayer = snapshot ? snapshot.players[snapshot.currentPlayerIndex] : null
  const winner =
    snapshot?.winnerIndex === null ? null : snapshot?.players[snapshot.winnerIndex]?.name
  const previousWinnerRef = useRef(winner)
  useEffect(() => {
    if (!previousWinnerRef.current && winner) {
      playSound('victory')
    }
    previousWinnerRef.current = winner
  }, [winner])

  const mode = snapshot?.mode ?? 'quick-10k'
  const modeConfig = resolveGameMode(typeof snapshot?.mode === 'object' ? snapshot.mode : { mode })
  const defaultRedZoneThreshold = modeConfig.redZoneThreshold ?? 90000

  const processActionEvents = (actionEvents, { queueCollisions = true } = {}) => {
    if (!Array.isArray(actionEvents)) return

    const collisionQueue = buildCollisionReviewQueue(actionEvents)
    if (collisionQueue.length > 0) {
      playDowngradeSound()
    }
    if (queueCollisions) {
      setCollisionReviewQueue(collisionQueue)
      setCollisionReviewIndex(0)
    }

    const feedEntries = buildFeedEntries(actionEvents)
    setRecentFeed(feedEntries)

    const revealEvents = buildRevealQueue(actionEvents)
    if (revealEvents.length > 0) {
      if (revealQueue.length === 0) {
        playEventSound(revealEvents[0])
      }
      setRevealQueue((queue) => [...queue, ...revealEvents])
    } else {
      const firstSoundEvent = actionEvents.find((event) => event?.soundId)
      if (firstSoundEvent) {
        playEventSound(firstSoundEvent)
      }
    }
  }

  const handleStart = (playerNames, options) => {
    if (options !== undefined) {
      startGame(playerNames, options)
    } else {
      startGame(playerNames)
    }
    setCollisionReviewQueue([])
    setCollisionReviewIndex(0)
    setRevealQueue([])
    setRecentFeed([])
    setErrorMessage(null)
  }

  const handleReplay = () => {
    if (!snapshot) return
    const replayPlayers = snapshot.players.map((player) => player.name)
    handleStart(replayPlayers, buildStartOptions(readGameSetup(snapshot)))
  }

  const handleRecordTurn = (turnScore, turnOptions) => {
    try {
      const actionEvents =
        turnOptions !== undefined ? recordTurn(turnScore, turnOptions) : recordTurn(turnScore)
      processActionEvents(actionEvents)
      setErrorMessage(null)
    } catch (error) {
      setErrorMessage(formatGameError(error.message))
    }
  }

  const handleRecordBust = (bustOptions) => {
    try {
      if (collisionReviewQueue.length > 0) return
      const actionEvents = bustOptions !== undefined ? recordBust(bustOptions) : recordBust()
      processActionEvents(actionEvents, { queueCollisions: false })
      setErrorMessage(null)
    } catch (error) {
      setErrorMessage(formatGameError(error.message))
    }
  }

  const handlePlayCard = (cardId, payload) => {
    try {
      if (typeof playCard !== 'function') return
      const actionEvents = playCard(cardId, payload)
      processActionEvents(actionEvents)
      setErrorMessage(null)
    } catch (error) {
      setErrorMessage(formatGameError(error.message))
    }
  }

  const handleResolveInteraction = (choice) => {
    try {
      if (typeof resolvePendingInteraction !== 'function') return
      const actionEvents = resolvePendingInteraction(choice)
      processActionEvents(actionEvents)
      setErrorMessage(null)
    } catch (error) {
      setErrorMessage(formatGameError(error.message))
    }
  }

  const handleDiceAction = (action) => {
    try {
      if (
        collisionReviewQueue.length > 0 ||
        revealQueue.length > 0 ||
        snapshot?.pendingInteraction ||
        winner
      )
        return
      const actionEvents = action()
      processActionEvents(actionEvents)
      setErrorMessage(null)
    } catch (error) {
      setErrorMessage(formatGameError(error.message))
    }
  }

  const handleToggleMute = () => {
    const nextMuted = soundPlayer.toggleMuted()
    setIsMuted(nextMuted)
  }

  const handleUndo = () => {
    try {
      if (collisionReviewQueue.length > 0) return
      undoLastEvent()
      setRecentFeed([])
      setErrorMessage(null)
    } catch (error) {
      setErrorMessage(formatGameError(error.message))
    }
  }

  const handleResetGame = () => {
    try {
      resetGame()
      setCollisionReviewQueue([])
      setCollisionReviewIndex(0)
      setRevealQueue([])
      setRecentFeed([])
      setIsGrimoireOpen(false)
      closeRulesModal()
      setIsLogOpen(false)
      setErrorMessage(null)
    } catch (error) {
      setErrorMessage(formatGameError(error.message))
    }
  }

  const activeCollisionReview =
    collisionReviewQueue.length > 0
      ? {
          activePlayer: collisionReviewQueue[collisionReviewIndex]?.player,
          from: collisionReviewQueue[collisionReviewIndex]?.from,
          to: collisionReviewQueue[collisionReviewIndex]?.to,
          isLast: collisionReviewIndex >= collisionReviewQueue.length - 1,
        }
      : null

  const handleNextCollision = () => {
    if (collisionReviewQueue.length === 0) return

    if (collisionReviewIndex >= collisionReviewQueue.length - 1) {
      setCollisionReviewQueue([])
      setCollisionReviewIndex(0)
      return
    }

    setCollisionReviewIndex((value) => value + 1)
    playDowngradeSound()
  }

  const handleDismissReveal = () => {
    const nextEvent = revealQueue[1] ?? null
    if (nextEvent) {
      playEventSound(nextEvent)
    }
    setRevealQueue((q) => q.slice(1))
  }

  const openRulesModal = (options = {}) => {
    setRulesModalState({
      open: true,
      view: options?.view === 'slides' ? 'slides' : 'summary',
      previewOptions: options?.mode
        ? {
            mode: options.mode,
            escalationEnabled: Boolean(options.escalationEnabled),
            allowOvershootWin: Boolean(options.allowOvershootWin),
            redZoneEnabled: options.redZoneEnabled,
            shopEnabled: options.shopEnabled,
          }
        : null,
    })
  }

  const closeRulesModal = () => {
    setRulesModalState((previous) => ({ ...previous, open: false }))
  }

  return (
    <main>
      {swUpdate && swUpdate !== dismissedUpdate ? (
        <div className="pwa-update-banner" data-testid="pwa-update-banner" role="status">
          <span>✨ Nouvelle version disponible.</span>
          <div className="pwa-update-banner__actions">
            <button
              type="button"
              className="btn btn--primary"
              data-testid="pwa-update-reload"
              onClick={() => swUpdate()}
            >
              Recharger
            </button>
            <button
              type="button"
              className="event-feed-banner__close"
              data-testid="pwa-update-dismiss"
              aria-label="Fermer la bannière de mise à jour"
              onClick={() => setDismissedUpdate(() => swUpdate)}
            >
              ✕
            </button>
          </div>
        </div>
      ) : null}
      {!hasGame ? (
        <SetupScreen
          onStart={handleStart}
          preloadStatus={preloadStatus}
          onOpenGrimoire={() => setIsGrimoireOpen(true)}
          onOpenRules={openRulesModal}
        />
      ) : (
        <GameScreen
          players={players}
          rowsByPlayer={rowsByPlayer}
          currentPlayer={currentPlayer}
          winner={winner}
          winnerBanner={
            <WinnerBanner
              winner={winner}
              players={snapshot?.players ?? []}
              events={snapshot?.events ?? []}
              onReplay={handleReplay}
              onNewGame={handleResetGame}
            />
          }
          onRecordTurn={handleRecordTurn}
          onRecordBust={handleRecordBust}
          onUndo={handleUndo}
          onResetGame={handleResetGame}
          errorMessage={errorMessage}
          collisionReview={activeCollisionReview}
          onNextCollision={handleNextCollision}
          mode={mode}
          modeConfig={modeConfig}
          playerStates={snapshot?.players ?? []}
          currentPlayerIndex={snapshot?.currentPlayerIndex ?? 0}
          activeTableEvent={snapshot?.activeTableEvent ?? null}
          crownHolderIndex={snapshot?.crownHolderIndex ?? null}
          bombState={snapshot?.bombState ?? null}
          redZoneEnabled={Boolean(snapshot?.redZoneEnabled)}
          redZoneThreshold={snapshot?.redZoneThreshold ?? defaultRedZoneThreshold}
          escalationEnabled={Boolean(snapshot?.escalationEnabled)}
          allowOvershootWin={Boolean(snapshot?.allowOvershootWin)}
          tableMultiplier={snapshot?.tableMultiplier ?? 1}
          activeTurnModifiers={snapshot?.activeTurnModifiers ?? {}}
          lastTurnWasBust={Boolean(snapshot?.lastTurnWasBust)}
          lastPlayedCardId={snapshot?.lastPlayedCardId ?? null}
          onPlayCard={handlePlayCard}
          onOpenGrimoire={() => setIsGrimoireOpen(true)}
          onOpenRules={() => openRulesModal({ view: 'summary' })}
          onOpenLog={() => setIsLogOpen(true)}
          recentFeed={recentFeed}
          onDismissFeed={() => setRecentFeed([])}
          isMuted={isMuted}
          onToggleMute={handleToggleMute}
          diceMode={snapshot?.diceMode ?? 'physical'}
          diceTurn={snapshot?.diceTurn ?? null}
          diceCarry={snapshot?.diceCarry ?? null}
          canUndoDiceCard={Boolean(snapshot?.canUndoDiceCard)}
          openingScore={snapshot?.openingScore ?? 500}
          targetScore={snapshot?.targetScore ?? 10000}
          onSetDiceMode={setDiceMode ? (value) => handleDiceAction(() => setDiceMode(value)) : null}
          onRollDice={(options) =>
            handleDiceAction(() => {
              const events = rollDice(options)
              playSound('dice-roll')
              return events
            })
          }
          onFinishDiceTurn={(turnOptions) => handleDiceAction(() => finishDiceTurn(turnOptions))}
          diceLocked={Boolean(
            winner ||
              revealQueue.length > 0 ||
              snapshot?.pendingInteraction ||
              isGrimoireOpen ||
              rulesModalState.open ||
              isLogOpen
          )}
        />
      )}
      <RevealModal
        revealEvent={revealQueue[0] ?? null}
        pendingInteraction={
          revealQueue.length === 0 ? (snapshot?.pendingInteraction ?? null) : null
        }
        players={snapshot?.players ?? []}
        onDismissReveal={handleDismissReveal}
        onResolveInteraction={handleResolveInteraction}
        mode={mode}
        modeConfig={modeConfig}
      />
      <GrimoireModal
        isOpen={isGrimoireOpen}
        discoveredIds={displayedDiscoveredIds}
        onClose={() => setIsGrimoireOpen(false)}
        onResetGrimoire={resetGrimoire ?? null}
        mode={hasGame ? mode : 'cent-mille'}
        modeConfig={hasGame ? modeConfig : null}
      />
      <RulesModal
        isOpen={rulesModalState.open}
        initialView={rulesModalState.view}
        onClose={closeRulesModal}
        mode={hasGame ? mode : (rulesModalState.previewOptions?.mode ?? 'quick-10k')}
        escalationEnabled={
          hasGame
            ? Boolean(snapshot?.escalationEnabled)
            : Boolean(rulesModalState.previewOptions?.escalationEnabled)
        }
        allowOvershootWin={
          hasGame
            ? Boolean(snapshot?.allowOvershootWin)
            : Boolean(rulesModalState.previewOptions?.allowOvershootWin)
        }
        redZoneEnabled={
          hasGame ? snapshot?.redZoneEnabled : rulesModalState.previewOptions?.redZoneEnabled
        }
        shopEnabled={
          hasGame ? snapshot?.modeConfig?.shopEnabled : rulesModalState.previewOptions?.shopEnabled
        }
      />
      <EventLogModal
        isOpen={isLogOpen}
        events={snapshot?.events ?? []}
        onClose={() => setIsLogOpen(false)}
      />
    </main>
  )
}
