import {
  Camera,
  Car,
  Cctv,
  Clock,
  Film,
  Fuel,
  History,
  PlugZap,
  ScanLine,
  Video,
  VideoOff,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader, StatusPill } from '@/components/ui/PageHeader'
import { Skeleton } from '@/components/ui/Skeleton'
import { PlateBadge } from '@/features/dashboard/components/RecentVehicles'
import { StationIllustration } from '@/features/dashboard/components/StationIllustration'
import { StatusBanner } from '@/features/dashboard/components/StatusBanner'
import { useDashboard } from '@/features/dashboard/useDashboard'
import { useTodaySales } from '@/features/dashboard/useTodaySales'
import type { VehicleSale } from '@/features/vehicles/api'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { addDays, formatDayMonth, formatTime, toDateKey } from '@/lib/dates'
import { isDemoMode } from '@/lib/demo'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'

/** Namuna rejimidagi kameralar (haqiqiy kameralar 8-bosqichda ulanadi) */
const DEMO_CAMERAS = [
  { id: 'cam-1', place: 'entrance', online: true },
  { id: 'cam-2', place: 'pumps', online: true },
  { id: 'cam-3', place: 'exit', online: false },
] as const

type DemoCamera = (typeof DEMO_CAMERAS)[number]

/** "07.12.2026 14:32:05" */
function stamp(date: Date): string {
  const [year, month, day] = toDateKey(date).split('-')
  const seconds = String(date.getSeconds()).padStart(2, '0')
  return `${day}.${month}.${year} ${formatTime(date)}:${seconds}`
}

/** Kamera tasviri: namuna rejimida — jonli ko'rinish, aks holda — "ulanmagan" ekrani */
function CameraFeed({
  camera,
  detection,
  demo,
}: {
  camera: DemoCamera | null
  detection: VehicleSale | null
  demo: boolean
}) {
  const { t } = useTranslation()
  const now = useNow(1_000)

  if (!demo || !camera) {
    return (
      <div className="relative grid aspect-video place-items-center overflow-hidden rounded-2xl border border-glass-line bg-[#040a1d]">
        <StationIllustration
          className="absolute inset-0 size-full object-cover opacity-20"
          fade={false}
          cars={false}
        />
        <div className="relative max-w-sm px-6 text-center">
          <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-panel-3/70 text-ink-muted ring-1 ring-glass-line">
            <VideoOff className="size-7" aria-hidden="true" />
          </span>
          <p className="mt-4 font-semibold text-ink">{t('cameras.notConnected')}</p>
          <p className="mt-1 text-sm text-ink-muted">{t('cameras.notConnectedHint')}</p>
        </div>
      </div>
    )
  }

  if (!camera.online) {
    return (
      <div className="grid aspect-video place-items-center rounded-2xl border border-rose-400/20 bg-[#0a0716]">
        <div className="text-center">
          <VideoOff className="mx-auto size-10 text-rose-300" aria-hidden="true" />
          <p className="mt-3 font-semibold text-ink">{t('cameras.offlineTitle')}</p>
          <p className="mt-1 text-sm text-ink-muted">{t('cameras.offlineHint')}</p>
        </div>
      </div>
    )
  }

  return (
    <figure className="relative aspect-video overflow-hidden rounded-2xl border border-glass-line bg-[#040a1d]">
      <StationIllustration className="absolute inset-0 size-full" fade={false} />
      {/* Kamera "shovqini" va qorong'i chetlar */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgba(0,0,0,0.6))]"
      />
      {/* Skaner chizig'i */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-16 animate-scan bg-linear-to-b from-transparent via-sky-400/15 to-transparent"
      />

      <span className="absolute top-3 left-3 flex items-center gap-1.5 rounded-md bg-rose-600/90 px-2 py-0.5 text-xs font-bold tracking-wider text-white">
        <span className="size-1.5 animate-soft-pulse rounded-full bg-white" aria-hidden="true" />
        LIVE
      </span>
      <span className="absolute top-3 right-3 rounded-md bg-black/55 px-2 py-0.5 font-mono text-xs text-white/90 tabular-nums">
        {stamp(now)}
      </span>
      <span className="absolute bottom-3 left-3 rounded-md bg-black/55 px-2 py-0.5 text-xs text-white/85">
        {t(`cameras.places.${camera.place}`)}
      </span>

      {detection?.plate && (
        <div className="absolute right-[18%] bottom-[16%] flex flex-col items-center gap-1.5">
          {/* Raqamni aniqlash ramkasi (burchaklari bilan) */}
          <div className="relative rounded-sm p-1.5">
            {[
              'top-0 left-0 border-t-2 border-l-2',
              'top-0 right-0 border-t-2 border-r-2',
              'bottom-0 left-0 border-b-2 border-l-2',
              'right-0 bottom-0 border-r-2 border-b-2',
            ].map((corner) => (
              <span
                key={corner}
                aria-hidden="true"
                className={cn('absolute size-3 border-emerald-400', corner)}
              />
            ))}
            <PlateBadge plate={detection.plate} />
          </div>
          <span className="flex items-center gap-1 rounded-md bg-emerald-500/90 px-2 py-0.5 text-[11px] font-semibold text-white shadow-[0_0_14px_rgba(16,185,129,0.7)]">
            <ScanLine className="size-3.5" aria-hidden="true" />
            {t('cameras.detected')} · 98%
          </span>
        </div>
      )}
      <figcaption className="sr-only">{t('cameras.feedLabel')}</figcaption>
    </figure>
  )
}

function InfoTile({
  icon: Icon,
  label,
  children,
  tone,
}: {
  icon: typeof Car
  label: string
  children: ReactNode
  tone: string
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl p-3.5 glass-inset">
      <span className={cn('grid size-11 shrink-0 place-items-center rounded-xl ring-1', tone)}>
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-xs text-ink-muted">{label}</p>
        <div className="mt-0.5 truncate font-semibold text-ink">{children}</div>
      </div>
    </div>
  )
}

/** Kamera nazorati: jonli tasvir, raqam aniqlash, bugungi avtomobillar va hodisalar */
export function CamerasPage() {
  const { t } = useTranslation()
  const language = useLanguage()
  // import.meta.env.DEV build paytida "false" ga almashadi
  const demo = import.meta.env.DEV && isDemoMode()
  const [cameraId, setCameraId] = useState<string>(DEMO_CAMERAS[0].id)
  const today = useTodaySales(8)
  const dashboard = useDashboard()
  const now = useNow()

  const camera = demo ? (DEMO_CAMERAS.find((item) => item.id === cameraId) ?? null) : null
  const rows = today.data?.rows ?? []
  const latest = rows[0] ?? null
  const fuelName = (sale: VehicleSale | null) => {
    const fuel = dashboard.data?.fuel.find((item) => item.id === sale?.categoryId)
    return fuel ? fuel.name[language] : t('common.unknownFuel')
  }
  const onlineCount = DEMO_CAMERAS.filter((item) => item.online).length

  return (
    <div className="animate-fade-in space-y-4 sm:space-y-5">
      <PageHeader
        icon={Cctv}
        title={t('cameras.title')}
        subtitle={t('cameras.subtitle')}
        badge={
          demo ? (
            <StatusPill tone="success" pulse>
              {t('cameras.online', { n: onlineCount, total: DEMO_CAMERAS.length })}
            </StatusPill>
          ) : (
            <StatusPill tone="neutral">{t('cameras.notConnectedShort')}</StatusPill>
          )
        }
        actions={
          demo ? (
            <label className="flex h-10 items-center gap-2 rounded-xl pr-2 pl-3 glass-inset">
              <Camera className="size-4 text-accent" aria-hidden="true" />
              <span className="sr-only">{t('cameras.select')}</span>
              <select
                value={cameraId}
                onChange={(event) => setCameraId(event.target.value)}
                className="bg-transparent text-sm text-ink [color-scheme:dark] focus:outline-none"
              >
                {DEMO_CAMERAS.map((item, index) => (
                  <option key={item.id} value={item.id}>
                    {t('cameras.cameraName', { number: index + 1 })} —{' '}
                    {t(`cameras.places.${item.place}`)}
                    {item.online ? '' : ` (${t('cameras.offline')})`}
                  </option>
                ))}
              </select>
            </label>
          ) : undefined
        }
      />

      {demo && <StatusBanner tone="demo">{t('dashboard.demoBanner')}</StatusBanner>}

      <div className="grid gap-4 sm:gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            icon={<Video className="size-5" aria-hidden="true" />}
            title={
              camera
                ? `${t('cameras.cameraName', { number: DEMO_CAMERAS.indexOf(camera) + 1 })} — ${t(`cameras.places.${camera.place}`)}`
                : t('cameras.feed')
            }
            action={
              camera ? (
                <StatusPill tone={camera.online ? 'success' : 'danger'} pulse={camera.online}>
                  {camera.online ? t('cameras.onlineShort') : t('cameras.offline')}
                </StatusPill>
              ) : undefined
            }
          />
          <CameraFeed camera={camera} detection={latest} demo={demo} />
        </Card>

        <div className="grid content-start gap-3 sm:grid-cols-3 xl:grid-cols-1">
          <InfoTile
            icon={Car}
            label={t('cameras.stats.today')}
            tone="bg-blue-500/20 text-blue-200 ring-blue-300/25"
          >
            {today.isPending ? (
              <Skeleton className="h-6 w-16" />
            ) : (
              <span className="text-xl tabular-nums">
                {formatNumber(today.data?.vehicleCount ?? 0)}
              </span>
            )}
          </InfoTile>
          <InfoTile
            icon={Clock}
            label={t('cameras.stats.last')}
            tone="bg-violet-500/20 text-violet-200 ring-violet-300/25"
          >
            {latest ? (
              <span className="flex items-center gap-2">
                <PlateBadge plate={latest.plate} />
                <span className="text-sm text-ink-muted tabular-nums">
                  {formatTime(new Date(latest.recordedAt))}
                </span>
              </span>
            ) : (
              <span className="text-ink-muted">—</span>
            )}
          </InfoTile>
          <InfoTile
            icon={Fuel}
            label={t('cameras.stats.fuel')}
            tone="bg-emerald-500/20 text-emerald-200 ring-emerald-300/25"
          >
            {latest ? fuelName(latest) : <span className="text-ink-muted">—</span>}
          </InfoTile>
        </div>
      </div>

      <div className="grid gap-4 sm:gap-5 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader
            icon={<History className="size-5" aria-hidden="true" />}
            title={t('cameras.events.title')}
            description={t('cameras.events.subtitle')}
          />
          {today.isPending ? (
            <div className="space-y-2" aria-busy="true">
              {Array.from({ length: 4 }, (_, index) => (
                <Skeleton key={index} className="h-12 rounded-xl" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              icon={<Car className="size-5" aria-hidden="true" />}
              title={t('cameras.events.empty')}
              description={t('cameras.events.emptyHint')}
            />
          ) : (
            <ul className="divide-y divide-glass-line">
              {rows.map((sale) => (
                <li key={sale.rowKey} className="flex items-center gap-3 py-2.5">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-emerald-500/15 text-emerald-300">
                    <ScanLine className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <PlateBadge plate={sale.plate} />
                    <p className="mt-1 truncate text-xs text-ink-muted">
                      {fuelName(sale)}
                      {demo && ` · ${t('cameras.detected')}`}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm text-ink-muted tabular-nums">
                    {formatTime(new Date(sale.recordedAt))}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader
            icon={<Film className="size-5" aria-hidden="true" />}
            title={t('cameras.archive.title')}
            description={t('cameras.archive.subtitle')}
          />
          {demo ? (
            <ul className="space-y-2">
              {Array.from({ length: 5 }, (_, index) => {
                const day = addDays(now, -index)
                return (
                  <li
                    key={index}
                    className="flex items-center gap-3 rounded-xl px-3 py-2.5 glass-inset"
                  >
                    <Film className="size-4 shrink-0 text-accent" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-ink">
                        {index === 0 ? t('cameras.archive.today') : formatDayMonth(day, language)}
                      </p>
                      <p className="text-xs text-ink-muted">
                        {t('cameras.archive.records', { n: 3 })} · 24 {t('cameras.archive.hours')}
                      </p>
                    </div>
                    <Button size="sm" variant="secondary" disabled>
                      {t('cameras.archive.watch')}
                    </Button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <EmptyState
              icon={<PlugZap className="size-5" aria-hidden="true" />}
              title={t('cameras.archive.empty')}
              description={t('cameras.archive.emptyHint')}
            />
          )}
        </Card>
      </div>
    </div>
  )
}
