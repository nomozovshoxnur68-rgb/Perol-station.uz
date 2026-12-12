import { useQueryClient } from '@tanstack/react-query'
import {
  CheckCircle2,
  Download,
  RefreshCw,
  Trash2,
  TriangleAlert,
  WifiOff,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/features/auth/useAuth'
import { useLanguage } from '@/i18n/useLanguage'
import { formatDateTime } from '@/lib/dates'
import { formatUZS } from '@/lib/format'
import { useInstallPrompt } from '@/pwa/pwa'
import { checkConnection, useConnection, useConnectionChecking } from './connection'
import {
  discardLeftover,
  flushLeftovers,
  leftoverSnapshot,
  retryLeftover,
  setSalesSession,
  subscribeLeftovers,
} from './sales'

/**
 * Aloqa yo'q paytda butun sahifani yopadigan oyna. Orqadagi sahifa o'chmaydi (yozilgan
 * maʼlumotlar joyida qoladi), faqat bosib bo'lmaydi — hech narsa yarim-yorti saqlanmaydi.
 */
function OfflineScreen() {
  const { t } = useTranslation()
  const checking = useConnectionChecking()
  const buttonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    // Orqadagi sahifa klaviatura bilan ham tanlanmasin
    const root = document.getElementById('root')
    root?.setAttribute('inert', '')
    buttonRef.current?.focus()
    return () => root?.removeAttribute('inert')
  }, [])

  return createPortal(
    <div
      className="fixed inset-0 z-[200] grid place-items-center bg-black/55 p-4 backdrop-blur-sm"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="net-title"
      aria-describedby="net-body"
    >
      <div className="w-full max-w-sm rounded-2xl border border-line bg-panel p-6 text-center text-ink shadow-2xl">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-danger/10 text-danger">
          <WifiOff className="size-7" aria-hidden="true" />
        </span>
        <h2 id="net-title" className="mt-4 text-lg font-bold">
          {t('net.title')}
        </h2>
        <p id="net-body" className="mt-2 text-sm leading-relaxed text-ink-muted">
          {t('net.body')}
        </p>
        <p className="mt-2 text-xs text-ink-faint">{t('net.hint')}</p>
        <button
          ref={buttonRef}
          type="button"
          onClick={() => void checkConnection()}
          disabled={checking}
          className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-70"
        >
          <RefreshCw className={checking ? 'size-4 animate-spin' : 'size-4'} aria-hidden="true" />
          {checking ? t('net.checking') : t('net.retry')}
        </button>
      </div>
    </div>,
    document.body,
  )
}

/** Eski versiyadan telefonda qolgan (internetsiz kiritilgan) sotuvlar: yuborish yoki o'chirish */
function LeftoverSales({ userId }: { userId: string }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const all = useSyncExternalStore(subscribeLeftovers, leftoverSnapshot, leftoverSnapshot)
  const mine = all.filter((item) => item.userId === userId)
  const failed = mine.filter((item) => item.error !== null)
  const waiting = mine.length - failed.length
  const [open, setOpen] = useState(false)
  if (mine.length === 0) return null

  return (
    <div
      className="pointer-events-auto w-full rounded-2xl border border-line bg-panel text-sm text-ink shadow-lg"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-2 px-3 py-2">
        {failed.length > 0 ? (
          <TriangleAlert className="size-4 shrink-0 text-warning" aria-hidden="true" />
        ) : (
          <RefreshCw className="size-4 shrink-0 animate-spin text-accent" aria-hidden="true" />
        )}
        <span className="min-w-0 flex-1">
          {waiting > 0
            ? t('net.leftoverSending', { count: waiting })
            : t('net.leftoverFailed', { count: failed.length })}
        </span>
        {failed.length > 0 ? (
          <button
            type="button"
            className="shrink-0 rounded-lg px-2 py-1 font-medium text-accent hover:bg-panel-3"
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X className="size-4" aria-label={t('net.hide')} /> : t('net.show')}
          </button>
        ) : null}
      </div>
      {open && failed.length > 0 ? (
        <ul className="max-h-60 space-y-2 overflow-y-auto border-t border-line px-3 py-2">
          {failed.map((item) => (
            <li key={item.ref} className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <div className="font-medium">
                  {formatUZS(item.input.amount, language)} ·{' '}
                  {formatDateTime(new Date(item.input.recordedAt), language)}
                </div>
                <div className="text-xs text-danger-ink">
                  {t(`errors.${item.error ?? 'unknown'}`)}
                </div>
              </div>
              <button
                type="button"
                className="rounded-lg p-1.5 text-accent hover:bg-panel-3"
                aria-label={t('net.send')}
                title={t('net.send')}
                onClick={() => {
                  retryLeftover(item.ref)
                  void flushLeftovers()
                }}
              >
                <RefreshCw className="size-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="rounded-lg p-1.5 text-danger hover:bg-panel-3"
                aria-label={t('net.discard')}
                title={t('net.discard')}
                onClick={() => {
                  if (window.confirm(t('net.discardConfirm'))) discardLeftover(item.ref)
                }}
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

/**
 * Butun ilova (sayt, panellar, admin, mijoz sahifalari va telefon ilovasi) uchun:
 *  - internet yo'q — sahifa yopiladi ("Internet aloqasi yo'q" oynasi);
 *  - aloqa tiklandi — barcha raqamlar serverdan qayta o'qiladi va qisqa xabar chiqadi;
 *  - eski versiyada internetsiz kiritilgan sotuvlar bo'lsa — yuboriladi (takrorlanmaydi).
 */
export function NetworkGuard() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const connection = useConnection()
  const { state } = useAuth()
  const profile = state.status === 'signed-in' ? state.profile : null
  const userId = profile?.id ?? null
  const branchId = profile?.branchId ?? null
  const installer = useInstallPrompt()
  const [restored, setRestored] = useState(false)
  const previous = useRef(connection)

  useEffect(() => {
    setSalesSession(userId ? { userId, branchId } : null)
  }, [userId, branchId])

  // Eski navbat — tizimga kirganda va aloqa tiklanganda yuboriladi
  useEffect(() => {
    if (!userId || connection !== 'online') return
    void flushLeftovers().then((sent) => {
      if (sent > 0) void queryClient.invalidateQueries()
    })
  }, [userId, branchId, connection, queryClient])

  // Aloqa tiklandi — hamma narsa serverdan yangidan o'qiladi
  useEffect(() => {
    const was = previous.current
    previous.current = connection
    if (was === 'offline' && connection === 'online') {
      void queryClient.invalidateQueries()
      setRestored(true)
      const timer = window.setTimeout(() => setRestored(false), 3_500)
      return () => window.clearTimeout(timer)
    }
    return undefined
  }, [connection, queryClient])

  return (
    <>
      {connection === 'offline' ? <OfflineScreen /> : null}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] z-[70] flex justify-center px-3 lg:bottom-4">
        <div className="flex w-full max-w-md flex-col gap-2">
          {restored ? (
            <div
              className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-line bg-panel px-3 py-2 text-sm text-ink shadow-lg"
              role="status"
            >
              <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden="true" />
              <span className="min-w-0 flex-1">{t('net.back')}</span>
            </div>
          ) : null}
          {installer ? (
            <div className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-line bg-panel px-3 py-2 text-sm text-ink shadow-lg">
              <Download className="size-4 shrink-0 text-accent" aria-hidden="true" />
              <span className="min-w-0 flex-1">{t('pwa.offer')}</span>
              <button
                type="button"
                className="shrink-0 rounded-lg bg-brand px-3 py-1.5 font-medium text-white hover:bg-brand-hover"
                onClick={() => void installer.install()}
              >
                {t('pwa.install')}
              </button>
              <button
                type="button"
                className="shrink-0 rounded-lg p-1.5 text-ink-muted hover:bg-panel-3"
                aria-label={t('pwa.later')}
                title={t('pwa.later')}
                onClick={installer.dismiss}
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
          ) : null}
          {userId ? <LeftoverSales userId={userId} /> : null}
        </div>
      </div>
    </>
  )
}
