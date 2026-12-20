import {
  Banknote,
  CalendarClock,
  CircleCheck,
  CloudOff,
  Coins,
  EyeOff,
  History,
  LoaderCircle,
  Lock,
  LockOpen,
  Minus,
  PencilLine,
  Plus,
  Scale,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal, Skel } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { can, canSeeAll } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { ShiftBadge } from '@/features/panels/kunlik/ShiftBadge'
import '@/features/panels/kunlik/kunlik.css'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import {
  addDays,
  dateFromKey,
  formatDateTime,
  formatDayMonth,
  formatLongDate,
  formatShortWeekday,
  formatTime,
  toDateKey,
} from '@/lib/dates'
import { useDayParam } from '@/lib/dayParam'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import {
  countsToDraft,
  draftToCounts,
  gapTone,
  pieceCount,
  stepPieces,
  sumCounts,
  type CountDraft,
} from './calc'
import './naqd.css'
import { useEditNaqd, useNaqdPul, useSaveNaqd } from './queries'
import type { CashCount, Counts, ExpectedCash, NaqdDay } from './types'

interface Draft {
  notes: CountDraft
  coins: CountDraft
  note: string
}
const EMPTY_DRAFT: Draft = { notes: {}, coins: {}, note: '' }

type SaveState = 'idle' | 'saving' | 'saved' | 'error'

const AUTOSAVE_MS = 800

const signed = (value: number) =>
  `${value < 0 ? '−' : value > 0 ? '+' : ''}${formatNumber(Math.abs(value))}`

/** Kupyura rangi: kattasi — to'qroq (fuel palitrasidan) */
const noteColor = (index: number) => `var(--c${(index % 8) + 1})`

function draftOf(count: CashCount | null): Draft {
  if (!count || count.hidden) return EMPTY_DRAFT
  return {
    notes: countsToDraft(count.notes),
    coins: countsToDraft(count.coins),
    note: count.note ?? '',
  }
}

// ── Kupyuralar jadvali ──────────────────────────────────────────────────────

/** Bitta tur (banknota yoki tanga): har qatorda kupyura, − / soni / +, summa */
function DenomGrid({
  kind,
  list,
  values,
  invalid,
  readOnly,
  onChange,
  onEnter,
  idPrefix,
}: {
  kind: 'notes' | 'coins'
  list: readonly number[]
  values: CountDraft
  invalid: readonly string[]
  readOnly: boolean
  onChange?: (next: CountDraft) => void
  onEnter?: (key: string) => void
  idPrefix: string
}) {
  const { t } = useTranslation()
  const set = (key: string, text: string) => onChange?.({ ...values, [key]: text })
  return (
    <div className={cn('np-grid', kind === 'coins' && 'is-coins')}>
      {list.map((note, index) => {
        const key = String(note)
        const text = values[key] ?? ''
        const bad = invalid.includes(key)
        const pieces = bad ? 0 : Number(text.replace(/\s+/g, '') || 0)
        const label = formatNumber(note)
        if (readOnly && pieces === 0) return null
        return (
          <div
            key={key}
            className={cn('np-row', pieces > 0 && 'has-value', bad && 'is-bad')}
            style={{ '--k': noteColor(kind === 'coins' ? index + 3 : index) } as CSSProperties}
          >
            <label className="np-note" htmlFor={`${idPrefix}-${kind}-${key}`}>
              {kind === 'coins' ? <Coins aria-hidden="true" /> : <Banknote aria-hidden="true" />}
              <b className="num">{label}</b>
            </label>
            {readOnly ? (
              <span className="np-pieces num">× {formatNumber(pieces)}</span>
            ) : (
              <div className="np-stepper">
                <button
                  type="button"
                  className="btn btn-icon np-step"
                  aria-label={t('naqd.counter.minus', { note: label })}
                  tabIndex={-1}
                  disabled={pieces === 0}
                  onClick={() => set(key, stepPieces(text, -1))}
                >
                  <Minus aria-hidden="true" />
                </button>
                <input
                  id={`${idPrefix}-${kind}-${key}`}
                  className="field num np-input"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="0"
                  aria-label={t('naqd.counter.field', { note: label })}
                  aria-invalid={bad || undefined}
                  value={text}
                  onChange={(event) => set(key, event.target.value)}
                  onFocus={(event) => event.target.select()}
                  onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      onEnter?.(`${kind}-${key}`)
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn btn-icon np-step"
                  aria-label={t('naqd.counter.plus', { note: label })}
                  tabIndex={-1}
                  onClick={() => set(key, stepPieces(text, 1))}
                >
                  <Plus aria-hidden="true" />
                </button>
              </div>
            )}
            <span className={cn('np-sub num', pieces === 0 && 'is-zero')}>
              {pieces > 0 ? formatNumber(note * pieces) : '—'}
            </span>
          </div>
        )
      })}
    </div>
  )
}

/** Banknotalar + tangalar (+ jami) — faqat ko'rish uchun */
function CountView({
  count,
  notes,
  coins,
}: {
  count: CashCount
  notes: number[]
  coins: number[]
}) {
  const { t } = useTranslation()
  const hasCoins = pieceCount(count.coins) > 0
  return (
    <div className="np-view">
      <DenomGrid
        kind="notes"
        list={notes}
        values={countsToDraft(count.notes)}
        invalid={[]}
        readOnly
        idPrefix="view"
      />
      {hasCoins ? (
        <>
          <div className="np-group-title">{t('naqd.counter.coins')}</div>
          <DenomGrid
            kind="coins"
            list={coins}
            values={countsToDraft(count.coins)}
            invalid={[]}
            readOnly
            idPrefix="view"
          />
        </>
      ) : null}
      {pieceCount(count.notes) + pieceCount(count.coins) === 0 ? (
        <p className="muted sm np-empty">{t('naqd.counter.zero')}</p>
      ) : null}
      {count.note ? <p className="np-note-text">{count.note}</p> : null}
    </div>
  )
}

// ── Yon kartalar ────────────────────────────────────────────────────────────

/** Rahbar uchun: tizim hisoblagan summa bilan sanalgan pul */
function CompareCard({ expected, counted }: { expected: ExpectedCash; counted: number | null }) {
  const { t } = useTranslation()
  const rows = (
    [
      { key: 'opening', value: expected.opening ?? 0, sign: 1 },
      { key: 'fuel', value: expected.fuelCash, sign: 1 },
      { key: 'income', value: expected.incomeCash, sign: 1 },
      { key: 'expense', value: expected.expenseCash, sign: -1 },
      { key: 'cashIn', value: expected.cashIn, sign: 1 },
      { key: 'cashOut', value: expected.cashOut, sign: -1 },
      { key: 'credit', value: expected.creditCash, sign: 1 },
    ] as const
  ).filter((row) => row.key === 'opening' || row.key === 'fuel' || row.value !== 0)
  const gap = counted === null ? null : counted - expected.expected
  const tone = gap === null ? null : gapTone(gap)
  return (
    <div className="card np-compare">
      <div className="section-head">
        <div>
          <h2 className="section-title">
            <Scale aria-hidden="true" /> {t('naqd.compare.title')}
          </h2>
          <div className="muted sm">{t('naqd.compare.sub')}</div>
        </div>
      </div>
      <div className="ks-cash-rows">
        {rows.map((row) => (
          <div key={row.key} className="ks-cash-row np-cash-row">
            <span className="ks-cash-label">
              <span className={`ks-sign ${row.sign < 0 ? 'minus' : 'plus'}`} aria-hidden="true">
                {row.sign < 0 ? '−' : '+'}
              </span>
              {t(`naqd.compare.${row.key}`)}
            </span>
            <span className="ks-cash-value">{formatNumber(row.value)}</span>
          </div>
        ))}
      </div>
      <div className="np-eq">
        <span>{t('naqd.compare.expected')}</span>
        <b className="num">
          {formatNumber(expected.expected)} <small>{t('panels.som')}</small>
        </b>
      </div>
      <div className="np-eq">
        <span>{t('naqd.compare.counted')}</span>
        <b className="num">
          {counted === null ? t('naqd.compare.notCounted') : formatNumber(counted)}
          {counted === null ? null : <small> {t('panels.som')}</small>}
        </b>
      </div>
      {gap !== null && tone ? (
        <div className={cn('ks-cash-result np-gap', `is-${tone}`)}>
          <small>{t('naqd.compare.gap')}</small>
          <strong className="num">
            {signed(gap)} <small>{t('panels.som')}</small>
          </strong>
          <span>
            {tone === 'ok'
              ? t('naqd.compare.ok')
              : t(`naqd.compare.${tone}`, { amount: formatNumber(Math.abs(gap)) })}
          </span>
        </div>
      ) : null}
      <div className="ks-cash-foot">
        {expected.opening === null ? <div>{t('naqd.compare.noOpening')}</div> : null}
        <div>{t('naqd.compare.formula')}</div>
      </div>
    </div>
  )
}

/** Kassir uchun: ko'r sanoq nima ekanini tushuntiradi */
function BlindCard() {
  const { t } = useTranslation()
  return (
    <div className="card np-blind">
      <div className="section-head">
        <div>
          <h2 className="section-title">
            <EyeOff aria-hidden="true" /> {t('naqd.blind.title')}
          </h2>
        </div>
      </div>
      <p className="muted sm">{t('naqd.blind.text')}</p>
      <ol className="np-steps">
        <li>{t('naqd.blind.step1')}</li>
        <li>{t('naqd.blind.step2')}</li>
        <li>{t('naqd.blind.step3')}</li>
      </ol>
    </div>
  )
}

/** Kim, qachon sanadi va qulfladi; administrator o'zgartirishlari tarixi */
function InfoCard({
  count,
  canEdit,
  onEdit,
}: {
  count: CashCount
  canEdit: boolean
  onEdit: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const now = useNow(60_000)
  const at = (iso: string | null) => (iso ? formatDateTime(new Date(iso), language, now) : '—')
  return (
    <div className="card np-info">
      <div className="section-head">
        <div>
          <h2 className="section-title">{t('naqd.info.title')}</h2>
        </div>
        {canEdit ? (
          <button type="button" className="btn btn-sm" onClick={onEdit}>
            <PencilLine aria-hidden="true" />
            {t('naqd.info.edit')}
          </button>
        ) : null}
      </div>
      <dl className="np-facts">
        <div>
          <dt>{t('naqd.info.counted')}</dt>
          <dd>{count.countedBy ?? '—'}</dd>
        </div>
        <div>
          <dt>{t('naqd.info.updated')}</dt>
          <dd>{at(count.updatedAt)}</dd>
        </div>
        {count.status === 'locked' ? (
          <div>
            <dt>{t('naqd.info.locked')}</dt>
            <dd>
              {at(count.lockedAt)}
              {count.lockSource ? (
                <small className={cn('np-src', count.lockSource !== 'manual' && 'is-auto')}>
                  {t(`naqd.state.source.${count.lockSource}`)}
                </small>
              ) : null}
            </dd>
          </div>
        ) : null}
      </dl>
      {count.editCount > 0 ? (
        <div className="alert warn np-edited">
          <PencilLine aria-hidden="true" />
          <span>
            {t('naqd.info.edited', { n: count.editCount })}
            {count.editReason ? ` — ${count.editReason}` : ''}
          </span>
        </div>
      ) : null}
      {count.history.length > 0 ? (
        <>
          <div className="np-group-title">
            <History aria-hidden="true" /> {t('naqd.info.history')}
          </div>
          <ul className="np-history">
            {[...count.history].reverse().map((entry, index) => (
              <li key={`${entry.at}-${index}`}>
                <div>
                  <b className="num">
                    {t('naqd.info.change', {
                      before: formatNumber(entry.before),
                      after: formatNumber(entry.after),
                    })}
                  </b>
                  <small className="muted">
                    {entry.by ?? '—'} · {at(entry.at)}
                  </small>
                </div>
                <p>{entry.reason}</p>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  )
}

// ── Administrator: o'zgartirish oynasi ──────────────────────────────────────

function EditModal({
  count,
  notes,
  coins,
  onClose,
}: {
  count: CashCount
  notes: number[]
  coins: number[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const edit = useEditNaqd()
  const [draft, setDraft] = useState<Draft>(() => draftOf(count))
  const [reason, setReason] = useState('')
  const [shown, setShown] = useState(false)
  const parsedNotes = draftToCounts(draft.notes, notes)
  const parsedCoins = draftToCounts(draft.coins, coins)
  const invalid = [...parsedNotes.invalid, ...parsedCoins.invalid]
  const total = sumCounts(parsedNotes.counts) + sumCounts(parsedCoins.counts)
  const reasonBad = reason.trim().length < 3

  function submit() {
    setShown(true)
    if (invalid.length > 0 || reasonBad || edit.isPending) return
    edit.mutate(
      {
        id: count.id,
        notes: parsedNotes.counts,
        coins: parsedCoins.counts,
        reason: reason.trim(),
        note: draft.note.trim() || null,
      },
      {
        onSuccess: () => {
          toast(t('naqd.edit.saved'))
          onClose()
        },
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      },
    )
  }

  return (
    <Modal
      open
      wide
      onClose={() => {
        if (!edit.isPending) onClose()
      }}
      title={t('naqd.edit.title')}
      sub={t('naqd.edit.sub')}
      footer={
        <>
          <button type="button" className="btn" disabled={edit.isPending} onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={edit.isPending}
            onClick={submit}
          >
            {edit.isPending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <PencilLine aria-hidden="true" />
            )}
            {t('naqd.edit.save')}
          </button>
        </>
      }
    >
      <div className="np-edit-sum">
        <span>
          {t('naqd.edit.before')} <b className="num">{formatNumber(count.total)}</b>
        </span>
        <span>
          {t('naqd.edit.after')} <b className="num">{formatNumber(total)}</b>
        </span>
        <span className={cn('np-delta', total !== count.total && 'is-changed')}>
          {signed(total - count.total)}
        </span>
      </div>
      <div className="np-group-title">{t('naqd.counter.notes')}</div>
      <DenomGrid
        kind="notes"
        list={notes}
        values={draft.notes}
        invalid={parsedNotes.invalid}
        readOnly={false}
        onChange={(next) => setDraft({ ...draft, notes: next })}
        idPrefix="edit"
      />
      <div className="np-group-title">{t('naqd.counter.coins')}</div>
      <DenomGrid
        kind="coins"
        list={coins}
        values={draft.coins}
        invalid={parsedCoins.invalid}
        readOnly={false}
        onChange={(next) => setDraft({ ...draft, coins: next })}
        idPrefix="edit"
      />
      <label className="np-label">
        <span>{t('naqd.edit.reason')}</span>
        <textarea
          className="field"
          rows={2}
          maxLength={300}
          placeholder={t('naqd.edit.reasonPlaceholder')}
          aria-invalid={(shown && reasonBad) || undefined}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        {shown && reasonBad ? <small className="np-err">{t('naqd.edit.reasonHint')}</small> : null}
      </label>
      {shown && invalid.length > 0 ? (
        <div className="alert">{t('naqd.counter.invalid')}</div>
      ) : null}
    </Modal>
  )
}

// ── Sahifa ──────────────────────────────────────────────────────────────────

interface Kpi {
  key: string
  label: string
  value: string
  unit?: string
  sub?: string
  icon: LucideIcon
  color: string
  tone?: 'ok' | 'bad' | 'muted' | 'warn'
}

/**
 * Naqd pul paneli: kassaga tushgan naqd pul kupyuralar bo'yicha qo'lda kiritiladi
 * (200 000 likdan nechta, 100 000 likdan nechta …), jami summani tizim o'zi hisoblaydi va
 * yozilayotganda avtomatik saqlaydi. Shoxobchada kuniga bitta sanoq; "Saqlash va qulflash"
 * bosilganda (yoki smena / kun tugaganda) qulflanadi, keyin faqat Administrator sabab bilan
 * o'zgartiradi. Panel faqat smenadagi xodimga ochiq; kutilgan summani faqat rahbar ko'radi.
 */
export function NaqdPage() {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const language = useLanguage()
  const toast = useToast()
  const now = useNow(30_000)
  const todayKey = toDateKey(now)
  const [pickedDay, setPickedDay] = useDayParam(
    todayKey,
    canSeeAll(profile, 'cash') || can(profile, 'cash', 'edit'),
  )
  const day = pickedDay ?? todayKey
  const isPast = day < todayKey
  const query = useNaqdPul(isPast ? day : null)
  const data = query.data
  const shown: NaqdDay | undefined = data?.day === day ? data : undefined
  const save = useSaveNaqd()

  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT)
  const [seededDay, setSeededDay] = useState<string | null>(null)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [locking, setLocking] = useState(false)
  const [editing, setEditing] = useState(false)
  const timer = useRef<number | null>(null)
  const version = useRef(0)

  // Kun almashsa yoki ma'lumot birinchi marta kelsa — maydonlar serverdagi sanoqdan to'ladi
  if (shown && seededDay !== day) {
    setSeededDay(day)
    setDraft(draftOf(shown.count))
    setSaveState('idle')
    setSaveError(null)
    setSavedAt(shown.count?.status === 'draft' ? shown.count.updatedAt : null)
  }

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
    },
    [],
  )

  const notesList = shown?.notes ?? []
  const coinsList = shown?.coins ?? []
  const parsedNotes = draftToCounts(draft.notes, notesList)
  const parsedCoins = draftToCounts(draft.coins, coinsList)
  const invalid = [...parsedNotes.invalid, ...parsedCoins.invalid]
  const draftTotal = sumCounts(parsedNotes.counts) + sumCounts(parsedCoins.counts)
  const count = shown?.count ?? null
  const locked = count?.status === 'locked'
  const editable = Boolean(shown?.canEnter) && !locked && !locking
  const visible = count !== null && !count.hidden
  const total = editable ? draftTotal : visible ? count.total : 0
  const notesPieces = editable
    ? pieceCount(parsedNotes.counts)
    : visible
      ? pieceCount(count.notes)
      : 0
  const coinsPieces = editable
    ? pieceCount(parsedCoins.counts)
    : visible
      ? pieceCount(count.coins)
      : 0
  const blocked =
    shown !== undefined &&
    !shown.manager &&
    shown.canCreate &&
    !isPast &&
    shown.shift.state === 'none' &&
    !locked

  function runAutosave(next: Draft) {
    if (!shown?.canEnter) return
    const n = draftToCounts(next.notes, notesList)
    const c = draftToCounts(next.coins, coinsList)
    if (n.invalid.length > 0 || c.invalid.length > 0) return
    const empty = pieceCount(n.counts) + pieceCount(c.counts) === 0 && next.note.trim() === ''
    // Hali hech narsa yozilmagan bo'lsa — bo'sh qoralama yaratilmaydi
    if (empty && !count) return
    const mine = ++version.current
    setSaveState('saving')
    save.mutate(
      {
        notes: n.counts,
        coins: c.counts,
        note: next.note.trim() || null,
        lock: false,
        day: isPast ? day : null,
      },
      {
        onSuccess: (saved) => {
          if (mine !== version.current) return
          setSaveState('saved')
          setSaveError(null)
          setSavedAt(saved.updatedAt)
        },
        onError: (error) => {
          if (mine !== version.current) return
          setSaveState('error')
          setSaveError(t(`errors.${toAppError(error).code}`))
        },
      },
    )
  }

  function change(next: Draft) {
    setDraft(next)
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      timer.current = null
      runAutosave(next)
    }, AUTOSAVE_MS)
  }

  /** Enter: keyingi maydonga; oxirgisida — qulflashni so'raydi */
  function nextField(current: string) {
    const order = [
      ...notesList.map((note) => `notes-${note}`),
      ...coinsList.map((coin) => `coins-${coin}`),
    ]
    const index = order.indexOf(current)
    const target = order[index + 1]
    const element = target ? document.getElementById(`main-${target}`) : null
    if (element) element.focus()
    else askLock()
  }

  function askLock() {
    if (!editable || invalid.length > 0) return
    setConfirming(true)
  }

  async function lockNow() {
    if (timer.current !== null) {
      window.clearTimeout(timer.current)
      timer.current = null
    }
    version.current += 1
    setLocking(true)
    try {
      await save.mutateAsync({
        notes: parsedNotes.counts,
        coins: parsedCoins.counts,
        note: draft.note.trim() || null,
        lock: true,
        day: isPast ? day : null,
      })
      setConfirming(false)
      setSaveState('idle')
      toast(t('naqd.locked'))
    } catch (error) {
      toast(t(`errors.${toAppError(error).code}`), true)
    } finally {
      setLocking(false)
    }
  }

  const stateKpi = (): Kpi => {
    if (locked) {
      return {
        key: 'state',
        label: t('naqd.kpi.state'),
        value: t('naqd.state.locked'),
        sub: count.lockSource ? t(`naqd.state.source.${count.lockSource}`) : '',
        icon: Lock,
        color: 'var(--ok)',
        tone: 'ok',
      }
    }
    if (count || saveState === 'saved' || saveState === 'saving') {
      return {
        key: 'state',
        label: t('naqd.kpi.state'),
        value: t('naqd.state.draft'),
        sub:
          saveState === 'saving'
            ? t('naqd.state.saving')
            : saveState === 'error'
              ? t('naqd.state.notSaved')
              : savedAt
                ? t('naqd.state.saved', { time: formatTime(new Date(savedAt)) })
                : '',
        icon: LockOpen,
        color: 'var(--warn)',
        tone: 'warn',
      }
    }
    return {
      key: 'state',
      label: t('naqd.kpi.state'),
      value: t('naqd.state.empty'),
      sub: t('naqd.state.emptySub'),
      icon: LockOpen,
      color: 'var(--muted)',
      tone: 'muted',
    }
  }

  const gap = shown?.expected && (editable || visible) ? total - shown.expected.expected : null
  const kpis: Kpi[] = shown
    ? [
        {
          key: 'total',
          label: t('naqd.kpi.total'),
          value: count?.hidden ? '—' : formatNumber(total),
          unit: count?.hidden ? undefined : t('panels.som'),
          sub: t('naqd.kpi.totalSub'),
          icon: Wallet,
          color: 'var(--c1)',
        },
        {
          key: 'pieces',
          label: t('naqd.kpi.pieces'),
          value: count?.hidden ? '—' : formatNumber(notesPieces + coinsPieces),
          sub: t('naqd.kpi.piecesSub', {
            notes: formatNumber(notesPieces),
            coins: formatNumber(coinsPieces),
          }),
          icon: Banknote,
          color: 'var(--c2)',
        },
        stateKpi(),
        shown.expected
          ? {
              key: 'gap',
              label: t('naqd.kpi.gap'),
              value: gap === null || !(count || editable) ? '—' : signed(gap),
              unit: gap === null ? undefined : t('panels.som'),
              sub: t('naqd.kpi.gapExpected', {
                amount: formatNumber(shown.expected.expected),
              }),
              icon: Scale,
              color:
                gap === null || gapTone(gap) === 'ok'
                  ? 'var(--ok)'
                  : gapTone(gap) === 'short'
                    ? 'var(--bad)'
                    : 'var(--warn)',
              tone:
                gap === null || !(count || editable)
                  ? 'muted'
                  : gapTone(gap) === 'ok'
                    ? 'ok'
                    : gapTone(gap) === 'short'
                      ? 'bad'
                      : 'warn',
            }
          : {
              key: 'gap',
              label: t('naqd.kpi.gap'),
              value: t('naqd.kpi.blind'),
              sub: t('naqd.kpi.blindSub'),
              icon: EyeOff,
              color: 'var(--muted)',
              tone: 'muted',
            },
      ]
    : []

  const canPickDay = Boolean(shown?.seeAll)
  const status =
    saveState === 'saving' ? (
      <span className="np-autosave">
        <LoaderCircle className="animate-spin" aria-hidden="true" />
        {t('naqd.state.saving')}
      </span>
    ) : saveState === 'error' ? (
      <span className="np-autosave is-error">
        <CloudOff aria-hidden="true" />
        {t('naqd.state.saveError', { error: saveError ?? '' })}
      </span>
    ) : savedAt && count?.status === 'draft' ? (
      <span className="np-autosave is-ok">
        <CircleCheck aria-hidden="true" />
        {t('naqd.state.saved', { time: formatTime(new Date(savedAt)) })}
      </span>
    ) : (
      <span className="np-autosave">{t('naqd.state.autoHint')}</span>
    )

  return (
    <div className="view ks np">
      <div className="ks-hero">
        <div className="ks-hero-main">
          <div className="ks-hero-ico">
            <Wallet aria-hidden="true" />
          </div>
          <div>
            <h1>{t('nav.cash')}</h1>
            <div className="ks-hero-sub">
              <span>{formatLongDate(dateFromKey(day), language)}</span>
              {shown ? <ShiftBadge shift={shown.shift} /> : null}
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

      {query.isPending ? (
        <Skel height={460} />
      ) : query.isError && !shown ? (
        <div className="alert">
          {t(`errors.${toAppError(query.error).code}`)}{' '}
          <button type="button" className="link-btn" onClick={() => void query.refetch()}>
            {t('common.retry')}
          </button>
        </div>
      ) : shown ? (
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
                    {t('naqd.counter.title')}
                    <span className="ks-once">
                      <Lock aria-hidden="true" />
                      {t('naqd.counter.once')}
                    </span>
                  </h2>
                  <div className="muted sm">
                    {locked
                      ? t('naqd.counter.lockedText')
                      : shown.manager
                        ? t('naqd.counter.subManager')
                        : t('naqd.counter.sub')}
                  </div>
                </div>
              </div>

              {blocked ? (
                <div className="ks-blocked" role="status">
                  <CalendarClock aria-hidden="true" />
                  <div>
                    <b>{t('naqd.blocked.title')}</b>
                    <p>{t('naqd.blocked.text')}</p>
                    {shown.shift.nextStart ? (
                      <p>
                        {t('naqd.blocked.next', {
                          when: formatDateTime(new Date(shown.shift.nextStart), language, now),
                        })}
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {editable ? (
                <div className="np-body">
                  <div className="np-group-title">
                    <Banknote aria-hidden="true" /> {t('naqd.counter.notes')}
                  </div>
                  <DenomGrid
                    kind="notes"
                    list={notesList}
                    values={draft.notes}
                    invalid={parsedNotes.invalid}
                    readOnly={false}
                    onChange={(next) => change({ ...draft, notes: next })}
                    onEnter={nextField}
                    idPrefix="main"
                  />
                  <div className="np-group-title">
                    <Coins aria-hidden="true" /> {t('naqd.counter.coins')}
                  </div>
                  <DenomGrid
                    kind="coins"
                    list={coinsList}
                    values={draft.coins}
                    invalid={parsedCoins.invalid}
                    readOnly={false}
                    onChange={(next) => change({ ...draft, coins: next })}
                    onEnter={nextField}
                    idPrefix="main"
                  />
                  <label className="np-label">
                    <span>{t('naqd.counter.note')}</span>
                    <input
                      className="field"
                      maxLength={300}
                      placeholder={t('naqd.counter.notePlaceholder')}
                      value={draft.note}
                      onChange={(event) => change({ ...draft, note: event.target.value })}
                    />
                  </label>
                  {invalid.length > 0 ? (
                    <div className="alert">{t('naqd.counter.invalid')}</div>
                  ) : null}
                </div>
              ) : count === null ? (
                blocked ? null : (
                  <div className="np-empty-box">{t('naqd.counter.empty')}</div>
                )
              ) : count.hidden ? (
                <div className="np-hidden">
                  <EyeOff aria-hidden="true" />
                  <span>{t('naqd.counter.hidden')}</span>
                </div>
              ) : (
                <div className="np-body">
                  {locked ? (
                    <div className="np-locked">
                      <Lock aria-hidden="true" />
                      <span>
                        <b>{t('naqd.counter.lockedTitle')}</b>
                        {t('naqd.counter.lockedBy', {
                          name: count.countedBy ?? '—',
                          time: count.lockedAt
                            ? formatDateTime(new Date(count.lockedAt), language, now)
                            : '—',
                        })}
                      </span>
                    </div>
                  ) : null}
                  <CountView count={count} notes={notesList} coins={coinsList} />
                </div>
              )}

              {editable || (visible && count) ? (
                <div className="ks-savebar np-savebar">
                  <div className="ks-savebar-sum">
                    <span>{t('naqd.counter.total')}</span>
                    <b className="np-total num">
                      {formatNumber(total)} {t('panels.som')}
                    </b>
                    {editable ? status : null}
                  </div>
                  {editable ? (
                    <button
                      type="button"
                      className="btn btn-primary ks-save"
                      disabled={invalid.length > 0 || locking}
                      onClick={askLock}
                    >
                      {locking ? (
                        <LoaderCircle className="animate-spin" aria-hidden="true" />
                      ) : (
                        <Lock aria-hidden="true" />
                      )}
                      {t('naqd.counter.save')}
                      <kbd aria-hidden="true">Enter</kbd>
                    </button>
                  ) : shown.canEdit && count ? (
                    <button type="button" className="btn" onClick={() => setEditing(true)}>
                      <PencilLine aria-hidden="true" />
                      {t('naqd.info.edit')}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="ks-side">
              {shown.expected ? (
                <CompareCard
                  expected={shown.expected}
                  counted={editable ? draftTotal : visible ? count.total : null}
                />
              ) : (
                <BlindCard />
              )}
              {visible && count ? (
                <InfoCard count={count} canEdit={shown.canEdit} onEdit={() => setEditing(true)} />
              ) : null}
            </div>
          </div>

          <RecentCard data={shown} onPick={canPickDay ? setPickedDay : undefined} />
        </>
      ) : (
        <Skel height={460} />
      )}

      <Modal
        open={confirming}
        onClose={() => {
          if (!locking) setConfirming(false)
        }}
        title={t('naqd.confirm.title')}
        sub={t('naqd.confirm.sub')}
        footer={
          <>
            <button
              type="button"
              className="btn"
              disabled={locking}
              onClick={() => setConfirming(false)}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              data-autofocus
              disabled={locking}
              onClick={() => void lockNow()}
            >
              {locking ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <Lock aria-hidden="true" />
              )}
              {t('naqd.confirm.ok')}
            </button>
          </>
        }
      >
        <ConfirmList notes={parsedNotes.counts} coins={parsedCoins.counts} total={draftTotal} />
      </Modal>

      {editing && count && shown ? (
        <EditModal
          count={count}
          notes={shown.notes}
          coins={shown.coins}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </div>
  )
}

/** Tasdiqlash oynasidagi ro'yxat: har kupyura × soni = summa */
function ConfirmList({ notes, coins, total }: { notes: Counts; coins: Counts; total: number }) {
  const { t } = useTranslation()
  const rows = [
    ...Object.entries(notes).map(([note, pieces]) => ({ key: `n${note}`, note, pieces })),
    ...Object.entries(coins).map(([note, pieces]) => ({ key: `c${note}`, note, pieces })),
  ].sort((a, b) => Number(b.note) - Number(a.note))
  return (
    <div className="ks-confirm">
      {rows.map((row, index) => (
        <div
          key={row.key}
          className="ks-confirm-row"
          style={{ '--k': noteColor(index) } as CSSProperties}
        >
          <span className="num">
            <strong>{formatNumber(Number(row.note))}</strong> × {formatNumber(row.pieces)}
          </span>
          <b className="num">
            {formatNumber(Number(row.note) * row.pieces)} {t('panels.som')}
          </b>
        </div>
      ))}
      {total === 0 ? <div className="alert warn">{t('naqd.confirm.zero')}</div> : null}
      <div className="ks-confirm-total">
        <span>{t('naqd.confirm.total')}</span>
        <b className="num">
          {formatNumber(total)} {t('panels.som')}
        </b>
      </div>
    </div>
  )
}

/** Oxirgi 31 kun: rahbarga — hamma sanoqlar, kutilgan va farq; xodimga — o'zi sanaganlari */
function RecentCard({ data, onPick }: { data: NaqdDay; onPick?: (day: string | null) => void }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const rows = data.recent
  return (
    <div className="card">
      <div className="section-head">
        <div>
          <h2 className="section-title">{t('naqd.recent.title')}</h2>
          <div className="muted sm">
            {data.seeAll ? t('naqd.recent.sub') : t('naqd.recent.subOwn')}
          </div>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="muted">{t('naqd.recent.empty')}</p>
      ) : (
        <div className="table-wrap">
          <table className="tbl np-recent">
            <thead>
              <tr>
                <th>{t('naqd.recent.day')}</th>
                <th>{t('naqd.recent.who')}</th>
                <th className="right">{t('naqd.recent.counted')}</th>
                {data.seeAll ? (
                  <>
                    <th className="right">{t('naqd.recent.expected')}</th>
                    <th className="right">{t('naqd.recent.gap')}</th>
                  </>
                ) : null}
                <th>{t('naqd.recent.state')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const date = dateFromKey(row.day)
                const gap = row.expected === null ? null : row.total - row.expected
                const tone = gap === null ? null : gapTone(gap)
                const dayLabel = (
                  <>
                    <strong>{formatDayMonth(date, language)}</strong>
                    <span className="muted sm"> {formatShortWeekday(date, language)}</span>
                  </>
                )
                return (
                  <tr key={row.id} className={cn(row.day === data.day && 'is-current')}>
                    <td className="nowrap">
                      {onPick ? (
                        <button
                          type="button"
                          className="link-btn"
                          onClick={() => onPick(row.day === data.today ? null : row.day)}
                        >
                          {dayLabel}
                        </button>
                      ) : (
                        dayLabel
                      )}
                    </td>
                    <td>{row.countedBy ?? '—'}</td>
                    <td className="right num">
                      <strong>{formatNumber(row.total)}</strong>
                    </td>
                    {data.seeAll ? (
                      <>
                        <td className="right num muted">
                          {row.expected === null ? '—' : formatNumber(row.expected)}
                        </td>
                        <td className={cn('right num', tone && `np-tone-${tone}`)}>
                          {gap === null ? '—' : tone === 'ok' ? '0' : signed(gap)}
                        </td>
                      </>
                    ) : null}
                    <td>
                      <span
                        className={cn(
                          'ks-status np-status',
                          row.status === 'locked' ? 'is-locked' : 'is-draft',
                        )}
                      >
                        {row.status === 'locked' ? (
                          <Lock aria-hidden="true" />
                        ) : (
                          <LockOpen aria-hidden="true" />
                        )}
                        {row.status === 'locked'
                          ? row.lockSource && row.lockSource !== 'manual'
                            ? t('naqd.recent.auto')
                            : t('naqd.state.locked')
                          : t('naqd.state.draft')}
                      </span>
                      {row.editCount > 0 ? (
                        <small className="np-src is-auto">{t('naqd.recent.edited')}</small>
                      ) : null}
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
