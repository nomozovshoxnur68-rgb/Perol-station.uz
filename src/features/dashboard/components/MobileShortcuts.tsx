import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { NavKey } from '@/app/navigation'
import { useNavItems } from '@/app/useNavItems'
import { cn } from '@/lib/cn'

const PREFERRED: readonly NavKey[] = ['vehicles', 'fuel', 'reports', 'cameras', 'finance', 'cash']

const TINTS = [
  'from-blue-500/35 to-indigo-600/25 text-blue-100 ring-blue-300/25',
  'from-emerald-500/35 to-teal-600/25 text-emerald-100 ring-emerald-300/25',
  'from-amber-500/35 to-orange-600/25 text-amber-100 ring-amber-300/25',
  'from-violet-500/35 to-fuchsia-600/25 text-violet-100 ring-violet-300/25',
]

/** Telefondagi bosh sahifa: 4 ta asosiy bo'limga tez o'tish tugmalari (maketdagidek) */
export function MobileShortcuts({ className }: { className?: string }) {
  const { t } = useTranslation()
  const { items } = useNavItems()
  const shortcuts = PREFERRED.map((key) => items.find((item) => item.key === key))
    .filter((item) => item !== undefined)
    .slice(0, 4)

  if (shortcuts.length === 0) return null

  return (
    <nav aria-label={t('dashboard.shortcuts')} className={className}>
      <ul className="grid grid-cols-4 gap-3">
        {shortcuts.map((item, index) => {
          const Icon = item.icon
          return (
            <li key={item.key}>
              <Link
                to={item.path}
                className="flex flex-col items-center gap-1.5 text-center text-[11px] font-medium text-ink-muted hover:text-ink"
              >
                <span
                  className={cn(
                    'grid size-14 place-items-center rounded-2xl bg-linear-to-br ring-1 glass',
                    TINTS[index % TINTS.length],
                  )}
                >
                  <Icon className="size-6" aria-hidden="true" />
                </span>
                <span className="w-full truncate">{t(`navShort.${item.key}`)}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
