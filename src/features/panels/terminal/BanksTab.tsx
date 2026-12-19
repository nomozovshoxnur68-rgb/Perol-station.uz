import {
  CircleAlert,
  CircleCheck,
  Clock,
  Landmark,
  Pencil,
  Plus,
  Settings2,
  TriangleAlert,
} from 'lucide-react'
import { useMemo, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal, Seg, Skel, Switch } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { useLanguage } from '@/i18n/useLanguage'
import { addDays, dateFromKey, formatDayMonth, toDateKey } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { decimalToInput, parseDecimal, validateDecimal } from '@/lib/validation'
import { Field } from '../components/Field'
import { KindBadge, Money } from '../components/shared'
import { KIND_COLOR } from '../kindColors'
import { useSaveBankArrival, useSaveZReport, type Span } from '../queries'
import { TERMINAL_KINDS, type TerminalKind } from '../types'
import {
  addDayKey,
  BANK_COLORS,
  bankTotals,
  type Bank,
  type BankColor,
  type BankInput,
  type BankLine,
  type BankTotals,
} from './banks'
import { PayCard } from './PayCard'
import { useDeleteBank, useSaveBank, useTerminalBanks } from './queries'

type Range = 'today' | 'week' | 'month'

const bankColor = (color: BankColor) => `var(--bk-${color})`

/** Qatorning holati: bankdan pul tushdimi, kam tushdimi, kechikdimi */
type LineState = 'arrived' | 'short' | 'late' | 'waiting' | 'none'

function lineState(line: BankLine, today: string): LineState {
  if (line.expected <= 0) return 'none'
  if (line.arrived !== null) {
    return line.arrived + 1 < line.expected ? 'short' : 'arrived'
  }
  return addDayKey(line.day, line.arrivalDays) < today ? 'late' : 'waiting'
}

/**
 * Banklar: tepada alohida «Jami», pastida har bir bank — o'z bo'limi, ichida har karta turi
 * haqiqiy karta ko'rinishida: tushgan pul, komissiya va bankdan kelgani.
 * Pastda — kunma-kun qatorlar: Z-hisobot va bankdan tushgan pulni shu yerdan kiritish.
 */
export function BanksTab({
  manager,
  canCreate,
}: {
  /** Bank sozlash, tushum kiritish (terminal: edit) */
  manager: boolean
  /** Z-hisobot kiritish (terminal: create) */
  canCreate: boolean
}) {
  const { t } = useTranslation()
  const now = useNow()
  const todayKey = toDateKey(now)
  const [range, setRange] = useState<Range>('week')
  const span: Span = useMemo(() => {
    const days = range === 'today' ? 0 : range === 'week' ? 6 : 29
    return { from: toDateKey(addDays(dateFromKey(todayKey), -days)), to: todayKey }
  }, [range, todayKey])
  const query = useTerminalBanks(span)
  const [managing, setManaging] = useState(false)
  const data = query.data

  const groups = useMemo(() => {
    if (!data) return []
    const ids: (string | null)[] = data.banks.map((bank) => bank.id)
    if (data.lines.some((line) => line.bankId === null)) ids.push(null)
    return ids
      .map((id) => ({
        bank: data.banks.find((item) => item.id === id) ?? null,
        totals: bankTotals(id, data.lines, data.today || todayKey),
      }))
      .filter((group) => group.bank?.isActive !== false || group.totals.kinds.length > 0)
  }, [data, todayKey])

  const all = groups.reduce(
    (sum, group) => ({
      net: sum.net + group.totals.net,
      commission: sum.commission + group.totals.commission,
      expected: sum.expected + group.totals.expected,
      arrived: sum.arrived + group.totals.arrived,
      late: sum.late + group.totals.late,
    }),
    { net: 0, commission: 0, expected: 0, arrived: 0, late: 0 },
  )
  // Barcha banklar bo'yicha har bir karta turining ulushi
  const byKind = TERMINAL_KINDS.map((kind) => ({
    kind,
    net: groups.reduce(
      (sum, group) => sum + (group.totals.kinds.find((item) => item.kind === kind)?.net ?? 0),
      0,
    ),
  })).filter((item) => item.net !== 0)
  const positive = byKind.reduce((sum, item) => sum + Math.max(item.net, 0), 0)

  return (
    <>
      <div className="card bk-head">
        <div className="section-head">
          <div>
            <h2 className="section-title">{t('banks.title')}</h2>
            <div className="muted sm">{t('banks.sub')}</div>
          </div>
          <div className="btn-row">
            <Seg
              label={t('admin.daily.range')}
              value={range}
              onChange={setRange}
              options={[
                { value: 'today', label: t('banks.ranges.today') },
                { value: 'week', label: t('banks.ranges.week') },
                { value: 'month', label: t('banks.ranges.month') },
              ]}
            />
            {manager ? (
              <button type="button" className="btn btn-sm" onClick={() => setManaging(true)}>
                <Settings2 aria-hidden="true" />
                {t('banks.manage')}
              </button>
            ) : null}
          </div>
        </div>
        {data && !data.all ? <div className="alert info">{t('banks.ownOnly')}</div> : null}
        {data && groups.length > 0 ? (
          <div className="bk-all">
            <div className="bk-all-main">
              <span>{t('banks.all')}</span>
              <strong className="num">
                {formatNumber(all.net)} <small>{t('common.currency')}</small>
              </strong>
            </div>
            {positive > 0 ? (
              <>
                <div className="bk-share" aria-hidden="true">
                  {byKind.map((item) =>
                    item.net > 0 ? (
                      <i
                        key={item.kind}
                        style={
                          { '--k': KIND_COLOR[item.kind], flexGrow: item.net } as CSSProperties
                        }
                      />
                    ) : null,
                  )}
                </div>
                <ul className="bk-share-list">
                  {byKind.map((item) => (
                    <li key={item.kind} style={{ '--k': KIND_COLOR[item.kind] } as CSSProperties}>
                      <i aria-hidden="true" />
                      <span>{t(`panels.kinds.${item.kind}`)}</span>
                      <strong className="num">{formatNumber(item.net)}</strong>
                      <small className="num">
                        {formatNumber((Math.max(item.net, 0) / positive) * 100, 0)}%
                      </small>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </div>
        ) : null}
        {data && groups.length > 0 ? (
          <div className="bk-sum">
            <SumTile label={t('banks.sum.commission')} value={all.commission} />
            <SumTile label={t('banks.sum.expected')} value={all.expected} />
            <SumTile label={t('banks.sum.arrived')} value={all.arrived} tone="ok" />
            <SumTile
              label={t('banks.sum.late')}
              value={all.late}
              tone={all.late > 0 ? 'bad' : undefined}
            />
          </div>
        ) : null}
      </div>

      {query.isPending ? (
        <Skel height={320} />
      ) : query.isError ? (
        <div className="alert">{t(`errors.${toAppError(query.error).code}`)}</div>
      ) : data && data.banks.length === 0 && groups.length === 0 ? (
        <div className="card bk-empty">
          <Landmark aria-hidden="true" />
          <h3>{t('banks.emptyTitle')}</h3>
          <p className="muted">{t('banks.emptyBody')}</p>
          {manager ? (
            <button type="button" className="btn btn-primary" onClick={() => setManaging(true)}>
              <Plus aria-hidden="true" />
              {t('banks.add')}
            </button>
          ) : null}
        </div>
      ) : (
        <>
          <div className="bk-list-all">
            {groups.map((group) => (
              <BankCard key={group.bank?.id ?? 'none'} bank={group.bank} totals={group.totals} />
            ))}
          </div>
          {data ? (
            <LinesCard
              lines={data.lines}
              banks={data.banks}
              today={data.today || todayKey}
              manager={manager}
              canCreate={canCreate}
            />
          ) : null}
        </>
      )}

      {manager ? (
        <BankManager open={managing} banks={data?.banks ?? []} onClose={() => setManaging(false)} />
      ) : null}
    </>
  )
}

function SumTile({ label, value, tone }: { label: string; value: number; tone?: 'ok' | 'bad' }) {
  return (
    <div className={tone ? `bk-sum-tile ${tone}` : 'bk-sum-tile'}>
      <span>{label}</span>
      <strong className="num">{formatNumber(value)}</strong>
    </div>
  )
}

/** Bitta bank: nomi va jami tushumi, ichida — har bir karta turi haqiqiy karta ko'rinishida */
function BankCard({ bank, totals }: { bank: Bank | null; totals: BankTotals }) {
  const { t } = useTranslation()
  const color = bank ? bankColor(bank.color) : 'var(--kc-other)'
  const deviceGap = totals.autoNet !== null ? totals.autoNet - totals.net : null
  const idle = bank?.kinds.filter((kind) => !totals.kinds.some((item) => item.kind === kind)) ?? []
  return (
    <article className="card bk-bank" style={{ '--bk': color } as CSSProperties}>
      <header className="bk-bank-head">
        <span className="bk-logo sm" aria-hidden="true">
          {bank ? (bank.shortName ?? bank.name.slice(0, 2)).toUpperCase() : '?'}
        </span>
        <div className="bk-card-title">
          <h3>
            {bank ? bank.name : t('banks.noBank')}
            {bank && !bank.isActive ? <span className="badge">{t('banks.inactive')}</span> : null}
          </h3>
          <span>
            {bank ? t('banks.arrivalDays', { count: bank.arrivalDays }) : t('banks.noBankHint')}
          </span>
        </div>
        <div className="pc-total">
          <span>{t('banks.bankTotal')}</span>
          <strong className="num">
            {formatNumber(totals.net)} <small>{t('common.currency')}</small>
          </strong>
        </div>
      </header>
      {totals.kinds.length === 0 ? (
        <p className="muted sm">{t('banks.noPayments')}</p>
      ) : (
        <ul className="pc-grid">
          {totals.kinds.map((item) => (
            <li key={item.kind}>
              <PayCard
                kind={item.kind}
                bank={bank?.name ?? null}
                amount={item.net}
                count={item.payCount}
              />
              <dl className="pc-facts">
                <div>
                  <dt>{t('banks.cols.commission')}</dt>
                  <dd className="num">
                    {item.commission > 0 ? `−${formatNumber(item.commission)}` : '—'}
                  </dd>
                </div>
                <div>
                  <dt>{t('banks.cols.arrived')}</dt>
                  <dd className="num">
                    {item.arrived === null ? '—' : formatNumber(item.arrived)}
                  </dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
      )}
      {idle.length > 0 ? (
        <div className="bk-chips">
          <span className="muted sm">{t('banks.idle')}</span>
          {idle.map((kind) => (
            <span
              key={kind}
              className="bk-chip"
              style={{ '--k': KIND_COLOR[kind] } as CSSProperties}
            >
              <i aria-hidden="true" />
              {t(`panels.kinds.${kind}`)}
            </span>
          ))}
        </div>
      ) : null}
      <footer className="bk-flags">
        {totals.late > 0 ? (
          <span className="bk-flag bad">
            <CircleAlert aria-hidden="true" />
            {t('banks.flags.late', { amount: formatNumber(totals.late) })}
          </span>
        ) : null}
        {totals.waiting > 0 ? (
          <span className="bk-flag">
            <Clock aria-hidden="true" />
            {t('banks.flags.waiting', { amount: formatNumber(totals.waiting) })}
          </span>
        ) : null}
        {Math.abs(totals.zGap) >= 1 ? (
          <span className="bk-flag warn">
            <TriangleAlert aria-hidden="true" />
            {t('banks.flags.zGap', {
              amount: `${totals.zGap > 0 ? '+' : '−'}${formatNumber(Math.abs(totals.zGap))}`,
            })}
          </span>
        ) : null}
        {deviceGap !== null && Math.abs(deviceGap) >= 1 ? (
          <span className="bk-flag warn">
            <TriangleAlert aria-hidden="true" />
            {t('banks.flags.deviceGap', {
              amount: `${deviceGap > 0 ? '+' : '−'}${formatNumber(Math.abs(deviceGap))}`,
            })}
          </span>
        ) : null}
        {totals.late === 0 &&
        Math.abs(totals.zGap) < 1 &&
        (deviceGap === null || Math.abs(deviceGap) < 1) &&
        totals.kinds.length > 0 ? (
          <span className="bk-flag ok">
            <CircleCheck aria-hidden="true" />
            {t('banks.flags.ok')}
          </span>
        ) : null}
      </footer>
    </article>
  )
}

/** Kunma-kun: har bank va karta turi — Z-hisobot va bankdan tushgan pul */
function LinesCard({
  lines,
  banks,
  today,
  manager,
  canCreate,
}: {
  lines: readonly BankLine[]
  banks: readonly Bank[]
  today: string
  manager: boolean
  canCreate: boolean
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const [zLine, setZLine] = useState<BankLine | null>(null)
  const [arrivalLine, setArrivalLine] = useState<BankLine | null>(null)
  const nameOf = (id: string | null) =>
    id === null ? t('banks.noBank') : (banks.find((bank) => bank.id === id)?.name ?? '—')
  const colorOf = (id: string | null) => {
    const bank = banks.find((item) => item.id === id)
    return bank ? bankColor(bank.color) : 'var(--kc-other)'
  }
  const rows = [...lines].sort(
    (a, b) =>
      b.day.localeCompare(a.day) ||
      nameOf(a.bankId).localeCompare(nameOf(b.bankId)) ||
      TERMINAL_KINDS.indexOf(a.kind) - TERMINAL_KINDS.indexOf(b.kind),
  )

  return (
    <div className="card">
      <div className="section-head">
        <div>
          <h2 className="section-title">{t('banks.lines.title')}</h2>
          <div className="muted sm">{t('banks.lines.sub')}</div>
        </div>
      </div>
      {rows.length === 0 ? (
        <div className="empty">{t('banks.noPayments')}</div>
      ) : (
        <div className="table-wrap">
          <table className="tbl" style={{ minWidth: 860 }}>
            <thead>
              <tr>
                <th scope="col">{t('banks.cols.day')}</th>
                <th scope="col">{t('banks.cols.bank')}</th>
                <th scope="col">{t('banks.cols.kind')}</th>
                <th scope="col" className="right">
                  {t('banks.cols.net')}
                </th>
                <th scope="col" className="right">
                  {t('banks.cols.z')}
                </th>
                <th scope="col" className="right">
                  {t('banks.cols.expected')}
                </th>
                <th scope="col" className="right">
                  {t('banks.cols.arrived')}
                </th>
                <th scope="col">{t('banks.cols.state')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((line) => {
                const state = lineState(line, today)
                const zDiff = line.zTotal === null ? null : line.zTotal - line.net
                const canZ = canCreate && line.zId === null && line.day <= today
                const canArrive = manager && line.arrivalId === null && line.expected > 0
                return (
                  <tr key={`${line.day}-${line.bankId ?? 'none'}-${line.kind}`}>
                    <td className="nowrap">{formatDayMonth(dateFromKey(line.day), language)}</td>
                    <td>
                      <span
                        className="bk-dot"
                        style={{ '--bk': colorOf(line.bankId) } as CSSProperties}
                      >
                        <i aria-hidden="true" />
                        {nameOf(line.bankId)}
                      </span>
                    </td>
                    <td>
                      <KindBadge kind={line.kind} />
                    </td>
                    <td className="right">
                      <Money value={line.net} strong />
                      {line.autoNet !== null && Math.abs(line.autoNet - line.net) >= 1 ? (
                        <div className="xs bad-text">
                          {t('banks.lines.device', { amount: formatNumber(line.autoNet) })}
                        </div>
                      ) : null}
                    </td>
                    <td className="right">
                      {line.zTotal === null ? (
                        canZ ? (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setZLine(line)}
                          >
                            <Plus aria-hidden="true" />
                            {t('banks.lines.addZ')}
                          </button>
                        ) : (
                          <span className="muted">—</span>
                        )
                      ) : (
                        <>
                          <Money value={line.zTotal} />
                          {zDiff !== null && Math.abs(zDiff) >= 1 ? (
                            <div className="xs warn-text">
                              {zDiff > 0 ? '+' : '−'}
                              {formatNumber(Math.abs(zDiff))}
                            </div>
                          ) : null}
                        </>
                      )}
                    </td>
                    <td className="right">
                      <Money value={line.expected} />
                      {line.rate > 0 ? (
                        <div className="xs muted">
                          {formatNumber(line.rate, 2)}% · −{formatNumber(line.commission)}
                        </div>
                      ) : null}
                    </td>
                    <td className="right">
                      {line.arrived === null ? (
                        canArrive ? (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setArrivalLine(line)}
                          >
                            <Plus aria-hidden="true" />
                            {t('banks.lines.addArrival')}
                          </button>
                        ) : (
                          <span className="muted">—</span>
                        )
                      ) : (
                        <>
                          <Money value={line.arrived} />
                          {line.arrivedOn ? (
                            <div className="xs muted">
                              {formatDayMonth(dateFromKey(line.arrivedOn), language)}
                            </div>
                          ) : null}
                        </>
                      )}
                    </td>
                    <td>
                      <StateBadge state={state} line={line} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <ZModal
        line={zLine}
        bankName={zLine ? nameOf(zLine.bankId) : ''}
        onClose={() => setZLine(null)}
      />
      <ArrivalModal
        line={arrivalLine}
        bankName={arrivalLine ? nameOf(arrivalLine.bankId) : ''}
        today={today}
        onClose={() => setArrivalLine(null)}
      />
    </div>
  )
}

function StateBadge({ state, line }: { state: LineState; line: BankLine }) {
  const { t } = useTranslation()
  switch (state) {
    case 'arrived':
      return <span className="badge badge-ok">{t('banks.state.arrived')}</span>
    case 'short':
      return (
        <span className="badge badge-bad">
          {t('banks.state.short', {
            amount: formatNumber(line.expected - (line.arrived ?? 0)),
          })}
        </span>
      )
    case 'late':
      return <span className="badge badge-bad">{t('banks.state.late')}</span>
    case 'waiting':
      return <span className="badge badge-info">{t('banks.state.waiting')}</span>
    default:
      return <span className="muted">—</span>
  }
}

/** Z-hisobot: bank terminali kun oxirida chiqargan jami summa va cheklar soni */
function ZModal({
  line,
  bankName,
  onClose,
}: {
  line: BankLine | null
  bankName: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const save = useSaveZReport()
  const [total, setTotal] = useState('')
  const [count, setCount] = useState('')
  const [shown, setShown] = useState(false)
  const [lastLine, setLastLine] = useState<BankLine | null>(null)
  if (line !== lastLine) {
    setLastLine(line)
    setTotal('')
    setCount('')
    setShown(false)
  }
  const totalError = validateDecimal(total, { positive: false, max: 1e12, decimals: 2 })
  const countError = count.trim() ? validateDecimal(count, { positive: false, max: 1e6 }) : null

  function submit() {
    setShown(true)
    const value = parseDecimal(total)
    if (!line || totalError || countError || value === null) return
    const n = count.trim() ? parseDecimal(count) : null
    save.mutate(
      {
        id: null,
        reason: null,
        input: {
          day: line.day,
          kind: line.kind,
          bankId: line.bankId,
          zTotal: value,
          zCount: n === null ? null : Math.round(n),
        },
      },
      {
        onSuccess: () => {
          toast(t('banks.z.saved'))
          onClose()
        },
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      },
    )
  }

  return (
    <Modal
      open={line !== null}
      onClose={onClose}
      title={t('banks.z.title')}
      sub={
        line
          ? t('banks.z.sub', {
              bank: bankName,
              kind: t(`panels.kinds.${line.kind}`),
              day: formatDayMonth(dateFromKey(line.day), language),
            })
          : null
      }
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} data-autofocus>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={submit}
            disabled={save.isPending}
          >
            {t('common.save')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field
          label={t('banks.z.total')}
          required
          error={shown && totalError ? t(`validation.${totalError}`) : null}
          hint={t('banks.z.hint')}
        >
          {(id) => (
            <input
              id={id}
              className="field"
              inputMode="decimal"
              autoComplete="off"
              value={total}
              onChange={(event) => setTotal(event.target.value)}
            />
          )}
        </Field>
        <Field
          label={t('banks.z.count')}
          error={shown && countError ? t(`validation.${countError}`) : null}
        >
          {(id) => (
            <input
              id={id}
              className="field"
              inputMode="numeric"
              autoComplete="off"
              value={count}
              onChange={(event) => setCount(event.target.value)}
            />
          )}
        </Field>
      </div>
    </Modal>
  )
}

/** Bankdan tushgan pul: qaysi kungi savdo uchun, qachon va qancha */
function ArrivalModal({
  line,
  bankName,
  today,
  onClose,
}: {
  line: BankLine | null
  bankName: string
  today: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const save = useSaveBankArrival()
  const [amount, setAmount] = useState('')
  const [arrivedOn, setArrivedOn] = useState(today)
  const [shown, setShown] = useState(false)
  const [lastLine, setLastLine] = useState<BankLine | null>(null)
  if (line !== lastLine) {
    setLastLine(line)
    setAmount(line ? decimalToInput(line.expected, 2) : '')
    const due = line ? addDayKey(line.day, line.arrivalDays) : today
    setArrivedOn(due > today ? today : due)
    setShown(false)
  }
  const error = validateDecimal(amount, { positive: false, max: 1e12, decimals: 2 })
  const dayError = line && (arrivedOn < line.day || arrivedOn > today) ? 'arrivedOn' : null

  function submit() {
    setShown(true)
    const value = parseDecimal(amount)
    if (!line || error || dayError || value === null) return
    save.mutate(
      {
        id: null,
        input: {
          kind: line.kind,
          bankId: line.bankId,
          salesDay: line.day,
          arrivedOn,
          amount: value,
          note: null,
        },
      },
      {
        onSuccess: () => {
          toast(t('banks.arrival.saved'))
          onClose()
        },
        onError: (err) => toast(t(`errors.${toAppError(err).code}`), true),
      },
    )
  }

  const value = parseDecimal(amount)
  const gap = line && value !== null ? value - line.expected : null

  return (
    <Modal
      open={line !== null}
      onClose={onClose}
      title={t('banks.arrival.title')}
      sub={
        line
          ? t('banks.arrival.sub', {
              bank: bankName,
              kind: t(`panels.kinds.${line.kind}`),
              day: formatDayMonth(dateFromKey(line.day), language),
              expected: formatNumber(line.expected),
            })
          : null
      }
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} data-autofocus>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={submit}
            disabled={save.isPending}
          >
            {t('common.save')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field
          label={t('banks.arrival.amount')}
          required
          error={shown && error ? t(`validation.${error}`) : null}
          hint={
            gap !== null && Math.abs(gap) >= 1
              ? t('banks.arrival.gap', {
                  amount: `${gap > 0 ? '+' : '−'}${formatNumber(Math.abs(gap))}`,
                })
              : undefined
          }
        >
          {(id) => (
            <input
              id={id}
              className="field"
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          )}
        </Field>
        <Field
          label={t('banks.arrival.on')}
          required
          error={shown && dayError ? t('banks.arrival.onError') : null}
        >
          {(id) => (
            <input
              id={id}
              type="date"
              className="field"
              value={arrivedOn}
              min={line?.day}
              max={today}
              onChange={(event) => setArrivedOn(event.target.value)}
            />
          )}
        </Field>
      </div>
    </Modal>
  )
}

// ── Banklarni sozlash ──────────────────────────────────────────────────────

function BankManager({
  open,
  banks,
  onClose,
}: {
  open: boolean
  banks: readonly Bank[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState<Bank | 'new' | null>(null)
  return (
    <>
      <Modal
        open={open && editing === null}
        onClose={onClose}
        title={t('banks.manage')}
        sub={t('banks.manageSub')}
        wide
        footer={
          <>
            <button type="button" className="btn" onClick={onClose} data-autofocus>
              {t('common.close')}
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>
              <Plus aria-hidden="true" />
              {t('banks.add')}
            </button>
          </>
        }
      >
        {banks.length === 0 ? (
          <p className="muted">{t('banks.emptyBody')}</p>
        ) : (
          <ul className="bk-list">
            {banks.map((bank) => (
              <li key={bank.id} style={{ '--bk': bankColor(bank.color) } as CSSProperties}>
                <span className="bk-logo sm" aria-hidden="true">
                  {(bank.shortName ?? bank.name.slice(0, 2)).toUpperCase()}
                </span>
                <div>
                  <strong>{bank.name}</strong>
                  <div className="muted xs">
                    {bank.kinds.map((kind) => t(`panels.kinds.${kind}`)).join(' · ')}
                    {' · '}
                    {t('banks.arrivalDays', { count: bank.arrivalDays })}
                  </div>
                </div>
                {bank.isActive ? null : <span className="badge">{t('banks.inactive')}</span>}
                <button
                  type="button"
                  className="btn btn-sm btn-icon"
                  onClick={() => setEditing(bank)}
                  aria-label={t('banks.edit', { name: bank.name })}
                  title={t('banks.edit', { name: bank.name })}
                >
                  <Pencil aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Modal>
      <BankForm
        bank={editing === 'new' ? null : editing}
        open={open && editing !== null}
        onClose={() => setEditing(null)}
      />
    </>
  )
}

const RATE_ERROR = 'rate'

function BankForm({
  bank,
  open,
  onClose,
}: {
  bank: Bank | null
  open: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const save = useSaveBank()
  const remove = useDeleteBank()
  const [name, setName] = useState('')
  const [shortName, setShortName] = useState('')
  const [color, setColor] = useState<BankColor>('blue')
  const [kinds, setKinds] = useState<TerminalKind[]>(['uzcard', 'humo'])
  const [rates, setRates] = useState<Partial<Record<TerminalKind, string>>>({})
  const [arrivalDays, setArrivalDays] = useState('1')
  const [active, setActive] = useState(true)
  const [shown, setShown] = useState(false)
  const [lastKey, setLastKey] = useState<string | null>(null)
  const key = open ? (bank?.id ?? 'new') : null
  if (key !== lastKey) {
    setLastKey(key)
    setName(bank?.name ?? '')
    setShortName(bank?.shortName ?? '')
    setColor(bank?.color ?? 'blue')
    setKinds(bank?.kinds ?? ['uzcard', 'humo'])
    setRates(
      Object.fromEntries(
        Object.entries(bank?.rates ?? {}).map(([kind, rate]) => [kind, decimalToInput(rate)]),
      ),
    )
    setArrivalDays(String(bank?.arrivalDays ?? 1))
    setActive(bank?.isActive ?? true)
    setShown(false)
  }

  const nameError = name.trim().length < 2 ? t('banks.form.nameError') : null
  const kindsError = kinds.length === 0 ? t('banks.form.kindsError') : null
  const days = Number(arrivalDays)
  const daysError =
    !Number.isInteger(days) || days < 0 || days > 10 ? t('banks.form.daysError') : null
  const rateErrors = kinds.filter((kind) => {
    const text = rates[kind]?.trim()
    if (!text) return false
    const value = parseDecimal(text)
    return value === null || value < 0 || value > 10
  })

  function submit() {
    setShown(true)
    if (nameError || kindsError || daysError || rateErrors.length > 0) return
    const input: BankInput = {
      name,
      shortName: shortName.trim() || null,
      color,
      kinds: TERMINAL_KINDS.filter((kind) => kinds.includes(kind)),
      rates: Object.fromEntries(
        kinds.map((kind) => [kind, parseDecimal(rates[kind] ?? '') ?? 0]),
      ) as BankInput['rates'],
      arrivalDays: days,
      note: bank?.note ?? null,
      isActive: active,
    }
    save.mutate(
      { id: bank?.id ?? null, input },
      {
        onSuccess: () => {
          toast(t('banks.form.saved'))
          onClose()
        },
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      },
    )
  }

  function toggle(kind: TerminalKind) {
    setKinds((list) =>
      list.includes(kind) ? list.filter((item) => item !== kind) : [...list, kind],
    )
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={bank ? t('banks.edit', { name: bank.name }) : t('banks.add')}
      wide
      footer={
        <>
          {bank ? (
            <button
              type="button"
              className="btn btn-danger"
              style={{ marginRight: 'auto' }}
              disabled={remove.isPending}
              onClick={() =>
                remove.mutate(bank.id, {
                  onSuccess: () => {
                    toast(t('banks.form.deleted'))
                    onClose()
                  },
                  onError: (error) => {
                    const code = toAppError(error).code
                    toast(code === 'inUse' ? t('banks.form.inUse') : t(`errors.${code}`), true)
                  },
                })
              }
            >
              {t('common.delete')}
            </button>
          ) : null}
          <button type="button" className="btn" onClick={onClose} data-autofocus>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={submit}
            disabled={save.isPending}
          >
            {t('common.save')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label={t('banks.form.name')} required error={shown ? nameError : null}>
          {(id) => (
            <input
              id={id}
              className="field"
              maxLength={80}
              autoComplete="off"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </Field>
        <Field label={t('banks.form.short')} hint={t('banks.form.shortHint')}>
          {(id) => (
            <input
              id={id}
              className="field"
              maxLength={12}
              autoComplete="off"
              value={shortName}
              onChange={(event) => setShortName(event.target.value)}
            />
          )}
        </Field>
        <div className="span2">
          <span className="lbl">{t('banks.form.color')}</span>
          <div className="bk-colors" role="radiogroup" aria-label={t('banks.form.color')}>
            {BANK_COLORS.map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={color === value}
                aria-label={t(`banks.colors.${value}`)}
                title={t(`banks.colors.${value}`)}
                className={color === value ? 'bk-swatch on' : 'bk-swatch'}
                style={{ '--bk': bankColor(value) } as CSSProperties}
                onClick={() => setColor(value)}
              />
            ))}
          </div>
        </div>
        <div className="span2">
          <span className="lbl">{t('banks.form.kinds')}</span>
          <div className="bk-kind-pick">
            {TERMINAL_KINDS.filter((kind) => kind !== 'other').map((kind) => {
              const on = kinds.includes(kind)
              return (
                <div
                  key={kind}
                  className={on ? 'bk-kind-row on' : 'bk-kind-row'}
                  style={{ '--k': KIND_COLOR[kind] } as CSSProperties}
                >
                  <label>
                    <input type="checkbox" checked={on} onChange={() => toggle(kind)} />
                    <i aria-hidden="true" />
                    {t(`panels.kinds.${kind}`)}
                  </label>
                  {on ? (
                    <span className="bk-rate">
                      <input
                        className="field"
                        inputMode="decimal"
                        autoComplete="off"
                        aria-label={t('banks.form.rateFor', { kind: t(`panels.kinds.${kind}`) })}
                        aria-invalid={shown && rateErrors.includes(kind)}
                        placeholder="0"
                        value={rates[kind] ?? ''}
                        onChange={(event) =>
                          setRates((old) => ({ ...old, [kind]: event.target.value }))
                        }
                      />
                      %
                    </span>
                  ) : null}
                </div>
              )
            })}
          </div>
          {shown && kindsError ? <div className="err">{kindsError}</div> : null}
          {shown && rateErrors.length > 0 ? (
            <div className="err" data-error={RATE_ERROR}>
              {t('banks.form.rateError')}
            </div>
          ) : (
            <div className="hint">{t('banks.form.rateHint')}</div>
          )}
        </div>
        <Field
          label={t('banks.form.days')}
          error={shown ? daysError : null}
          hint={t('banks.form.daysHint')}
        >
          {(id) => (
            <input
              id={id}
              className="field"
              inputMode="numeric"
              autoComplete="off"
              value={arrivalDays}
              onChange={(event) => setArrivalDays(event.target.value)}
            />
          )}
        </Field>
        <div>
          <span className="lbl">{t('banks.form.active')}</span>
          <Switch checked={active} onChange={setActive} label={t('banks.form.active')} />
        </div>
      </div>
    </Modal>
  )
}
