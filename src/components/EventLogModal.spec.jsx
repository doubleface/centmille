// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EventLogModal } from './EventLogModal.jsx'

afterEach(() => {
  cleanup()
})

describe('EventLogModal', () => {
  it('renders nothing when closed', () => {
    const { container } = render(<EventLogModal isOpen={false} events={[]} onClose={vi.fn()} />)
    expect(container.firstChild).toBeNull()
  })

  it('shows empty state when no events exist', () => {
    const onClose = vi.fn()
    render(<EventLogModal isOpen={true} events={[]} onClose={onClose} />)

    expect(screen.getByTestId('event-log-empty')).toBeTruthy()
    fireEvent.click(screen.getByTestId('event-log-close'))
    expect(onClose).toHaveBeenCalledTimes(1)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('displays formatted events from most recent to oldest', () => {
    render(
      <EventLogModal
        isOpen={true}
        events={[
          { type: 'score', player: 'Alice', turnScore: 500, cumulative: 500 },
          { type: 'tax-paid', from: 'Alice', to: 'Bob', amount: 200 },
        ]}
        onClose={vi.fn()}
      />
    )

    const items = screen.getByTestId('event-log-list').querySelectorAll('li')
    expect(items).toHaveLength(2)
    expect(items[0].textContent).toContain('taxe')
    expect(items[1].textContent).toContain('Alice valide +500 pts')
  })
})
