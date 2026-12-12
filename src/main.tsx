/**
 * Ilovaning kirish nuqtasi: index.html dagi <div id="root"> ichiga
 * butun React ilovani joylashtiradi.
 */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './i18n' // tillarni birinchi bo'lib yuklaymiz
import './styles/globals.css'
import { App } from './app/App'
import { startConnectionWatch } from './features/network/connection'
import { startPwa } from './pwa/pwa'

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('index.html ichida <div id="root"> topilmadi')
}

// Internet aloqasini kuzatish (tizim faqat internet bilan ishlaydi)
startConnectionWatch()
// "O'rnatish" taklifi va eski versiyaning internetsiz rejimini (service worker, xotira) tozalash
startPwa()

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
