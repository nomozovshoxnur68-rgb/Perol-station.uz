import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Car, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { SelectField, TextField } from '@/components/ui/Field'
import { Pagination } from '@/components/ui/Pagination'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { Sheet } from '@/components/ui/Sheet'
import { Skeleton } from '@/components/ui/Skeleton'
import { canEditRecords, canRecordSales } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import type { PaymentMethod } from '@/features/dashboard/types'
import { FuelBadge } from '@/features/fuel/components/FuelBadge'
import { refreshFuelData, useFuelCategories } from '@/features/fuel/queries'
import type { FuelCategory } from '@/features/fuel/types'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import {
  addDays,
  dateFromKey,
  formatDateTime,
  formatTime,
  getTashkentDayRange,
  getTashkentLastDaysRange,
  getTashkentMonthRange,
  isDateKey,
  toDateKey,
  type TimeRange,
} from '@/lib/dates'
import { canRetry, toAppError } from '@/lib/errors'
import { formatNumber, formatQuantity, formatUZS } from '@/lib/format'
import { useDebouncedValue } from '@/lib/useDebouncedValue'
import { useFlash } from '@/lib/useFlash'
import { useNow } from '@/lib/useNow'
import {
  deleteVehicle,
  listVehicleSales,
  PAYMENT_METHODS,
  VEHICLE_TYPES,
  type VehicleSale,
  type VehicleType,
} from './api'
import { SaleForm } from './components/SaleForm'

const PAGE_SIZE = 20

type PresetPeriod = 'today' | 'yesterday' | 'week' | 'month'
type Period = PresetPeriod | 'day'
const PRESETS: readonly PresetPeriod[] = ['today', 'yesterday', 'week', 'month']

type FormState = { mode: 'new' } | { mode: 'edit'; sale: VehicleSale } | null

function periodRange(period: Period, dayKey: string, now: Date): TimeRange {
  switch (period) {
    case 'today':
      return getTashkentDayRange(now)
    case 'yesterday':
      return getTashkentDayRange(addDays(now, -1))
    case 'week':
      return getTashkentLastDaysRange(7, now)
    case 'month':
      return getTashkentMonthRange(now)
    case 'day':
      return getTashkentDayRange(dateFromKey(dayKey))
  }
}

function RowActions({
  sale,
  name,
  onEdit,
  onDelete,
}: {
  sale: VehicleSale
  name: string
  onEdit: (sale: VehicleSale) => void
  onDelete: (sale: VehicleSale) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="flex shrink-0 justify-end gap-1">
      <Button
        variant="ghost"
        size="icon"
        onClick={() => onEdit(sale)}
        aria-label={t('vehicles.editFor', { name })}
      >
        <Pencil className="size-4" aria-hidden="true" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        onClick={() => onDelete(sale)}
        aria-label={t('vehicles.deleteFor', { name })}
        className="hover:text-danger"
      >
        <Trash2 className="size-4" aria-hidden="true" />
      </Button>
    </div>
  )
}

/** Mashinalar: kelgan mashinalar va yoqilg'i sotuvi — filtrlar, jami, ro'yxat */
export function VehiclesPage() {
  const { t } = useTranslation()
  const language = useLanguage()
  const queryClient = useQueryClient()
  const profile = useCurrentProfile()
  const canRecord = canRecordSales(profile)
  const canEdit = canEditRecords(profile)
  const now = useNow()
  const [searchParams, setSearchParams] = useSearchParams()

  const [period, setPeriod] = useState<Period>('today')
  const [dayKey, setDayKey] = useState(() => toDateKey(new Date()))
  const [categoryId, setCategoryId] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>('')
  const [vehicleType, setVehicleType] = useState<VehicleType | ''>('')
  const [plateInput, setPlateInput] = useState('')
  const plate = useDebouncedValue(plateInput.trim(), 300)
  const [form, setForm] = useState<FormState>(() =>
    searchParams.get('new') === '1' && canRecord ? { mode: 'new' } : null,
  )
  const [deleting, setDeleting] = useState<VehicleSale | null>(null)
  const [flash, showFlash] = useFlash()

  // Bosh sahifadagi "Sotuv qo'shish" tugmasi: ?new=1 — forma ochildi, manzildan olib tashlaymiz
  useEffect(() => {
    if (searchParams.has('new')) setSearchParams({}, { replace: true })
  }, [searchParams, setSearchParams])

  const range = periodRange(period, dayKey, now)
  // Sahifa raqami filtrlarga bog'langan: filtr o'zgarsa, avtomatik birinchi sahifa
  const filterKey = [range.start, range.end, categoryId, paymentMethod, vehicleType, plate].join(
    '|',
  )
  const [pageState, setPageState] = useState({ filterKey, page: 0 })
  const page = pageState.filterKey === filterKey ? pageState.page : 0
  const setPage = (next: number) => setPageState({ filterKey, page: next })

  const categories = useFuelCategories()
  const query = useQuery({
    queryKey: [
      'vehicles',
      'list',
      range.start,
      range.end,
      categoryId,
      paymentMethod,
      vehicleType,
      plate,
      page,
    ],
    queryFn: () =>
      listVehicleSales({
        range,
        categoryId: categoryId || null,
        paymentMethod: paymentMethod || null,
        vehicleType: vehicleType || null,
        plate: plate || null,
        page,
        pageSize: PAGE_SIZE,
      }),
    placeholderData: keepPreviousData,
  })

  const removal = useMutation({
    mutationFn: (id: string) => deleteVehicle(id),
    onSuccess: async () => {
      // Sahifadagi yagona yozuv o'chirilsa — oldingi sahifaga qaytamiz
      if (query.data?.rows.length === 1 && page > 0) setPage(page - 1)
      await refreshFuelData(queryClient)
      setDeleting(null)
      showFlash(t('vehicles.deleted'))
    },
  })

  const byId = new Map((categories.data ?? []).map((item) => [item.id, item]))
  const formCategories = (current?: VehicleSale): FuelCategory[] =>
    (categories.data ?? []).filter((item) => item.isActive || item.id === current?.categoryId)
  const filtered = Boolean(categoryId || paymentMethod || vehicleType || plate)
  const singleDay = period !== 'week' && period !== 'month'
  const whenOf = (sale: VehicleSale) => {
    const date = new Date(sale.recordedAt)
    return singleDay ? formatTime(date) : formatDateTime(date, language, now)
  }
  const plateOf = (sale: VehicleSale) => sale.plate ?? t('vehicles.noPlate')

  function resetFilters() {
    setCategoryId('')
    setPaymentMethod('')
    setVehicleType('')
    setPlateInput('')
  }

  const filters = (
    <Card className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
        <div className="min-w-0 lg:flex-1">
          <p className="mb-1.5 text-sm font-medium text-ink">{t('vehicles.period.label')}</p>
          <SegmentedControl
            label={t('vehicles.period.label')}
            className="grid w-full grid-cols-4 sm:inline-flex sm:w-auto"
            value={period === 'day' ? ('' as PresetPeriod) : period}
            onChange={setPeriod}
            options={PRESETS.map((value) => ({ value, label: t(`vehicles.period.${value}`) }))}
          />
        </div>
        <TextField
          label={t('vehicles.period.day')}
          type="date"
          className="lg:w-48"
          value={period === 'day' ? dayKey : ''}
          max={toDateKey(now)}
          onChange={(event) => {
            const value = event.target.value
            if (isDateKey(value)) {
              setDayKey(value)
              setPeriod('day')
            } else if (!value) {
              setPeriod('today')
            }
          }}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SelectField
          label={t('vehicles.filters.fuel')}
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
          placeholder={t('common.all')}
          options={(categories.data ?? []).map((item) => ({
            value: item.id,
            label: item.name[language],
          }))}
        />
        <SelectField
          label={t('vehicles.filters.payment')}
          value={paymentMethod}
          onChange={(event) => setPaymentMethod(event.target.value as PaymentMethod | '')}
          placeholder={t('common.all')}
          options={PAYMENT_METHODS.map((value) => ({
            value,
            label: t(`paymentMethods.${value}`),
          }))}
        />
        <SelectField
          label={t('vehicles.filters.type')}
          value={vehicleType}
          onChange={(event) => setVehicleType(event.target.value as VehicleType | '')}
          placeholder={t('common.all')}
          options={VEHICLE_TYPES.map((value) => ({ value, label: t(`vehicleTypes.${value}`) }))}
        />
        <div className="relative">
          <TextField
            label={t('vehicles.filters.plate')}
            type="search"
            value={plateInput}
            maxLength={20}
            autoComplete="off"
            placeholder={t('vehicles.filters.platePlaceholder')}
            onChange={(event) => setPlateInput(event.target.value)}
            className="[&_input]:pl-10"
          />
          <Search
            className="pointer-events-none absolute bottom-3.5 left-3.5 size-4 text-ink-muted"
            aria-hidden="true"
          />
        </div>
      </div>
      {filtered && (
        <Button variant="ghost" size="sm" onClick={resetFilters}>
          <X className="size-4" aria-hidden="true" />
          {t('vehicles.filters.reset')}
        </Button>
      )}
    </Card>
  )

  let summary = null
  let list
  if (query.isPending || categories.isPending) {
    list = (
      <div className="space-y-2" aria-busy="true">
        <Skeleton className="h-24 rounded-2xl" />
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-14 rounded-xl" />
        ))}
      </div>
    )
  } else if (query.isError || categories.isError) {
    const error = toAppError(query.error ?? categories.error)
    list = (
      <ErrorState
        title={t(`errors.${error.code}`)}
        onRetry={
          canRetry(error)
            ? () => {
                void query.refetch()
                void categories.refetch()
              }
            : undefined
        }
      />
    )
  } else {
    const data = query.data
    summary = (
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card>
          <p className="text-xs text-ink-muted">{t('vehicles.summary.vehicles')}</p>
          <p className="mt-1 text-2xl font-bold text-ink tabular-nums">
            {formatNumber(data.vehicleCount)}
          </p>
        </Card>
        <Card>
          <p className="text-xs text-ink-muted">{t('vehicles.summary.amount')}</p>
          <p className="mt-1 text-2xl font-bold text-ink tabular-nums">
            {formatNumber(data.totalAmount)}
            <span className="ml-1 text-sm font-medium text-ink-muted">{t('common.currency')}</span>
          </p>
        </Card>
        <Card className="col-span-2">
          <p className="text-xs text-ink-muted">{t('vehicles.summary.byFuel')}</p>
          {data.byFuel.length === 0 ? (
            <p className="mt-1 text-sm text-ink-faint">—</p>
          ) : (
            <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
              {data.byFuel.map((item) => {
                const category = byId.get(item.categoryId)
                return (
                  <li key={item.categoryId} className="flex items-center gap-2 text-sm">
                    {category && (
                      <FuelBadge kind={category.kind} colorSlot={category.colorSlot} size="sm" />
                    )}
                    <span>
                      <span className="block text-ink">{category?.name[language] ?? '—'}</span>
                      <span className="block text-xs text-ink-muted tabular-nums">
                        {formatQuantity(item.quantity, category?.unit ?? 'l', language)} ·{' '}
                        {formatUZS(item.amount, language)}
                      </span>
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      </div>
    )

    if (data.totalRows === 0) {
      list = filtered ? (
        <EmptyState
          icon={<Search className="size-5" aria-hidden="true" />}
          title={t('vehicles.emptyFiltered')}
          action={
            <Button variant="secondary" onClick={resetFilters}>
              {t('vehicles.filters.reset')}
            </Button>
          }
        />
      ) : (
        <EmptyState
          icon={<Car className="size-5" aria-hidden="true" />}
          title={t('vehicles.empty')}
          description={canRecord ? t('vehicles.emptyHint') : undefined}
          action={
            canRecord ? (
              <Button onClick={() => setForm({ mode: 'new' })}>
                <Plus className="size-4" aria-hidden="true" />
                {t('vehicles.add')}
              </Button>
            ) : undefined
          }
        />
      )
    } else {
      list = (
        <Card className={cn('p-0 sm:p-0', query.isPlaceholderData && 'opacity-60')}>
          {/* Kompyuter: jadval */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-ink-muted">
                <tr className="border-b border-line">
                  <th className="px-4 py-3 font-medium">{t('vehicles.columns.time')}</th>
                  <th className="px-4 py-3 font-medium">{t('vehicles.columns.plate')}</th>
                  <th className="px-4 py-3 font-medium">{t('vehicles.columns.type')}</th>
                  <th className="px-4 py-3 font-medium">{t('vehicles.columns.fuel')}</th>
                  <th className="px-4 py-3 text-right font-medium">
                    {t('vehicles.columns.quantity')}
                  </th>
                  <th className="px-4 py-3 text-right font-medium">
                    {t('vehicles.columns.amount')}
                  </th>
                  <th className="px-4 py-3 font-medium">{t('vehicles.columns.payment')}</th>
                  <th className="px-4 py-3 font-medium">{t('vehicles.columns.employee')}</th>
                  {canEdit && (
                    <th className="px-4 py-3">
                      <span className="sr-only">{t('common.actions')}</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.rows.map((sale) => {
                  const category = sale.categoryId ? byId.get(sale.categoryId) : undefined
                  return (
                    <tr key={sale.rowKey} className="hover:bg-panel-2/60">
                      <td className="px-4 py-3 whitespace-nowrap text-ink-muted tabular-nums">
                        <time dateTime={sale.recordedAt}>{whenOf(sale)}</time>
                      </td>
                      <td
                        className={cn(
                          'px-4 py-3 font-mono whitespace-nowrap',
                          sale.plate ? 'text-ink' : 'font-sans text-ink-faint',
                        )}
                      >
                        {plateOf(sale)}
                      </td>
                      <td className="px-4 py-3 text-ink-muted">
                        {t(`vehicleTypes.${sale.vehicleType}`)}
                      </td>
                      <td className="px-4 py-3">
                        {category ? (
                          <span className="flex items-center gap-2 text-ink">
                            <FuelBadge
                              kind={category.kind}
                              colorSlot={category.colorSlot}
                              size="sm"
                            />
                            {category.name[language]}
                          </span>
                        ) : (
                          <span className="text-ink-faint">{t('vehicles.noSale')}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap text-ink tabular-nums">
                        {sale.quantity === null
                          ? '—'
                          : formatQuantity(sale.quantity, category?.unit ?? 'l', language)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold whitespace-nowrap text-ink tabular-nums">
                        {sale.amount === null ? '—' : formatUZS(sale.amount, language)}
                      </td>
                      <td className="px-4 py-3 text-ink-muted">
                        {sale.paymentMethod ? t(`paymentMethods.${sale.paymentMethod}`) : '—'}
                      </td>
                      <td className="max-w-40 truncate px-4 py-3 text-ink-muted">
                        {sale.employeeName ?? sale.createdByName ?? '—'}
                      </td>
                      {canEdit && (
                        <td className="px-4 py-2">
                          <RowActions
                            sale={sale}
                            name={plateOf(sale)}
                            onEdit={(item) => setForm({ mode: 'edit', sale: item })}
                            onDelete={setDeleting}
                          />
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* Telefon: kartalar */}
          <ul className="divide-y divide-line md:hidden">
            {data.rows.map((sale) => {
              const category = sale.categoryId ? byId.get(sale.categoryId) : undefined
              return (
                <li key={sale.rowKey} className="flex items-center gap-3 p-4">
                  {category ? (
                    <FuelBadge kind={category.kind} colorSlot={category.colorSlot} />
                  ) : (
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-panel-3 text-ink-muted">
                      <Car className="size-5" aria-hidden="true" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={cn(
                          'truncate font-medium',
                          sale.plate ? 'font-mono text-ink' : 'text-ink-faint',
                        )}
                      >
                        {plateOf(sale)}
                      </span>
                      <span className="shrink-0 font-semibold text-ink tabular-nums">
                        {sale.amount === null ? '—' : formatUZS(sale.amount, language)}
                      </span>
                    </div>
                    <p className="truncate text-xs text-ink-muted">
                      <time dateTime={sale.recordedAt}>{whenOf(sale)}</time>
                      {' · '}
                      {category
                        ? `${category.name[language]} ${
                            sale.quantity === null
                              ? ''
                              : formatQuantity(sale.quantity, category.unit, language)
                          }`
                        : t('vehicles.noSale')}
                    </p>
                    <p className="truncate text-xs text-ink-faint">
                      {t(`vehicleTypes.${sale.vehicleType}`)}
                      {sale.paymentMethod && ` · ${t(`paymentMethods.${sale.paymentMethod}`)}`}
                    </p>
                  </div>
                  {canEdit && (
                    <RowActions
                      sale={sale}
                      name={plateOf(sale)}
                      onEdit={(item) => setForm({ mode: 'edit', sale: item })}
                      onDelete={setDeleting}
                    />
                  )}
                </li>
              )
            })}
          </ul>
        </Card>
      )
    }
  }

  const editing = form?.mode === 'edit' ? form.sale : undefined

  return (
    <div className="animate-fade-in space-y-5 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-ink">{t('vehicles.title')}</h1>
          <p className="mt-1 text-sm text-ink-muted">{t('vehicles.subtitle')}</p>
        </div>
        {canRecord && (
          <Button onClick={() => setForm({ mode: 'new' })}>
            <Plus className="size-4" aria-hidden="true" />
            {t('vehicles.add')}
          </Button>
        )}
      </div>

      {filters}
      {flash && <Alert tone="success">{flash}</Alert>}
      {summary}
      {list}
      {query.data && query.data.totalRows > 0 && (
        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={query.data.totalRows}
          onChange={setPage}
        />
      )}

      <Sheet
        open={form !== null}
        onClose={() => setForm(null)}
        title={t(editing ? 'vehicles.editTitle' : 'vehicles.addTitle')}
        side="drawer"
      >
        {/* Turlar yuklanmaguncha forma ochilmaydi — aks holda "tur yoʻq" deb koʻrinadi */}
        {form && !categories.data && (
          <div className="space-y-3" aria-busy="true">
            <Skeleton className="h-11 rounded-xl" />
            <Skeleton className="h-11 rounded-xl" />
            <Skeleton className="h-11 rounded-xl" />
          </div>
        )}
        {form && categories.data && (
          <SaleForm
            key={editing?.rowKey ?? 'new'}
            categories={formCategories(editing)}
            initial={editing}
            onSaved={(again) => {
              if (again) return
              setForm(null)
              showFlash(t('vehicles.saved'))
            }}
            onCancel={() => setForm(null)}
          />
        )}
      </Sheet>

      <ConfirmDialog
        open={deleting !== null}
        title={t('vehicles.deleteTitle')}
        confirmLabel={t('common.delete')}
        pending={removal.isPending}
        error={removal.isError ? t(`errors.${toAppError(removal.error).code}`) : null}
        onConfirm={() => deleting && removal.mutate(deleting.id)}
        onClose={() => {
          setDeleting(null)
          removal.reset()
        }}
      >
        {deleting &&
          t('vehicles.deleteText', {
            when: formatDateTime(new Date(deleting.recordedAt), language, now),
            plate: plateOf(deleting),
          })}
      </ConfirmDialog>
    </div>
  )
}
