import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  Download,
  LoaderCircle,
  Pencil,
  Plus,
  Receipt,
  Scale,
  Trash2,
  Vault,
  Wallet,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { DateRangeField } from '@/components/ui/DateRangeField'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { PageHeader } from '@/components/ui/PageHeader'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { Sheet } from '@/components/ui/Sheet'
import { Skeleton } from '@/components/ui/Skeleton'
import { StatCard } from '@/components/ui/StatCard'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { StatusBanner } from '@/features/dashboard/components/StatusBanner'
import { periodSpan } from '@/features/reports/calc'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { dateFromKey, formatDateTime, formatDayMonth, formatLongDate, toDateKey } from '@/lib/dates'
import { isDemoMode } from '@/lib/demo'
import { toAppError } from '@/lib/errors'
import { formatNumber, formatUZS } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import type { CashType, MoneyRecord, RecordKind } from './api'
import {
  cashFlow,
  cashGap,
  expectedCash,
  groupByCategory,
  METHODS,
  netResult,
  sumFinance,
  totalIncome,
  type FinanceDay,
} from './calc'
import {
  useDailyFinance,
  useDeleteRecord,
  useFinanceCategories,
  useRecords,
  type Span,
} from './queries'
import { RecordForm } from './RecordForm'

type Period = 'today' | 'week' | 'month' | 'custom'

const PAGE = 30

/** "−1 250 000" / "+1 250 000" */
function signed(value: number): string {
  return `${value < 0 ? '−' : value > 0 ? '+' : ''}${formatNumber(Math.abs(value))}`
}

function dotted(key: string): string {
  const [year, month, day] = key.split('-')
  return `${day}.${month}.${year}`
}

/** Kunlik hisob jadvali — har kun avtomatik hisoblanadi */
function DailyTable({ days }: { days: FinanceDay[] }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const rows = [...days].reverse()
  const totals = sumFinance(days)
  const head = 'px-3 py-2.5 text-xs font-medium whitespace-nowrap text-ink-muted'
  const cell = 'px-3 py-2.5 whitespace-nowrap tabular-nums'
  return (
    <div className="-mx-4 overflow-x-auto sm:-mx-5">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="border-y border-line bg-panel-2">
          <tr>
            <th scope="col" className={cn(head, 'pl-4 text-left sm:pl-5')}>
              {t('finance.table.date')}
            </th>
            <th scope="col" className={cn(head, 'text-right')}>
              {t('finance.table.fuel')}
            </th>
            <th scope="col" className={cn(head, 'text-right')}>
              {t('finance.table.other')}
            </th>
            <th scope="col" className={cn(head, 'text-right')}>
              {t('finance.table.expense')}
            </th>
            <th scope="col" className={cn(head, 'text-right')}>
              {t('finance.table.net')}
            </th>
            <th scope="col" className={cn(head, 'text-right')}>
              {t('finance.table.expected')}
            </th>
            <th scope="col" className={cn(head, 'text-right')}>
              {t('finance.table.counted')}
            </th>
            <th scope="col" className={cn(head, 'pr-4 text-right sm:pr-5')}>
              {t('finance.table.gap')}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((day) => {
            const net = netResult(day)
            const gap = cashGap(day)
            const expected = expectedCash(day)
            return (
              <tr key={day.key} className="hover:bg-panel-2/60">
                <th
                  scope="row"
                  className={cn(cell, 'pl-4 text-left font-medium text-ink sm:pl-5')}
                  title={formatLongDate(dateFromKey(day.key), language)}
                >
                  {formatDayMonth(dateFromKey(day.key), language)}
                </th>
                <td className={cn(cell, 'text-right text-ink')}>{formatNumber(day.fuel.total)}</td>
                <td className={cn(cell, 'text-right text-ink')}>{formatNumber(day.other.total)}</td>
                <td className={cn(cell, 'text-right text-ink')}>
                  {formatNumber(day.expense.total)}
                </td>
                <td
                  className={cn(
                    cell,
                    'text-right font-semibold',
                    net < 0 ? 'text-danger-ink' : 'text-ink',
                  )}
                >
                  {signed(net)}
                </td>
                <td className={cn(cell, 'text-right text-ink-muted')}>
                  {expected === null ? '—' : formatNumber(expected)}
                </td>
                <td className={cn(cell, 'text-right text-ink-muted')}>
                  {day.closing === null ? '—' : formatNumber(day.closing)}
                </td>
                <td
                  className={cn(
                    cell,
                    'pr-4 text-right font-semibold sm:pr-5',
                    gap === null
                      ? 'font-normal text-ink-faint'
                      : gap < 0
                        ? 'text-danger-ink'
                        : gap > 0
                          ? 'text-warning-ink'
                          : 'text-success-ink',
                  )}
                >
                  {gap === null ? '—' : signed(gap)}
                </td>
              </tr>
            )
          })}
        </tbody>
        <tfoot className="border-t-2 border-line">
          <tr>
            <th scope="row" className={cn(cell, 'pl-4 text-left font-semibold text-ink sm:pl-5')}>
              {t('reports.table.total')}
            </th>
            <td className={cn(cell, 'text-right font-semibold text-ink')}>
              {formatNumber(totals.fuel.total)}
            </td>
            <td className={cn(cell, 'text-right font-semibold text-ink')}>
              {formatNumber(totals.other.total)}
            </td>
            <td className={cn(cell, 'text-right font-semibold text-ink')}>
              {formatNumber(totals.expense.total)}
            </td>
            <td
              className={cn(
                cell,
                'text-right font-bold',
                totals.net < 0 ? 'text-danger-ink' : 'text-ink',
              )}
            >
              {signed(totals.net)}
            </td>
            <td colSpan={3} />
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

/** To'lov turlari bo'yicha: kirim, chiqim, farq */
function MethodSplit({ days }: { days: FinanceDay[] }) {
  const { t } = useTranslation()
  const totals = sumFinance(days)
  return (
    <dl className="divide-y divide-line text-sm">
      {METHODS.map((method) => {
        const income = totals.income[method]
        const expense = totals.expense[method]
        const difference = income - expense
        return (
          <div key={method} className="flex items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <dt className="font-medium text-ink">{t(`paymentMethods.${method}`)}</dt>
              <dd className="mt-0.5 truncate text-xs text-ink-muted tabular-nums">
                {t('finance.income')} {formatNumber(income)} · {t('finance.expense')}{' '}
                {formatNumber(expense)}
              </dd>
            </div>
            <dd
              className={cn(
                'shrink-0 font-semibold tabular-nums',
                difference < 0 ? 'text-danger-ink' : 'text-ink',
              )}
              title={t('finance.difference')}
            >
              {signed(difference)}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

/** Chiqimlar toifalar bo'yicha (bitta rang, kattasidan kichigiga) */
function CategoryBars({ records, name }: { records: MoneyRecord[]; name: (id: string) => string }) {
  const { t } = useTranslation()
  const groups = groupByCategory(records).slice(0, 6)
  const total = groups.reduce((sum, item) => sum + item.amount, 0)
  if (groups.length === 0) {
    return <p className="py-6 text-center text-sm text-ink-muted">{t('finance.noExpenses')}</p>
  }
  return (
    <ul className="space-y-3">
      {groups.map((item) => {
        const share = total > 0 ? item.amount / total : 0
        return (
          <li key={item.categoryId}>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate text-ink">{name(item.categoryId)}</span>
              <span className="shrink-0 font-semibold text-ink tabular-nums">
                {formatNumber(item.amount)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div
                className="h-2 flex-1 overflow-hidden rounded-full bg-panel-3"
                aria-hidden="true"
              >
                <div
                  className="h-full rounded-full bg-brand"
                  style={{ width: `${Math.max(share * 100, 2)}%` }}
                />
              </div>
              <span className="w-9 shrink-0 text-right text-xs text-ink-muted tabular-nums">
                {Math.round(share * 100)}%
              </span>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/** Tanlangan oxirgi kunning kassasi: kun boshi, harakat, bo'lishi kerak, sanoq, farq */
function TillCard({
  day,
  canCount,
  onCount,
}: {
  day: FinanceDay | undefined
  canCount: boolean
  onCount: (type: CashType) => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  if (!day) return null
  const gap = cashGap(day)
  const expected = expectedCash(day)
  const lines: [string, string, string?][] = [
    [t('finance.till.opening'), day.opening === null ? '—' : formatNumber(day.opening)],
    [t('finance.till.flow'), signed(cashFlow(day))],
    [t('finance.till.expected'), expected === null ? '—' : formatNumber(expected), 'font-semibold'],
    [t('finance.till.counted'), day.closing === null ? '—' : formatNumber(day.closing)],
  ]
  return (
    <Card>
      <CardHeader
        icon={<Vault className="size-5" aria-hidden="true" />}
        title={t('finance.till.title')}
        description={formatLongDate(dateFromKey(day.key), language)}
      />
      <dl className="space-y-2 text-sm">
        {lines.map(([label, value, extra]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt className="text-ink-muted">{label}</dt>
            <dd className={cn('text-ink tabular-nums', extra)}>{value}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-3 border-t border-line pt-2">
          <dt className="font-medium text-ink">{t('finance.till.gap')}</dt>
          <dd
            className={cn(
              'font-bold tabular-nums',
              gap === null
                ? 'text-ink-faint'
                : gap < 0
                  ? 'text-danger-ink'
                  : gap > 0
                    ? 'text-warning-ink'
                    : 'text-success-ink',
            )}
          >
            {gap === null ? '—' : gap === 0 ? t('finance.till.exact') : signed(gap)}
          </dd>
        </div>
      </dl>
      {day.opening === null ? (
        <p className="mt-3 text-xs text-ink-faint">{t('finance.till.noOpening')}</p>
      ) : null}
      {canCount ? (
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Button variant="secondary" size="sm" onClick={() => onCount('opening')}>
            {t('finance.till.countOpening')}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onCount('closing')}>
            {t('finance.till.countClosing')}
          </Button>
        </div>
      ) : null}
    </Card>
  )
}

interface FormState {
  kind: RecordKind
  record?: MoneyRecord
  cashType?: CashType
}

/**
 * Kirim-chiqim: davr bo'yicha kirim, chiqim va natija; har kunlik avtomatik hisob;
 * to'lov turlari, chiqim toifalari, kassa solishtiruvi va yozuvlar ro'yxati.
 * Kim nima qila olishi ruxsatlarga bog'liq (admin panel → Rollar va ruxsatlar).
 */
export function FinancePage() {
  const { t } = useTranslation()
  const language = useLanguage()
  const now = useNow()
  const profile = useCurrentProfile()
  const todayKey = toDateKey(now)
  const [period, setPeriod] = useState<Period>('week')
  const [custom, setCustom] = useState<Span>(() => periodSpan('month', now))
  const span: Span = period === 'custom' ? custom : periodSpan(period, now)
  const [tab, setTab] = useState<RecordKind>('income')
  const [limit, setLimit] = useState(PAGE)
  const [form, setForm] = useState<FormState | null>(null)
  const [removing, setRemoving] = useState<MoneyRecord | null>(null)
  const [removeError, setRemoveError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [exportFailed, setExportFailed] = useState(false)
  const demo = import.meta.env.DEV && isDemoMode()

  const canCreate = can(profile, 'finance', 'create')
  const canEdit = can(profile, 'finance', 'edit')
  const canDelete = can(profile, 'finance', 'delete')
  const canSeeCash = can(profile, 'cash', 'view')
  const canAddCash = can(profile, 'cash', 'create')
  const cashModule = (kind: RecordKind) => (kind === 'cash' ? 'cash' : 'finance')

  const days = useDailyFinance(span)
  const categories = useFinanceCategories()
  const incomes = useRecords('income', span)
  const expenses = useRecords('expense', span)
  const records = useRecords(tab, span, tab !== 'cash' || canSeeCash)
  const remove = useDeleteRecord()

  const list = days.data ?? []
  const totals = sumFinance(list)
  const lastDay = list.at(-1)
  const categoryName = (id: string) => {
    const item = categories.data?.find((category) => category.id === id)
    return item ? (language === 'ru' ? item.nameRu : item.nameUz) : '—'
  }

  function switchTab(next: RecordKind) {
    setTab(next)
    setLimit(PAGE)
  }

  function confirmRemove() {
    if (!removing) return
    setRemoveError(null)
    remove.mutate(removing, {
      onSuccess: () => setRemoving(null),
      onError: (error) => setRemoveError(t(`errors.${toAppError(error).code}`)),
    })
  }

  async function exportExcel() {
    setExporting(true)
    setExportFailed(false)
    try {
      const { exportXlsx } = await import('@/lib/xlsx')
      const income = incomes.data ?? []
      const spent = expenses.data ?? []
      const recordRows = (items: MoneyRecord[]) =>
        items.map((item) => [
          formatDateTime(new Date(item.at), language, now),
          categoryName(item.categoryId),
          t(`paymentMethods.${item.method}`),
          item.amount,
          item.description ?? '',
        ])
      const recordColumns = [
        { header: t('finance.table.time'), width: 18 },
        { header: t('finance.form.category'), width: 24 },
        { header: t('finance.form.method'), width: 12 },
        { header: t('finance.form.amount'), width: 16, numFmt: '#,##0' },
        { header: t('finance.form.description'), width: 36 },
      ]
      await exportXlsx(`kirim_chiqim_${span.from}_${span.to}.xlsx`, [
        {
          name: t('finance.dailyTitle'),
          columns: [
            { header: t('finance.table.date'), width: 12 },
            { header: t('finance.table.fuel'), width: 16, numFmt: '#,##0' },
            { header: t('finance.table.other'), width: 14, numFmt: '#,##0' },
            { header: t('finance.table.expense'), width: 14, numFmt: '#,##0' },
            { header: t('finance.table.net'), width: 16, numFmt: '#,##0' },
            { header: t('finance.table.expected'), width: 16, numFmt: '#,##0' },
            { header: t('finance.table.counted'), width: 16, numFmt: '#,##0' },
            { header: t('finance.table.gap'), width: 12, numFmt: '#,##0' },
          ],
          rows: [
            ...list.map((day) => [
              dotted(day.key),
              day.fuel.total,
              day.other.total,
              day.expense.total,
              netResult(day),
              expectedCash(day),
              day.closing,
              cashGap(day),
            ]),
            [
              t('reports.table.total'),
              `=SUM(B2:B${list.length + 1})`,
              `=SUM(C2:C${list.length + 1})`,
              `=SUM(D2:D${list.length + 1})`,
              `=SUM(E2:E${list.length + 1})`,
              null,
              null,
              null,
            ],
          ],
          styles: Object.fromEntries(
            Array.from({ length: 8 }, (_, col) => [`${list.length}:${col}`, { bold: true }]),
          ),
        },
        { name: t('finance.tabs.income'), columns: recordColumns, rows: recordRows(income) },
        { name: t('finance.tabs.expense'), columns: recordColumns, rows: recordRows(spent) },
      ])
    } catch {
      setExportFailed(true)
    } finally {
      setExporting(false)
    }
  }

  const tabs: { key: RecordKind; label: string }[] = [
    { key: 'income', label: t('finance.tabs.income') },
    { key: 'expense', label: t('finance.tabs.expense') },
    ...(canSeeCash ? [{ key: 'cash' as const, label: t('finance.tabs.cash') }] : []),
  ]
  const shown = (records.data ?? []).slice(0, limit)
  const recordCanEdit = (kind: RecordKind) => can(profile, cashModule(kind), 'edit')
  const recordCanDelete = (kind: RecordKind) => can(profile, cashModule(kind), 'delete')

  return (
    <div className="animate-fade-in space-y-4 sm:space-y-5">
      <PageHeader
        icon={Wallet}
        title={t('finance.title')}
        subtitle={t('finance.subtitle')}
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => void exportExcel()}
              disabled={exporting || list.length === 0}
            >
              {exporting ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="size-4" aria-hidden="true" />
              )}
              Excel
            </Button>
            {canCreate && (
              <>
                <Button variant="success" onClick={() => setForm({ kind: 'income' })}>
                  <Plus className="size-4" aria-hidden="true" />
                  {t('finance.addIncome')}
                </Button>
                <Button variant="danger" onClick={() => setForm({ kind: 'expense' })}>
                  <Plus className="size-4" aria-hidden="true" />
                  {t('finance.addExpense')}
                </Button>
              </>
            )}
          </>
        }
      />

      {demo && <StatusBanner tone="demo">{t('dashboard.demoBanner')}</StatusBanner>}
      {exportFailed && <Alert tone="error">{t('excel.exportError')}</Alert>}

      <div className="flex flex-wrap items-center gap-2">
        <SegmentedControl<Period>
          label={t('finance.period')}
          value={period}
          onChange={setPeriod}
          options={[
            { value: 'today', label: t('reports.period.today') },
            { value: 'week', label: t('reports.period.week') },
            { value: 'month', label: t('reports.period.month') },
            { value: 'custom', label: t('finance.custom') },
          ]}
        />
        {period === 'custom' && (
          <DateRangeField
            from={custom.from}
            to={custom.to}
            max={todayKey}
            onChange={(range) => setCustom(range)}
          />
        )}
        {days.isFetching && !days.isPending && (
          <LoaderCircle
            className="size-4 animate-spin text-ink-muted"
            aria-label={t('common.loading')}
          />
        )}
      </div>

      {days.isPending ? (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-busy="true">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-32 rounded-xl" />
          ))}
        </div>
      ) : days.isError ? (
        <ErrorState
          title={t('finance.loadError')}
          error={days.error}
          onRetry={() => void days.refetch()}
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <StatCard
              title={t('finance.kpi.income')}
              icon={ArrowDownLeft}
              tone="green"
              value={formatNumber(totals.income.total)}
              unit={t('common.currency')}
              trend={list.map(totalIncome)}
              hint={t('finance.kpi.incomeHint', { fuel: formatNumber(totals.fuel.total) })}
            />
            <StatCard
              title={t('finance.kpi.expense')}
              icon={ArrowUpRight}
              tone="rose"
              value={formatNumber(totals.expense.total)}
              unit={t('common.currency')}
              trend={list.map((day) => day.expense.total)}
              hint={t('finance.kpi.expenseHint', { n: expenses.data?.length ?? 0 })}
            />
            <StatCard
              title={t('finance.kpi.net')}
              icon={Scale}
              tone="blue"
              value={signed(totals.net)}
              unit={t('common.currency')}
              trend={list.map(netResult)}
              hint={
                totals.activeDays > 1
                  ? t('finance.kpi.average', { value: formatNumber(Math.round(totals.averageNet)) })
                  : undefined
              }
            />
            <StatCard
              title={t('finance.kpi.cash')}
              icon={Wallet}
              tone="violet"
              value={signed(totals.cashFlow)}
              unit={t('common.currency')}
              trend={list.map(cashFlow)}
              hint={t('finance.kpi.cashHint')}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader
                icon={<Receipt className="size-5" aria-hidden="true" />}
                title={t('finance.methodsTitle')}
                description={t('finance.methodsHint')}
              />
              <MethodSplit days={list} />
            </Card>
            <Card>
              <CardHeader
                icon={<ArrowUpRight className="size-5" aria-hidden="true" />}
                title={t('finance.categoriesTitle')}
                description={t('finance.categoriesHint')}
              />
              {expenses.isPending ? (
                <Skeleton className="h-40 rounded-xl" />
              ) : (
                <CategoryBars records={expenses.data ?? []} name={categoryName} />
              )}
            </Card>
            {canSeeCash ? (
              <TillCard
                day={lastDay}
                canCount={canAddCash && lastDay?.key === todayKey}
                onCount={(type) => setForm({ kind: 'cash', cashType: type })}
              />
            ) : (
              <Card>
                <CardHeader
                  icon={<CalendarDays className="size-5" aria-hidden="true" />}
                  title={t('finance.bestTitle')}
                />
                <p className="text-sm text-ink-muted">
                  {totals.best
                    ? t('finance.best', {
                        date: formatLongDate(dateFromKey(totals.best.key), language),
                        value: formatUZS(totals.best.net, language),
                      })
                    : t('finance.noData')}
                </p>
              </Card>
            )}
          </div>

          <Card>
            <CardHeader
              icon={<CalendarDays className="size-5" aria-hidden="true" />}
              title={t('finance.dailyTitle')}
              description={t('finance.dailyHint')}
            />
            {list.length === 0 ? (
              <p className="py-6 text-center text-sm text-ink-muted">{t('finance.noData')}</p>
            ) : (
              <DailyTable days={list} />
            )}
          </Card>
        </>
      )}

      <Card>
        <CardHeader
          icon={<Receipt className="size-5" aria-hidden="true" />}
          title={t('finance.recordsTitle')}
          description={t('finance.recordsHint', {
            from: dotted(span.from),
            to: dotted(span.to),
          })}
          action={
            tab === 'cash' && canAddCash ? (
              <Button size="sm" variant="secondary" onClick={() => setForm({ kind: 'cash' })}>
                <Plus className="size-4" aria-hidden="true" />
                {t('finance.addCash')}
              </Button>
            ) : undefined
          }
        />
        <SegmentedControl<RecordKind>
          label={t('finance.recordsTitle')}
          value={tab}
          onChange={switchTab}
          options={tabs.map((item) => ({ value: item.key, label: item.label }))}
          className="mb-3"
        />
        {records.isPending ? (
          <div className="space-y-2">
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton key={index} className="h-14 rounded-lg" />
            ))}
          </div>
        ) : records.isError ? (
          <ErrorState
            title={t('finance.loadError')}
            error={records.error}
            onRetry={() => void records.refetch()}
          />
        ) : shown.length === 0 ? (
          <EmptyState
            icon={<Receipt className="size-6" aria-hidden="true" />}
            title={t('finance.emptyTitle')}
            description={t(`finance.empty.${tab}`)}
          />
        ) : (
          <>
            <ul className="divide-y divide-line">
              {shown.map((item) => {
                const positive =
                  item.kind === 'income' || (item.kind === 'cash' && item.cashType !== 'cash_out')
                const title =
                  item.kind === 'cash'
                    ? t(`admin.enums.cash.${item.cashType ?? 'cash_in'}`)
                    : categoryName(item.categoryId)
                return (
                  <li key={item.id} className="flex items-center gap-3 py-3">
                    <span
                      className={cn(
                        'grid size-9 shrink-0 place-items-center rounded-lg',
                        positive
                          ? 'bg-success/10 text-success-ink'
                          : 'bg-danger/10 text-danger-ink',
                      )}
                      aria-hidden="true"
                    >
                      {positive ? (
                        <ArrowDownLeft className="size-4" />
                      ) : (
                        <ArrowUpRight className="size-4" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">{title}</p>
                      <p className="truncate text-xs text-ink-muted">
                        {formatDateTime(new Date(item.at), language, now)}
                        {item.kind !== 'cash' && ` · ${t(`paymentMethods.${item.method}`)}`}
                        {item.description && ` · ${item.description}`}
                      </p>
                    </div>
                    <p
                      className={cn(
                        'shrink-0 text-sm font-semibold tabular-nums',
                        item.kind === 'cash'
                          ? 'text-ink'
                          : positive
                            ? 'text-success-ink'
                            : 'text-danger-ink',
                      )}
                    >
                      {item.kind === 'cash' ? '' : positive ? '+' : '−'}
                      {formatNumber(item.amount)}
                    </p>
                    {(recordCanEdit(item.kind) || recordCanDelete(item.kind)) && (
                      <div className="flex shrink-0 gap-0.5">
                        {recordCanEdit(item.kind) && (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`${t('common.edit')}: ${title}`}
                            onClick={() => setForm({ kind: item.kind, record: item })}
                          >
                            <Pencil className="size-4" aria-hidden="true" />
                          </Button>
                        )}
                        {recordCanDelete(item.kind) && (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`${t('common.delete')}: ${title}`}
                            onClick={() => {
                              setRemoveError(null)
                              setRemoving(item)
                            }}
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
            {(records.data?.length ?? 0) > limit && (
              <div className="pt-3 text-center">
                <Button variant="secondary" size="sm" onClick={() => setLimit(limit + PAGE)}>
                  {t('finance.more', { n: (records.data?.length ?? 0) - limit })}
                </Button>
              </div>
            )}
          </>
        )}
        {!canEdit && canCreate && (
          <Alert tone="info" className="mt-3">
            {t('finance.createOnly')}
          </Alert>
        )}
        {!canDelete && canEdit && (
          <p className="mt-3 text-xs text-ink-faint">{t('finance.noDelete')}</p>
        )}
      </Card>

      <Sheet
        open={form !== null}
        onClose={() => setForm(null)}
        side="drawer"
        title={
          form
            ? t(form.record ? `finance.form.edit.${form.kind}` : `finance.form.new.${form.kind}`)
            : ''
        }
      >
        {form && categories.data ? (
          <RecordForm
            key={`${form.kind}-${form.record?.id ?? 'new'}-${form.cashType ?? ''}`}
            kind={form.kind}
            record={form.record}
            cashType={form.cashType}
            categories={categories.data}
            onKindChange={(kind) => setForm({ kind })}
            onSaved={() => {
              setForm(null)
              if (form.kind !== tab && (form.kind !== 'cash' || canSeeCash)) switchTab(form.kind)
            }}
            onCancel={() => setForm(null)}
          />
        ) : form ? (
          <Skeleton className="h-72 rounded-xl" />
        ) : null}
      </Sheet>

      <ConfirmDialog
        open={removing !== null}
        title={t('finance.deleteTitle')}
        confirmLabel={t('common.delete')}
        onConfirm={confirmRemove}
        onClose={() => setRemoving(null)}
        pending={remove.isPending}
        error={removeError}
      >
        {removing
          ? t('finance.deleteBody', {
              amount: formatUZS(removing.amount, language),
              date: formatDateTime(new Date(removing.at), language, now),
            })
          : null}
      </ConfirmDialog>
    </div>
  )
}
