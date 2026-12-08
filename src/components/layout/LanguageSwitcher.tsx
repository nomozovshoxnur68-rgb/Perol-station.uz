import { Check, ChevronDown, Globe } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Popover } from '@/components/ui/Popover'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { SUPPORTED_LANGUAGES } from '@/lib/language'

/** Til tanlash menyusi: 🌐 UZ ⌄ */
export function LanguageSwitcher() {
  const { t, i18n } = useTranslation()
  const active = useLanguage()

  return (
    <Popover
      label={t('language.label')}
      triggerClassName="flex h-9 items-center gap-1.5 rounded-lg border border-line bg-card px-2.5 text-sm font-semibold text-ink shadow-card transition-colors hover:bg-panel-3"
      trigger={
        <>
          <Globe className="size-4 text-ink-muted" aria-hidden="true" />
          <span>{active.toUpperCase()}</span>
          <ChevronDown className="size-4 text-ink-muted" aria-hidden="true" />
        </>
      }
    >
      {(close) => (
        <ul className="space-y-0.5">
          {SUPPORTED_LANGUAGES.map((language) => {
            const isActive = language === active
            return (
              <li key={language}>
                <button
                  type="button"
                  lang={language}
                  aria-current={isActive ? 'true' : undefined}
                  onClick={() => {
                    void i18n.changeLanguage(language)
                    close()
                  }}
                  className={cn(
                    'flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm',
                    isActive
                      ? 'bg-brand/10 font-medium text-ink'
                      : 'text-ink-muted hover:bg-panel-3 hover:text-ink',
                  )}
                >
                  {t(`language.${language}`)}
                  {isActive && <Check className="size-4 text-accent" aria-hidden="true" />}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Popover>
  )
}
