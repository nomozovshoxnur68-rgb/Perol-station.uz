import { ShieldX } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { PanelKey } from '@/app/navigation'
import { canAccess } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'

/**
 * Panel ichidagi sahifa ruxsati (masalan, kassir Rahbar paneliga kira olmaydi).
 * PanelLayout ichida chiziladi, shuning uchun admin uslubidagi sinflar ishlatiladi.
 * Haqiqiy himoya bazada: ruxsatsiz so'rovni private.can() rad etadi.
 */
export function RequirePanel({ panel, children }: { panel: PanelKey; children: ReactNode }) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  if (canAccess(profile, panel)) return children
  return (
    <div className="view">
      <div className="card empty-state">
        <ShieldX aria-hidden="true" />
        <h1>{t('forbidden.title')}</h1>
        <p className="muted">{t('panels.forbidden', { role: t(`roles.${profile.role}`) })}</p>
      </div>
    </div>
  )
}
