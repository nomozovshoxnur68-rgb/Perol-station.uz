import {
  Banknote,
  CalendarClock,
  CreditCard,
  EyeOff,
  LoaderCircle,
  Lock,
  LockOpen,
  Play,
  Receipt,
  Save,
  ShieldCheck,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal, Skel } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { can } from '@/features/auth/permissions'
import { TeamStrip } from '@/features/jamoa/TeamStrip'
import { QuickIncome } from '@/features/moliya/QuickIncome'
import { TankStrip } from '@/features/rezervuar/TankStrip'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import {
  addDays,
  dateFromKey,
  formatDateTime,
  formatLongDate,
  formatTime,
  toDateKey,
} from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber, formatQuantity, formatUnit } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { parseDecimal, validateDecimal } from '@/lib/validation'
import { CashPanel } from './kunlik/CashPanel'
import { DailyLineRow } from './kunlik/DailyLineRow'
import { DailyLog } from './kunlik/DailyLog'
import {
  EMPTY_DRAFT,
  dailyInputError,
  dayState,
  lineEditable,
  previewDaily,
  type DailyInputError,
  type DailyPreview,
  type Draft,
} from './kunlik/calc'
import './kunlik/kunlik.css'
import { useKunlikSotuv, useOpenKassaShift, usePumpMeters, useSaveDailySale } from './queries'
import type { DailyLine, DailyMode, KassaFuel, KunlikDay } from './types'

/** Bitta qatorning sahifadagi hisobi: kiritilgan qiymat, narx, oldindan ko'rinish, xato */
interface LineCalc {
  line: DailyLine
  fuel: KassaFuel | undefined
  draft: Draft
  mode: DailyMode
  editable: boolean
  price: number
  /** Rahbar o'tgan kunga boshqa narx yozgan bo'lsa */
  customPrice: number | null
  value: number | null
  preview: DailyPreview | null
  error: DailyInputError | 'invalid' | null
  /** Saqlashga tayyor: qiymat yozilgan, xato yo'q */
  ready: boolean
}

function draftOf(drafts: Record<string, Draft>, line: DailyLine): Draft {
  return (
    drafts[line.key] ?? {
      ...EMPTY_DRAFT,
      mode: line.row?.mode === 'amount' ? 'amount' : 'quantity',
    }
  )
}

function calcLine(
  line: DailyLine,
  data: KunlikDay,
  drafts: Record<string, Draft>,
  showPrice: boolean,
): LineCalc {
  const fuel = data.fuels.find((item) => item.id === line.fuelId)
  const draft = draftOf(drafts, line)
  const mode: DailyMode = line.hasMeter ? 'meter' : draft.mode
  const editable = lineEditable(line, data)
  // Qulfi ochilgan yozuv saqlangan narxida qoladi; yangisi — joriy narxda
  const basePrice = line.row?.unitPrice ?? fuel?.price ?? 0
  const priceText = showPrice ? draft.price.trim() : ''
  const customPrice = priceText ? parseDecimal(priceText) : null
  const priceInvalid =
    priceText !== '' && validateDecimal(priceText, { positive: true, decimals: 2 }) !== null
  const price = customPrice ?? basePrice
  const raw = draft.value.trim()
  const fieldError =
    raw === ''
      ? null
      : validateDecimal(raw, {
          positive: mode === 'meter',
          max: 1e11,
          decimals: mode === 'amount' ? 2 : 3,
        })
  const value = raw === '' || fieldError ? null : parseDecimal(raw)
  const preview = previewDaily(mode, value, line.prevReading, price)
  const error: LineCalc['error'] =
    fieldError || priceInvalid
      ? 'invalid'
      : raw === ''
        ? null
        : dailyInputError(mode, value, line.prevReading, price)
  return {
    line,
    fuel,
    draft,
    mode,
    editable,
    price,
    customPrice,
    value,
    preview,
    error,
    ready: editable && raw !== '' && error === null && preview !== null,
  }
}

/** Smena belgisi: "Smena: Ism · Ochiq" va boshqa holatlar */
function ShiftBadge({
  data,
  opening,
  onStart,
}: {
  data: KunlikDay
  opening: boolean
  onStart: () => void
}) {
  const { t } = useTranslation()
  const { shift } = data
  if (shift.state === 'open') {
    return (
      <span className="ks-shift is-open">
        <span className="ks-pulse" aria-hidden="true" />
        {t('panels.kunlik.shift.open', { name: shift.employeeName ?? '—' })}
      </span>
    )
  }
  if (shift.state === 'scheduled') {
    return (
      <>
        <span className="ks-shift is-open">
          <CalendarClock aria-hidden="true" />
          {t('panels.kunlik.shift.scheduled', {
            name: shift.employeeName ?? '—',
            time: shift.scheduledStart ? formatTime(new Date(shift.scheduledStart)) : '—',
          })}
        </span>
        <button type="button" className="btn btn-sm" disabled={opening} onClick={onStart}>
          {opening ? (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          ) : (
            <Play aria-hidden="true" />
          )}
          {t('panels.kunlik.shift.start')}
        </button>
      </>
    )
  }
  if (shift.state === 'manager') {
    return (
      <span className="ks-shift is-manager">
        <ShieldCheck aria-hidden="true" />
        {t('panels.kunlik.shift.manager')}
      </span>
    )
  }
  return (
    <span className="ks-shift is-none">
      <UserRound aria-hidden="true" />
      {t('panels.kunlik.shift.none')}
    </span>
  )
}

interface Kpi {
  key: string
  label: string
  value: string
  unit?: string
  sub?: string
  icon: LucideIcon
  color: string
  tone?: 'ok' | 'bad' | 'muted'
}

/**
 * Kunlik sotuv (avvalgi "Kassir paneli"): har kolonka uchun kuniga BITTA yakuniy ko'rsatkich.
 *   sotilgan litr = hozirgi − oldingi;  summa = litr × narx (saqlangan paytdagi narx qoladi);
 *   kassada naqd = jami sotuv − terminal − xarajatlar.
 * Saqlanganda yozuv qulflanadi; ochish — faqat Administrator / Rahbar, sabab bilan.
 * Kassir faqat o'z smenasida (bugun) kiritadi; smenada bo'lmasa — faqat ko'radi.
 */
export function KassaPage() {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const profile = useCurrentProfile()
  const now = useNow(30_000)
  const todayKey = toDateKey(now)
  // null — har doim bugun (yarim tunda o'zi keyingi kunga o'tadi)
  const [pickedDay, setPickedDay] = useState<string | null>(null)
  const day = pickedDay !== null && pickedDay < todayKey ? pickedDay : todayKey
  const isPast = day < todayKey
  const query = useKunlikSotuv(isPast ? day : null)
  const data = query.data
  const shownDay = data?.day === day ? data : undefined
  const canPickDay = Boolean(data && (data.manager || data.seeAll))
  const meters = usePumpMeters(can(profile, 'kassa', 'create') && !isPast)
  const save = useSaveDailySale()
  const openShift = useOpenKassaShift()

  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({})
  const [draftDay, setDraftDay] = useState(day)
  const [confirming, setConfirming] = useState(false)
  const [saving, setSaving] = useState(false)
  if (draftDay !== day) {
    setDraftDay(day)
    setDrafts({})
    setServerErrors({})
  }

  // Smena vaqti kelgan (jadval bo'yicha) — sahifa ochilganda smena o'zi boshlanadi
  const autoOpened = useRef<string | null>(null)
  const startShift = openShift.mutate
  const shift = data?.shift
  const shiftDue =
    !isPast &&
    shift?.state === 'scheduled' &&
    shift.id !== null &&
    shift.scheduledStart !== null &&
    new Date(shift.scheduledStart).getTime() <= now.getTime()
  useEffect(() => {
    if (!shiftDue || !shift?.id || autoOpened.current === shift.id) return
    autoOpened.current = shift.id
    startShift()
  }, [shiftDue, shift?.id, startShift])

  const showPrice = Boolean(shownDay?.manager && isPast)
  const calcs = shownDay
    ? shownDay.lines.map((line) => calcLine(line, shownDay, drafts, showPrice))
    : []
  const ready = calcs.filter((item) => item.ready)
  const readyTotal = ready.reduce((sum, item) => sum + (item.preview?.amount ?? 0), 0)
  const anyEditable = calcs.some((item) => item.editable)
  const state = shownDay ? dayState(shownDay.lines) : null
  const blocked =
    shownDay !== undefined &&
    !shownDay.manager &&
    shownDay.canCreate &&
    !isPast &&
    shownDay.shift.state === 'none'

  const setDraft = (key: string, next: Draft) => {
    setDrafts((current) => ({ ...current, [key]: next }))
    setServerErrors((current) => {
      if (!(key in current)) return current
      const rest = { ...current }
      delete rest[key]
      return rest
    })
  }

  const askConfirm = () => {
    if (ready.length > 0 && !saving) setConfirming(true)
  }

  async function saveAll() {
    if (saving) return
    setSaving(true)
    const failed: Record<string, string> = {}
    let saved = 0
    for (const item of ready) {
      try {
        await save.mutateAsync({
          fuelId: item.line.fuelId,
          pumpId: item.line.pumpId,
          value: item.value ?? 0,
          mode: item.mode,
          day: isPast ? day : null,
          unitPrice: item.customPrice,
        })
        saved += 1
        setDrafts((current) => {
          const rest = { ...current }
          delete rest[item.line.key]
          return rest
        })
      } catch (error) {
        failed[item.line.key] = t(`errors.${toAppError(error).code}`)
      }
    }
    setServerErrors((current) => ({ ...current, ...failed }))
    setSaving(false)
    setConfirming(false)
    const failedCount = Object.keys(failed).length
    if (saved > 0) toast(t('panels.kunlik.saved', { n: saved }))
    if (failedCount > 0) toast(t('panels.kunlik.failed', { n: failedCount }), true)
  }

  // Kolonkalarni yoqilg'i bo'yicha guruhlash (tartib — serverdagidek)
  const groups: { fuelId: string; fuel: KassaFuel | undefined; items: LineCalc[] }[] = []
  for (const item of calcs) {
    const last = groups[groups.length - 1]
    if (last && last.fuelId === item.line.fuelId) last.items.push(item)
    else groups.push({ fuelId: item.line.fuelId, fuel: item.fuel, items: [item] })
  }

  const kpis: Kpi[] = shownDay
    ? [
        {
          key: 'sales',
          label: t('panels.kunlik.kpi.sales'),
          value: formatNumber(shownDay.salesTotal),
          unit: t('panels.som'),
          sub: state
            ? t('panels.kunlik.kpi.salesSub', { done: state.done, total: state.total })
            : '',
          icon: Receipt,
          color: 'var(--c1)',
        },
        {
          key: 'terminal',
          label: t('panels.kunlik.kpi.terminal'),
          value: formatNumber(shownDay.terminalNet),
          unit: t('panels.som'),
          sub: t('panels.terminal.countN', {
            n: shownDay.terminal.reduce((sum, line) => sum + line.count, 0),
          }),
          icon: CreditCard,
          color: 'var(--c2)',
        },
        shownDay.cashInTill === null
          ? {
              key: 'cash',
              label: t('panels.kunlik.kpi.cash'),
              value: t('panels.kassa.blindShort'),
              sub: t('panels.kunlik.kpi.cashBlind'),
              icon: EyeOff,
              color: 'var(--muted)',
              tone: 'muted',
            }
          : {
              key: 'cash',
              label: t('panels.kunlik.kpi.cash'),
              value: `${shownDay.cashInTill < 0 ? '−' : ''}${formatNumber(Math.abs(shownDay.cashInTill))}`,
              unit: t('panels.som'),
              sub: t('panels.kunlik.kpi.cashSub'),
              icon: Banknote,
              color: 'var(--ok)',
              tone: shownDay.cashInTill < 0 ? 'bad' : 'ok',
            },
        {
          key: 'state',
          label: t('panels.kunlik.kpi.state'),
          value:
            state?.state === 'locked'
              ? t('panels.kunlik.kpi.locked')
              : state?.state === 'empty'
                ? t('panels.kunlik.kpi.empty')
                : t('panels.kunlik.kpi.open'),
          sub:
            state && state.reopened > 0
              ? t('panels.kunlik.kpi.reopened', { n: state.reopened })
              : state
                ? t('panels.kunlik.kpi.lockedOf', { done: state.done, total: state.total })
                : '',
          icon: state?.state === 'locked' ? Lock : LockOpen,
          color: state?.state === 'locked' ? 'var(--ok)' : 'var(--warn)',
          tone: state?.state === 'locked' ? 'ok' : undefined,
        },
      ]
    : []

  return (
    <div className="view ks">
      <div className="ks-hero">
        <div className="ks-hero-main">
          <div className="ks-hero-ico">
            <Receipt aria-hidden="true" />
          </div>
          <div>
            <h1>{t('nav.kassa')}</h1>
            <div className="ks-hero-sub">
              <span>{formatLongDate(dateFromKey(day), language)}</span>
              {shownDay ? (
                <ShiftBadge
                  data={shownDay}
                  opening={openShift.isPending}
                  onStart={() => startShift()}
                />
              ) : null}
            </div>
          </div>
        </div>
        <div className="ks-hero-tools">
          {canPickDay ? (
            <>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setPickedDay(toDateKey(addDays(dateFromKey(day), -1)))}
              >
                {t('panels.prevDay')}
              </button>
              <input
                type="date"
                className="field"
                value={day}
                max={todayKey}
                aria-label={t('panels.day')}
                onChange={(event) => {
                  const next = event.target.value
                  if (next && next <= todayKey) setPickedDay(next === todayKey ? null : next)
                }}
              />
              {isPast ? (
                <button type="button" className="btn btn-sm" onClick={() => setPickedDay(null)}>
                  {t('panels.today')}
                </button>
              ) : null}
            </>
          ) : (
            <span className="ks-shift is-manager">{t('panels.kassa.onlyToday')}</span>
          )}
        </div>
      </div>

      {isPast && shownDay?.manager ? (
        <div className="alert info">{t('panels.kunlik.pastNote')}</div>
      ) : null}

      {query.isPending ? (
        <Skel height={460} />
      ) : query.isError && !shownDay ? (
        <div className="alert">
          {t(`errors.${toAppError(query.error).code}`)}{' '}
          <button type="button" className="link-btn" onClick={() => void query.refetch()}>
            {t('common.retry')}
          </button>
        </div>
      ) : shownDay ? (
        <>
          <div className="ks-kpis">
            {kpis.map((kpi) => (
              <div
                key={kpi.key}
                className={cn('card ks-kpi', kpi.tone && `tone-${kpi.tone}`)}
                style={{ '--k': kpi.color } as CSSProperties}
              >
                <div className="ks-kpi-top">
                  <span>{kpi.label}</span>
                  <kpi.icon aria-hidden="true" />
                </div>
                <div className="ks-kpi-value">
                  {kpi.key === 'state' ? <span className="ks-state">{kpi.value}</span> : kpi.value}
                  {kpi.unit ? <small>{kpi.unit}</small> : null}
                </div>
                {kpi.sub ? <div className="ks-kpi-sub">{kpi.sub}</div> : null}
              </div>
            ))}
          </div>

          <div className="ks-layout">
            <div className="card ks-counter">
              <div className="ks-counter-head">
                <div>
                  <h2>
                    {t('panels.kunlik.counter.title')}
                    <span className="ks-once">
                      <Lock aria-hidden="true" />
                      {t('panels.kunlik.counter.once')}
                    </span>
                  </h2>
                  <div className="muted sm">
                    {shownDay.manager
                      ? t('panels.kunlik.counter.subManager')
                      : t('panels.kunlik.counter.sub')}
                  </div>
                </div>
              </div>

              {blocked ? (
                <div className="ks-blocked" role="status">
                  <CalendarClock aria-hidden="true" />
                  <div>
                    <b>{t('panels.kunlik.shift.blockedTitle')}</b>
                    <p>{t('panels.kunlik.shift.blockedText')}</p>
                    {shownDay.shift.nextStart ? (
                      <p>
                        {t('panels.kunlik.shift.next', {
                          when: formatDateTime(new Date(shownDay.shift.nextStart), language, now),
                        })}
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {groups.length === 0 ? (
                <div className="empty">{t('panels.kunlik.counter.noLines')}</div>
              ) : (
                <div className="ks-fuels">
                  {groups.map((group) => (
                    <div
                      key={group.fuelId}
                      className="ks-fuel"
                      style={{ '--k': `var(--c${group.fuel?.colorSlot ?? 8})` } as CSSProperties}
                    >
                      <div className="ks-fuel-head">
                        <span className="ks-fuel-name">
                          <i aria-hidden="true" />
                          {group.fuel?.name[language] ?? '—'}
                        </span>
                        {group.fuel ? (
                          <span className="ks-fuel-price">
                            {t('panels.kunlik.counter.pricePer', {
                              unit: formatUnit(group.fuel.unit, language),
                            })}{' '}
                            <b>{formatNumber(group.fuel.price, 2)}</b> {t('panels.som')}
                          </span>
                        ) : null}
                      </div>
                      {group.items.map((item) => (
                        <DailyLineRow
                          key={item.line.key}
                          line={item.line}
                          unit={group.fuel?.unit ?? 'l'}
                          price={item.price}
                          editable={item.editable && !saving}
                          draft={item.draft}
                          onDraft={(next) => setDraft(item.line.key, next)}
                          onEnter={askConfirm}
                          preview={item.preview}
                          error={item.error}
                          serverError={serverErrors[item.line.key] ?? null}
                          device={
                            isPast
                              ? undefined
                              : meters.data?.find((meter) => meter.pumpId === item.line.pumpId)
                          }
                          showPrice={showPrice}
                        />
                      ))}
                    </div>
                  ))}
                </div>
              )}

              {anyEditable ? (
                <div className="ks-savebar">
                  <div className="ks-savebar-sum">
                    {ready.length > 0 ? (
                      <>
                        <span>{t('panels.kunlik.counter.readyN', { n: ready.length })}</span>
                        <b>
                          {formatNumber(readyTotal)} {t('panels.som')}
                        </b>
                      </>
                    ) : (
                      <span>{t('panels.kunlik.counter.saveHint')}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary ks-save"
                    disabled={ready.length === 0 || saving}
                    onClick={askConfirm}
                  >
                    {saving ? (
                      <LoaderCircle className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Save aria-hidden="true" />
                    )}
                    {t('panels.kunlik.counter.save')}
                    {ready.length > 1 ? ` (${ready.length})` : ''}
                    <kbd aria-hidden="true">Enter</kbd>
                  </button>
                </div>
              ) : null}
            </div>

            <div className="ks-side">
              <CashPanel data={shownDay} isPast={isPast} />
            </div>
          </div>

          <div className="card">
            <div className="section-head">
              <div>
                <h2 className="section-title">{t('panels.kunlik.log.title')}</h2>
                <div className="muted sm">
                  {shownDay.manager
                    ? t('panels.kunlik.log.subManager')
                    : t('panels.kunlik.log.sub')}
                </div>
              </div>
            </div>
            <DailyLog data={shownDay} />
          </div>

          {isPast ? null : (
            <>
              <TeamStrip />
              <QuickIncome />
              <TankStrip />
            </>
          )}
        </>
      ) : (
        <Skel height={460} />
      )}

      <Modal
        open={confirming}
        onClose={() => {
          if (!saving) setConfirming(false)
        }}
        title={t('panels.kunlik.confirm.title')}
        sub={t('panels.kunlik.confirm.sub')}
        footer={
          <>
            <button
              type="button"
              className="btn"
              disabled={saving}
              onClick={() => setConfirming(false)}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              data-autofocus
              disabled={saving || ready.length === 0}
              onClick={() => void saveAll()}
            >
              {saving ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <Lock aria-hidden="true" />
              )}
              {t('panels.kunlik.confirm.ok')}
            </button>
          </>
        }
      >
        <div className="ks-confirm">
          {ready.map((item) => (
            <div
              key={item.line.key}
              className="ks-confirm-row"
              style={{ '--k': `var(--c${item.fuel?.colorSlot ?? 8})` } as CSSProperties}
            >
              <span>
                <strong>{item.line.pumpName ?? t('panels.kunlik.counter.noPump')}</strong>{' '}
                <span className="muted">· {item.fuel?.name[language] ?? '—'}</span>
              </span>
              <b>
                {formatNumber(item.preview?.amount ?? 0)} {t('panels.som')}
              </b>
              <small>
                {item.mode === 'meter'
                  ? `${formatNumber(item.line.prevReading ?? 0, 3)} → ${formatNumber(item.value ?? 0, 3)} · `
                  : ''}
                {formatQuantity(item.preview?.quantity ?? 0, item.fuel?.unit ?? 'l', language)} ×{' '}
                {formatNumber(item.price, 2)}
              </small>
            </div>
          ))}
          <div className="ks-confirm-total">
            <span>{t('panels.kunlik.confirm.total')}</span>
            <b>
              {formatNumber(readyTotal)} {t('panels.som')}
            </b>
          </div>
        </div>
      </Modal>
    </div>
  )
}
