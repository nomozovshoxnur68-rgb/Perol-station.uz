import {
  ArrowUpRight,
  Banknote,
  CalendarClock,
  CreditCard,
  EyeOff,
  LoaderCircle,
  Lock,
  LockOpen,
  Receipt,
  Save,
  Tag,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { panelPath } from '@/app/navigation'
import { Modal, Skel } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { can, canAccess, canSeeAll } from '@/features/auth/permissions'
import { TeamStrip } from '@/features/jamoa/TeamStrip'
import { QuickIncome } from '@/features/moliya/QuickIncome'
import { PriceDialog } from '@/features/narx/PriceDialog'
import { useSavePriceMark } from '@/features/narx/queries'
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
import { useDayParam } from '@/lib/dayParam'
import { toAppError } from '@/lib/errors'
import { formatNumber, formatQuantity, formatUnit } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { parseDecimal, validateDecimal } from '@/lib/validation'
import { CashPanel } from './kunlik/CashPanel'
import { DailyLineRow, type LineMark } from './kunlik/DailyLineRow'
import { DailyLog } from './kunlik/DailyLog'
import { PartsList } from './kunlik/PartsList'
import { ShiftBadge } from './kunlik/ShiftBadge'
import {
  EMPTY_DRAFT,
  activeChanges,
  dailyInputError,
  dayState,
  estimateStep,
  lineEditable,
  markField,
  markProblem,
  previewSteps,
  stepOf,
  withoutEstimates,
  type DailyInputError,
  type DailyPreview,
  type Draft,
  type MarkField,
} from './kunlik/calc'
import './kunlik/kunlik.css'
import { useKunlikSotuv, useOpenKassaShift, usePumpMeters, useSaveDailySale } from './queries'
import type {
  DailyLine,
  DailyMode,
  DayPriceChange,
  KassaFuel,
  KunlikDay,
  LinePriceChange,
  MarkSource,
} from './types'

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
  /** Narx o'zgargan paytdagi ko'rsatkichlar */
  marks: MarkField[]
  markIssue: { id: string; error: 'markRequired' | 'markRange' } | null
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
  const priceText = showPrice ? draft.price.trim() : ''
  const customPrice = priceText ? parseDecimal(priceText) : null
  const priceInvalid =
    priceText !== '' && validateDecimal(priceText, { positive: true, decimals: 2 }) !== null
  const changes = activeChanges(line, draft.untilNow)
  // Bitta narx: rahbar yozgani yoki narx tarixidan oldin saqlangan eski yozuvniki
  const fixedPrice =
    customPrice ??
    (line.row && (line.row.manualPrice || (line.row.parts.length === 0 && changes.length === 0))
      ? line.row.unitPrice
      : null)
  // Aks holda — oldingi ko'rsatkich paytidagi narx va undan keyingi har o'zgarish
  const basePrice = fixedPrice ?? line.prices?.basePrice ?? fuel?.price ?? 0
  const fields = (list: readonly LinePriceChange[]) =>
    list.map((change) => markField(change, mode, draft, data.manager))
  const asked = editable && fixedPrice === null ? fields(changes) : []
  // Qulflangan yozuvda — undan keyin o'zgargan narx: raqam ertangi hisob uchun yozib qo'yiladi
  const marks = line.row?.isLocked
    ? fields(line.prices?.changes ?? []).filter((field) => data.canEnter || field.change.mark)
    : asked
  const steps = asked.map(stepOf)
  const price = steps[steps.length - 1]?.change.price ?? basePrice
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
  const preview = previewSteps(mode, value, line.prevReading, basePrice, steps)
  const markIssue = markProblem(mode, value, line.prevReading, steps)
  const error: LineCalc['error'] =
    fieldError || priceInvalid
      ? 'invalid'
      : raw === ''
        ? null
        : (dailyInputError(mode, value, line.prevReading, price) ?? markIssue?.error ?? null)
  return {
    line,
    fuel,
    draft,
    mode,
    editable,
    price,
    customPrice,
    marks,
    markIssue,
    value,
    preview,
    error,
    ready: editable && raw !== '' && error === null && preview !== null,
  }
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
  /** Shu raqam qayerdan keladi: o'sha panelning shu kuni */
  link?: string
}

/**
 * Kunlik sotuv (avvalgi "Kassir paneli"): har kolonka uchun kuniga BITTA yakuniy ko'rsatkich.
 *   sotilgan litr = hozirgi − oldingi;  summa = litr × narx (o'sha paytdagi narx qoladi);
 *   kun davomida narx o'zgarsa — o'zgargan paytdagi ko'rsatkichgacha eski, keyin yangi narxda;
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
  const [pickedDay, setPickedDay] = useDayParam(
    todayKey,
    canSeeAll(profile, 'kassa') || can(profile, 'kassa', 'edit'),
  )
  const day = pickedDay ?? todayKey
  const isPast = day < todayKey
  const query = useKunlikSotuv(isPast ? day : null)
  const data = query.data
  const shownDay = data?.day === day ? data : undefined
  const canPickDay = Boolean(data && (data.manager || data.seeAll))
  const meters = usePumpMeters(can(profile, 'kassa', 'create') && !isPast)
  const save = useSaveDailySale()
  const openShift = useOpenKassaShift()
  const saveMark = useSavePriceMark()

  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({})
  const [draftDay, setDraftDay] = useState(day)
  const [confirming, setConfirming] = useState(false)
  const [saving, setSaving] = useState(false)
  const [pricing, setPricing] = useState<string | null>(null)
  const [savingMark, setSavingMark] = useState<string | null>(null)
  const [markErrors, setMarkErrors] = useState<Record<string, string>>({})
  if (draftDay !== day) {
    setDraftDay(day)
    setDrafts({})
    setServerErrors({})
    setMarkErrors({})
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

  /** Narx o'zgargan paytdagi ko'rsatkich: hozircha faqat sahifada */
  const setMark = (item: LineCalc, field: MarkField, value: string, source: MarkSource) => {
    setDraft(item.line.key, {
      ...item.draft,
      marks: { ...item.draft.marks, [field.change.id]: { value, source, mode: field.mode } },
    })
    setMarkErrors((current) => {
      const rest = { ...current }
      delete rest[`${item.line.key}|${field.change.id}`]
      return rest
    })
  }

  /** "Yozib qo'yish" — kun oxirini kutmasdan, narx o'zgargan paytda */
  const storeMark = (item: LineCalc, field: MarkField) => {
    if (field.value === null || savingMark !== null) return
    const key = `${item.line.key}|${field.change.id}`
    setSavingMark(key)
    saveMark.mutate(
      {
        changeId: field.change.id,
        pumpId: item.line.pumpId,
        value: field.value,
        mode: field.mode,
        source: field.source,
      },
      {
        onSuccess: () => {
          toast(t('panels.kunlik.price.markSaved'))
          setDrafts((current) => {
            const draft = current[item.line.key]
            if (!draft) return current
            const marks = { ...draft.marks }
            delete marks[field.change.id]
            return { ...current, [item.line.key]: { ...draft, marks } }
          })
        },
        onError: (error) =>
          setMarkErrors((current) => ({
            ...current,
            [key]: t(`errors.${toAppError(error).code}`),
          })),
        onSettled: () => setSavingMark(null),
      },
    )
  }

  const lineMarks = (item: LineCalc): LineMark[] =>
    item.marks.map((field) => {
      const key = `${item.line.key}|${field.change.id}`
      const prices = item.line.prices
      // Yangi yozuvda hisob hozirgacha, qayta kiritishda — avvalgi saqlangan vaqtgacha
      const until =
        !isPast && (!item.line.row || item.draft.untilNow)
          ? now.toISOString()
          : (prices?.until ?? now.toISOString())
      return {
        field,
        estimate: prices
          ? estimateStep(item.marks, field.change.id, item.line.prevReading, item.value, {
              prevAt: prices.prevAt,
              until,
            })
          : null,
        saving: savingMark === key,
        serverError: markErrors[key] ?? null,
      }
    })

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
          marks: item.marks.flatMap((field) =>
            field.dirty && field.value !== null
              ? [
                  {
                    changeId: field.change.id,
                    value: field.value,
                    mode: field.mode,
                    source: field.source,
                  },
                ]
              : [],
          ),
          untilNow: item.draft.untilNow,
        })
        saved += 1
        setDrafts((current) => {
          const rest = { ...current }
          delete rest[item.line.key]
          return rest
        })
      } catch (error) {
        const { code } = toAppError(error)
        failed[item.line.key] = t(`errors.${code}`)
        // Sahifa ochiq turganda narx o'zgargan — yangi o'zgarish qatorda ko'rinsin
        if (code === 'priceMarkRequired') void query.refetch()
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

  /** Shu kundagi narx: bugun — joriy, o'tgan kunda — o'sha kundagi oxirgi narx */
  const dayPrice = (fuel: KassaFuel, items: readonly LineCalc[]): number => {
    if (!isPast) return fuel.price
    const changed = shownDay?.priceChanges.filter((change) => change.fuelId === fuel.id) ?? []
    const last = changed[changed.length - 1]
    if (last) return last.price
    for (const { line } of items) {
      const { row } = line
      const known =
        row && !row.manualPrice
          ? (row.parts[row.parts.length - 1]?.price ?? row.unitPrice)
          : line.prices?.basePrice
      if (known) return known
    }
    return fuel.price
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
          ...(canAccess(profile, 'terminal') ? { link: panelPath('terminal', day) } : {}),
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
                  shift={shownDay.shift}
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
                  {kpi.link ? (
                    <Link
                      className="btn btn-sm btn-icon"
                      to={kpi.link}
                      aria-label={t('nav.terminal')}
                      title={t('nav.terminal')}
                    >
                      <ArrowUpRight aria-hidden="true" />
                    </Link>
                  ) : (
                    <kpi.icon aria-hidden="true" />
                  )}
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
                            <b>{formatNumber(dayPrice(group.fuel, group.items), 2)}</b>{' '}
                            {t('panels.som')}
                            {shownDay.canPrice && !isPast ? (
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => setPricing(group.fuelId)}
                              >
                                <Tag aria-hidden="true" />
                                {t('narx.change')}
                              </button>
                            ) : null}
                          </span>
                        ) : null}
                      </div>
                      <PriceTimeline
                        changes={shownDay.priceChanges.filter(
                          (change) => change.fuelId === group.fuelId,
                        )}
                      />
                      {group.items.map((item) => (
                        <DailyLineRow
                          key={item.line.key}
                          line={item.line}
                          unit={group.fuel?.unit ?? 'l'}
                          price={item.price}
                          editable={item.editable && !saving}
                          draft={item.draft}
                          onDraft={(next) =>
                            setDraft(
                              item.line.key,
                              next.value === item.draft.value &&
                                next.untilNow === item.draft.untilNow
                                ? next
                                : { ...next, marks: withoutEstimates(next.marks) },
                            )
                          }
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
                          day={day}
                          marks={lineMarks(item)}
                          markIssue={item.markIssue}
                          canMark={shownDay.canEnter && !saving}
                          onMark={(field, value, source) => setMark(item, field, value, source)}
                          onMarkSave={(field) => storeMark(item, field)}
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
                {formatQuantity(item.preview?.quantity ?? 0, item.fuel?.unit ?? 'l', language)}
                {(item.preview?.parts.length ?? 0) > 1 ? null : ` × ${formatNumber(item.price, 2)}`}
              </small>
              <PartsList parts={item.preview?.parts ?? []} unit={item.fuel?.unit ?? 'l'} />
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

      {pricing ? <PriceDialog fuelId={pricing} onClose={() => setPricing(null)} /> : null}
    </div>
  )
}

/** Shu kundagi narx o'zgarishlari: "14:30 · 4 300 → 4 500 · Rustam" */
function PriceTimeline({ changes }: { changes: readonly DayPriceChange[] }) {
  const { t } = useTranslation()
  if (changes.length === 0) return null
  return (
    <ul className="ks-timeline" aria-label={t('panels.kunlik.price.timeline')}>
      {changes.map((change) => (
        <li key={change.id}>
          <b>{formatTime(new Date(change.startsAt))}</b>
          <span className="num">
            {formatNumber(change.oldPrice, 2)} → <b>{formatNumber(change.price, 2)}</b>
          </span>
          {change.byName ? <span className="muted">{change.byName}</span> : null}
        </li>
      ))}
    </ul>
  )
}
