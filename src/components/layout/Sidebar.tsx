import { ChevronRight, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink } from 'react-router'
import { ADMIN_PATH } from '@/app/navigation'
import { useNavItems } from '@/app/useNavItems'
import { Logo, LogoMark } from '@/components/brand/Logo'
import { SidebarUserCard } from '@/features/auth/UserMenu'
import { cn } from '@/lib/cn'
import { navItemClass } from './nav-styles'

/**
 * Kompyuterdagi chap menyu (1024px dan keng ekranlarda): admin paneldagidek
 * guruhlarga bo'lingan, yig'ilganda faqat belgilar qoladi.
 */
export function Sidebar({ collapsed }: { collapsed: boolean }) {
  const { t } = useTranslation()
  const { groups, showAdmin } = useNavItems()

  return (
    <aside
      className={cn(
        'sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-sidebar transition-[width] duration-200 lg:flex print:hidden',
        collapsed ? 'w-[4.5rem]' : 'w-64',
      )}
    >
      <Link
        to="/"
        aria-label={t('app.name')}
        className={cn(
          'flex h-14 shrink-0 items-center border-b border-line',
          collapsed ? 'justify-center' : 'px-4',
        )}
      >
        {collapsed ? <LogoMark className="size-8" /> : <Logo size="sm" />}
      </Link>

      {/* Yig'ilganda aylantirish chizig'i ko'rinmaydi — belgilar markazda tursin */}
      <nav
        aria-label={t('nav.label')}
        className={cn(
          'flex-1 overflow-x-hidden overflow-y-auto pb-3',
          collapsed ? 'px-2 [scrollbar-width:none]' : 'px-3 [scrollbar-width:thin]',
        )}
      >
        {groups.map((group) => (
          <div key={group.key}>
            {collapsed ? (
              <div aria-hidden="true" className="mx-2 my-2.5 border-t border-line first:mt-3" />
            ) : (
              <div className="px-3 pt-4 pb-1.5 text-[11px] font-medium tracking-wide text-ink-faint uppercase">
                {t(`nav.groups.${group.key}`)}
              </div>
            )}
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon
                const label = t(`nav.${item.key}`)
                return (
                  <li key={item.key}>
                    <NavLink
                      to={item.path}
                      end={item.path === '/'}
                      title={collapsed ? label : undefined}
                      className={({ isActive }) => navItemClass(isActive, collapsed)}
                    >
                      <Icon className="size-[18px] shrink-0" aria-hidden="true" />
                      <span className={cn('truncate', collapsed && 'sr-only')}>{label}</span>
                    </NavLink>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}

        {showAdmin && (
          <Link
            to={ADMIN_PATH}
            title={collapsed ? t('admin.title') : undefined}
            className={cn(
              'mt-4 flex h-10 items-center gap-3 rounded-lg border border-line bg-card text-sm font-semibold text-ink shadow-card transition-colors hover:border-brand/40 hover:bg-brand/5',
              collapsed ? 'justify-center px-0' : 'px-3',
            )}
          >
            <ShieldCheck
              className="size-[18px] shrink-0 text-brand dark:text-accent"
              aria-hidden="true"
            />
            <span className={cn('flex-1 truncate', collapsed && 'sr-only')}>
              {t('admin.title')}
            </span>
            {!collapsed && <ChevronRight className="size-4 text-ink-faint" aria-hidden="true" />}
          </Link>
        )}
      </nav>

      <div className={cn('shrink-0 border-t border-line', collapsed ? 'p-2 py-3' : 'p-3')}>
        <SidebarUserCard collapsed={collapsed} />
      </div>
    </aside>
  )
}
