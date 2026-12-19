import { Cpu } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { branchLabel, useCurrentBranch } from '@/components/layout/branch'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { PumpDevicesPanel } from '@/features/kolonka/KolonkalarPage'
import '@/features/panels/panels.css'
import { CameraDevicesPanel } from '@/features/qurilmalar/CameraPanel'
import { TerminalDevicesPanel } from '@/features/qurilmalar/TerminalPanel'
import { TankDevicesPanel } from '@/features/rezervuar/TankDevicesPanel'
import { DevicesOverview } from './devices/DevicesOverview'
import type { DeviceKind } from './devices/model'
import { Tabs } from './kit'

type DeviceTab = 'overview' | DeviceKind

/**
 * Admin → Qurilmalar: shoxobchadagi kolonkalar, rezervuar sensorlari, kameralar va to'lov
 * terminallari.
 *  - "Umumiy ko'rinish": hamma qurilmalar holati, shoxobcha sxemasi, ulanish sxemasi va
 *    e'tibor talab qiladiganlar ro'yxati (bosilsa — o'sha qurilmaning sozlamasi ochiladi);
 *  - qolgan bo'limlar: qo'shish, kalit berish (ulash) va sozlash.
 * Har bir shoxobchaning qurilmalari alohida — yuqoridagi shoxobcha tugmasidan tanlanadi.
 */
export function AdminDevicesPage() {
  const { t, i18n } = useTranslation()
  const profile = useCurrentProfile()
  const branch = useCurrentBranch()
  const [params, setParams] = useSearchParams()
  // Sxemadan tanlangan qurilma: o'z bo'limi shu qurilma ochilgan holda ko'rsatiladi
  const [focus, setFocus] = useState<{ kind: DeviceKind; id: string } | null>(null)
  const isAdmin = profile.role === 'admin'
  const kinds: DeviceKind[] = [
    ...(can(profile, 'kolonka', 'view') ? (['pumps'] as const) : []),
    ...(can(profile, 'fuel', 'view') ? (['tanks'] as const) : []),
    ...(can(profile, 'cameras', 'view') ? (['cameras'] as const) : []),
    ...(isAdmin || can(profile, 'terminal', 'edit') ? (['terminals'] as const) : []),
  ]
  const allowed: DeviceTab[] = kinds.length > 0 ? ['overview', ...kinds] : []
  const asked = params.get('tab')
  const tab: DeviceTab = allowed.find((item) => item === asked) ?? allowed[0] ?? 'overview'

  function choose(next: DeviceTab, opened: { kind: DeviceKind; id: string } | null = null) {
    setFocus(opened)
    setParams(
      (current) => {
        const copy = new URLSearchParams(current)
        copy.set('tab', next)
        return copy
      },
      { replace: true },
    )
  }

  const openId = (kind: DeviceKind) => (focus?.kind === kind ? focus.id : null)
  // Boshqa qurilma tanlansa — bo'lim qaytadan (shu qurilma ochilgan holda) chiziladi
  const panelKey = focus ? `${focus.kind}-${focus.id}` : 'list'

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
            onChange={(next) => choose(next)}
            options={allowed.map((value) => ({
              value,
              label: t(value === 'overview' ? 'admin.devices.overview' : `admin.devices.${value}`),
            }))}
          />
          <div style={{ marginTop: 14 }}>
            {tab === 'overview' ? (
              <DevicesOverview
                allowed={kinds}
                onPick={(kind) => choose(kind)}
                onOpen={(kind, id) => choose(kind, { kind, id })}
              />
            ) : tab === 'pumps' ? (
              <PumpDevicesPanel key={panelKey} initialOpenId={openId('pumps')} />
            ) : tab === 'tanks' ? (
              <TankDevicesPanel key={panelKey} initialOpenId={openId('tanks')} />
            ) : tab === 'cameras' ? (
              <CameraDevicesPanel key={panelKey} initialOpenId={openId('cameras')} />
            ) : (
              <TerminalDevicesPanel
                key={panelKey}
                isAdmin={isAdmin}
                canImport={can(profile, 'terminal', 'create')}
                initialOpenId={openId('terminals')}
              />
            )}
          </div>
        </>
      )}
    </div>
  )
}
