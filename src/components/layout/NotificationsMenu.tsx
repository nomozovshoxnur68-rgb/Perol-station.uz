import { Bell, Bot, HandCoins, TriangleAlert, Wrench, type LucideIcon } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getNavItem, type NavKey } from '@/app/navigation'
import { Popover } from '@/components/ui/Popover'
import { buildNotifications } from '@/features/dashboard/calc'
import { canAccess } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useDashboard } from '@/features/dashboard/useDashboard'
import { useMyWork } from '@/features/ish/queries'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { formatNumber, formatQuantity } from '@/lib/format'

interface WorkNote {
  id: string
  to: NavKey
  icon: LucideIcon
  critical: boolean
  title: string
  sub: string
}

/**
 * Bildirishnomalar (qo'ng'iroqcha): kam qolgan yoqilg'i, to'xtagan uskuna va ochiq nosozliklar,
 * muddati o'tgan nasiya, AI ogohlantirishlari. Har biri faqat ruxsati borlarga ko'rinadi
 * (raqamlarni baza ruxsatga qarab beradi — my_work → checks).
 */
export function NotificationsMenu() {
  const { t } = useTranslation()
  const language = useLanguage()
  const profile = useCurrentProfile()
  const { data } = useDashboard()
  const work = useMyWork()
  const items = useMemo(() => buildNotifications(data), [data])
  const fuelPath = getNavItem('rezervuar').path

  const notes = useMemo(() => {
    const checks = work.data?.checks ?? {}
    const list: WorkNote[] = []
    const faults = checks.faults
    if (faults && faults.count > 0 && canAccess(profile, 'nosozlik')) {
      const stopped = faults.extra ?? 0
      list.push({
        id: 'faults',
        to: 'nosozlik',
        icon: Wrench,
        critical: stopped > 0,
        title: stopped > 0 ? t('header.faultsStop', { count: stopped }) : t('header.faultsOpen'),
        sub: t('header.faultsCount', { count: faults.count }),
      })
    }
    const credit = checks.credit
    if (credit && credit.count > 0 && canAccess(profile, 'nasiya')) {
      list.push({
        id: 'credit',
        to: 'nasiya',
        icon: HandCoins,
        critical: false,
        title: t('header.creditOverdue', { count: credit.count }),
        sub: `${formatNumber(credit.extra ?? 0)} ${t('common.currency')}`,
      })
    }
    const alerts = checks.alerts
    if (alerts && alerts.count > 0 && canAccess(profile, 'ai')) {
      list.push({
        id: 'alerts',
        to: 'ai',
        icon: Bot,
        critical: (alerts.extra ?? 0) > 0,
        title: t('header.aiAlerts', { count: alerts.count }),
        sub: t('header.aiAlertsSub'),
      })
    }
    return list
  }, [work.data, profile, t])

  const total = items.length + notes.length
  const label = total > 0 ? `${t('header.notifications')} (${total})` : t('header.notifications')

  return (
    <Popover
      label={label}
      triggerClassName="relative grid size-9 place-items-center rounded-lg border border-line bg-card text-ink-muted shadow-card transition-colors hover:bg-panel-3 hover:text-ink"
      panelClassName="w-80 max-w-[calc(100vw-2rem)]"
      trigger={
        <>
          <Bell className="size-[18px]" aria-hidden="true" />
          {total > 0 && (
            <span
              aria-hidden="true"
              className="absolute -top-1.5 -right-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-danger px-1 text-[10px] font-bold text-white ring-2 ring-app"
            >
              {total}
            </span>
          )}
        </>
      }
    >
      {(close) => (
        <div>
          <p className="px-3 pt-2 pb-1 text-sm font-semibold text-ink">
            {t('header.notifications')}
          </p>
          {total === 0 ? (
            <p className="px-3 pt-1 pb-3 text-sm text-ink-muted">{t('header.noNotifications')}</p>
          ) : (
            <ul className="space-y-0.5">
              {notes.map((note) => (
                <li key={note.id}>
                  <Link
                    to={getNavItem(note.to).path}
                    onClick={close}
                    className="flex items-start gap-3 rounded-lg px-3 py-2.5 hover:bg-panel-3"
                  >
                    <note.icon
                      className={cn(
                        'mt-0.5 size-4 shrink-0',
                        note.critical ? 'text-danger' : 'text-warning',
                      )}
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm text-ink">{note.title}</span>
                      <span className="block text-xs text-ink-muted">{note.sub}</span>
                    </span>
                  </Link>
                </li>
              ))}
              {items.map((notification) => {
                const critical = notification.level === 'critical'
                return (
                  <li key={notification.id}>
                    <Link
                      to={fuelPath}
                      onClick={close}
                      className="flex items-start gap-3 rounded-lg px-3 py-2.5 hover:bg-panel-3"
                    >
                      <TriangleAlert
                        className={cn(
                          'mt-0.5 size-4 shrink-0',
                          critical ? 'text-danger' : 'text-warning',
                        )}
                        aria-hidden="true"
                      />
                      <span className="min-w-0">
                        <span className="block text-sm text-ink">
                          {t(critical ? 'header.criticalStock' : 'header.lowStock', {
                            name: notification.item.name[language],
                          })}
                        </span>
                        <span className="block text-xs text-ink-muted">
                          {t('header.stockLeft', {
                            amount: formatQuantity(
                              notification.item.stock,
                              notification.item.unit,
                              language,
                            ),
                          })}
                        </span>
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </Popover>
  )
}
