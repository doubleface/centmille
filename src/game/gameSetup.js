export const buildStartOptions = ({
  mode,
  diceMode,
  redZoneEnabled,
  shopEnabled,
  escalationEnabled,
  allowOvershootWin,
}) => {
  const options =
    mode === 'cent-mille'
      ? { mode, redZoneEnabled, shopEnabled, escalationEnabled, allowOvershootWin }
      : mode === 'dix-mille-bonus'
        ? { mode }
        : {}
  if (diceMode === 'virtual') options.diceMode = diceMode
  return Object.keys(options).length > 0 ? options : undefined
}

export const readGameSetup = (snapshot) => {
  const mode = snapshot.mode ?? 'quick-10k'
  const diceMode = snapshot.diceMode ?? 'physical'
  if (mode !== 'cent-mille') return { mode, diceMode }
  return {
    mode,
    diceMode,
    redZoneEnabled: Boolean(snapshot.redZoneEnabled),
    shopEnabled: Boolean(snapshot.shopEnabled),
    escalationEnabled: Boolean(snapshot.escalationEnabled),
    allowOvershootWin: Boolean(snapshot.allowOvershootWin),
  }
}
