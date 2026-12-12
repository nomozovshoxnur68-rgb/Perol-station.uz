import { Container, KeyRound } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal, Skel } from '@/features/admin/kit'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useTimeAgo } from '@/features/customer/hooks'
import { DeviceKeyPanel } from '@/features/panels/components/DeviceKey'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { toAppError } from '@/lib/errors'
import { useIssueTankKey, useRevokeTankKey, useTankOverview } from './queries'
import { SENSOR_ONLINE_MINUTES, type Tank } from './types'

const SAMPLE = `{
  "time": "2026-12-18T09:30:00+05:00",
  "level": 1240,
  "pressure": 7.8,
  "temperature": 12.4,
  "water": 4,
  "id": "evt-1042"
}`

function SensorBadge({ tank }: { tank: Tank }) {
  const { t } = useTranslation()
  const ago = useTimeAgo()
  const { hasDevice, deviceLastSeenAt } = tank.state
  if (!hasDevice) return <span className="badge">{t('tank.sensor.none')}</span>
  if (!deviceLastSeenAt) return <span className="badge badge-info">{t('tank.sensor.waiting')}</span>
  // Holatni baza hisoblagan ("data" tekshiruvi) — bu yerda qayta hisoblanmaydi
  const ok = tank.checks.find((check) => check.code === 'data')?.status === 'ok'
  return (
    <span className={ok ? 'badge badge-ok' : 'badge badge-warn'}>
      {t(ok ? 'tank.sensor.online' : 'tank.sensor.silent', { ago: ago(deviceLastSeenAt) })}
    </span>
  )
}

/** Admin → Qurilmalar → Rezervuar sensorlari: har bir rezervuarga o'z kaliti */
export function TankDevicesPanel({ initialOpenId = null }: { initialOpenId?: string | null } = {}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const isAdmin = useCurrentProfile().role === 'admin'
  const overview = useTankOverview()
  const issue = useIssueTankKey()
  const revoke = useRevokeTankKey()
  const [openedId, setOpenedId] = useState<string | null>(initialOpenId)
  const tanks = overview.data?.tanks ?? []
  const opened = tanks.find((tank) => tank.id === openedId)

  return (
    <>
      <p className="muted sm" style={{ margin: '0 0 12px' }}>
        {t('admin.devices.tanksHint')}
      </p>
      {overview.isPending ? (
        <Skel height={220} />
      ) : overview.isError ? (
        <div className="alert">{t(`errors.${toAppError(overview.error).code}`)}</div>
      ) : tanks.length === 0 ? (
        <div className="card empty">
          <Container aria-hidden="true" />
          <p>{t('tank.empty.title')}</p>
        </div>
      ) : (
        <div className="card" style={{ padding: 0 }}>
          <div className="table-wrap">
            <table className="tbl" style={{ minWidth: 620 }}>
              <thead>
                <tr>
                  <th>{t('admin.f.name')}</th>
                  <th>{t('admin.devices.fuel')}</th>
                  <th>{t('admin.devices.device')}</th>
                  <th className="right">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {tanks.map((tank) => (
                  <tr key={tank.id} className={tank.isActive ? undefined : 'off'}>
                    <td>
                      <strong>{tank.name}</strong>
                    </td>
                    <td>
                      {overview.data.fuels.find((fuel) => fuel.id === tank.fuelId)?.name[
                        language
                      ] ?? '—'}
                    </td>
                    <td>
                      <SensorBadge tank={tank} />
                    </td>
                    <td className="right nowrap">
                      <button
                        type="button"
                        className={cn('btn btn-sm', !tank.state.hasDevice && 'btn-primary')}
                        onClick={() => setOpenedId(tank.id)}
                      >
                        <KeyRound aria-hidden="true" />
                        {t(tank.state.hasDevice ? 'tank.setup' : 'admin.devices.connect')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {opened ? (
        <Modal
          open
          wide
          onClose={() => setOpenedId(null)}
          title={opened.name}
          footer={
            <button type="button" className="btn" onClick={() => setOpenedId(null)}>
              {t('common.close')}
            </button>
          }
        >
          <DeviceKeyPanel
            id={opened.id}
            isAdmin={isAdmin}
            hasKey={opened.state.hasDevice}
            keyHint={opened.keyHint}
            lastSeenAt={opened.state.deviceLastSeenAt}
            onlineMinutes={SENSOR_ONLINE_MINUTES}
            keyPrefix="zr"
            endpoint="/api/rezervuar"
            sample={SAMPLE}
            issue={issue}
            revoke={revoke}
            extra={<p className="muted sm">{t('tank.sensor.fields')}</p>}
          />
        </Modal>
      ) : null}
    </>
  )
}
