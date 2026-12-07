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
                className={cn(
                  'group flex h-full min-h-24 flex-col items-center justify-center gap-2 rounded-2xl bg-linear-to-br px-2 py-3 text-center text-sm font-semibold text-white transition-transform duration-200 hover:-translate-y-0.5 hover:brightness-110',
                  action.tint,
                )}
              >
                <span className="grid size-10 place-items-center rounded-xl bg-white/15 ring-1 ring-white/20">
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
