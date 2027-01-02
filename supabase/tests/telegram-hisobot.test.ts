import { describe, expect, it } from 'vitest'
import {
  askFrom,
  askFromButton,
  type BotReply,
  MENU,
  MENU_KEYBOARD,
  monthShift,
  renderReport,
  type Report,
  type ReportDay,
  shift,
  spanOf,
} from '../../api/_hisobot.ts'

/**
 * AK bosqich: bot hisobotlarining koʻrinishi (bazasiz). Raqamlar saytniki bilan bir xilligi —
 * telegram.test.ts da, haqiqiy baza bilan.
 */

const TODAY = '2027-01-15'
const BRANCH = '11111111-2222-3333-4444-555555555555'

const row = (day: string, patch: Partial<ReportDay> = {}): ReportDay => ({
  day,
  fuel_total: 0,
  fuel_cash: 0,
  fuel_card: 0,
  fuel_transfer: 0,
  fuel_credit: 0,
  income_total: 0,
  income_cash: 0,
  income_card: 0,
  income_transfer: 0,
  expense_total: 0,
  fuels: [],
  ...patch,
})
const sold = (day: string, cash: number, card: number, expense = 0) =>
  row(day, {
    fuel_total: cash + card,
    fuel_cash: cash,
    fuel_card: card,
    expense_total: expense,
    fuels: [{ fuel_category_id: 'f1', quantity: (cash + card) / 12_000, amount: cash + card }],
  })
const report = (days: ReportDay[], patch: Partial<Report> = {}): Report => ({
  branch_id: BRANCH,
  place: 'Sinov Gaz',
  today: TODAY,
  from: days[0]!.day,
  to: days.at(-1)!.day,
  days,
  before: null,
  fuels: [{ id: 'f1', name: 'AI-92', unit: 'l' }],
  profit: null,
  cash: null,
  entries: null,
  ...patch,
})
const labels = (reply: BotReply) => reply.keyboard.map((line) => line.map((item) => item.text))
/** Telegram qoidalari: uzunlik, tugma kodi 64 baytgacha, bezak matndan chiqmasin */
function valid(reply: BotReply) {
  expect(reply.text.length).toBeGreaterThan(0)
  expect(reply.text.length).toBeLessThanOrEqual(4096)
  expect(reply.text).not.toMatch(/NaN|undefined|null|Infinity/)
  const buttons = reply.keyboard.flat()
  expect(buttons.length).toBeLessThanOrEqual(100)
  for (const item of buttons) {
    expect(Buffer.byteLength(item.callback_data)).toBeLessThanOrEqual(64)
    const [, code, day, branch] = item.callback_data.split(':')
    expect(branch).toBe(BRANCH)
    expect(askFromButton(code!, day!, TODAY)).not.toBeNull()
  }
  for (const { offset, length } of reply.entities ?? []) {
    expect(length).toBeGreaterThan(0)
    expect(offset + length).toBeLessThanOrEqual(reply.text.length)
    const part = reply.text.slice(offset, offset + length)
    expect(part).toBe(part.trim())
  }
  return reply
}
const show = (view: Parameters<typeof renderReport>[0], data: Report) =>
  valid(renderReport(view, data, '14:20'))

describe('soʻrovni tushunish', () => {
  it('pastdagi menyu tugmalari va qisqa soʻzlar AIʼsiz tushuniladi', () => {
    const day = (value: string) => ({ view: 'day', day: value })
    const cases: [string, object | null][] = [
      [MENU.today, day(TODAY)],
      [MENU.yesterday, day('2027-01-14')],
      [MENU.month, { view: 'month', day: TODAY }],
      [MENU.days, { view: 'days', day: TODAY }],
      ['Hisobot', day(TODAY)],
      ['Bugungi hisobot', day(TODAY)],
      ['kecha', day('2027-01-14')],
      ['Oylik hisobot', { view: 'month', day: TODAY }],
      ['oʻtgan oy', { view: 'month', day: '2026-12-01' }],
      ["O'tgan oy hisoboti", { view: 'month', day: '2026-12-01' }],
      ['kun bay kun', { view: 'days', day: TODAY }],
      ['chiqimlar', { view: 'spent', day: TODAY }],
      ['кеча', day('2027-01-14')],
      // Yili aytilmagan: kelajakda chiqsa — oʻtgan yilniki
      ['25.12', day('2026-12-25')],
      ['5.1', day('2027-01-05')],
      ['25.12.2026', day('2026-12-25')],
      ['25.12.26', day('2026-12-25')],
      ['25-dekabr', day('2026-12-25')],
      ['3 yanvar 2027', day('2027-01-03')],
      ['dekabr', { view: 'month', day: '2026-12-01' }],
      ['Dekabr oyi hisoboti', { view: 'month', day: '2026-12-01' }],
      ['yanvar', { view: 'month', day: '2027-01-01' }],
    ]
    for (const [words, expected] of cases) {
      expect(askFrom(words, TODAY), words).toEqual(expected)
    }
  })

  it('yozuv yoki noaniq matn hisobot deb olinmaydi — AIʼga boradi', () => {
    for (const words of [
      '',
      '📷',
      'kecha avtomoykadan 300 ming tushdi',
      'bugun 92 dan 1200 litr sotildi',
      'xarajat 50 ming non',
      'dekabr uchun ijara 2 mln',
      '31.02',
      '45.12',
      '25.12.2030',
      '500',
      '12 litr',
    ]) {
      expect(askFrom(words, TODAY), words).toBeNull()
    }
  })

  it('tugma kodi: buzilgan, kelajakdagi yoki juda eski sana oʻtmaydi', () => {
    expect(askFromButton('d', '2027-01-15', TODAY)).toEqual({ view: 'day', day: TODAY })
    expect(askFromButton('d', '2027-01-16', TODAY)).toBeNull()
    expect(askFromButton('d', '2026-02-30', TODAY)).toBeNull()
    expect(askFromButton('d', "2026-01-01' or 1", TODAY)).toBeNull()
    expect(askFromButton('d', '1999-01-01', TODAY)).toBeNull()
    expect(askFromButton('q', '2027-01-15', TODAY)).toBeNull()
  })
})

describe('davr', () => {
  it('kun — oldingi kun bilan; toʻliq oy — oʻtgan toʻliq oy bilan', () => {
    expect(spanOf({ view: 'day', day: '2027-01-01' }, TODAY)).toEqual({
      from: '2027-01-01',
      to: '2027-01-01',
      before_from: '2026-12-31',
      before_to: '2026-12-31',
    })
    expect(spanOf({ view: 'month', day: '2026-12-20' }, TODAY)).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
      before_from: '2026-11-01',
      before_to: '2026-11-30',
    })
  })

  it('tugamagan oy — oʻtgan oyning shuncha kuni bilan (qisqa oyda — oxirigacha)', () => {
    expect(spanOf({ view: 'days', day: TODAY }, TODAY)).toEqual({
      from: '2027-01-01',
      to: TODAY,
      before_from: '2026-12-01',
      before_to: '2026-12-15',
    })
    expect(spanOf({ view: 'month', day: '2027-03-30' }, '2027-03-30')).toMatchObject({
      to: '2027-03-30',
      before_from: '2027-02-01',
      before_to: '2027-02-28',
    })
  })

  it('oy va kun surilishi: yil almashishi va kabisa yili', () => {
    expect(monthShift('2027-01-31', -1)).toBe('2026-12-01')
    expect(monthShift('2026-12-31', 1)).toBe('2027-01-01')
    expect(shift('2028-02-28', 1)).toBe('2028-02-29')
    expect(shift('2027-01-01', -1)).toBe('2026-12-31')
  })
})

describe('koʻrinish', () => {
  it('kunlik: savdo, kirim, chiqim, natija va toʻlov turi', () => {
    const reply = show(
      'day',
      report(
        [
          row('2027-01-14', {
            fuel_total: '3600000.00',
            fuel_cash: '2400000.00',
            fuel_card: '1000000.00',
            fuel_credit: '200000.00',
            income_total: '150000.00',
            income_cash: '150000.00',
            expense_total: '750000.50',
            fuels: [{ fuel_category_id: 'f1', quantity: '300.000', amount: '3600000.00' }],
          }),
        ],
        {
          before: { fuel_total: '3000000', expense_total: 0 },
          profit: { profit: 640_000, complete: true, fuel_purchase: 0, expenses: [] },
          cash: { expected: '1900000' },
          entries: [
            {
              type: 'expense',
              amount: '750000.50',
              method: 'cash',
              at: '2027-01-14T10:00:00+05:00',
              category: 'Ijara',
              note: null,
              recipient: null,
            },
          ],
        },
      ),
    )
    expect(reply.text).toBe(`📊 Kunlik hisobot
⛽ Sinov Gaz · 14.01.2027, payshanba

💰 Savdo: 3 600 000 soʻm
   • AI-92: 300 litr — 3 600 000 soʻm
➕ Boshqa kirim: 150 000 soʻm
➖ Chiqim: 750 000,5 soʻm
🟰 Natija: 2 999 999,5 soʻm
   savdo + kirim − chiqim

💵 Naqd tushum: 2 550 000 soʻm
💳 Terminal: 1 000 000 soʻm
🤝 Nasiyaga: 200 000 soʻm
🧮 Kassada boʻlishi kerak: 1 900 000 soʻm

📈 Sof foyda: 640 000 soʻm
🔺 Savdo oldingi kunga nisbatan 20% koʻp`)
    expect(labels(reply)).toEqual([
      ['◀️ 13.01', '15.01 ▶️'],
      ['🧾 Kirim va chiqimlar'],
      ['🗓 Yanvar', '📆 Kunma-kun'],
    ])
  })

  it('bugun: vaqti yoziladi, keyingi kun tugmasi va chalgʻituvchi solishtirish yoʻq', () => {
    const reply = show(
      'day',
      report([sold(TODAY, 500_000, 0)], {
        before: { fuel_total: 3_000_000, expense_total: 0 },
        profit: { profit: -100, complete: false, fuel_purchase: 0, expenses: [] },
      }),
    )
    expect(reply.text).toContain('soat 14:20 holati')
    expect(reply.text).not.toContain('nisbatan')
    expect(reply.text).toContain('hali hisoblab boʻlmaydi')
    expect(labels(reply)[0]).toEqual(['◀️ 14.01'])
    expect(labels(reply).at(-1)).toEqual(['🔄 Yangilash'])
  })

  it('oldingi davr deyarli yozilmagan boʻlsa — "1744% koʻp" kabi solishtirish yoʻq', () => {
    const before = (fuel_total: number | null) =>
      show(
        'day',
        report([sold('2027-01-14', 4_000_000, 0)], { before: { fuel_total, expense_total: 0 } }),
      ).text
    expect(before(1_000_000)).toContain('300% koʻp')
    expect(before(4_000_000)).toContain('bir xil')
    for (const value of [900_000, 0, null]) expect(before(value)).not.toContain('nisbatan')
  })

  it('boʻsh kun va boʻsh oy: nollar emas, tushunarli gap', () => {
    for (const view of ['day', 'month', 'days'] as const) {
      const reply = show(view, report([row('2027-01-01'), row('2027-01-02')]))
      expect(reply.text).toContain('hali savdo, kirim yoki chiqim kiritilmagan')
    }
    const first = show('spent', report([row('2027-01-01')])).text
    expect(first).toContain('chiqim yoʻq')
    expect(first).toContain('· 1-kun\n')
    expect(show('moves', report([row('2027-01-02')], { entries: [] })).text).toContain('yoʻq')
  })

  it('oylik: jami, oʻrtacha, eng koʻp savdo, savdosiz kunlar', () => {
    const reply = show(
      'month',
      report(
        [
          row('2027-01-01'),
          sold('2027-01-02', 1_000_000, 0),
          row('2027-01-03'),
          sold('2027-01-04', 2_000_000, 1_000_000, 500_000),
          sold(TODAY, 100_000, 0),
        ],
        { before: { fuel_total: 8_200_000, expense_total: 0 } },
      ),
    )
    expect(reply.text).toContain('🗓 Oylik hisobot — Yanvar 2027')
    expect(reply.text).toContain('⛽ Sinov Gaz · 1–15-kunlar')
    expect(reply.text).toContain('💰 Savdo: 4 100 000 soʻm')
    // Bugun hali tugamagan: oʻrtachaga kirmaydi, savdosiz kun deb ham sanalmaydi
    expect(reply.text).toContain('Kuniga oʻrtacha savdo: 2 000 000 soʻm')
    expect(reply.text).toContain('Eng koʻp savdo: 04.01 — 3 000 000 soʻm')
    expect(reply.text).toContain('🔻 Savdo oʻtgan oyning shu kunlariga nisbatan 50% kam')
    // Hisob boshlanishidan oldingi kun (1-yanvar) xato deb koʻrsatilmaydi
    expect(reply.text).toContain('Savdo kiritilmagan kunlar: 3')
    expect(labels(reply)).toEqual([['◀️ Dekabr'], ['📆 Kunma-kun', '🧾 Chiqimlar']])
  })

  it('kunma-kun: tekis jadval, har kunga tugma, jami toʻliq raqamda', () => {
    const days = Array.from({ length: 31 }, (_, index) =>
      sold(shift('2026-12-01', index), 90_000_000 + index, 10_000_000, 1_234_567),
    )
    const reply = show('days', report(days))
    const table = reply.entities!.find((item) => item.type === 'pre')!
    const lines = reply.text.slice(table.offset, table.offset + table.length).split('\n')
    expect(lines).toHaveLength(31 + 2)
    expect(new Set(lines.map((line) => line.length)).size).toBe(1)
    // Telefonda bir qatorga sigʻadi
    expect(lines[0]!.length).toBeLessThanOrEqual(32)
    expect(lines[0]).toMatch(/^Kun +Savdo +Chiqim +Natija$/)
    expect(lines[2]).toMatch(/^01 Se +100 000 +1 235 +98 765$/)
    expect(reply.text).toContain('💰 Savdo: 3 100 000 465 soʻm')
    expect(reply.keyboard.flat().filter((item) => /^\d+$/.test(item.text))).toHaveLength(31)
    expect(labels(reply)).toContainEqual(['◀️ Noyabr', 'Yanvar ▶️'])
  })

  it('kunma-kun: boshqa kirim boʻlsa — savdo, kirim, chiqim; yozuvsiz kunlar tashlanadi', () => {
    const reply = show(
      'days',
      report([
        row('2027-01-01'),
        row('2027-01-02', { income_total: 300_000, income_cash: 300_000 }),
        sold('2027-01-03', 1_000_000, 0, 200_000),
      ]),
    )
    expect(reply.text).toMatch(/Kun +Savdo +Kirim +Chiqim/)
    expect(reply.text).toMatch(/02 Sh +0 +300 +0\n/)
    expect(reply.text).not.toContain('01 Ju')
    expect(reply.text).toContain('🟰 Natija: 1 100 000 soʻm')
  })

  it('kirim-chiqimlar roʻyxati juda uzun boʻlsa ham xabar sigʻadi va bu aytiladi', () => {
    const entries = Array.from({ length: 80 }, (_, index) => ({
      type: index % 2 ? ('expense' as const) : ('income' as const),
      amount: 1_000_000 + index,
      method: 'cash',
      at: '2027-01-02T10:00:00+05:00',
      category: 'Uzun nomli xarajat turkumi',
      note: 'i'.repeat(80),
      recipient: 'k'.repeat(60),
    }))
    const reply = show('moves', report([sold('2027-01-02', 1, 0)], { entries }))
    expect(reply.text).toContain('qolganini saytda koʻring')
    expect(reply.text).toContain('➕ Boshqa kirim')
    const few = show('moves', report([sold('2027-01-02', 1, 0)], { entries: entries.slice(0, 2) }))
    expect(few.text).not.toContain('saytda')
    expect(few.text).toContain(`• 1 000 001 soʻm — Uzun nomli xarajat turkumi (${'k'.repeat(60)}`)
  })

  it('oy chiqimlari turkum boʻyicha, ulushi bilan', () => {
    const expenses = [
      { name_uz: 'Ijara', amount: '750000', count: 1 },
      { name_uz: null, amount: '250000', count: '3' },
    ]
    const reply = show(
      'spent',
      report([row('2027-01-01', { expense_total: 1_000_000 })], {
        profit: { profit: 0, complete: true, fuel_purchase: 0, expenses },
      }),
    )
    expect(reply.text).toContain('• Ijara: 750 000 soʻm (75%, 1 ta)')
    expect(reply.text).toContain('• Turkumsiz: 250 000 soʻm (25%, 3 ta)')
  })

  it('doimiy menyu: telefonga sigʻadigan qatorlar, ochiq turadi', () => {
    expect(MENU_KEYBOARD).toMatchObject({ resize_keyboard: true, is_persistent: true })
    const texts = MENU_KEYBOARD.keyboard.flat().map((item) => item.text)
    expect(texts.sort()).toEqual(Object.values(MENU).sort())
    expect(MENU_KEYBOARD.input_field_placeholder.length).toBeLessThanOrEqual(64)
  })
})
