import {
  ArrowRight,
  Banknote,
  Cake,
  Contact,
  Download,
  FileWarning,
  KeyRound,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  UserRound,
} from 'lucide-react'
import { useMemo, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { CloseButton, ConfirmModal, Drawer, Seg, Skel, Tabs } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { monthStartKey, toDateKey } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/cn'
import { useNow } from '@/lib/useNow'
import { Avatar } from './Avatar'
import { ageOn, employeeWarnings, formatPhone, spanBetween, type EmployeeWarning } from './calc'
import { EmployeeForm } from './EmployeeForm'
import './jamoa.css'
import { MonthNav, PayrollTab, PaySheet } from './Payroll'
import { useDeleteEmployee, useEmployees, usePayroll, useShiftBoard, useTabel } from './queries'
import { ShiftLine } from './ShiftLine'
import { useDateText, usePositionText, useSpanText } from './texts'
import { POSITIONS, type Employee, type Position, type Shift, type TabelTotals } from './types'

type Tab = 'people' | 'pay'
type DrawerTab = 'info' | 'pay' | 'shifts'

const phoneHref = (phone: string) => `tel:${phone.replace(/[^+\d]/g, '')}`

function useWarningText() {
  const { t } = useTranslation()
  return (warning: EmployeeWarning): string => {
    switch (warning.code) {
      case 'docMissing':
      case 'phoneMissing':
        return t(`team.warning.${warning.code}`)
      case 'birthday':
        return warning.days === 0
          ? t('team.warning.birthdayToday')
          : t('team.warning.birthday', { n: warning.days })
      default:
        return t(`team.warning.${warning.code}`, { n: warning.days })
    }
  }
}

function Warnings({ list }: { list: readonly EmployeeWarning[] }) {
  const text = useWarningText()
  return (
    <span className="jm-warnings">
      {list.map((warning) => (
        <span
          key={warning.code}
          className={cn('badge', warning.code === 'birthday' ? 'badge-info' : 'badge-warn')}
        >
          {warning.code === 'birthday' ? (
            <Cake aria-hidden="true" />
          ) : (
            <FileWarning aria-hidden="true" />
          )}
          {text(warning)}
        </span>
      ))}
    </span>
  )
}

function PersonCard({
  employee,
  shift,
  month,
  today,
  seesDocs,
  onOpen,
}: {
  employee: Employee
  shift: Shift | undefined
  /** Shu oydagi davomat (tabeldan) */
  month: TabelTotals | undefined
  today: string
  seesDocs: boolean
  onOpen: () => void
}) {
  const { t } = useTranslation()
  const spanText = useSpanText()
  const positionText = usePositionText()
  const facts = [
    employee.personal?.birthDate
      ? t('team.age', { n: ageOn(employee.personal.birthDate, today) })
      : null,
    employee.hiredOn && employee.hiredOn <= today
      ? t('team.worksShort', {
          span: spanText(spanBetween(employee.hiredOn, employee.leftOn ?? today)),
        })
      : null,
  ].filter(Boolean)
  return (
    <article className={cn('card jm-card', !employee.isActive && 'off')}>
      <button type="button" className="jm-card-main" onClick={onOpen}>
        <Avatar employeeId={employee.id} name={employee.fullName} size="lg" />
        <span>
          <strong>{employee.fullName}</strong>
          <span className="muted">{positionText(employee)}</span>
          <span className="muted sm">{facts.join(' · ') || '—'}</span>
        </span>
      </button>
      {month && month.days + month.absent > 0 ? (
        <ul className="jm-card-month" aria-label={t('team.monthAtt')}>
          <li>
            <b className="num">{formatNumber(month.days)}</b>
            <small>{t('team.att.monthDays')}</small>
          </li>
          <li>
            <b className="num">{formatNumber(month.hours, 0)}</b>
            <small>{t('team.att.monthHours')}</small>
          </li>
          <li className={month.late > 0 ? 'warn' : undefined}>
            <b className="num">{formatNumber(month.late)}</b>
            <small>{t('team.att.monthLate')}</small>
          </li>
          <li className={month.absent > 0 ? 'bad' : undefined}>
            <b className="num">{formatNumber(month.absent)}</b>
            <small>{t('team.att.monthAbsent')}</small>
          </li>
        </ul>
      ) : null}
      <div className="jm-card-foot">
        {!employee.isActive ? (
          <span className="badge">{t('team.left')}</span>
        ) : shift?.state === 'now' ? (
          <span className="badge badge-ok">
            {t('team.onDuty', { post: t(`team.post.${shift.post}`) })}
          </span>
        ) : shift?.state === 'late' ? (
          <span className="badge badge-bad">{t('team.state.late')}</span>
        ) : (
          <span className="badge">{t('team.offDuty')}</span>
        )}
        {employee.phone ? (
          <a
            className="btn btn-sm btn-icon"
            href={phoneHref(employee.phone)}
            aria-label={`${t('team.call')}: ${employee.fullName}`}
            title={formatPhone(employee.phone)}
          >
            <Phone aria-hidden="true" />
          </a>
        ) : null}
      </div>
      <Warnings list={employeeWarnings(employee, today, seesDocs)} />
    </article>
  )
}

function Info({ employee, today }: { employee: Employee; today: string }) {
  const { t } = useTranslation()
  const dateText = useDateText()
  const spanText = useSpanText()
  const { personal } = employee
  const rows: [string, string | null][] = [
    [t('team.form.phone'), employee.phone && formatPhone(employee.phone)],
    [
      t('team.form.hiredOn'),
      employee.hiredOn &&
        `${dateText(employee.hiredOn)} · ${spanText(spanBetween(employee.hiredOn, employee.leftOn ?? today))}`,
    ],
    ...(employee.leftOn
      ? [[t('team.form.leftOn'), dateText(employee.leftOn)] as [string, string]]
      : []),
    ...(personal
      ? ([
          [
            t('team.form.birthDate'),
            personal.birthDate &&
              `${dateText(personal.birthDate)} · ${t('team.age', { n: ageOn(personal.birthDate, today) })}`,
          ],
          [t(`team.doc.${personal.docType}`), personal.docNumber],
          [t('team.form.pinfl'), personal.pinfl],
          [t('team.form.docIssuedOn'), personal.docIssuedOn && dateText(personal.docIssuedOn)],
          [t('team.form.docExpiresOn'), personal.docExpiresOn && dateText(personal.docExpiresOn)],
          [t('team.form.docIssuedBy'), personal.docIssuedBy],
          [t('team.form.address'), personal.address],
          [
            t('team.form.emergencyName'),
            [personal.emergencyName, personal.emergencyPhone].filter(Boolean).join(' · ') || null,
          ],
        ] as [string, string | null][])
      : []),
    [
      t('team.form.account'),
      employee.profileId ? t('team.form.accountLinked') : t('team.form.accountNone'),
    ],
    [
      t('team.form.notice'),
      employee.cameraNoticeOn ? dateText(employee.cameraNoticeOn) : t('team.noticeNo'),
    ],
    [t('team.form.notes'), employee.notes],
  ]
  return (
    <dl className="jm-facts">
      {rows.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value || '—'}</dd>
        </div>
      ))}
    </dl>
  )
}

function EmployeeDrawer({
  employee,
  today,
  tab,
  month,
  onTab,
  onMonth,
  onEdit,
  onDelete,
  onClose,
}: {
  employee: Employee
  today: string
  tab: DrawerTab
  month: string
  onTab: (tab: DrawerTab) => void
  onMonth: (month: string) => void
  onEdit: (() => void) | null
  onDelete: (() => void) | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const positionText = usePositionText()
  const mine = employee.profileId === profile.id
  const seesPay = can(profile, 'payroll', 'view') || mine
  const seesShifts = can(profile, 'shifts', 'view') || mine
  const payroll = usePayroll(month, tab === 'pay' && seesPay)
  // Tanlangan oyning smenalari
  const monthEnd = useMemo(() => {
    const [year = 2026, index = 1] = month.split('-').map(Number)
    return `${month.slice(0, 8)}${String(new Date(Date.UTC(year, index, 0)).getUTCDate()).padStart(2, '0')}`
  }, [month])
  const board = useShiftBoard(month, monthEnd, tab === 'shifts' && seesShifts)
  const shifts = (board.data?.shifts ?? []).filter((shift) => shift.employeeId === employee.id)
  const row = payroll.data?.rows.find((item) => item.employeeId === employee.id)

  return (
    <Drawer open onClose={onClose} label={employee.fullName}>
      <div className="drawer-head">
        <Avatar employeeId={employee.id} name={employee.fullName} size="lg" />
        <div className="fill">
          <h2>{employee.fullName}</h2>
          <div className="muted sm">{positionText(employee)}</div>
        </div>
        <CloseButton onClick={onClose} />
      </div>
      {onEdit || onDelete || employee.phone ? (
        <div className="btn-row jm-drawer-actions">
          {employee.phone ? (
            <a className="btn btn-sm" href={phoneHref(employee.phone)}>
              <Phone aria-hidden="true" />
              {t('team.call')}
            </a>
          ) : null}
          {onEdit ? (
            <button type="button" className="btn btn-sm" onClick={onEdit}>
              <Pencil aria-hidden="true" />
              {t('common.edit')}
            </button>
          ) : null}
          {onDelete ? (
            <button type="button" className="btn btn-sm btn-danger" onClick={onDelete}>
              <Trash2 aria-hidden="true" />
              {t('common.delete')}
            </button>
          ) : null}
        </div>
      ) : null}
      {seesPay || seesShifts ? (
        <Tabs<DrawerTab>
          label={employee.fullName}
          value={tab}
          onChange={onTab}
          options={[
            { value: 'info', label: t('team.drawer.info') },
            ...(seesPay ? [{ value: 'pay' as const, label: t('team.drawer.pay') }] : []),
            ...(seesShifts ? [{ value: 'shifts' as const, label: t('team.drawer.shifts') }] : []),
          ]}
        />
      ) : null}
      {tab === 'info' ? (
        <Info employee={employee} today={today} />
      ) : (
        <>
          <MonthNav month={month} onChange={onMonth} />
          {tab === 'pay' ? (
            payroll.isPending ? (
              <Skel height={260} />
            ) : row ? (
              <>
                <PaySheet key={month} row={row} month={month} />
                {can(profile, 'payroll', 'view') ? (
                  <Link
                    className="btn btn-sm jm-more"
                    to={`/oylik?employee=${employee.id}&month=${month}`}
                  >
                    {t('team.pay.openPanel')}
                    <ArrowRight aria-hidden="true" />
                  </Link>
                ) : null}
              </>
            ) : (
              <p className="muted">{t('team.pay.mineEmpty')}</p>
            )
          ) : board.isPending ? (
            <Skel height={260} />
          ) : shifts.length === 0 ? (
            <p className="muted">{t('team.drawer.noShifts')}</p>
          ) : (
            <ul className="jm-lines">
              {shifts.map((shift) => (
                <ShiftLine key={shift.id} shift={shift} showDate />
              ))}
            </ul>
          )}
        </>
      )}
    </Drawer>
  )
}

/** Xodimlar: kartalar, hujjatlar, oylik. Admin, rahbar va kassir panelida bitta sahifa */
export function EmployeesPage({ admin = false }: { admin?: boolean }) {
  const { t } = useTranslation()
  const toast = useToast()
  const profile = useCurrentProfile()
  const now = useNow()
  const today = toDateKey(now)
  const positionText = usePositionText()
  const employees = useEmployees()
  const seesShifts = can(profile, 'shifts', 'view')
  const board = useShiftBoard(today, today, seesShifts)
  // Kartalarda shu oyning davomati: necha kun, soat, kechikish
  const tabel = useTabel(monthStartKey(now), seesShifts)
  const monthOf = new Map((tabel.data?.rows ?? []).map((row) => [row.employeeId, row.totals]))
  const remove = useDeleteEmployee()
  // Oylik ruxsati borlar uchun oyliklar alohida "Oylik" sahifasida; qolganlar — o'zinikini shu yerda
  const seesPayroll = can(profile, 'payroll', 'view')
  const [tab, setTab] = useState<Tab>('people')
  const [search, setSearch] = useState('')
  const [position, setPosition] = useState<Position | 'all'>('all')
  const [show, setShow] = useState<'active' | 'left'>('active')
  const [form, setForm] = useState<{ employee: Employee | null } | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('info')
  const [month, setMonth] = useState(() => monthStartKey(now))
  const [deleting, setDeleting] = useState<Employee | null>(null)

  const list = employees.data ?? []
  const active = list.filter((employee) => employee.isActive)
  const seesDocs = can(profile, 'employees', 'edit') || can(profile, 'payroll', 'view')
  const canEdit = can(profile, 'employees', 'edit')
  const shiftOf = new Map<string, Shift>()
  for (const shift of board.data?.shifts ?? []) {
    if (shift.state === 'now' || (shift.state === 'late' && !shiftOf.has(shift.employeeId))) {
      shiftOf.set(shift.employeeId, shift)
    }
  }
  const query = search.trim().toLowerCase()
  const shown = list.filter(
    (employee) =>
      employee.isActive === (show === 'active') &&
      (position === 'all' || employee.position === position) &&
      (!query ||
        `${employee.fullName} ${employee.jobTitle ?? ''} ${employee.phone ?? ''} ${(employee.phone ?? '').replace(/\D/g, '')}`
          .toLowerCase()
          .includes(query)),
  )
  const opened = list.find((employee) => employee.id === openId)
  const docIssues = seesDocs
    ? active.filter((employee) =>
        employeeWarnings(employee, today, true).some((item) => item.code.startsWith('doc')),
      ).length
    : 0

  function open(id: string, next: DrawerTab = 'info', at?: string) {
    setOpenId(id)
    setDrawerTab(next)
    if (at) setMonth(at)
  }

  async function exportExcel() {
    try {
      const { exportXlsx } = await import('@/lib/xlsx')
      await exportXlsx(`xodimlar_${today}.xlsx`, [
        {
          name: t('nav.employees'),
          columns: [
            { header: t('team.col.employee'), width: 30 },
            { header: t('team.form.position'), width: 20 },
            { header: t('team.form.phone'), width: 20 },
            { header: t('team.form.hiredOn'), width: 14 },
            ...(seesDocs
              ? [
                  { header: t('team.form.birthDate'), width: 14 },
                  { header: t('team.form.docNumber'), width: 16 },
                  { header: t('team.form.docExpiresOn'), width: 16 },
                  { header: t('team.form.pinfl'), width: 18 },
                  { header: t('team.form.address'), width: 36 },
                ]
              : []),
          ],
          rows: shown.map((employee) => [
            employee.fullName,
            positionText(employee),
            employee.phone,
            employee.hiredOn,
            ...(seesDocs
              ? [
                  employee.personal?.birthDate ?? null,
                  employee.personal?.docNumber ?? null,
                  employee.personal?.docExpiresOn ?? null,
                  employee.personal?.pinfl ?? null,
                  employee.personal?.address ?? null,
                ]
              : []),
          ]),
        },
      ])
    } catch {
      toast(t('excel.exportError'), true)
    }
  }

  const stats = [
    { label: t('team.stat.active'), value: formatNumber(active.length) },
    ...(seesShifts
      ? [
          {
            label: t('team.stat.onDuty'),
            value: formatNumber(
              [...shiftOf.values()].filter((shift) => shift.state === 'now').length,
            ),
          },
        ]
      : []),
    {
      label: t('team.stat.newcomers'),
      value: formatNumber(
        active.filter((employee) => {
          if (!employee.hiredOn || employee.hiredOn > today) return false
          const span = spanBetween(employee.hiredOn, today)
          return span.years === 0 && span.months < 3
        }).length,
      ),
    },
    ...(seesDocs
      ? [
          {
            label: t('team.stat.docs'),
            value: formatNumber(docIssues),
            tone: docIssues > 0 ? 'var(--warn)' : undefined,
          },
        ]
      : []),
  ]

  return (
    <div className="view">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c1)' } as CSSProperties}>
          <div className="res-ico">
            <Contact aria-hidden="true" />
          </div>
          <div>
            {admin ? <div className="eyebrow">{t('admin.title')}</div> : null}
            <h1>{t('nav.employees')}</h1>
            <p>{t('team.sub')}</p>
          </div>
        </div>
        <div className="btn-row">
          {seesPayroll ? (
            <Link className="btn" to="/oylik">
              <Banknote aria-hidden="true" />
              {t('nav.oylik')}
            </Link>
          ) : null}
          {canEdit ? (
            <button
              type="button"
              className="btn"
              onClick={() => void exportExcel()}
              disabled={shown.length === 0}
            >
              <Download aria-hidden="true" />
              Excel
            </button>
          ) : null}
          {can(profile, 'employees', 'create') ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setForm({ employee: null })}
            >
              <Plus aria-hidden="true" />
              {t('team.add')}
            </button>
          ) : null}
        </div>
      </div>

      <Tabs<Tab>
        label={t('nav.employees')}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'people', label: t('team.tabs.people'), count: active.length },
          ...(seesPayroll ? [] : [{ value: 'pay' as const, label: t('team.pay.mine') }]),
        ]}
      />

      {tab === 'pay' && !seesPayroll ? (
        <PayrollTab onOpen={(id, at) => open(id, 'pay', at)} />
      ) : employees.isPending ? (
        <Skel height={360} />
      ) : employees.isError ? (
        <div className="alert">{t(`errors.${toAppError(employees.error).code}`)}</div>
      ) : list.length === 0 ? (
        <div className="card empty-state">
          <UserRound aria-hidden="true" />
          <h2>{t('team.empty.title')}</h2>
          <p className="muted">{t('team.empty.text')}</p>
        </div>
      ) : (
        <>
          <div className="ad-grid mini-stats">
            {stats.map((item) => (
              <div key={item.label} className="card">
                <div className="stat-label">{item.label}</div>
                <div
                  className="stat-value num"
                  style={'tone' in item && item.tone ? { color: item.tone } : undefined}
                >
                  {item.value}
                </div>
              </div>
            ))}
          </div>
          <div className="toolbar jm-toolbar">
            <label className="jm-search">
              <Search aria-hidden="true" />
              <span className="sr-only">{t('team.search')}</span>
              <input
                className="field"
                type="search"
                placeholder={t('team.search')}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <select
              className="field"
              aria-label={t('team.form.position')}
              value={position}
              onChange={(event) => setPosition(event.target.value as Position | 'all')}
            >
              <option value="all">{t('team.allPositions')}</option>
              {POSITIONS.filter((value) => list.some((item) => item.position === value)).map(
                (value) => (
                  <option key={value} value={value}>
                    {t(`team.position.${value}`)}
                  </option>
                ),
              )}
            </select>
            <Seg<'active' | 'left'>
              label={t('admin.f.status')}
              value={show}
              onChange={setShow}
              options={[
                { value: 'active', label: t('team.working') },
                { value: 'left', label: t('team.left') },
              ]}
            />
          </div>
          {shown.length === 0 ? (
            <p className="muted">{t('team.notFound')}</p>
          ) : (
            <div className="jm-cards">
              {shown.map((employee) => (
                <PersonCard
                  key={employee.id}
                  employee={employee}
                  shift={shiftOf.get(employee.id)}
                  month={monthOf.get(employee.id)}
                  today={today}
                  seesDocs={seesDocs}
                  onOpen={() => open(employee.id)}
                />
              ))}
            </div>
          )}
          {canEdit && active.some((employee) => !employee.profileId) ? (
            <p className="jm-note muted sm">
              <KeyRound aria-hidden="true" />
              {t('team.accountNote')}
            </p>
          ) : null}
        </>
      )}

      {opened && !form ? (
        <EmployeeDrawer
          employee={opened}
          today={today}
          tab={drawerTab}
          month={month}
          onTab={setDrawerTab}
          onMonth={setMonth}
          onEdit={canEdit ? () => setForm({ employee: opened }) : null}
          onDelete={can(profile, 'employees', 'delete') ? () => setDeleting(opened) : null}
          onClose={() => setOpenId(null)}
        />
      ) : null}
      {form ? <EmployeeForm employee={form.employee} onClose={() => setForm(null)} /> : null}
      <ConfirmModal
        open={deleting !== null}
        title={t('team.deleteTitle')}
        body={t('team.deleteBody', { name: deleting?.fullName ?? '' })}
        confirmLabel={t('common.delete')}
        danger
        pending={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() =>
          deleting &&
          remove.mutate(deleting.id, {
            onSuccess: () => {
              setDeleting(null)
              setOpenId(null)
              toast(t('admin.crud.deleted'))
            },
            onError: (error) => {
              const { code } = toAppError(error)
              setDeleting(null)
              toast(code === 'inUse' ? t('team.deleteInUse') : t(`errors.${code}`), true)
            },
          })
        }
      />
    </div>
  )
}
