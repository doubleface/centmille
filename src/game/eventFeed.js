import { findAchievement } from './achievements.js'
import { findCard } from './cardsCatalog.js'
import { findTableEvent } from './tableEvents.js'

const formatNumber = (value) => Number(value ?? 0).toLocaleString('fr-FR')

const SILENT_EVENT_TYPES = new Set([
  'tax-paid',
  'bet-won',
  'duel-resolved',
  'pickpocket',
  'teleporteur',
  'troc',
  'vampire-drain',
  'bomb-passed',
  'turn-skipped-frozen',
  'gage',
  'gage-refused',
  'mutinerie-theft',
  'tier-crossed',
  'cards-expired',
  'shield-used',
  'parachute-used',
  'mirror-used',
  'shop-purchased',
])

export const formatFeedEvent = (event) => {
  if (!event || typeof event !== 'object') return null

  switch (event.type) {
    case 'tax-paid':
      return `💰 ${event.from} verse ${event.amount} pts de taxe à ${event.to}.`
    case 'bet-won':
      return `🎰 ${event.player} gagne son pari sur ${event.target} (+${event.amount} pts).`
    case 'duel-resolved':
      return `⚔️ ${event.winner} remporte le duel contre ${event.loser} (±1 000 pts).`
    case 'pickpocket':
      return `🕵️ ${event.thief} vole ${event.amount} pts à ${event.victim}.`
    case 'teleporteur':
      return `🔀 ${event.player} échange son score avec ${event.target} (${event.playerScore} ↔ ${event.targetScore}).`
    case 'troc':
      return `🤝 ${event.player} échange une carte avec ${event.target}.`
    case 'vampire-drain':
      return `🧛 ${event.player} absorbe +${event.amount} pts (Vampire).`
    case 'bomb-passed':
      return `💣 ${event.from} passe la bombe à ${event.to}.`
    case 'turn-skipped-frozen':
      return `🧊 ${event.player} est gelé et passe son tour.`
    case 'gage':
      return `🎭 Gage pour ${event.player} : ${findCard(event.cardId)?.name ?? event.cardId}.`
    case 'gage-refused':
      return `🫲 ${event.player} refuse le gage (-${event.penalty} pts).`
    case 'mutinerie-theft':
      return `🏴‍☠️ Mutinerie : ${event.thief} vole une carte à ${event.victim}.`
    case 'tier-crossed':
      return `🏁 ${event.player} franchit le palier ${formatNumber(event.tier)} pts.`
    case 'cards-expired':
      return `⌛ Les cartes de ${event.player} expirent au palier.`
    case 'shield-used':
      return `🛡️ ${event.player} bloque la chute avec son Bouclier (${event.restoredScore} pts).`
    case 'parachute-used':
      return `🪂 ${event.player} amortit sa chute avec son Parachute (${event.score} pts).`
    case 'mirror-used':
      return `🪞 ${event.player} renvoie la collision avec son Miroir !`
    case 'shop-purchased':
      return `🛒 ${event.player} achète une carte en boutique (-${event.cost} pts).`
    case 'score':
      return `✏️ ${event.player} valide +${formatNumber(event.turnScore)} pts (total ${formatNumber(event.cumulative)}).`
    case 'bust':
      return `✗ ${event.player} fait broucouille.`
    case 'downgrade':
      return event.from !== event.to
        ? `📉 ${event.player} chute de ${formatNumber(event.from)} à ${formatNumber(event.to)} pts.`
        : null
    case 'card-played':
      return `🃏 ${event.player} joue ${findCard(event.cardId)?.name ?? event.cardId}.`
    case 'magic-number':
      return `🔮 ${event.player} déclenche ${event.name ?? 'un nombre magique'}.`
    case 'table-event':
      return `🌍 Événement : ${event.name ?? findTableEvent(event.eventId)?.name ?? event.eventId}.`
    case 'achievement':
      return `🏆 ${event.player} débloque ${event.name ?? findAchievement(event.achievementId)?.name ?? event.achievementId}.`
    case 'red-zone':
      return `🚨 ${event.player} entre en Zone Rouge !`
    case 'bomb-exploded':
      return `💥 La bombe explose sur ${event.player} (${formatNumber(event.from)} → ${formatNumber(event.to)}).`
    case 'crown-changed':
      return `👑 ${event.player} prend la Couronne.`
    case 'bounty-claimed':
      return `👑 ${event.hunter} empoche la prime sur ${event.leader}.`
    case 'boomerang':
      return `🪃 ${event.player} renvoie la carte sur ${event.attacker}.`
    case 'pandora-curse':
      return `📦 ${event.player} subit la malédiction de Pandore.`
    case 'escalation-changed':
      return `🔥 Escalade ×${event.multiplier} déclenchée par ${event.player} (${formatNumber(event.threshold)} pts) !`
    default:
      return null
  }
}

export const buildFeedEntries = (events) => {
  if (!Array.isArray(events)) return []
  return events
    .filter((event) => SILENT_EVENT_TYPES.has(event?.type))
    .map(formatFeedEvent)
    .filter(Boolean)
}

export const buildFullLogEntries = (events) => {
  if (!Array.isArray(events)) return []
  const entries = []
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const message = formatFeedEvent(events[i])
    if (message) {
      entries.push({ id: `log-${i}`, message })
    }
  }
  return entries
}
