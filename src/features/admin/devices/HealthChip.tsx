import {
  CircleCheck,
  Clock,
  HandCoins,
  PowerOff,
  TriangleAlert,
  Unplug,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useTimeAgo } from '@/features/customer/hooks'
import './devices.css'
import type { DeviceHealth } from './model'

const HEALTH_ICON: Record<DeviceHealth, LucideIcon> = {
  online: CircleCheck,
  stale: TriangleAlert,
  waiting: Clock,
  none: Unplug,
  manual: HandCoins,
  off: PowerOff,
}

/** Qurilma holati: rang + belgi + matn (rangni ajrata olmaydiganlar uchun ham tushunarli) */
export function HealthChip({ health, at }: { health: DeviceHealth; at?: string | null }) {
  const { t } = useTranslation()
  const ago = useTimeAgo()
  const Icon = HEALTH_ICON[health]
  return (
    <span className={`dv-chip h-${health}`}>
      <Icon aria-hidden="true" />
      {(health === 'online' || health === 'stale') && at
        ? t(`admin.devices.ov.healthAgo.${health}`, { ago: ago(at) })
        : t(`admin.devices.ov.health.${health}`)}
    </span>
  )
}
