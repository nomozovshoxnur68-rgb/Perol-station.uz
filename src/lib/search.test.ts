import { describe, expect, it } from 'vitest'
import { matchesSearch, normalizeSearch } from './search'

describe('qidiruv', () => {
  it('tutuq belgilari va katta harflarni hisobga olmaydi', () => {
    expect(normalizeSearch('Yoqilgʻi')).toBe('yoqilgi')
    expect(normalizeSearch("YOQILG'I")).toBe('yoqilgi')
    expect(normalizeSearch('  Ma’lumot   bazasi ')).toBe('malumot bazasi')
  })

  it('har xil yozilgan soʻzni topadi', () => {
    expect(matchesSearch('Yoqilgʻi zaxirasi', "yoqilg'i")).toBe(true)
    expect(matchesSearch('Yoqilgʻi zaxirasi', 'yoqilgi')).toBe(true)
    expect(matchesSearch('Запасы топлива', 'ТОП')).toBe(true)
    expect(matchesSearch('Hisobotlar', 'kamera')).toBe(false)
  })

  it('boʻsh soʻrov hammasiga mos keladi', () => {
    expect(matchesSearch('Excel', '')).toBe(true)
    expect(matchesSearch('Excel', '   ')).toBe(true)
  })
})
