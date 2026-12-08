import { describe, expect, it } from 'vitest'
import { distanceKm, formatDistance, mapEmbedUrl, parseCoordinates } from './geo'

describe('parseCoordinates', () => {
  it('oddiy juftlik', () => {
    expect(parseCoordinates('41.311081, 69.240562')).toEqual({ lat: 41.311081, lng: 69.240562 })
    expect(parseCoordinates(' 41.3 69.2 ')).toEqual({ lat: 41.3, lng: 69.2 })
    expect(parseCoordinates('41,311081; 69,240562')).toEqual({ lat: 41.311081, lng: 69.240562 })
  })

  it('Google Maps havolalari', () => {
    expect(
      parseCoordinates(
        'https://www.google.com/maps/place/X/@41.2995,69.2401,17z/data=!3d41.2996!4d69.2405',
      ),
    ).toEqual({ lat: 41.2996, lng: 69.2405 })
    expect(parseCoordinates('https://www.google.com/maps/@41.2995,69.2401,15z')).toEqual({
      lat: 41.2995,
      lng: 69.2401,
    })
    expect(parseCoordinates('https://maps.google.com/?q=41.2995,69.2401')).toEqual({
      lat: 41.2995,
      lng: 69.2401,
    })
  })

  it('Yandex havolasi: avval uzunlik, keyin kenglik', () => {
    expect(parseCoordinates('https://yandex.uz/maps/?ll=69.240562%2C41.311081&z=16')).toEqual({
      lat: 41.311081,
      lng: 69.240562,
    })
  })

  it('noto‘g‘ri matn — null', () => {
    expect(parseCoordinates('')).toBeNull()
    expect(parseCoordinates('Toshkent')).toBeNull()
    expect(parseCoordinates('95.1, 69.2')).toBeNull()
    expect(parseCoordinates('0, 0')).toBeNull()
  })
})

describe('distanceKm va formatDistance', () => {
  it('Toshkent — Samarqand taxminan 270 km', () => {
    const km = distanceKm({ lat: 41.2995, lng: 69.2401 }, { lat: 39.6542, lng: 66.9597 })
    expect(km).toBeGreaterThan(260)
    expect(km).toBeLessThan(280)
  })

  it('qisqa masofa metrda, uzog‘i km da', () => {
    expect(formatDistance(0.853, 'uz')).toBe('850 m')
    expect(formatDistance(2.345, 'uz')).toBe('2,3 km')
    expect(formatDistance(27.6, 'ru')).toBe('28 км')
  })
})

describe('mapEmbedUrl', () => {
  it('OpenStreetMap manzili, nuqta belgisi bilan', () => {
    const url = mapEmbedUrl({ lat: 41.3, lng: 69.24 })
    expect(url.startsWith('https://www.openstreetmap.org/export/embed.html?')).toBe(true)
    expect(url).toContain('marker=41.3%2C69.24')
  })
})
