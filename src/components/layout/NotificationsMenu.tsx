import { Bell, TriangleAlert } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getNavItem } from '@/app/navigation'
import { Popover } from '@/components/ui/Popover'
import { buildNotifications } from '@/features/dashboard/calc'
import { useDashboard } from '@/features/dashboard/useDashboard'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { formatQuantity } from '@/lib/format'

/**
 * Bildirishnomalar (qo'ng'iroqcha).
 * Hozir: kam qolgan yoqilg'i. 5–8-bosqichlarda: yopilmagan smena,
 * tasdiqlanmagan kamera hodisalari qo'shiladi.
 */
export function NotificationsMenu() {
  const { t } = useTranslation()
  const language = useLanguage()
  const { data } = useDashboard()
  const items = useMemo(() => buildNotifications(data), [data])
  const fuelPath = getNavItem('fuel').path

  const label =
    items.length > 0 ? `${t('header.notifications')} (${items.length})` : t('header.notifications')

  return (
    <Popover
      label={label}
      triggerClassName="relative grid size-9 place-items-center rounded-lg border border-line bg-card text-ink-muted shadow-card transition-colors hover:bg-panel-3 hover:text-ink"
      panelClassName="w-80 max-w-[calc(100vw-2rem)]"
      trigger={
        <>
          <Bell className="size-[18px]" aria-hidden="true" />
          {items.length > 0 && (
            <span
              aria-hidden="true"
              className="absolute -top-1.5 -right-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-danger px-1 text-[10px] font-bold text-white ring-2 ring-app"
            >
              {items.length}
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
          {items.length === 0 ? (
            <p className="px-3 pt-1 pb-3 text-sm text-ink-muted">{t('header.noNotifications')}</p>
          ) : (
            <ul className="space-y-0.5">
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
