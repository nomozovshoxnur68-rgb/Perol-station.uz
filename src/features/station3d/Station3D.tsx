import {
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CirclePause,
  CirclePower,
  Fuel,
  Maximize2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useAdminPrefs } from '@/features/admin/prefs'
import type { PumpState, StationLive } from '@/features/ish/types'
import { useLanguage } from '@/i18n/useLanguage'
import { seriesColor } from '@/lib/chart-colors'
import { cn } from '@/lib/cn'
import { TANK_SHAPES, type TankShape } from '@/features/rezervuar/types'
import { formatNumber, formatUnit } from '@/lib/format'
import { useResolvedTheme } from '@/lib/theme'
import type { SceneStation, StationAnchor, StationScene } from './scene'
import './station3d.css'

/** Holat belgisi: rang bilan birga belgi va so'z (faqat rangga tayanmaymiz) */
const STATE_ICONS: Record<PumpState, LucideIcon> = {
  busy: Fuel,
  ready: CircleCheck,
  manual: CircleDashed,
  silent: CirclePause,
  fault: CircleAlert,
  off: CirclePower,
}

function useReducedMotion(): boolean {
  const prefs = useAdminPrefs()
  const system = useMemo(
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
    [],
  )
  return system || prefs.motion === 'reduced'
}

/**
 * Jonli zapravka — 3D ko'rinish. Kolonka yoki rezervuarni bossangiz (yoki yorlig'ini),
 * onSelect chaqiriladi. three.js faqat shu yerda va kerak bo'lganda yuklanadi;
 * 3D ishlamaydigan qurilmada oddiy sxema ko'rinadi.
 */
export function Station3D({
  live,
  title,
  selected,
  onSelect,
  height = 420,
}: {
  live: StationLive
  title: string
  /** Tanlangan kolonka — kamera unga yaqinlashadi */
  selected?: string | null
  onSelect?: (pick: { kind: 'pump' | 'tank'; id: string }) => void
  height?: number
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const dark = useResolvedTheme() === 'dark'
  const reduced = useReducedMotion()
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<StationScene | null>(null)
  const tags = useRef(new Map<string, HTMLButtonElement>())
  const drag = useRef<{ x: number; y: number; moved: number } | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')

  const fuelOf = useMemo(() => new Map(live.fuels.map((fuel) => [fuel.id, fuel])), [live.fuels])
  const fuelName = (id: string) => {
    const fuel = fuelOf.get(id)
    return fuel ? (language === 'ru' ? fuel.nameRu : fuel.nameUz) : ''
  }
  const volumeText = (id: string, volume: number) => {
    const fuel = fuelOf.get(id)
    return `${formatNumber(volume, 0)} ${fuel ? formatUnit(fuel.unit, language) : ''}`.trim()
  }

  const view: SceneStation = useMemo(() => {
    const nameOf = (id: string) => {
      const fuel = fuelOf.get(id)
      return fuel ? (language === 'ru' ? fuel.nameRu : fuel.nameUz) : ''
    }
    const price = (id: string) => {
      const fuel = fuelOf.get(id)
      return fuel?.price
        ? `${formatNumber(fuel.price)} ${t('common.currency')}/${formatUnit(fuel.unit, language)}`
        : ''
    }
    const shapeOf = (shape: string): TankShape =>
      TANK_SHAPES.find((item) => item === shape) ?? 'horizontal'
    return {
      title,
      shopSign: t('work.live.shop'),
      lcd: {
        amount: t('work.live.lcd.amount'),
        volume: t('work.live.lcd.volume'),
        price: t('work.live.lcd.price'),
      },
      pumps: live.pumps.map((pump) => {
        const fuel = fuelOf.get(pump.fuelId)
        return {
          id: pump.id,
          name: pump.name,
          color: seriesColor(fuel?.colorSlot ?? 1),
          state: pump.state,
          screen: [nameOf(pump.fuelId), price(pump.fuelId)].filter(Boolean).join(' · '),
          stateText: t(`work.live.state.${pump.state}`),
          tankId: pump.tankId,
          price: fuel?.price ?? null,
          unit: fuel ? formatUnit(fuel.unit, language) : '',
        }
      }),
      tanks: live.tanks.map((tank) => ({
        id: tank.id,
        name: tank.name,
        color: seriesColor(fuelOf.get(tank.fuelId)?.colorSlot ?? 1),
        percent: tank.percent,
        low: tank.low,
        cascade: tank.shape === 'cascade',
        under: tank.placement === 'under',
        shape: shapeOf(tank.shape),
        fuelId: tank.fuelId,
      })),
      prices: live.fuels
        .filter((fuel) => fuel.price)
        .map((fuel) => ({
          name: language === 'ru' ? fuel.nameRu : fuel.nameUz,
          price: price(fuel.id),
          color: seriesColor(fuel.colorSlot),
        })),
    }
  }, [live, title, language, t, fuelOf])
  const latest = useRef({ view, dark })

  useEffect(() => {
    latest.current = { view, dark }
    scene.current?.setStation(view, dark)
  }, [view, dark])

  useEffect(() => {
    scene.current?.focus(selected ?? null)
  }, [selected])

  useEffect(() => {
    const element = canvas.current
    const holder = box.current
    if (!element || !holder) return
    let cancelled = false
    const cleanups: (() => void)[] = []

    /** Yorliqlar modelga ergashadi, lekin ramkadan chiqib ketmaydi */
    const place = (points: StationAnchor[]) => {
      const width = holder.clientWidth
      const boxHeight = holder.clientHeight
      for (const point of points) {
        const tag = tags.current.get(`${point.kind}:${point.id}`)
        if (!tag) continue
        const halfW = tag.offsetWidth / 2 + 4
        const halfH = tag.offsetHeight / 2 + 4
        const x = Math.min(width - halfW, Math.max(halfW, point.x))
        const y = Math.min(boxHeight - halfH, Math.max(halfH, point.y))
        tag.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`
        tag.style.visibility = point.behind ? 'hidden' : 'visible'
      }
    }

    void import('./scene')
      .then((module) => {
        if (cancelled) return
        const created = new module.StationScene(element, { reduced, onAnchors: place })
        scene.current = created
        created.setStation(latest.current.view, latest.current.dark)
        const resize = () => created.resize(holder.clientWidth, holder.clientHeight)
        resize()
        const sizes = new ResizeObserver(resize)
        sizes.observe(holder)
        let inView = true
        const update = () => created.setVisible(inView && document.visibilityState === 'visible')
        const watcher = new IntersectionObserver(([entry]) => {
          inView = entry?.isIntersecting ?? true
          update()
        })
        watcher.observe(holder)
        document.addEventListener('visibilitychange', update)
        created.start()
        setState('ready')
        cleanups.push(
          () => sizes.disconnect(),
          () => watcher.disconnect(),
          () => document.removeEventListener('visibilitychange', update),
          () => created.dispose(),
        )
      })
      .catch(() => {
        if (!cancelled) setState('failed')
      })
    return () => {
      cancelled = true
      scene.current = null
      for (const cleanup of cleanups) cleanup()
    }
  }, [reduced])

  function down(event: PointerEvent<HTMLCanvasElement>) {
    drag.current = { x: event.clientX, y: event.clientY, moved: 0 }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function move(event: PointerEvent<HTMLCanvasElement>) {
    if (!drag.current) return
    const dx = event.clientX - drag.current.x
    const dy = event.clientY - drag.current.y
    scene.current?.rotate(dx, dy)
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      moved: drag.current.moved + Math.abs(dx) + Math.abs(dy),
    }
  }
  function up(event: PointerEvent<HTMLCanvasElement>) {
    const moved = drag.current?.moved ?? 0
    drag.current = null
    // Sichqoncha deyarli qimirlamagan bo'lsa — bu bosish: kolonka yoki rezervuar tanlanadi
    if (moved > 6 || !onSelect || !scene.current) return
    const rect = event.currentTarget.getBoundingClientRect()
    const pick = scene.current.pick(
      event.clientX - rect.left,
      event.clientY - rect.top,
      rect.width,
      rect.height,
    )
    if (pick) onSelect(pick)
  }
  function keys(event: KeyboardEvent<HTMLCanvasElement>) {
    const turn: Record<string, [number, number]> = {
      ArrowLeft: [-24, 0],
      ArrowRight: [24, 0],
      ArrowUp: [0, 20],
      ArrowDown: [0, -20],
    }
    const step = turn[event.key]
    if (step) scene.current?.rotate(...step)
    else if (event.key === '+' || event.key === '=') scene.current?.zoom(0.9)
    else if (event.key === '-') scene.current?.zoom(1.1)
    else return
    event.preventDefault()
  }

  const summary = t('work.live.summary', {
    pumps: live.pumps.length,
    busy: live.pumps.filter((pump) => pump.state === 'busy').length,
    fault: live.pumps.filter((pump) => pump.state === 'fault').length,
    tanks: live.tanks.length,
  })

  return (
    <div ref={box} className={cn('st3d', state)} style={{ height }}>
      {state === 'failed' ? (
        <StationScheme live={live} fuelName={fuelName} onSelect={onSelect} />
      ) : (
        <canvas
          ref={canvas}
          tabIndex={0}
          role="img"
          aria-label={summary}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => (drag.current = null)}
          onKeyDown={keys}
        />
      )}
      {state !== 'failed' ? (
        <div className="st3d-tags">
          {live.pumps.map((pump) => {
            const Icon = STATE_ICONS[pump.state]
            return (
              <button
                key={pump.id}
                ref={(element) => {
                  if (element) tags.current.set(`pump:${pump.id}`, element)
                  else tags.current.delete(`pump:${pump.id}`)
                }}
                type="button"
                className={cn('st3d-tag', pump.state, selected === pump.id && 'on')}
                aria-pressed={selected === pump.id}
                onClick={() => onSelect?.({ kind: 'pump', id: pump.id })}
              >
                <Icon aria-hidden="true" />
                <span>{pump.name}</span>
                <small className="st3d-state">{t(`work.live.state.${pump.state}`)}</small>
              </button>
            )
          })}
          {live.tanks.map((tank) => (
            <button
              key={tank.id}
              ref={(element) => {
                if (element) tags.current.set(`tank:${tank.id}`, element)
                else tags.current.delete(`tank:${tank.id}`)
              }}
              type="button"
              className={cn(
                'st3d-tag tank',
                tank.percent !== null && tank.percent < tank.low && 'low',
              )}
              onClick={() => onSelect?.({ kind: 'tank', id: tank.id })}
            >
              <span>{tank.name}</span>
              <small>
                {tank.percent === null
                  ? t('work.live.noLevel')
                  : [
                      `${formatNumber(tank.percent, 0)}%`,
                      tank.volume !== null ? volumeText(tank.fuelId, tank.volume) : null,
                      tank.percent < tank.low ? t('work.live.low') : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
              </small>
            </button>
          ))}
        </div>
      ) : null}
      {state !== 'failed' ? (
        <div className="st3d-tools">
          <button type="button" onClick={() => scene.current?.zoom(0.85)} title={t('tank.zoomIn')}>
            <ZoomIn aria-label={t('tank.zoomIn')} />
          </button>
          <button type="button" onClick={() => scene.current?.zoom(1.17)} title={t('tank.zoomOut')}>
            <ZoomOut aria-label={t('tank.zoomOut')} />
          </button>
          <button type="button" onClick={() => scene.current?.reset()} title={t('tank.resetView')}>
            <RotateCcw aria-label={t('tank.resetView')} />
          </button>
          <button
            type="button"
            title={t('tank.fullscreen')}
            onClick={() => {
              if (document.fullscreenElement) void document.exitFullscreen()
              else void box.current?.requestFullscreen?.().catch(() => undefined)
            }}
          >
            <Maximize2 aria-label={t('tank.fullscreen')} />
          </button>
        </div>
      ) : null}
      {state === 'ready' ? <p className="st3d-hint">{t('work.live.hint')}</p> : null}
    </div>
  )
}

/** 3D ishlamasa: kolonkalar va rezervuarlarning oddiy sxemasi */
function StationScheme({
  live,
  fuelName,
  onSelect,
}: {
  live: StationLive
  fuelName: (id: string) => string
  onSelect?: (pick: { kind: 'pump' | 'tank'; id: string }) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="st3d-flat">
      <div className="st3d-flat-row">
        {live.pumps.map((pump) => {
          const Icon = STATE_ICONS[pump.state]
          return (
            <button
              key={pump.id}
              type="button"
              className={cn('st3d-flat-pump', pump.state)}
              onClick={() => onSelect?.({ kind: 'pump', id: pump.id })}
            >
              <Icon aria-hidden="true" />
              <strong>{pump.name}</strong>
              <span>{fuelName(pump.fuelId)}</span>
              <small>{t(`work.live.state.${pump.state}`)}</small>
            </button>
          )
        })}
      </div>
      <div className="st3d-flat-row">
        {live.tanks.map((tank) => (
          <button
            key={tank.id}
            type="button"
            className="st3d-flat-tank"
            onClick={() => onSelect?.({ kind: 'tank', id: tank.id })}
          >
            <strong>{tank.name}</strong>
            <span className="bar" aria-hidden="true">
              <i style={{ width: `${Math.min(100, Math.max(0, tank.percent ?? 0))}%` }} />
            </span>
            <small>
              {tank.percent === null ? t('work.live.noLevel') : `${formatNumber(tank.percent, 0)}%`}
            </small>
          </button>
        ))}
      </div>
      <p className="muted sm">{t('tank.no3d')}</p>
    </div>
  )
}
