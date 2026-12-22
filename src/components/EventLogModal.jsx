import { buildFullLogEntries } from '../game/eventFeed.js'
import { useModalA11y } from '../hooks/useModalA11y.js'

export function EventLogModal({ isOpen = false, events = [], onClose }) {
  const dialogRef = useModalA11y({ isOpen, onClose })
  if (!isOpen) return null

  const entries = buildFullLogEntries(events)

  return (
    <div className="modal-overlay" data-testid="event-log-modal">
      <div
        ref={dialogRef}
        className="grimoire-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Journal de partie"
        tabIndex={-1}
      >
        <div className="grimoire-modal__header">
          <h2 className="grimoire-modal__title">🗒️ Journal de partie</h2>
          <button
            type="button"
            className="grimoire-modal__close"
            data-testid="event-log-close"
            onClick={onClose}
            aria-label="Fermer le journal"
          >
            ✕
          </button>
        </div>

        <div className="grimoire-modal__body">
          {entries.length === 0 ? (
            <p className="event-log-list__empty" data-testid="event-log-empty">
              Aucun événement enregistré pour le moment.
            </p>
          ) : (
            <ul className="event-log-list" data-testid="event-log-list">
              {entries.map((entry) => (
                <li key={entry.id} className="event-log-list__item">
                  {entry.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
