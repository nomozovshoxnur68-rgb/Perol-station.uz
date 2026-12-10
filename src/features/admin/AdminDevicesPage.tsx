import { Cpu } from 'lucide-react'
import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { branchLabel, useCurrentBranch } from '@/components/layout/branch'
import { CameraDevicesPanel } from '@/features/ai/AiPage'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { PumpDevicesPanel } from '@/features/kolonka/KolonkalarPage'
import { ConnectTab } from '@/features/panels/terminal/TerminalAuto'
import '@/features/panels/panels.css'
import { TankDevicesPanel } from '@/features/rezervuar/TankDevicesPanel'
import { Tabs } from './kit'

type DeviceTab = 'pumps' | 'tanks' | 'cameras' | 'terminals'

/**
 * Admin → Qurilmalar: shoxobchadagi kolonkalar, rezervuar sensorlari, kameralar va to'lov terminallarini ulash.
 * Har bir shoxobchaning qurilmalari alohida — yuqoridagi shoxobcha tugmasidan tanlanadi.
 * Natijalar (bosim, quyilgan, raqamlar, to'lovlar) saytning o'zida ko'rinadi.
 */
export function AdminDevicesPage() {
  const { t, i18n } = useTranslation()
  const profile = useCurrentProfile()
  const branch = useCurrentBranch()
  const [params, setParams] = useSearchParams()
  const isAdmin = profile.role === 'admin'
  const allowed: DeviceTab[] = [
    ...(can(profile, 'kolonka', 'view') ? (['pumps'] as const) : []),
    ...(can(profile, 'fuel', 'view') ? (['tanks'] as const) : []),
    ...(can(profile, 'cameras', 'view') ? (['cameras'] as const) : []),
    ...(isAdmin || can(profile, 'terminal', 'edit') ? (['terminals'] as const) : []),
  ]
  const asked = params.get('tab')
  const tab: DeviceTab = allowed.find((item) => item === asked) ?? allowed[0] ?? 'pumps'

  function choose(next: DeviceTab) {
    setParams(
      (current) => {
        const copy = new URLSearchParams(current)
        copy.set('tab', next)
        return copy
      },
      { replace: true },
    )
  }

  return (
    <div className="view">
      <div className="dash-hero">
        <div className="res-head">
          <div className="res-ico" style={{ '--k': 'var(--c2)' } as CSSProperties}>
            <Cpu aria-hidden="true" />
          </div>
          <div>
            <div className="eyebrow">{t('admin.title')}</div>
            <h1>{t('admin.pages.devices')}</h1>
            <p>{t('admin.devices.sub')}</p>
          </div>
        </div>
      </div>

      {branch ? (
        <div className="alert info">
          {t('admin.devices.branchNote', { name: branchLabel(branch, i18n.language) })}
        </div>
      ) : null}

      {allowed.length === 0 ? (
        <div className="card empty">
          <p>{t('admin.devices.nothing')}</p>
        </div>
      ) : (
        <>
          <Tabs<DeviceTab>
            label={t('admin.pages.devices')}
            value={tab}
            onChange={choose}
            options={allowed.map((value) => ({ value, label: t(`admin.devices.${value}`) }))}
          />
          <div style={{ marginTop: 14 }}>
            {tab === 'pumps' ? (
              <PumpDevicesPanel />
            ) : tab === 'tanks' ? (
              <TankDevicesPanel />
            ) : tab === 'cameras' ? (
              <CameraDevicesPanel />
            ) : (
              <ConnectTab isAdmin={isAdmin} canImport={can(profile, 'terminal', 'create')} />
            )}
          </div>
        </>
      )}
    </div>
  )
}
