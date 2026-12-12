/**
 * Ilovaning kirish nuqtasi: index.html dagi <div id="root"> ichiga
 * butun React ilovani joylashtiradi.
 */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './i18n' // tillarni birinchi bo'lib yuklaymiz
import './styles/globals.css'
import { App } from './app/App'
import { startPwa } from './pwa/pwa'

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('index.html ichida <div id="root"> topilmadi')
}

// Telefon ilovasi: internetsiz ochilish va "O'rnatish" taklifi
startPwa()

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
