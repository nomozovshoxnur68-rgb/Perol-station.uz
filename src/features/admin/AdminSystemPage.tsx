import {
  CircleCheck,
  CircleX,
  Clock,
  Database,
  FlaskConical,
  HardDrive,
  ShieldCheck,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'
import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/i18n/useLanguage'
import { formatDateTime, STATION_TIME_ZONE } from '@/lib/dates'
import { isDemoMode } from '@/lib/demo'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { getSupabaseClient } from '@/lib/supabase'
import { FileStoreCard } from './FileStoreCard'
import { Skel } from './kit'
import { useAdminOverview } from './queries'

type Level = 'ok' | 'warning' | 'error'

const LEVEL: Record<Level, { icon: LucideIcon; ico: string; badge: string }> = {
  ok: { icon: CircleCheck, ico: 'todo-ico ok', badge: 'badge badge-ok' },
  warning: { icon: TriangleAlert, ico: 'todo-ico warn', badge: 'badge badge-warn' },
  error: { icon: CircleX, ico: 'todo-ico bad', badge: 'badge badge-bad' },
}

function StatusRow({
  icon: Icon,
  title,
  value,
  level,
}: {
  icon: LucideIcon
  title: string
  value: string
  level: Level
}) {
  const { t } = useTranslation()
  const state = LEVEL[level]
  return (
    <div className="todo">
      <div className={state.ico}>
        <Icon aria-hidden="true" />
      </div>
      <div className="main">
        <strong>{title}</strong>
        <div className="muted sm">{value}</div>
      </div>
      <span className={state.badge}>
        <state.icon aria-hidden="true" />
        {t(`admin.system.levels.${level}`)}
      </span>
    </div>
  )
}

/** Tizim holati: baza ulanishi, migratsiyalar, vaqt mintaqasi va jadvallardagi yozuvlar */
export function AdminSystemPage() {
  const { t } = useTranslation()
  const language = useLanguage()
  const overview = useAdminOverview()
  const demo = import.meta.env.DEV && isDemoMode()
  const configured = getSupabaseClient() !== null
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const errorCode = overview.isError ? toAppError(overview.error).code : null

  const tables = overview.data
    ? Object.entries(overview.data.tables).sort((a, b) => b[1] - a[1])
    : []
  const max = Math.max(1, ...tables.map(([, count]) => count))

  return (
    <div className="view">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c3)' } as CSSProperties}>
          <div className="res-ico">
            <ShieldCheck aria-hidden="true" />
          </div>
          <div>
            <h1>{t('admin.pages.system')}</h1>
            <p>
              {overview.data?.lastChangeAt
                ? t('admin.lastChange', {
                    time: formatDateTime(new Date(overview.data.lastChangeAt), language),
                  })
                : t('admin.system.sub')}
            </p>
          </div>
        </div>
      </div>

      <div className="dash-row r-2">
        <div className="card">
          <div className="section-head">
            <h2 className="section-title">{t('admin.system.title')}</h2>
          </div>
          <StatusRow
            icon={Database}
            title={t('admin.system.database')}
            value={configured ? t('admin.system.connected') : t('admin.system.notConfigured')}
            level={configured ? 'ok' : 'error'}
          />
          <StatusRow
            icon={HardDrive}
            title={t('admin.system.migrations')}
            value={
              overview.isPending
                ? t('admin.system.checking')
                : errorCode === 'migrationMissing'
                  ? t('admin.system.migrationMissing')
                  : errorCode
                    ? t(`errors.${errorCode}`)
                    : t('admin.system.migrationsOk')
            }
            level={overview.isPending ? 'warning' : errorCode ? 'error' : 'ok'}
          />
          <StatusRow
            icon={Clock}
            title={t('admin.system.timeZone')}
            value={t('admin.system.timeZoneValue', {
              station: STATION_TIME_ZONE,
              browser: browserZone,
            })}
            level={browserZone === STATION_TIME_ZONE ? 'ok' : 'warning'}
          />
          <StatusRow
            icon={FlaskConical}
            title={t('admin.system.demo')}
            value={demo ? t('admin.system.demoOn') : t('admin.system.demoOff')}
            level={demo ? 'warning' : 'ok'}
          />
        </div>

        <FileStoreCard />

        <div className="card">
          <div className="section-head">
            <div>
              <h2 className="section-title">{t('admin.system.tables')}</h2>
              <div className="muted sm">{t('admin.system.tablesHint')}</div>
            </div>
          </div>
          {overview.isPending ? (
            <Skel height={240} />
          ) : tables.length === 0 ? (
            <div className="empty">{t('admin.system.noTables')}</div>
          ) : (
            <div className="hbars" style={{ '--k': 'var(--c1)' } as CSSProperties}>
              {tables.map(([table, count]) => (
                <div key={table}>
                  <div className="hbar-top">
                    <span>{t(`admin.tables.${table as 'profiles'}`, { defaultValue: table })}</span>
                    <b>{formatNumber(count)}</b>
                  </div>
                  <div className="hbar">
                    <i style={{ width: `${Math.max(1, (count / max) * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
