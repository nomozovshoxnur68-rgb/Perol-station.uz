import { ArrowLeft, Hammer } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getNavItem, type NavKey, type PanelKey } from '@/app/navigation'
import { buttonClasses } from '@/components/ui/button-styles'

/** Panellar (kassa, terminal, rahbar) o'z sahifalari bilan ochiladi — bu yerga tushmaydi */
export type ModuleKey = Exclude<NavKey, 'dashboard' | PanelKey>

/**
 * Hali qurilmagan bo'lim sahifasi. Qaysi bosqichda tayyor bo'lishini halol aytadi.
 * Har bir bo'lim o'z bosqichida haqiqiy sahifa bilan almashtiriladi.
 */
export function ComingSoonPage({ moduleKey }: { moduleKey: ModuleKey }) {
  const { t } = useTranslation()
  const item = getNavItem(moduleKey)
  const Icon = item.icon

  return (
    <div className="relative mx-auto mt-4 flex max-w-xl animate-fade-in flex-col items-center overflow-hidden rounded-2xl px-6 py-10 text-center glass sm:mt-10 sm:py-14">
      <div className="relative grid size-16 place-items-center rounded-2xl bg-brand/10 text-brand dark:bg-brand/20 dark:text-accent">
        <Icon className="size-8" aria-hidden="true" />
      </div>
      <h1 className="relative mt-5 text-2xl font-bold text-ink">{t(`nav.${moduleKey}`)}</h1>
      <p className="relative mt-2 text-ink-muted">{t(`modules.${moduleKey}`)}</p>

      <p className="relative mt-6 inline-flex items-center gap-2 rounded-full border border-warning/40 bg-warning/10 px-4 py-1.5 text-sm text-ink">
        <Hammer className="size-4 text-warning-ink" aria-hidden="true" />
        {t('comingSoon.stage', { stage: item.stage })}
      </p>

      <Link to="/" className={buttonClasses({ variant: 'secondary', className: 'relative mt-8' })}>
        <ArrowLeft className="size-4" aria-hidden="true" />
        {t('comingSoon.back')}
      </Link>
    </div>
  )
}
