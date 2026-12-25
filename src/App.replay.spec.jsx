// @vitest-environment jsdom
// Intent (improvement 6, "replay keeps the settings"): replaying keeps virtual dice, and the home
// screen opens on the last mode, options and dice choice, kept on the device.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from './App.jsx'
import { Game } from './game/Game.js'
import { loadCurrentGame, saveCurrentGame, saveLastSetup } from './storage/storage.js'

beforeEach(() => window.localStorage.clear())
afterEach(() => {
  cleanup()
  window.localStorage.clear()
  vi.restoreAllMocks()
  delete document.documentElement.scrollTo
})

const click = (name) => fireEvent.click(screen.getByRole('button', { name }))
const checked = (name) => screen.getByRole('radio', { name }).checked
const isActive = (testId) => screen.getByTestId(testId).classList.contains('mode-card--active')
const restartFromMenu = () => {
  click('Menu de la partie')
  fireEvent.click(screen.getByRole('menuitem', { name: /Recommencer la partie/ }))
  click('Confirmer')
}
const reload = () => {
  cleanup()
  render(<App />)
}

/** A game one stopped roll away from victory: Alice needs 500 and three 1s score it at least. */
const almostWon = (options) => {
  const game = new Game(['Alice', 'Bob'], options)
  game.players[0].score = game.targetScore - 1000
  game.players[0].hasOpened = true
  return game
}

describe('replay', () => {
  it.each(['quick-10k', 'dix-mille-bonus', 'cent-mille'])('keeps virtual dice (%s)', (mode) => {
    const game = almostWon({ mode })
    game.setDiceMode('virtual')
    const faces = [1, 1, 1, 2, 3]
    let drawn = 0
    game.rng = () => (faces[drawn++ % faces.length] - 0.5) / 6
    game.rollDice()
    game.finishDiceTurn()
    saveCurrentGame(game.getSnapshot())
    render(<App />)

    fireEvent.click(screen.getByTestId('winner-replay-btn'))

    expect(screen.getByRole('region', { name: 'Plateau de dés virtuels' })).toBeTruthy()
    expect(loadCurrentGame().snapshot.mode).toBe(mode)
    expect(loadCurrentGame().snapshot.winnerIndex).toBeNull()
  })
})

describe('home screen', () => {
  it('opens on the last mode, options and dice after a reload', () => {
    render(<App />)
    fireEvent.click(screen.getByTestId('mode-cent-mille'))
    fireEvent.click(screen.getByTestId('toggle-escalation'))
    fireEvent.click(screen.getByTestId('toggle-allow-overshoot'))
    fireEvent.click(screen.getByTestId('toggle-red-zone'))
    fireEvent.click(screen.getByTestId('toggle-shop'))
    fireEvent.click(screen.getByRole('radio', { name: 'Virtuels' }))
    click('Commencer la partie')
    restartFromMenu()
    reload()

    expect(isActive('mode-cent-mille')).toBe(true)
    expect(screen.getByTestId('toggle-escalation').checked).toBe(false)
    expect(screen.getByTestId('toggle-allow-overshoot').checked).toBe(true)
    expect(screen.getByTestId('toggle-red-zone').checked).toBe(false)
    expect(screen.getByTestId('toggle-shop').checked).toBe(false)
    expect(checked('Virtuels')).toBe(true)
  })

  it('keeps the Cent Mille options through a later 10 000 game', () => {
    render(<App />)
    fireEvent.click(screen.getByTestId('mode-cent-mille'))
    fireEvent.click(screen.getByTestId('toggle-shop'))
    click('Commencer la partie')
    restartFromMenu()
    fireEvent.click(screen.getByTestId('mode-dix-mille-bonus'))
    click('Commencer la partie')
    restartFromMenu()

    expect(isActive('mode-dix-mille-bonus')).toBe(true)
    fireEvent.click(screen.getByTestId('mode-cent-mille'))
    expect(screen.getByTestId('toggle-shop').checked).toBe(false)
  })

  it('follows a dice switch made from the corner menu', () => {
    render(<App />)
    click('Commencer la partie')
    click('Menu de la partie')
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Dés virtuels/ }))
    restartFromMenu()

    expect(checked('Virtuels')).toBe(true)
  })

  it('remembers a return to physical dice', () => {
    saveLastSetup({ diceMode: 'virtual' })
    render(<App />)
    fireEvent.click(screen.getByRole('radio', { name: 'Physiques' }))
    click('Commencer la partie')
    restartFromMenu()

    expect(checked('Physiques')).toBe(true)
  })
})
