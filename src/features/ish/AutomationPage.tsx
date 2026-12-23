import {
  Bell,
  Bot,
  Camera,
  CircleCheck,
  CreditCard,
  Fuel,
  Gauge,
  Hand,
  LogIn,
  Moon,
  Timer,
  Truck,
  type LucideIcon,
} from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getNavItem, type NavKey } from '@/app/navigation'
import { ConfirmModal, Seg, Skel } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { canAccess } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useLanguage } from '@/i18n/useLanguage'
import { formatDateTime } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import './ish.css'
import { useModesPanel, useSetWorkMode } from './queries'
import { WORK_AREAS, type ModesPanel, type WorkArea, type WorkMode } from './types'

const AREA_ICON: Record<WorkArea, LucideIcon> = {
  pump_sales: Fuel,
  terminal: CreditCard,
  refills: Truck,
  shift_open: LogIn,
  shift_close: Timer,
  day_close: Moon,
}
/** Har bir ish qaysi qurilmaga tayanadi va qayerda ko'rinadi */
const AREA_DEVICE: Partial<Record<WorkArea, keyof ModesPanel['devices']>> = {
  pump_sales: 'pumps',
  terminal: 'terminals',
  refills: 'tanks',
  shift_open: 'cameras',
}
const AREA_LINK: Record<WorkArea, NavKey> = {
  pump_sales: 'kolonka',
  terminal: 'terminal',
  refills: 'qabul',
  shift_open: 'shifts',
  shift_close: 'shifts',
  day_close: 'kunlik',
}

/**
 * Avtomatika: har bir ishni "o'zi" yoki "qo'lda" qilib qo'yish. Avtomatikda baza
 * qurilmadan kelgan ma'lumotdan yozuv yaratadi (har 10 daqiqada tekshiriladi), qo'lda —
 * xodim kiritadi. Ikkalasida ham AI nazorat ishlaydi va natija bir xil hisobotlarga tushadi.
 */
export function AutomationPage() {
  const { t } = useTranslation()
  const panel = useModesPanel()
  return (
    <div className="view ish">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c1)' } as CSSProperties}>
          <div className="res-ico">
            <Bot aria-hidden="true" />
          </div>
          <div>
            <h1>{t('auto.title')}</h1>
            <p>{t('auto.sub')}</p>
          </div>
        </div>
      </div>
      {panel.isPending ? (
        <Skel height={420} />
      ) : panel.isError ? (
        <div className="alert warn" role="alert">
          {t(`errors.${toAppError(panel.error).code}`)}
        </div>
      ) : (
        <>
          <DevicesCard panel={panel.data} />
          {panel.data.canEdit ? null : <div className="alert info">{t('auto.readOnly')}</div>}
          <div className="ad-grid" style={{ marginBottom: 18 }}>
            {WORK_AREAS.map((area) => (
              <AreaCard key={area} area={area} panel={panel.data} />
            ))}
          </div>
          <ExtrasCard panel={panel.data} />
        </>
      )}
    </div>
  )
}

function DevicesCard({ panel }: { panel: ModesPanel }) {
  const { t } = useTranslation()
  const groups: { key: keyof ModesPanel['devices']; icon: LucideIcon }[] = [
    { key: 'pumps', icon: Fuel },
    { key: 'tanks', icon: Gauge },
    { key: 'terminals', icon: CreditCard },
    { key: 'cameras', icon: Camera },
  ]
  return (
    <div className="ad-grid mini-stats">
      {groups.map(({ key, icon: Icon }) => {
        const group = panel.devices[key]
        return (
          <div key={key} className="card">
            <div className="stat-label">
              <Icon aria-hidden="true" style={{ width: 14, height: 14, verticalAlign: -2 }} />{' '}
              {t(`auto.devices.${key}`)}
            </div>
            <div className="stat-value">
              {group.live}
              <small>/ {group.total}</small>
            </div>
            <div className="stat-sub">
              {group.total === 0
                ? t('auto.devices.none')
                : group.linked === 0
                  ? t('auto.devices.notLinked')
                  : t('auto.devices.state', { linked: group.linked, live: group.live })}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function AreaCard({ area, panel }: { area: WorkArea; panel: ModesPanel }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const profile = useCurrentProfile()
  const toast = useToast()
  const save = useSetWorkMode()
  const [confirm, setConfirm] = useState<WorkMode | null>(null)
  const state = panel.areas[area]
  const Icon = AREA_ICON[area]
  const deviceKey = AREA_DEVICE[area]
  const device = deviceKey ? panel.devices[deviceKey] : null
  const noDevice = device !== null && device.linked === 0
  const link = AREA_LINK[area]
  const mixed =
    area === 'refills' && state.auto !== undefined && state.total
      ? state.auto > 0 && state.auto < state.total
      : false

  const apply = (mode: WorkMode) =>
    save.mutate(
      { area, mode },
      {
        onSuccess: () => {
          setConfirm(null)
          toast(
            t(mode === 'auto' ? 'auto.turnedAuto' : 'auto.turnedManual', {
              area: t(`auto.area.${area}.title`),
            }),
          )
        },
        onError: (error) => {
          setConfirm(null)
          toast(t(`errors.${toAppError(error).code}`), true)
        },
      },
    )

  return (
    <section className="card ish-area" aria-labelledby={`area-${area}`}>
      <div
        className="res-ico"
        style={{ '--k': state.mode === 'auto' ? 'var(--c3)' : 'var(--c2)' } as CSSProperties}
      >
        <Icon aria-hidden="true" />
      </div>
      <div>
        <h3 id={`area-${area}`}>{t(`auto.area.${area}.title`)}</h3>
        <div className="muted sm">{t(`auto.area.${area}.about`)}</div>
        <ul>
          <li>
            <strong>{t('auto.mode.auto')}:</strong> {t(`auto.area.${area}.auto`)}
          </li>
          <li>
            <strong>{t('auto.mode.manual')}:</strong> {t(`auto.area.${area}.manual`)}
          </li>
        </ul>
        <div className="facts">
          <span className={state.mode === 'auto' ? 'badge badge-ok' : 'badge badge-info'}>
            {state.mode === 'auto' ? <Bot aria-hidden="true" /> : <Hand aria-hidden="true" />}
            {mixed
              ? t('auto.mixed', { auto: state.auto ?? 0, total: state.total ?? 0 })
              : t(`auto.mode.${state.mode}`)}
          </span>
          {state.mode === 'auto' && state.since ? (
            <span className="badge">
              {t('auto.since', { time: formatDateTime(new Date(state.since), language) })}
            </span>
          ) : null}
          {state.lastRunAt ? (
            <span className="badge">
              <CircleCheck aria-hidden="true" />
              {t('auto.lastRun', {
                time: formatDateTime(new Date(state.lastRunAt), language),
                count: state.lastCount,
              })}
            </span>
          ) : null}
          {state.mode === 'auto' && noDevice ? (
            <span className="badge badge-warn">{t('auto.noDevice')}</span>
          ) : null}
          {canAccess(profile, link) ? (
            <Link className="link-btn sm" to={getNavItem(link).path}>
              {t(`nav.${link}`)}
            </Link>
          ) : null}
        </div>
      </div>
      <div>
        <Seg
          label={t(`auto.area.${area}.title`)}
          value={state.mode}
          onChange={(mode) => {
            if (!panel.canEdit || mode === state.mode || save.isPending) return
            setConfirm(mode)
          }}
          options={[
            { value: 'manual', label: t('auto.mode.manual') },
            { value: 'auto', label: t('auto.mode.auto') },
          ]}
        />
      </div>
      <ConfirmModal
        open={confirm !== null}
        title={t(confirm === 'auto' ? 'auto.confirmAuto' : 'auto.confirmManual', {
          area: t(`auto.area.${area}.title`),
        })}
        body={
          confirm === 'auto'
            ? `${t(`auto.area.${area}.auto`)}${noDevice ? ` ${t('auto.noDeviceWarn')}` : ''}`
            : t(`auto.area.${area}.manual`)
        }
        confirmLabel={t(confirm === 'auto' ? 'auto.turnOn' : 'auto.turnOff')}
        pending={save.isPending}
        onClose={() => setConfirm(null)}
        onConfirm={() => confirm && apply(confirm)}
      />
    </section>
  )
}

/** Doim ishlaydigan avtomatika: AI nazorat va pul qoidalari */
function ExtrasCard({ panel }: { panel: ModesPanel }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const profile = useCurrentProfile()
  return (
    <section className="card">
      <div className="section-title">{t('auto.always.title')}</div>
      <ul className="ish-steps" style={{ marginTop: 10 }}>
        <li className="done">
          <Bot aria-hidden="true" />
          <span>
            {t('auto.always.ai', { count: panel.ai.alerts })}
            {panel.ai.lastSummary ? (
              <small className="muted">
                {' '}
                ·{' '}
                {t('auto.always.aiLast', {
                  time: formatDateTime(new Date(panel.ai.lastSummary), language),
                })}
              </small>
            ) : null}
          </span>
          {canAccess(profile, 'ai') ? (
            <Link className="btn btn-sm" to={getNavItem('ai').path}>
              {t('nav.ai')}
            </Link>
          ) : null}
        </li>
        <li className={panel.rules.auto > 0 ? 'done' : undefined}>
          <CircleCheck aria-hidden="true" />
          <span>
            {t('auto.always.rules', { auto: panel.rules.auto, total: panel.rules.total })}
          </span>
          {canAccess(profile, 'kirim') ? (
            <Link className="btn btn-sm" to={getNavItem('kirim').path}>
              {t('nav.kirim')}
            </Link>
          ) : null}
        </li>
        <li className="done">
          <Bell aria-hidden="true" />
          <span>{t('auto.always.notify')}</span>
        </li>
      </ul>
    </section>
  )
}
