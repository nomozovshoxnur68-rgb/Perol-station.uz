import { CircleGauge, ReceiptText } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getNavItem } from '@/app/navigation'
import { StatusPill } from '@/components/ui/PageHeader'
import { Skeleton } from '@/components/ui/Skeleton'
import { canAccess } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useTodaySales } from '@/features/dashboard/useTodaySales'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { toAppError } from '@/lib/errors'
import { formatNumber, formatQuantity, formatUnit, formatUZS } from '@/lib/format'
import { useStationLive } from './queries'
import type { LiveFuel, LivePump, LiveTank, PumpState } from './types'

const STATE_TONE: Record<PumpState, 'success' | 'warning' | 'danger' | 'neutral'> = {
  busy: 'warning',
  ready: 'success',
  manual: 'success',
  silent: 'neutral',
  fault: 'danger',
  off: 'neutral',
}

const CARD = 'min-w-0 overflow-hidden rounded-xl border border-line bg-card'
const TH = 'px-2 py-1.5 font-medium first:pl-3 last:pr-3 sm:px-3 sm:first:pl-4 sm:last:pr-4'
const TD = 'px-2 py-2 first:pl-3 last:pr-3 sm:px-3 sm:first:pl-4 sm:last:pr-4'

/** Bosh sahifadagi jonli holat: chapda kolonkalar jadvali, o'ngda rezervuarlar */
export function StationOverview({ seesSales }: { seesSales: boolean }) {
  const { t } = useTranslation()
  const live = useStationLive()
  if (live.isPending) return <Skeleton className="mb-3.5 h-64 rounded-xl" />
  if (live.isError) {
    return (
      <div className="alert warn" role="alert">
        {t(`errors.${toAppError(live.error).code}`)}
      </div>
    )
  }
  const { pumps, tanks, fuels } = live.data
  // Hali hech narsa qo'shilmagan — pastdagi "Zapravka hozir" bo'limi shuni aytadi
  if (pumps.length === 0 && tanks.length === 0) return null
  return (
    <div className="mb-3.5 grid gap-3.5 @4xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
      <PumpsCard pumps={pumps} fuels={fuels} seesSales={seesSales} />
      <TanksCard tanks={tanks} fuels={fuels} />
    </div>
  )
}

function useFuelName(fuels: LiveFuel[]) {
  const language = useLanguage()
  return (id: string) => {
    const fuel = fuels.find((item) => item.id === id)
    return fuel ? (language === 'ru' ? fuel.nameRu : fuel.nameUz) : '—'
  }
}

function PumpsCard({
  pumps,
  fuels,
  seesSales,
}: {
  pumps: LivePump[]
  fuels: LiveFuel[]
  seesSales: boolean
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const profile = useCurrentProfile()
  const fuelName = useFuelName(fuels)
  const [tab, setTab] = useState<'pumps' | 'sales'>('pumps')
  const shown = seesSales ? tab : 'pumps'
  const tabs = [
    { key: 'pumps', label: t('nav.kolonka'), icon: CircleGauge },
    { key: 'sales', label: t('nav.sotuv'), icon: ReceiptText },
  ] as const

  return (
    <section className={cn(CARD, 'flex flex-col')} aria-labelledby="overview-pumps">
      <div className="flex items-center justify-between gap-3 px-3 pt-3 sm:px-4">
        <h2 id="overview-pumps" className="text-sm font-semibold text-ink">
          {t('nav.kolonka')}
        </h2>
        {canAccess(profile, 'kolonka') && (
          <Link className="btn btn-sm" to={getNavItem('kolonka').path}>
            {t('common.viewAll')}
          </Link>
        )}
      </div>
      {seesSales ? (
        <div className="px-3 pt-2 pb-3 sm:px-4">
          <div
            role="group"
            aria-label={t('nav.kolonka')}
            className="inline-flex gap-0.5 rounded-lg border border-line bg-panel-2 p-0.5"
          >
            {tabs.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                aria-pressed={shown === key}
                onClick={() => setTab(key)}
                className={cn(
                  'inline-flex h-7 items-center gap-1.5 rounded px-2.5 text-xs font-medium transition-colors pointer-coarse:h-9',
                  shown === key ? 'bg-panel-3 text-ink' : 'text-ink-muted hover:text-ink',
                )}
              >
                <Icon className="size-3.5" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="h-3" />
      )}

      {shown === 'sales' ? (
        <SalesByFuel fuels={fuels} />
      ) : (
        <>
          <div className="relative overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-y border-line bg-panel-2 text-xs text-ink-muted">
                <tr>
                  <th className={TH}>{t('panels.kassa.columns.pump')}</th>
                  <th className={TH}>{t('dashboard.vehicles.fuel')}</th>
                  <th className={cn(TH, 'max-sm:hidden')}>{t('kolonka.pressure')}</th>
                  <th className={TH}>{t('dashboard.overview.today')}</th>
                  <th className={TH}>{t('panels.kunlik.log.status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {pumps.map((pump) => {
                  const unit = fuels.find((fuel) => fuel.id === pump.fuelId)?.unit
                  return (
                    <tr key={pump.id} className="hover:bg-panel-2">
                      <td className={cn(TD, 'font-medium text-ink')}>{pump.name}</td>
                      <td className={cn(TD, 'text-ink-muted')}>{fuelName(pump.fuelId)}</td>
                      <td className={cn(TD, 'text-ink-muted tabular-nums max-sm:hidden')}>
                        {pump.pressure === null
                          ? '—'
                          : `${formatNumber(pump.pressure, 1)} ${t('dashboard.overview.bar')}`}
                      </td>
                      <td className={cn(TD, 'whitespace-nowrap text-ink tabular-nums')}>
                        {unit
                          ? formatQuantity(pump.soldToday, unit, language)
                          : formatNumber(pump.soldToday, 1)}
                      </td>
                      <td className={TD}>
                        <StatusPill tone={STATE_TONE[pump.state]} pulse={pump.state === 'busy'}>
                          {t(`work.live.state.${pump.state}`)}
                        </StatusPill>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-auto border-t border-line px-3 py-2.5 text-xs text-ink-muted sm:px-4">
            {t('dashboard.overview.pumpCount', { count: pumps.length })}
          </p>
        </>
      )}
    </section>
  )
}

/** Bugungi sotuvlar yoqilg'i turi bo'yicha: miqdor va haqiqiy summa (narx o'zgargan kunda ham to'g'ri) */
function SalesByFuel({ fuels }: { fuels: LiveFuel[] }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const today = useTodaySales(6)
  const fuelName = useFuelName(fuels)
  if (today.isPending) return <Skeleton className="m-3 h-24 rounded-lg" />
  const rows = today.data?.byFuel ?? []
  if (rows.length === 0) return <div className="empty">{t('dashboard.vehicles.empty')}</div>
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full text-left text-[13px]">
        <thead className="border-y border-line bg-panel-2 text-xs text-ink-muted">
          <tr>
            <th className={TH}>{t('dashboard.vehicles.fuel')}</th>
            <th className={TH}>{t('dashboard.vehicles.quantity')}</th>
            <th className={TH}>{t('dashboard.vehicles.amount')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => {
            const unit = fuels.find((fuel) => fuel.id === row.categoryId)?.unit
            return (
              <tr key={row.categoryId}>
                <td className={cn(TD, 'font-medium text-ink')}>{fuelName(row.categoryId)}</td>
                <td className={cn(TD, 'whitespace-nowrap text-ink-muted tabular-nums')}>
                  {unit
                    ? formatQuantity(row.quantity, unit, language)
                    : formatNumber(row.quantity, 1)}
                </td>
                <td className={cn(TD, 'whitespace-nowrap text-ink tabular-nums')}>
                  {formatUZS(row.amount, language)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function TanksCard({ tanks, fuels }: { tanks: LiveTank[]; fuels: LiveFuel[] }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const fuelName = useFuelName(fuels)
  return (
    <section className={CARD} aria-labelledby="overview-tanks">
      <div className="flex items-center justify-between gap-3 border-b border-line px-3 py-3 sm:px-4">
        <h2 id="overview-tanks" className="text-sm font-semibold text-ink">
          {t('admin.dash.tanks')}
        </h2>
        <span className="text-xs text-ink-muted">
          {t('dashboard.overview.tankCount', { count: tanks.length })}
        </span>
      </div>
      {tanks.length === 0 ? (
        <div className="empty">{t('dashboard.overview.noTanks')}</div>
      ) : (
        <ul className="space-y-3 px-3 py-3 sm:px-4">
          {tanks.map((tank) => {
            const unit = fuels.find((fuel) => fuel.id === tank.fuelId)?.unit
            const percent =
              tank.percent === null ? null : Math.min(100, Math.max(0, Math.round(tank.percent)))
            const low = percent !== null && percent <= tank.low
            return (
              <li key={tank.id}>
                <div className="flex items-baseline justify-between gap-2 text-[13px]">
                  <span className="min-w-0 truncate font-medium text-ink">
                    {tank.name}: {fuelName(tank.fuelId)}
                  </span>
                  <span className="shrink-0 text-xs text-ink-muted tabular-nums">
                    {percent === null ? t('work.live.noLevel') : `${percent}%`}
                  </span>
                </div>
                <div
                  role="meter"
                  aria-label={tank.name}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={percent ?? 0}
                  className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-panel-3"
                >
                  <div
                    className={cn('h-full rounded-full', low ? 'bg-warning-ink' : 'bg-accent')}
                    style={{ width: `${percent ?? 0}%` }}
                  />
                </div>
                <div className="mt-1 flex justify-between gap-2 text-xs text-ink-muted tabular-nums">
                  <span>
                    {tank.volume === null ? '—' : formatNumber(tank.volume)}
                    {tank.capacity === null ? '' : ` / ${formatNumber(tank.capacity)}`}
                    {unit ? ` ${formatUnit(unit, language)}` : ''}
                  </span>
                  {low && <span className="text-warning-ink">{t('work.live.low')}</span>}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
