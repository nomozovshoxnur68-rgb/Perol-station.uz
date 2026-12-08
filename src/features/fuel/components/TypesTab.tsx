import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Fuel, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { Sheet } from '@/components/ui/Sheet'
import { Skeleton } from '@/components/ui/Skeleton'
import { Switch } from '@/components/ui/Switch'
import { canDeleteFuelType, canManageFuel } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { canRetry, toAppError } from '@/lib/errors'
import { formatQuantity, formatUnit, formatUZS } from '@/lib/format'
import { useFlash } from '@/lib/useFlash'
import { deleteFuelCategory, setFuelCategoryActive } from '../api'
import { refreshFuelData, useFuelCategories } from '../queries'
import type { FuelCategory } from '../types'
import { CategoryForm } from './CategoryForm'
import { FuelBadge } from './FuelBadge'

type FormState = { mode: 'new' } | { mode: 'edit'; category: FuelCategory } | null

/** Yoqilg'i turlari va narxlari */
export function TypesTab({ startWithNewForm = false }: { startWithNewForm?: boolean }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const queryClient = useQueryClient()
  const profile = useCurrentProfile()
  const canManage = canManageFuel(profile)
  const canDelete = canDeleteFuelType(profile)
  const query = useFuelCategories()
  const [form, setForm] = useState<FormState>(() =>
    startWithNewForm && canManage ? { mode: 'new' } : null,
  )
  const [deleting, setDeleting] = useState<FuelCategory | null>(null)
  const [flash, showFlash] = useFlash()

  const toggle = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      setFuelCategoryActive(id, isActive),
    onSettled: () => refreshFuelData(queryClient),
  })

  const removal = useMutation({
    mutationFn: (id: string) => deleteFuelCategory(id),
    onSuccess: async () => {
      await refreshFuelData(queryClient)
      setDeleting(null)
      showFlash(t('fuel.types.deleted'))
    },
  })

  if (query.isPending) {
    return (
      <div className="space-y-2" aria-busy="true">
        {Array.from({ length: 3 }, (_, index) => (
          <Skeleton key={index} className="h-20 rounded-xl" />
        ))}
      </div>
    )
  }
  if (query.isError) {
    const error = toAppError(query.error)
    return (
      <ErrorState
        title={t(`errors.${error.code}`)}
        onRetry={canRetry(error) ? () => void query.refetch() : undefined}
      />
    )
  }

  const categories = query.data
  const editing = form?.mode === 'edit' ? form.category : undefined

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {canManage ? (
          <p className="text-sm text-ink-muted">{t('fuel.types.priceHint')}</p>
        ) : (
          <Alert tone="info">{t('fuel.types.readOnly')}</Alert>
        )}
        {canManage && (
          <Button onClick={() => setForm({ mode: 'new' })}>
            <Plus className="size-4" aria-hidden="true" />
            {t('fuel.types.add')}
          </Button>
        )}
      </div>
      {flash && <Alert tone="success">{flash}</Alert>}
      {toggle.isError && <Alert tone="error">{t(`errors.${toAppError(toggle.error).code}`)}</Alert>}

      {categories.length === 0 ? (
        <EmptyState
          icon={<Fuel className="size-5" aria-hidden="true" />}
          title={t('fuel.types.empty')}
          description={canManage ? t('fuel.types.emptyHint') : undefined}
        />
      ) : (
        <Card className="p-0 sm:p-0">
          <ul className="divide-y divide-line">
            {categories.map((category) => {
              const name = category.name[language]
              const otherName = category.name[language === 'uz' ? 'ru' : 'uz']
              return (
                <li
                  key={category.id}
                  className={cn(
                    'flex flex-wrap items-center gap-x-4 gap-y-3 p-4',
                    !category.isActive && 'opacity-70',
                  )}
                >
                  <div className="flex min-w-0 flex-1 basis-56 items-center gap-3">
                    <FuelBadge kind={category.kind} colorSlot={category.colorSlot} />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink">{name}</p>
                      <p className="truncate text-xs text-ink-muted">
                        {otherName} · {t(`fuelKinds.${category.kind}`)}
                      </p>
                    </div>
                  </div>

                  <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:flex sm:items-center">
                    <div>
                      <dt className="text-xs text-ink-muted">{t('fuel.types.price')}</dt>
                      <dd className="font-semibold text-ink tabular-nums">
                        {t('fuel.types.perUnit', {
                          price: formatUZS(category.price, language),
                          unit: formatUnit(category.unit, language),
                        })}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-ink-muted">{t('fuel.types.capacity')}</dt>
                      <dd className="text-ink tabular-nums">
                        {category.capacity === null
                          ? '—'
                          : formatQuantity(category.capacity, category.unit, language)}
                      </dd>
                    </div>
                  </dl>

                  <div className="flex items-center gap-2 sm:ml-auto">
                    {canManage ? (
                      <Switch
                        checked={category.isActive}
                        onChange={(isActive) => toggle.mutate({ id: category.id, isActive })}
                        label={t('fuel.types.activeFor', { name })}
                        disabled={toggle.isPending}
                      />
                    ) : null}
                    <span className="w-20 text-xs text-ink-muted">
                      {category.isActive ? t('settings.users.active') : t('fuel.types.inactive')}
                    </span>
                    {canManage && (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setForm({ mode: 'edit', category })}
                        aria-label={t('vehicles.editFor', { name })}
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                      </Button>
                    )}
                    {canDelete && (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setDeleting(category)}
                        aria-label={t('vehicles.deleteFor', { name })}
                        className="hover:text-danger"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </Card>
      )}

      <Sheet
        open={form !== null}
        onClose={() => setForm(null)}
        title={t(editing ? 'fuel.types.editTitle' : 'fuel.types.addTitle')}
        side="drawer"
      >
        {form && (
          <CategoryForm
            key={editing?.id ?? 'new'}
            existing={categories}
            initial={editing}
            onSaved={() => {
              setForm(null)
              showFlash(t('fuel.types.saved'))
            }}
            onCancel={() => setForm(null)}
          />
        )}
      </Sheet>

      <ConfirmDialog
        open={deleting !== null}
        title={t('fuel.types.deleteTitle')}
        confirmLabel={t('common.delete')}
        pending={removal.isPending}
        error={removal.isError ? t(`errors.${toAppError(removal.error).code}`) : null}
        onConfirm={() => deleting && removal.mutate(deleting.id)}
        onClose={() => {
          setDeleting(null)
          removal.reset()
        }}
      >
        {deleting && t('fuel.types.deleteText', { name: deleting.name[language] })}
      </ConfirmDialog>
    </div>
  )
}
