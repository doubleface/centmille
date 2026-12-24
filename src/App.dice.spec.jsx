// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from './App.jsx'
import { Game } from './game/Game.js'
import soundPlayer from './sound/soundPlayer.js'
import { loadCurrentGame, saveCurrentGame } from './storage/storage.js'

let random
beforeEach(() => {
  window.localStorage.clear()
  random = vi.spyOn(Math, 'random')
})
afterEach(() => {
  cleanup()
  window.localStorage.clear()
  vi.restoreAllMocks()
})

function seed(faces) {
  const values = faces.map((face) => (face - 0.5) / 6)
  random.mockImplementation(() => {
    if (!values.length) throw new Error('Unexpected random draw')
    return values.shift()
  })
}
function mountGame(game = new Game(['Alice', 'Bob'])) {
  saveCurrentGame(game.getSnapshot())
  return render(<App />)
}
function click(name) {
  fireEvent.click(screen.getByRole('button', { name }))
}
// Le menu reste ouvert après ces lectures : Échap le referme pour le test suivant l'action.
function diceEntry(name) {
  if (!screen.queryByRole('menu')) click('Menu de la partie')
  return screen.getByRole('menuitemradio', { name: new RegExp(name) })
}
function closeMenu() {
  fireEvent.keyDown(document, { key: 'Escape' })
}
function useVirtualDice() {
  fireEvent.click(diceEntry('Dés virtuels'))
}
function undo() {
  click('Menu de la partie')
  fireEvent.click(screen.getByRole('menuitem', { name: /Annuler le dernier tour/ }))
}
function saved() {
  return loadCurrentGame().snapshot
}
function tray() {
  return screen.getByRole('region', { name: 'Plateau de dés virtuels' })
}

describe('parcours App → hook → Game → stockage, sans mocks métier', () => {
  it.each([
    'cent-mille',
    'dix-mille-bonus',
  ])('préserve les cartes et le score physique effectif %s, recharge puis annule', (mode) => {
    const game = new Game(['Alice', 'Bob'], { mode })
    game.players[0].hand = ['arrondi', 'doubleur']
    let view = mountGame(game)
    for (const card of ['arrondi', 'doubleur']) {
      fireEvent.click(screen.getByTestId(`hand-card-${card}-0`))
      click('Utiliser')
    }
    expect(saved().activeTurnModifiers.arrondi).toBe(true)
    expect(saved().activeTurnModifiers.doubleur).toBe(true)
    expect(saved().players[0].hand).toEqual([])
    view.unmount()
    view = render(<App />)
    expect(screen.getByTestId('modifier-arrondi')).toBeTruthy()
    expect(screen.getByTestId('modifier-doubleur')).toBeTruthy()
    const before = saved()
    fireEvent.change(screen.getByLabelText('Score du tour'), { target: { value: '550' } })
    // Tirages de bienvenue/succès réels et déterministes après validation, pas de mock Game.
    seed(Array(20).fill(1))
    click('Valider')
    expect(saved().players[0].score).toBe(1200)
    expect(saved().currentPlayerIndex).toBe(1)
    expect(saved().events.filter((event) => event.type === 'score')).toEqual([
      { type: 'score', player: 'Alice', turnScore: 1200, cumulative: 1200 },
    ])
    undo()
    expect(saved()).toEqual(before)
    expect(screen.getByTestId('modifier-arrondi')).toBeTruthy()
    expect(screen.getByTestId('modifier-doubleur')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Score du tour'), { target: { value: '550' } })
    click('Valider')
    view.unmount()
    render(<App />)
    expect(saved().players[0].score).toBe(1200)
    expect(saved().currentPlayerIndex).toBe(1)
  })

  it('garde le parcours physique par défaut, le retour physique et le reset', () => {
    render(<App />)
    click('Commencer la partie')
    expect(diceEntry('Dés physiques').getAttribute('aria-checked')).toBe('true')
    closeMenu()
    fireEvent.change(screen.getByLabelText('Score du tour'), { target: { value: '500' } })
    click('Valider')
    expect(saved().players[0].score).toBe(500)
    expect(screen.getByText('500')).toBeTruthy()
    useVirtualDice()
    expect(tray()).toBeTruthy()
    fireEvent.click(diceEntry('Dés physiques'))
    expect(screen.getByLabelText('Score du tour')).toBeTruthy()
    expect(saved().diceTurn).toBeNull()
    click('Menu de la partie')
    fireEvent.click(screen.getByRole('menuitem', { name: /Recommencer/ }))
    click('Confirmer')
    expect(loadCurrentGame()).toBeNull()
    expect(screen.getByText('Nouvelle partie')).toBeTruthy()
  })

  it('réserve immédiatement, force 150 à continuer et ne fusionne pas des lancers distincts', () => {
    mountGame()
    useVirtualDice()
    expect(screen.getByRole('button', { name: 'Arrêter et marquer' }).disabled).toBe(true)
    seed([1, 5, 2, 3, 6])
    click('Lancer les 5 dés')
    expect(within(tray()).getAllByText('Gardé')).toHaveLength(2)
    expect(screen.getByText(/multiple de 100/)).toBeTruthy()
    expect(saved().diceTurn.total).toBe(150)
    expect(saved().players[0].score).toBe(0)
    expect(diceEntry('Dés physiques').disabled).toBe(true)
    closeMenu()
    seed([1, 5, 2])
    click('Continuer · 3 dés')
    expect(saved().diceTurn.total).toBe(300)
    expect(within(tray()).getAllByText('Gardé')).toHaveLength(4)
    seed([1])
    click('Continuer · 1 dé')
    expect(saved().diceTurn.total).toBe(400)
    expect(screen.getByText(/Main pleine/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Arrêter et marquer' }).disabled).toBe(true)
    seed([1, 2, 2, 3, 6])
    click('Continuer · 5 dés')
    expect(saved().diceTurn.total).toBe(500)
    expect(within(tray()).getAllByText('Gardé')).toHaveLength(1)
    click('Arrêter et marquer')
    expect(saved().players[0].score).toBe(500)
    expect(saved().currentPlayerIndex).toBe(1)
    expect(within(tray()).getByText('Bob')).toBeTruthy()
    expect(screen.getByText('500')).toBeTruthy()
  })

  it('restaure faces/réserve/cumul au rechargement et annule la validation vers le même lancer', () => {
    let view = mountGame()
    useVirtualDice()
    seed([5, 5, 5, 2, 3])
    click('Lancer les 5 dés')
    const turn = saved().diceTurn
    view.unmount()
    seed([])
    view = render(<App />)
    expect(saved().diceTurn).toEqual(turn)
    expect(within(tray()).getAllByText('Gardé')).toHaveLength(3)
    expect(screen.getByRole('button', { name: 'Continuer · 2 dés' })).toBeTruthy()
    click('Arrêter et marquer')
    expect(saved().players[0].score).toBe(500)
    undo()
    expect(saved().players[0].score).toBe(0)
    expect(saved().currentPlayerIndex).toBe(0)
    expect(saved().diceTurn).toEqual(turn)
    click('Arrêter et marquer')
    expect(saved().players[0].score).toBe(500)
    expect(saved().events).toHaveLength(1)
    view.unmount()
  })

  it('garde la broucouille lisible jusqu’à confirmation et restaure son état après Undo', () => {
    mountGame()
    useVirtualDice()
    seed([5, 5, 5, 2, 3])
    click('Lancer les 5 dés')
    seed([2, 3])
    click('Continuer · 2 dés')
    expect(screen.getByText(/500 points perdus/)).toBeTruthy()
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Confirmer la broucouille' })
    )
    expect(saved().currentPlayerIndex).toBe(0)
    expect(saved().events).toEqual([])
    click('Confirmer la broucouille')
    expect(saved().players[0].failedTurnsInRow).toBe(1)
    expect(saved().currentPlayerIndex).toBe(1)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Lancer les 5 dés' }))
    undo()
    expect(saved().players[0].failedTurnsInRow).toBe(0)
    expect(screen.getByText(/500 points perdus/)).toBeTruthy()
    click('Confirmer la broucouille')
    expect(saved().events).toEqual([{ type: 'bust', player: 'Alice' }])
  })

  it('ne perd pas le tour quand le générateur fournit une face invalide', () => {
    mountGame()
    useVirtualDice()
    random.mockReturnValue(1)
    click('Lancer les 5 dés')
    expect(screen.getByRole('alert').textContent).toContain('faces entières')
    expect(saved().diceTurn.phase).toBe('ready')
    seed([2, 2, 3, 4, 6])
    click('Lancer les 5 dés')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByText(/0 points perdus/)).toBeTruthy()
    click('Confirmer la broucouille')
    expect(saved().players[0].failedTurnsInRow).toBe(1)
  })

  it('bloque le plateau pendant la revue réelle d’une collision', () => {
    const game = new Game(['Alice', 'Bob'])
    game.players[1].validateTurn(500)
    mountGame(game)
    useVirtualDice()
    seed([5, 5, 5, 2, 3])
    click('Lancer les 5 dés')
    click('Arrêter et marquer')
    expect(saved().players[1].score).toBe(0)
    expect(screen.getByText(/Rétrogradation:/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Lancer les 5 dés' }).disabled).toBe(true)
    click('Terminer')
    expect(screen.getByRole('button', { name: 'Lancer les 5 dés' }).disabled).toBe(false)
  })

  it('bloque la relance au dépassement, attend confirmation et permet un Undo fidèle', () => {
    const game = new Game(['Alice', 'Bob'])
    game.players[0].validateTurn(9800)
    game.players[0].validateTurn(100)
    game.players[0].failedTurnsInRow = 2
    mountGame(game)
    useVirtualDice()
    seed([5, 5, 5, 2, 3])
    click('Lancer les 5 dés')
    expect(saved().currentPlayerIndex).toBe(0)
    expect(saved().players[0].failedTurnsInRow).toBe(2)
    expect(screen.getByText(/relance impossible/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Continuer/ })).toBeNull()
    expect(saved().diceTurn.total).toBe(500)
    expect(saved().events).toEqual([])
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Confirmer l’échec (dépassement)' })
    )
    click('Confirmer l’échec (dépassement)')
    expect(saved().players[0].score).toBe(9800)
    expect(saved().events).toContainEqual({ type: 'bust', player: 'Alice' })
    expect(saved().currentPlayerIndex).toBe(1)
    click('Terminer')
    undo()
    expect(saved().players[0].score).toBe(9900)
    expect(saved().players[0].failedTurnsInRow).toBe(2)
    expect(saved().diceTurn.total).toBe(500)
    expect(screen.getByRole('button', { name: 'Confirmer l’échec (dépassement)' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Continuer/ })).toBeNull()
  })

  it.each([
    [[4, 5, 4, 5, 5], 500],
    [[5, 5, 5, 1, 2], 600],
    [[5, 5, 5, 5, 5], 2000],
    [[3, 3, 3, 1, 5], 450],
  ])('ne propose aucune relance pour %j à 9700 et confirme même hors centaine', (faces, total) => {
    const game = new Game(['Alice', 'Bob'])
    game.players[0].validateTurn(9700)
    let view = mountGame(game)
    useVirtualDice()
    seed(faces)
    click('Lancer les 5 dés')
    expect(saved().diceTurn.total).toBe(total)
    expect(saved().players[0].score).toBe(9700)
    expect(saved().currentPlayerIndex).toBe(0)
    expect(screen.queryByRole('button', { name: /Continuer|Arrêter et marquer/ })).toBeNull()
    expect(screen.queryByText(/Main pleine : relancez|Le cumul doit être un multiple/)).toBeNull()
    view.unmount()
    seed([])
    view = render(<App />)
    expect(screen.queryByRole('button', { name: /Continuer/ })).toBeNull()
    click('Confirmer l’échec (dépassement)')
    expect(saved().players[0].failedTurnsInRow).toBe(1)
    expect(saved().players[0].score).toBe(9700)
    expect(saved().currentPlayerIndex).toBe(1)
    expect(saved().diceCarry).toBeNull()
    undo()
    expect(saved().diceTurn.total).toBe(total)
    expect(saved().players[0].failedTurnsInRow).toBe(0)
    expect(screen.queryByRole('button', { name: /Continuer/ })).toBeNull()
  })

  it('ouvre grâce au cumul repris, après un lancer obligatoire, et conserve reprise et Undo', () => {
    const game = new Game(['Alice', 'Bob'])
    game.players[0].validateTurn(500)
    let view = mountGame(game)
    useVirtualDice()
    seed([2, 2, 2, 2, 3])
    click('Lancer les 5 dés')
    click('Arrêter et marquer')
    expect(saved().players[0].score).toBe(900)
    expect(saved().players[1].hasOpened).toBe(false)
    expect(screen.getByRole('button', { name: 'Arrêter et marquer' }).disabled).toBe(true)
    view.unmount()
    seed([])
    view = render(<App />)
    expect(screen.getByRole('button', { name: 'Reprendre 400 pts · lancer 1 dé' })).toBeTruthy()
    expect(saved().diceTurn.rolls).toEqual([])
    seed([5])
    click('Reprendre 400 pts · lancer 1 dé')
    expect(saved().diceTurn.total).toBe(450)
    expect(saved().diceCarry).toBeNull()
    expect(screen.getByText('dont 400 repris')).toBeTruthy()
    expect(screen.getByText(/multiple de 100.*Ouverture/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Arrêter et marquer' }).disabled).toBe(true)
    seed([5, 2, 2, 3, 6])
    click('Continuer · 5 dés')
    const turn = saved().diceTurn
    expect(turn.total).toBe(500)
    view.unmount()
    seed([])
    render(<App />)
    expect(saved().diceTurn).toEqual(turn)
    expect(screen.getByText('dont 400 repris')).toBeTruthy()
    click('Arrêter et marquer')
    expect(saved().players[1].score).toBe(500)
    expect(saved().players[1].hasOpened).toBe(true)
    expect(saved().events.at(-1)).toEqual({
      type: 'score',
      player: 'Bob',
      turnScore: 500,
      cumulative: 500,
    })
    undo()
    expect(saved().players[1].score).toBe(0)
    expect(saved().players[1].hasOpened).toBe(false)
    expect(saved().diceTurn).toEqual(turn)
  })

  it('perd le cumul repris à la broucouille, sans annuler le score du joueur précédent', () => {
    mountGame()
    useVirtualDice()
    seed([5, 5, 5, 2, 3])
    click('Lancer les 5 dés')
    click('Arrêter et marquer')
    seed([2, 3])
    click('Reprendre 500 pts · lancer 2 dés')
    expect(screen.getByText(/500 points perdus/)).toBeTruthy()
    expect(saved().diceTurn.phase).toBe('bust')
    expect(saved().players[0].score).toBe(500)
    click('Confirmer la broucouille')
    expect(saved().players[1].score).toBe(0)
    expect(saved().players[1].hasOpened).toBe(false)
    expect(saved().players[1].failedTurnsInRow).toBe(1)
    expect(screen.queryByRole('button', { name: /Reprendre/ })).toBeNull()
  })

  it('peut refuser une reprise avec un nouveau lancer de cinq dés', () => {
    mountGame()
    useVirtualDice()
    seed([1, 2, 3, 4, 5])
    click('Lancer les 5 dés')
    click('Arrêter et marquer')
    expect(screen.getByRole('button', { name: 'Reprendre 1500 pts · lancer 5 dés' })).toBeTruthy()
    seed([1, 2, 2, 3, 6])
    click('Lancer les 5 dés')
    expect(saved().diceTurn.total).toBe(100)
    expect(saved().diceTurn.inheritedRolls).toEqual([])
    expect(saved().diceCarry).toBeNull()
    expect(screen.queryByText(/repris/)).toBeNull()
  })

  it('arrête le jeu à la victoire exacte', () => {
    const game = new Game(['Alice', 'Bob'])
    game.players[0].validateTurn(9900)
    mountGame(game)
    useVirtualDice()
    seed([1, 2, 2, 3, 6])
    click('Lancer les 5 dés')
    click('Arrêter et marquer')
    expect(saved().players[0].score).toBe(10000)
    expect(screen.getByRole('complementary').textContent).toContain('Alice')
    expect(screen.getByRole('button', { name: 'Lancer les 5 dés' }).disabled).toBe(true)
    undo()
    expect(screen.queryByRole('complementary')).toBeNull()
    expect(saved().players[0].score).toBe(9900)
    expect(saved().diceTurn.total).toBe(100)
  })

  it('Caméléon via vrais contrôles recalcule les gardés, affiche1000, recharge et annule sans relancer', () => {
    const game = new Game(['Alice', 'Bob'], { mode: 'dix-mille-bonus' })
    game.players[0].hand = ['cameleon']
    let view = mountGame(game)
    useVirtualDice()
    seed([1, 1, 5, 2, 3])
    click('Lancer les 5 dés')
    fireEvent.click(screen.getByTestId('hand-card-cameleon-0'))
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toContain('Dé 3 : 5')
    fireEvent.change(screen.getByLabelText('Dé du dernier lancer'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('Nouvelle face'), { target: { value: '1' } })
    const before = saved().diceTurn
    click('Utiliser')
    click('Compris !')
    expect(saved().diceTurn.total).toBe(1000)
    expect(screen.getByText(/Gain du lancer/).textContent).toBe('Gain du lancer 1000')
    expect(within(tray()).getAllByRole('img', { name: /: 1, gardé/ })).toHaveLength(3)
    undo()
    expect(saved().diceTurn).toEqual(before)
    expect(saved().players[0].hand).toEqual(['cameleon'])
    fireEvent.click(screen.getByTestId('hand-card-cameleon-0'))
    click('Utiliser')
    click('Compris !')
    const changed = saved().diceTurn
    view.unmount()
    seed([])
    view = render(<App />)
    expect(screen.getByText(/Gain du lancer/).textContent).toBe('Gain du lancer 1000')
    expect(saved().diceTurn).toEqual(changed)
    seed(Array(30).fill(1))
    click('Arrêter et marquer')
    expect(saved().players[0].score).toBe(1000)
    while (screen.queryByRole('button', { name: 'Compris !' })) click('Compris !')
    undo()
    expect(saved().diceTurn).toEqual(changed)
    expect(saved().players[0].score).toBe(0)
  })

  it.each([
    ['cent-mille', 1, 1000],
    ['cent-mille', 5, 500],
    ['dix-mille-bonus', 1, 1000],
    ['dix-mille-bonus', 5, 500],
  ])('App %s : choix Aimant%i, cumul%i, recharge, vraie validation et Undo', (mode, face, total) => {
    const game = new Game(['Alice', 'Bob'], { mode })
    game.players[0].validateTurn(500)
    game.players[0].hand = ['aimant']
    let view = mountGame(game)
    useVirtualDice()
    fireEvent.click(screen.getByTestId('hand-card-aimant-0'))
    fireEvent.change(screen.getByLabelText('Valeur regroupée par main'), {
      target: { value: String(face) },
    })
    click('Utiliser')
    click('Compris !')
    expect(saved().activeTurnModifiers.aimantFace).toBe(face)
    expect(screen.getByTestId('modifier-decl-aimant').textContent).toContain(`(${face})`)
    seed([face, face, 2, 3, 6])
    click('Lancer les 5 dés')
    expect(saved().diceTurn.total).toBe(face === 1 ? 200 : 100)
    view.unmount()
    view = render(<App />)
    seed([face, 2, 3])
    click('Continuer · 3 dés')
    expect(saved().diceTurn.total).toBe(total)
    expect(within(tray()).getByText(new RegExp(`Brelan de ${face}.*Aimant`))).toBeTruthy()
    const turn = saved().diceTurn
    seed(Array(20).fill(1))
    click('Arrêter et marquer')
    expect(saved().players[0].score).toBe(500 + total)
    expect(saved().activeTurnModifiers.aimantFace).toBeNull()
    undo()
    expect(saved().diceTurn).toEqual(turn)
    expect(saved().activeTurnModifiers.aimantFace).toBe(face)
    while (screen.queryByRole('button', { name: 'Compris !' })) click('Compris !')
    click('Arrêter et marquer')
    view.unmount()
    render(<App />)
    expect(saved().players[0].score).toBe(500 + total)
    expect(saved().currentPlayerIndex).toBe(1)
  })

  it.each([
    ['happy-hour', [5, 5, 2, 3, 6], [5, 2, 3], 200, 300],
    ['tour-eclair', [1, 1, 2, 3, 6], [1, 2, 3], 400, 600],
    ['fete-des-2', [2, 2, 2, 3, 6], [1, 2], 2000, 2100],
  ])('App %s : barème, recharge inter-lancers, score réel, durée et Undo', (id, first, second, subtotal, total) => {
    const game = new Game(['Alice', 'Bob'], { mode: 'cent-mille' })
    game.players[0].validateTurn(500)
    game.activeTableEvent = { id, name: id, remainingTurns: 2 }
    const view = mountGame(game)
    useVirtualDice()
    seed(first)
    click('Lancer les 5 dés')
    expect(saved().diceTurn.total).toBe(subtotal)
    view.unmount()
    render(<App />)
    seed(second)
    click(`Continuer · ${second.length} dés`)
    expect(saved().diceTurn.total).toBe(total)
    const before = saved()
    seed(Array(20).fill(1))
    click('Arrêter et marquer')
    expect(saved().players[0].score).toBe(500 + total)
    expect(saved().activeTableEvent.remainingTurns).toBe(1)
    undo()
    expect(saved().diceTurn).toEqual(before.diceTurn)
    expect(saved().activeTableEvent.remainingTurns).toBe(2)
  })

  it.each([
    'contrat',
    'aimant',
  ])('Écho de %s utilise un vrai choix de carte, persiste et modifie le score', (copied) => {
    const game = new Game(['Alice', 'Bob'], { mode: 'dix-mille-bonus' })
    game.players[0].hand = ['echo']
    game.lastPlayedCardId = copied
    mountGame(game)
    useVirtualDice()
    fireEvent.click(screen.getByTestId('hand-card-echo-0'))
    if (copied === 'contrat')
      fireEvent.change(screen.getByTestId('contrat-target-input'), { target: { value: '600' } })
    else
      fireEvent.change(screen.getByLabelText('Valeur regroupée par main'), {
        target: { value: '5' },
      })
    click('Utiliser')
    while (screen.queryByRole('button', { name: 'Compris !' })) click('Compris !')
    expect(saved().players[0].hand).toEqual([])
    seed(copied === 'contrat' ? [5, 5, 5, 1, 2] : [5, 5, 2, 3, 6])
    click('Lancer les 5 dés')
    if (copied === 'aimant') {
      seed([5, 2, 3])
      click('Continuer · 3 dés')
    }
    expect(saved().diceTurn.total).toBe(copied === 'contrat' ? 600 : 500)
    const turn = saved().diceTurn
    seed(Array(20).fill(1))
    click('Arrêter et marquer')
    expect(saved().players[0].score).toBe(copied === 'contrat' ? 1200 : 500)
    undo()
    expect(saved().diceTurn).toEqual(turn)
  })

  it.each([
    'contrat',
    'tout-ou-rien',
  ])('%s : annonce l’échec réel plutôt qu’un score fictif, puis confirme la sanction', (card) => {
    const game = new Game(['Alice', 'Bob'], { mode: 'dix-mille-bonus' })
    game.players[0].hand = [card]
    mountGame(game)
    useVirtualDice()
    fireEvent.click(screen.getByTestId(`hand-card-${card}-0`))
    if (card === 'contrat')
      fireEvent.change(screen.getByTestId('contrat-target-input'), { target: { value: '600' } })
    click('Utiliser')
    click('Compris !')
    seed([5, 5, 5, 2, 3])
    click('Lancer les 5 dés')
    const before = saved().diceTurn
    expect(screen.getByText(/Arrêter maintenant entraîne l’échec/)).toBeTruthy()
    expect(screen.queryByText(/Score après cartes/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Arrêter et marquer' })).toBeNull()
    click('Confirmer l’échec (carte)')
    expect(saved().players[0].score).toBe(0)
    expect(saved().players[0].failedTurnsInRow).toBe(card === 'tout-ou-rien' ? 2 : 1)
    expect(saved().currentPlayerIndex).toBe(1)
    undo()
    expect(saved().diceTurn).toEqual(before)
    expect(saved().players[0].failedTurnsInRow).toBe(0)
  })

  it('Sixième Sens puis Reset via App conservent600 et rendent six dés libres, Undo rend les réserves', () => {
    const game = new Game(['Alice', 'Bob'], { mode: 'dix-mille-bonus' })
    game.players[0].hand = ['sixieme-sens', 'reset']
    mountGame(game)
    useVirtualDice()
    fireEvent.click(screen.getByTestId('hand-card-sixieme-sens-0'))
    click('Utiliser')
    click('Compris !')
    expect(within(tray()).getAllByRole('img')).toHaveLength(6)
    seed([5, 5, 5, 1, 2, 3])
    click('Lancer les 6 dés')
    const before = saved().diceTurn
    fireEvent.click(screen.getByTestId('hand-card-reset-0'))
    click('Utiliser')
    click('Compris !')
    expect(saved().diceTurn.total).toBe(600)
    expect(within(tray()).getAllByRole('img', { name: /non lancé, libre/ })).toHaveLength(6)
    expect(screen.getByRole('button', { name: 'Continuer · 6 dés' })).toBeTruthy()
    undo()
    expect(saved().diceTurn).toEqual(before)
    expect(within(tray()).getAllByText('Gardé')).toHaveLength(4)
    expect(screen.getByRole('button', { name: 'Continuer · 2 dés' })).toBeTruthy()
  })

  it('Convertisseur ne propose que les dés libres du dernier lancer et sauve une broucouille réellement', () => {
    const game = new Game(['Alice', 'Bob'], { mode: 'dix-mille-bonus' })
    game.players[0].hand = ['convertisseur']
    mountGame(game)
    useVirtualDice()
    seed([1, 2, 2, 3, 6])
    click('Lancer les 5 dés')
    seed([2, 3, 4, 6])
    click('Continuer · 4 dés')
    fireEvent.click(screen.getByTestId('hand-card-convertisseur-0'))
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Dé 2 : 2',
      'Dé 3 : 3',
      'Dé 4 : 4',
      'Dé 5 : 6',
    ])
    expect(screen.queryByLabelText('Nouvelle face')).toBeNull()
    click('Utiliser')
    click('Compris !')
    expect(saved().diceTurn.total).toBe(150)
    expect(saved().diceTurn.phase).toBe('playing')
    expect(screen.queryByRole('button', { name: 'Confirmer la broucouille' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Continuer · 3 dés' })).toBeTruthy()
    expect(within(tray()).getByRole('img', { name: /Dé 2 : 5, gardé/ })).toBeTruthy()
  })

  it('Aspirateur via App conserve500 et les deux faces échouées au reload, avec lancer obligatoire', () => {
    const game = new Game(['Alice', 'Bob'], { mode: 'dix-mille-bonus', rng: () => 0 })
    game.players[1].hand = ['aspirateur']
    game.setDiceMode('virtual')
    const values = [5, 5, 5, 2, 3, 2, 3].map((face) => (face - 0.5) / 6)
    game.rng = () => values.shift()
    game.rollDice()
    game.rollDice()
    game.finishDiceTurn()
    let view = mountGame(game)
    fireEvent.click(screen.getByTestId('hand-card-aspirateur-0'))
    click('Utiliser')
    click('Compris !')
    expect(saved().diceTurn.total).toBe(500)
    expect(screen.getByRole('button', { name: 'Arrêter et marquer' }).disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'Lancer les 2 dés' })).toBeTruthy()
    expect(within(tray()).getAllByText('Gardé')).toHaveLength(3)
    view.unmount()
    seed([])
    view = render(<App />)
    expect(screen.getByRole('button', { name: 'Lancer les 2 dés' })).toBeTruthy()
    seed([1, 2])
    click('Lancer les 2 dés')
    expect(saved().diceTurn.total).toBe(600)
    expect(screen.getByRole('button', { name: 'Arrêter et marquer' }).disabled).toBe(false)
    seed(Array(30).fill(1))
    click('Arrêter et marquer')
    expect(saved().players[1].score).toBe(600)
    expect(saved().players[1].hasOpened).toBe(true)
  })

  it.each([
    false,
    true,
  ])('R8 App : refus atomique %s, reload et vraie issue virtuelle avec lancer obligatoire', (multiplier) => {
    const game = new Game(['Alice', 'Bob'], { mode: 'cent-mille', rng: () => 0.99 })
    game.players[1].validateTurn(multiplier ? 98500 : 99700)
    game.players[1].hand = multiplier ? ['aspirateur', 'doubleur'] : ['aspirateur']
    game.setDiceMode('virtual')
    const values = [1, 1, 1, 2, 3, 2, 3].map((face) => (face - 0.5) / 6)
    game.rng = () => (values.length ? values.shift() : 0.99)
    game.rollDice()
    game.rollDice()
    game.finishDiceTurn()
    let view = mountGame(game)
    if (multiplier) {
      fireEvent.click(screen.getByTestId('hand-card-aspirateur-0'))
      click('Utiliser')
      click('Compris !')
    }
    const before = saved()
    fireEvent.click(screen.getByTestId(`hand-card-${multiplier ? 'doubleur' : 'aspirateur'}-0`))
    click('Utiliser')
    expect(screen.getByRole('alert').textContent).toMatch(/carte.*dépasserait/)
    expect(saved()).toEqual(before)
    expect(screen.queryByRole('button', { name: 'Confirmer l’échec (dépassement)' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Arrêter et marquer' }).disabled).toBe(true)
    view.unmount()
    view = render(<App />)
    expect(saved()).toEqual(before)
    expect(saved().players[1].hand).toContain(multiplier ? 'doubleur' : 'aspirateur')
    expect(screen.getByRole('button', { name: 'Arrêter et marquer' }).disabled).toBe(true)
    seed(multiplier ? [1, 2] : [1, 2, 2, 3, 6])
    click(multiplier ? 'Lancer les 2 dés' : 'Lancer les 5 dés')
    expect(saved().diceTurn.total).toBe(multiplier ? 1100 : 100)
    expect(screen.getByRole('button', { name: 'Arrêter et marquer' }).disabled).toBe(false)
    seed(Array(30).fill(6))
    click('Arrêter et marquer')
    expect(saved().players[1].score).toBe(multiplier ? 99600 : 99800)
    expect(saved().players[1].failedTurnsInRow).toBe(0)
    expect(saved().currentPlayerIndex).toBe(0)
  })

  it.each([
    ['teleporteur', false],
    ['teleporteur', true],
    ['pickpocket', false],
    ['pickpocket', true],
  ])('R10 App trois joueurs : %s copié=%s, carte conservée au refus/reload et continuation réelle', (card, copied) => {
    const game = new Game(['Alice', 'Bob', 'Charlie'], {
      mode: 'cent-mille',
      redZoneEnabled: card === 'teleporteur',
      rng: () => 0.99,
    })
    if (copied) game.players[0].validateTurn(98500)
    game.players[1].validateTurn(copied ? 97500 : 98500)
    game.players[2].validateTurn(99500)
    game.players[1].hand = copied ? ['aspirateur', card, 'echo'] : ['aspirateur', card]
    game.setDiceMode('virtual')
    const values = [1, 1, 1, 2, 3, 2, 3].map((face) => (face - 0.5) / 6)
    game.rng = () => (values.length ? values.shift() : 0.99)
    game.rollDice()
    game.rollDice()
    game.finishDiceTurn()
    game.playCard('aspirateur')
    if (copied) game.playCard(card)
    const view = mountGame(game)
    const before = saved()
    const played = copied ? 'echo' : card
    fireEvent.click(screen.getByTestId(`hand-card-${played}-0`))
    click('Utiliser')
    expect(screen.getByRole('alert').textContent).toMatch(/carte.*dépasserait/)
    expect(saved()).toEqual(before)
    expect(screen.queryByRole('button', { name: 'Confirmer l’échec (dépassement)' })).toBeNull()
    view.unmount()
    render(<App />)
    expect(saved()).toEqual(before)
    expect(screen.getByTestId(`hand-card-${played}-0`)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Arrêter et marquer' }).disabled).toBe(true)
    seed([1, 2])
    click('Lancer les 2 dés')
    expect(saved().diceTurn.total).toBe(1100)
    expect(saved().players[1].hand).toContain(played)
    seed(Array(30).fill(6))
    click('Arrêter et marquer')
    expect(saved().players[1].score).toBe(99600)
    expect(saved().players[1].failedTurnsInRow).toBe(0)
    expect(saved().currentPlayerIndex).toBe(2)
  })

  it.each([
    'cent-mille',
    'dix-mille-bonus',
  ])('ouvre les dés Bonus %s sans l’ancien avertissement de règles non tranchées', (mode) => {
    mountGame(new Game(['Alice', 'Bob'], { mode }))
    expect(diceEntry('Dés virtuels').disabled).toBe(false)
    closeMenu()
    expect(screen.queryByText(/attendent une précision/)).toBeNull()
    expect(screen.getByLabelText('Score du tour')).toBeTruthy()
    useVirtualDice()
    expect(tray()).toBeTruthy()
    expect(saved().diceMode).toBe('virtual')
  })

  it('ignore un changement de mode de dés après victoire', () => {
    const game = new Game(['Alice', 'Bob'])
    game.players[0].hasOpened = true
    game.players[0].score = 9500
    game.players[0].checkpointHistory = [0, 9500]
    game.recordTurn(500)
    mountGame(game)

    fireEvent.click(diceEntry('Dés virtuels'))
    expect(saved().diceMode).toBe('physical')
  })

  it('joue le son dice-roll lors d’un lancer virtuel réussi', () => {
    const playSpy = vi.spyOn(soundPlayer, 'play').mockReturnValue(true)
    const game = new Game(['Alice', 'Bob'])
    game.setDiceMode('virtual')
    mountGame(game)
    seed([1, 2, 3, 4, 5])
    click('Lancer les 5 dés')
    expect(playSpy).toHaveBeenCalledWith('dice-roll', undefined)
  })
})
