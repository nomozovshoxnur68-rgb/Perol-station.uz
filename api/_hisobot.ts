/**
 * Telegram bot hisobotlari: kunlik, oylik, kunma-kun va chiqimlar (sof funksiyalar — testlanadi).
 *
 * Bu yerda faqat ko'rinish: raqamlar bazadan (private.telegram_report) tayyor keladi, ular saytdagi
 * Hisobotlar va Rahbar paneli bilan bir xil funksiyalarda hisoblanadi.
 *   Natija    = savdo + boshqa kirim − hamma chiqim (yoqilg'i xaridi ham)
 *   Sof foyda = savdo − sotilgan yoqilg'ining tannarxi + boshqa kirim − xarajat (Rahbar panelidagidek)
 *
 * Nomi "_" bilan boshlangani uchun Vercel bu faylni alohida manzil qilib ochmaydi.
 */

export const UNITS: Record<string, string> = { l: 'litr', m3: 'm³', kg: 'kg' }
export const METHODS = { cash: 'naqd', card: 'karta', transfer: 'oʻtkazma' } as const

export const round = (value: number, digits: number) =>
  Math.round(value * 10 ** digits) / 10 ** digits
/** 1234567.5 → "1 234 567,5" */
export const spaced = (value: unknown, digits = 2) => {
  const [whole, rest] = String(round(Number(value), digits)).split('.')
  return whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (rest ? `,${rest}` : '')
}
export const money = (value: unknown) => `${spaced(value)} soʻm`
export const dayText = (day: string) => day.split('-').reverse().join('.')

export interface Button {
  text: string
  callback_data: string
  /** Telegram'dagi rangi: yashil, qizil yoki koʻk (eski ilovada — oddiy tugma) */
  style?: 'success' | 'danger' | 'primary'
}
/** Matnning bezalgan boʻlagi; oʻrni UTF-16 birliklarida — JS satr uzunligi bilan bir xil */
export interface Entity {
  type: 'bold' | 'pre'
  offset: number
  length: number
}
export interface BotReply {
  text: string
  keyboard: Button[][]
  entities?: Entity[]
  /** Xabar bilan pastdagi doimiy menyu ham chiqsin */
  menu?: boolean
}

// ─── Qaysi hisobot soʻralgani ─────────────────────────────────────────────────

/** kun · oy · kunma-kun · kunning kirim-chiqimlari · oyning chiqimlari */
export const VIEWS = ['day', 'month', 'days', 'moves', 'spent'] as const
export type View = (typeof VIEWS)[number]
/** day — soʻralgan kun; oylik koʻrinishlarda — shu oyning istalgan kuni */
export interface Ask {
  view: View
  day: string
}
export const CODES = { day: 'd', month: 'm', days: 'l', moves: 'x', spent: 'y' } as const

export const shift = (day: string, days: number) =>
  new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10)
const firstOf = (day: string) => `${day.slice(0, 7)}-01`
/** Keyingi (+1) yoki oldingi (−1) oyning 1-kuni */
export function monthShift(day: string, step: number): string {
  const [year, month] = day.split('-').map(Number)
  return new Date(Date.UTC(year!, month! - 1 + step, 1)).toISOString().slice(0, 10)
}
const lastOf = (day: string) => shift(monthShift(day, 1), -1)
const realDay = (day: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(day) &&
  !Number.isNaN(Date.parse(day)) &&
  shift(day, 0) === day &&
  day >= '2020-01-01'

const MONTHS = [
  'yanvar',
  'fevral',
  'mart',
  'aprel',
  'may',
  'iyun',
  'iyul',
  'avgust',
  'sentabr',
  'oktabr',
  'noyabr',
  'dekabr',
]
const WEEKDAYS = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba']
const SHORT_WEEKDAYS = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh']
const weekday = (day: string) => new Date(Date.parse(day)).getUTCDay()
const monthName = (day: string) => MONTHS[Number(day.slice(5, 7)) - 1]!
const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)
const monthTitle = (day: string) => `${capital(monthName(day))} ${day.slice(0, 4)}`

/** Pastdagi doimiy menyu: bosilsa, shu yozuvning oʻzi xabar boʻlib keladi */
export const MENU = {
  today: '📊 Bugun',
  yesterday: '📅 Kecha',
  month: '🗓 Shu oy',
  days: '📆 Kunma-kun',
  station: '⛽ Zapravka',
  help: '❓ Yordam',
} as const
export const MENU_KEYBOARD = {
  keyboard: [
    [
      { text: MENU.today, style: 'primary' },
      { text: MENU.yesterday, style: 'primary' },
    ],
    [{ text: MENU.month }, { text: MENU.days }],
    [{ text: MENU.station }, { text: MENU.help }],
  ],
  resize_keyboard: true,
  is_persistent: true,
  input_field_placeholder: 'Chek rasmi yoki matn yuboring',
}

/** Soʻzlarni solishtirish uchun: kichik harf, bitta xil tutuq belgisi, belgi va emojisiz */
export const plain = (words: string) =>
  words
    .toLowerCase()
    .replace(/[ʻʼ‘’`´]/g, "'")
    .replace(/[^\p{L}\p{N}'./-]+/gu, ' ')
    .trim()

const PHRASES: [RegExp, View, 'today' | 'yesterday' | 'before' | 'month' | 'last'][] = [
  [/^(bugun(gi)?|бугун(ги)?|сегодня|kunlik|кунлик)$/, 'day', 'today'],
  [/^(kecha(gi)?|кеча(ги)?|вчера)$/, 'day', 'yesterday'],
  [/^(avvalgi kun|o'tgan kun)$/, 'day', 'before'],
  [/^((shu|bu) oy(gi)?|(шу|бу) ой(ги)?|oylik|ойлик|этот месяц)$/, 'month', 'month'],
  [/^(o'tgan oy(gi)?|ўтган ой(ги)?|прошлый месяц)$/, 'month', 'last'],
  [/^(kunma[- ]kun|kun ?ba(y|-)?( ?kun)?|кунма[- ]кун|kunlar)$/, 'days', 'month'],
  [/^(chiqim(lar)?|xarajat(lar)?|чиқим(лар)?|харажат(лар)?)$/, 'spent', 'month'],
]

/**
 * Qisqa soʻrov AI'siz tushuniladi: "kecha", "shu oy", "dekabr", "25.12", "25-dekabr", "hisobot".
 * Faqat butun xabar shu soʻzlardan iborat boʻlsa — aks holda null (bu yozuv yoki savol).
 */
export function askFrom(words: string, today: string): Ask | null {
  const short = plain(words)
    .replace(/\s*(hisobot(i|lar|lari)?|hisob(i)?|ҳисобот(и|лар)?|отчет|отчёт)$/u, '')
    .trim()
  if (short === '') return plain(words) === '' ? null : { view: 'day', day: today }
  const days = { today, yesterday: shift(today, -1), before: shift(today, -2) }
  for (const [pattern, view, when] of PHRASES) {
    if (!pattern.test(short)) continue
    if (when === 'month') return { view, day: today }
    if (when === 'last') return { view, day: monthShift(today, -1) }
    return { view, day: days[when] }
  }
  const pad = (value: string) => value.padStart(2, '0')
  // Yili aytilmagan sana kelajakda chiqsa — oʻtgan yilniki
  const past = (year: string | undefined, rest: string) => {
    if (year) return `${year.length === 2 ? `20${year}` : year}-${rest}`
    const own = `${today.slice(0, 4)}-${rest}`
    return own > today ? `${Number(today.slice(0, 4)) - 1}-${rest}` : own
  }
  const noMonthWord = short.replace(/ oy(i|ning|gi|ida)?$/, '')
  const date = /^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{4}|\d{2}))?$/.exec(short)
  const named = /^(?:(\d{1,2})[- ])?([a-z]+)(?: (\d{4}))?$/.exec(noMonthWord)
  let day: string | null = null
  let view: View = 'day'
  if (date) day = past(date[3], `${pad(date[2]!)}-${pad(date[1]!)}`)
  else if (named) {
    const month = MONTHS.indexOf(named[2]!.replace(/(ning|dagi|gi)$/, '')) + 1
    if (month === 0) return null
    day = past(named[3], `${pad(String(month))}-${pad(named[1] ?? '1')}`)
    if (!named[1]) view = 'month'
  }
  return day && realDay(day) && day <= today ? { view, day } : null
}

const MONTHLY = new Set<View>(['month', 'days', 'spent'])

/** Hisobot davri va solishtirish davri (oldingi kun yoki oʻtgan oyning shu kunlari) */
export function spanOf({ view, day }: Ask, today: string) {
  if (!MONTHLY.has(view)) {
    return { from: day, to: day, before_from: shift(day, -1), before_to: shift(day, -1) }
  }
  const from = firstOf(day)
  const whole = lastOf(day)
  const before = monthShift(day, -1)
  const end = lastOf(before)
  // Oy tugamagan boʻlsa — oʻtgan oyning ham shuncha kuni
  const same = `${before.slice(0, 7)}-${today.slice(8)}`
  return {
    from,
    to: whole > today ? today : whole,
    before_from: before,
    before_to: whole > today && same < end ? same : end,
  }
}

const button = (text: string, ask: Ask, branch: string, extra: Partial<Button> = {}): Button => ({
  text,
  callback_data: `r:${CODES[ask.view]}:${ask.day}:${branch}`,
  ...extra,
})
/** Yozuv ostidagi tugma: hisobot yangi xabar boʻlib keladi, "Bekor qilish" joyida qoladi */
export const freshButton = (text: string, ask: Ask, branch: string): Button => {
  const same = button(text, ask, branch)
  return { ...same, callback_data: same.callback_data.replace(/^r/, 'n') }
}
/** "d:2027-01-02" → soʻrov; buzilgan yoki kelajakdagi sana — null */
export function askFromButton(code: string, day: string, today: string): Ask | null {
  const view = VIEWS.find((name) => CODES[name] === code)
  return view && realDay(day) && day <= today ? { view, day } : null
}

// ─── Bazadan kelgan hisobot ───────────────────────────────────────────────────

type Num = number | string | null
export interface ReportDay {
  day: string
  fuel_total: Num
  fuel_cash: Num
  fuel_card: Num
  fuel_transfer: Num
  fuel_credit: Num
  income_total: Num
  income_cash: Num
  income_card: Num
  income_transfer: Num
  expense_total: Num
  fuels: { fuel_category_id: string; quantity: Num; amount: Num }[]
}
export interface Report {
  branch_id: string
  place: string
  today: string
  from: string
  to: string
  days: ReportDay[]
  before: { fuel_total: Num; expense_total: Num } | null
  fuels: { id: string; name: string; unit: string }[]
  profit: {
    profit: Num
    complete: boolean
    fuel_purchase: Num
    expenses: { name_uz: string | null; amount: Num; count: Num }[] | null
  } | null
  cash: { expected: Num } | null
  entries:
    | {
        type: 'expense' | 'income'
        amount: Num
        method: string | null
        at: string
        category: string | null
        note: string | null
        recipient: string | null
      }[]
    | null
}

interface Totals {
  fuel: number
  other: number
  expense: number
  net: number
  cash: number
  card: number
  transfer: number
  credit: number
}
const totalsOf = (day: ReportDay): Totals => {
  const fuel = Number(day.fuel_total)
  const other = Number(day.income_total)
  const expense = Number(day.expense_total)
  return {
    fuel,
    other,
    expense,
    net: fuel + other - expense,
    cash: Number(day.fuel_cash) + Number(day.income_cash),
    card: Number(day.fuel_card) + Number(day.income_card),
    transfer: Number(day.fuel_transfer) + Number(day.income_transfer),
    credit: Number(day.fuel_credit),
  }
}
const sum = (rows: Totals[]): Totals =>
  rows.reduce(
    (all, row) => {
      for (const key of Object.keys(all) as (keyof Totals)[]) all[key] += row[key]
      return all
    },
    { fuel: 0, other: 0, expense: 0, net: 0, cash: 0, card: 0, transfer: 0, credit: 0 },
  )
const active = (row: Totals) => row.fuel !== 0 || row.other !== 0 || row.expense !== 0

/** Telegram chegarasi — 4096 belgi; ortigʻi sigʻmaydi */
const LIMIT = 3900

/** Matnni qator-qator yigʻadi va qalin/jadval joylarini belgilab boradi */
function page() {
  let text = ''
  const entities: Entity[] = []
  const fits = (line: string) => text.length + line.length < LIMIT
  const add = (line: string, type?: Entity['type']) => {
    if (!fits(line)) return
    // Boʻsh qator bezalmaydi: Telegram uzunligi 0 boʻlgan boʻlakni qabul qilmaydi
    if (type && line !== '') entities.push({ type, offset: text.length, length: line.length })
    text += `${line}\n`
  }
  return {
    fits,
    line: (line = '') => add(line),
    bold: (line: string) => add(line, 'bold'),
    table: (lines: string[]) => add(lines.join('\n'), 'pre'),
    done: (keyboard: Button[][]): BotReply => ({
      text: text.trimEnd(),
      entities,
      keyboard: keyboard.filter((row) => row.length > 0),
    }),
  }
}
type Page = ReturnType<typeof page>

/** Sotilgan yoqilgʻi turlari: miqdor va summa (koʻp pul keltirgani birinchi) */
function fuelLines(out: Page, report: Report) {
  const totals = new Map<string, { quantity: number; amount: number }>()
  for (const item of report.days.flatMap((day) => day.fuels)) {
    const own = totals.get(item.fuel_category_id) ?? { quantity: 0, amount: 0 }
    own.quantity += Number(item.quantity)
    own.amount += Number(item.amount)
    totals.set(item.fuel_category_id, own)
  }
  for (const [id, own] of [...totals].sort((a, b) => b[1].amount - a[1].amount)) {
    const fuel = report.fuels.find((row) => row.id === id)
    const unit = UNITS[fuel?.unit ?? ''] ?? ''
    out.line(
      `   • ${fuel?.name.trim() ?? 'Yoqilgʻi'}: ${spaced(own.quantity)} ${unit} — ${money(own.amount)}`,
    )
  }
}

/** Savdo, kirim, chiqim, natija va pul qanday tushgani — kunlik va oylikda bir xil */
function mainLines(out: Page, report: Report, all: Totals) {
  out.bold(`💰 Savdo: ${money(all.fuel)}`)
  fuelLines(out, report)
  out.bold(`➕ Boshqa kirim: ${money(all.other)}`)
  out.bold(`➖ Chiqim: ${money(all.expense)}`)
  out.bold(`🟰 Natija: ${money(all.net)}`)
  out.line('   savdo + kirim − chiqim')
  out.line()
  out.line(`💵 Naqd tushum: ${money(all.cash)}`)
  out.line(`💳 Terminal: ${money(all.card)}`)
  if (all.transfer !== 0) out.line(`🏦 Oʻtkazma: ${money(all.transfer)}`)
  if (all.credit !== 0) out.line(`🤝 Nasiyaga: ${money(all.credit)}`)
  if (all.cash < -1) {
    out.line('⚠️ Terminal savdodan koʻp: savdo toʻliq yozilmagan boʻlishi mumkin.')
  }
}

/** Kirim narxi kiritilmagan yoqilgʻi boʻlsa foyda toʻliq emas — notoʻgʻri raqam koʻrsatilmaydi */
function profitLine(out: Page, report: Report) {
  const { profit } = report
  if (!profit || profit.profit === null) return
  out.line(
    profit.complete
      ? `📈 Sof foyda: ${money(profit.profit)}`
      : '📈 Sof foyda: hali hisoblab boʻlmaydi (yoqilgʻining kelish narxi toʻliq kiritilmagan)',
  )
}

function changeLine(out: Page, now: number, before: Num | undefined, than: string) {
  const past = Number(before ?? 0)
  if (past <= 0 || now <= 0) return
  const percent = Math.round(((now - past) / past) * 100)
  // Oldingi davr deyarli yozilmagan (hisob endi boshlangan) — solishtirish chalgʻitadi
  if (percent > 300) return
  const arrow = percent > 0 ? '🔺' : percent < 0 ? '🔻' : '▫️'
  const word = percent > 0 ? `${percent}% koʻp` : percent < 0 ? `${-percent}% kam` : 'bir xil'
  out.line(`${arrow} Savdo ${than} ${word}`)
}

/** Oldingi va keyingi davr (kelajak — yoʻq) */
function stepRow(report: Report, ask: Ask): Button[] {
  const { branch_id: branch, today } = report
  const go = (day: string, label: string) => button(label, { view: ask.view, day }, branch)
  if (!MONTHLY.has(ask.view)) {
    const [back, next] = [shift(ask.day, -1), shift(ask.day, 1)]
    return [
      go(back, `◀️ ${dayText(back).slice(0, 5)}`),
      ...(next <= today ? [go(next, `${dayText(next).slice(0, 5)} ▶️`)] : []),
    ]
  }
  const [back, next] = [monthShift(ask.day, -1), monthShift(ask.day, 1)]
  return [
    go(back, `◀️ ${capital(monthName(back))}`),
    ...(next <= today ? [go(next, `${capital(monthName(next))} ▶️`)] : []),
  ]
}

// ─── Koʻrinishlar ─────────────────────────────────────────────────────────────

function dayView(report: Report, clock: string): BotReply {
  const { from: day, today, branch_id: branch } = report
  const out = page()
  const all = sum(report.days.map(totalsOf))
  out.bold(day === today ? `📊 Bugungi hisobot (soat ${clock} holati)` : '📊 Kunlik hisobot')
  out.line(`⛽ ${report.place} · ${dayText(day)}, ${WEEKDAYS[weekday(day)]}`)
  out.line()
  if (!active(all)) out.line('Bu kunga hali savdo, kirim yoki chiqim kiritilmagan.')
  else {
    mainLines(out, report, all)
    if (report.cash?.expected != null) {
      out.line(`🧮 Kassada boʻlishi kerak: ${money(report.cash.expected)}`)
    }
    out.line()
    profitLine(out, report)
    // Kun tugamagan boʻlsa kechagi toʻliq kun bilan solishtirish chalgʻitadi
    if (day !== today) {
      changeLine(out, all.fuel, report.before?.fuel_total, 'oldingi kunga nisbatan')
    }
  }
  return out.done([
    stepRow(report, { view: 'day', day }),
    (report.entries ?? []).length > 0
      ? [button('🧾 Kirim va chiqimlar', { view: 'moves', day }, branch)]
      : [],
    [
      button(`🗓 ${capital(monthName(day))}`, { view: 'month', day }, branch),
      button('📆 Kunma-kun', { view: 'days', day }, branch),
    ],
    day === today ? [button('🔄 Yangilash', { view: 'day', day }, branch)] : [],
  ])
}

/** Hisob boshlangandan keyingi savdosiz kunlar (bugun hali tugamagan — sanalmaydi) */
function missingDays(report: Report): string[] {
  const first = report.days.findIndex((day) => active(totalsOf(day)))
  if (first < 0) return []
  return report.days
    .slice(first)
    .filter((day) => day.day < report.today && Number(day.fuel_total) === 0)
    .map((day) => String(Number(day.day.slice(8))))
}

const monthHead = (out: Page, title: string, report: Report) => {
  out.bold(`${title} — ${monthTitle(report.from)}`)
  const last = Number(report.to.slice(8))
  const part =
    report.to < lastOf(report.from) ? ` · ${last === 1 ? '1-kun' : `1–${last}-kunlar`}` : ''
  out.line(`⛽ ${report.place}${part}`)
  out.line()
}

function monthView(report: Report): BotReply {
  const { from: day, branch_id: branch } = report
  const out = page()
  const rows = report.days.map((row) => ({ day: row.day, ...totalsOf(row) }))
  const all = sum(report.days.map(totalsOf))
  monthHead(out, '🗓 Oylik hisobot', report)
  if (!active(all)) out.line('Bu oyga hali savdo, kirim yoki chiqim kiritilmagan.')
  else {
    mainLines(out, report, all)
    out.line()
    profitLine(out, report)
    const sold = rows.filter((row) => row.fuel > 0 && row.day < report.today)
    if (sold.length > 1) {
      const best = sold.reduce((top, row) => (row.fuel > top.fuel ? row : top))
      const average = sold.reduce((total, row) => total + row.fuel, 0) / sold.length
      out.line(`📊 Kuniga oʻrtacha savdo: ${money(round(average, 0))}`)
      out.line(`🏆 Eng koʻp savdo: ${dayText(best.day).slice(0, 5)} — ${money(best.fuel)}`)
    }
    const whole = report.to === lastOf(report.from)
    changeLine(
      out,
      all.fuel,
      report.before?.fuel_total,
      whole ? 'oʻtgan oyga nisbatan' : 'oʻtgan oyning shu kunlariga nisbatan',
    )
    const missing = missingDays(report)
    if (missing.length > 0) out.line(`⚠️ Savdo kiritilmagan kunlar: ${missing.join(', ')}`)
  }
  return out.done([
    stepRow(report, { view: 'month', day }),
    [
      button('📆 Kunma-kun', { view: 'days', day }, branch),
      button('🧾 Chiqimlar', { view: 'spent', day }, branch),
    ],
  ])
}

/** Telefon ekraniga sigʻishi uchun jadval ming soʻmda; toʻliq raqam — tugma bosilganda */
const thousands = (value: number) => spaced(round(value / 1000, 0))

function daysView(report: Report): BotReply {
  const { from: day, branch_id: branch } = report
  const out = page()
  const all = sum(report.days.map(totalsOf))
  const rows = report.days
    .map((row) => ({ day: row.day, ...totalsOf(row) }))
    .filter((row) => active(row))
  monthHead(out, '📆 Kunma-kun', report)
  if (rows.length === 0) out.line('Bu oyga hali savdo, kirim yoki chiqim kiritilmagan.')
  else {
    // Uchta ustundan koʻpi telefonda sigʻmaydi: boshqa kirim boʻlmasa, oʻrniga natija chiqadi
    const columns: { head: string; key: 'fuel' | 'other' | 'expense' | 'net' }[] = [
      { head: 'Savdo', key: 'fuel' },
      ...(all.other !== 0 ? [{ head: 'Kirim', key: 'other' as const }] : []),
      { head: 'Chiqim', key: 'expense' },
      ...(all.other === 0 ? [{ head: 'Natija', key: 'net' as const }] : []),
    ]
    const table = [
      ['Kun', ...columns.map((column) => column.head)],
      ...rows.map((row) => [
        `${row.day.slice(8)} ${SHORT_WEEKDAYS[weekday(row.day)]}`,
        ...columns.map((column) => thousands(row[column.key])),
      ]),
    ]
    const widths = table[0]!.map((_, index) => Math.max(...table.map((row) => row[index]!.length)))
    const lines = table.map((row) =>
      row
        .map((cell, index) =>
          index === 0 ? cell.padEnd(widths[0]!) : cell.padStart(widths[index]!),
        )
        .join('  '),
    )
    const rule = '─'.repeat(lines[0]!.length)
    out.table([lines[0]!, rule, ...lines.slice(1)])
    out.line('Jadval ming soʻmda, jami esa toʻliq:')
    out.line()
    out.line(`💰 Savdo: ${money(all.fuel)}`)
    out.line(`➕ Boshqa kirim: ${money(all.other)}`)
    out.line(`➖ Chiqim: ${money(all.expense)}`)
    out.bold(`🟰 Natija: ${money(all.net)}`)
    out.line()
    out.line('Kunni batafsil koʻrish uchun raqamini bosing 👇')
  }
  const days = rows.map((row) =>
    button(String(Number(row.day.slice(8))), { view: 'day', day: row.day }, branch),
  )
  const calendar: Button[][] = []
  for (let i = 0; i < days.length; i += 7) calendar.push(days.slice(i, i + 7))
  return out.done([
    ...calendar,
    stepRow(report, { view: 'days', day }),
    [
      button('🗓 Oylik jami', { view: 'month', day }, branch),
      button('🧾 Chiqimlar', { view: 'spent', day }, branch),
    ],
  ])
}

/** Bir kunning kirim va chiqimlari bittalab */
function movesView(report: Report): BotReply {
  const { from: day, branch_id: branch } = report
  const out = page()
  const entries = report.entries ?? []
  const all = sum(report.days.map(totalsOf))
  out.bold(`🧾 Kirim va chiqimlar — ${dayText(day)}`)
  out.line(`⛽ ${report.place}`)
  let hidden = false
  for (const [type, title, total] of [
    ['expense', '➖ Chiqim', all.expense],
    ['income', '➕ Boshqa kirim', all.other],
  ] as const) {
    out.line()
    out.bold(`${title}: ${money(total)}`)
    const rows = entries.filter((entry) => entry.type === type)
    if (rows.length === 0) out.line('   yoʻq')
    for (const row of rows) {
      const about = [row.recipient, row.note, METHODS[row.method as keyof typeof METHODS]]
        .filter(Boolean)
        .join(' · ')
      const line = `• ${money(row.amount)} — ${row.category ?? 'turkumsiz'}${about ? ` (${about})` : ''}`
      // Oxirida jami va eslatmaga ham joy qoladi
      if (out.fits(`${line}${' '.repeat(200)}`)) out.line(line)
      else hidden = true
    }
  }
  if (hidden) {
    out.line()
    out.line('Roʻyxat uzun — qolganini saytda koʻring.')
  }
  return out.done([
    stepRow(report, { view: 'moves', day }),
    [
      button('📊 Kunlik hisobot', { view: 'day', day }, branch),
      button('🧾 Oylik chiqim', { view: 'spent', day }, branch),
    ],
  ])
}

/** Oyning chiqimlari turkum boʻyicha */
function spentView(report: Report): BotReply {
  const { from: day, branch_id: branch } = report
  const out = page()
  const all = sum(report.days.map(totalsOf))
  const rows = report.profit?.expenses ?? []
  monthHead(out, '🧾 Chiqimlar', report)
  out.bold(`➖ Jami chiqim: ${money(all.expense)}`)
  for (const row of rows) {
    const share = all.expense > 0 ? Math.round((Number(row.amount) / all.expense) * 100) : 0
    out.line(
      `• ${row.name_uz ?? 'Turkumsiz'}: ${money(row.amount)} (${share}%, ${Number(row.count)} ta)`,
    )
  }
  if (rows.length === 0) out.line('Bu oyda chiqim yoʻq.')
  return out.done([
    stepRow(report, { view: 'spent', day }),
    [
      button('🗓 Oylik jami', { view: 'month', day }, branch),
      button('📆 Kunma-kun', { view: 'days', day }, branch),
    ],
  ])
}

const RENDER: Record<View, (report: Report, clock: string) => BotReply> = {
  day: dayView,
  month: monthView,
  days: daysView,
  moves: movesView,
  spent: spentView,
}
/** clock — hozirgi vaqt (SS:DD): bugungi hisobot qaysi paytga tegishli ekani koʻrinsin */
export const renderReport = (view: View, report: Report, clock: string): BotReply =>
  RENDER[view](report, clock)
