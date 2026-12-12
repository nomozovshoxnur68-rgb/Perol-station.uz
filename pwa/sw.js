/* global self, caches, fetch, Response, URL, Request */
/**
 * Zapravka Manager — service worker: ilova internetsiz ham ochiladi.
 *
 * Bu fayl to'g'ridan-to'g'ri ishlatilmaydi: `npm run build` paytida vite.config.ts
 * (zapravka-sw) undan dist/sw.js yasaydi — pastdagi VERSION va PRECACHE qiymatlari o'rniga
 * versiya va ilova fayllari ro'yxati qo'yiladi.
 *
 * Qoidalar:
 *  - Sahifa (index.html): avval internetdan (4 soniya kutadi), bo'lmasa — saqlangan nusxa.
 *  - /assets/* (nomida xesh bor, o'zgarmaydi): avval xotiradan.
 *  - /api/*, Supabase, xarita, ob-havo — tegilmaydi (ma'lumot har doim serverdan, yoki
 *    ilovaning o'z xotirasidan — src/lib/queryPersist.ts).
 */
const VERSION = '__VERSION__'
const PRECACHE = __PRECACHE__
const SHELL = `zapravka-shell-${VERSION}`
const ASSETS = 'zapravka-assets'
const PAGE_TIMEOUT = 4000

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL)
      await shell.add(new Request('/index.html', { cache: 'reload' }))
      const assets = await caches.open(ASSETS)
      await Promise.all(
        PRECACHE.map(async (url) => {
          if (await assets.match(url)) return
          try {
            const response = await fetch(url, { cache: 'reload' })
            if (response.ok) await assets.put(url, response)
          } catch {
            // Bittasi yuklanmasa ham qolganlari saqlanadi; u kerak bo'lganda internetdan olinadi
          }
        }),
      )
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('zapravka-') && key !== SHELL && key !== ASSETS) await caches.delete(key)
      }
      // Eski versiyaning fayllari — joy egallamasin
      const wanted = new Set(PRECACHE.map((url) => new URL(url, self.location.origin).href))
      const assets = await caches.open(ASSETS)
      for (const request of await assets.keys()) {
        if (!wanted.has(request.url)) await assets.delete(request)
      }
      await self.clients.claim()
    })(),
  )
})

async function page(event) {
  const shell = await caches.open(SHELL)
  const network = fetch(event.request).then(async (response) => {
    const type = response.headers.get('content-type') || ''
    if (response.ok && type.includes('text/html')) await shell.put('/index.html', response.clone())
    return response
  })
  event.waitUntil(network.catch(() => undefined))
  const cached = await shell.match('/index.html')
  if (!cached) return network
  const timeout = new Promise((resolve) => setTimeout(() => resolve(null), PAGE_TIMEOUT))
  try {
    return (await Promise.race([network, timeout])) || cached
  } catch {
    return cached
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(ASSETS)
  const hit = await cache.match(request)
  if (hit) return hit
  const response = await fetch(request)
  if (response.ok) await cache.put(request, response.clone())
  return response
}

async function staleWhileRevalidate(event) {
  const cache = await caches.open(SHELL)
  const hit = await cache.match(event.request)
  const network = fetch(event.request).then(async (response) => {
    if (response.ok) await cache.put(event.request, response.clone())
    return response
  })
  if (hit) {
    event.waitUntil(network.catch(() => undefined))
    return hit
  }
  return network
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return
  if (url.pathname === '/sw.js' || url.pathname === '/auth-redirect.html') return
  if (request.mode === 'navigate') {
    event.respondWith(page(event).catch(() => Response.error()))
    return
  }
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(request))
    return
  }
  event.respondWith(staleWhileRevalidate(event))
})
