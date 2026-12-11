import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/i18n/useLanguage'
import { dateFromKey, formatDayMonth, formatTime } from '@/lib/dates'
import { formatNumber, formatUnit, type FuelUnit } from '@/lib/format'
import type { AiAlert } from './types'

const num = (value: unknown): number | null =>
  typeof value === 'number'
    ? value
    : typeof value === 'string' && value !== ''
      ? Number(value)
      : null

/** Bitta turning ichida ma'nosi har xil bo'lsa — alohida matn (masalan, bosim past yoki baland) */
function textKey(alert: Pick<AiAlert, 'kind' | 'params'>): string {
  const { kind, params } = alert
  if (kind === 'tank_pressure') return params.side === 'high' ? kind : 'tank_pressure_low'
  if (kind === 'tank_silent') return params.mode === 'manual' ? 'tank_silent_manual' : kind
  if (kind === 'tank_loss') return (num(params.diff) ?? 0) > 0 ? 'tank_surplus' : kind
  if (kind === 'tank_inspection') return (num(params.days) ?? 0) < 0 ? 'tank_inspection_late' : kind
  if (kind === 'doc_expiring') return (num(params.days) ?? 0) < 0 ? 'doc_expired' : kind
  // Chek raqamisiz: bir xil summa bir daqiqa ichida ikki marta
  if (kind === 'terminal_duplicate' && !params.receipt) return 'terminal_duplicate_fast'
  return kind
}

/** Ogohlantirishni tanlangan tilda yozadi (raqamlar bazadan, matn tarjima faylidan) */
export function useAlertText() {
  const { t } = useTranslation()
  const language = useLanguage()
  const money = (value: unknown) => {
    const n = num(value)
    return n === null ? '—' : `${n < 0 ? '−' : ''}${formatNumber(Math.abs(n))}`
  }
  const amount = (value: unknown) => {
    const n = num(value)
    return n === null ? '—' : formatNumber(n, 2)
  }
  const duration = (value: unknown) => {
    const minutes = num(value) ?? 0
    return minutes >= 60
      ? t('ai.duration.hours', { n: formatNumber(minutes / 60, 1) })
      : t('ai.duration.minutes', { n: formatNumber(minutes) })
  }
  const date = (value: unknown) =>
    typeof value === 'string' && value !== ''
      ? formatDayMonth(dateFromKey(value.slice(0, 10)), language)
      : ''
  return (alert: Pick<AiAlert, 'kind' | 'params'>): { title: string; body: string } => {
    const p = alert.params
    // Rezervuar hajmlari litr yoki m³ da — tiyin emas, butun son yetarli
    const fuelDiff = alert.kind.startsWith('tank_') || alert.kind === 'delivery_short'
    const values: Record<string, string> = {
      pump: String(p.pump ?? ''),
      camera: String(p.camera ?? ''),
      tank: String(p.tank ?? ''),
      kind: typeof p.kind === 'string' ? t(`panels.kinds.${p.kind}`, { defaultValue: p.kind }) : '',
      date: date(p.day),
      due: date(p.due),
      duration: duration(p.minutes),
      pressure: amount(p.pressure),
      baseline: amount(p.baseline),
      drop: formatNumber(num(p.drop_pct) ?? 0, 1),
      rawDrop: formatNumber(num(p.raw_drop_pct) ?? 0, 1),
      temperature: num(p.temperature) === null ? '—' : formatNumber(num(p.temperature) ?? 0, 1),
      device: amount(p.device),
      kassa: amount(p.kassa),
      diff: fuelDiff
        ? formatNumber(Math.abs(num(p.diff) ?? 0))
        : alert.kind === 'kassa_device_gap'
          ? amount(p.diff)
          : money(p.diff),
      manual: money(p.manual),
      auto: money(p.auto),
      z: money(p.z),
      revenue: money(p.revenue),
      cost: money(p.cost),
      expense: money(p.expense),
      profit: money(p.profit),
      average: money(p.average),
      fuel: String((language === 'ru' ? p.fuel_ru || p.fuel : p.fuel) ?? ''),
      stock: amount(p.stock),
      perDay: amount(p.per_day),
      unit: typeof p.unit === 'string' ? formatUnit(p.unit as FuelUnit, language) : '',
      days: formatNumber(Math.abs(num(p.days) ?? 0), 1),
      percent: formatNumber(num(p.percent) ?? 0, 1),
      volume: money(p.volume),
      min: amount(p.min),
      max: amount(p.max),
      water: amount(p.water),
      expected: money(p.expected),
      measured: money(p.measured),
      book: money(p.book),
      document: money(p.document),
      accepted: money(p.accepted),
      count: formatNumber(num(p.count) ?? 0),
      counted: money(p.counted),
      employee: String(p.employee ?? ''),
      post: typeof p.post === 'string' ? t(`team.post.${p.post}`, { defaultValue: p.post }) : '',
      amount: money(p.amount),
      name: String(p.name ?? ''),
      hours: formatNumber(num(p.hours) ?? 0),
      equipment:
        typeof p.equipment === 'string'
          ? t(`faults.equipment.${p.equipment}`, { defaultValue: p.equipment })
          : '',
      // Banklar va nazorat
      bank: typeof p.bank === 'string' && p.bank !== '' ? p.bank : t('banks.noBank'),
      arrived: money(p.arrived),
      gap: formatNumber(Math.abs(num(p.diff) ?? 0)),
      rate: formatNumber(num(p.rate) ?? 0, 2),
      refunded: money(p.refunded),
      paid: money(p.paid),
      receipt: String(p.receipt ?? ''),
      who: String(p.who ?? ''),
      time: typeof p.at === 'string' && p.at !== '' ? formatTime(new Date(p.at)) : '',
      changed: formatNumber(num(p.changed) ?? 0),
      missing: formatNumber(num(p.missing) ?? 0),
      gone: formatNumber(num(p.gone) ?? 0),
    }
    const key = textKey(alert)
    return {
      // Har bir turning o'z o'zgaruvchilari bor — kalit dinamik, shuning uchun defaultValue bilan
      title: t(`ai.alerts.${key}.title`, { ...values, defaultValue: alert.kind }),
      body: t(`ai.alerts.${key}.body`, { ...values, defaultValue: '' }),
    }
  }
}
