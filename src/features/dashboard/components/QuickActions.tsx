import { Zap } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Card, CardHeader } from '@/components/ui/Card'
import { cn } from '@/lib/cn'
import { useQuickActions } from '../quick-actions'

/** "Tezkor amallar": tez-tez bajariladigan amallar uchun rangli tugmalar */
export function QuickActions({ className }: { className?: string }) {
  const { t } = useTranslation()
  // Maketdagidek 4 ta asosiy amal (qolganlari telefondagi "+" menyusida)
  const actions = useQuickActions().slice(0, 4)

  if (actions.length === 0) return null

  return (
    <Card className={cn('flex flex-col', className)}>
      <CardHeader
        icon={<Zap className="size-5" aria-hidden="true" />}
        title={t('dashboard.quick.title')}
      />
      <ul className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-4">
        {actions.map((action) => {
          const Icon = action.icon
          return (
            <li key={action.key}>
              <Link
                to={action.to}
                className="group flex h-full min-h-24 flex-col items-center justify-center gap-2 rounded-xl border border-line bg-card px-2 py-3 text-center text-sm font-semibold text-ink transition-colors hover:border-brand/40 hover:bg-panel-3"
              >
                <span className={cn('grid size-10 place-items-center rounded-lg', action.tint)}>
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <span className="leading-tight">{t(`dashboard.quick.${action.key}`)}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
