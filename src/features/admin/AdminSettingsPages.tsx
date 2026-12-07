import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Building2,
  Fuel,
  History,
  KeyRound,
  LoaderCircle,
  LogOut,
  Monitor,
  Moon,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sun,
  Tags,
  type LucideIcon,
} from 'lucide-react'
import { useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useSignOut } from '@/features/auth/useSignOut'
import {
  fetchStationSettings,
  updateStationSettings,
  type StationSettings,
} from '@/features/settings/api'
import { cn } from '@/lib/cn'
import { isDemoMode } from '@/lib/demo'
import { setThemePref, useThemePref, type ThemePref } from '@/lib/theme'
import { toAppError } from '@/lib/errors'
import {
  emptyToNull,
  validateOptional,
  validatePhone,
  validateRequired,
  validateTaxId,
} from '@/lib/validation'
import { ADMIN_ITEMS, adminPath, type AdminPageKey } from './admin-nav'
import { Seg, Skel, Switch } from './kit'
import { initial, useToast } from './toast'
import {
  DEFAULT_PREFS,
  REFRESH_OPTIONS,
  resetPrefs,
  setPref,
  useAdminPrefs,
} from './prefs'

function PageHead({
  icon: Icon,
  color,
  title,
  sub,
}: {
  icon: LucideIcon
  color: string
  title: string
  sub: string
}) {
  return (
    <div className="dash-hero">
      <div className="res-head" style={{ '--k': color } as CSSProperties}>
        <div className="res-ico">
          <Icon aria-hidden="true" />
        </div>
        <div>
          <h1>{title}</h1>
          <p>{sub}</p>
        </div>
      </div>
    </div>
  )
}

function Row({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <div className="st-row">
      <div className="st-txt">
        <strong>{title}</strong>
        <span>{sub}</span>
      </div>
      {children}
    </div>
  )
}

const THEMES: readonly { value: ThemePref; icon: LucideIcon }[] = [
  { value: 'light', icon: Sun },
  { value: 'dark', icon: Moon },
  { value: 'system', icon: Monitor },
]

const SITE_LINKS: readonly { key: AdminPageKey; segment: string; icon: LucideIcon }[] = [
  { key: 'station', segment: 'station', icon: Building2 },
  { key: 'fuelTypes', segment: 'fuel', icon: Fuel },
  { key: 'categories', segment: 'categories', icon: Tags },
  { key: 'roles', segment: 'roles', icon: KeyRound },
  { key: 'system', segment: 'system', icon: ShieldCheck },
  { key: 'activity', segment: 'activity', icon: History },
]

/** Admin panel sozlamalari — ielts-x.uz/admin → Settings bilan bir xil (shu brauzerda saqlanadi) */
export function AdminSettingsPage() {
  const { t } = useTranslation()
  const prefs = useAdminPrefs()
  const themePref = useThemePref()
  const profile = useCurrentProfile()
  const toast = useToast()
  const { signOut, pending } = useSignOut()

  return (
    <div className="view">
      <PageHead
        icon={Settings}
        color="var(--c4)"
        title={t('admin.pages.settings')}
        sub={t('admin.settings.sub')}
      />
      <div className="st-wrap">
        <section className="st-card">
          <h3>{t('admin.settings.appearance')}</h3>
          <p>{t('admin.settings.appearanceSub')}</p>
          <div className="st-opts" role="radiogroup" aria-label={t('admin.theme.label')}>
            {THEMES.map(({ value, icon: Icon }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={themePref === value}
                className={cn('st-opt', themePref === value && 'on')}
                onClick={() => setThemePref(value)}
              >
                <Icon aria-hidden="true" />
                {t(`admin.theme.${value}`)}
              </button>
            ))}
          </div>
        </section>

        <section className="st-card">
          <h3>{t('admin.settings.layout')}</h3>
          <p>{t('admin.settings.layoutSub')}</p>
          <Row title={t('admin.settings.density')} sub={t('admin.settings.densitySub')}>
            <Seg
              label={t('admin.settings.density')}
              value={prefs.density}
              onChange={(value) => setPref('density', value)}
              options={[
                { value: 'comfortable', label: t('admin.settings.comfortable') },
                { value: 'compact', label: t('admin.settings.compact') },
              ]}
            />
          </Row>
          <Row title={t('admin.settings.text')} sub={t('admin.settings.textSub')}>
            <Seg
              label={t('admin.settings.text')}
              value={prefs.text}
              onChange={(value) => setPref('text', value)}
              options={[
                { value: 'default', label: t('admin.settings.textDefault') },
                { value: 'large', label: t('admin.settings.textLarge') },
              ]}
            />
          </Row>
          <Row title={t('admin.settings.sidebar')} sub={t('admin.settings.sidebarSub')}>
            <Switch
              label={t('admin.settings.sidebar')}
              checked={prefs.sidebar === 'open'}
              onChange={(open) => setPref('sidebar', open ? 'open' : 'collapsed')}
            />
          </Row>
          <Row title={t('admin.settings.newBadges')} sub={t('admin.settings.newBadgesSub')}>
            <Switch
              label={t('admin.settings.newBadges')}
              checked={prefs.newBadges}
              onChange={(value) => setPref('newBadges', value)}
            />
          </Row>
          <Row title={t('admin.settings.motion')} sub={t('admin.settings.motionSub')}>
            <Switch
              label={t('admin.settings.motion')}
              checked={prefs.motion === 'reduced'}
              onChange={(reduced) => setPref('motion', reduced ? 'reduced' : 'full')}
            />
          </Row>
        </section>

        <section className="st-card">
          <h3>{t('admin.settings.behaviour')}</h3>
          <p>{t('admin.settings.behaviourSub')}</p>
          <Row title={t('admin.settings.startPage')} sub={t('admin.settings.startPageSub')}>
            <select
              className="field"
              aria-label={t('admin.settings.startPage')}
              value={prefs.start}
              onChange={(event) => setPref('start', event.target.value)}
            >
              {ADMIN_ITEMS.filter((item) => item.key !== 'settings').map((item) => (
                <option key={item.key} value={item.segment}>
                  {t(`admin.pages.${item.key}`)}
                </option>
              ))}
            </select>
          </Row>
          <Row title={t('admin.settings.refresh')} sub={t('admin.settings.refreshSub')}>
            <select
              className="field"
              aria-label={t('admin.settings.refresh')}
              value={prefs.refresh}
              onChange={(event) => setPref('refresh', Number(event.target.value))}
            >
              {REFRESH_OPTIONS.map((seconds) => (
                <option key={seconds} value={seconds}>
                  {seconds
                    ? t('admin.settings.everyMinutes', { n: seconds / 60 })
                    : t('admin.settings.refreshOff')}
                </option>
              ))}
            </select>
          </Row>
        </section>

        <section className="st-card">
          <h3>{t('admin.settings.site')}</h3>
          <p>{t('admin.settings.siteSub')}</p>
          <div className="st-links">
            {SITE_LINKS.map((item) => (
              <Link key={item.key} className="st-link" to={adminPath(item.segment)}>
                <span className="todo-ico">
                  <item.icon aria-hidden="true" />
                </span>
                <span>
                  <strong>{t(`admin.pages.${item.key}`)}</strong>
                  <span>{t(`admin.settings.links.${item.key as 'station'}`)}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>

        <section className="st-card">
          <h3>{t('admin.settings.account')}</h3>
          <p>{t('admin.settings.accountSub')}</p>
          <div className="st-foot">
            <div className="cell-user">
              <div className="avatar" aria-hidden="true">
                {initial(profile.fullName)}
              </div>
              <div>
                <strong>{profile.fullName}</strong>
                <span>
                  {profile.email ?? '—'} · {t(`roles.${profile.role}`)}
                </span>
              </div>
            </div>
            <div className="btn-row">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  resetPrefs()
                  toast(t('admin.settings.resetDone'))
                }}
                disabled={JSON.stringify(prefs) === JSON.stringify(DEFAULT_PREFS)}
              >
                <RotateCcw aria-hidden="true" />
                {t('admin.settings.reset')}
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => void signOut()}
                disabled={pending}
              >
                {pending ? (
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                ) : (
                  <LogOut aria-hidden="true" />
                )}
                {t('auth.logout')}
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}

const DEMO_STATION: StationSettings = {
  stationName: 'Zapravka — Chilonzor',
  address: 'Toshkent sh., Chilonzor tumani, Bunyodkor ko‘chasi 12',
  phone: '+998 71 200 00 00',
  taxId: '301234567',
  currencyCode: 'UZS',
}

function StationForm({ initial: start, demo }: { initial: StationSettings; demo: boolean }) {
  const { t } = useTranslation()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [stationName, setStationName] = useState(start.stationName)
  const [address, setAddress] = useState(start.address ?? '')
  const [phone, setPhone] = useState(start.phone ?? '')
  const [taxId, setTaxId] = useState(start.taxId ?? '')
  const [showErrors, setShowErrors] = useState(false)
  const codes = {
    stationName: validateRequired(stationName, 120),
    address: validateOptional(address, 300),
    phone: validatePhone(phone),
    taxId: validateTaxId(taxId),
  }
  const mutation = useMutation({
    mutationFn: async (values: StationSettings) => {
      if (import.meta.env.DEV && demo) {
        queryClient.setQueryData(['admin', 'station', 'demo'], values)
        return
      }
      await updateStationSettings(values)
    },
    onSuccess: () => {
      toast(t('admin.crud.updated'))
      if (!demo) void queryClient.invalidateQueries({ queryKey: ['settings', 'station'] })
    },
    onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
  })

  function submit(event: FormEvent) {
    event.preventDefault()
    setShowErrors(true)
    if (Object.values(codes).some(Boolean)) return
    mutation.mutate({
      stationName: stationName.trim(),
      address: emptyToNull(address),
      phone: emptyToNull(phone),
      taxId: emptyToNull(taxId),
      currencyCode: start.currencyCode,
    })
  }

  const field = (
    id: keyof typeof codes,
    label: string,
    value: string,
    set: (value: string) => void,
    options: {
      required?: boolean
      max: number
      hint?: string
      span?: boolean
      type?: string
      placeholder?: string
    },
  ) => {
    const code = showErrors ? codes[id] : null
    return (
      <div className={options.span ? 'span2' : undefined}>
        <label className="lbl" htmlFor={`station-${id}`}>
          {label}
          {options.required ? <span className="req">*</span> : null}
        </label>
        <input
          id={`station-${id}`}
          className="field"
          type={options.type ?? 'text'}
          value={value}
          maxLength={options.max}
          placeholder={options.placeholder}
          aria-invalid={code ? true : undefined}
          onChange={(event) => set(event.target.value)}
        />
        {code ? (
          <div className="err">{t(`validation.${code}`)}</div>
        ) : options.hint ? (
          <div className="hint">{options.hint}</div>
        ) : null}
      </div>
    )
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="form-grid">
        {field('stationName', t('settings.station.name'), stationName, setStationName, {
          required: true,
          max: 120,
          span: true,
        })}
        {field('address', t('settings.station.address'), address, setAddress, {
          max: 300,
          span: true,
        })}
        {field('phone', t('settings.station.phone'), phone, setPhone, {
          max: 30,
          type: 'tel',
          placeholder: '+998 71 200 00 00',
        })}
        {field('taxId', t('settings.station.taxId'), taxId, setTaxId, {
          max: 9,
          hint: t('settings.station.taxIdHint'),
        })}
        <div className="span2">
          <span className="lbl">{t('settings.station.currency')}</span>
          <div className="kv" style={{ marginBottom: 0 }}>
            <div>
              <small>{start.currencyCode}</small>
              <b>{t('settings.station.currencyName')}</b>
            </div>
          </div>
        </div>
      </div>
      <div className="modal-actions">
        <button type="submit" className="btn btn-primary" disabled={mutation.isPending}>
          {mutation.isPending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
          {t('common.save')}
        </button>
      </div>
    </form>
  )
}

/** Shoxobcha ma'lumotlari (nomi, manzili, telefoni, STIR) */
export function AdminStationPage() {
  const { t } = useTranslation()
  const demo = import.meta.env.DEV && isDemoMode()
  const query = useQuery({
    queryKey: demo ? ['admin', 'station', 'demo'] : ['settings', 'station'],
    queryFn: () => (demo ? Promise.resolve(DEMO_STATION) : fetchStationSettings()),
    staleTime: demo ? Infinity : undefined,
  })

  return (
    <div className="view">
      <PageHead
        icon={Building2}
        color="var(--c1)"
        title={t('admin.pages.station')}
        sub={t('admin.settings.stationSub')}
      />
      {demo ? <div className="alert warn">{t('admin.crud.demoNote')}</div> : null}
      <div className="st-wrap">
        <section className="st-card">
          <h3>{t('settings.station.title')}</h3>
          <p>{t('admin.settings.stationCardSub')}</p>
          {query.isPending ? (
            <Skel height={220} />
          ) : query.isError ? (
            <div className="alert">
              {t(`errors.${toAppError(query.error).code}`)}{' '}
              <button type="button" className="link-btn" onClick={() => void query.refetch()}>
                {t('common.retry')}
              </button>
            </div>
          ) : (
            <StationForm initial={query.data} demo={demo} />
          )}
        </section>
      </div>
    </div>
  )
}
