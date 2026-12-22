// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { saveLastPlayers } from '../storage/storage.js'
import { SetupScreen } from './SetupScreen.jsx'

afterEach(() => {
  cleanup()
  window.localStorage.clear()
})

describe('SetupScreen', () => {
  it('renders default two players and submits', () => {
    const onStart = vi.fn()
    render(<SetupScreen onStart={onStart} />)

    expect(screen.getByDisplayValue('Joueur 1')).toBeTruthy()
    expect(screen.getByDisplayValue('Joueur 2')).toBeTruthy()

    fireEvent.click(screen.getByText('Commencer la partie'))
    expect(onStart).toHaveBeenCalledWith(['Joueur 1', 'Joueur 2'])
  })

  it('allows adding and removing players', () => {
    const onStart = vi.fn()
    render(<SetupScreen onStart={onStart} />)

    fireEvent.click(screen.getByText('+ Ajouter un joueur'))
    expect(screen.getByDisplayValue('Joueur 3')).toBeTruthy()

    const removeBtn = screen.getByLabelText('Supprimer joueur 3')
    fireEvent.click(removeBtn)
    expect(screen.queryByDisplayValue('Joueur 3')).toBeNull()
  })

  it('allows changing player names and handles blank names', () => {
    const onStart = vi.fn()
    render(<SetupScreen onStart={onStart} />)

    const input1 = screen.getByDisplayValue('Joueur 1')
    fireEvent.change(input1, { target: { value: 'Alice' } })

    const input2 = screen.getByDisplayValue('Joueur 2')
    fireEvent.change(input2, { target: { value: 'Bob' } })

    fireEvent.click(screen.getByText('Commencer la partie'))
    expect(onStart).toHaveBeenCalledWith(['Alice', 'Bob'])

    // When blank, cannot start
    fireEvent.change(input1, { target: { value: '   ' } })
    const submitBtn = screen.getByText('Commencer la partie')
    expect(submitBtn.disabled).toBe(true)

    // Submitting form while invalid does not trigger onStart
    fireEvent.submit(submitBtn.closest('form'))
    expect(onStart).toHaveBeenCalledTimes(1)
  })

  it('blocks duplicate player names case-insensitively and avoids duplicates when adding after removal', () => {
    const onStart = vi.fn()
    render(<SetupScreen onStart={onStart} />)

    const input1 = screen.getByDisplayValue('Joueur 1')
    const input2 = screen.getByDisplayValue('Joueur 2')
    fireEvent.change(input1, { target: { value: 'Alice' } })
    fireEvent.change(input2, { target: { value: ' alice ' } })

    expect(screen.getByTestId('duplicate-players-error').textContent).toBe(
      'Les noms des joueurs doivent être différents.'
    )
    const submitBtn = screen.getByText('Commencer la partie')
    expect(submitBtn.disabled).toBe(true)
    fireEvent.submit(submitBtn.closest('form'))
    expect(onStart).not.toHaveBeenCalled()

    // Reset to valid unique names, add a 3rd, remove the 2nd, add another -> should not duplicate Joueur 3
    fireEvent.change(input1, { target: { value: 'Joueur 1' } })
    fireEvent.change(input2, { target: { value: 'Joueur 2' } })
    fireEvent.click(screen.getByText('+ Ajouter un joueur'))
    expect(screen.getByDisplayValue('Joueur 3')).toBeTruthy()

    fireEvent.click(screen.getByLabelText('Supprimer joueur 2'))
    fireEvent.click(screen.getByText('+ Ajouter un joueur'))
    expect(screen.getByDisplayValue('Joueur 4')).toBeTruthy()
    expect(screen.queryByTestId('duplicate-players-error')).toBeNull()
  })

  it('selects input text on focus', () => {
    const onStart = vi.fn()
    render(<SetupScreen onStart={onStart} />)

    const input = screen.getByDisplayValue('Joueur 1')
    const selectSpy = vi.spyOn(input, 'select')
    fireEvent.focus(input)
    expect(selectSpy).toHaveBeenCalled()
  })

  it('supports selecting Cent Mille mode, toggling options and submitting', () => {
    const onStart = vi.fn()
    render(<SetupScreen onStart={onStart} />)

    const centMilleBtn = screen.getByTestId('mode-cent-mille')
    fireEvent.click(centMilleBtn)

    const redZoneToggle = screen.getByTestId('toggle-red-zone')
    const shopToggle = screen.getByTestId('toggle-shop')
    const escalationToggle = screen.getByTestId('toggle-escalation')
    const overshootToggle = screen.getByTestId('toggle-allow-overshoot')

    expect(redZoneToggle.checked).toBe(true)
    expect(shopToggle.checked).toBe(true)
    expect(escalationToggle.checked).toBe(true)
    expect(overshootToggle.checked).toBe(false)

    fireEvent.click(redZoneToggle)
    fireEvent.click(shopToggle)
    fireEvent.click(escalationToggle)
    fireEvent.click(overshootToggle)

    expect(redZoneToggle.checked).toBe(false)
    expect(shopToggle.checked).toBe(false)
    expect(escalationToggle.checked).toBe(false)
    expect(overshootToggle.checked).toBe(true)

    fireEvent.click(screen.getByText('Commencer la partie'))
    expect(onStart).toHaveBeenCalledWith(['Joueur 1', 'Joueur 2'], {
      mode: 'cent-mille',
      redZoneEnabled: false,
      shopEnabled: false,
      escalationEnabled: false,
      allowOvershootWin: true,
    })
  })

  it('supports selecting Dix Mille Bonus mode without extra options and submitting', () => {
    const onStart = vi.fn()
    render(<SetupScreen onStart={onStart} />)

    const dixMilleBonusBtn = screen.getByTestId('mode-dix-mille-bonus')
    expect(dixMilleBonusBtn.textContent).toContain('🎁 Dix Mille Bonus (10 000)')
    expect(dixMilleBonusBtn.textContent).toContain(
      'Avant-goût : cartes, nombres magiques et succès'
    )

    fireEvent.click(dixMilleBonusBtn)

    // No extra options should be visible
    expect(screen.queryByTestId('toggle-red-zone')).toBeNull()
    expect(screen.queryByTestId('toggle-shop')).toBeNull()

    fireEvent.click(screen.getByText('Commencer la partie'))
    expect(onStart).toHaveBeenCalledWith(['Joueur 1', 'Joueur 2'], {
      mode: 'dix-mille-bonus',
    })
  })

  it('allows switching from Cent Mille back to quick-10k mode', () => {
    const onStart = vi.fn()
    render(<SetupScreen onStart={onStart} />)

    fireEvent.click(screen.getByTestId('mode-cent-mille'))
    expect(screen.getByTestId('toggle-red-zone')).toBeTruthy()

    fireEvent.click(screen.getByTestId('mode-quick-10k'))
    expect(screen.queryByTestId('toggle-red-zone')).toBeNull()
    expect(screen.queryByTestId('toggle-shop')).toBeNull()

    fireEvent.click(screen.getByText('Commencer la partie'))
    expect(onStart).toHaveBeenCalledWith(['Joueur 1', 'Joueur 2'])
  })

  it('displays offline preload progress and completion status', () => {
    const onStart = vi.fn()
    const { rerender } = render(
      <SetupScreen
        onStart={onStart}
        preloadStatus={{ loaded: 12, processed: 12, total: 37, done: false }}
      />
    )

    expect(screen.getByTestId('offline-preload-status').textContent).toContain(
      '📥 Mise en cache hors-ligne : 12 / 37 cartes…'
    )

    rerender(
      <SetupScreen
        onStart={onStart}
        preloadStatus={{ loaded: 36, processed: 37, total: 37, done: true }}
      />
    )

    expect(screen.getByTestId('offline-preload-status').textContent).toContain(
      '✅ Prêt hors-ligne (36 / 37 illustrations en cache)'
    )
  })

  it('renders Android APK download link', () => {
    render(<SetupScreen onStart={vi.fn()} />)

    const apkLink = screen.getByTestId('apk-download-link')
    expect(apkLink.getAttribute('href')).toBe(
      'https://github.com/doubleface/centmille/releases/latest/download/centmille.apk'
    )
    expect(apkLink.getAttribute('download')).toBe('centmille.apk')
    expect(apkLink.getAttribute('rel')).toBe('noopener noreferrer')
    expect(apkLink.textContent).toContain('Télécharger l’application Android (.apk)')
  })

  it('hides Android APK download link when running inside Android TWA or standalone app', () => {
    const originalReferrer = Object.getOwnPropertyDescriptor(document, 'referrer')
    const originalStandalone = Object.getOwnPropertyDescriptor(window.navigator, 'standalone')
    const originalMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia')

    try {
      Object.defineProperty(document, 'referrer', {
        value: 'android-app://io.github.doubleface.centmille',
        configurable: true,
      })
      const { rerender } = render(<SetupScreen onStart={vi.fn()} />)
      expect(screen.queryByTestId('apk-download-link')).toBeNull()

      Object.defineProperty(document, 'referrer', { value: '', configurable: true })
      Object.defineProperty(window.navigator, 'standalone', { value: true, configurable: true })
      rerender(<SetupScreen onStart={vi.fn()} />)
      expect(screen.queryByTestId('apk-download-link')).toBeNull()

      Object.defineProperty(window.navigator, 'standalone', { value: false, configurable: true })
      Object.defineProperty(window, 'matchMedia', {
        value: () => ({ matches: true }),
        configurable: true,
      })
      rerender(<SetupScreen onStart={vi.fn()} />)
      expect(screen.queryByTestId('apk-download-link')).toBeNull()

      Object.defineProperty(window, 'matchMedia', {
        value: () => ({ matches: false }),
        configurable: true,
      })
      rerender(<SetupScreen onStart={vi.fn()} />)
      expect(screen.queryByTestId('apk-download-link')).not.toBeNull()
    } finally {
      if (originalReferrer) Object.defineProperty(document, 'referrer', originalReferrer)
      if (originalStandalone) {
        Object.defineProperty(window.navigator, 'standalone', originalStandalone)
      } else {
        delete window.navigator.standalone
      }
      if (originalMatchMedia) {
        Object.defineProperty(window, 'matchMedia', originalMatchMedia)
      } else {
        delete window.matchMedia
      }
    }
  })

  it('loads saved last players, shuffles player order deterministically and opens utility modals', () => {
    saveLastPlayers(['Alice', 'Bob', 'Charlie'])
    const onOpenGrimoire = vi.fn()
    const onOpenRules = vi.fn()
    const onStart = vi.fn()

    render(
      <SetupScreen
        onStart={onStart}
        onOpenGrimoire={onOpenGrimoire}
        onOpenRules={onOpenRules}
        rng={() => 0}
      />
    )

    expect(screen.getByDisplayValue('Alice')).toBeTruthy()
    expect(screen.getByDisplayValue('Bob')).toBeTruthy()
    expect(screen.getByDisplayValue('Charlie')).toBeTruthy()

    fireEvent.click(screen.getByTestId('shuffle-players-btn'))
    fireEvent.click(screen.getByText('Commencer la partie'))
    expect(onStart).toHaveBeenCalledWith(['Bob', 'Charlie', 'Alice'])

    fireEvent.click(screen.getByTestId('setup-open-grimoire'))
    expect(onOpenGrimoire).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByTestId('setup-open-rules'))
    expect(onOpenRules).toHaveBeenCalledWith({
      mode: 'quick-10k',
      escalationEnabled: true,
      allowOvershootWin: false,
      redZoneEnabled: true,
      shopEnabled: true,
      view: 'summary',
    })

    fireEvent.click(screen.getByTestId('mode-cent-mille'))
    fireEvent.click(screen.getByTestId('setup-present-rules'))
    expect(onOpenRules).toHaveBeenCalledWith({
      mode: 'cent-mille',
      escalationEnabled: true,
      allowOvershootWin: false,
      redZoneEnabled: true,
      shopEnabled: true,
      view: 'slides',
    })
  })
})
