// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useModalA11y } from './useModalA11y.js'

afterEach(() => {
  cleanup()
})

function TestDialog({ isOpen, onClose, withButtons = true }) {
  const ref = useModalA11y({ isOpen, onClose })
  if (!isOpen) return null
  return (
    <div ref={ref} role="dialog" aria-modal="true" tabIndex={-1} data-testid="test-dialog">
      {withButtons ? (
        <>
          <button type="button">Premier</button>
          <button type="button">Dernier</button>
        </>
      ) : (
        <p>Aucun bouton</p>
      )}
    </div>
  )
}

describe('useModalA11y', () => {
  it('focuses first focusable element, traps Tab/Shift+Tab, closes on Escape and restores focus', () => {
    const onClose = vi.fn()
    const { rerender } = render(
      <div>
        <button type="button">Ouvrir</button>
        <TestDialog isOpen={false} onClose={onClose} />
      </div>
    )

    const opener = screen.getByText('Ouvrir')
    opener.focus()
    expect(document.activeElement).toBe(opener)

    rerender(
      <div>
        <button type="button">Ouvrir</button>
        <TestDialog isOpen={true} onClose={onClose} />
      </div>
    )

    const first = screen.getByText('Premier')
    const last = screen.getByText('Dernier')
    expect(document.activeElement).toBe(first)

    // Shift+Tab on first wraps to last
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(last)

    // Tab on last wraps to first
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(document.activeElement).toBe(first)

    // Escape calls onClose
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)

    // Closing restores focus to opener
    rerender(
      <div>
        <button type="button">Ouvrir</button>
        <TestDialog isOpen={false} onClose={onClose} />
      </div>
    )
    expect(document.activeElement).toBe(opener)
  })

  it('focuses dialog itself when no focusable children exist', () => {
    render(<TestDialog isOpen={true} onClose={null} withButtons={false} />)
    const dialog = screen.getByTestId('test-dialog')
    expect(document.activeElement).toBe(dialog)

    fireEvent.keyDown(document, { key: 'Tab' })
    expect(document.activeElement).toBe(dialog)
  })
})
