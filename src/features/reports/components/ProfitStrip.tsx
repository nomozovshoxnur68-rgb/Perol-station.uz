import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getNavItem } from '@/app/navigation'
import { canAccess, canSeeAll } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import {
  changePercent,
  countedRevenue,
  profitMargin,
  profitState,
  totalCosts,
} from '@/features/panels/profit/profit'
import { useProfitReport } from '@/features/panels/profit/useProfitReport'
import { cn } from '@/lib/cn'
import { formatNumber, formatPercent } from '@/lib/format'
import type { DateSpan } from '../calc'

/**
 * Sof foyda (tushum − tannarx − xarajat − komissiya) — faqat foydani ko'rish huquqi borlarga
 * (ega, admin, buxgalter). Batafsil tahlil Rahbar panelining "Foyda va zarar" bo'limida.
 * Xarid narxi yo'q bo'lsa raqam chiqarilmaydi: aks holda xarajatning o'zi "zarar" bo'lib ko'rinadi.
 */
export function ProfitStrip({ span }: { span: DateSpan }) {
  const profile = useCurrentProfile()
  const allowed = canAccess(profile, 'rahbar') || canSeeAll(profile, 'finance')
  return allowed ? <ProfitStripView span={span} /> : null
}

const LINK =
  'inline-flex min-h-10 shrink-0 items-center justify-center rounded-lg border border-line-strong px-3 text-sm font-semibold text-accent hover:bg-panel-3 print:hidden'

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="font-mono font-semibold break-words text-ink tabular-nums">{value}</dd>
    </div>
  )
}

function ProfitStripView({ span }: { span: DateSpan }) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const report = useProfitReport(span)
  const data = report.data
  if (!data) return null
  const { current, previous } = data
  const state = profitState(current)
  const loss = current.profit < 0
  const margin = profitMargin(current)
  const comparable = state === 'known' && profitState(previous) === 'known'
  const delta = comparable ? changePercent(current.profit, previous.profit) : null

  return (
    <section
      aria-label={t('panels.profit.title')}
      className={cn(
        'flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-card @3xl:flex-row @3xl:items-center @3xl:gap-6',
        state !== 'known' ? 'border-warning/40' : loss ? 'border-danger/30' : 'border-success/30',
      )}
    >
      <div className="min-w-0 @3xl:max-w-md">
        <p className="text-xs font-medium text-ink-muted sm:text-sm">
          {state === 'known' && loss ? t('panels.profit.loss') : t('panels.profit.net')}
        </p>
        {state === 'unknown' ? (
          <>
            <p className="text-lg font-bold text-ink">{t('reports.profit.unknownTitle')}</p>
            <p className="mt-0.5 text-xs text-ink-muted">{t('reports.profit.unknownText')}</p>
          </>
        ) : (
          <p
            className={cn(
              'font-mono text-2xl font-bold tracking-tight break-words',
              state === 'partial' ? 'text-ink' : loss ? 'text-danger-ink' : 'text-success-ink',
            )}
          >
            {loss ? '−' : ''}
            {formatNumber(Math.abs(current.profit))}{' '}
            <span className="font-sans text-sm font-semibold text-ink-muted">
              {t('common.currency')}
            </span>
          </p>
        )}
        {delta !== null && (
          <p
            className={cn(
              'text-xs font-semibold',
              delta >= 0 ? 'text-success-ink' : 'text-danger-ink',
            )}
          >
            {delta >= 0 ? '+' : '−'}
            {formatPercent(Math.abs(delta))}{' '}
            <span className="font-normal text-ink-muted">{t('panels.profit.vsPrev')}</span>
          </p>
        )}
        {state === 'partial' && (
          <p className="mt-1 text-xs text-warning-ink">
            {t('reports.profit.partial', { amount: formatNumber(current.unknownRevenue) })}
          </p>
        )}
      </div>

      <dl className="grid flex-1 grid-cols-2 gap-3 text-sm @md:grid-cols-3">
        {state === 'unknown' ? (
          <>
            <Figure label={t('reports.profit.sales')} value={formatNumber(current.revenue)} />
            <Figure label={t('reports.profit.cost')} value={t('reports.profit.noCost')} />
            <Figure label={t('reports.profit.expense')} value={formatNumber(current.expense)} />
          </>
        ) : (
          <>
            <Figure
              label={t('panels.profit.revenue')}
              value={formatNumber(countedRevenue(current))}
            />
            <Figure label={t('panels.profit.costs')} value={formatNumber(totalCosts(current))} />
            <Figure
              label={t('panels.profit.margin')}
              value={margin === null ? '—' : `${formatNumber(margin, 1)}%`}
            />
          </>
        )}
      </dl>

      {state !== 'known' && canAccess(profile, 'qabul') ? (
        <Link to={getNavItem('qabul').path} className={LINK}>
          {t('reports.profit.enterCost')}
        </Link>
      ) : canAccess(profile, 'rahbar') ? (
        <Link to={getNavItem('rahbar').path} className={LINK}>
          {t('reports.profitMore')}
        </Link>
      ) : null}
    </section>
  )
}
