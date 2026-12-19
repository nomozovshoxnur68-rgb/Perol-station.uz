import { LoaderCircle, RefreshCw, ShieldCheck, Smartphone } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { QrCode } from '@/features/app-download/QrCode'
import { toAppError, type AppErrorCode } from '@/lib/errors'
import { qrLoginUrl, readPhoneKey, storePhoneKey, useQrLogin } from './qrLogin'
import { useAuth } from './useAuth'

/**
 * Admin kirishi, ikkinchi bosqich: ekrandagi QR kodni ulangan telefon skanerlab tasdiqlaydi —
 * kod yozilmaydi. Sahifaning o'zi ulangan telefonda ochilgan bo'lsa, bitta tugma yetadi.
 */
export function QrStep() {
  const { t } = useTranslation()
  const { mfa, completeMfa } = useAuth()
  const qr = mfa?.qr ?? null
  const { view, restart } = useQrLogin(qr, completeMfa)
  const [phoneKey, setPhoneKey] = useState(readPhoneKey)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<AppErrorCode | null>(null)

  /** Shu qurilmaning o'zi ulangan telefon */
  async function approveHere(token: string) {
    if (!qr || !phoneKey) return
    setPending(true)
    setError(null)
    try {
      await qr.answer(token, phoneKey, true)
      await completeMfa()
    } catch (caught) {
      const { code } = toAppError(caught)
      // Telefon kompyuterdan uzib qo'yilgan — kaliti endi keraksiz
      if (code === 'qrPhoneUnknown') {
        storePhoneKey(null)
        setPhoneKey(null)
      }
      setError(code)
    } finally {
      setPending(false)
    }
  }

  const failure = error ?? (view.kind === 'error' ? view.code : null)
  const token = view.kind === 'waiting' ? view.token : null

  return (
    <>
      <p className="mt-2 text-sm leading-relaxed text-ink-muted">
        {phoneKey ? t('auth.qr.hereText') : t('auth.qr.text')}
      </p>

      {phoneKey ? (
        <Button
          className="mt-6 min-h-12 w-full"
          onClick={() => {
            if (token) void approveHere(token)
          }}
          disabled={!token || pending}
        >
          {!token || pending ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Smartphone className="size-4" aria-hidden="true" />
          )}
          {t('auth.qr.here')}
        </Button>
      ) : view.kind === 'denied' || view.kind === 'error' || view.kind === 'no-phone' ? null : (
        <div className="mt-6 grid justify-items-center gap-3">
          <div className="grid size-56 place-items-center rounded-2xl bg-white p-2 ring-1 ring-line">
            {token ? (
              <QrCode
                value={qrLoginUrl(window.location.origin, token)}
                label={t('auth.qr.label')}
                className="size-full"
              />
            ) : view.kind === 'done' ? (
              <ShieldCheck className="size-16 text-green-600" aria-hidden="true" />
            ) : (
              <LoaderCircle className="size-8 animate-spin text-slate-400" aria-hidden="true" />
            )}
          </div>
          <p role="status" className="flex items-center gap-2 text-sm text-ink-muted">
            {token ? (
              <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden="true" />
            ) : null}
            {view.kind === 'done'
              ? t('auth.qr.done')
              : token
                ? t('auth.qr.waiting')
                : t('auth.loading')}
          </p>
        </div>
      )}

      {view.kind === 'denied' ? (
        <Alert tone="error" className="mt-5 text-left">
          {t('auth.qr.denied')}
        </Alert>
      ) : null}
      {view.kind === 'no-phone' ? (
        <Alert tone="info" className="mt-5 text-left">
          {t('auth.qr.offer')}
        </Alert>
      ) : null}
      {failure ? (
        <Alert tone="error" className="mt-5 text-left">
          {t(`errors.${failure}`)}
        </Alert>
      ) : null}
      {view.kind === 'denied' || view.kind === 'error' ? (
        <Button className="mt-4 w-full" onClick={restart}>
          <RefreshCw className="size-4" aria-hidden="true" />
          {t('auth.qr.renew')}
        </Button>
      ) : null}
    </>
  )
}
