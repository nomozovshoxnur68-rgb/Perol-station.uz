import { describe, expect, it } from 'vitest'
import ru from './locales/ru.json'
import uz from './locales/uz.json'

/** JSON ichidagi barcha kalitlarni "setup.checks.stack" ko'rinishida yig'adi */
function collectKeys(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) return [prefix]
  return Object.entries(value).flatMap(([key, child]) =>
    collectKeys(child, prefix ? `${prefix}.${key}` : key),
  )
}

function collectEmpty(value: unknown, prefix = ''): string[] {
  if (typeof value === 'string') return value.trim() === '' ? [prefix] : []
  if (typeof value !== 'object' || value === null) return [prefix]
  return Object.entries(value).flatMap(([key, child]) =>
    collectEmpty(child, prefix ? `${prefix}.${key}` : key),
  )
}

describe('tarjima fayllari', () => {
  it('oʻzbek va rus fayllarida kalitlar bir xil', () => {
    expect(collectKeys(ru).sort()).toEqual(collectKeys(uz).sort())
  })

  it('boʻsh tarjima yoʻq', () => {
    expect(collectEmpty(uz)).toEqual([])
    expect(collectEmpty(ru)).toEqual([])
  })
})
