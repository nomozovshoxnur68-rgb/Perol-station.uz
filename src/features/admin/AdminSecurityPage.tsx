import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CircleCheck,
  ExternalLink,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  Plus,
  ShieldAlert,
  Smartphone,
  Timer,
  Trash2,
} from 'lucide-react'
import { useState, type CSSProperties, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { describeAgent } from '@/lib/userAgent'
import { cleanTotpCode, groupSecret } from '@/features/auth/mfa-utils'
import type { LoginEventKind, MfaDevice, TotpEnrollment } from '@/features/auth/types'
import { useAuth } from '@/features/auth/useAuth'
import type { IdleSettings } from '@/features/auth/idle'
import { useLanguage } from '@/i18n/useLanguage'
import { formatDateTime, formatLongDate } from '@/lib/dates'
import { isDemoMode } from '@/lib/demo'
import { toAppError } from '@/lib/errors'
import { supabaseConfig } from '@/lib/supabase'
import { useNow } from '@/lib/useNow'
import { ConfirmModal, Modal, SectionHead, Skel, Tabs } from './kit'
import { QrPhonesCard } from './QrPhonesCard'
import { useAdminUsers } from './queries'
import {
  countRecentFailures,
  IDLE_LIMITS,
  LOGIN_EVENTS_LIMIT,
  SECURITY_KEYS,
  useLoginEvents,
  useSaveSecuritySettings,
  useSecuritySettings,
} from './security'
import { initial, useToast } from './toast'

const KIND_BADGE: Record<LoginEventKind, string> = {
  login: 'badge badge-info',
  mfa_ok: 'badge badge-ok',
  mfa_failed: 'badge badge-bad',
  mfa_enrolled: 'badge badge-own',
  mfa_removed: 'badge badge-warn',
  logout: 'badge',
  idle_logout: 'badge',
  qr_ok: 'badge badge-ok',
  qr_denied: 'badge badge-bad',
  qr_phone_added: 'badge badge-own',
  qr_phone_removed: 'badge badge-warn',
}

function useDemo(): boolean {
  return import.meta.env.DEV && isDemoMode()
}

// ─── 2FA: ulangan telefonlar ─────────────────────────────────────────────────

/** Yangi telefonni ulash oynasi: QR kod → 6 xonali kod */
function AddDeviceModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const queryClient = useQueryClient()
  const { mfa, recordEvent } = useAuth()
  const demo = useDemo()
  const [enrollment, setEnrollment] = useState<TotpEnrollment | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  function close() {
    setEnrollment(null)
    setCode('')
    setError(null)
    onClose()
  }

  async function start() {
    if (!mfa) return
    setPending(true)
    setError(null)
    try {
      setEnrollment(await mfa.enroll())
    } catch (caught) {
      setError(t(`errors.${toAppError(caught).code}`))
    } finally {
      setPending(false)
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault()
    if (!mfa || !enrollment) return
    if (code.length !== 6) {
      setError(t('auth.mfa.errors.length'))
      return
    }
    setPending(true)
    setError(null)
    const result = await mfa.verify(enrollment.factorId, code)
    setPending(false)
    if (result === 'ok') {
      await recordEvent('mfa_enrolled')
      void queryClient.invalidateQueries({ queryKey: SECURITY_KEYS.devices(demo) })
      toast(t('admin.security.mfa.added'))
      close()
      return
    }
    if (result === 'invalid') void recordEvent('mfa_failed')
    setCode('')
    setError(t(`auth.mfa.errors.${result}`))
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title={t('admin.security.mfa.addTitle')}
      sub={t('admin.security.mfa.addSub')}
      footer={
        <button type="button" className="btn" onClick={close}>
          {t('common.close')}
        </button>
      }
    >
      {error ? <div className="alert">{error}</div> : null}
      {enrollment ? (
        <form onSubmit={(event) => void verify(event)} noValidate>
          <div style={{ display: 'grid', justifyItems: 'center', gap: 12 }}>
            <img
              src={enrollment.qrCode}
              alt={t('auth.mfa.qrAlt')}
              width={184}
              height={184}
              style={{ background: '#fff', borderRadius: 12, padding: 8 }}
            />
            <div className="kv" style={{ width: '100%' }}>
              <div>
                <small>{t('auth.mfa.secretLabel')}</small>
                <b className="num" style={{ wordBreak: 'break-all', userSelect: 'all' }}>
                  {groupSecret(enrollment.secret)}
                </b>
              </div>
            </div>
          </div>
          <label className="lbl" htmlFor="mfa-new-code">
            {t('auth.mfa.codeLabel')}
          </label>
          <input
            id="mfa-new-code"
            className="field num"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="123456"
            value={code}
            onChange={(event) => setCode(cleanTotpCode(event.target.value))}
            style={{ textAlign: 'center', fontSize: 22, letterSpacing: '0.35em' }}
          />
          <div className="modal-actions">
            <button type="submit" className="btn btn-primary" disabled={pending}>
              {pending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
              {t('auth.mfa.enrollVerify')}
            </button>
          </div>
        </form>
      ) : (
        <div className="modal-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void start()}
            disabled={pending || demo}
          >
            {pending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
            {t('auth.mfa.showQr')}
          </button>
        </div>
      )}
    </Modal>
  )
}

/**
 * QR bilan kirilgan sessiyada qo'shimcha qadam: telefonlar ro'yxati va parolni o'zgartirish uchun
 * autentifikator kodi bir marta kiritiladi (baza va Supabase Auth ham shuni talab qiladi).
 */
function CodeStepCard() {
  const { t } = useTranslation()
  const toast = useToast()
  const queryClient = useQueryClient()
  const { mfa, recordEvent } = useAuth()
  const demo = useDemo()
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function verify(event: FormEvent) {
    event.preventDefault()
    if (!mfa) return
    if (code.length !== 6) {
      setError(t('auth.mfa.errors.length'))
      return
    }
    setPending(true)
    setError(null)
    try {
      const device = (await mfa.listDevices())[0]
      const result = device ? await mfa.verify(device.id, code) : 'invalid'
      if (result === 'ok') {
        await recordEvent('mfa_ok')
        toast(t('admin.security.step.ok'))
        await queryClient.invalidateQueries({ queryKey: SECURITY_KEYS.level(demo) })
        return
      }
      if (result === 'invalid') void recordEvent('mfa_failed')
      setCode('')
      setError(t(`auth.mfa.errors.${result}`))
    } catch (caught) {
      setError(t(`errors.${toAppError(caught).code}`))
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="card">
      <SectionHead
        title={
          <>
            <KeyRound aria-hidden="true" /> {t('admin.security.step.title')}
          </>
        }
        sub={t('admin.security.step.text')}
      />
      <form onSubmit={(event) => void verify(event)} noValidate>
        <div className="toolbar">
          <input
            className="field num"
            aria-label={t('auth.mfa.codeLabel')}
            aria-invalid={error ? true : undefined}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="123456"
            value={code}
            onChange={(event) => setCode(cleanTotpCode(event.target.value))}
            style={{ maxWidth: 160, textAlign: 'center', letterSpacing: '0.25em' }}
          />
          <button type="submit" className="btn btn-primary" disabled={pending}>
            {pending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
            {t('auth.mfa.verify')}
          </button>
        </div>
        {error ? (
          <div className="err" role="alert">
            {error}
          </div>
        ) : null}
      </form>
    </div>
  )
}

/** locked — sessiya QR bilan ochilgan: telefon qo'shish va uzish uchun avval kod kerak */
function MfaCard({ locked }: { locked: boolean }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const queryClient = useQueryClient()
  const { mfa, recordEvent } = useAuth()
  const demo = useDemo()
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<MfaDevice | null>(null)
  const [removePending, setRemovePending] = useState(false)

  const devices = useQuery({
    queryKey: SECURITY_KEYS.devices(demo),
    queryFn: () => (mfa ? mfa.listDevices() : Promise.resolve([])),
  })
  const list = devices.data ?? []

  async function remove() {
    if (!mfa || !removing) return
    setRemovePending(true)
    try {
      await mfa.removeDevice(removing.id)
      await recordEvent('mfa_removed')
      toast(t('admin.security.mfa.removed'))
      setRemoving(null)
      void queryClient.invalidateQueries({ queryKey: SECURITY_KEYS.devices(demo) })
    } catch (caught) {
      toast(t(`errors.${toAppError(caught).code}`), true)
    } finally {
      setRemovePending(false)
    }
  }

  return (
    <div className="card">
      <SectionHead
        title={
          <>
            <KeyRound aria-hidden="true" /> {t('admin.security.mfa.title')}
          </>
        }
        sub={t('admin.security.mfa.sub')}
        actions={
          <button
            type="button"
            className="btn btn-sm"
            disabled={locked}
            title={locked ? t('admin.security.step.first') : undefined}
            onClick={() => setAdding(true)}
          >
            <Plus aria-hidden="true" />
            {t('admin.security.mfa.add')}
          </button>
        }
      />
      {devices.isPending ? (
        <Skel height={72} />
      ) : devices.isError ? (
        <div className="alert">{t(`errors.${toAppError(devices.error).code}`)}</div>
      ) : list.length === 0 ? (
        <div className="alert warn">
          {demo ? t('admin.security.mfa.demo') : t('admin.security.mfa.none')}
        </div>
      ) : (
        <div className="todo-list">
          {list.map((device) => (
            <div key={device.id} className="todo">
              <div className="todo-ico ok">
                <Smartphone aria-hidden="true" />
              </div>
              <div className="main">
                <strong>{device.name}</strong>
                <div className="muted sm">
                  {t('admin.security.mfa.addedAt', {
                    date: formatLongDate(new Date(device.createdAt), language),
                  })}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                disabled={locked || list.length <= 1}
                title={
                  list.length <= 1
                    ? t('admin.security.mfa.lastDevice')
                    : locked
                      ? t('admin.security.step.first')
                      : undefined
                }
                onClick={() => setRemoving(device)}
              >
                <Trash2 aria-hidden="true" />
                {t('admin.security.mfa.remove')}
              </button>
            </div>
          ))}
        </div>
      )}
      <p className="muted sm" style={{ marginTop: 12 }}>
        {t('admin.security.mfa.backup')}
      </p>

      <AddDeviceModal open={adding} onClose={() => setAdding(false)} />
      <ConfirmModal
        open={removing !== null}
        title={t('admin.security.mfa.removeTitle')}
        body={t('admin.security.mfa.removeConfirm', { name: removing?.name ?? '' })}
        confirmLabel={t('admin.security.mfa.remove')}
        danger
        pending={removePending}
        onConfirm={() => void remove()}
        onClose={() => setRemoving(null)}
      />
    </div>
  )
}

// ─── Avtomatik chiqish ───────────────────────────────────────────────────────

function IdleForm({ initial: start }: { initial: IdleSettings }) {
  const { t } = useTranslation()
  const toast = useToast()
  const save = useSaveSecuritySettings()
  const [admin, setAdmin] = useState(String(start.adminMinutes))
  const [staff, setStaff] = useState(String(start.staffMinutes))

  const parse = (value: string, limits: { min: number; max: number }) => {
    const number = Number(value)
    return Number.isInteger(number) && number >= limits.min && number <= limits.max ? number : null
  }
  const adminValue = parse(admin, IDLE_LIMITS.admin)
  const staffValue = parse(staff, IDLE_LIMITS.staff)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (adminValue === null || staffValue === null) return
    save.mutate(
      { adminMinutes: adminValue, staffMinutes: staffValue },
      {
        onSuccess: () => toast(t('admin.crud.updated')),
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      },
    )
  }

  const field = (
    id: string,
    label: string,
    value: string,
    set: (value: string) => void,
    limits: { min: number; max: number },
    valid: boolean,
  ) => (
    <div>
      <label className="lbl" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="field num"
        type="number"
        inputMode="numeric"
        min={limits.min}
        max={limits.max}
        value={value}
        aria-invalid={valid ? undefined : true}
        onChange={(event) => set(event.target.value)}
      />
      {valid ? (
        <div className="hint">{t('admin.security.idle.range', limits)}</div>
      ) : (
        <div className="err">{t('admin.security.idle.range', limits)}</div>
      )}
    </div>
  )

  return (
    <form onSubmit={submit} noValidate>
      <div className="form-grid">
        {field(
          'idle-admin',
          t('admin.security.idle.admin'),
          admin,
          setAdmin,
          IDLE_LIMITS.admin,
          adminValue !== null,
        )}
        {field(
          'idle-staff',
          t('admin.security.idle.staff'),
          staff,
          setStaff,
          IDLE_LIMITS.staff,
          staffValue !== null,
        )}
      </div>
      <div className="modal-actions">
        <button
          type="submit"
          className="btn btn-primary"
          disabled={save.isPending || adminValue === null || staffValue === null}
        >
          {save.isPending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
          {t('common.save')}
        </button>
      </div>
    </form>
  )
}

function IdleCard() {
  const { t } = useTranslation()
  const settings = useSecuritySettings()
  return (
    <div className="card">
      <SectionHead
        title={
          <>
            <Timer aria-hidden="true" /> {t('admin.security.idle.title')}
          </>
        }
        sub={t('admin.security.idle.sub')}
      />
      {settings.isPending ? (
        <Skel height={90} />
      ) : settings.isError ? (
        <div className="alert">{t(`errors.${toAppError(settings.error).code}`)}</div>
      ) : (
        <IdleForm
          key={`${settings.data.adminMinutes}-${settings.data.staffMinutes}`}
          initial={settings.data}
        />
      )}
    </div>
  )
}

// ─── Kirishlar tarixi ────────────────────────────────────────────────────────

type KindFilter = 'all' | 'login' | 'mfa_failed' | 'mfa' | 'logout'

/** Tab → bazadagi hodisa turi (mfa va logout — ekranda filtrlanadi) */
const TAB_KINDS: Record<KindFilter, readonly LoginEventKind[] | null> = {
  all: null,
  login: ['login'],
  mfa_failed: ['mfa_failed'],
  mfa: [
    'mfa_ok',
    'mfa_enrolled',
    'mfa_removed',
    'qr_ok',
    'qr_denied',
    'qr_phone_added',
    'qr_phone_removed',
  ],
  logout: ['logout', 'idle_logout'],
}

function LoginHistoryCard() {
  const { t } = useTranslation()
  const language = useLanguage()
  const [tab, setTab] = useState<KindFilter>('all')
  const [userId, setUserId] = useState<string | null>(null)
  const kinds = TAB_KINDS[tab]
  // Bitta turli tablar serverda filtrlanadi, guruhlilari — shu yerda
  const serverKind = kinds && kinds.length === 1 ? (kinds[0] ?? null) : null
  const events = useLoginEvents({ userId, kind: serverKind })
  const users = useAdminUsers()
  const now = useNow()
  const rows = (events.data ?? []).filter((event) => !kinds || kinds.includes(event.kind))
  const failures = countRecentFailures(events.data ?? [], now)

  const person = (id: string) => {
    const user = users.data?.find((candidate) => candidate.id === id)
    return {
      name: user?.fullName || user?.email || t('common.unknownUser'),
      role: user ? t(`roles.${user.role}`) : '',
    }
  }

  return (
    <div className="card">
      <SectionHead
        title={
          <>
            <LockKeyhole aria-hidden="true" /> {t('admin.security.log.title')}
          </>
        }
        sub={t('admin.security.log.sub', { limit: LOGIN_EVENTS_LIMIT })}
      />

      {failures > 0 && tab === 'all' && !userId ? (
        <div className="alert">
          <ShieldAlert aria-hidden="true" /> {t('admin.security.log.failures', { n: failures })}
        </div>
      ) : null}

      <Tabs<KindFilter>
        label={t('admin.security.log.kindFilter')}
        value={tab}
        onChange={setTab}
        options={(['all', 'login', 'mfa_failed', 'mfa', 'logout'] as const).map((value) => ({
          value,
          label: t(`admin.security.log.tabs.${value}`),
        }))}
      />
      <div className="toolbar">
        <select
          className="field"
          aria-label={t('admin.log.userFilter')}
          value={userId ?? ''}
          onChange={(event) => setUserId(event.target.value || null)}
        >
          <option value="">{t('admin.log.allUsers')}</option>
          {(users.data ?? []).map((user) => (
            <option key={user.id} value={user.id}>
              {user.fullName || user.email}
            </option>
          ))}
        </select>
      </div>

      {events.isPending ? (
        <Skel height={220} />
      ) : events.isError ? (
        <div className="alert">
          {t(`errors.${toAppError(events.error).code}`)}{' '}
          <button type="button" className="link-btn" onClick={() => void events.refetch()}>
            {t('common.retry')}
          </button>
        </div>
      ) : rows.length === 0 ? (
        <div className="empty">
          <strong>{t('admin.security.log.empty')}</strong>
          <div className="sm">{t('admin.security.log.emptyHint')}</div>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="tbl" style={{ minWidth: 720 }}>
            <thead>
              <tr>
                <th scope="col">{t('admin.security.log.columns.when')}</th>
                <th scope="col">{t('admin.security.log.columns.who')}</th>
                <th scope="col">{t('admin.security.log.columns.event')}</th>
                <th scope="col">{t('admin.security.log.columns.ip')}</th>
                <th scope="col">{t('admin.security.log.columns.device')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((event) => {
                const who = person(event.userId)
                return (
                  <tr key={event.id}>
                    <td className="nowrap muted num">
                      {formatDateTime(new Date(event.createdAt), language)}
                    </td>
                    <td>
                      <div className="cell-user">
                        <div className="avatar" aria-hidden="true">
                          {initial(who.name)}
                        </div>
                        <div>
                          <strong>{who.name}</strong>
                          <span>{who.role}</span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className={KIND_BADGE[event.kind]}>
                        {t(`admin.security.log.kinds.${event.kind}`)}
                      </span>
                    </td>
                    <td className="num nowrap">{event.ip ?? '—'}</td>
                    <td className="muted nowrap" title={event.userAgent ?? undefined}>
                      {describeAgent(event.userAgent)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ─── Supabase sozlamalari: bir marta qo'lda tekshiriladi ─────────────────────

const CHECKLIST = [
  { key: 'signups', path: 'auth/providers' },
  { key: 'google', path: 'auth/providers' },
  { key: 'password', path: 'auth/providers' },
  { key: 'mfa', path: 'auth/mfa' },
  { key: 'rateLimits', path: 'auth/rate-limits' },
  { key: 'function', path: 'functions' },
  { key: 'advisor', path: 'advisors/security' },
] as const

/** https://abcd.supabase.co → abcd */
function projectRef(): string | null {
  if (!supabaseConfig.ok) return null
  try {
    return new URL(supabaseConfig.url).hostname.split('.')[0] ?? null
  } catch {
    return null
  }
}

function ChecklistCard() {
  const { t } = useTranslation()
  const ref = projectRef()
  return (
    <div className="card">
      <SectionHead
        title={
          <>
            <CircleCheck aria-hidden="true" /> {t('admin.security.check.title')}
          </>
        }
        sub={t('admin.security.check.sub')}
      />
      <div className="todo-list">
        {CHECKLIST.map((item, index) => (
          <div key={item.key} className="todo">
            <div className="todo-ico">
              <span className="num">{index + 1}</span>
            </div>
            <div className="main">
              <strong>{t(`admin.security.check.items.${item.key}.title`)}</strong>
              <div className="muted sm">{t(`admin.security.check.items.${item.key}.text`)}</div>
            </div>
            {ref ? (
              <a
                className="btn btn-sm"
                href={`https://supabase.com/dashboard/project/${ref}/${item.path}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t('admin.security.check.open')}
                <ExternalLink aria-hidden="true" />
              </a>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  )
}

/** Xavfsizlik: QR va 2FA telefonlari, avtomatik chiqish, kirishlar tarixi, Supabase sozlamalari */
export function AdminSecurityPage() {
  const { t } = useTranslation()
  const { mfa } = useAuth()
  const demo = useDemo()
  const level = useQuery({
    queryKey: SECURITY_KEYS.level(demo),
    queryFn: () => (mfa ? mfa.codeEntered() : Promise.resolve(true)),
    // Keyingi kirish boshqa yo'l bilan bo'lishi mumkin — har ochilganda qayta aniqlanadi
    gcTime: 0,
  })
  const locked = level.data === false
  return (
    <div className="view">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c1)' } as CSSProperties}>
          <div className="res-ico">
            <LockKeyhole aria-hidden="true" />
          </div>
          <div>
            <h1>{t('admin.pages.security')}</h1>
            <p>{t('admin.security.subtitle')}</p>
          </div>
        </div>
      </div>
      {demo ? <div className="alert warn">{t('admin.crud.demoNote')}</div> : null}
      {locked ? <CodeStepCard /> : null}
      <QrPhonesCard demo={demo} locked={locked} />
      <MfaCard locked={locked} />
      <IdleCard />
      <LoginHistoryCard />
      <ChecklistCard />
    </div>
  )
}
