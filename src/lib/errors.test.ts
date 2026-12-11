import { describe, expect, it } from 'vitest'
import { AppError, toAppError } from './errors'

describe('toAppError', () => {
  it('bazadagi maxsus xabarlarni taniydi', () => {
    expect(toAppError({ message: 'LAST_ADMIN', code: 'P0001' }).code).toBe('lastAdmin')
    expect(toAppError({ message: 'ONLY_ADMIN_CAN_CHANGE_ROLE', code: '42501' }).code).toBe(
      'forbidden',
    )
    expect(
      toAppError({ message: 'new row violates row-level security policy for table "x"' }).code,
    ).toBe('forbidden')
    expect(toAppError({ message: 'violates check constraint', code: '23514' }).code).toBe(
      'invalidInput',
    )
  })

  it('yoqilgʻi va sotuv funksiyalarining xatolarini taniydi', () => {
    expect(toAppError({ message: 'TIME_IN_FUTURE', code: '22023' }).code).toBe('timeInFuture')
    expect(toAppError({ message: 'FUEL_CATEGORY_INACTIVE', code: '22023' }).code).toBe(
      'fuelUnavailable',
    )
    expect(toAppError({ message: 'FUEL_CATEGORY_NOT_FOUND', code: '22023' }).code).toBe(
      'fuelUnavailable',
    )
    expect(toAppError({ message: 'MULTI_LINE_SALE', code: '22023' }).code).toBe('multiLineSale')
    expect(toAppError({ message: 'NOT_ALLOWED', code: '42501' }).code).toBe('forbidden')
    expect(toAppError({ message: 'violates foreign key constraint', code: '23503' }).code).toBe(
      'inUse',
    )
    expect(toAppError({ message: 'violates RESTRICT setting', code: '23001' }).code).toBe('inUse')
    expect(toAppError({ message: 'duplicate key value', code: '23505' }).code).toBe('duplicate')
  })

  it('Supabase Auth xatolarini taniydi', () => {
    expect(toAppError({ code: 'weak_password', message: 'Password is too weak' }).code).toBe(
      'weakPassword',
    )
    expect(toAppError({ code: 'same_password', message: 'same' }).code).toBe('samePassword')
  })

  it('tarmoq xatolarini taniydi', () => {
    expect(toAppError(new TypeError('Failed to fetch')).code).toBe('network')
    expect(toAppError({ name: 'AuthRetryableFetchError', message: '' }).code).toBe('network')
  })

  it('migratsiya ishga tushirilmaganini taniydi (funksiya yoki jadval yoʻq)', () => {
    expect(toAppError({ code: 'PGRST202', message: 'Could not find the function' }).code).toBe(
      'migrationMissing',
    )
    expect(toAppError({ code: 'PGRST205', message: 'table not in schema cache' }).code).toBe(
      'migrationMissing',
    )
  })

  it('AppError oʻzgarmasdan qaytadi, nomaʼlumi — unknown', () => {
    const error = new AppError('demo')
    expect(toAppError(error)).toBe(error)
    expect(toAppError('nimadir').code).toBe('unknown')
  })
})
