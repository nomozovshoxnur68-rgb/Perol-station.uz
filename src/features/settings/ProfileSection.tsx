import { useMutation } from '@tanstack/react-query'
import { KeyRound, LoaderCircle, UserRound } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { PasswordField, TextField } from '@/components/ui/Field'
import { useAuth, useCurrentProfile } from '@/features/auth/useAuth'
import { toAppError } from '@/lib/errors'
import {
  emptyToNull,
  PASSWORD_MIN_LENGTH,
  validateNewPassword,
  validatePhone,
  validateRequired,
} from '@/lib/validation'
import { changePassword, updateOwnProfile } from './api'

/** Shaxsiy ma'lumotlar: ism va telefon (email va rolni admin boshqaradi) */
function ProfileForm() {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const { refreshProfile } = useAuth()
  const [fullName, setFullName] = useState(profile.fullName)
  const [phone, setPhone] = useState(profile.phone ?? '')
  const [showErrors, setShowErrors] = useState(false)

  const nameError = validateRequired(fullName, 120)
  const phoneError = validatePhone(phone)
  const dirty = fullName.trim() !== profile.fullName || emptyToNull(phone) !== profile.phone

  const mutation = useMutation({
    mutationFn: () =>
      updateOwnProfile(profile.id, { fullName: fullName.trim(), phone: emptyToNull(phone) }),
    onSuccess: () => refreshProfile(),
  })

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setShowErrors(true)
    if (nameError || phoneError) return
    mutation.mutate()
  }

  return (
    <Card>
      <CardHeader
        icon={<UserRound className="size-5" aria-hidden="true" />}
        title={t('settings.profile.title')}
      />
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        <TextField
          label={t('settings.profile.fullName')}
          value={fullName}
          onChange={(event) => {
            setFullName(event.target.value)
            mutation.reset()
          }}
          autoComplete="name"
          maxLength={120}
          error={showErrors && nameError ? t(`validation.${nameError}`) : null}
        />
        <TextField
          label={t('settings.profile.phone')}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="+998 90 123 45 67"
          value={phone}
          onChange={(event) => {
            setPhone(event.target.value)
            mutation.reset()
          }}
          error={showErrors && phoneError ? t(`validation.${phoneError}`) : null}
        />
        <dl className="grid gap-3 rounded-xl border border-line bg-panel-2 p-3.5 text-sm sm:grid-cols-2">
          <div className="min-w-0">
            <dt className="text-xs text-ink-muted">{t('settings.profile.email')}</dt>
            <dd className="truncate font-medium text-ink">{profile.email ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-muted">{t('settings.profile.role')}</dt>
            <dd className="font-medium text-ink">{t(`roles.${profile.role}`)}</dd>
          </div>
        </dl>

        {mutation.isError && (
          <Alert tone="error">{t(`errors.${toAppError(mutation.error).code}`)}</Alert>
        )}
        {mutation.isSuccess && <Alert tone="success">{t('settings.saved')}</Alert>}

        <Button type="submit" disabled={!dirty || mutation.isPending}>
          {mutation.isPending && (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          )}
          {t('settings.save')}
        </Button>
      </form>
    </Card>
  )
}

/** Parolni o'zgartirish */
function PasswordForm() {
  const { t } = useTranslation()
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [showErrors, setShowErrors] = useState(false)
  const errors = validateNewPassword(password, confirmation)

  const mutation = useMutation({
    mutationFn: () => changePassword(password),
    onSuccess: () => {
      setPassword('')
      setConfirmation('')
      setShowErrors(false)
    },
  })

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setShowErrors(true)
    if (errors.password || errors.confirmation) return
    mutation.mutate()
  }

  return (
    <Card>
      <CardHeader
        icon={<KeyRound className="size-5" aria-hidden="true" />}
        title={t('settings.password.title')}
      />
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        {/* Brauzerning parol menejeri qaysi akkaunt ekanini tushunishi uchun */}
        <input type="text" name="username" autoComplete="username" hidden readOnly />
        <PasswordField
          label={t('settings.password.new')}
          autoComplete="new-password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value)
            mutation.reset()
          }}
          hint={t('settings.password.hint', { min: PASSWORD_MIN_LENGTH })}
          error={
            showErrors && errors.password
              ? t(`validation.${errors.password}`, { min: PASSWORD_MIN_LENGTH })
              : null
          }
        />
        <PasswordField
          label={t('settings.password.confirm')}
          autoComplete="new-password"
          value={confirmation}
          onChange={(event) => {
            setConfirmation(event.target.value)
            mutation.reset()
          }}
          error={showErrors && errors.confirmation ? t(`validation.${errors.confirmation}`) : null}
        />

        {mutation.isError && (
          <Alert tone="error">{t(`errors.${toAppError(mutation.error).code}`)}</Alert>
        )}
        {mutation.isSuccess && <Alert tone="success">{t('settings.password.changed')}</Alert>}

        <Button type="submit" disabled={mutation.isPending || !password}>
          {mutation.isPending && (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          )}
          {t('settings.password.submit')}
        </Button>
      </form>
    </Card>
  )
}

export function ProfileSection() {
  return (
    <div className="grid items-start gap-4 sm:gap-6 lg:grid-cols-2">
      <ProfileForm />
      <PasswordForm />
    </div>
  )
}
