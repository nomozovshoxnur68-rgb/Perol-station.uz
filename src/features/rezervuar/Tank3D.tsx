import { Maximize2, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useAdminPrefs } from '@/features/admin/prefs'
import { useLanguage } from '@/i18n/useLanguage'
import { seriesColor } from '@/lib/chart-colors'
import { cn } from '@/lib/cn'
import { formatNumber, formatQuantity, formatUnit } from '@/lib/format'
import { useResolvedTheme } from '@/lib/theme'
import { levelFromFraction } from './geometry'
import type { AnchorKey, AnchorPoint, SceneTank, TankScene } from './scene'
import { TankScheme } from './TankScheme'
import type { CheckCode, CheckStatus, Tank, TankFuel, TankMetric } from './types'

/** 3D yorliq → qaysi tekshiruv rangini beradi */
const CHECK_OF: Partial<Record<AnchorKey, CheckCode>> = {
  volume: 'level',
  pressure: 'pressure',
  temperature: 'temperature',
  water: 'water',
}

interface Tag {
  key: AnchorKey
  name: string
  value: string
  status: CheckStatus
  metric: TankMetric
}

/** Harakatni kamaytirish: qurilma sozlamasi yoki panel sozlamasi */
function useReducedMotion(): boolean {
  const prefs = useAdminPrefs()
  const system = useMemo(
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
    [],
  )
  return system || prefs.motion === 'reduced'
}

/**
 * Rezervuarning 3D ko'rinishi: sichqoncha yoki barmoq bilan aylantiriladi, yorliqni bossa —
 * o'sha ko'rsatkichning grafigi ochiladi. three.js faqat shu yerda va kerak bo'lganda yuklanadi;
 * 3D ishlamaydigan qurilmada oddiy sxema ko'rinadi.
 */
export function Tank3D({
  tank,
  fuel,
  filling,
  metric,
  onMetric,
}: {
  tank: Tank
  fuel: TankFuel | undefined
  /** Hozir yoqilg'i quyilyapti (sensor aniqladi) */
  filling: boolean
  metric: TankMetric
  onMetric: (metric: TankMetric) => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const dark = useResolvedTheme() === 'dark'
  const reduced = useReducedMotion()
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<TankScene | null>(null)
  const tags = useRef(new Map<AnchorKey, HTMLButtonElement>())
  const drag = useRef<{ x: number; y: number } | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')

  const { state: now } = tank
  const color = seriesColor(fuel?.colorSlot ?? 1)
  const flow = filling ? 'in' : (now.ratePerHour ?? 0) > 0 ? 'out' : null
  const view: SceneTank = useMemo(() => {
    const height = (fraction: number) => levelFromFraction(tank.shape, fraction)
    return {
      shape: tank.shape,
      underground: tank.placement === 'under',
      lengthRatio: tank.lengthMm && tank.heightMm ? tank.lengthMm / tank.heightMm : null,
      widthRatio: tank.widthMm && tank.heightMm ? tank.widthMm / tank.heightMm : null,
      cylinders: tank.cylinders ?? 8,
      level: height((now.volume ?? 0) / tank.capacity),
      water: (now.water ?? 0) / (tank.heightMm ?? 2000),
      min: height(tank.minPercent / 100),
      max: height(tank.maxPercent / 100),
      pressure: now.pressure === null ? null : now.pressure / (tank.pressureMax ?? 20),
      pressureMin: (tank.pressureMin ?? 0) / (tank.pressureMax ?? 20),
      color,
      flow,
    }
  }, [tank, now, color, flow])
  const latest = useRef({ view, dark })

  useEffect(() => {
    latest.current = { view, dark }
    scene.current?.setTank(view, dark)
  }, [view, dark])

  useEffect(() => {
    const element = canvas.current
    const holder = box.current
    if (!element || !holder) return
    let cancelled = false
    const cleanups: (() => void)[] = []

    /** Yorliqlar modelga ergashadi, lekin ramkadan chiqib ketmaydi */
    const place = (points: AnchorPoint[]) => {
      const width = holder.clientWidth
      const height = holder.clientHeight
      for (const point of points) {
        const tag = tags.current.get(point.key)
        if (!tag) continue
        const halfW = tag.offsetWidth / 2 + 6
        const halfH = tag.offsetHeight / 2 + 6
        const x = Math.min(width - halfW, Math.max(halfW, point.x))
        const y = Math.min(height - halfH, Math.max(halfH, point.y))
        tag.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`
        tag.style.visibility = point.behind ? 'hidden' : 'visible'
      }
    }

    void import('./scene')
      .then((module) => {
        if (cancelled) return
        const created = new module.TankScene(element, { reduced, onAnchors: place })
        scene.current = created
        created.setTank(latest.current.view, latest.current.dark)
        const resize = () => created.resize(holder.clientWidth, holder.clientHeight)
        resize()
        const sizes = new ResizeObserver(resize)
        sizes.observe(holder)
        // Ekranda ko'rinmayotganda chizmaymiz — telefon batareyasi uchun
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
    drag.current = { x: event.clientX, y: event.clientY }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function move(event: PointerEvent<HTMLCanvasElement>) {
    if (!drag.current) return
    scene.current?.rotate(event.clientX - drag.current.x, event.clientY - drag.current.y)
    drag.current = { x: event.clientX, y: event.clientY }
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

  const statusOf = (key: AnchorKey): CheckStatus =>
    tank.checks.find((item) => item.code === CHECK_OF[key])?.status ?? 'unknown'
  const qty = (value: number) =>
    fuel ? formatQuantity(value, fuel.unit, language) : formatNumber(value)
  const list: Tag[] = [
    {
      key: 'volume',
      name: t('tank.metric.volume'),
      value:
        now.volume === null
          ? t('tank.notMeasured')
          : `${formatNumber(now.percent ?? 0, 1)}% · ${qty(now.volume)}`,
      status: statusOf('volume'),
      metric: 'volume',
    },
  ]
  if (now.pressure !== null) {
    list.push({
      key: 'pressure',
      name: t('tank.metric.pressure'),
      value: t('tank.bar', { value: formatNumber(now.pressure, 1) }),
      status: statusOf('pressure'),
      metric: 'pressure',
    })
  }
  if (now.temperature !== null) {
    list.push({
      key: 'temperature',
      name: t('tank.metric.temperature'),
      value: `${formatNumber(now.temperature, 1)} °C`,
      status: statusOf('temperature'),
      metric: 'temperature',
    })
  }
  if (now.water !== null && tank.shape !== 'cascade') {
    list.push({
      key: 'water',
      name: t('tank.metric.water'),
      value: `${formatNumber(now.water, 1)} ${t('tank.mm')}`,
      status: statusOf('water'),
      metric: 'water',
    })
  }
  if (flow) {
    // Sarf alohida grafikka ega emas — bosilsa, hajm grafigi ochiladi
    list.push({
      key: 'flow',
      name: t(filling ? 'tank.filling' : 'tank.flow'),
      value: filling
        ? '↑'
        : t('tank.perHour', {
            value: formatNumber(now.ratePerHour ?? 0),
            unit: fuel ? formatUnit(fuel.unit, language) : '',
          }),
      status: 'ok',
      metric: 'volume',
    })
  }
  const summary = t('tank.view3d', {
    name: tank.name,
    data: list.map((tag) => `${tag.name} ${tag.value}`).join(', '),
  })

  return (
    <div ref={box} className={cn('tk-3d', state)}>
      {state === 'failed' ? (
        <div className="tk-3d-flat">
          <TankScheme
            shape={tank.shape}
            level={view.level}
            water={view.water}
            min={view.min}
            max={view.max}
            color={color}
            label={summary}
          />
          <p className="muted sm">{t('tank.no3d')}</p>
        </div>
      ) : (
        <canvas
          ref={canvas}
          tabIndex={0}
          role="img"
          aria-label={summary}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          onKeyDown={keys}
        />
      )}
      <div className="tk-tags">
        {list.map((tag) => (
          <button
            key={tag.key}
            ref={(element) => {
              if (element) tags.current.set(tag.key, element)
              else tags.current.delete(tag.key)
            }}
            type="button"
            className={cn('tk-tag', tag.status, metric === tag.key && 'on')}
            aria-pressed={metric === tag.key}
            onClick={() => onMetric(tag.metric)}
          >
            <i aria-hidden="true" />
            <span>{tag.name}</span>
            <strong>{tag.value}</strong>
          </button>
        ))}
      </div>
      {state !== 'failed' ? (
        <div className="tk-3d-tools">
          <button type="button" onClick={() => scene.current?.zoom(0.87)} title={t('tank.zoomIn')}>
            <ZoomIn aria-label={t('tank.zoomIn')} />
          </button>
          <button type="button" onClick={() => scene.current?.zoom(1.15)} title={t('tank.zoomOut')}>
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
      {state === 'ready' ? <p className="tk-3d-hint">{t('tank.dragHint')}</p> : null}
    </div>
  )
}
