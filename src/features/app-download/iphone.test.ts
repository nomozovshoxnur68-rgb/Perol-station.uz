// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * iPhone versiyasi — sayt "Bosh ekranga qo'shish" orqali ilova kabi o'rnatiladi
 * (APK iPhone'da ishlamaydi). Bu sozlamalar tushib qolsa, iPhone'da sayt oddiy Safari
 * sahifasi bo'lib ochiladi yoki belgisi chiqmaydi.
 */

const root = new URL('../../../', import.meta.url)
const read = (path: string) => readFileSync(new URL(path, root), 'utf8')
const html = read('index.html')

describe('iPhone: bosh ekrandan ilova kabi ochiladi', () => {
  it('index.html da iPhone sozlamalari bor', () => {
    expect(html).toContain('<meta name="apple-mobile-web-app-capable" content="yes" />')
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="Zapravka" />')
    expect(html).toContain('name="apple-mobile-web-app-status-bar-style"')
    expect(html).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png" />')
    // Ekran chekkasi (notch, pastki chiziq) hisobga olinadi
    expect(html).toContain('viewport-fit=cover')
  })

  it('manifest: alohida oyna, belgilar joyida', () => {
    const manifest = JSON.parse(read('public/manifest.webmanifest')) as {
      display: string
      start_url: string
      icons: { src: string }[]
    }
    expect(manifest.display).toBe('standalone')
    expect(manifest.start_url).toBe('/')
    for (const icon of manifest.icons) {
      expect(existsSync(new URL(`public${icon.src}`, root)), icon.src).toBe(true)
    }
    expect(existsSync(new URL('public/apple-touch-icon.png', root))).toBe(true)
  })
})
