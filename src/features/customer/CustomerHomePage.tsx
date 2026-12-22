import {
  CalendarCheck,
  CalendarDays,
  Car,
  History,
  MapPinned,
  Plus,
  Tags,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useId, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { CUSTOMER_PATH } from '@/app/navigation'
import { LineChart } from '@/features/admin/components/LineChart'
import { useToast } from '@/features/admin/toast'
import { useCurrentCustomer } from '@/features/auth/useAuth'
import { useLanguage } from '@/i18n/useLanguage'
import { formatDateTime, formatLongDate, formatShortMonth, formatWeekday } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber, formatPlate, formatQuantity, formatUZS } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { normalizePlate, validatePlate } from '@/lib/validation'
import { BranchMeta, FuelList, StatusBadge } from './components'
import { useBranchText, useTimeAgo } from './hooks'
import { useAddPlate, useBranches, useCustomerStats, useMyPlates, useRemovePlate } from './queries'
import type { CustomerStats } from './types'

function Kpi({
  label,
  value,
  sub,
  icon: Icon,
  color,
}: {
  label: string
  value: ReactNode
  sub: ReactNode
  icon: LucideIcon
  color: string
}) {
  return (
    <div className="card kpi" style={{ '--k': color } as CSSProperties}>
      <div className="kpi-top">
        <h2 className="stat-label">{label}</h2>
        <div className="kpi-ico">
          <Icon aria-hidden="true" />
        </div>
      </div>
      <div className="kpi-val">
        <div className="stat-value num">{value}</div>
      </div>
      <div className="kpi-foot">
        <div className="stat-sub">{sub}</div>
      </div>
    </div>
  )
}

/** "2026-12" → sana (oy o'rtasi, Toshkent vaqtida ham shu oy) */
const monthDate = (key: string) => {
  const [year, month] = key.split('-').map(Number)
  return new Date(Date.UTC(year ?? 2000, (month ?? 1) - 1, 15))
}

function VisitsChart({ stats }: { stats: CustomerStats }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const months = stats.months.map((month) => month.month)
  const values = stats.months.map((month) => month.visits)
  return (
    <LineChart
      days={months}
      series={[{ key: 'visits', name: t('customer.home.visits'), color: 'var(--accent)', values }]}
      label={t('customer.home.chartLabel', { n: values.reduce((sum, value) => sum + value, 0) })}
      dayLabel={(key) => formatShortMonth(monthDate(key), language)}
      dayTitle={(key) => {
        const date = monthDate(key)
        return `${formatShortMonth(date, language)} ${date.getUTCFullYear()}`
      }}
    />
  )
}

/** Mijozning mashinalari: tashriflar shu raqamlar bo'yicha sanaladi */
function PlatesCard({ customerId }: { customerId: string }) {
  const { t } = useTranslation()
  const toast = useToast()
  const plates = useMyPlates(true)
  const add = useAddPlate(customerId)
  const remove = useRemovePlate()
  const [plate, setPlate] = useState('')
  const [label, setLabel] = useState('')
  const [shown, setShown] = useState(false)
  const plateId = useId()
  const labelId = useId()
  const plateError = plate.trim() ? validatePlate(plate) : 'required'
  const list = plates.data ?? []
  const full = list.length >= 5

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setShown(true)
    if (plateError || full) return
    try {
      await add.mutateAsync({ plate: normalizePlate(plate) ?? plate, label: label || null })
      setPlate('')
      setLabel('')
      setShown(false)
      toast(t('customer.plates.added'))
    } catch (error) {
      toast(t(`errors.${toAppError(error).code}`), true)
    }
  }

  async function drop(id: string) {
    try {
      await remove.mutateAsync(id)
      toast(t('customer.plates.removed'))
    } catch (error) {
      toast(t(`errors.${toAppError(error).code}`), true)
    }
  }

  return (
    <div className="card">
      <div className="section-head">
        <div>
          <h2 className="section-title">{t('customer.plates.title')}</h2>
          <div className="muted sm" style={{ fontWeight: 400 }}>
            {t('customer.plates.hint')}
          </div>
        </div>
        <Car aria-hidden="true" style={{ width: 18, height: 18, color: 'var(--muted)' }} />
      </div>
      <div style={{ marginTop: 12 }}>
        {plates.isError ? (
          <div className="alert">{t(`errors.${toAppError(plates.error).code}`)}</div>
        ) : list.length === 0 ? (
          <div className="alert info" style={{ marginBottom: 0 }}>
            {plates.isPending ? t('common.loading') : t('customer.plates.empty')}
          </div>
        ) : (
          <div className="cu-plates">
            {list.map((item) => (
              <span key={item.id} className="cu-plate">
                {formatPlate(item.plate)}
                {item.label ? <small>{item.label}</small> : null}
                <button
                  type="button"
                  onClick={() => void drop(item.id)}
                  disabled={remove.isPending}
                  aria-label={t('customer.plates.remove', { plate: formatPlate(item.plate) })}
                  title={t('common.delete')}
                >
                  <X aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
      {full ? (
        <div className="muted sm" style={{ marginTop: 12 }}>
          {t('customer.plates.full')}
        </div>
      ) : (
        <form className="cu-plate-form" noValidate onSubmit={(event) => void submit(event)}>
          <div>
            <label className="lbl" htmlFor={plateId}>
              {t('customer.plates.plate')}
            </label>
            <input
              id={plateId}
              className="field"
              value={plate}
              maxLength={20}
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="01 A 123 BC"
              onChange={(event) => setPlate(event.target.value)}
              aria-invalid={shown && Boolean(plateError)}
            />
            {shown && plateError ? (
              <div className="err">{t(`validation.${plateError}`)}</div>
            ) : null}
          </div>
          <div>
            <label className="lbl" htmlFor={labelId}>
              {t('customer.plates.label')}
            </label>
            <input
              id={labelId}
              className="field"
              value={label}
              maxLength={60}
              placeholder={t('customer.plates.labelPlaceholder')}
              onChange={(event) => setLabel(event.target.value)}
            />
          </div>
          <div>
            <span className="lbl" aria-hidden="true">
              &nbsp;
            </span>
            <button type="submit" className="btn btn-primary" disabled={add.isPending}>
              <Plus aria-hidden="true" />
              {t('customer.plates.add')}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}

function RecentVisits({ stats }: { stats: CustomerStats }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const now = useNow()
  return (
    <div className="card">
      <div className="section-head">
        <h2 className="section-title">{t('customer.home.recent')}</h2>
        <History aria-hidden="true" style={{ width: 18, height: 18, color: 'var(--muted)' }} />
      </div>
      {stats.recent.length === 0 ? (
        <div className="empty">{t('customer.home.noVisits')}</div>
      ) : (
        <div className="cu-visits" style={{ marginTop: 6 }}>
          {stats.recent.map((visit) => {
            const amount = visit.fuels.reduce((sum, fuel) => sum + fuel.amount, 0)
            return (
              <div key={`${visit.at}-${visit.plate}`} className="cu-visit">
                <strong>{formatDateTime(new Date(visit.at), language, now)}</strong>
                <strong>{amount > 0 ? formatUZS(amount, language) : '—'}</strong>
                <span className="muted sm">
                  {formatPlate(visit.plate)}
                  {visit.fuels.length > 0
                    ? ` · ${visit.fuels
                        .map(
                          (fuel) =>
                            `${fuel.name[language]} ${formatQuantity(fuel.quantity, fuel.unit, language)}`,
                        )
                        .join(', ')}`
                    : ''}
                </span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** Asosiy filial hozir: ochiqmi, ish vaqti, narx va bosim */
function MainBranchCard() {
  const { t } = useTranslation()
  const branches = useBranches()
  const text = useBranchText()
  const branch = branches.data?.[0]
  return (
    <div className="card">
      <div className="section-head">
        <div>
          <div className="eyebrow">{t('customer.home.nowAt')}</div>
          <h2 className="section-title" style={{ marginTop: 2 }}>
            {branch ? text.name(branch) : t('customer.nav.prices')}
          </h2>
        </div>
        <Link className="btn btn-sm" to={`${CUSTOMER_PATH}/narxlar`}>
          {t('customer.home.allPrices')}
        </Link>
      </div>
      {branches.isError ? (
        <div className="alert" style={{ marginTop: 12 }}>
          {t(`errors.${toAppError(branches.error).code}`)}
        </div>
      ) : !branch ? (
        <div className="empty">
          {branches.isPending ? t('common.loading') : t('customer.noBranches')}
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 12, marginTop: 12 }}>
          <StatusBadge branch={branch} large />
          {branch.statusNote ? <div className="cu-note">{branch.statusNote}</div> : null}
          <BranchMeta branch={branch} />
          <FuelList fuels={branch.fuels} compact />
        </div>
      )}
    </div>
  )
}

/** Mijoz bosh sahifasi: necha marta kelgani, oylik grafik, mashinalari, asosiy filial holati */
export function CustomerHomePage() {
  const { t } = useTranslation()
  const language = useLanguage()
  const customer = useCurrentCustomer()
  const stats = useCustomerStats(Boolean(customer))
  const ago = useTimeAgo()
  const now = useNow()
  const data = stats.data
  const first = (customer?.fullName || '').split(/\s+/)[0] || ''
  const totalQuantity = data?.fuels
    .map((fuel) => formatQuantity(fuel.quantity, fuel.unit, language))
    .join(' + ')

  return (
    <div className="view">
      <div className="dash-hero">
        <div>
          <div className="eyebrow">
            {formatWeekday(now, language)}, {formatLongDate(now, language)}
          </div>
          <h1>
            {first ? t('customer.home.hello', { name: first }) : t('customer.home.helloNoName')}
          </h1>
          <p>
            {!customer
              ? t('customer.home.previewText')
              : !data
                ? t('common.loading')
                : data.plates.length === 0
                  ? t('customer.home.addPlateFirst')
                  : data.total === 0
                    ? t('customer.home.waiting')
                    : t('customer.home.summary', { n: data.total })}
          </p>
          <div className="cu-hero-actions">
            <Link className="btn btn-primary" to={`${CUSTOMER_PATH}/narxlar`}>
              <Tags aria-hidden="true" />
              {t('customer.home.ctaPrices')}
            </Link>
            <Link className="btn" to={`${CUSTOMER_PATH}/manzillar`}>
              <MapPinned aria-hidden="true" />
              {t('customer.home.ctaLocations')}
            </Link>
          </div>
        </div>
      </div>

      {stats.isError ? (
        <div className="alert">{t(`errors.${toAppError(stats.error).code}`)}</div>
      ) : null}

      {customer ? (
        <>
          <div className="ad-grid kpis">
            <Kpi
              label={t('customer.home.total')}
              value={data ? formatNumber(data.total) : '…'}
              sub={
                data?.firstVisit
                  ? t('customer.home.since', {
                      date: formatLongDate(new Date(data.firstVisit), language),
                    })
                  : t('customer.home.totalSub')
              }
              icon={CalendarCheck}
              color="var(--c1)"
            />
            <Kpi
              label={t('customer.home.thisMonth')}
              value={data ? formatNumber(data.thisMonth) : '…'}
              sub={data ? t('customer.home.lastMonth', { n: data.lastMonth }) : ''}
              icon={CalendarDays}
              color="var(--c3)"
            />
            <Kpi
              label={t('customer.home.lastVisit')}
              value={data?.lastVisit ? ago(data.lastVisit) : '—'}
              sub={
                !data?.lastVisit
                  ? t('customer.home.noVisitsShort')
                  : now.getTime() - new Date(data.lastVisit).getTime() < 24 * 60 * 60 * 1000
                    ? formatDateTime(new Date(data.lastVisit), language, now)
                    : // Bir kundan eski: tepada sana bor, pastda hafta kuni
                      formatWeekday(new Date(data.lastVisit), language)
              }
              icon={History}
              color="var(--c2)"
            />
            <Kpi
              label={t('customer.home.spent')}
              value={
                data ? (
                  <>
                    {formatNumber(data.spent)} <small>{t('common.currency')}</small>
                  </>
                ) : (
                  '…'
                )
              }
              sub={totalQuantity || t('customer.home.spentSub')}
              icon={Wallet}
              color="var(--c4)"
            />
          </div>

          <div className="cu-grid-2">
            <div className="card">
              <div className="section-head">
                <div>
                  <h2 className="section-title">{t('customer.home.chartTitle')}</h2>
                  <div className="muted sm" style={{ fontWeight: 400 }}>
                    {t('customer.home.chartSub')}
                  </div>
                </div>
              </div>
              <div style={{ marginTop: 12 }}>
                {data ? (
                  <VisitsChart stats={data} />
                ) : (
                  <div className="skeleton" style={{ height: 240 }} />
                )}
              </div>
            </div>
            <PlatesCard customerId={customer.id} />
          </div>

          <div className="cu-grid-2">
            {data ? (
              <RecentVisits stats={data} />
            ) : (
              <div className="card skeleton" style={{ height: 240 }} />
            )}
            <MainBranchCard />
          </div>
        </>
      ) : (
        <>
          <div className="alert info">{t('customer.home.previewNote')}</div>
          <MainBranchCard />
        </>
      )}
    </div>
  )
}
