import { KeyRound, LoaderCircle, LogOut, QrCode, ShieldCheck, Smartphone } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { LogoMark } from '@/components/brand/Logo'
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { TextField } from '@/components/ui/Field'
import { toAppError } from '@/lib/errors'
import { detectPlatform } from '@/features/app-download/download'
import { cleanTotpCode, groupSecret } from './mfa-utils'
import { readPhoneKey } from './qrLogin'
import { QrStep } from './QrStep'
import type { MfaVerifyResult, TotpEnrollment } from './types'
import { useAuth } from './useAuth'
import { useSignOut } from './useSignOut'

type CodeError = Exclude<MfaVerifyResult, 'ok'> | 'length'

/** 6 xonali kod maydoni va "Tasdiqlash" tugmasi */
function CodeForm({
  onSubmit,
  submitLabel,
}: {
  onSubmit: (code: string) => Promise<MfaVerifyResult>
  submitLabel: string
}) {
  const { t } = useTranslation()
  const [code, setCode] = useState('')
  const [error, setError] = useState<CodeError | null>(null)
  const [pending, setPending] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (code.length !== 6) {
      setError('length')
      inputRef.current?.focus()
      return
    }
    setPending(true)
    setError(null)
    const result = await onSubmit(code)
    setPending(false)
    if (result !== 'ok') {
      setError(result)
      setCode('')
      inputRef.current?.focus()
    }
  }

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
      <TextField
        label={t('auth.mfa.codeLabel')}
        name="one-time-code"
        autoComplete="one-time-code"
        inputMode="numeric"
        pattern="[0-9]*"
        autoFocus
        inputRef={inputRef}
        value={code}
        onChange={(event) => setCode(cleanTotpCode(event.target.value))}
        placeholder="123456"
        className="[&_input]:text-center [&_input]:font-mono [&_input]:text-2xl [&_input]:tracking-[0.4em]"
        error={error ? t(`auth.mfa.errors.${error}`) : null}
        disabled={pending}
      />
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <ShieldCheck className="size-4" aria-hidden="true" />
        )}
        {submitLabel}
      </Button>
    </form>
  )
}

/** Telefon allaqachon ulangan: kodni so'raydi. qr — kod o'rniga QR skanerlash ham mumkin */
function CodeStep({ factorId, qr }: { factorId: string; qr: boolean }) {
  const { t } = useTranslation()
  const { mfa, completeMfa, recordEvent } = useAuth()

  async function verify(code: string): Promise<MfaVerifyResult> {
    if (!mfa) return 'network'
    const result = await mfa.verify(factorId, code)
    if (result === 'ok') {
      await recordEvent('mfa_ok')
      await completeMfa()
    } else if (result === 'invalid') {
      void recordEvent('mfa_failed')
    }
    return result
  }

  return (
    <>
      <p className="mt-2 text-sm text-ink-muted">{t('auth.mfa.codeText')}</p>
      <div className="mt-6">
        <CodeForm onSubmit={verify} submitLabel={t('auth.mfa.verify')} />
      </div>
      {qr ? null : (
        <Alert tone="info" className="mt-5 text-left">
          {t('auth.qr.offer')}
        </Alert>
      )}
      <p className="mt-4 text-xs text-ink-faint">{t('auth.mfa.lostPhone')}</p>
    </>
  )
}

/** Telefon hali ulanmagan: QR kod → kod */
function EnrollStep() {
  const { t } = useTranslation()
  const { mfa, completeMfa, recordEvent } = useAuth()
  const [enrollment, setEnrollment] = useState<TotpEnrollment | null>(null)
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState<string | null>(null)

  async function start() {
    if (!mfa) return
    setStarting(true)
    setStartError(null)
    try {
      setEnrollment(await mfa.enroll())
    } catch (caught) {
      setStartError(t(`errors.${toAppError(caught).code}`))
    } finally {
      setStarting(false)
    }
  }

  async function verify(code: string): Promise<MfaVerifyResult> {
    if (!mfa || !enrollment) return 'network'
    const result = await mfa.verify(enrollment.factorId, code)
    if (result === 'ok') {
      await recordEvent('mfa_enrolled')
      await completeMfa()
    } else if (result === 'invalid') {
      void recordEvent('mfa_failed')
    }
    return result
  }

  return (
    <>
      <p className="mt-2 text-sm text-ink-muted">{t('auth.mfa.enrollText')}</p>

      <ol className="mt-5 space-y-3 text-left text-sm text-ink">
        <li className="flex gap-3">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand/15 text-xs font-bold text-brand">
            1
          </span>
          <span>
            <Smartphone className="mr-1 inline size-4 text-ink-muted" aria-hidden="true" />
            {t('auth.mfa.step1')}
          </span>
        </li>
        <li className="flex gap-3">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand/15 text-xs font-bold text-brand">
            2
          </span>
          <span>{t('auth.mfa.step2')}</span>
        </li>
        <li className="flex gap-3">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand/15 text-xs font-bold text-brand">
            3
          </span>
          <span>{t('auth.mfa.step3')}</span>
        </li>
      </ol>

      {startError && (
        <Alert tone="error" className="mt-5 text-left">
          {startError}
        </Alert>
      )}

      {enrollment ? (
        <div className="mt-6 space-y-5">
          <div className="mx-auto w-fit rounded-2xl bg-white p-3 shadow-sm ring-1 ring-line">
            <img
              src={enrollment.qrCode}
              alt={t('auth.mfa.qrAlt')}
              className="size-48"
              width={192}
              height={192}
            />
          </div>
          <div className="rounded-xl border border-line bg-panel-2 p-3 text-left">
            <p className="text-xs text-ink-muted">{t('auth.mfa.secretLabel')}</p>
            <p className="mt-1 font-mono text-sm break-all text-ink select-all">
              {groupSecret(enrollment.secret)}
            </p>
          </div>
          <Alert tone="warning" className="text-left">
            {t('auth.mfa.backupHint')}
          </Alert>
          <CodeForm onSubmit={verify} submitLabel={t('auth.mfa.enrollVerify')} />
        </div>
      ) : (
        <Button className="mt-6 w-full" onClick={() => void start()} disabled={starting}>
          {starting ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <QrCode className="size-4" aria-hidden="true" />
          )}
          {t('auth.mfa.showQr')}
        </Button>
      )}
    </>
  )
}

/**
 * QR kod bilan boshlaymizmi: telefon ulangan bo'lsa — ha. Faqat sahifaning o'zi boshqa (ulanmagan)
 * telefonda ochilgan bo'lsa, o'z ekranini skanerlab bo'lmaydi — u yerda kod so'raladi.
 */
function startsWithQr(): boolean {
  return detectPlatform() === 'desktop' || readPhoneKey() !== null
}

/**
 * Admin uchun ikki bosqichli tasdiq (2FA) ekrani: parol to'g'ri bo'lgach ochiladi.
 * Telefon tasdiqlamaguncha (QR yoki kod) ilova ham, baza ham admin huquqlarini bermaydi.
 */
export function MfaScreen() {
  const { t } = useTranslation()
  const { state } = useAuth()
  const { signOut, pending, error } = useSignOut()
  const [preferQr, setPreferQr] = useState(startsWithQr)
  if (state.status !== 'mfa-required') return null
  const { mfa } = state
  const canQr = mfa.kind === 'needs-code' && mfa.qr
  const showQr = canQr && preferQr

  return (
    <div className="flex min-h-dvh flex-col bg-app">
      <div className="flex items-center justify-between p-4 sm:p-6">
        <LogoMark className="size-9" />
        <LanguageSwitcher />
      </div>
      <main className="flex flex-1 items-start justify-center px-4 pb-16 sm:items-center">
        <div className="w-full max-w-md animate-fade-in rounded-2xl border border-line bg-panel p-6 text-center sm:p-8">
          <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-brand/15 text-brand">
            {showQr ? (
              <QrCode className="size-7" aria-hidden="true" />
            ) : (
              <KeyRound className="size-7" aria-hidden="true" />
            )}
          </div>
          <h1 className="mt-5 text-xl font-bold text-ink">
            {mfa.kind === 'needs-enroll'
              ? t('auth.mfa.enrollTitle')
              : showQr
                ? t('auth.qr.title')
                : t('auth.mfa.codeTitle')}
          </h1>
          {state.profile.email && (
            <p className="mt-1 text-sm font-medium text-ink">{state.profile.email}</p>
          )}

          {mfa.kind === 'needs-enroll' ? (
            <EnrollStep />
          ) : showQr ? (
            <QrStep />
          ) : (
            <CodeStep factorId={mfa.factorId} qr={canQr} />
          )}
          {canQr ? (
            <Button
              variant="secondary"
              className="mt-5 w-full"
              onClick={() => setPreferQr(!showQr)}
            >
              {showQr ? (
                <KeyRound className="size-4" aria-hidden="true" />
              ) : (
                <QrCode className="size-4" aria-hidden="true" />
              )}
              {showQr ? t('auth.qr.useCode') : t('auth.qr.useQr')}
            </Button>
          ) : null}

          {error && (
            <Alert tone="error" className="mt-5 text-left">
              {t(`errors.${error}`)}
            </Alert>
          )}
          <Button
            variant="ghost"
            className="mt-4 w-full"
            onClick={() => void signOut()}
            disabled={pending}
          >
            <LogOut className="size-4" aria-hidden="true" />
            {t('auth.logout')}
          </Button>
        </div>
      </main>
    </div>
  )
}
