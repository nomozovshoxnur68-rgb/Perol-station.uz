import { ArrowLeft, Hammer } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getNavItem, type NavKey } from '@/app/navigation'
import { buttonClasses } from '@/components/ui/button-styles'

export type ModuleKey = Exclude<NavKey, 'dashboard'>

/**
 * Hali qurilmagan bo'lim sahifasi. Qaysi bosqichda tayyor bo'lishini halol aytadi.
 * Har bir bo'lim o'z bosqichida haqiqiy sahifa bilan almashtiriladi.
 */
export function ComingSoonPage({ moduleKey }: { moduleKey: ModuleKey }) {
  const { t } = useTranslation()
  const item = getNavItem(moduleKey)
  const Icon = item.icon

  return (
    <div className="relative mx-auto mt-4 flex max-w-xl animate-fade-in flex-col items-center overflow-hidden rounded-3xl px-6 py-10 text-center glass sm:mt-10 sm:py-14">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 size-64 -translate-x-1/2 rounded-full bg-brand/30 blur-3xl"
      />
      <div className="relative grid size-16 place-items-center rounded-2xl bg-brand-gradient text-white shadow-glow">
        <Icon className="size-8" aria-hidden="true" />
      </div>
      <h1 className="relative mt-5 text-2xl font-bold text-ink">{t(`nav.${moduleKey}`)}</h1>
      <p className="relative mt-2 text-ink-muted">{t(`modules.${moduleKey}`)}</p>

      <p className="relative mt-6 inline-flex items-center gap-2 rounded-full border border-warning/40 bg-warning/10 px-4 py-1.5 text-sm text-ink">
        <Hammer className="size-4 text-warning" aria-hidden="true" />
        {t('comingSoon.stage', { stage: item.stage })}
      </p>

      <Link to="/" className={buttonClasses({ variant: 'secondary', className: 'relative mt-8' })}>
        <ArrowLeft className="size-4" aria-hidden="true" />
        {t('comingSoon.back')}
      </Link>
    </div>
  )
}
