import { describe, expect, it } from 'vitest'
import { inRange, kindTotals, readStatementFile, summarizeFile } from './importFiles'

const NOW = new Date('2026-12-20T12:00:00+05:00')
const CSV = [
  'Sana;Summa;Karta turi;RRN',
  '14.12.2026 10:00;100000;UZCARD;1',
  '15.12.2026 23:59;50000;HUMO;2',
  '16.12.2026 00:01;70000;;3',
  '25.12.2026 10:00;90000;HUMO;4',
  '01.01.2025 10:00;90000;HUMO;5',
].join('\n')

const file = (parts: BlobPart[], name: string) => new File(parts, name)

describe('faylni o‘qish', () => {
  it('CSV: ustunlar topiladi', async () => {
    const result = await readStatementFile(file([CSV], 'bank.csv'))
    expect(result.problem).toBeNull()
    expect(result.rows?.length).toBe(6)
  })

  it('windows-1251 dagi ruscha fayl ham o‘qiladi', async () => {
    // «Дата;Сумма» — cp1251 baytlari
    const head = new Uint8Array([0xc4, 0xe0, 0xf2, 0xe0, 0x3b, 0xd1, 0xf3, 0xec, 0xec, 0xe0])
    const result = await readStatementFile(file([head, '\n14.12.2026;5000'], 'bank.csv'))
    expect(result.problem).toBeNull()
  })

  it.each([
    ['eski .xls', new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0]), 'a.xls', 'old'],
    ['buzilgan .xlsx', new Uint8Array([0x50, 0x4b, 3, 4, 9, 9]), 'a.xlsx', 'read'],
    ['rasm', new Uint8Array([0x89, 0x50, 0x4e, 0x47]), 'a.png', 'type'],
    ['sarlavhasiz', 'salom;dunyo\n1;2', 'a.csv', 'header'],
  ])('%s — sababi aytiladi', async (_, body, name, problem) => {
    expect(await readStatementFile(file([body as BlobPart], name))).toMatchObject({
      rows: null,
      problem,
    })
  })
})

describe('yuklashdan oldingi hisob', () => {
  const summary = async (kind: 'visa' | null) => {
    const { rows } = await readStatementFile(file([CSV], 'bank.csv'))
    return summarizeFile(rows ?? [], kind, NOW)
  }

  it('kelajakdagi va eskirgan qatorlar olinmaydi, turi yo‘qlari sanaladi', async () => {
    expect(await summary(null)).toMatchObject({
      skipped: 2,
      unknown: 1,
      first: '2026-12-14',
      last: '2026-12-16',
    })
  })

  it('karta turi bo‘yicha jami; tanlangan tur faqat noma’lum qatorga beriladi', async () => {
    const { items } = await summary('visa')
    expect(kindTotals(items)).toEqual([
      { kind: 'uzcard', count: 1, net: 100_000 },
      { kind: 'humo', count: 1, net: 50_000 },
      { kind: 'visa', count: 1, net: 70_000 },
    ])
  })

  it('kunlar bo‘yicha chegara Toshkent vaqtida', async () => {
    const { items } = await summary(null)
    expect(inRange(items, '2026-12-15', '2026-12-15').map((item) => item.amount)).toEqual([50_000])
    expect(inRange(items, '', '')).toHaveLength(3)
  })
})
