import { describe, expect, it } from 'vitest'
import type { CameraDevice } from '@/features/ai/types'
import {
  cameraDraft,
  cameraInput,
  cameraJob,
  cleanTerminalNo,
  ipCameraFields,
  phoneCameraUrl,
  terminalNoValid,
  uniqueName,
} from './setup'

const camera = (patch: Partial<CameraDevice> = {}): CameraDevice => ({
  id: 'c',
  name: 'Kirish kamerasi',
  place: 'entrance',
  link: 'ip',
  pumpId: null,
  watchPost: null,
  watchEvery: 5,
  isActive: true,
  hasKey: true,
  keyHint: null,
  lastSeenAt: null,
  ...patch,
})

describe('kamera qoʻshish', () => {
  it('vazifa: raqam oʻqish joyi yoki ish joyini kuzatish', () => {
    expect(cameraJob(camera())).toBe('entrance')
    expect(cameraJob(camera({ place: 'other' }))).toBe('other')
    expect(cameraJob(camera({ place: 'other', watchPost: 'cashbox' }))).toBe('watch')
  })

  it('ish joyini kuzatadigan kamera: kolonka yozilmaydi, joy va oraliq saqlanadi', () => {
    const draft = { ...cameraDraft(null), job: 'watch' as const, name: ' Kassa ', pumpId: 'p1' }
    expect(cameraInput({ ...draft, post: 'office', every: 10 }, null)).toEqual({
      name: 'Kassa',
      place: 'other',
      link: 'phone',
      pumpId: null,
      watchPost: 'office',
      watchEvery: 10,
      isActive: true,
    })
  })

  it('tahrirlash: Smenalar boʻlimida biriktirilgan ish joyi yoʻqolmaydi', () => {
    const old = camera({ watchPost: 'gate', watchEvery: 15 })
    expect(cameraInput({ ...cameraDraft(old), name: 'Yangi nom' }, old)).toMatchObject({
      name: 'Yangi nom',
      place: 'entrance',
      link: 'ip',
      watchPost: 'gate',
      watchEvery: 15,
    })
    // Kuzatish vazifasi olib tashlansa — ish joyi ham olinadi
    const watch = camera({ place: 'other', watchPost: 'cashbox' })
    expect(cameraInput({ ...cameraDraft(watch), job: 'exit' }, watch)).toMatchObject({
      place: 'exit',
      watchPost: null,
    })
  })

  it('kolonka faqat kolonka oldidagi kamerada yoziladi', () => {
    const draft = { ...cameraDraft(null), name: 'K', pumpId: 'p1' }
    expect(cameraInput({ ...draft, job: 'pumps' }, null).pumpId).toBe('p1')
    expect(cameraInput({ ...draft, job: 'exit' }, null).pumpId).toBeNull()
  })

  it('tayyor nom band boʻlsa — raqam qoʻshiladi', () => {
    expect(uniqueName('Kirish kamerasi', [])).toBe('Kirish kamerasi')
    expect(uniqueName('Kirish kamerasi', ['kirish kamerasi ', 'Kirish kamerasi 2'])).toBe(
      'Kirish kamerasi 3',
    )
    expect(uniqueName('a'.repeat(80), []).length).toBeLessThanOrEqual(60)
  })

  it('telefon manzili: kalit "#" dan keyin — serverga yuborilmaydi', () => {
    const url = new URL(phoneCameraUrl('https://sayt.uz', 'kz_abc'))
    expect(url.pathname).toBe('/kamera-telefon')
    expect(url.search).toBe('')
    expect(url.hash).toBe('#kz_abc')
  })

  it('IP kamera maydonlari', () => {
    expect(ipCameraFields('https://sayt.uz', 'kz_abc')).toEqual({
      host: 'sayt.uz',
      port: '443',
      protocol: 'HTTPS',
      path: '/api/kamera?key=kz_abc',
    })
  })
})

describe('terminal raqami', () => {
  it('boʻsh joylar olinadi; qisqa yozuv — xato', () => {
    expect(cleanTerminalNo(' 9200 1234 ')).toBe('92001234')
    expect(cleanTerminalNo('TID: A-12')).toBe('TIDA-12')
    expect(terminalNoValid('')).toBe(true)
    expect(terminalNoValid('1')).toBe(false)
    expect(terminalNoValid('92001234')).toBe(true)
  })
})
