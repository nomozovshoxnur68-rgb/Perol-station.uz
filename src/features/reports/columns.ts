import type { TFunction } from 'i18next'
import { PAY_COLORS } from '@/lib/chart-colors'
import { formatUnit, type FuelUnit } from '@/lib/format'
import type { Language } from '@/lib/language'
import { countsCars, usedPayKeys, type MoneyRow } from './money'

/** Jadval va Excel uchun bitta ustunlar ro'yxati — ekrandagi va fayldagi raqam bir xil bo'ladi */
export interface MoneyColumn {
  key: string
  label: string
  value: (row: MoneyRow) => number
  /** Kasr xonalari (litr — 1, so'm — 0) */
  digits: number
  strong?: boolean
  /** Grafikdagi rangi (to'lov turi) */
  color?: string
}

/**
 * Faqat ma'lumoti bor ustunlar chiqadi (mashina, o'tkazma, nasiya bo'sh bo'lsa — ko'rinmaydi).
 * split = false — to'lov turlarini ko'rishga ruxsat yo'q.
 */
export function moneyColumns(
  rows: readonly MoneyRow[],
  units: readonly FuelUnit[],
  split: boolean,
  language: Language,
  t: TFunction,
): MoneyColumn[] {
  const columns: MoneyColumn[] = []
  for (const unit of units) {
    columns.push({
      key: `volume-${unit}`,
      label: t('reports.table.fuel', { unit: formatUnit(unit, language) }),
      value: (row) => row.volume[unit] ?? 0,
      digits: 1,
    })
  }
  columns.push({
    key: 'income',
    label: t('reports.table.income'),
    value: (row) => row.income,
    digits: 0,
    strong: true,
  })
  if (split) {
    // Terminal birinchi: tushumdan u ayirilsa — naqd qoladi
    const keys = usedPayKeys(rows)
    for (const key of ['card', 'transfer', 'credit', 'cash'] as const) {
      if (!keys.includes(key)) continue
      columns.push({
        key,
        label: t(`reports.pay.${key}`),
        value: (row) => row[key],
        digits: 0,
        color: PAY_COLORS[key],
      })
    }
  }
  columns.push({
    key: 'expense',
    label: t('reports.table.expense'),
    value: (row) => row.expense,
    digits: 0,
  })
  if (split) {
    columns.push({
      key: 'cashLeft',
      label: t('reports.table.cashLeft'),
      value: (row) => row.cashLeft,
      digits: 0,
    })
  }
  columns.push({
    key: 'net',
    label: t('reports.table.result'),
    value: (row) => row.net,
    digits: 0,
    strong: true,
  })
  if (countsCars(rows)) {
    columns.push({
      key: 'vehicles',
      label: t('reports.table.vehicles'),
      value: (row) => row.vehicles,
      digits: 0,
    })
  }
  return columns
}
