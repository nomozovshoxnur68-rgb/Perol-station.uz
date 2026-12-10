import { Download, LoaderCircle, Search, UserPlus, Users } from 'lucide-react'
import { useState, type CSSProperties, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { APP_ROLES, ASSIGNABLE_ROLES, type AppRole } from '@/features/auth/types'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useLanguage } from '@/i18n/useLanguage'
import { formatDateTime, toDateKey } from '@/lib/dates'
import { isDemoMode } from '@/lib/demo'
import { toAppError } from '@/lib/errors'
import { emptyToNull, validatePhone, validateRequired } from '@/lib/validation'
import { adminPath } from './admin-nav'
import { downloadCsv } from './csv'
import { CloseButton, Drawer, Skel, Switch, Tabs } from './kit'
import { initial, useToast } from './toast'
import {
  useAdminUsers,
  useAuditLogs,
  useUpdateUserAccess,
  useUpdateUserProfile,
  type AccessChange,
} from './queries'
import { useLookups } from './resources/lookups'
import { useStations } from './stations'
import type { AdminUser } from './types'
import { CreateUserModal, UserAccountBox, UserPermissionsBox } from './UserAccessBoxes'
import { UserBranchesBox } from './BranchStaffBoxes'

type Status = 'all' | 'active' | 'pending'
type Sort = 'newest' | 'oldest' | 'name'

const PAGE_SIZE = 25

function RoleBadge({ role }: { role: AppRole }) {
  const { t } = useTranslation()
  return (
    <span
      className={
        role === 'admin' ? 'badge badge-info' : role === 'owner' ? 'badge badge-own' : 'badge'
      }
    >
      {t(`roles.${role}`)}
    </span>
  )
}

function StatusBadge({ active }: { active: boolean }) {
  const { t } = useTranslation()
  return (
    <span className={active ? 'badge badge-ok' : 'badge badge-warn'}>
      {active ? t('settings.users.active') : t('settings.users.pending')}
    </span>
  )
}

/** O'ng tomondan ochiladigan foydalanuvchi oynasi (ielts-x.uz/admin bilan bir xil) */
function UserDrawer({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const me = useCurrentProfile()
  const toast = useToast()
  const access = useUpdateUserAccess()
  const profile = useUpdateUserProfile()
  const lookups = useLookups()
  const audit = useAuditLogs({ table: null, action: null, actorId: user.id, page: 0, pageSize: 6 })
  const [fullName, setFullName] = useState(user.fullName)
  const [phone, setPhone] = useState(user.phone ?? '')
  const [errors, setErrors] = useState<{ fullName?: string; phone?: string }>({})
  const isSelf = user.id === me.id
  const name = user.fullName || user.email || '—'
  const employee = lookups.data?.employees.find((item) => item.profile_id === user.id)

  function changeAccess(next: Omit<AccessChange, 'userId'>) {
    access.mutate(
      { userId: user.id, ...next },
      {
        onSuccess: () => toast(t('admin.users.accessSaved')),
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      },
    )
  }

  function saveProfile(event: FormEvent) {
    event.preventDefault()
    const nameError = validateRequired(fullName, 120)
    const phoneError = validatePhone(phone)
    setErrors({
      fullName: nameError ? t(`validation.${nameError}`) : undefined,
      phone: phoneError ? t(`validation.${phoneError}`) : undefined,
    })
    if (nameError || phoneError) return
    profile.mutate(
      { userId: user.id, fullName: fullName.trim(), phone: emptyToNull(phone) },
      {
        onSuccess: () => toast(t('admin.crud.updated')),
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      },
    )
  }

  return (
    <>
      <div className="drawer-head">
        <div className="avatar lg" aria-hidden="true">
          {initial(name)}
        </div>
        <div className="fill">
          <h2>{name}</h2>
          <div className="muted sm">{user.email ?? '—'}</div>
        </div>
        <CloseButton onClick={onClose} />
      </div>

      <div className="kv">
        <div>
          <small>{t('admin.users.columns.role')}</small>
          <b>{t(`roles.${user.role}`)}</b>
        </div>
        <div>
          <small>{t('admin.users.columns.status')}</small>
          <b>{user.isActive ? t('settings.users.active') : t('settings.users.pending')}</b>
        </div>
        <div>
          <small>{t('admin.users.columns.phone')}</small>
          <b>{user.phone ?? '—'}</b>
        </div>
        <div>
          <small>{t('admin.users.columns.joined')}</small>
          <b>{formatDateTime(new Date(user.createdAt), language)}</b>
        </div>
      </div>

      <div className="box">
        <h4>{t('admin.users.access')}</h4>
        {isSelf ? <div className="alert info">{t('admin.users.selfNote')}</div> : null}
        <div className="form-grid">
          <div>
            <label className="lbl" htmlFor="user-role">
              {t('admin.users.columns.role')}
            </label>
            <select
              id="user-role"
              className="field"
              value={user.role}
              disabled={isSelf || access.isPending}
              onChange={(event) => changeAccess({ role: event.target.value as AppRole })}
            >
              {(user.role === 'admin' ? APP_ROLES : ASSIGNABLE_ROLES).map((role) => (
                <option key={role} value={role}>
                  {t(`roles.${role}`)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <span className="lbl">{t('admin.users.columns.status')}</span>
            <div className="check" style={{ minHeight: 36 }}>
              <Switch
                checked={user.isActive}
                label={t('settings.users.activeFor', { name })}
                disabled={isSelf || access.isPending}
                onChange={(isActive) => changeAccess({ isActive })}
              />
              {access.isPending ? (
                <LoaderCircle
                  className="animate-spin"
                  width={15}
                  aria-label={t('settings.saving')}
                />
              ) : (
                <span>
                  {user.isActive ? t('admin.users.canSignIn') : t('admin.users.cannotSignIn')}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="hint">{t('admin.users.accessHint')}</div>
      </div>

      <UserBranchesBox key={user.id} user={user} />

      <UserPermissionsBox user={user} />

      <form className="box" onSubmit={saveProfile} noValidate>
        <h4>{t('admin.users.profile')}</h4>
        <div className="form-grid">
          <div>
            <label className="lbl" htmlFor="user-name">
              {t('admin.f.fullName')}
              <span className="req">*</span>
            </label>
            <input
              id="user-name"
              className="field"
              value={fullName}
              maxLength={120}
              aria-invalid={errors.fullName ? true : undefined}
              onChange={(event) => setFullName(event.target.value)}
            />
            {errors.fullName ? <div className="err">{errors.fullName}</div> : null}
          </div>
          <div>
            <label className="lbl" htmlFor="user-phone">
              {t('admin.f.phone')}
            </label>
            <input
              id="user-phone"
              className="field"
              type="tel"
              value={phone}
              maxLength={30}
              placeholder="+998 90 123 45 67"
              aria-invalid={errors.phone ? true : undefined}
              onChange={(event) => setPhone(event.target.value)}
            />
            {errors.phone ? <div className="err">{errors.phone}</div> : null}
          </div>
        </div>
        <div className="modal-actions" style={{ marginTop: 12 }}>
          <button type="submit" className="btn btn-primary btn-sm" disabled={profile.isPending}>
            {profile.isPending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : null}
            {t('common.save')}
          </button>
        </div>
      </form>

      <div className="box">
        <h4>{t('admin.users.linkedEmployee')}</h4>
        <div className="st-foot">
          <span className={employee ? '' : 'muted'}>
            {employee ? employee.full_name : t('admin.users.noEmployee')}
          </span>
          <Link className="btn btn-sm" to={adminPath('employees')}>
            {t('admin.users.manageEmployees')}
          </Link>
        </div>
      </div>

      <UserAccountBox user={user} isSelf={isSelf} onDeleted={onClose} />

      <div className="box">
        <h4>{t('admin.users.recent')}</h4>
        <div className="dash-list">
          {audit.isPending ? (
            <Skel height={60} />
          ) : (audit.data?.rows ?? []).length === 0 ? (
            <div className="muted sm">{t('admin.users.noRecent')}</div>
          ) : (
            audit.data?.rows.map((entry) => (
              <div key={entry.id} className="row">
                <span
                  className={
                    entry.action === 'insert'
                      ? 'badge badge-ok'
                      : entry.action === 'delete'
                        ? 'badge badge-bad'
                        : 'badge badge-info'
                  }
                >
                  {t(`admin.log.actions.${entry.action}`)}
                </span>
                <div className="main">
                  <strong>
                    {t(`admin.tables.${entry.table as 'profiles'}`, { defaultValue: entry.table })}
                  </strong>
                </div>
                <div className="meta">{formatDateTime(new Date(entry.occurredAt), language)}</div>
              </div>
            ))
          )}
        </div>
      </div>
    </>
  )
}

/** Foydalanuvchilar: jadval, qidiruv, filtrlar, CSV va o'ng tomondan ochiladigan tafsilot oynasi */
export function AdminUsersPage() {
  const { t } = useTranslation()
  const language = useLanguage()
  const me = useCurrentProfile()
  const query = useAdminUsers()
  const [searchParams, setSearchParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const [role, setRole] = useState<AppRole | ''>('')
  // '' — hamma zapravkalar, 'none' — hali biriktirilmaganlar
  const [station, setStation] = useState('')
  const stations = useStations()
  const stationName = (user: AdminUser) =>
    stations.data?.find((item) => item.id === user.stationId)?.name ?? null
  const [sort, setSort] = useState<Sort>('newest')
  const [page, setPage] = useState(0)
  const [creating, setCreating] = useState(false)
  const status: Status =
    (['active', 'pending'] as const).find((item) => item === searchParams.get('status')) ?? 'all'
  const openId = searchParams.get('open')
  const demo = import.meta.env.DEV && isDemoMode()

  function setParam(key: 'status' | 'open', value: string | null) {
    setSearchParams(
      (params) => {
        const next = new URLSearchParams(params)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )
  }

  const all = query.data ?? []
  const counts = {
    all: all.length,
    active: all.filter((user) => user.isActive).length,
    pending: all.filter((user) => !user.isActive).length,
  }
  const admins = all.filter((user) => user.isActive && user.role === 'admin').length
  const needle = search.trim().toLowerCase()
  const visible = all
    .filter((user) => status === 'all' || (status === 'active' ? user.isActive : !user.isActive))
    .filter((user) => !role || user.role === role)
    .filter(
      (user) =>
        !station ||
        (station === 'none'
          ? user.stationId === null && user.role !== 'admin'
          : user.stationId === station),
    )
    .filter(
      (user) =>
        !needle ||
        [user.fullName, user.email ?? '', user.phone ?? ''].some((field) =>
          field.toLowerCase().includes(needle),
        ),
    )
    .sort((a, b) =>
      sort === 'name'
        ? (a.fullName || a.email || '').localeCompare(b.fullName || b.email || '', language)
        : sort === 'oldest'
          ? a.createdAt.localeCompare(b.createdAt)
          : b.createdAt.localeCompare(a.createdAt),
    )
  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const rows = visible.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE)
  const opened = openId ? all.find((user) => user.id === openId) : undefined

  function exportCsv() {
    downloadCsv(
      `foydalanuvchilar_${toDateKey(new Date())}.csv`,
      visible.map((user) => ({
        [t('admin.users.columns.name')]: user.fullName,
        Email: user.email ?? '',
        [t('admin.users.columns.phone')]: user.phone ?? '',
        [t('admin.users.columns.role')]: t(`roles.${user.role}`),
        [t('admin.staff.station')]: stationName(user) ?? '',
        [t('admin.users.columns.status')]: user.isActive
          ? t('settings.users.active')
          : t('settings.users.pending'),
        [t('admin.users.columns.joined')]: user.createdAt.slice(0, 10),
      })),
    )
  }

  const stats = [
    { label: t('admin.users.statTotal'), value: counts.all },
    { label: t('settings.users.active'), value: counts.active },
    { label: t('admin.kpi.pending'), value: counts.pending },
    { label: t('admin.users.statAdmins'), value: admins },
  ]

  return (
    <div className="view">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c2)' } as CSSProperties}>
          <div className="res-ico">
            <Users aria-hidden="true" />
          </div>
          <div>
            <h1>{t('admin.users.title')}</h1>
            <p>{t('admin.users.sub')}</p>
          </div>
        </div>
        <div className="btn-row">
          <button type="button" className="btn" onClick={exportCsv} disabled={visible.length === 0}>
            <Download aria-hidden="true" />
            CSV
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            <UserPlus aria-hidden="true" />
            {t('settings.users.addTitle')}
          </button>
        </div>
      </div>

      {demo ? <div className="alert warn">{t('admin.users.demoNote')}</div> : null}

      <div className="ad-grid mini-stats">
        {stats.map((item) => (
          <div key={item.label} className="card">
            <div className="stat-label">{item.label}</div>
            <div className="stat-value">{query.data ? item.value : '—'}</div>
          </div>
        ))}
      </div>

      <div className="card">
        <Tabs<Status>
          label={t('admin.users.statusFilter')}
          value={status}
          onChange={(next) => {
            setPage(0)
            setParam('status', next === 'all' ? null : next)
          }}
          options={[
            { value: 'all', label: t('common.all'), count: counts.all },
            { value: 'active', label: t('settings.users.active'), count: counts.active },
            { value: 'pending', label: t('settings.users.pending'), count: counts.pending },
          ]}
        />
        <div className="toolbar">
          <input
            type="search"
            className="field wide"
            value={search}
            onChange={(event) => {
              setPage(0)
              setSearch(event.target.value)
            }}
            placeholder={t('admin.users.search')}
            aria-label={t('admin.users.search')}
          />
          <select
            className="field"
            aria-label={t('admin.users.roleFilter')}
            value={role}
            onChange={(event) => {
              setPage(0)
              setRole(event.target.value as AppRole | '')
            }}
          >
            <option value="">{t('admin.users.allRoles')}</option>
            {APP_ROLES.map((item) => (
              <option key={item} value={item}>
                {t(`roles.${item}`)}
              </option>
            ))}
          </select>
          <select
            className="field"
            aria-label={t('admin.users.stationFilter')}
            value={station}
            onChange={(event) => {
              setPage(0)
              setStation(event.target.value)
            }}
          >
            <option value="">{t('admin.users.allStations')}</option>
            {(stations.data ?? []).map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
            <option value="none">{t('admin.users.noStation')}</option>
          </select>
          <select
            className="field"
            aria-label={t('admin.users.sort')}
            value={sort}
            onChange={(event) => setSort(event.target.value as Sort)}
          >
            <option value="newest">{t('admin.users.sorts.newest')}</option>
            <option value="oldest">{t('admin.users.sorts.oldest')}</option>
            <option value="name">{t('admin.users.sorts.name')}</option>
          </select>
        </div>

        {query.isPending ? (
          <Skel height={220} />
        ) : query.isError ? (
          <div className="alert">
            {t(`errors.${toAppError(query.error).code}`)}{' '}
            <button type="button" className="link-btn" onClick={() => void query.refetch()}>
              {t('common.retry')}
            </button>
          </div>
        ) : visible.length === 0 ? (
          <div className="empty">
            <Search width={20} aria-hidden="true" />
            <div>{t('admin.users.empty')}</div>
          </div>
        ) : (
          <>
            <div className="table-wrap">
              <table className="tbl" style={{ minWidth: 880 }}>
                <thead>
                  <tr>
                    <th scope="col">{t('admin.users.columns.name')}</th>
                    <th scope="col">{t('admin.users.columns.phone')}</th>
                    <th scope="col">{t('admin.users.columns.role')}</th>
                    <th scope="col">{t('admin.staff.station')}</th>
                    <th scope="col">{t('admin.users.columns.status')}</th>
                    <th scope="col">{t('admin.users.columns.joined')}</th>
                    <th scope="col" className="right">
                      <span className="sr-only">{t('common.actions')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((user) => {
                    const name = user.fullName || user.email || '—'
                    return (
                      <tr key={user.id} className={user.isActive ? undefined : 'off'}>
                        <td>
                          <div className="cell-user">
                            <div className="avatar" aria-hidden="true">
                              {initial(name)}
                            </div>
                            <div>
                              <strong>
                                {name}
                                {user.id === me.id ? (
                                  <span className="badge badge-info" style={{ marginLeft: 6 }}>
                                    {t('settings.users.you')}
                                  </span>
                                ) : null}
                              </strong>
                              <span>{user.email ?? '—'}</span>
                            </div>
                          </div>
                        </td>
                        <td className="nowrap num">{user.phone ?? '—'}</td>
                        <td>
                          <RoleBadge role={user.role} />
                        </td>
                        <td>
                          {user.role === 'admin' ? (
                            <span className="muted">{t('common.all')}</span>
                          ) : (
                            (stationName(user) ??
                            (stations.data ? (
                              <span className="badge badge-warn">{t('admin.users.noStation')}</span>
                            ) : (
                              '—'
                            )))
                          )}
                        </td>
                        <td>
                          <StatusBadge active={user.isActive} />
                        </td>
                        <td className="nowrap muted">
                          {formatDateTime(new Date(user.createdAt), language)}
                        </td>
                        <td className="right">
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setParam('open', user.id)}
                            aria-label={`${t('admin.users.open')}: ${name}`}
                          >
                            {t('admin.users.open')}
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <div className="pager">
              <span className="muted sm">
                {t('common.pageRange', {
                  from: current * PAGE_SIZE + 1,
                  to: current * PAGE_SIZE + rows.length,
                  total: visible.length,
                })}
              </span>
              {pages > 1 ? (
                <div className="btn-row">
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={current === 0}
                    onClick={() => setPage(current - 1)}
                  >
                    {t('common.previousPage')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={current >= pages - 1}
                    onClick={() => setPage(current + 1)}
                  >
                    {t('common.nextPage')}
                  </button>
                </div>
              ) : null}
            </div>
          </>
        )}
      </div>

      <Drawer
        open={Boolean(opened)}
        onClose={() => setParam('open', null)}
        label={opened ? opened.fullName || opened.email || '' : ''}
      >
        {opened ? (
          <UserDrawer key={opened.id} user={opened} onClose={() => setParam('open', null)} />
        ) : null}
      </Drawer>

      <CreateUserModal
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(userId) => {
          setCreating(false)
          if (userId) setParam('open', userId)
        }}
      />
    </div>
  )
}
