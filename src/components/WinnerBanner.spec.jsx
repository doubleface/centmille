// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WinnerBanner } from './WinnerBanner.jsx'

afterEach(() => {
  cleanup()
})

describe('WinnerBanner', () => {
  it('renders nothing when there is no winner', () => {
    const { container } = render(<WinnerBanner winner={null} />)
    expect(container.firstChild).toBeNull()
  })

  it('renders podium, stats and action buttons for a completed game', () => {
    const onReplay = vi.fn()
    const onNewGame = vi.fn()
    render(
      <WinnerBanner
        winner="Alice"
        players={[
          { name: 'Alice', score: 10000 },
          { name: 'Bob', score: 8000 },
          { name: 'Charlie', score: 6000 },
          { name: 'Dana', score: 2000 },
        ]}
        events={[
          { type: 'score', player: 'Alice', turnScore: 2000 },
          { type: 'bust', player: 'Bob' },
          { type: 'downgrade', player: 'Charlie', from: 7000, to: 6000 },
          { type: 'card-played', player: 'Alice', cardId: 'doubleur' },
        ]}
        onReplay={onReplay}
        onNewGame={onNewGame}
      />
    )

    expect(screen.getByRole('complementary').textContent).toContain('Alice a gagné la partie.')
    expect(screen.getByTestId('winner-podium').textContent).toContain('🥇 Alice')
    expect(screen.getByTestId('winner-podium').textContent).toContain('🥈 Bob')
    expect(screen.getByTestId('winner-podium').textContent).toContain('🥉 Charlie')
    expect(screen.getByTestId('winner-podium').textContent).toContain('#4 Dana')
    expect(screen.getByTestId('winner-stats').textContent).toContain('2 tours')
    expect(screen.getByTestId('winner-stats').textContent).toContain('1 carte(s)')
    expect(screen.getByTestId('winner-stats').textContent).toContain('Record : Alice')

    fireEvent.click(screen.getByTestId('winner-replay-btn'))
    expect(onReplay).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByTestId('winner-new-game-btn'))
    expect(onNewGame).toHaveBeenCalledTimes(1)
  })
})
