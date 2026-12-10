import { History } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { useCurrentStationId } from '@/components/layout/branch'
import { useLanguage } from '@/i18n/useLanguage'
import { formatDateTime } from '@/lib/dates'
import { isDemoMode } from '@/lib/demo'
import { toAppError } from '@/lib/errors'
import { actorName } from './audit'
import { Modal, Skel, Tabs } from './kit'
import { initial } from './toast'
import { useAdminUsers, useAuditLogs } from './queries'
import { AUDIT_TABLES, type AuditAction, type AuditEntry, type AuditFilters } from './types'

const PAGE_SIZE = 25
const ACTIONS: readonly AuditAction[] = ['insert', 'update', 'delete']
const ACTION_BADGE: Record<AuditAction, string> = {
  insert: 'badge badge-ok',
  update: 'badge badge-info',
  delete: 'badge badge-bad',
}

/** Xizmat ustunlari — farqda ko'rsatilmaydi */
const HIDDEN_KEYS = new Set(['id', 'created_at', 'updated_at', 'created_by'])

function show(value: unknown): string {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

/** O'zgarish tafsiloti: nima edi → nima bo'ldi */
export function AuditDiff({ entry }: { entry: AuditEntry }) {
  const { t } = useTranslation()
  const before = entry.oldData ?? {}
  const after = entry.newData ?? {}
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((key) => !HIDDEN_KEYS.has(key))
    .filter((key) => entry.action !== 'update' || show(before[key]) !== show(after[key]))
    .sort()

  if (keys.length === 0) return <p className="muted">{t('admin.log.noDetails')}</p>

  return (
    <dl className="diff">
      {keys.map((key) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>
            {entry.action === 'update' ? (
              <>
                <del>{show(before[key])}</del>
                <span className="arrow" aria-hidden="true">
                  →
                </span>
                <span className="sr-only">{t('admin.log.changedTo')}</span>
                <ins>{show(after[key])}</ins>
              </>
            ) : (
              show(entry.action === 'delete' ? before[key] : after[key])
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}

/** Faollik jurnali: kim, qachon, qaysi jadvalda nimani o'zgartirdi */
export function AdminActivityPage() {
  const { t } = useTranslation()
  const language = useLanguage()
  const [filters, setFilters] = useState<AuditFilters>({
    table: null,
    action: null,
    actorId: null,
    page: 0,
    pageSize: PAGE_SIZE,
  })
  const [opened, setOpened] = useState<AuditEntry | null>(null)
  const query = useAuditLogs({ ...filters, stationId: useCurrentStationId() })
  const users = useAdminUsers()
  const demo = import.meta.env.DEV && isDemoMode()

  const total = query.data?.total ?? 0
  const from = total === 0 ? 0 : filters.page * PAGE_SIZE + 1
  const to = Math.min(total, (filters.page + 1) * PAGE_SIZE)
  const lastPage = Math.max(0, Math.ceil(total / PAGE_SIZE) - 1)
  const update = (next: Partial<AuditFilters>) =>
    setFilters((current) => ({ ...current, ...next, page: 0 }))
  const tableName = (table: string) =>
    t(`admin.tables.${table as 'profiles'}`, { defaultValue: table })

  return (
    <div className="view">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c4)' } as CSSProperties}>
          <div className="res-ico">
            <History aria-hidden="true" />
          </div>
          <div>
            <h1>{t('admin.pages.activity')}</h1>
            <p>{t('admin.log.subtitle')}</p>
          </div>
        </div>
      </div>

      {demo ? <div className="alert warn">{t('admin.crud.demoNote')}</div> : null}

      <div className="card">
        <Tabs<AuditAction | 'all'>
          label={t('admin.log.actionFilter')}
          value={filters.action ?? 'all'}
          onChange={(value) => update({ action: value === 'all' ? null : value })}
          options={[
            { value: 'all', label: t('admin.log.allActions') },
            ...ACTIONS.map((action) => ({
              value: action,
              label: t(`admin.log.actions.${action}`),
            })),
          ]}
        />
        <div className="toolbar">
          <select
            className="field"
            aria-label={t('admin.log.tableFilter')}
            value={filters.table ?? ''}
            onChange={(event) => update({ table: event.target.value || null })}
          >
            <option value="">{t('admin.log.allTables')}</option>
            {AUDIT_TABLES.map((table) => (
              <option key={table} value={table}>
                {t(`admin.tables.${table}`)}
              </option>
            ))}
          </select>
          <select
            className="field"
            aria-label={t('admin.log.userFilter')}
            value={filters.actorId ?? ''}
            onChange={(event) => update({ actorId: event.target.value || null })}
          >
            <option value="">{t('admin.log.allUsers')}</option>
            {(users.data ?? []).map((user) => (
              <option key={user.id} value={user.id}>
                {user.fullName || user.email}
              </option>
            ))}
          </select>
        </div>

        {query.isPending ? (
          <Skel height={260} />
        ) : query.isError ? (
          <div className="alert">
            {t(`errors.${toAppError(query.error).code}`)}{' '}
            <button type="button" className="link-btn" onClick={() => void query.refetch()}>
              {t('common.retry')}
            </button>
          </div>
        ) : query.data.rows.length === 0 ? (
          <div className="empty">
            <strong>{t('admin.log.empty')}</strong>
            <div className="sm">{t('admin.log.emptyHint')}</div>
          </div>
        ) : (
          <div className="table-wrap" style={{ opacity: query.isPlaceholderData ? 0.6 : 1 }}>
            <table className="tbl" style={{ minWidth: 720 }}>
              <thead>
                <tr>
                  <th scope="col">{t('admin.log.columns.when')}</th>
                  <th scope="col">{t('admin.log.columns.who')}</th>
                  <th scope="col">{t('admin.log.columns.action')}</th>
                  <th scope="col">{t('admin.log.columns.table')}</th>
                  <th scope="col" className="right">
                    {t('admin.log.columns.details')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {query.data.rows.map((entry) => {
                  const who = actorName(entry.actorId, users.data, t)
                  return (
                    <tr key={entry.id}>
                      <td className="nowrap muted num">
                        {formatDateTime(new Date(entry.occurredAt), language)}
                      </td>
                      <td>
                        <div className="cell-user">
                          <div className="avatar" aria-hidden="true">
                            {initial(who)}
                          </div>
                          <div>
                            <strong>{who}</strong>
                            <span>
                              {entry.actorRole
                                ? t(`roles.${entry.actorRole}`)
                                : t('admin.log.system')}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={ACTION_BADGE[entry.action]}>
                          {t(`admin.log.actions.${entry.action}`)}
                        </span>
                      </td>
                      <td>
                        {tableName(entry.table)}
                        {entry.recordId ? (
                          <span className="muted sm"> #{entry.recordId.slice(0, 8)}</span>
                        ) : null}
                      </td>
                      <td className="right">
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setOpened(entry)}
                        >
                          {t('admin.log.show')}
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {total > 0 ? (
          <nav className="pager" aria-label={t('common.pagination')}>
            <span className="muted sm num">{t('common.pageRange', { from, to, total })}</span>
            <div className="btn-row">
              <button
                type="button"
                className="btn btn-sm"
                disabled={filters.page === 0}
                onClick={() => setFilters((current) => ({ ...current, page: current.page - 1 }))}
              >
                {t('common.previousPage')}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={filters.page >= lastPage}
                onClick={() => setFilters((current) => ({ ...current, page: current.page + 1 }))}
              >
                {t('common.nextPage')}
              </button>
            </div>
          </nav>
        ) : null}
      </div>

      <Modal
        open={opened !== null}
        onClose={() => setOpened(null)}
        wide
        title={
          opened ? `${t(`admin.log.actions.${opened.action}`)} · ${tableName(opened.table)}` : ''
        }
        sub={
          opened
            ? `${actorName(opened.actorId, users.data, t)} · ${formatDateTime(new Date(opened.occurredAt), language)}`
            : undefined
        }
        footer={
          <button type="button" className="btn" onClick={() => setOpened(null)} data-autofocus>
            {t('common.close')}
          </button>
        }
      >
        {opened ? <AuditDiff entry={opened} /> : null}
      </Modal>
    </div>
  )
}
