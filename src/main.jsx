import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.jsx'
import { prepopulateShellCache, registerServiceWorker } from './pwa/swRegistration.js'
import { publishUpdate } from './pwa/updateStore.js'
import './styles/sheet.css'

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('Root element not found')
}

if ('serviceWorker' in navigator) {
  prepopulateShellCache()
  registerServiceWorker(publishUpdate)
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>
)
