const formatDate = (date) =>
  new Date(date).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    // A date without a time is midnight UTC, still the day before west of Greenwich.
    timeZone: 'UTC',
  })

// The build stamps "2026-12-26 b6f3380" on a publication, "dev b6f3380" or "dev" on any other.
export const formatVersion = (stamp) => {
  const [origin, code] = stamp.split(' ')
  if (!code) return 'Version de développement'
  if (origin === 'dev') return `Version de développement, d’après ${code}`
  return `Version du ${formatDate(origin)} · ${code}`
}

// Read from the page itself, so a phone still running an older cached page names that one.
export const readVersionLabel = () =>
  formatVersion(document.querySelector('meta[name="app-version"]')?.content ?? 'dev')
