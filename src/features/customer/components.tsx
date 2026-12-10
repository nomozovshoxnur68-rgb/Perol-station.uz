import { Building2, CalendarOff, Clock3, Gauge, MapPin, Phone } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { formatNumber, formatUnit } from '@/lib/format'
import { useBranchText, useOpenState, useTimeAgo } from './hooks'
import { WEEKDAYS, type Branch, type BranchFuel } from './types'

/** "Ochiq · 23:00 gacha" / "Yopiq · ertaga 07:00 da ochiladi" */
export function StatusBadge({ branch, large }: { branch: Branch; large?: boolean }) {
  const { t } = useTranslation()
  const { state, soon } = useOpenState(branch)

  let detail: string
  if (state.open) {
    detail =
      state.reason === 'manual'
        ? t('customer.status.openManual')
        : state.reason === '24h'
          ? t('customer.status.open24')
          : soon
            ? t('customer.status.closesSoon', { time: state.closesAt })
            : t('customer.status.until', { time: state.closesAt })
  } else if (state.reason === 'manual') {
    detail = t('customer.status.closedManual')
  } else if (!state.opensAt || !state.opensOn) {
    detail = t('customer.status.closedUnknown')
  } else if (state.opensOn === 'today' || state.opensOn === 'tomorrow') {
    detail = t(`customer.status.opens.${state.opensOn}`, { time: state.opensAt })
  } else {
    detail = t('customer.status.opens.day', {
      day: t(`customer.weekdays.${state.opensOn}`),
      time: state.opensAt,
    })
  }

  return (
    <span className="cu-status" style={large ? { fontSize: 14 } : undefined}>
      <span className={cn('badge', state.open ? (soon ? 'badge-warn' : 'badge-ok') : 'badge-bad')}>
        <span className="cu-live" aria-hidden="true" />
        {state.open ? t('customer.status.open') : t('customer.status.closed')}
      </span>
      <span className="muted sm">{detail}</span>
    </span>
  )
}

/** Ish vaqti matni: "Har kuni 06:00–02:00" / "24 soat" va dam olish kunlari */
export function HoursLine({ branch }: { branch: Branch }) {
  const { t } = useTranslation()
  const hours = branch.is24h
    ? t('customer.hours.allDay')
    : t('customer.hours.range', { from: branch.opensAt, to: branch.closesAt })
  const days = branch.daysOff.map((day) => t(`customer.weekdays.${day}`)).join(', ')
  return (
    <>
      <div>
        <Clock3 aria-hidden="true" />
        <span>
          {branch.daysOff.length === 0
            ? t('customer.hours.everyDay', { hours })
            : t('customer.hours.workdays', { hours })}
        </span>
      </div>
      {branch.daysOff.length > 0 && branch.daysOff.length < WEEKDAYS.length ? (
        <div>
          <CalendarOff aria-hidden="true" />
          <span>{t('customer.hours.daysOff', { days })}</span>
        </div>
      ) : null}
    </>
  )
}

/** Zapravka nomi, manzil, ish vaqti, telefon */
export function BranchMeta({
  branch,
  showStation = true,
  children,
}: {
  branch: Branch
  /** Admin sahifasida zapravka nomi yuqorida turadi — takrorlanmaydi */
  showStation?: boolean
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const text = useBranchText()
  const address = text.address(branch)
  const station = showStation ? text.station(branch) : null
  return (
    <div className="cu-meta">
      {station ? (
        <div>
          <Building2 aria-hidden="true" />
          <span>{station}</span>
        </div>
      ) : null}
      {address ? (
        <div>
          <MapPin aria-hidden="true" />
          <span>{address}</span>
        </div>
      ) : null}
      <HoursLine branch={branch} />
      {branch.phone ? (
        <div>
          <Phone aria-hidden="true" />
          <a href={`tel:${branch.phone.replace(/[^\d+]/g, '')}`} aria-label={t('customer.call')}>
            {branch.phone}
          </a>
        </div>
      ) : null}
      {children}
    </div>
  )
}

/** Bosim ko'rsatkichi: metan uchun to'liq bosim ~200–250 atm */
function PressureValue({ fuel }: { fuel: BranchFuel }) {
  const { t } = useTranslation()
  if (fuel.pressure === null) return null
  const max = fuel.kind === 'methane' ? 250 : fuel.kind === 'propane' ? 20 : null
  const percent = max ? Math.max(0, Math.min(100, (fuel.pressure / max) * 100)) : null
  return (
    <span className="cu-pressure" title={t('customer.pressure')}>
      <Gauge aria-hidden="true" />
      {t('customer.pressureValue', { value: formatNumber(fuel.pressure, 1) })}
      {percent !== null ? (
        <span className="cu-meter" aria-hidden="true">
          <span style={{ width: `${percent}%` }} />
        </span>
      ) : null}
    </span>
  )
}

/** Filial yoqilg'ilari: narx, bosim, bor/yo'q, qachon yangilangan */
export function FuelList({ fuels, compact }: { fuels: BranchFuel[]; compact?: boolean }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const ago = useTimeAgo()
  if (fuels.length === 0) return <div className="empty">{t('customer.noFuels')}</div>
  return (
    <div className="cu-fuels">
      {fuels.map((fuel) => {
        const updated =
          fuel.pressureUpdatedAt && fuel.pressureUpdatedAt > fuel.priceUpdatedAt
            ? fuel.pressureUpdatedAt
            : fuel.priceUpdatedAt
        return (
          <div
            key={fuel.id}
            className={cn('cu-fuel', `k-${fuel.kind}`, !fuel.isAvailable && 'off')}
            style={{} as CSSProperties}
          >
            <div className="cu-fuel-name">
              <span className="cu-dot" aria-hidden="true" />
              <span>{fuel.name[language] || fuel.name.uz}</span>
              {!fuel.isAvailable ? (
                <span className="badge badge-bad">{t('customer.unavailable')}</span>
              ) : null}
            </div>
            <div className="cu-price">
              {/* 0 — narxi hali kiritilmagan ("bepul" emas) */}
              {fuel.price > 0 ? formatNumber(fuel.price) : '—'}
              <small>{t('customer.perUnit', { unit: formatUnit(fuel.unit, language) })}</small>
            </div>
            {!compact || fuel.pressure !== null ? (
              <div className="cu-fuel-sub">
                <PressureValue fuel={fuel} />
                {!compact ? <span>{t('customer.updated', { when: ago(updated) })}</span> : null}
              </div>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}
