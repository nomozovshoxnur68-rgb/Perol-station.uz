import { ArrowLeft, ShieldX } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { NavKey } from '@/app/navigation'
import { buttonClasses } from '@/components/ui/button-styles'
import { canAccess } from './permissions'
import { useCurrentProfile } from './useAuth'

/** "Ruxsat yo'q" sahifasi (403) */
export function ForbiddenPage() {
  const { t } = useTranslation()
  const profile = useCurrentProfile()

  return (
    <div className="mx-auto flex max-w-xl animate-fade-in flex-col items-center py-10 text-center sm:py-16">
      <div className="grid size-16 place-items-center rounded-2xl border border-danger/40 bg-danger/10 text-danger shadow-[0_0_30px_-8px_rgba(244,63,94,0.6)]">
        <ShieldX className="size-8" aria-hidden="true" />
      </div>
      <h1 className="mt-5 text-2xl font-bold text-ink">{t('forbidden.title')}</h1>
      <p className="mt-2 text-ink-muted">
        {t('forbidden.text', { role: t(`roles.${profile.role}`) })}
      </p>
      <Link to="/" className={buttonClasses({ variant: 'secondary', className: 'mt-8' })}>
        <ArrowLeft className="size-4" aria-hidden="true" />
        {t('notFound.back')}
      </Link>
    </div>
  )
}

/** Bo'lim faqat ruxsati bor rollarga ochiladi, qolganlarga — "Ruxsat yo'q" */
export function RequireModule({ module, children }: { module: NavKey; children: ReactNode }) {
  const profile = useCurrentProfile()
  return canAccess(profile.role, module) ? children : <ForbiddenPage />
}
