// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PlayerColumn } from './PlayerColumn.jsx'

afterEach(() => {
  cleanup()
})

describe('PlayerColumn', () => {
  it('renders bust marks and downgrade style on the latest score row', () => {
    render(
      <PlayerColumn
        name="Alice"
        rows={[{ label: '500', variant: 'normal', isDowngraded: true, bustCount: 2 }]}
      />
    )

    const scoreRow = screen.getByText('500').closest('.score-row')
    expect(scoreRow?.className).toContain('downgrade')
    expect(screen.getByText('✗✗')).toBeTruthy()
  })

  it('highlights the column when player is current collision target', () => {
    const { container } = render(
      <PlayerColumn name="Alice" rows={[{ label: '500' }]} isCollisionTarget />
    )

    expect(container.querySelector('.player-column')?.className).toContain(
      'player-column--collision-target'
    )
  })

  it('renders badges when provided', () => {
    const badges = [
      { id: 'crown', icon: '👑', title: 'Porteur de la Couronne' },
      { id: 'frozen', icon: '🧊', title: 'Gelé' },
    ]

    render(<PlayerColumn name="Alice" rows={[{ label: '1000' }]} badges={badges} />)

    const badgesContainer = screen.getByTestId('badges-Alice')
    expect(badgesContainer).toBeTruthy()
    expect(badgesContainer.children).toHaveLength(2)

    const crownBadge = screen.getByTitle('Porteur de la Couronne')
    expect(crownBadge.textContent).toBe('👑')
  })

  it('auto-scrolls when shouldAutoScroll is true and parent scroller is present', () => {
    const scrollToMock = vi.fn()
    const parent = document.createElement('div')
    parent.scrollTo = scrollToMock
    document.body.appendChild(parent)

    render(<PlayerColumn name="Bob" rows={[{ label: '—' }]} shouldAutoScroll={true} />, {
      container: parent,
    })

    expect(scrollToMock).toHaveBeenCalled()
    document.body.removeChild(parent)
  })

  it('renders progress bar with tier ticks, red zone tick and remaining points', () => {
    const { rerender } = render(
      <PlayerColumn
        name="Alice"
        rows={[{ label: '2500' }]}
        score={2500}
        targetScore={10000}
        tiers={[5000]}
        redZoneThreshold={9000}
      />
    )

    const progress = screen.getByTestId('progress-Alice')
    expect(progress.textContent).toContain('Reste')
    expect(progress.textContent).toContain('Palier 5k')

    rerender(
      <PlayerColumn
        name="Alice"
        rows={[{ label: '10000' }]}
        score={10000}
        targetScore={10000}
        tiers={[5000]}
        redZoneThreshold={9000}
      />
    )
    expect(screen.getByTestId('progress-Alice').textContent).toContain('Objectif atteint')
  })
})
