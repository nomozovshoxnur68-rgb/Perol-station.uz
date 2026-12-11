import { broadcastResponseToMainFrame } from '@azure/msal-browser/redirect-bridge'

/**
 * Microsoft kirish oynasidan qaytgan javobni asosiy oynaga (Excel sahifasiga) uzatadi.
 * Sahifa: auth-redirect.html. Javob bo'lmasa (sahifa to'g'ridan-to'g'ri ochilgan) — xabar.
 */
broadcastResponseToMainFrame().catch(() => {
  const status = document.getElementById('status')
  if (status) status.textContent = 'Kirish javobi topilmadi. Bu oynani yopib, qayta urinib koʻring.'
})
