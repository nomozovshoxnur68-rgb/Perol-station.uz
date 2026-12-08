import { Monitor, Moon, Sun, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { setThemePref, useThemePref, type ThemePref } from '@/lib/theme'

const THEMES: readonly { value: ThemePref; icon: LucideIcon }[] = [
  { value: 'light', icon: Sun },
  { value: 'dark', icon: Moon },
  { value: 'system', icon: Monitor },
]

/**
 * Mavzu tanlash: yorug' · qorong'i · qurilma bo'yicha.
 * compact — sarlavhadagi uchta kichik belgi; aks holda — yozuvli katta tugmalar (telefon menyusida).
 */
export function ThemeToggle({
  compact = true,
  className,
}: {
  compact?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const pref = useThemePref()

  return (
    <div
      role="radiogroup"
      aria-label={t('theme.label')}
      className={cn(
        'inline-flex items-center gap-0.5 rounded-lg border border-line bg-card p-0.5',
        !compact && 'grid w-full grid-cols-3',
        className,
      )}
    >
      {THEMES.map(({ value, icon: Icon }) => {
        const active = pref === value
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={compact ? t(`theme.${value}`) : undefined}
            title={compact ? t(`theme.${value}`) : undefined}
            onClick={() => setThemePref(value)}
            className={cn(
              'flex items-center justify-center gap-2 rounded-md transition-colors',
              compact ? 'size-7' : 'h-10 px-2 text-sm font-medium',
              active
                ? 'bg-panel-3 text-ink shadow-card'
                : 'text-ink-muted hover:bg-panel-3/60 hover:text-ink',
            )}
          >
            <Icon className={compact ? 'size-4' : 'size-4.5'} aria-hidden="true" />
            {compact ? null : <span className="truncate">{t(`theme.${value}`)}</span>}
          </button>
        )
      })}
    </div>
  )
}
