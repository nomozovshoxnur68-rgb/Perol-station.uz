import { describe, expect, it } from 'vitest'
import { initialsOf, loginPathFor, safeRedirectPath } from './redirect'

describe('safeRedirectPath', () => {
  it('ilova ichidagi manzilni qaytaradi', () => {
    expect(safeRedirectPath('/settings?tab=users')).toBe('/settings?tab=users')
  })

  it('tashqi va shubhali manzillarni rad etadi', () => {
    expect(safeRedirectPath(null)).toBe('/')
    expect(safeRedirectPath('https://evil.example')).toBe('/')
    expect(safeRedirectPath('//evil.example')).toBe('/')
    expect(safeRedirectPath('/\\evil.example')).toBe('/')
    expect(safeRedirectPath('/login?next=/x')).toBe('/')
  })
})

describe('loginPathFor', () => {
  it('bosh sahifadan — oddiy /login, boshqasidan — qaytish manzili bilan', () => {
    expect(loginPathFor('/', '')).toBe('/login')
    expect(loginPathFor('/settings', '?tab=users')).toBe('/login?next=%2Fsettings%3Ftab%3Dusers')
  })
})

describe('initialsOf', () => {
  it('ism va familiyaning bosh harflari', () => {
    expect(initialsOf('Shoxnur Nomozov', null)).toBe('SN')
    expect(initialsOf('admin', 'a@b.uz')).toBe('A')
    expect(initialsOf('  ', 'kassir@zapravka.uz')).toBe('K')
    expect(initialsOf('', null)).toBe('?')
    expect(initialsOf('Ольга Петрова', null)).toBe('ОП')
  })
})
