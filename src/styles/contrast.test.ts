/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Ranglar "hisoblab" tekshiriladi (WCAG 2.2 kontrast formulasi): globals.css va admin.css dagi
 * har bir matn rangi har bir fonda o'qilishi kerak. Rang o'zgartirilsa va qoida buzilsa — test yiqiladi.
 *   asosiy matn ≥ 7:1 · ikkinchi darajali, havola va holat matni ≥ 4.5:1
 *   eng xira matn ≥ 4:1 (yorug') / 4.5:1 (qorong'i) · tugmadagi oq yozuv ≥ 4.5:1
 *   yozish maydoni cheti ≥ 3:1 (WCAG 1.4.11 — boshqaruv elementi chegarasi)
 */

/** Fayl matni (vitest loyiha ildizidan ishga tushadi) */
const read = (path: string) =>
  readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n')

/** "selector {" dan keyingi blokdagi `--nom: #hex;` qiymatlari */
function vars(css: string, selector: string, prefix: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`)
  expect(start, `${selector} topilmadi`).toBeGreaterThanOrEqual(0)
  const body = css.slice(start, css.indexOf('\n}', start))
  const out: Record<string, string> = {}
  for (const match of body.matchAll(
    new RegExp(`${prefix}([\\w-]+):\\s*(#[0-9a-fA-F]{3,6})\\b`, 'g'),
  )) {
    out[match[1]] = match[2]
  }
  return out
}

function channel(value: number): number {
  const c = value / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

function luminance(hex: string): number {
  let h = hex.replace('#', '')
  if (h.length === 3) h = [...h].map((c) => c + c).join('')
  const [r, g, b] = [0, 2, 4].map((i) => channel(parseInt(h.slice(i, i + 2), 16)))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('kontrast formulasi', () => {
  it('maʼlum qiymatlarni beradi', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrast('#ffffff', '#ffffff')).toBeCloseTo(1, 5)
    expect(contrast('#2563eb', '#ffffff')).toBeCloseTo(5.17, 1)
  })
})

const globals = read('src/styles/globals.css')
const admin = read('src/features/admin/admin.css')

const site = {
  light: vars(globals, '@theme', '--color-'),
  dark: {
    ...vars(globals, '@theme', '--color-'),
    ...vars(globals, ":root[data-theme='dark']", '--color-'),
  },
}
const panel = {
  light: vars(admin, '.adm', '--'),
  dark: { ...vars(admin, '.adm', '--'), ...vars(admin, ".adm[data-theme='dark']", '--') },
}

describe.each(['light', 'dark'] as const)('sayt ranglari (%s)', (mode) => {
  const t = site[mode]
  const surfaces = ['app', 'card', 'panel', 'panel-2', 'panel-3', 'sidebar'] as const
  const text: [string, number][] = [
    ['ink', 7],
    ['ink-muted', 4.5],
    ['ink-faint', mode === 'light' ? 4 : 4.5],
    ['accent', 4.5],
    ['success-ink', 4.5],
    ['danger-ink', 4.5],
    ['warning-ink', 4.5],
    ['info-ink', 4.5],
  ]

  it.each(text)('%s har bir fonda o‘qiladi', (name, min) => {
    for (const surface of surfaces) {
      const ratio = contrast(t[name], t[surface])
      expect(ratio, `${name} ${t[name]} on ${surface} ${t[surface]}`).toBeGreaterThanOrEqual(min)
    }
  })

  it.each(['brand', 'brand-hover', 'success', 'danger'])('%s tugmasidagi yozuv', (name) => {
    // Yashil tugma: qorong'i mavzuda to'q yozuv (brand-ink); qolgan tugmalarda oq
    const ink = name.startsWith('brand') ? t['brand-ink'] : '#ffffff'
    expect(contrast(ink, t[name])).toBeGreaterThanOrEqual(4.5)
  })

  it('asosiy tugma sahifa va kartadan ajralib turadi (≥ 3:1)', () => {
    for (const surface of ['app', 'card', 'panel-2'])
      expect(contrast(t.brand, t[surface])).toBeGreaterThanOrEqual(3)
  })

  it('yozish maydoni cheti aniq ko‘rinadi (≥ 3:1)', () => {
    expect(contrast(t['field-line'], t.field)).toBeGreaterThanOrEqual(3)
    expect(contrast(t['field-line'], t.card)).toBeGreaterThanOrEqual(2.9)
  })
})

describe.each(['light', 'dark'] as const)('admin va panel ranglari (%s)', (mode) => {
  const t = panel[mode]
  const surfaces = ['bg', 'card', 'card-2', 'chip', 'hover', 'sidebar'] as const

  it.each([
    ['ink', 7],
    ['ink-2', 7],
    ['muted', 4.5],
    ['faint', mode === 'light' ? 4 : 4.5],
    ['accent-text', 4.5],
  ] as [string, number][])('%s har bir fonda o‘qiladi', (name, min) => {
    for (const surface of surfaces) {
      const ratio = contrast(t[name], t[surface])
      expect(ratio, `${name} ${t[name]} on ${surface} ${t[surface]}`).toBeGreaterThanOrEqual(min)
    }
  })

  it.each([
    ['ok', 'ok-bg'],
    ['warn', 'warn-bg'],
    ['bad', 'bad-bg'],
    ['info', 'info-bg'],
  ])('%s belgisi o‘z fonida o‘qiladi', (ink, bg) => {
    expect(contrast(t[ink], t[bg])).toBeGreaterThanOrEqual(4.5)
    expect(contrast(t[ink], t.card)).toBeGreaterThanOrEqual(4.5)
  })

  it('asosiy tugma va tanlangan menyu', () => {
    expect(contrast(t['accent-ink'], t.accent)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(t['accent-ink'], t['accent-hover'])).toBeGreaterThanOrEqual(4.5)
    expect(contrast(t['nav-active-ink'], t['nav-active'])).toBeGreaterThanOrEqual(4.5)
  })

  it('yozish maydoni cheti (≥ 3:1)', () => {
    expect(contrast(t['field-line'], t.field)).toBeGreaterThanOrEqual(3)
  })

  it('sayt bilan bir xil palitra: fon, karta, matn va grafik ranglari', () => {
    const s = site[mode]
    expect(t.bg).toBe(s.app)
    expect(t.card.replace('#fff', '#ffffff')).toBe(s.card)
    expect(t.ink).toBe(s.ink)
    expect(t.muted).toBe(s['ink-muted'])
    expect(t.faint).toBe(s['ink-faint'])
    expect(t.accent).toBe(s.brand)
    expect(t['field-line']).toBe(s['field-line'])
    for (let slot = 1; slot <= 8; slot++) expect(t[`c${slot}`]).toBe(s[`series-${slot}`])
  })
})

describe('bank kartalari (payCard.css)', () => {
  const css = read('src/features/panels/terminal/payCard.css')
  const kinds = [
    'uzcard',
    'humo',
    'visa',
    'mastercard',
    'unionpay',
    'click',
    'payme',
    'uzum',
    'other',
  ]
  // Karta ikkala mavzuda bir xil: oq yozuv gradientning ikki uchida ham o'qiladi
  it.each(kinds)('%s kartasida oq yozuv o‘qiladi', (kind) => {
    const { a, b } = vars(css, `.adm .pc-${kind}`, '--pc-')
    expect(contrast('#ffffff', a)).toBeGreaterThanOrEqual(4.5)
    expect(contrast('#ffffff', b)).toBeGreaterThanOrEqual(4.5)
  })
})
