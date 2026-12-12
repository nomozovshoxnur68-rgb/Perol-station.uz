import { useQuery } from '@tanstack/react-query'
import { ArrowRightLeft, Building2, LoaderCircle, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Card, CardHeader } from '@/components/ui/Card'
import { ErrorState } from '@/components/ui/ErrorState'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { Skeleton } from '@/components/ui/Skeleton'
import { useAuth, useCurrentProfile } from '@/features/auth/useAuth'
import { useTimeAgo } from '@/features/customer/hooks'
import { useLanguage } from '@/i18n/useLanguage'
import { requireClient, toNumber } from '@/lib/api-client'
import { cn } from '@/lib/cn'
import { addDays, toDateKey } from '@/lib/dates'
import { isDemoMode } from '@/lib/demo'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'

type Range = 'today' | 'week' | 'month'

const RANGE_DAYS: Record<Range, number> = { today: 0, week: 6, month: 29 }

export interface BranchOverview {
  id: string
  name: { uz: string; ru: string }
  isMain: boolean
  vehicles: number
  /** Yoqilg'i sotuvi + boshqa kirim */
  revenue: number
  expenses: number
  /** null — tannarxi noma'lum yoqilg'i bor */
  profit: number | null
  staff: number
  openAlerts: number
  criticalAlerts: number
  lastSaleAt: string | null
}

async function fetchOverview(from: string, to: string): Promise<BranchOverview[]> {
  const { data, error } = await requireClient().rpc('branches_overview', {
    p_from: from,
    p_to: to,
  })
  if (error) throw toAppError(error)
  return (data ?? []).map((row) => ({
    id: row.id,
    name: { uz: row.name_uz, ru: row.name_ru || row.name_uz },
    isMain: row.is_main,
    vehicles: toNumber(row.vehicles),
    revenue: toNumber(row.fuel_total) + toNumber(row.income_total),
    expenses: toNumber(row.expense_total),
    profit: row.profit === null ? null : toNumber(row.profit),
    staff: toNumber(row.staff),
    openAlerts: toNumber(row.open_alerts),
    criticalAlerts: toNumber(row.critical_alerts),
    lastSaleAt: row.last_sale_at,
  }))
}

/** Namuna (?demo=1): uchta shoxobcha */
function demoOverview(days: number, now: Date): BranchOverview[] {
  const span = days + 1
  const base = [
    { id: 'demo-branch-1', uz: 'Markaziy shoxobcha', ru: 'Центральная заправка', k: 1 },
    { id: 'demo-branch-2', uz: 'Sergeli filiali', ru: 'Филиал Сергели', k: 0.72 },
    { id: 'demo-branch-3', uz: 'Yunusobod filiali', ru: 'Филиал Юнусабад', k: 0.55 },
  ]
  return base.map((item, index) => {
    const revenue = Math.round(item.k * 18_400_000 * span)
    const expenses = Math.round(item.k * 2_100_000 * span + index * 350_000)
    return {
      id: item.id,
      name: { uz: item.uz, ru: item.ru },
      isMain: index === 0,
      vehicles: Math.round(item.k * 212 * span),
      revenue,
      expenses,
      profit: index === 2 ? null : Math.round(revenue * 0.14 - expenses * 0.4),
      staff: [4, 3, 1][index] ?? 0,
      openAlerts: [0, 2, 1][index] ?? 0,
      criticalAlerts: [0, 1, 0][index] ?? 0,
      lastSaleAt: new Date(now.getTime() - (index + 1) * 7 * 60_000).toISOString(),
    }
  })
}

/**
 * Bosh sahifa (admin va ega): hamma shoxobchalar yonma-yon — tushum, xarajat, foyda,
 * mashinalar, xodimlar va ochiq ogohlantirishlar. Shu yerdan boshqa shoxobchaga o'tiladi.
 */
export function BranchesCompareCard({ className }: { className?: string }) {
  const profile = useCurrentProfile()
  const multi = (profile.branches?.length ?? 0) > 1
  const allowed = profile.role === 'admin' || profile.role === 'owner'
  if (!multi || !allowed) return null
  return <BranchesCompare className={className} />
}

function BranchesCompare({ className }: { className?: string }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const profile = useCurrentProfile()
  const { switchBranch } = useAuth()
  const ago = useTimeAgo()
  const now = useNow(60_000)
  const [range, setRange] = useState<Range>('today')
  const [switching, setSwitching] = useState<string | null>(null)
  const today = toDateKey(now)
  const from = toDateKey(addDays(now, -RANGE_DAYS[range]))
  const demo = import.meta.env.DEV && isDemoMode()
  const query = useQuery({
    queryKey: ['dashboard', 'branches-overview', from, today, demo ? 'demo' : 'live'],
    queryFn: () =>
      demo ? Promise.resolve(demoOverview(RANGE_DAYS[range], now)) : fetchOverview(from, today),
    staleTime: 60_000,
    refetchInterval: 120_000,
  })
  const rows = query.data ?? []
  const maxRevenue = Math.max(1, ...rows.map((row) => row.revenue))
  const total = rows.reduce(
    (sum, row) => ({
      revenue: sum.revenue + row.revenue,
      expenses: sum.expenses + row.expenses,
      vehicles: sum.vehicles + row.vehicles,
      staff: sum.staff + row.staff,
      alerts: sum.alerts + row.openAlerts,
    }),
    { revenue: 0, expenses: 0, vehicles: 0, staff: 0, alerts: 0 },
  )
  const profitKnown = rows.every((row) => row.profit !== null)
  const profitTotal = rows.reduce((sum, row) => sum + (row.profit ?? 0), 0)

  async function go(id: string) {
    setSwitching(id)
    try {
      await switchBranch(id)
    } catch {
      // Xato bo'lsa — joyida qoladi (yuqoridagi tugma ham xabar beradi)
    } finally {
      setSwitching(null)
    }
  }

  const money = (value: number) => (
    <>
      {formatNumber(value)}{' '}
      <span className="text-xs font-normal text-ink-muted">{t('common.currency')}</span>
    </>
  )

  return (
    <Card className={className}>
      <CardHeader
        icon={<Building2 className="size-5" aria-hidden="true" />}
        title={t('dashboard.branches.title')}
        description={t('dashboard.branches.sub')}
        action={
          <SegmentedControl
            size="sm"
            label={t('dashboard.branches.range')}
            value={range}
            onChange={setRange}
            options={[
              { value: 'today', label: t('dashboard.branches.today') },
              { value: 'week', label: t('dashboard.branches.week') },
              { value: 'month', label: t('dashboard.branches.month') },
            ]}
          />
        }
      />
      {query.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <div className="relative -mx-4 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs text-ink-muted">
                <th scope="col" className="py-2 pr-3 font-medium">
                  {t('dashboard.branches.cols.branch')}
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  {t('dashboard.branches.cols.revenue')}
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">
                  {t('dashboard.branches.cols.expenses')}
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">
                  {t('dashboard.branches.cols.profit')}
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">
                  {t('dashboard.branches.cols.vehicles')}
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">
                  {t('dashboard.branches.cols.staff')}
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  {t('dashboard.branches.cols.alerts')}
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  {t('dashboard.branches.cols.lastSale')}
                </th>
                <th scope="col" className="py-2 font-medium">
                  <span className="sr-only">{t('common.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const current = row.id === profile.branchId
                return (
                  <tr
                    key={row.id}
                    className={cn('border-b border-line/70', current && 'bg-brand/5')}
                  >
                    <th scope="row" className="py-2.5 pr-3 text-left font-semibold text-ink">
                      <span className="flex items-center gap-1.5">
                        {row.name[language]}
                        {current && (
                          <span className="rounded-md bg-brand/10 px-1.5 py-0.5 text-[11px] font-semibold text-brand dark:text-accent">
                            {t('dashboard.branches.current')}
                          </span>
                        )}
                      </span>
                    </th>
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold whitespace-nowrap text-ink">
                        {money(row.revenue)}
                      </div>
                      {/* Tushum ulushi: eng kattasiga nisbatan ingichka chiziq */}
                      <div className="mt-1 h-1.5 w-full max-w-40 rounded-full bg-panel-3">
                        <div
                          className="h-full rounded-full bg-brand"
                          style={{ width: `${Math.max(2, (row.revenue / maxRevenue) * 100)}%` }}
                        />
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 text-right whitespace-nowrap">
                      {money(row.expenses)}
                    </td>
                    <td
                      className={cn(
                        'py-2.5 pr-3 text-right font-semibold whitespace-nowrap',
                        row.profit !== null && row.profit < 0 ? 'text-danger' : 'text-ink',
                      )}
                    >
                      {row.profit === null ? (
                        <span
                          className="font-normal text-ink-muted"
                          title={t('dashboard.branches.profitUnknown')}
                        >
                          —
                        </span>
                      ) : (
                        money(row.profit)
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-right">{formatNumber(row.vehicles)}</td>
                    <td className="py-2.5 pr-3 text-right">{formatNumber(row.staff)}</td>
                    <td className="py-2.5 pr-3">
                      {row.openAlerts === 0 ? (
                        <span className="text-xs text-ink-muted">{t('dashboard.branches.ok')}</span>
                      ) : (
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap',
                            row.criticalAlerts > 0
                              ? 'bg-danger/10 text-danger'
                              : 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
                          )}
                        >
                          <TriangleAlert className="size-3.5" aria-hidden="true" />
                          {t('dashboard.branches.alerts', { n: row.openAlerts })}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-xs whitespace-nowrap text-ink-muted">
                      {ago(row.lastSaleAt)}
                    </td>
                    <td className="py-2.5 text-right">
                      {!current && (
                        <button
                          type="button"
                          onClick={() => void go(row.id)}
                          disabled={switching !== null}
                          className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-xs font-semibold text-ink hover:bg-panel-3 disabled:opacity-60"
                          aria-label={t('dashboard.branches.open', { name: row.name[language] })}
                        >
                          {switching === row.id ? (
                            <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <ArrowRightLeft className="size-3.5" aria-hidden="true" />
                          )}
                          {t('dashboard.branches.go')}
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr className="text-ink">
                <th scope="row" className="py-2.5 pr-3 text-left font-bold">
                  {t('dashboard.branches.total')}
                </th>
                <td className="py-2.5 pr-3 font-bold whitespace-nowrap">{money(total.revenue)}</td>
                <td className="py-2.5 pr-3 text-right font-semibold whitespace-nowrap">
                  {money(total.expenses)}
                </td>
                <td className="py-2.5 pr-3 text-right font-bold whitespace-nowrap">
                  {profitKnown ? money(profitTotal) : '—'}
                </td>
                <td className="py-2.5 pr-3 text-right font-semibold">
                  {formatNumber(total.vehicles)}
                </td>
                <td className="py-2.5 pr-3 text-right font-semibold">
                  {formatNumber(total.staff)}
                </td>
                <td className="py-2.5 pr-3 text-xs text-ink-muted" colSpan={3}>
                  {total.alerts > 0 ? t('dashboard.branches.alerts', { n: total.alerts }) : ''}
                </td>
              </tr>
            </tfoot>
          </table>
          {!profitKnown && (
            <p className="mt-2 text-xs text-ink-muted">{t('dashboard.branches.profitUnknown')}</p>
          )}
        </div>
      )}
    </Card>
  )
}
