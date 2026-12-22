import {
  Banknote,
  Fuel,
  House,
  PanelLeft,
  Receipt,
  Settings,
  ShieldCheck,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink, useLocation } from 'react-router'
import { ADMIN_PATH, getNavItem, navItemFromPath, type NavGroupKey } from '@/app/navigation'
import { useNavItems } from '@/app/useNavItems'
import { navItemClass } from './nav-styles'
import { NavRail, type RailItem } from './NavRail'

/** Tor ustundagi guruh belgilari */
const GROUP_ICONS: Record<NavGroupKey, LucideIcon> = {
  work: House,
  sales: Receipt,
  fuel: Fuel,
  money: Banknote,
  team: Users,
  control: ShieldCheck,
  tools: Wrench,
}

const RAIL_BUTTON =
  'grid size-8 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-panel-3 hover:text-ink'

/**
 * Kompyuterdagi chap menyu (1024px dan keng): tor belgilar ustuni va yonida guruhlangan,
 * faqat yozuvli ixcham ro'yxat. Yig'ilganda ro'yxat yopiladi, ustunda hamma bo'limlar chiqadi.
 */
export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const { groups, showAdmin } = useNavItems()
  const current = navItemFromPath(pathname)?.key

  const railItems: RailItem[] = collapsed
    ? groups.flatMap((group) =>
        group.items.map((item) => ({
          key: item.key,
          label: t(`nav.${item.key}`),
          to: item.path,
          icon: item.icon,
          active: item.key === current,
        })),
      )
    : groups.map((group) => ({
        key: group.key,
        label: t(`nav.groups.${group.key}`),
        to: group.items[0]!.path,
        icon: GROUP_ICONS[group.key],
        active: group.items.some((item) => item.key === current),
      }))
  if (collapsed && showAdmin) {
    railItems.push({
      key: 'admin',
      label: t('admin.title'),
      to: ADMIN_PATH,
      icon: ShieldCheck,
      active: false,
    })
  }
  const toggleLabel = collapsed ? t('header.expandSidebar') : t('header.collapseSidebar')

  return (
    <aside className="sticky top-12 hidden h-[calc(100dvh-3rem)] shrink-0 lg:flex print:hidden">
      <NavRail
        items={railItems}
        decorative={!collapsed}
        label={t('nav.label')}
        footer={
          <>
            <button
              type="button"
              onClick={onToggle}
              aria-label={toggleLabel}
              aria-pressed={collapsed}
              title={toggleLabel}
              className={RAIL_BUTTON}
            >
              <PanelLeft className="size-4" aria-hidden="true" />
            </button>
            {!collapsed && (
              <Link
                to={getNavItem('settings').path}
                title={t('nav.settings')}
                aria-hidden="true"
                tabIndex={-1}
                className={RAIL_BUTTON}
              >
                <Settings className="size-4" aria-hidden="true" />
              </Link>
            )}
          </>
        }
      />

      {!collapsed && (
        <nav
          aria-label={t('nav.label')}
          className="w-44 [scrollbar-width:thin] overflow-x-hidden overflow-y-auto border-r border-line bg-sidebar px-2 pb-4"
        >
          {groups.map((group) => (
            <div key={group.key}>
              <div className="px-2 pt-4 pb-1.5 text-[11px] font-medium tracking-wider text-ink-faint uppercase">
                {t(`nav.groups.${group.key}`)}
              </div>
              <ul className="space-y-px">
                {group.items.map((item) => (
                  <li key={item.key}>
                    <NavLink
                      to={item.path}
                      end={item.path === '/'}
                      className={({ isActive }) => navItemClass(isActive)}
                    >
                      <span className="truncate">{t(`nav.${item.key}`)}</span>
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {showAdmin && (
            <Link
              to={ADMIN_PATH}
              className="mt-4 flex h-8 items-center gap-2 rounded-lg border border-line bg-card px-2 text-[13px] font-medium text-ink transition-colors hover:border-line-strong hover:bg-panel-3"
            >
              <ShieldCheck className="size-4 shrink-0 text-accent" aria-hidden="true" />
              <span className="truncate">{t('admin.title')}</span>
            </Link>
          )}
        </nav>
      )}
    </aside>
  )
}
