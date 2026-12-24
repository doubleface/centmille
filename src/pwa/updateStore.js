// The registration can find a waiting update before React has mounted, so the update is kept
// here for whoever subscribes later.
let pendingUpdate = null
const listeners = new Set()

export const publishUpdate = (applyUpdate) => {
  pendingUpdate = applyUpdate
  for (const listener of listeners) listener()
}

export const getPendingUpdate = () => pendingUpdate

export const subscribeUpdate = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
