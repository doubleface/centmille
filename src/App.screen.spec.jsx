// @vitest-environment jsdom
// Intent (improvement "turn on screen"): on a phone, the dice choice lives on the home screen and
// in the corner menu, the collision confirmation sits by the turn buttons before the hand, and the
// winner banner is on screen without the "finish the confirmations" notice.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from './App.jsx'
import { Game } from './game/Game.js'
import { loadCurrentGame, saveCurrentGame } from './storage/storage.js'

beforeEach(() => window.localStorage.clear())
afterEach(() => {
  cleanup()
  window.localStorage.clear()
  vi.restoreAllMocks()
  delete document.documentElement.scrollTo
})

const click = (name) => fireEvent.click(screen.getByRole('button', { name }))
const follows = (first, second) =>
  Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING)
const mount = (game) => {
  saveCurrentGame(game.getSnapshot())
  return render(<App />)
}

describe('écran de jeu sur téléphone', () => {
  it.each([
    ['Partie rapide', 'mode-quick-10k', 'quick-10k'],
    ['Dix Mille Bonus', 'mode-dix-mille-bonus', 'dix-mille-bonus'],
    ['Cent Mille', 'mode-cent-mille', 'cent-mille'],
  ])('démarre en dés virtuels depuis l’accueil (%s)', (_label, testId, mode) => {
    render(<App />)
    expect(screen.getByRole('radio', { name: 'Physiques' }).checked).toBe(true)
    fireEvent.click(screen.getByTestId(testId))
    fireEvent.click(screen.getByRole('radio', { name: 'Virtuels' }))
    click('Commencer la partie')

    expect(screen.getByRole('region', { name: 'Plateau de dés virtuels' })).toBeTruthy()
    expect(screen.queryByRole('radio')).toBeNull()
    expect(loadCurrentGame().snapshot.diceMode).toBe('virtual')
    expect(loadCurrentGame().snapshot.mode).toBe(mode)
  })

  it('explique dans le menu pourquoi le choix des dés est bloqué en plein tour', () => {
    const game = new Game(['Alice', 'Bob'], { rng: () => 0 })
    game.setDiceMode('virtual')
    game.rollDice()
    mount(game)
    click('Menu de la partie')

    expect(screen.getByRole('menuitemradio', { name: /Dés physiques/ }).disabled).toBe(true)
    expect(screen.getByText(/Choix des dés bloqué pendant le tour/)).toBeTruthy()
  })

  it('prévient dans le menu que les dés physiques abandonnent la reprise', () => {
    const game = new Game(['Alice', 'Bob'], { rng: () => 0 })
    game.setDiceMode('virtual')
    game.rollDice()
    game.finishDiceTurn()
    mount(game)
    click('Menu de la partie')

    expect(within(screen.getByRole('menu')).getByText(/abandonne la reprise proposée/)).toBeTruthy()
  })

  it('place la confirmation de collision après les boutons et avant la main', () => {
    const game = new Game(['Alice', 'Bob'], { mode: 'dix-mille-bonus', rng: () => 0.5 })
    game.recordTurn(700)
    game.recordTurn(1200)
    game.pendingInteractions = []
    mount(game)
    fireEvent.change(screen.getByLabelText('Score du tour'), { target: { value: '500' } })
    click('Valider')

    const confirmation = screen.getByText('Rétrogradation:', { exact: false }).closest('section')
    expect(follows(screen.getByRole('button', { name: 'Valider' }), confirmation)).toBe(true)
    expect(follows(confirmation, screen.getByTestId('player-hand'))).toBe(true)
  })

  it('montre le vainqueur au-dessus de la feuille et remonte l’écran, sans confirmations à finir', () => {
    const scrollTo = vi.fn()
    document.documentElement.scrollTo = scrollTo
    // Faces 5, 5, 5, 2, 3 : les 500 points qui manquent à Alice.
    const faces = [5, 5, 5, 2, 3]
    const game = new Game(['Alice', 'Bob'], { rng: () => (faces.shift() - 0.5) / 6 })
    game.recordTurn(9500)
    game.recordTurn(500)
    game.setDiceMode('virtual')
    game.rollDice()
    game.finishDiceTurn()
    mount(game)

    const banner = screen.getByText('a gagné la partie.', { exact: false }).closest('aside')
    expect(follows(banner, document.querySelector('.scoreboard'))).toBe(true)
    expect(screen.queryByText(/Terminez les confirmations/)).toBeNull()
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
  })
})
