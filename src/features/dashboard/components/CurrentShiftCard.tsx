import { Clock } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getNavItem } from '@/app/navigation'
import { buttonClasses } from '@/components/ui/button-styles'
import { Skeleton } from '@/components/ui/Skeleton'
import { canAccess } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { cn } from '@/lib/cn'
import { formatTime } from '@/lib/dates'
import { useDashboard } from '../useDashboard'

/**
 * Joriy smena: kim ishlayapti va qachondan beri.
 * Kompyuterda sidebar pastida, telefonda dashboard ichida ko'rinadi.
 */
export function CurrentShiftCard({ className }: { className?: string }) {
  const { t } = useTranslation()
  const { data, isPending } = useDashboard()
  const profile = useCurrentProfile()
  const shift = data?.shift ?? null
  // Smenalar bo'limi faqat ruxsati borlarga; o'z smenasini ochish 5-bosqichda qo'shiladi
  const canOpenShifts = canAccess(profile, 'shifts')

  // "@container": karta o'z kengligiga qarab joylashadi. Tor joyda (sidebar, telefon) —
  // ustma-ust; keng joyda (planshet, 32rem dan keng) — ma'lumot chapda, tugma o'ngda.
  return (
    <div className={cn('@container rounded-2xl p-4 glass sm:p-5', className)}>
      <div className="flex flex-col gap-3 @lg:flex-row @lg:items-center @lg:gap-6">
        <div className="min-w-0 @lg:flex-1">
          <div className="flex items-center justify-between gap-2 @lg:justify-start @lg:gap-3">
            <span className="flex items-center gap-2 text-xs font-semibold tracking-wide text-ink-muted uppercase">
              <Clock className="size-4" aria-hidden="true" />
              {t('dashboard.shift.title')}
            </span>
            {shift && (
              <span className="flex items-center gap-1.5 text-xs text-success">
                <span className="size-2 rounded-full bg-success" aria-hidden="true" />
                {t('dashboard.shift.active')}
              </span>
            )}
          </div>

          {isPending ? (
            <Skeleton className="mt-3 h-5 w-32" />
          ) : shift ? (
            <>
              <p className="mt-2 truncate font-semibold text-ink">{shift.employeeName}</p>
              <p className="text-sm text-ink-muted">
                {t('dashboard.shift.since', { time: formatTime(new Date(shift.startedAt)) })}
              </p>
            </>
          ) : (
            <p className="mt-2 text-sm text-ink-muted">{t('dashboard.shift.none')}</p>
          )}
        </div>

        {canOpenShifts && (
          <Link
            to={getNavItem('shifts').path}
            className={buttonClasses({
              variant: shift ? 'secondary' : 'primary',
              size: 'sm',
              className: 'w-full shrink-0 @lg:w-auto @lg:px-5',
            })}
          >
            {shift ? t('dashboard.shift.view') : t('dashboard.shift.open')}
          </Link>
        )}
      </div>
    </div>
  )
}
