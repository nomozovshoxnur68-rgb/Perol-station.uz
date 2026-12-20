import type { CellValue } from '@/lib/xlsx'
import type { TerminalKind } from '../types'
import { parseAmount, type StatementItem, type StatementResult } from './bankStatement'
import { maskCard } from './cards'

/**
 * Hisob raqami ko'chirmasi ("Детали" ustunli): to'lovning haqiqiy vaqti, terminali, RRN raqami,
 * kartasi va summasi bitta matn ichida keladi. Ikki xil yozuv tanilmoqda:
 *
 *   Uzcard: "… Покупка товаров на сумму 05.12.2026 10:42:11 TID: 30100001 RRN:100… ПК 150,000.00 8600…"
 *   Humo:   "… (05.12.2026 10:42:11 (…)) - Оплата на сумму 150,000.00 ПК 9860…, TID 12D001GA, RRN 100…"
 *
 * Shu fayldagi komissiya va "pul hisobga tushdi" qatorlari to'lov emas — sanalmaydi.
 * Maxfiylik: kartadan faqat oxirgi 4 raqam olinadi; hisob raqami, mijoz va do'kon nomi umuman
 * o'qilmaydi — brauzerdan tashqariga chiqmaydi.
 */

interface Payment {
  date: string
  time: string
  refund: boolean
  qr: boolean
  terminal: string
  rrn: string
  amount: string
  card: string
}

const UZCARD =
  /(Возврат покупки|Покупка) товаров на сумму\s+(TEZ QR\s+)?(\d{2}\.\d{2}\.\d{4})\s+(\d{2}:\d{2}:\d{2})/i
const HUMO =
  /\((\d{2}\.\d{2}\.\d{4})\s+(\d{2}:\d{2}:\d{2})\s*\([^)]*\)\)\s*-\s*(Отмена оплат\S*|Возврат\S*|Оплата)\s+на сумму\s+([\d.,\s]+?)\s+ПК\s*(\S*?),\s*TID\s*([0-9A-Za-z-]+),\s*RRN\s*(\d+)/i
/**
 * Karta to'lovining belgisi — terminal va RRN raqami. Ikkalasi ham yo'q qator — bank xizmati:
 * komissiya, savdo pulining hisobga tushishi yoki boshqa hisobga o'tkazma.
 */
const SERVICE = /комисси|зачислен|выручк|услуги банка/i
const CARD_PAYMENT = /\bTID\b|\bRRN\b/i

function readUzcard(text: string): Payment | null {
  const head = UZCARD.exec(text)
  if (!head) return null
  const terminal = /TID:?\s*([0-9A-Za-z-]+)/i.exec(text)?.[1]
  const rrn = /RRN:?\s*(\d+)/i.exec(text)?.[1]
  const paid = /ПК\s+([\d.,]+)\s*(\S*)/.exec(text)
  if (!terminal || !rrn || !paid) return null
  return {
    date: head[3] ?? '',
    time: head[4] ?? '',
    refund: /возврат/i.test(head[1] ?? ''),
    qr: Boolean(head[2]),
    terminal,
    rrn,
    amount: paid[1] ?? '',
    card: paid[2] ?? '',
  }
}

function readHumo(text: string): Payment | null {
  const match = HUMO.exec(text)
  if (!match) return null
  const [, date = '', time = '', word = '', amount = '', card = '', terminal = '', rrn = ''] = match
  return { date, time, refund: !/^оплата/i.test(word), qr: false, terminal, rrn, amount, card }
}

function readPayment(text: string): { payment: Payment; humo: boolean } | null {
  if (text.length < 20) return null
  const uzcard = readUzcard(text)
  if (uzcard) return { payment: uzcard, humo: false }
  const humo = readHumo(text)
  return humo ? { payment: humo, humo: true } : null
}

/** Humo terminalida boshqa kartalar ham o'tadi: turi karta raqamining boshidan ma'lum */
function cardKind(digits: string): TerminalKind {
  if (digits.startsWith('9860')) return 'humo'
  if (digits.startsWith('4')) return 'visa'
  if (digits.startsWith('62')) return 'unionpay'
  if (/^[25]/.test(digits)) return 'mastercard'
  return 'other'
}

const cellText = (value: CellValue | undefined): string =>
  value === null || value === undefined ? '' : String(value)

function toItem(payment: Payment, humo: boolean): StatementItem | null {
  const [day, month, year] = payment.date.split('.')
  const time = `${year}-${month}-${day}T${payment.time}+05:00`
  const amount = parseAmount(payment.amount)
  if (amount === null || amount <= 0 || Number.isNaN(Date.parse(time))) return null
  const digits = payment.card.replace(/\D/g, '')
  // TEZ QR — telefondan to'lov: karta o'rnida 9999… degan shartli raqam turadi
  const qr = payment.qr || (!humo && digits.startsWith('9999'))
  const card = qr ? null : maskCard(digits)
  return {
    time,
    amount,
    type: payment.refund ? 'refund' : 'payment',
    kind: humo ? cardKind(digits) : qr ? 'other' : 'uzcard',
    id: payment.rrn,
    terminal: payment.terminal,
    ...(card ? { card } : {}),
    ...(qr ? { description: 'QR' } : {}),
  }
}

/** Shu turdagi ko'chirma bo'lmasa — null (oddiy, ustunli fayl) */
export function parseDetails(rows: CellValue[][]): StatementResult | null {
  const result: StatementResult = {
    items: [],
    skipped: 0,
    service: 0,
    columns: {},
    headerRow: 0,
    defaulted: 0,
  }
  for (const row of rows) {
    const texts = row.map(cellText)
    const found = texts.map(readPayment).find((item) => item !== null)
    if (!found) {
      // Sanali qator: bank xizmati yoki tushunarsiz — ikkalasi ham sanab qo'yiladi
      if (/^\d{2}\.\d{2}\.\d{4}/.test(texts[0] ?? '')) {
        const unread = texts.some((value) => CARD_PAYMENT.test(value) && !SERVICE.test(value))
        if (unread) result.skipped += 1
        else result.service += 1
      }
      continue
    }
    const item = toItem(found.payment, found.humo)
    // Matndagi summa shu qatorning kirim yoki chiqimiga teng bo'lishi shart
    if (!item || !row.some((cell) => parseAmount(cell) === item.amount)) {
      result.skipped += 1
      continue
    }
    result.items.push(item)
  }
  return result.items.length > 0 ? result : null
}
