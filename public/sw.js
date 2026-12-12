/* global self, caches */
/**
 * Zapravka Manager — eski service worker'ni o'chiruvchi fayl.
 *
 * Avvalgi versiya (N bosqich) saytni telefonda internetsiz ochish uchun service worker
 * o'rnatar edi. Endi tizim faqat internet bilan ishlaydi. Eski worker bu faylni o'zining
 * yangilanishi deb yuklab oladi va shu kod ishga tushadi:
 *  - barcha saqlangan nusxalar (sahifa va fayllar) o'chiriladi;
 *  - worker o'zini ro'yxatdan chiqaradi;
 *  - ochiq sahifalar bir marta qayta yuklanadi — endi har doim to'g'ridan-to'g'ri serverdan.
 * "fetch" tinglanmaydi: hech qanday so'rov ushlab qolinmaydi.
 */
self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(keys.map((key) => caches.delete(key)))
      await self.registration.unregister()
      const windows = await self.clients.matchAll({ type: 'window' })
      for (const client of windows) {
        client.navigate(client.url).catch(() => undefined)
      }
    })(),
  )
})
