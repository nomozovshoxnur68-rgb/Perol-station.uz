import { describe, expect, it } from 'vitest'
import { formToPayload, rowToForm, validateFields } from './form'
import type { FieldDef } from './types'

const FIELDS: FieldDef[] = [
  { name: 'full_name', label: 'Ism', type: 'text', required: true, maxLength: 5 },
  { name: 'price', label: 'Narx', type: 'number', positive: true },
  { name: 'opened_at', label: 'Ochilgan', type: 'datetime' },
  { name: 'is_active', label: 'Faol', type: 'switch' },
  {
    name: 'closed_at',
    label: 'Yopilgan',
    type: 'datetime',
    visible: (values) => values.is_active === false,
  },
]

describe('admin forma yordamchilari', () => {
  it('bazadagi qatorni forma qiymatlariga oʻgiradi (vaqt — Toshkent boʻyicha)', () => {
    const values = rowToForm(FIELDS, {
      full_name: 'Ali',
      price: 5200.5,
      opened_at: '2026-12-07T04:30:00.000Z',
      is_active: true,
      closed_at: null,
    })
    expect(values).toEqual({
      full_name: 'Ali',
      price: '5200,5',
      opened_at: '2026-12-07T09:30',
      is_active: true,
      closed_at: '',
    })
  })

  it('yangi yozuv uchun standart qiymatlar', () => {
    expect(rowToForm(FIELDS, null, { is_active: true })).toEqual({
      full_name: '',
      price: '',
      opened_at: '',
      is_active: true,
      closed_at: '',
    })
  })

  it('formadan bazaga: boʻsh — null, son va vaqt oʻgiriladi, yashirin maydon tozalanadi', () => {
    const payload = formToPayload(FIELDS, {
      full_name: ' Ali ',
      price: '1 250,5',
      opened_at: '2026-12-07T09:30',
      is_active: true,
      closed_at: '2026-12-07T18:00',
    })
    expect(payload).toEqual({
      full_name: 'Ali',
      price: 1250.5,
      opened_at: '2026-12-07T04:30:00.000Z',
      is_active: true,
      closed_at: null,
    })
  })

  it('xatolarni topadi: majburiy, uzunlik, musbat son, notoʻgʻri vaqt', () => {
    expect(
      validateFields(FIELDS, {
        full_name: '',
        price: '0',
        opened_at: 'kecha',
        is_active: true,
        closed_at: '',
      }),
    ).toEqual({ full_name: 'required', price: 'mustBePositive', opened_at: 'dateInvalid' })
    expect(validateFields(FIELDS, { full_name: 'Aliyev', price: 'abc', is_active: false })).toEqual(
      {
        full_name: 'tooLong',
        price: 'numberInvalid',
      },
    )
  })
})
