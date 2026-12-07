import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Building2, LoaderCircle } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { ErrorState } from '@/components/ui/ErrorState'
import { TextField } from '@/components/ui/Field'
import { Skeleton } from '@/components/ui/Skeleton'
import { canManageUsers } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { canRetry, toAppError } from '@/lib/errors'
import {
  emptyToNull,
  validateOptional,
  validatePhone,
  validateRequired,
  validateTaxId,
  type ValidationCode,
} from '@/lib/validation'
import { fetchStationSettings, updateStationSettings, type StationSettings } from './api'

const STATION_QUERY_KEY = ['settings', 'station'] as const

function StationForm({ initial, editable }: { initial: StationSettings; editable: boolean }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [stationName, setStationName] = useState(initial.stationName)
  const [address, setAddress] = useState(initial.address ?? '')
  const [phone, setPhone] = useState(initial.phone ?? '')
  const [taxId, setTaxId] = useState(initial.taxId ?? '')
  const [showErrors, setShowErrors] = useState(false)

  const errors = {
    stationName: validateRequired(stationName, 120),
    address: validateOptional(address, 300),
    phone: validatePhone(phone),
    taxId: validateTaxId(taxId),
  }
  const hasErrors = Object.values(errors).some(Boolean)
  const message = (code: ValidationCode | null) =>
    showErrors && code ? t(`validation.${code}`) : null

  const mutation = useMutation({
    mutationFn: () =>
      updateStationSettings({
        stationName: stationName.trim(),
        address: emptyToNull(address),
        phone: emptyToNull(phone),
        taxId: emptyToNull(taxId),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: STATION_QUERY_KEY }),
  })

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setShowErrors(true)
    if (hasErrors) return
    mutation.mutate()
  }

  const onEdit = () => mutation.reset()

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-4">
      {!editable && <Alert tone="info">{t('settings.station.adminOnly')}</Alert>}

      <TextField
        label={t('settings.station.name')}
        value={stationName}
        onChange={(event) => {
          setStationName(event.target.value)
          onEdit()
        }}
        maxLength={120}
        disabled={!editable}
        error={message(errors.stationName)}
      />
      <TextField
        label={t('settings.station.address')}
        value={address}
        onChange={(event) => {
          setAddress(event.target.value)
          onEdit()
        }}
        maxLength={300}
        disabled={!editable}
        error={message(errors.address)}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={t('settings.station.phone')}
          type="tel"
          inputMode="tel"
          placeholder="+998 90 123 45 67"
          value={phone}
          onChange={(event) => {
            setPhone(event.target.value)
            onEdit()
          }}
          disabled={!editable}
          error={message(errors.phone)}
        />
        <TextField
          label={t('settings.station.taxId')}
          inputMode="numeric"
          placeholder="123456789"
          value={taxId}
          onChange={(event) => {
            setTaxId(event.target.value)
            onEdit()
          }}
          maxLength={9}
          disabled={!editable}
          hint={t('settings.station.taxIdHint')}
          error={message(errors.taxId)}
        />
      </div>

      <div className="rounded-xl border border-line bg-panel-2 p-3.5 text-sm">
        <p className="text-xs text-ink-muted">{t('settings.station.currency')}</p>
        <p className="font-medium text-ink">
          {initial.currencyCode} — {t('settings.station.currencyName')}
        </p>
      </div>

      {mutation.isError && (
        <Alert tone="error">{t(`errors.${toAppError(mutation.error).code}`)}</Alert>
      )}
      {mutation.isSuccess && <Alert tone="success">{t('settings.saved')}</Alert>}

      {editable && (
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          )}
          {t('settings.save')}
        </Button>
      )}
    </form>
  )
}

/** Shoxobcha ma'lumotlari: hamma ko'radi, faqat admin o'zgartiradi */
export function StationSection() {
  const { t } = useTranslation()
  const { role } = useCurrentProfile()
  const query = useQuery({ queryKey: STATION_QUERY_KEY, queryFn: fetchStationSettings })

  return (
    <Card className="max-w-2xl">
      <CardHeader
        icon={<Building2 className="size-5" aria-hidden="true" />}
        title={t('settings.station.title')}
      />
      {query.isPending ? (
        <div className="space-y-4" aria-busy="true">
          <Skeleton className="h-16 rounded-xl" />
          <Skeleton className="h-16 rounded-xl" />
          <Skeleton className="h-16 rounded-xl" />
        </div>
      ) : query.isError ? (
        <ErrorState
          title={t(`errors.${toAppError(query.error).code}`)}
          onRetry={canRetry(toAppError(query.error)) ? () => void query.refetch() : undefined}
        />
      ) : (
        // Forma faqat birinchi yuklashda to'ldiriladi: saqlagandan keyin qayta chizilmaydi,
        // shuning uchun "Saqlandi" xabari ekranda qoladi
        <StationForm initial={query.data} editable={canManageUsers(role)} />
      )}
    </Card>
  )
}
