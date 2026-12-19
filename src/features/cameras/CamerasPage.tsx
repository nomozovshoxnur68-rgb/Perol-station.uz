import { Car, Cctv, Plus, ScanLine, VideoOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { buttonClasses } from '@/components/ui/button-styles'
import { Card, CardHeader } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader, StatusPill } from '@/components/ui/PageHeader'
import { Skeleton } from '@/components/ui/Skeleton'
import { adminPath } from '@/features/admin/admin-nav'
import { cameraItems, countHealth, type DeviceHealth } from '@/features/admin/devices/model'
import { useCameraDevices, useCameraVisits } from '@/features/ai/queries'
import type { CameraDevice, CameraVisit } from '@/features/ai/types'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useTimeAgo } from '@/features/customer/hooks'
import { PlateBadge } from '@/features/dashboard/components/RecentVehicles'
import { cameraJob } from '@/features/qurilmalar/setup'
import { formatTime, getTashkentDayRange } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'

const TONE: Record<DeviceHealth, 'success' | 'danger' | 'warning' | 'neutral'> = {
  online: 'success',
  manual: 'success',
  stale: 'danger',
  waiting: 'warning',
  none: 'neutral',
  off: 'neutral',
}

/** Bitta kamera: nomi, vazifasi, ishlayaptimi va bugun nechta mashinani ko'rgani */
function CameraCard({
  camera,
  health,
  visits,
}: {
  camera: CameraDevice
  health: DeviceHealth
  visits: CameraVisit[]
}) {
  const { t } = useTranslation()
  const ago = useTimeAgo()
  const job = cameraJob(camera)
  const last = visits[0]
  return (
    <li className="grid gap-3 rounded-xl border border-line bg-card p-4 shadow-card">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-panel-3 text-ink-muted">
          <Cctv className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-semibold text-ink">{camera.name}</h3>
          <p className="text-sm text-ink-muted">
            {job === 'watch' && camera.watchPost
              ? `${t('setup.cam.jobs.watch')}: ${t(`team.post.${camera.watchPost}`)}`
              : t(`setup.cam.jobs.${job}`)}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StatusPill tone={TONE[health]} pulse={health === 'online'}>
          {(health === 'online' || health === 'stale') && camera.lastSeenAt
            ? t(`admin.devices.ov.healthAgo.${health}`, { ago: ago(camera.lastSeenAt) })
            : t(`admin.devices.ov.health.${health}`)}
        </StatusPill>
      </div>
      {job === 'watch' ? null : (
        <div className="flex items-center justify-between gap-3 border-t border-line pt-3 text-sm">
          <span className="text-ink-muted">
            {t('cameras.seenToday')}{' '}
            <strong className="text-ink tabular-nums">{formatNumber(visits.length)}</strong>
          </span>
          {last ? <PlateBadge plate={last.plate} /> : null}
        </div>
      )}
    </li>
  )
}

/** Kameralar: qaysi biri ishlayapti va bugun qanday mashinalar kirgani */
export function CamerasPage() {
  const { t } = useTranslation()
  const now = useNow(60_000)
  const isAdmin = useCurrentProfile().role === 'admin'
  const cameras = useCameraDevices()
  const visits = useCameraVisits(getTashkentDayRange(now), '')
  const list = cameras.data ?? []
  const items = cameraItems(list, now)
  const counts = countHealth(items)
  const rows = visits.data ?? []

  const addLink = isAdmin ? (
    <Link
      to={`${adminPath('devices')}?tab=cameras`}
      className={buttonClasses({ variant: 'primary' })}
    >
      <Plus className="size-4" aria-hidden="true" />
      {t('cameras.manage')}
    </Link>
  ) : null

  return (
    <div className="animate-fade-in space-y-4 sm:space-y-5">
      <PageHeader
        icon={Cctv}
        title={t('cameras.title')}
        subtitle={t('cameras.subtitle')}
        badge={
          list.length > 0 ? (
            <StatusPill tone={counts.online > 0 ? 'success' : 'neutral'}>
              {t('cameras.online', { n: counts.online, total: counts.total - counts.off })}
            </StatusPill>
          ) : undefined
        }
        actions={list.length > 0 ? addLink : undefined}
      />

      {cameras.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-40 rounded-xl" />
          ))}
        </div>
      ) : cameras.isError ? (
        <Card>
          <EmptyState
            icon={<VideoOff className="size-5" aria-hidden="true" />}
            title={t('common.loadError')}
            description={t(`errors.${toAppError(cameras.error).code}`)}
          />
        </Card>
      ) : list.length === 0 ? (
        <Card>
          <EmptyState
            icon={<VideoOff className="size-5" aria-hidden="true" />}
            title={t('ai.cameras.empty')}
            description={isAdmin ? t('setup.cam.emptyHint') : t('cameras.emptyOther')}
          />
          {addLink ? <div className="mt-4 flex justify-center">{addLink}</div> : null}
        </Card>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((camera) => (
            <CameraCard
              key={camera.id}
              camera={camera}
              health={items.find((item) => item.id === camera.id)?.health ?? 'none'}
              visits={rows.filter((visit) => visit.cameraId === camera.id)}
            />
          ))}
        </ul>
      )}

      <Card>
        <CardHeader
          icon={<ScanLine className="size-5" aria-hidden="true" />}
          title={t('cameras.events.title')}
          description={t('cameras.events.subtitle', { n: rows.length })}
        />
        {visits.isPending ? (
          <div className="space-y-2" aria-busy="true">
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton key={index} className="h-12 rounded-xl" />
            ))}
          </div>
        ) : visits.isError ? (
          <EmptyState
            icon={<Car className="size-5" aria-hidden="true" />}
            title={t('common.loadError')}
            description={t(`errors.${toAppError(visits.error).code}`)}
          />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<Car className="size-5" aria-hidden="true" />}
            title={t('cameras.events.empty')}
            description={t('cameras.events.emptyHint')}
          />
        ) : (
          <ul className="divide-y divide-line">
            {rows.slice(0, 30).map((visit) => (
              <li key={visit.id} className="flex items-center gap-3 py-2.5">
                <PlateBadge plate={visit.plate} />
                <p className="min-w-0 flex-1 truncate text-sm text-ink-muted">
                  {visit.camera}
                  {visit.visitsTotal > 1
                    ? ` · ${t('cameras.visitNo', { n: formatNumber(visit.visitNo) })}`
                    : ''}
                </p>
                <span className="shrink-0 text-sm text-ink-muted tabular-nums">
                  {formatTime(new Date(visit.at))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
