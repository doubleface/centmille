// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RulesModal } from './RulesModal.jsx'

afterEach(() => {
  cleanup()
})

describe('RulesModal', () => {
  it('renders nothing when closed', () => {
    const { container } = render(<RulesModal isOpen={false} onClose={vi.fn()} />)
    expect(container.firstChild).toBeNull()
  })

  it('renders scoring table, core rules and quick-10k specifics', () => {
    const onClose = vi.fn()
    render(<RulesModal isOpen={true} mode="quick-10k" onClose={onClose} />)

    expect(screen.getByTestId('rules-modal')).toBeTruthy()
    expect(screen.getByText(/Barème des dés/)).toBeTruthy()
    expect(screen.getByTestId('rules-mode-section').textContent).toContain('Partie rapide (10 000)')
    expect(screen.getByTestId('rules-mode-section').textContent).toContain('Aucun palier')
    expect(screen.getByTestId('rules-mode-section').textContent).toContain('désactivés')

    fireEvent.click(screen.getByTestId('rules-close'))
    expect(onClose).toHaveBeenCalledTimes(1)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('renders bonus specifics for dix-mille-bonus and cent-mille modes', () => {
    const { rerender } = render(
      <RulesModal isOpen={true} mode="dix-mille-bonus" onClose={vi.fn()} />
    )
    expect(screen.getByTestId('rules-mode-section').textContent).toContain('Dix Mille Bonus')
    expect(screen.getByTestId('rules-mode-section').textContent).toContain('absente')

    rerender(<RulesModal isOpen={true} mode="cent-mille" onClose={vi.fn()} />)
    expect(screen.getByTestId('rules-mode-section').textContent).toContain('Cent Mille (100 000)')
    expect(screen.getByTestId('rules-mode-section').textContent).toContain('ouverte aux paliers')
    expect(screen.getByTestId('rules-mode-section').textContent).toContain('active')

    rerender(
      <RulesModal
        isOpen={true}
        mode="cent-mille"
        escalationEnabled={true}
        allowOvershootWin={true}
        onClose={vi.fn()}
      />
    )
    expect(screen.getByTestId('rules-mode-section').textContent).toContain('Escalade')
    expect(screen.getByText(/atteindre ou dépasser/)).toBeTruthy()
  })
})
