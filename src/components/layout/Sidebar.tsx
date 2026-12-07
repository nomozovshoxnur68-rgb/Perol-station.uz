import { ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink } from 'react-router'
import { ADMIN_PATH } from '@/app/navigation'
import { useNavItems } from '@/app/useNavItems'
import { Logo, LogoMark } from '@/components/brand/Logo'
import { SidebarUserCard } from '@/features/auth/UserMenu'
import { cn } from '@/lib/cn'
import { navItemClass } from './nav-styles'

/** Kompyuterdagi chap menyu (1024px dan keng ekranlarda ko'rinadi) */
export function Sidebar({ collapsed }: { collapsed: boolean }) {
  const { t } = useTranslation()
  const { items, isAdmin } = useNavItems()

  return (
    <div
      className={cn(
        'sticky top-0 hidden h-dvh shrink-0 p-3 pr-0 transition-[width] duration-200 lg:block print:hidden',
        collapsed ? 'w-[5.75rem]' : 'w-[17rem]',
      )}
    >
      <aside className="flex h-full flex-col rounded-3xl glass">
        <Link
          to="/"
          aria-label={t('app.name')}
          className={cn('flex h-20 shrink-0 items-center', collapsed ? 'justify-center' : 'px-5')}
        >
          {collapsed ? <LogoMark className="size-10" /> : <Logo />}
        </Link>

        <nav aria-label={t('nav.label')} className="flex-1 overflow-y-auto px-3 py-2">
          <ul className="space-y-1">
            {items.map((item) => {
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
                    <Icon className="size-5 shrink-0" aria-hidden="true" />
                    <span className={cn('truncate', collapsed && 'sr-only')}>{label}</span>
                  </NavLink>
                </li>
              )
            })}
          </ul>

          {isAdmin && (
            <Link
              to={ADMIN_PATH}
              title={collapsed ? t('admin.title') : undefined}
              className={cn(
                'mt-4 flex items-center gap-3 rounded-xl border border-violet-400/30 bg-linear-to-r from-violet-600/25 to-blue-600/20 py-2.5 text-sm font-semibold text-violet-100 transition-colors hover:from-violet-600/40 hover:to-blue-600/30',
                collapsed ? 'justify-center px-0' : 'px-3.5',
              )}
            >
              <ShieldCheck className="size-5 shrink-0 text-violet-300" aria-hidden="true" />
              <span className={cn('truncate', collapsed && 'sr-only')}>{t('admin.title')}</span>
            </Link>
          )}
        </nav>

        <div className={cn('shrink-0 border-t border-glass-line', collapsed ? 'p-2 py-3' : 'p-3')}>
          <SidebarUserCard collapsed={collapsed} />
        </div>
      </aside>
    </div>
  )
}
