/**
 * Ilovaning kirish nuqtasi: index.html dagi <div id="root"> ichiga
 * butun React ilovani joylashtiradi.
 */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { i18nReady } from './i18n' // tillarni birinchi bo'lib yuklaymiz
import './styles/globals.css'
import { App } from './app/App'
import { startPreload } from './app/preload'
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
// Ochilayotgan sahifa kodi kirish tekshirilishi bilan bir vaqtda yuklanadi
startPreload()

// Ruscha matnlar alohida fayl: ular kelguncha kutiladi (kelmasa — o'zbekcha ochiladi)
// Aloqa yomon bo'lsa ham 3 soniyadan ortiq bo'sh ekran turmaydi: matnlar keyin almashadi
const waitLimit = new Promise((resolve) => setTimeout(resolve, 3_000))
void Promise.race([i18nReady, waitLimit])
  .catch(() => undefined)
  .then(() => {
    createRoot(rootElement).render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  })
