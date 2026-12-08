import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Trash2, Truck } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { SelectField } from '@/components/ui/Field'
import { Pagination } from '@/components/ui/Pagination'
import { Sheet } from '@/components/ui/Sheet'
import { Skeleton } from '@/components/ui/Skeleton'
import { canManageFuel, canReceiveFuel } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useFuelBatches } from '@/features/panels/queries'
import { batchStatus, type FuelBatch } from '@/features/panels/types'
import { useLanguage } from '@/i18n/useLanguage'
import { formatDateTime } from '@/lib/dates'
import { canRetry, toAppError } from '@/lib/errors'
import { formatQuantity, formatUZS } from '@/lib/format'
import { useFlash } from '@/lib/useFlash'
import { deleteDelivery, fetchDeliveries } from '../api'
import { FUEL_KEYS, refreshFuelData, useFuelCategories } from '../queries'
import type { FuelCategory, FuelDelivery } from '../types'
import { DeliveryForm } from './DeliveryForm'
import { FuelBadge } from './FuelBadge'

const PAGE_SIZE = 20

type FormState = { mode: 'new' } | { mode: 'edit'; delivery: FuelDelivery } | null

function RowActions({
  delivery,
  name,
  onEdit,
  onDelete,
}: {
  delivery: FuelDelivery
  name: string
  onEdit: (delivery: FuelDelivery) => void
  onDelete: (delivery: FuelDelivery) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="flex justify-end gap-1">
      <Button
        variant="ghost"
        size="icon"
        onClick={() => onEdit(delivery)}
        aria-label={t('vehicles.editFor', { name })}
      >
        <Pencil className="size-4" aria-hidden="true" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        onClick={() => onDelete(delivery)}
        aria-label={t('vehicles.deleteFor', { name })}
        className="hover:text-danger"
      >
        <Trash2 className="size-4" aria-hidden="true" />
      </Button>
    </div>
  )
}

/** Partiya holati: "qoldiq 1 200 L", "navbatda" yoki "7-dek, 14:20 da tugadi" */
function BatchLine({ batch, unit }: { batch: FuelBatch | undefined; unit: FuelCategory['unit'] }) {
  const { t } = useTranslation()
  const language = useLanguage()
  if (!batch) return null
  const status = batchStatus(batch)
  const text =
    status === 'finished'
      ? t('fuel.deliveries.batchFinished', {
          date: batch.finishedAt ? formatDateTime(new Date(batch.finishedAt), language) : '—',
        })
      : status === 'selling'
        ? t('fuel.deliveries.batchLeft', {
            amount: formatQuantity(batch.remaining, unit, language),
          })
        : t('fuel.deliveries.batchWaiting')
  return (
    <span
      className={
        status === 'selling'
          ? 'block text-xs font-normal text-brand dark:text-accent'
          : 'block text-xs font-normal text-ink-faint'
      }
    >
      {text}
    </span>
  )
}

/** Yoqilg'i qabul qilish: ro'yxat, filtr, qo'shish/o'zgartirish/o'chirish */
export function DeliveriesTab({ startWithNewForm = false }: { startWithNewForm?: boolean }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const queryClient = useQueryClient()
  const profile = useCurrentProfile()
  const canAdd = canReceiveFuel(profile)
  const canEdit = canManageFuel(profile)

  const [filter, setFilter] = useState('')
  const [page, setPage] = useState(0)
  const [form, setForm] = useState<FormState>(() =>
    startWithNewForm && canAdd ? { mode: 'new' } : null,
  )
  const [deleting, setDeleting] = useState<FuelDelivery | null>(null)
  const [flash, showFlash] = useFlash()

  const categories = useFuelCategories()
  // Har bir qabul — partiya: qancha qoldi va qachon tugadi (FIFO)
  const batches = useFuelBatches()
  const batchOf = new Map((batches.data ?? []).map((batch) => [batch.id, batch]))
  const query = useQuery({
    queryKey: [...FUEL_KEYS.deliveries, filter, page],
    queryFn: () => fetchDeliveries({ categoryId: filter || null, page, pageSize: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  })

  const removal = useMutation({
    mutationFn: (id: string) => deleteDelivery(id),
    onSuccess: async () => {
      // Sahifadagi yagona yozuv o'chirilsa — oldingi sahifaga qaytamiz
      if (query.data?.rows.length === 1 && page > 0) setPage(page - 1)
      await refreshFuelData(queryClient)
      setDeleting(null)
      showFlash(t('fuel.deliveries.deleted'))
    },
  })

  const byId = new Map((categories.data ?? []).map((item) => [item.id, item]))
  const nameOf = (id: string) => byId.get(id)?.name[language] ?? '—'
  const formCategories = (current?: FuelDelivery): FuelCategory[] =>
    (categories.data ?? []).filter((item) => item.isActive || item.id === current?.categoryId)

  const toolbar = (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <SelectField
        label={t('fuel.deliveries.filter')}
        className="sm:w-64"
        value={filter}
        onChange={(event) => {
          setFilter(event.target.value)
          setPage(0)
        }}
        placeholder={t('common.all')}
        options={(categories.data ?? []).map((item) => ({
          value: item.id,
          label: item.name[language],
        }))}
      />
      {canAdd && (
        <Button onClick={() => setForm({ mode: 'new' })}>
          <Plus className="size-4" aria-hidden="true" />
          {t('fuel.deliveries.add')}
        </Button>
      )}
    </div>
  )

  let content
  if (query.isPending || categories.isPending) {
    content = (
      <div className="space-y-2" aria-busy="true">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-14 rounded-xl" />
        ))}
      </div>
    )
  } else if (query.isError || categories.isError) {
    const error = toAppError(query.error ?? categories.error)
    content = (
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
  } else if (query.data.total === 0) {
    content = (
      <EmptyState
        icon={<Truck className="size-5" aria-hidden="true" />}
        title={t('fuel.deliveries.empty')}
        description={canAdd ? t('fuel.deliveries.emptyHint') : undefined}
      />
    )
  } else {
    const rows = query.data.rows
    content = (
      <Card className="p-0 sm:p-0">
        {/* Kompyuter: jadval */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-ink-muted">
              <tr className="border-b border-line">
                <th className="px-4 py-3 font-medium">{t('fuel.deliveries.columns.date')}</th>
                <th className="px-4 py-3 font-medium">{t('fuel.deliveries.columns.fuel')}</th>
                <th className="px-4 py-3 text-right font-medium">
                  {t('fuel.deliveries.columns.quantity')}
                </th>
                <th className="px-4 py-3 text-right font-medium">
                  {t('fuel.deliveries.columns.unitCost')}
                </th>
                <th className="px-4 py-3 text-right font-medium">
                  {t('fuel.deliveries.columns.total')}
                </th>
                <th className="px-4 py-3 font-medium">{t('fuel.deliveries.columns.supplier')}</th>
                <th className="px-4 py-3 font-medium">{t('fuel.deliveries.columns.by')}</th>
                {canEdit && (
                  <th className="px-4 py-3 text-right font-medium">
                    <span className="sr-only">{t('common.actions')}</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((delivery) => {
                const category = byId.get(delivery.categoryId)
                const unit = category?.unit ?? 'l'
                return (
                  <tr key={delivery.id} className="hover:bg-panel-2/60">
                    <td className="px-4 py-3 whitespace-nowrap text-ink-muted">
                      {formatDateTime(new Date(delivery.deliveredAt), language)}
                    </td>
                    <td className="px-4 py-3">
                      <span className="flex items-center gap-2 text-ink">
                        {category && (
                          <FuelBadge
                            kind={category.kind}
                            colorSlot={category.colorSlot}
                            size="sm"
                          />
                        )}
                        {nameOf(delivery.categoryId)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold whitespace-nowrap text-ink tabular-nums">
                      {formatQuantity(delivery.quantity, unit, language)}
                      <BatchLine batch={batchOf.get(delivery.id)} unit={unit} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap text-ink-muted tabular-nums">
                      {delivery.unitCost === null ? '—' : formatUZS(delivery.unitCost, language)}
                      {delivery.salePrice !== null && (
                        <span className="block text-xs text-ink-faint">
                          {t('fuel.deliveries.saleShort', {
                            price: formatUZS(delivery.salePrice, language),
                          })}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap text-ink tabular-nums">
                      {delivery.totalCost === null ? '—' : formatUZS(delivery.totalCost, language)}
                    </td>
                    <td className="max-w-48 px-4 py-3 text-ink-muted">
                      <span className="block truncate">{delivery.supplier ?? '—'}</span>
                      {delivery.documentNumber && (
                        <span className="block truncate text-xs text-ink-faint">
                          № {delivery.documentNumber}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-ink-muted">
                      {delivery.createdByName ?? t('common.unknownUser')}
                    </td>
                    {canEdit && (
                      <td className="px-4 py-2">
                        <RowActions
                          delivery={delivery}
                          name={nameOf(delivery.categoryId)}
                          onEdit={(item) => setForm({ mode: 'edit', delivery: item })}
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
          {rows.map((delivery) => {
            const category = byId.get(delivery.categoryId)
            const unit = category?.unit ?? 'l'
            return (
              <li key={delivery.id} className="flex items-start gap-3 p-4">
                {category && <FuelBadge kind={category.kind} colorSlot={category.colorSlot} />}
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-medium text-ink">
                      {nameOf(delivery.categoryId)}
                    </span>
                    <span className="shrink-0 text-right font-semibold text-ink tabular-nums">
                      {formatQuantity(delivery.quantity, unit, language)}
                      <BatchLine batch={batchOf.get(delivery.id)} unit={unit} />
                    </span>
                  </div>
                  <p className="text-xs text-ink-muted">
                    {formatDateTime(new Date(delivery.deliveredAt), language)}
                    {delivery.totalCost !== null && ` · ${formatUZS(delivery.totalCost, language)}`}
                  </p>
                  {(delivery.supplier || delivery.documentNumber) && (
                    <p className="truncate text-xs text-ink-faint">
                      {[
                        delivery.supplier,
                        delivery.documentNumber && `№ ${delivery.documentNumber}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </div>
                {canEdit && (
                  <RowActions
                    delivery={delivery}
                    name={nameOf(delivery.categoryId)}
                    onEdit={(item) => setForm({ mode: 'edit', delivery: item })}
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

  const editing = form?.mode === 'edit' ? form.delivery : undefined
  const deletingCategory = deleting ? byId.get(deleting.categoryId) : undefined

  return (
    <div className="space-y-4">
      {toolbar}
      {flash && <Alert tone="success">{flash}</Alert>}
      {content}
      {query.data && (
        <Pagination page={page} pageSize={PAGE_SIZE} total={query.data.total} onChange={setPage} />
      )}

      <Sheet
        open={form !== null}
        onClose={() => setForm(null)}
        title={t(editing ? 'fuel.deliveries.editTitle' : 'fuel.deliveries.addTitle')}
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
          <DeliveryForm
            key={editing?.id ?? 'new'}
            categories={formCategories(editing)}
            initial={editing}
            onSaved={() => {
              setForm(null)
              showFlash(t('fuel.deliveries.saved'))
            }}
            onCancel={() => setForm(null)}
          />
        )}
      </Sheet>

      <ConfirmDialog
        open={deleting !== null}
        title={t('fuel.deliveries.deleteTitle')}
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
          t('fuel.deliveries.deleteText', {
            when: formatDateTime(new Date(deleting.deliveredAt), language),
            amount: formatQuantity(deleting.quantity, deletingCategory?.unit ?? 'l', language),
            fuel: deletingCategory?.name[language] ?? '',
          })}
      </ConfirmDialog>
    </div>
  )
}
