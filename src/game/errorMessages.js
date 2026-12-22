const EXACT_ERROR_TRANSLATIONS = {
  'Game is already over': 'La partie est déjà terminée.',
  'No active game': 'Aucune partie en cours.',
  'Game requires at least 2 players': 'Une partie nécessite au moins 2 joueurs.',
  'Player names must be non-empty strings': 'Les noms des joueurs ne peuvent pas être vides.',
  'Player names must be unique': 'Les noms des joueurs doivent être différents.',
  'Jokers are not enabled in this mode': 'Les cartes jokers ne sont pas activées dans ce mode.',
  'Card is not in player hand': 'Cette carte n’est pas dans la main du joueur.',
  'No previous card to echo': 'Aucune carte précédente à copier.',
  'Cannot play offensive card in Red Zone':
    'Impossible de jouer une carte offensive en Zone Rouge.',
  'Previous turn was not a bust': 'Le tour précédent n’était pas une broucouille.',
  'Contrat requires targetScore >= 300 and multiple of 100':
    'Le Contrat exige un objectif d’au moins 300 points, multiple de 100.',
  'Invalid target player': 'Joueur cible invalide.',
  'No player ahead within 3000 points': 'Aucun joueur devant vous à moins de 3 000 points.',
  'turnScore must be a positive integer': 'Le score du tour doit être un entier positif.',
  'Cannot stop on a non-multiple of 100':
    'Impossible de s’arrêter sur un score qui n’est pas un multiple de 100.',
  'No pending interaction to resolve': 'Aucune confirmation en attente.',
  'Not enough points for shop purchase': 'Pas assez de points pour cet achat en boutique.',
}

const PATTERN_ERROR_TRANSLATIONS = [
  [
    /^No opponent with at least (\d+) points$/,
    (match) => `Aucun adversaire n’a au moins ${Number(match[1]).toLocaleString('fr-FR')} points.`,
  ],
  [
    /^Cannot open below (\d+) points$/,
    (match) =>
      `Impossible d’ouvrir en dessous de ${Number(match[1]).toLocaleString('fr-FR')} points.`,
  ],
  [
    /^Cannot overshoot (\d+) points$/,
    (match) => `Impossible de dépasser ${Number(match[1]).toLocaleString('fr-FR')} points.`,
  ],
  [/^Unknown card: (.+)$/, (match) => `Carte inconnue : ${match[1]}.`],
]

export const formatGameError = (message) => {
  if (!message || typeof message !== 'string') return ''
  if (EXACT_ERROR_TRANSLATIONS[message]) return EXACT_ERROR_TRANSLATIONS[message]

  for (const [pattern, formatter] of PATTERN_ERROR_TRANSLATIONS) {
    const match = pattern.exec(message)
    if (match) return formatter(match)
  }

  return message
}
