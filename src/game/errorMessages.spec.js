import { describe, expect, it } from 'vitest'
import { formatGameError } from './errorMessages.js'

describe('formatGameError', () => {
  it('translates exact known English game errors into French', () => {
    expect(formatGameError('Game is already over')).toBe('La partie est déjà terminée.')
    expect(formatGameError('No active game')).toBe('Aucune partie en cours.')
    expect(formatGameError('Cannot play offensive card in Red Zone')).toBe(
      'Impossible de jouer une carte offensive en Zone Rouge.'
    )
    expect(formatGameError('Invalid target player')).toBe('Joueur cible invalide.')
    expect(formatGameError('Not enough points for shop purchase')).toBe(
      'Pas assez de points pour cet achat en boutique.'
    )
  })

  it('translates parameterized English game errors into French', () => {
    expect(formatGameError('No opponent with at least 1000 points')).toMatch(
      /Aucun adversaire n’a au moins 1[\s\u00a0\u202f]000 points\./
    )
    expect(formatGameError('Cannot open below 500 points')).toBe(
      'Impossible d’ouvrir en dessous de 500 points.'
    )
    expect(formatGameError('Cannot overshoot 10000 points')).toMatch(
      /Impossible de dépasser 10[\s\u00a0\u202f]000 points\./
    )
    expect(formatGameError('Unknown card: foo')).toBe('Carte inconnue : foo.')
  })

  it('returns already-French or unknown messages unchanged and handles empty input', () => {
    expect(formatGameError('Message déjà français')).toBe('Message déjà français')
    expect(formatGameError('')).toBe('')
    expect(formatGameError(null)).toBe('')
    expect(formatGameError(undefined)).toBe('')
  })
})
