import { Clock } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/Button'
import { idleMinutesFor, markIdleLogout, useIdleSettings, useIdleTimer } from './idle'
import type { AppRole } from './types'
import { useAuth } from './useAuth'

/**
 * Faol bo'lmaganda avtomatik chiqish (himoyalangan sahifalar ostida ishlaydi).
 * Oxirgi daqiqada pastda ogohlantirish chiqadi — istalgan joyni bosish yetarli.
 */
export function IdleGuard({ role, verified }: { role: AppRole; verified: boolean }) {
  const { t } = useTranslation()
  const { signOut } = useAuth()
  // Admin 2FA'dan o'tmaguncha sozlamani o'qiy olmaydi — standart qiymat (15 daqiqa) ishlaydi
  const settings = useIdleSettings(verified)
  const minutes = idleMinutesFor(role, settings)

  const secondsLeft = useIdleTimer(minutes, () => {
    markIdleLogout()
    void signOut('idle').catch(() => undefined)
  })

  if (secondsLeft === null) return null

  return (
    <div
      role="alertdialog"
      aria-live="assertive"
      aria-label={t('auth.idle.title')}
      className="fixed inset-x-3 bottom-24 z-[60] mx-auto max-w-md animate-fade-in rounded-2xl border border-warning/40 bg-panel p-4 shadow-xl lg:bottom-6"
    >
      <div className="flex items-start gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-warning/15 text-warning">
          <Clock className="size-5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-ink">{t('auth.idle.title')}</p>
          <p className="mt-0.5 text-sm text-ink-muted">
            {t('auth.idle.text', { seconds: secondsLeft })}
          </p>
        </div>
      </div>
      <Button className="mt-3 w-full">{t('auth.idle.stay')}</Button>
    </div>
  )
}
