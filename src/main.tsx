/**
 * Ilovaning kirish nuqtasi: index.html dagi <div id="root"> ichiga
 * butun React ilovani joylashtiradi.
 */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './i18n' // tillarni birinchi bo'lib yuklaymiz
import './styles/globals.css'
import { App } from './app/App'

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('index.html ichida <div id="root"> topilmadi')
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
