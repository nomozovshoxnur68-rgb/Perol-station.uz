import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { NavKey } from '@/app/navigation'
import { useNavItems } from '@/app/useNavItems'
import { cn } from '@/lib/cn'

const PREFERRED: readonly NavKey[] = ['sotuv', 'rezervuar', 'reports', 'cameras', 'kunlik', 'cash']

const TINTS = [
  'bg-blue-500/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400',
  'bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400',
  'bg-amber-500/10 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400',
  'bg-violet-500/10 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400',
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
                    'grid size-14 place-items-center rounded-2xl border border-line',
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
