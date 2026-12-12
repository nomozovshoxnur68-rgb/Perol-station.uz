import {
  ArrowRight,
  Camera,
  CircleCheck,
  Clock,
  Container,
  CreditCard,
  Database,
  Fuel,
  Globe,
  KeyRound,
  LayoutDashboard,
  PlugZap,
  PowerOff,
  Server,
  Store,
  TriangleAlert,
  Unplug,
  type LucideIcon,
} from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Skel } from '@/features/admin/kit'
import { useCameraDevices } from '@/features/ai/queries'
import { useTimeAgo } from '@/features/customer/hooks'
import { usePumpOverview } from '@/features/kolonka/queries'
import { usePanelFuels } from '@/features/panels/queries'
import { useTerminalSources } from '@/features/panels/terminal/queries'
import { useTankOverview } from '@/features/rezervuar/queries'
import type { TankFuel } from '@/features/rezervuar/types'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { toAppError } from '@/lib/errors'
import { useNow } from '@/lib/useNow'
import './devices.css'
import {
  attentionList,
  cameraItems,
  countHealth,
  ENDPOINTS,
  HEALTH_ORDER,
  laneState,
  pumpItems,
  tankItems,
  terminalItems,
  type DeviceHealth,
  type DeviceItem,
  type DeviceKind,
  type HealthCounts,
} from './model'

const KIND_ICON: Record<DeviceKind, LucideIcon> = {
  pumps: Fuel,
  tanks: Container,
  cameras: Camera,
  terminals: CreditCard,
}

const KIND_COLOR: Record<DeviceKind, string> = {
  pumps: 'var(--c1)',
  tanks: 'var(--c3)',
  cameras: 'var(--c2)',
  terminals: 'var(--c4)',
}

const HEALTH_ICON: Record<DeviceHealth, LucideIcon> = {
  online: CircleCheck,
  stale: TriangleAlert,
  waiting: Clock,
  none: Unplug,
  off: PowerOff,
}

const KINDS: readonly DeviceKind[] = ['pumps', 'tanks', 'cameras', 'terminals']

/** Har tur qurilmalari ro'yxati (ruxsat bo'lmasa — so'ralmaydi) */
function useDeviceItems(allowed: readonly DeviceKind[]) {
  const now = useNow(30_000)
  const pumps = usePumpOverview(allowed.includes('pumps'))
  const tanks = useTankOverview(allowed.includes('tanks'))
  const cameras = useCameraDevices(allowed.includes('cameras'))
  const terminals = useTerminalSources(allowed.includes('terminals'))
  const queries = { pumps, tanks, cameras, terminals }
  const items: Record<DeviceKind, DeviceItem[]> = {
    pumps: pumpItems(pumps.data ?? [], now),
    tanks: tankItems(tanks.data?.tanks ?? [], now),
    cameras: cameraItems(cameras.data ?? [], now),
    terminals: terminalItems(terminals.data ?? [], now),
  }
  const shown = allowed.filter((kind) => KINDS.includes(kind))
  const pending = shown.some((kind) => queries[kind].isPending)
  const failed = shown.map((kind) => queries[kind].error).find(Boolean) ?? null
  // Rezervuar maʼlumoti o'z yoqilg'i ro'yxati bilan keladi — xaritada rang va nom uchun
  const tankFuels = tanks.data?.fuels ?? []
  return { items, shown, pending, failed, tankFuels }
}

function HealthBar({ counts }: { counts: HealthCounts }) {
  if (counts.total === 0) return <div className="dv-bar empty" aria-hidden="true" />
  return (
    <div className="dv-bar" aria-hidden="true">
      {HEALTH_ORDER.map((health) =>
        counts[health] > 0 ? (
          <span
            key={health}
            className={`h-${health}`}
            style={{ flexGrow: counts[health] } as CSSProperties}
          />
        ) : null,
      )}
    </div>
  )
}

function HealthChip({ health, at }: { health: DeviceHealth; at?: string | null }) {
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

/** Yuqoridagi to'rtta karta: har tur nechta, nechtasi ishlayapti */
function KindCards({
  shown,
  items,
  onPick,
}: {
  shown: readonly DeviceKind[]
  items: Record<DeviceKind, DeviceItem[]>
  onPick: (kind: DeviceKind) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="dv-kpis">
      {shown.map((kind) => {
        const Icon = KIND_ICON[kind]
        const counts = countHealth(items[kind])
        const working = counts.total - counts.off
        return (
          <button
            key={kind}
            type="button"
            className="card dv-kpi"
            style={{ '--k': KIND_COLOR[kind] } as CSSProperties}
            onClick={() => onPick(kind)}
          >
            <span className="dv-kpi-top">
              <span className="dv-ico" aria-hidden="true">
                <Icon />
              </span>
              <span className="dv-kpi-name">{t(`admin.devices.${kind}`)}</span>
              <ArrowRight className="dv-go" aria-hidden="true" />
            </span>
            <span className="dv-kpi-num">
              <strong>{counts.online}</strong>
              <small>/ {working}</small>
            </span>
            <span className="muted sm">
              {counts.total === 0
                ? t('admin.devices.ov.noneAdded')
                : t('admin.devices.ov.working', { count: counts.online })}
            </span>
            <HealthBar counts={counts} />
            <span className="dv-kpi-legend">
              {(['stale', 'waiting', 'none', 'off'] as const).map((health) =>
                counts[health] > 0 ? (
                  <span key={health} className={`h-${health}`}>
                    <i aria-hidden="true" />
                    {t(`admin.devices.ov.short.${health}`, { count: counts[health] })}
                  </span>
                ) : null,
              )}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/** Ulanish sxemasi: qurilma → kalit (internet) → sayt va baza → natija ko'rinadigan bo'limlar */
function ConnectionFlow({
  shown,
  items,
  onPick,
}: {
  shown: readonly DeviceKind[]
  items: Record<DeviceKind, DeviceItem[]>
  onPick: (kind: DeviceKind) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="card dv-flow-card">
      <div className="section-head">
        <div>
          <h2 className="section-title">{t('admin.devices.ov.flowTitle')}</h2>
          <div className="muted sm">{t('admin.devices.ov.flowSub')}</div>
        </div>
      </div>
      <div className="dv-flow-head" aria-hidden="true">
        <span>
          <PlugZap /> {t('admin.devices.ov.colDevice')}
        </span>
        <span>
          <Globe /> {t('admin.devices.ov.colSend')}
        </span>
        <span>
          <Server /> {t('admin.devices.ov.colSite')}
        </span>
        <span>
          <LayoutDashboard /> {t('admin.devices.ov.colResult')}
        </span>
      </div>
      <ol className="dv-flow">
        {shown.map((kind) => {
          const Icon = KIND_ICON[kind]
          const counts = countHealth(items[kind])
          const lane = laneState(counts)
          const endpoint = ENDPOINTS[kind]
          return (
            <li
              key={kind}
              className={`dv-lane ${lane}`}
              style={{ '--k': KIND_COLOR[kind] } as CSSProperties}
            >
              <button type="button" className="dv-node dev" onClick={() => onPick(kind)}>
                <span className="dv-ico" aria-hidden="true">
                  <Icon />
                </span>
                <span className="dv-node-text">
                  <strong>{t(`admin.devices.${kind}`)}</strong>
                  <span className="muted sm">
                    {t('admin.devices.ov.laneCount', {
                      online: counts.online,
                      total: counts.total,
                    })}
                  </span>
                </span>
              </button>
              <span className="dv-wire" aria-hidden="true">
                <span className="dv-packet" />
              </span>
              <span className="dv-node send">
                <KeyRound aria-hidden="true" />
                <span className="dv-node-text">
                  <code>{endpoint.key}…</code>
                  <span className="muted sm">{t('admin.devices.ov.sendHint')}</span>
                </span>
              </span>
              <span className="dv-wire" aria-hidden="true">
                <span className="dv-packet" />
              </span>
              <span className="dv-node site">
                <Database aria-hidden="true" />
                <span className="dv-node-text">
                  <code>POST {endpoint.path}</code>
                  <span className="muted sm">{t('admin.devices.ov.siteHint')}</span>
                </span>
              </span>
              <span className="dv-wire" aria-hidden="true">
                <span className="dv-packet" />
              </span>
              <span className="dv-node out">
                <span className="dv-node-text">
                  <strong>{t(`admin.devices.ov.result.${kind}`)}</strong>
                  <span className="muted sm">{t(`admin.devices.ov.resultHint.${kind}`)}</span>
                </span>
              </span>
              <span className="sr-only">{t(`admin.devices.ov.lane.${lane}`)}</span>
            </li>
          )
        })}
      </ol>
      <div className="dv-legend" aria-hidden="true">
        <span className="ok">
          <i /> {t('admin.devices.ov.lane.ok')}
        </span>
        <span className="warn">
          <i /> {t('admin.devices.ov.lane.warn')}
        </span>
        <span className="idle">
          <i /> {t('admin.devices.ov.lane.idle')}
        </span>
      </div>
    </div>
  )
}

function MapTile({
  item,
  color,
  sub,
  onOpen,
  children,
}: {
  item: DeviceItem
  color: string
  sub?: string | null
  onOpen: (item: DeviceItem) => void
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const Icon = KIND_ICON[item.kind]
  return (
    <div className={`dv-tile h-${item.health}`} style={{ '--k': color } as CSSProperties}>
      <button
        type="button"
        className="dv-tile-main"
        onClick={() => onOpen(item)}
        title={t(`admin.devices.ov.health.${item.health}`)}
      >
        <span className="dv-dot" aria-hidden="true" />
        <Icon className="dv-tile-ico" aria-hidden="true" />
        <span className="dv-tile-text">
          <strong>{item.name}</strong>
          {sub ? <span className="muted sm">{sub}</span> : null}
        </span>
        <span className="sr-only">{t(`admin.devices.ov.health.${item.health}`)}</span>
      </button>
      {children}
    </div>
  )
}

/**
 * Shoxobcha sxemasi (yuqoridan qaraganda): yer ostidagi rezervuarlar, kolonkalar oroli
 * (har kolonka ustida unga qaragan kameralar), kirish-chiqish kameralari va kassa terminallari.
 * Rang — yoqilg'i turi: bir xil rangli rezervuar shu rangdagi kolonkalarni to'ldiradi.
 */
function StationMap({
  shown,
  items,
  tankFuels,
  onOpen,
}: {
  shown: readonly DeviceKind[]
  items: Record<DeviceKind, DeviceItem[]>
  tankFuels: readonly TankFuel[]
  onOpen: (item: DeviceItem) => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const fuels = usePanelFuels()
  const list = fuels.data ?? []
  const fuel = (id: string | null) =>
    list.find((row) => row.id === id) ?? tankFuels.find((row) => row.id === id)
  const fuelColor = (id: string | null) => {
    const slot = fuel(id)?.colorSlot
    return slot ? `var(--c${slot})` : 'var(--muted)'
  }
  const fuelName = (id: string | null) => fuel(id)?.name[language] ?? null
  const fuelOrder = (id: string | null) => {
    const index = list.findIndex((row) => row.id === id)
    return index >= 0 ? index : 50 + tankFuels.findIndex((row) => row.id === id)
  }
  const pumpIds = new Set(items.pumps.map((pump) => pump.id))
  const pumpCams = (id: string) => items.cameras.filter((camera) => camera.pumpId === id)
  const gateCams = items.cameras.filter((camera) => !camera.pumpId || !pumpIds.has(camera.pumpId))
  // Xaritadagi rezervuar va kolonkalar yoqilg'i bo'yicha yonma-yon tursin
  const byFuel = (a: DeviceItem, b: DeviceItem) => fuelOrder(a.fuelId) - fuelOrder(b.fuelId)
  const showPumps = shown.includes('pumps')
  const showTanks = shown.includes('tanks')
  const showCams = shown.includes('cameras')
  const showTerminals = shown.includes('terminals')
  const usedFuels = [
    ...new Set([...items.tanks, ...items.pumps].map((item) => item.fuelId).filter(Boolean)),
  ] as string[]

  return (
    <div className="card dv-map-card">
      <div className="section-head">
        <div>
          <h2 className="section-title">{t('admin.devices.ov.mapTitle')}</h2>
          <div className="muted sm">{t('admin.devices.ov.mapSub')}</div>
        </div>
      </div>
      <div className="dv-map">
        {showTanks ? (
          <section className="dv-zone tanks" aria-label={t('admin.devices.ov.zoneTanks')}>
            <h3>{t('admin.devices.ov.zoneTanks')}</h3>
            {items.tanks.length === 0 ? (
              <p className="muted sm dv-zone-empty">{t('admin.devices.ov.zoneEmpty')}</p>
            ) : (
              <div className="dv-tiles">
                {[...items.tanks].sort(byFuel).map((tank) => (
                  <MapTile
                    key={tank.id}
                    item={tank}
                    color={fuelColor(tank.fuelId)}
                    sub={fuelName(tank.fuelId)}
                    onOpen={onOpen}
                  >
                    {tank.percent !== null ? (
                      <span
                        className="dv-level"
                        role="meter"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(tank.percent)}
                        aria-label={t('admin.devices.ov.level')}
                      >
                        <span style={{ width: `${Math.min(100, Math.max(0, tank.percent))}%` }} />
                        <b>{Math.round(tank.percent)}%</b>
                      </span>
                    ) : null}
                  </MapTile>
                ))}
              </div>
            )}
          </section>
        ) : null}

        {showPumps ? (
          <section className="dv-zone pumps" aria-label={t('admin.devices.ov.zonePumps')}>
            <h3>{t('admin.devices.ov.zonePumps')}</h3>
            {items.pumps.length === 0 ? (
              <p className="muted sm dv-zone-empty">{t('admin.devices.ov.zoneEmpty')}</p>
            ) : (
              <div className="dv-tiles island">
                {[...items.pumps].sort(byFuel).map((pump) => {
                  const cams = showCams ? pumpCams(pump.id) : []
                  return (
                    <MapTile
                      key={pump.id}
                      item={pump}
                      color={fuelColor(pump.fuelId)}
                      sub={fuelName(pump.fuelId)}
                      onOpen={onOpen}
                    >
                      {cams.length > 0 ? (
                        <span className="dv-cams">
                          {cams.map((camera) => (
                            <button
                              key={camera.id}
                              type="button"
                              className={`dv-cam h-${camera.health}`}
                              onClick={() => onOpen(camera)}
                              title={`${camera.name} — ${t(`admin.devices.ov.health.${camera.health}`)}`}
                            >
                              <Camera aria-hidden="true" />
                              <span>{camera.name}</span>
                            </button>
                          ))}
                        </span>
                      ) : null}
                    </MapTile>
                  )
                })}
              </div>
            )}
          </section>
        ) : null}

        {showCams && (gateCams.length > 0 || !showPumps) ? (
          <section className="dv-zone gates" aria-label={t('admin.devices.ov.zoneGates')}>
            <h3>{t('admin.devices.ov.zoneGates')}</h3>
            {gateCams.length === 0 ? (
              <p className="muted sm dv-zone-empty">{t('admin.devices.ov.zoneEmpty')}</p>
            ) : (
              <div className="dv-tiles">
                {gateCams.map((camera) => (
                  <MapTile
                    key={camera.id}
                    item={camera}
                    color={KIND_COLOR.cameras}
                    sub={camera.place ? t(`ai.cameras.places.${camera.place}`) : null}
                    onOpen={onOpen}
                  />
                ))}
              </div>
            )}
          </section>
        ) : null}

        {showTerminals ? (
          <section className="dv-zone kassa" aria-label={t('admin.devices.ov.zoneKassa')}>
            <h3>
              <Store aria-hidden="true" /> {t('admin.devices.ov.zoneKassa')}
            </h3>
            {items.terminals.length === 0 ? (
              <p className="muted sm dv-zone-empty">{t('admin.devices.ov.zoneEmpty')}</p>
            ) : (
              <div className="dv-tiles">
                {items.terminals.map((source) => (
                  <MapTile
                    key={source.id}
                    item={source}
                    color={KIND_COLOR.terminals}
                    onOpen={onOpen}
                  />
                ))}
              </div>
            )}
          </section>
        ) : null}
      </div>
      <div className="dv-legend">
        {usedFuels.map((id) => (
          <span key={id} style={{ '--k': fuelColor(id) } as CSSProperties} className="fuel">
            <i aria-hidden="true" /> {fuelName(id)}
          </span>
        ))}
        {(['online', 'stale', 'waiting', 'none'] as const).map((health) => (
          <span key={health} className={`h-${health}`}>
            <i className="dot" aria-hidden="true" /> {t(`admin.devices.ov.health.${health}`)}
          </span>
        ))}
      </div>
    </div>
  )
}

function Attention({
  shown,
  items,
  onOpen,
}: {
  shown: readonly DeviceKind[]
  items: Record<DeviceKind, DeviceItem[]>
  onOpen: (item: DeviceItem) => void
}) {
  const { t } = useTranslation()
  const list = attentionList(shown.flatMap((kind) => items[kind]))
  return (
    <div className="card dv-attn">
      <div className="section-head">
        <div>
          <h2 className="section-title">
            {t('admin.devices.ov.attnTitle')}
            {list.length > 0 ? <span className="badge badge-warn">{list.length}</span> : null}
          </h2>
          <div className="muted sm">{t('admin.devices.ov.attnSub')}</div>
        </div>
      </div>
      {list.length === 0 ? (
        <div className="dv-allgood">
          <CircleCheck aria-hidden="true" />
          <p>{t('admin.devices.ov.allGood')}</p>
        </div>
      ) : (
        <ul className="dv-attn-list">
          {list.slice(0, 12).map((item) => {
            const Icon = KIND_ICON[item.kind]
            return (
              <li key={`${item.kind}-${item.id}`}>
                <span className="dv-ico sm" style={{ '--k': KIND_COLOR[item.kind] } as CSSProperties}>
                  <Icon aria-hidden="true" />
                </span>
                <span className="dv-attn-text">
                  <strong>{item.name}</strong>
                  <span className="muted sm">
                    {t(`admin.devices.${item.kind}`)} · {t(`admin.devices.ov.why.${item.health}`)}
                  </span>
                  <HealthChip health={item.health} at={item.lastSeenAt} />
                </span>
                <button type="button" className="btn btn-sm" onClick={() => onOpen(item)}>
                  {item.health === 'none' ? (
                    <>
                      <KeyRound aria-hidden="true" />
                      {t('admin.devices.connect')}
                    </>
                  ) : (
                    t('admin.devices.ov.open')
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function Steps() {
  const { t } = useTranslation()
  return (
    <div className="card dv-steps">
      <h2 className="section-title">{t('admin.devices.ov.stepsTitle')}</h2>
      <ol>
        {([1, 2, 3, 4] as const).map((step) => (
          <li key={step}>
            <span className="dv-step-n" aria-hidden="true">
              {step}
            </span>
            <span>
              <strong>{t(`admin.devices.ov.step${step}`)}</strong>
              <span className="muted sm">{t(`admin.devices.ov.step${step}Body`)}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}

/** Admin → Qurilmalar → Umumiy ko'rinish */
export function DevicesOverview({
  allowed,
  onPick,
  onOpen,
}: {
  allowed: readonly DeviceKind[]
  /** Turning o'z bo'limiga o'tish */
  onPick: (kind: DeviceKind) => void
  /** Bitta qurilmani ochish (o'z bo'limida, sozlamasi bilan) */
  onOpen: (kind: DeviceKind, id: string) => void
}) {
  const { t } = useTranslation()
  const { items, shown, pending, failed, tankFuels } = useDeviceItems(allowed)
  if (pending) return <Skel height={360} />
  if (failed) return <div className="alert">{t(`errors.${toAppError(failed).code}`)}</div>

  const all = shown.flatMap((kind) => items[kind])
  const counts = countHealth(all)
  const attention = counts.stale + counts.waiting + counts.none
  const open = (item: DeviceItem) => onOpen(item.kind, item.id)
  const overall = counts.total === 0 ? 'idle' : attention === 0 ? 'ok' : 'warn'

  return (
    <div className="dv">
      <div className={cn('dv-health', overall)} role="status">
        {overall === 'ok' ? (
          <CircleCheck aria-hidden="true" />
        ) : overall === 'warn' ? (
          <TriangleAlert aria-hidden="true" />
        ) : (
          <PlugZap aria-hidden="true" />
        )}
        <div>
          <strong>
            {overall === 'idle'
              ? t('admin.devices.ov.overallIdle')
              : overall === 'ok'
                ? t('admin.devices.ov.overallOk', { count: counts.online })
                : t('admin.devices.ov.overallWarn', { count: attention })}
          </strong>
          <span className="muted sm">
            {t('admin.devices.ov.overallSub', {
              online: counts.online,
              total: counts.total - counts.off,
            })}
          </span>
        </div>
      </div>

      <KindCards shown={shown} items={items} onPick={onPick} />

      <div className="dv-split">
        <StationMap shown={shown} items={items} tankFuels={tankFuels} onOpen={open} />
        <Attention shown={shown} items={items} onOpen={open} />
      </div>

      <ConnectionFlow shown={shown} items={items} onPick={onPick} />
      <Steps />
    </div>
  )
}
