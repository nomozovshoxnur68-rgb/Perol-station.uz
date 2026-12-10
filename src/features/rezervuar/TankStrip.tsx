import { ArrowRight, CircleAlert, CircleCheck, CircleHelp, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getNavItem } from '@/app/navigation'
import { canAccess } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useLanguage } from '@/i18n/useLanguage'
import { seriesColor } from '@/lib/chart-colors'
import { formatNumber, formatQuantity } from '@/lib/format'
import { worstStatus } from './geometry'
import { useTankOverview } from './queries'
import './rezervuar.css'

const ICON = {
  ok: CircleCheck,
  warn: TriangleAlert,
  critical: CircleAlert,
  unknown: CircleHelp,
} as const

/**
 * Rezervuarlarning qisqa holati — Kassir va Rahbar panellarida: qancha qoldi, nima noto'g'ri.
 * Bosilsa, Rezervuar sahifasi shu rezervuar bilan ochiladi. Rezervuar yo'q bo'lsa — ko'rinmaydi.
 */
export function TankStrip() {
  const { t } = useTranslation()
  const language = useLanguage()
  const profile = useCurrentProfile()
  const overview = useTankOverview()
  const path = getNavItem('rezervuar').path
  const open = canAccess(profile, 'rezervuar')
  const tanks = (overview.data?.tanks ?? []).filter((tank) => tank.isActive)
  if (tanks.length === 0) return null
  const pending = overview.data?.refills.filter((refill) => refill.status === 'pending').length ?? 0

  return (
    <section className="card tk-strip-card">
      <div className="section-head">
        <div>
          <h2 className="section-title">{t('tank.strip.title')}</h2>
          <div className="muted sm">
            {pending > 0 ? t('tank.strip.pending', { n: pending }) : t('tank.strip.sub')}
          </div>
        </div>
        {open ? (
          <Link className="btn btn-sm" to={path}>
            {t('tank.strip.open')}
            <ArrowRight aria-hidden="true" />
          </Link>
        ) : null}
      </div>
      <div className="tk-strip">
        {tanks.map((tank) => {
          const fuel = overview.data?.fuels.find((item) => item.id === tank.fuelId)
          const status = worstStatus(tank.checks)
          const Icon = ICON[status]
          const { percent, volume } = tank.state
          const body = (
            <>
              <span className="tk-strip-head">
                <strong>{tank.name}</strong>
                <Icon className="tk-status" aria-label={t(`tank.status.${status}`)} />
              </span>
              <span className="tk-bar" aria-hidden="true">
                <i
                  style={{
                    width: `${Math.min(100, percent ?? 0)}%`,
                    background: seriesColor(fuel?.colorSlot ?? 1),
                  }}
                />
              </span>
              <span className="muted sm">
                {volume === null
                  ? t('tank.notMeasured')
                  : `${formatNumber(percent ?? 0, 1)}% · ${fuel ? formatQuantity(volume, fuel.unit, language) : formatNumber(volume)}`}
              </span>
            </>
          )
          return open ? (
            <Link key={tank.id} className={status} to={path} state={{ tank: tank.id }}>
              {body}
            </Link>
          ) : (
            <div key={tank.id} className={status}>
              {body}
            </div>
          )
        })}
      </div>
    </section>
  )
}
