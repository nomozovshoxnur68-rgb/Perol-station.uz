import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Circle,
  CircleDot,
  ClipboardList,
  ListChecks,
  LogIn,
  LogOut,
  Plus,
  Rocket,
  Settings,
  Siren,
} from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { getNavItem, type NavKey } from '@/app/navigation'
import { useCurrentBranch } from '@/components/layout/branch'
import { StatusPill } from '@/components/ui/PageHeader'
import { KpiStrip } from '@/features/dashboard/components/KpiStrip'
import { RecentVehicles } from '@/features/dashboard/components/RecentVehicles'
import { useDashboard } from '@/features/dashboard/useDashboard'
import { useTodaySales } from '@/features/dashboard/useTodaySales'
import { Skel } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { can, canAccess, canSeeAll } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useQuickActions } from '@/features/dashboard/quick-actions'
import { BreakButton, FinishModal } from '@/features/jamoa/MyShift'
import { useWorkedToday } from '@/features/jamoa/texts'
import type { Post } from '@/features/jamoa/types'
import { useStartShift } from '@/features/jamoa/queries'
import { Station3D } from '@/features/station3d/Station3D'
import { useLanguage } from '@/i18n/useLanguage'
import { formatLongDate, formatTime } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { cn } from '@/lib/cn'
import { dutiesFor, dutyProgress, PHASES, type DutyView } from './duties'
import { StationOverview } from './StationOverview'
import './ish.css'
import { useMarkTask, useMyWork, useStationLive } from './queries'
import type { MyWork, SetupState, StaffTask } from './types'

/** Ega, boshqaruvchi, buxgalter va admin uchun — bugungi pul va savdo raqamlari */
const DashboardNumbers = lazy(() =>
  import('@/features/dashboard/DashboardPage').then((module) => ({
    default: module.DashboardNumbers,
  })),
)

/**
 * Bosh sahifa — "Mening ishim". Har kim o'z ishini ko'radi:
 * smena, bugungi ishlar (baza o'zi tekshiradi), rahbar bergan vazifalar, jonli zapravka,
 * tezkor amallar; rahbarlarga — tepada bugungi raqamlar, kolonkalar, rezervuarlar va oxirgi sotuvlar, ega va adminga — ishga tushirish ro'yxati.
 */
export function WorkHomePage() {
  const { t } = useTranslation()
  const language = useLanguage()
  const now = useNow()
  const profile = useCurrentProfile()
  const branch = useCurrentBranch()
  const work = useMyWork()
  const live = useStationLive()
  const navigate = useNavigate()
  const firstName = profile.fullName.trim().split(/\s+/)[0] ?? ''
  // Butun shoxobchaning pul raqamlari — faqat "hammasini ko'radi"ganlarga (ega, buxgalter, admin)
  const seesNumbers = canSeeAll(profile, 'finance')
  const faulty = live.data?.pumps.filter((pump) => pump.state === 'fault').length ?? 0
  const branchName = branch ? (language === 'ru' ? branch.nameRu : branch.nameUz) : ''

  return (
    <div className="view ish">
      <div className="dash-hero ish-head">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h1>
              {firstName
                ? t('dashboard.greetingName', { name: firstName })
                : t('dashboard.greeting')}
            </h1>
            {live.data && live.data.pumps.length > 0 ? (
              <StatusPill tone={faulty > 0 ? 'warning' : 'success'}>
                {faulty > 0
                  ? t('dashboard.overview.faulty', { count: faulty })
                  : t('dashboard.overview.healthy')}
              </StatusPill>
            ) : null}
          </div>
          <p>
            {[t(`roles.${profile.role}`), branchName, formatLongDate(now, language)]
              .filter(Boolean)
              .join(' • ')}
          </p>
        </div>
        <div className="btn-row">
          {canAccess(profile, 'settings') ? (
            <Link className="btn max-sm:hidden" to={getNavItem('settings').path}>
              <Settings aria-hidden="true" />
              {t('nav.settings')}
            </Link>
          ) : null}
          {canAccess(profile, 'kassa') ? (
            <Link className="btn btn-primary" to={getNavItem('kassa').path}>
              <Plus aria-hidden="true" />
              {t('nav.kassa')}
            </Link>
          ) : null}
        </div>
      </div>

      {/* Rahbarlarga avval raqamlar va jonli holat, keyin bugungi ishlar */}
      {seesNumbers ? (
        <>
          <div className="mb-3.5">
            <KpiStrip />
          </div>
          <StationOverview seesSales />
          <LatestSales />
        </>
      ) : null}

      {work.data?.setup ? <SetupCard setup={work.data.setup} /> : null}
      <div className="ish-grid">
        <div className="ish-col">
          {work.isPending ? (
            <Skel height={260} />
          ) : work.isError ? (
            <div className="alert warn" role="alert">
              {t(`errors.${toAppError(work.error).code}`)}
            </div>
          ) : (
            <>
              {work.data.employee ? <ShiftCard work={work.data} /> : null}
              <DutiesCard work={work.data} />
            </>
          )}
        </div>
        <div className="ish-col">
          {work.data ? <TasksCard tasks={work.data.tasks} /> : null}
          {/* Tezkor amallar ma'lumot yuklanishini kutmaydi */}
          <QuickCard />
          {work.data ? <ModesNote work={work.data} /> : null}
        </div>
      </div>

      {seesNumbers ? null : <StationOverview seesSales={false} />}

      <section className="card ish-live" aria-labelledby="ish-live-title">
        <div className="section-head">
          <div>
            <div className="section-title" id="ish-live-title">
              {t('work.live.title')}
            </div>
            <div className="muted sm">{t('work.live.sub')}</div>
          </div>
          {canAccess(profile, 'kolonka') ? (
            <Link className="btn btn-sm" to={getNavItem('kolonka').path}>
              {t('nav.kolonka')}
              <ArrowRight aria-hidden="true" />
            </Link>
          ) : null}
        </div>
        {live.isPending ? (
          <Skel height={340} />
        ) : live.isError ? (
          <div className="alert warn">{t(`errors.${toAppError(live.error).code}`)}</div>
        ) : live.data.pumps.length === 0 && live.data.tanks.length === 0 ? (
          <div className="empty">{t('work.live.empty')}</div>
        ) : (
          <Station3D
            live={live.data}
            title={branch?.stationName || branchName || 'Zapravka'}
            height={420}
            onSelect={(pick) => {
              const target: NavKey = pick.kind === 'pump' ? 'kolonka' : 'rezervuar'
              if (canAccess(profile, target)) void navigate(getNavItem(target).path)
            }}
          />
        )}
      </section>

      {seesNumbers ? (
        <section className="ish-numbers" aria-label={t('work.numbers')}>
          <h2 className="ish-h2">{t('work.numbers')}</h2>
          <Suspense fallback={<Skel height={320} />}>
            <DashboardNumbers />
          </Suspense>
        </section>
      ) : null}
    </div>
  )
}

/** Bugungi oxirgi sotuvlar jadvali */
function LatestSales() {
  const today = useTodaySales(6)
  const { data } = useDashboard()
  return (
    <RecentVehicles
      className="mb-3.5"
      rows={today.data?.rows ?? []}
      fuel={data?.fuel ?? []}
      loading={today.isPending}
    />
  )
}

type SetupKey =
  'taxId' | 'address' | 'fuels' | 'pumps' | 'tanks' | 'employees' | 'accounts' | 'delivery' | 'sale'

/** Ishga tushirish: zapravka ishlashi uchun nima kiritilmagan (ega va admin) */
function SetupCard({ setup }: { setup: SetupState }) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const admin = profile.role === 'admin'
  // Admin panel sahifalari faqat administratorga ochiq — egaga "admin kiritadi" deb yoziladi
  const steps: { key: SetupKey; done: boolean; to: string | null; count?: number }[] = [
    { key: 'taxId', done: setup.taxId, to: admin ? '/admin/station' : null },
    { key: 'address', done: setup.address, to: admin ? '/admin/branches' : null },
    {
      key: 'fuels',
      done: setup.fuels > 0 && setup.noPrice === 0,
      to: getNavItem('yoqilgi').path,
      count: setup.noPrice,
    },
    { key: 'pumps', done: setup.pumps > 0, to: getNavItem('kolonka').path },
    { key: 'tanks', done: setup.tanks > 0, to: getNavItem('rezervuar').path },
    {
      key: 'employees',
      done: setup.employees > 0 && setup.unlinked === 0,
      to: getNavItem('employees').path,
      count: setup.unlinked,
    },
    {
      key: 'accounts',
      done: setup.accounts > 0,
      to: admin ? '/admin/users' : getNavItem('employees').path,
    },
    { key: 'delivery', done: setup.deliveries > 0, to: getNavItem('qabul').path },
    { key: 'sale', done: setup.sales > 0, to: getNavItem('kassa').path },
  ]
  const done = steps.filter((step) => step.done).length
  if (done === steps.length) return null
  return (
    <section className="card ish-setup" aria-labelledby="ish-setup-title">
      <div className="section-head">
        <div>
          <div className="section-title" id="ish-setup-title">
            <Rocket aria-hidden="true" /> {t('work.setup.title')}
          </div>
          <div className="muted sm">{t('work.setup.sub', { done, total: steps.length })}</div>
        </div>
        <span className="ish-progress" aria-hidden="true">
          <i style={{ width: `${(done / steps.length) * 100}%` }} />
        </span>
      </div>
      <ol className="ish-steps">
        {steps.map((step) => (
          <li key={step.key} className={step.done ? 'done' : undefined}>
            {step.done ? (
              <CheckCircle2 aria-label={t('work.status.done')} />
            ) : (
              <Circle aria-label={t('work.status.todo')} />
            )}
            <span>
              {t(`work.setup.${step.key}`)}
              {!step.done && step.count ? (
                <small className="muted"> · {t('work.setup.left', { count: step.count })}</small>
              ) : null}
            </span>
            {step.done ? null : step.to ? (
              <Link className="btn btn-sm" to={step.to}>
                {t('work.open')}
              </Link>
            ) : (
              <small className="muted">{t('work.setup.byAdmin')}</small>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}

/** O'z smenasi: boshlash va tugatish shu yerdan */
function ShiftCard({ work }: { work: MyWork }) {
  const { t } = useTranslation()
  const toast = useToast()
  const start = useStartShift()
  const [finishing, setFinishing] = useState(false)
  const workedToday = useWorkedToday()
  const { shift, employee } = work
  const open = shift?.status === 'open'
  const time = (value: string | null) => (value ? formatTime(new Date(value)) : '')
  return (
    <section className={cn('card ish-shift', open && 'on')} aria-labelledby="ish-shift-title">
      <div>
        <div className="section-title" id="ish-shift-title">
          {t(open ? 'team.me.working' : 'team.me.notWorking')}
        </div>
        <div className="muted sm">
          {open
            ? t('work.shift.since', {
                time: time(shift.openedAt),
                post: shift.post ? t(`team.post.${shift.post as Post}`) : '',
              })
            : shift
              ? t('work.shift.next', {
                  from: time(shift.scheduledStart),
                  to: time(shift.scheduledEnd),
                  post: shift.post ? t(`team.post.${shift.post as Post}`) : '',
                })
              : t('team.me.noPlan')}
        </div>
        {open && shift.scheduledEnd ? (
          <div className="muted sm">
            {t('work.shift.until', { time: time(shift.scheduledEnd) })}
          </div>
        ) : null}
        {open ? <div className="muted sm">{workedToday(shift)}</div> : null}
      </div>
      {open ? (
        <div className="btn-row">
          <BreakButton shiftId={shift.id} since={shift.breakStartedAt} />
          <button type="button" className="btn" onClick={() => setFinishing(true)}>
            <LogOut aria-hidden="true" />
            {t('team.me.finish')}
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="btn btn-primary"
          disabled={start.isPending}
          onClick={() =>
            start.mutate(
              { employeeId: null, post: null },
              {
                onSuccess: () => toast(t('team.shift.started')),
                onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
              },
            )
          }
        >
          <LogIn aria-hidden="true" />
          {start.isPending ? t('common.loading') : t('team.me.start')}
        </button>
      )}
      {finishing && open && employee ? (
        <FinishModal shiftId={shift.id} name={employee.name} onClose={() => setFinishing(false)} />
      ) : null}
    </section>
  )
}

const STATUS_ICON = {
  done: CheckCircle2,
  todo: Circle,
  auto: Bot,
  info: CircleDot,
} as const

/** Bugungi ishlar: kun boshi, kun davomida, kun oxiri */
function DutiesCard({ work }: { work: MyWork }) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const duties = dutiesFor(profile.role, work)
  const progress = dutyProgress(duties)
  return (
    <section className="card ish-duties" aria-labelledby="ish-duties-title">
      <div className="section-head">
        <div>
          <div className="section-title" id="ish-duties-title">
            <ListChecks aria-hidden="true" /> {t('work.duties.title')}
          </div>
          <div className="muted sm">
            {t('work.duties.sub', { done: progress.done, total: progress.total })}
          </div>
        </div>
        <span className="ish-progress" aria-hidden="true">
          <i style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} />
        </span>
      </div>
      {PHASES.map((phase) => {
        const items = duties.filter((duty) => duty.phase === phase)
        if (items.length === 0) return null
        return (
          <div key={phase} className="ish-phase">
            <div className="nav-label">{t(`work.phase.${phase}`)}</div>
            <ul>
              {items.map((duty) => (
                <DutyRow key={duty.key} duty={duty} />
              ))}
            </ul>
          </div>
        )
      })}
    </section>
  )
}

function DutyRow({ duty }: { duty: DutyView }) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const Icon = STATUS_ICON[duty.status]
  const state = duty.state
  const facts: string[] = []
  if (state?.total !== null && state?.total !== undefined && duty.check !== 'team') {
    facts.push(t('work.fact.of', { count: state.count, total: state.total }))
  } else if (state && state.count > 0 && duty.status !== 'done' && duty.check !== 'team') {
    facts.push(t('work.fact.count', { count: state.count }))
  }
  if (duty.check === 'credit' && state?.extra) {
    facts.push(`${formatNumber(state.extra)} ${t('common.currency')}`)
  }
  if (duty.check === 'team' && state) {
    facts.push(t('work.fact.team', { count: state.count, late: state.extra ?? 0 }))
  }
  const link = duty.to && canAccess(profile, duty.to) ? getNavItem(duty.to).path : null
  return (
    <li className={cn('ish-duty', duty.status)}>
      <Icon className="ico" aria-label={t(`work.status.${duty.status}`)} />
      <span className="txt">
        <strong>{t(`work.duty.${duty.key}`)}</strong>
        {facts.length > 0 ? (
          <small className="muted">{facts.join(' · ')}</small>
        ) : duty.status === 'auto' ? (
          <small className="muted">{t('work.status.autoHint')}</small>
        ) : null}
      </span>
      {link ? (
        <Link
          className="btn btn-sm btn-ghost"
          to={link}
          aria-label={`${t('work.open')}: ${t(`work.duty.${duty.key}`)}`}
        >
          <ArrowRight aria-hidden="true" />
        </Link>
      ) : null}
    </li>
  )
}

/** Rahbar bergan vazifalar: belgilash shu yerda */
function TasksCard({ tasks }: { tasks: StaffTask[] }) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const toast = useToast()
  const mark = useMarkTask()
  const open = tasks.filter((task) => !task.doneAt).length
  return (
    <section className="card ish-tasks" aria-labelledby="ish-tasks-title">
      <div className="section-head">
        <div>
          <div className="section-title" id="ish-tasks-title">
            <ClipboardList aria-hidden="true" /> {t('work.tasks.title')}
          </div>
          <div className="muted sm">
            {tasks.length === 0
              ? t('work.tasks.none')
              : t('work.tasks.sub', { open, total: tasks.length })}
          </div>
        </div>
        {canAccess(profile, 'vazifa') && can(profile, 'tasks', 'create') ? (
          <Link className="btn btn-sm" to={getNavItem('vazifa').path}>
            {t('work.tasks.manage')}
          </Link>
        ) : null}
      </div>
      {tasks.length > 0 ? (
        <ul className="ish-task-list">
          {tasks.map((task) => (
            <li key={task.id} className={cn(task.doneAt && 'done', task.urgent && 'urgent')}>
              <label>
                <input
                  type="checkbox"
                  checked={task.doneAt !== null}
                  disabled={mark.isPending}
                  onChange={(event) =>
                    mark.mutate(
                      { id: task.id, done: event.target.checked },
                      { onError: (error) => toast(t(`errors.${toAppError(error).code}`), true) },
                    )
                  }
                />
                <span>
                  <strong>
                    {task.urgent ? <Siren aria-label={t('work.tasks.urgent')} /> : null}
                    {task.title}
                  </strong>
                  {task.note ? <small className="muted">{task.note}</small> : null}
                  <small className="muted">
                    {t(`work.repeat.${task.repeat}`)}
                    {task.doneAt
                      ? ` · ${t('work.tasks.doneAt', { time: formatTime(new Date(task.doneAt)), name: task.doneBy ?? '' })}`
                      : ''}
                  </small>
                </span>
              </label>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}

function QuickCard() {
  const { t } = useTranslation()
  const actions = useQuickActions()
  if (actions.length === 0) return null
  return (
    <section className="card ish-quick" aria-labelledby="ish-quick-title">
      <div className="section-title" id="ish-quick-title">
        {t('dashboard.quick.title')}
      </div>
      <div className="ish-quick-grid">
        {actions.map((action) => (
          <Link key={action.key} to={action.to} className="ish-quick-item">
            <action.icon aria-hidden="true" />
            <span>{t(`dashboard.quick.${action.key}`)}</span>
          </Link>
        ))}
      </div>
    </section>
  )
}

/** Qaysi ishlar o'zi bajarilyapti — qisqa eslatma (sozlash Avtomatika sahifasida) */
function ModesNote({ work }: { work: MyWork }) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const auto = (Object.keys(work.modes) as (keyof MyWork['modes'])[]).filter(
    (area) => work.modes[area] === 'auto',
  )
  return (
    <section className="card ish-modes">
      <div className="section-title">
        <Bot aria-hidden="true" /> {t('work.modes.title')}
      </div>
      <p className="muted sm">
        {auto.length === 0
          ? t('work.modes.allManual')
          : t('work.modes.auto', {
              list: auto.map((area) => t(`auto.area.${area}.title`)).join(', '),
            })}
      </p>
      {canAccess(profile, 'avto') ? (
        <Link className="btn btn-sm" to={getNavItem('avto').path}>
          {t('nav.avto')}
          <ArrowRight aria-hidden="true" />
        </Link>
      ) : null}
    </section>
  )
}
