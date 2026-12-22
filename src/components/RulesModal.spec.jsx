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

  it('navigates presentation slides with buttons, dots and keyboard arrows in quick-10k', () => {
    const onClose = vi.fn()
    render(<RulesModal isOpen={true} mode="quick-10k" initialView="slides" onClose={onClose} />)

    expect(screen.getByTestId('rules-slide').dataset.slideId).toBe('goal')
    expect(screen.getByTestId('rules-slide-counter').textContent).toBe('1 / 4')
    expect(screen.getByTestId('rules-slide-prev').disabled).toBe(true)

    fireEvent.click(screen.getByTestId('rules-slide-next'))
    expect(screen.getByTestId('rules-slide').dataset.slideId).toBe('scoring')
    expect(screen.getByTestId('rules-slide-counter').textContent).toBe('2 / 4')
    expect(screen.getByLabelText('Suite de cinq dés')).toBeTruthy()

    fireEvent.keyDown(document, { key: 'ArrowRight' })
    expect(screen.getByTestId('rules-slide').dataset.slideId).toBe('turn')

    fireEvent.keyDown(document, { key: 'ArrowLeft' })
    expect(screen.getByTestId('rules-slide').dataset.slideId).toBe('scoring')

    fireEvent.keyDown(document, { key: 'a' })
    expect(screen.getByTestId('rules-slide').dataset.slideId).toBe('scoring')

    fireEvent.click(screen.getByTestId('rules-slide-prev'))
    expect(screen.getByTestId('rules-slide').dataset.slideId).toBe('goal')

    fireEvent.click(screen.getByTestId('rules-slide-dot-3'))
    expect(screen.getByTestId('rules-slide').dataset.slideId).toBe('danger')
    expect(screen.getByTestId('rules-slide-counter').textContent).toBe('4 / 4')
    expect(screen.getByTestId('rules-slide-next').textContent).toBe('C’est parti ! ✓')

    fireEvent.click(screen.getByTestId('rules-slide-next'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('shows mode bonus slide for cent-mille escalation and switches between slides and summary', () => {
    const { rerender } = render(
      <RulesModal
        isOpen={true}
        mode="cent-mille"
        escalationEnabled={true}
        allowOvershootWin={false}
        initialView="slides"
        onClose={vi.fn()}
      />
    )

    expect(screen.getByTestId('rules-slide-counter').textContent).toBe('1 / 5')
    expect(screen.getByTestId('rules-slide').textContent).toContain('exactement 100')

    fireEvent.click(screen.getByTestId('rules-slide-dot-4'))
    const bonusSlide = screen.getByTestId('rules-slide')
    expect(bonusSlide.dataset.slideId).toBe('mode-bonus')
    expect(bonusSlide.textContent).toContain('×2')
    expect(bonusSlide.textContent).toContain('×3')
    expect(bonusSlide.textContent).toContain('×5')
    expect(bonusSlide.textContent).toContain('×8')
    expect(bonusSlide.textContent).toContain('finition pile automatique en ×1')
    expect(bonusSlide.textContent).toContain('Zone Rouge (dès')
    expect(bonusSlide.textContent).toContain('Cartes offensives interdites')
    expect(bonusSlide.textContent).toContain('le rival en tête reçoit un sabotage')

    fireEvent.click(screen.getByTestId('rules-tab-summary'))
    expect(screen.getByTestId('rules-mode-section')).toBeTruthy()
    expect(screen.getByTestId('rules-mode-section').textContent).toContain(
      'le rival en tête reçoit un sabotage'
    )

    fireEvent.click(screen.getByTestId('rules-tab-slides'))
    expect(screen.getByTestId('rules-slide')).toBeTruthy()

    rerender(
      <RulesModal
        isOpen={true}
        mode="cent-mille"
        escalationEnabled={false}
        allowOvershootWin={true}
        initialView="slides"
        onClose={vi.fn()}
      />
    )
    expect(screen.getByTestId('rules-slide').textContent).not.toContain(
      'finition pile automatique en ×1'
    )
    expect(screen.getByTestId('rules-slide').textContent).toContain(
      'chaque adversaire reçoit un sabotage'
    )
    fireEvent.click(screen.getByTestId('rules-slide-dot-0'))
    expect(screen.getByTestId('rules-slide').textContent).toContain('Atteindre ou dépasser')

    rerender(
      <RulesModal
        isOpen={true}
        mode="cent-mille"
        redZoneEnabled={false}
        shopEnabled={false}
        initialView="slides"
        onClose={vi.fn()}
      />
    )
    fireEvent.click(screen.getByTestId('rules-slide-dot-4'))
    expect(screen.getByTestId('rules-slide').textContent).not.toContain('Zone Rouge')

    rerender(
      <RulesModal isOpen={true} mode="dix-mille-bonus" initialView="slides" onClose={vi.fn()} />
    )
    fireEvent.click(screen.getByTestId('rules-slide-dot-4'))
    expect(screen.getByTestId('rules-slide').textContent).toContain('Dix Mille Bonus')
    expect(screen.getByTestId('rules-slide').textContent).toContain('Zone Rouge (dès')
    expect(screen.getByTestId('rules-slide').textContent).not.toContain('reçoit un sabotage')
    expect(screen.getByTestId('rules-slide').textContent).not.toContain('Rythme Escalade actif')
  })
})
