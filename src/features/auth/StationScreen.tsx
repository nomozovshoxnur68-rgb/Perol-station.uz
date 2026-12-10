import { Fuel, LoaderCircle, LogIn, LogOut } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { TextField } from '@/components/ui/Field'
import { cleanTaxId, readLastTaxId, saveLastTaxId } from './stationEntry'
import type { SignInErrorCode, StationRef } from './types'
import { useAuth } from './useAuth'
import { useSignOut } from './useSignOut'

/**
 * Xodim STIRni kiritmasdan kirgan (Google orqali yoki maydonni bo'sh qoldirgan):
 * ishlaydigan zapravkasining STIRini shu yerda kiritadi.
 */
export function StationScreen({ station }: { station: StationRef }) {
  const { t } = useTranslation()
  const { enterStation } = useAuth()
  const { signOut, pending: leaving, error: signOutError } = useSignOut()
  const [taxId, setTaxId] = useState(readLastTaxId)
  const [invalid, setInvalid] = useState(false)
  const [error, setError] = useState<SignInErrorCode | null>(null)
  const [pending, setPending] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setInvalid(taxId.length !== 9)
    setError(null)
    if (taxId.length !== 9) return inputRef.current?.focus()
    setPending(true)
    const failure = await enterStation(taxId)
    setPending(false)
    if (failure) {
      setError(failure)
      inputRef.current?.focus()
    } else {
      saveLastTaxId(taxId)
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="flex justify-end p-4 sm:p-6">
        <LanguageSwitcher />
      </div>
      <main className="flex flex-1 items-center justify-center px-4 pb-16">
        <div className="w-full max-w-md animate-fade-in rounded-2xl border border-line bg-panel p-6 sm:p-8">
          <div className="grid size-14 place-items-center rounded-2xl bg-brand/15 text-brand dark:text-accent">
            <Fuel className="size-7" aria-hidden="true" />
          </div>
          <h1 className="mt-5 text-xl font-bold text-ink">{t('auth.station.title')}</h1>
          <p className="mt-2 text-sm text-ink-muted">
            {t('auth.station.text', { name: station.name })}
          </p>
          <form
            noValidate
            onSubmit={(event) => void handleSubmit(event)}
            className="mt-6 space-y-4"
          >
            <TextField
              label={t('auth.taxId')}
              name="tax-id"
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              placeholder="123456789"
              inputRef={inputRef}
              value={taxId}
              onChange={(event) => setTaxId(cleanTaxId(event.target.value))}
              error={invalid && taxId.length !== 9 ? t('validation.taxIdInvalid') : null}
              disabled={pending}
            />
            {error && <Alert tone="error">{t(`auth.errors.${error}`)}</Alert>}
            {signOutError && <Alert tone="error">{t(`errors.${signOutError}`)}</Alert>}
            <Button type="submit" className="w-full" disabled={pending}>
              {pending ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <LogIn className="size-4" aria-hidden="true" />
              )}
              {t('auth.submit')}
            </Button>
          </form>
          <Button
            variant="secondary"
            className="mt-2 w-full"
            onClick={() => void signOut()}
            disabled={leaving}
          >
            <LogOut className="size-4" aria-hidden="true" />
            {t('auth.logout')}
          </Button>
        </div>
      </main>
    </div>
  )
}
