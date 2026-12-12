import { useQueryClient } from '@tanstack/react-query'
import { CloudOff, Download, RefreshCw, Trash2, TriangleAlert, X } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/features/auth/useAuth'
import { useLanguage } from '@/i18n/useLanguage'
import { formatDateTime } from '@/lib/dates'
import { formatUZS } from '@/lib/format'
import { useInstallPrompt } from '@/pwa/pwa'
import {
  discardOutboxItem,
  flushOutbox,
  outboxSnapshot,
  retryOutboxItem,
  setOutboxSession,
  subscribeOutbox,
} from './outbox'
import { useOnline } from './useOnline'

const SYNC_EVERY = 60_000

/** Navbatdagi sotuvlarni kuzatadi va internet tiklanganda yuboradi */
function useOutboxSync(userId: string | null, branchId: string | null) {
  const queryClient = useQueryClient()
  useEffect(() => {
    setOutboxSession(userId ? { userId, branchId } : null)
  }, [userId, branchId])

  useEffect(() => {
    if (!userId) return
    const run = () => {
      void flushOutbox().then((sent) => {
        // Yuborilganlar ro'yxat va hisobotlarda ko'rinsin
        if (sent > 0) void queryClient.invalidateQueries()
      })
    }
    run()
    window.addEventListener('online', run)
    const timer = window.setInterval(run, SYNC_EVERY)
    return () => {
      window.removeEventListener('online', run)
      window.clearInterval(timer)
    }
  }, [userId, branchId, queryClient])
}

/**
 * Pastdagi kichik xabar: internet yo'q / navbatda nechta sotuv bor / qaysilari rad etildi.
 * Hamma sahifada (sayt, panel, admin) ko'rinadi.
 */
export function OfflineLayer() {
  const { t } = useTranslation()
  const language = useLanguage()
  const online = useOnline()
  const { state } = useAuth()
  const profile = state.status === 'signed-in' ? state.profile : null
  const userId = profile?.id ?? null
  useOutboxSync(userId, profile?.branchId ?? null)

  const all = useSyncExternalStore(subscribeOutbox, outboxSnapshot, outboxSnapshot)
  const mine = userId ? all.filter((item) => item.userId === userId) : []
  const failed = mine.filter((item) => item.error !== null)
  const waiting = mine.length - failed.length
  const [open, setOpen] = useState(false)
  const installer = useInstallPrompt()
  const showStatus = !online || mine.length > 0

  if (!showStatus && !installer) return null

  const message = !showStatus
    ? ''
    : !online
      ? waiting > 0
        ? t('offline.offlineQueued', { count: waiting })
        : t('offline.offline')
      : waiting > 0
        ? t('offline.sending', { count: waiting })
        : t('offline.failed', { count: failed.length })

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] z-[70] flex justify-center px-3 lg:bottom-4">
      <div className="flex w-full max-w-md flex-col gap-2">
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
        {showStatus ? (
          <div
            className="pointer-events-auto w-full rounded-2xl border border-line bg-panel text-sm text-ink shadow-lg"
            role="status"
            aria-live="polite"
          >
            <div className="flex items-center gap-2 px-3 py-2">
              {failed.length > 0 && online ? (
                <TriangleAlert className="size-4 shrink-0 text-warning" aria-hidden="true" />
              ) : online ? (
                <RefreshCw
                  className="size-4 shrink-0 animate-spin text-accent"
                  aria-hidden="true"
                />
              ) : (
                <CloudOff className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
              )}
              <span className="min-w-0 flex-1">{message}</span>
              {failed.length > 0 ? (
                <button
                  type="button"
                  className="shrink-0 rounded-lg px-2 py-1 font-medium text-accent hover:bg-panel-3"
                  aria-expanded={open}
                  onClick={() => setOpen((value) => !value)}
                >
                  {open ? (
                    <X className="size-4" aria-label={t('offline.hide')} />
                  ) : (
                    t('offline.show')
                  )}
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
                      aria-label={t('offline.retry')}
                      title={t('offline.retry')}
                      onClick={() => {
                        retryOutboxItem(item.ref)
                        void flushOutbox()
                      }}
                    >
                      <RefreshCw className="size-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="rounded-lg p-1.5 text-danger hover:bg-panel-3"
                      aria-label={t('offline.discard')}
                      title={t('offline.discard')}
                      onClick={() => {
                        if (window.confirm(t('offline.discardConfirm'))) discardOutboxItem(item.ref)
                      }}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}
