// @vitest-environment jsdom
import { Bell } from 'lucide-react'
import { beforeEach, describe, expect, it } from 'vitest'
import { type AppNote, isUnseen, markSeen, readSeen, sortNotes } from './notifications'

const note = (id: string, level: AppNote['level'], sig = '1'): AppNote => ({
  id,
  to: '/',
  icon: Bell,
  level,
  title: id,
  sub: '',
  sig,
})

describe('bildirishnomalar', () => {
  beforeEach(() => localStorage.clear())

  it('eng muhimlari tepada, bir xil darajada kelgan tartibida', () => {
    const sorted = sortNotes([
      note('a', 'info'),
      note('b', 'warning'),
      note('c', 'critical'),
      note('d', 'warning'),
      note('e', 'critical'),
    ])
    expect(sorted.map((item) => item.id)).toEqual(['c', 'e', 'b', 'd', 'a'])
  })

  it('ko‘rilganlar foydalanuvchiga alohida saqlanadi', () => {
    const list = [note('faults', 'critical', '2:1'), note('credit', 'warning', '3')]
    expect(list.every((item) => isUnseen(item, readSeen('u1')))).toBe(true)
    markSeen('u1', list)
    expect(list.some((item) => isUnseen(item, readSeen('u1')))).toBe(false)
    // Boshqa foydalanuvchi uchun hali yangi
    expect(isUnseen(list[0]!, readSeen('u2'))).toBe(true)
  })

  it('holat o‘zgarsa — yana yangi', () => {
    markSeen('u1', [note('faults', 'critical', '2:1')])
    expect(isUnseen(note('faults', 'critical', '2:1'), readSeen('u1'))).toBe(false)
    expect(isUnseen(note('faults', 'critical', '3:1'), readSeen('u1'))).toBe(true)
  })

  it('buzilgan xotira yiqitmaydi', () => {
    localStorage.setItem('zapravka.notes.seen.u1', '{buzuq')
    expect(readSeen('u1')).toEqual({})
  })
})
