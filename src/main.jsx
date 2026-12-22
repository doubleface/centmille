import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.jsx'
import { SW_UPDATE_EVENT } from './pwa/cacheVersion.js'
import { prepopulateShellCache, registerServiceWorker } from './pwa/swRegistration.js'
import './styles/sheet.css'

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('Root element not found')
}

if ('serviceWorker' in navigator) {
  prepopulateShellCache()
  registerServiceWorker((applyUpdate) => {
    window.dispatchEvent(new CustomEvent(SW_UPDATE_EVENT, { detail: { applyUpdate } }))
  })
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>
)
