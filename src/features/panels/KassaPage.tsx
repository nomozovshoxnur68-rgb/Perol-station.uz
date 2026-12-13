import {
  ArrowRight,
  Banknote,
  EyeOff,
  CreditCard,
  Gauge,
  LoaderCircle,
  Pencil,
  Receipt,
  Save,
  Trash2,
  TriangleAlert,
  Wand2,
} from 'lucide-react'
import { useId, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getNavItem } from '@/app/navigation'
import { Seg, Skel } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { can, canAccess } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useTimeAgo } from '@/features/customer/hooks'
import { TeamStrip } from '@/features/jamoa/TeamStrip'
import { QuickExpense } from '@/features/moliya/QuickExpense'
import { QuickIncome } from '@/features/moliya/QuickIncome'
import { TankStrip } from '@/features/rezervuar/TankStrip'
import { useLanguage } from '@/i18n/useLanguage'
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
import { decimalToInput, parseDecimal, roundTo, validateDecimal } from '@/lib/validation'
import { KindBadge, Money, ReasonModal } from './components/shared'
import { useCorrectSale, useDeleteSale, useKassaDay, usePumpMeters, useRecordSale } from './queries'
import type { KassaDay, KassaEntry, KassaFuel, KassaPump, PumpMeter } from './types'

/** Miqdor × narx (serverdagi hisob bilan bir xil yaxlitlash) */
function amountOf(quantity: number, price: number): number {
  return roundTo(roundTo(quantity, 3) * price, 2)
}

/** Hisoblagichsiz qatorda nima yoziladi: miqdor (litr / m³) yoki summa (so'm) */
type EntryMode = 'quantity' | 'amount'

/** Bitta kiritish qatori: hisoblagichli kolonka, miqdor yoki summa */
function EntryRow({
  fuel,
  pump,
  device,
  day,
  manager,
  disabled,
}: {
  fuel: KassaFuel
  pump: KassaPump | null
  /** Kolonka qurilmasi yuborgan qiymatlar (bo'lsa) — kassir bitta bosishda oladi */
  device?: PumpMeter
  day: string | null
  manager: boolean
  disabled: boolean
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const record = useRecordSale()
  const inputId = useId()
  const priceId = useId()
  const [value, setValue] = useState('')
  const [price, setPrice] = useState('')
  const [shown, setShown] = useState(false)
  const [mode, setMode] = useState<EntryMode>('quantity')
  const unit = formatUnit(fuel.unit, language)
  const meter = pump?.hasMeter === true
  // Summa bilan: kassir tushumni yozadi, necha litr ekanini sayt hisoblaydi
  const byAmount = !meter && mode === 'amount'

  const number = parseDecimal(value)
  const customPrice = manager && price.trim() ? parseDecimal(price) : null
  const usedPrice = customPrice ?? fuel.price
  const quantity =
    number === null || usedPrice <= 0
      ? null
      : meter && pump
        ? number - pump.lastMeter
        : byAmount
          ? roundTo(number / usedPrice, 3)
          : number
  const valueError = validateDecimal(value, {
    positive: true,
    max: 1e11,
    decimals: byAmount ? 2 : 3,
  })
  const priceError = manager
    ? validateDecimal(price, { required: false, positive: true, decimals: 2 })
    : null
  const meterError = meter && quantity !== null && quantity <= 0 ? 'meterNotIncreased' : null
  const error = valueError ?? meterError ?? priceError
  const amount =
    quantity === null || quantity <= 0
      ? null
      : byAmount && number !== null
        ? roundTo(number, 2)
        : amountOf(quantity, usedPrice)
  const ago = useTimeAgo()
  // Qurilma ma'lumoti faqat yangi bo'lsa taklif qilinadi: hisoblagich oldingisidan katta yoki yangi hajm bor
  const offered = !pump || !device ? null : meter ? device.meter : device.volume
  const offer = offered !== null && pump && offered > (meter ? pump.lastMeter : 0) ? offered : null
  const offerAt = meter ? device?.meterAt : device?.volumeAt

  function save() {
    setShown(true)
    if (error || quantity === null || quantity <= 0) return
    record.mutate(
      {
        fuelId: fuel.id,
        quantity: meter || byAmount ? null : quantity,
        amount: byAmount ? amount : null,
        pumpId: pump?.id ?? null,
        meterEnd: meter ? number : null,
        day,
        unitPrice: customPrice,
        note: null,
      },
      {
        onSuccess: () => {
          toast(
            t('panels.kassa.saved', {
              quantity: formatQuantity(quantity, fuel.unit, language),
              amount: formatNumber(amount ?? 0),
            }),
          )
          setValue('')
          setPrice('')
          setShown(false)
        },
        onError: (err) => toast(t(`errors.${toAppError(err).code}`), true),
      },
    )
  }

  return (
    <div className="entry-row">
      <div className="entry-head">
        {pump ? (
          <span className="entry-pump">
            <Gauge aria-hidden="true" />
            {pump.name}
          </span>
        ) : (
          <span className="entry-pump">
            {t(byAmount ? 'panels.kassa.byAmount' : 'panels.kassa.byQuantity')}
          </span>
        )}
        {meter && pump ? (
          <span className="muted sm">
            {t('panels.kassa.previous')}: <b className="num">{formatNumber(pump.lastMeter, 3)}</b>
          </span>
        ) : (
          <Seg<EntryMode>
            label={t('panels.kassa.modeLabel')}
            value={mode}
            onChange={(next) => {
              setMode(next)
              setValue('')
              setShown(false)
            }}
            options={[
              { value: 'quantity', label: unit },
              { value: 'amount', label: t('panels.som') },
            ]}
          />
        )}
      </div>
      <div className="entry-inputs">
        <div className="entry-field">
          <label className="sr-only" htmlFor={inputId}>
            {meter
              ? t('panels.kassa.meterNow')
              : byAmount
                ? t('panels.kassa.amountInput')
                : t('panels.kassa.quantity', { unit })}
          </label>
          <input
            id={inputId}
            className="field"
            inputMode="decimal"
            autoComplete="off"
            placeholder={
              meter
                ? t('panels.kassa.meterNow')
                : byAmount
                  ? t('panels.kassa.amountInput')
                  : t('panels.kassa.quantity', { unit })
            }
            value={value}
            disabled={disabled || record.isPending}
            aria-invalid={shown && Boolean(valueError ?? meterError)}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') save()
            }}
          />
        </div>
        {manager ? (
          <div className="entry-price">
            <label className="sr-only" htmlFor={priceId}>
              {t('panels.kassa.price')}
            </label>
            <input
              id={priceId}
              className="field"
              inputMode="decimal"
              autoComplete="off"
              placeholder={formatNumber(fuel.price, 2)}
              title={t('panels.kassa.priceHint')}
              value={price}
              disabled={disabled || record.isPending}
              aria-invalid={shown && Boolean(priceError)}
              onChange={(event) => setPrice(event.target.value)}
            />
          </div>
        ) : null}
        <button
          type="button"
          className="btn btn-primary"
          onClick={save}
          disabled={disabled || record.isPending || !value.trim()}
        >
          {record.isPending ? (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          ) : (
            <Save aria-hidden="true" />
          )}
          {t('common.save')}
        </button>
      </div>
      {offer !== null ? (
        <button
          type="button"
          className="btn btn-sm entry-auto"
          disabled={disabled || record.isPending}
          onClick={() => setValue(decimalToInput(offer, 3))}
        >
          <Wand2 aria-hidden="true" />
          {t('panels.kassa.fromDevice', {
            value: formatNumber(offer, 3),
            ago: ago(offerAt ?? null),
          })}
        </button>
      ) : null}
      <div className="entry-preview" aria-live="polite">
        {shown && error ? (
          <span className="err">
            {error === 'meterNotIncreased'
              ? t('errors.meterNotIncreased')
              : t(`validation.${error}`)}
          </span>
        ) : amount !== null && quantity !== null ? (
          byAmount ? (
            <span>
              {formatNumber(amount)} ÷ {formatNumber(usedPrice, 2)} ={' '}
              <b className="num accent">{formatQuantity(quantity, fuel.unit, language)}</b>
            </span>
          ) : (
            <span>
              = <b className="num">{formatQuantity(quantity, fuel.unit, language)}</b> ×{' '}
              {formatNumber(usedPrice, 2)} ={' '}
              <b className="num accent">
                {formatNumber(amount)} {t('panels.som')}
              </b>
            </span>
          )
        ) : (
          <span className="muted">
            {meter
              ? t('panels.kassa.meterHint')
              : byAmount
                ? t('panels.kassa.amountHint')
                : t('panels.kassa.quantityHint')}
          </span>
        )}
      </div>
    </div>
  )
}

/** Yoqilg'i turi kartasi: narxi, shu kungi jami va kiritish qatorlari */
function FuelCard({
  fuel,
  pumps,
  meters,
  day,
  manager,
  canCreate,
}: {
  fuel: KassaFuel
  pumps: KassaPump[]
  meters: readonly PumpMeter[]
  day: string | null
  manager: boolean
  canCreate: boolean
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const [free, setFree] = useState(false)
  const active = pumps.filter((pump) => pump.isActive)
  const meterPumps = active.filter((pump) => pump.hasMeter)
  const plainPumps = active.filter((pump) => !pump.hasMeter)
  const showQuantity = meterPumps.length === 0 || free
  const noPrice = fuel.price <= 0 && !manager

  return (
    <div className="card fuel-card" style={{ '--k': `var(--c${fuel.colorSlot})` } as CSSProperties}>
      <div className="fuel-card-head">
        <div>
          <h3>
            <i className="dot" aria-hidden="true" />
            {fuel.name[language]}
          </h3>
          <div className="muted sm">
            {t('panels.kassa.pricePer', {
              unit: formatUnit(fuel.unit, language),
              price: formatNumber(fuel.price, 2),
            })}
          </div>
        </div>
        <div className="fuel-card-total">
          <b className="num">{formatQuantity(fuel.quantity, fuel.unit, language)}</b>
          <span className="num">
            {formatNumber(fuel.amount)} {t('panels.som')}
          </span>
        </div>
      </div>
      {noPrice ? <div className="alert">{t('errors.noPrice')}</div> : null}
      {canCreate ? (
        <div className="entry-list">
          {meterPumps.map((pump) => (
            <EntryRow
              key={pump.id}
              fuel={fuel}
              pump={pump}
              device={meters.find((item) => item.pumpId === pump.id)}
              day={day}
              manager={manager}
              disabled={noPrice}
            />
          ))}
          {plainPumps.map((pump) => (
            <EntryRow
              key={pump.id}
              fuel={fuel}
              pump={pump}
              device={meters.find((item) => item.pumpId === pump.id)}
              day={day}
              manager={manager}
              disabled={noPrice}
            />
          ))}
          {showQuantity && plainPumps.length === 0 ? (
            <EntryRow fuel={fuel} pump={null} day={day} manager={manager} disabled={noPrice} />
          ) : null}
          {meterPumps.length > 0 && !free ? (
            <button type="button" className="link-btn sm" onClick={() => setFree(true)}>
              {t('panels.kassa.addWithoutMeter')}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

/** Ega/admin: kunlik sotuvni tuzatish (sabab bilan) */
function EditSaleModal({
  entry,
  fuel,
  onClose,
}: {
  entry: KassaEntry | null
  fuel: KassaFuel | undefined
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const correct = useCorrectSale()
  const [value, setValue] = useState('')
  const [price, setPrice] = useState('')
  const [shownFor, setShownFor] = useState<string | null>(null)
  if (entry && shownFor !== entry.id) {
    setShownFor(entry.id)
    setValue(decimalToInput(entry.meterStart !== null ? entry.meterEnd : entry.quantity, 3))
    setPrice(decimalToInput(entry.unitPrice, 2))
  }
  if (!entry && shownFor !== null) setShownFor(null)

  const meter = entry?.meterStart != null
  const number = parseDecimal(value)
  const priceValue = parseDecimal(price)
  const quantity =
    number === null || !entry ? null : meter ? number - (entry.meterStart ?? 0) : number
  const valueError = validateDecimal(value, { positive: true, max: 1e11, decimals: 3 })
  const priceError = validateDecimal(price, { positive: true, decimals: 2 })
  const fieldError = valueError ?? priceError
  const invalid = Boolean(fieldError) || quantity === null || quantity <= 0
  const unit = fuel ? formatUnit(fuel.unit, language) : ''

  return (
    <ReasonModal
      open={entry !== null}
      title={t('panels.kassa.editTitle')}
      sub={
        entry && fuel
          ? t('panels.kassa.editSub', {
              fuel: fuel.name[language],
              quantity: formatQuantity(entry.quantity, fuel.unit, language),
              amount: formatNumber(entry.amount),
            })
          : null
      }
      confirmLabel={t('common.save')}
      pending={correct.isPending}
      canSubmit={!invalid}
      error={correct.isError ? t(`errors.${toAppError(correct.error).code}`) : null}
      onClose={onClose}
      onConfirm={(reason) => {
        if (!entry || invalid) return
        correct.mutate(
          {
            id: entry.id,
            reason,
            quantity: meter ? null : number,
            meterEnd: meter ? number : null,
            unitPrice: priceValue,
          },
          {
            onSuccess: () => {
              toast(t('panels.corrected'))
              onClose()
            },
          },
        )
      }}
    >
      <div>
        <label className="lbl" htmlFor="sale-edit-value">
          {meter ? t('panels.kassa.meterEnd') : t('panels.kassa.quantity', { unit })}
        </label>
        <input
          id="sale-edit-value"
          className="field"
          inputMode="decimal"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        {meter && entry ? (
          <div className="hint">
            {t('panels.kassa.meterFrom', { value: formatNumber(entry.meterStart ?? 0, 3) })}
          </div>
        ) : null}
      </div>
      <div>
        <label className="lbl" htmlFor="sale-edit-price">
          {t('panels.kassa.price')}
        </label>
        <input
          id="sale-edit-price"
          className="field"
          inputMode="decimal"
          value={price}
          onChange={(event) => setPrice(event.target.value)}
        />
      </div>
      <div className="span2 muted sm">
        {quantity !== null && quantity > 0 && priceValue !== null
          ? t('panels.kassa.newAmount', {
              quantity: formatNumber(quantity, 3),
              unit,
              amount: formatNumber(amountOf(quantity, priceValue)),
            })
          : fieldError
            ? t(`validation.${fieldError}`)
            : t('errors.meterNotIncreased')}
      </div>
    </ReasonModal>
  )
}

/** Kunning yozuvlari jadvali */
function EntriesTable({ data, manager }: { data: KassaDay; manager: boolean }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const remove = useDeleteSale()
  const [editing, setEditing] = useState<KassaEntry | null>(null)
  const [deleting, setDeleting] = useState<KassaEntry | null>(null)
  const fuelOf = (id: string) => data.fuels.find((fuel) => fuel.id === id)

  if (data.entries.length === 0) {
    return <div className="empty">{t('panels.kassa.noEntries')}</div>
  }

  return (
    <>
      <div className="table-wrap">
        <table className="tbl" style={{ minWidth: 820 }}>
          <thead>
            <tr>
              <th scope="col">{t('panels.kassa.columns.time')}</th>
              <th scope="col">{t('panels.kassa.columns.fuel')}</th>
              <th scope="col">{t('panels.kassa.columns.pump')}</th>
              <th scope="col" className="right">
                {t('panels.kassa.columns.quantity')}
              </th>
              <th scope="col" className="right">
                {t('panels.kassa.columns.price')}
              </th>
              <th scope="col" className="right">
                {t('panels.kassa.columns.amount')}
              </th>
              <th scope="col">{t('panels.kassa.columns.by')}</th>
              {manager ? (
                <th scope="col" className="right">
                  <span className="sr-only">{t('common.actions')}</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {data.entries.map((entry) => {
              const fuel = fuelOf(entry.fuelId)
              return (
                <tr key={entry.id}>
                  <td className="nowrap num">{formatTime(new Date(entry.soldAt))}</td>
                  <td>
                    <strong>{fuel?.name[language] ?? '—'}</strong>
                    {entry.editReason ? (
                      <span
                        className="badge badge-warn"
                        style={{ marginLeft: 6 }}
                        title={entry.editReason}
                      >
                        {t('panels.corrected')}
                      </span>
                    ) : null}
                  </td>
                  <td className="sm">
                    {entry.pumpName ?? '—'}
                    {entry.meterStart !== null && entry.meterEnd !== null ? (
                      <div className="muted num">
                        {formatNumber(entry.meterStart, 3)} → {formatNumber(entry.meterEnd, 3)}
                      </div>
                    ) : null}
                  </td>
                  <td className="right num">
                    {fuel ? formatQuantity(entry.quantity, fuel.unit, language) : entry.quantity}
                  </td>
                  <td className="right num">{formatNumber(entry.unitPrice, 2)}</td>
                  <td className="right">
                    <Money value={entry.amount} strong />
                  </td>
                  <td className="sm">
                    {entry.createdByName ?? '—'}
                    {entry.createdAt ? (
                      <div className="muted num">
                        {formatDateTime(new Date(entry.createdAt), language)}
                      </div>
                    ) : null}
                    {entry.editReason ? (
                      <div className="muted" title={entry.editReason}>
                        {t('panels.reason.short')}: {entry.editReason}
                      </div>
                    ) : null}
                  </td>
                  {manager ? (
                    <td className="right nowrap">
                      <button
                        type="button"
                        className="btn btn-sm btn-icon"
                        onClick={() => setEditing(entry)}
                        aria-label={t('panels.kassa.editTitle')}
                        title={t('panels.kassa.editTitle')}
                      >
                        <Pencil aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-icon"
                        onClick={() => setDeleting(entry)}
                        aria-label={t('panels.kassa.deleteTitle')}
                        title={t('panels.kassa.deleteTitle')}
                      >
                        <Trash2 aria-hidden="true" />
                      </button>
                    </td>
                  ) : null}
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={5}>
                {t('panels.kassa.dayTotal')}
              </th>
              <td className="right">
                <Money value={data.salesTotal} strong />
              </td>
              <td colSpan={manager ? 2 : 1} />
            </tr>
          </tfoot>
        </table>
      </div>
      {manager ? (
        <>
          <EditSaleModal
            entry={editing}
            fuel={editing ? fuelOf(editing.fuelId) : undefined}
            onClose={() => setEditing(null)}
          />
          <ReasonModal
            open={deleting !== null}
            title={t('panels.kassa.deleteTitle')}
            sub={
              deleting
                ? t('panels.kassa.deleteSub', { amount: formatNumber(deleting.amount) })
                : null
            }
            confirmLabel={t('common.delete')}
            danger
            pending={remove.isPending}
            error={remove.isError ? t(`errors.${toAppError(remove.error).code}`) : null}
            onClose={() => setDeleting(null)}
            onConfirm={(reason) => {
              if (!deleting) return
              remove.mutate(
                { id: deleting.id, reason },
                {
                  onSuccess: () => {
                    toast(t('panels.deleted'))
                    setDeleting(null)
                  },
                },
              )
            }}
          />
        </>
      ) : null}
    </>
  )
}

/** Naqd va terminal: kassada qancha naqd bo'lishi kerak */
function CashCard({ data, showTerminalLink }: { data: KassaDay; showTerminalLink: boolean }) {
  const { t } = useTranslation()
  const zMissing = data.terminal.filter(
    (line) => !data.zreports.some((report) => report.kind === line.kind),
  )
  return (
    <div className="card">
      <div className="section-head">
        <div>
          <h2 className="section-title">{t('panels.kassa.cashTitle')}</h2>
          <div className="muted sm">{t('panels.kassa.cashSub')}</div>
        </div>
        {showTerminalLink ? (
          <Link className="btn btn-sm" to={getNavItem('terminal').path}>
            {t('nav.terminal')}
            <ArrowRight aria-hidden="true" />
          </Link>
        ) : null}
      </div>
      {/* Kassada bo'lishi kerak = savdo − terminal (yoqilg'i) − nasiya + naqd qaytgan qarz */}
      <div className="cash-formula">
        <div>
          <small>{t('panels.kassa.salesTotal')}</small>
          <Money value={data.salesTotal} strong />
        </div>
        <span aria-hidden="true">−</span>
        <div>
          <small>{t('panels.kassa.terminalFuel')}</small>
          <Money value={data.terminalFuel} strong />
        </div>
        {data.credit.given > 0 ? (
          <>
            <span aria-hidden="true">−</span>
            <div>
              <small>{t('panels.kassa.creditGiven')}</small>
              <Money value={data.credit.given} strong />
            </div>
          </>
        ) : null}
        {data.credit.backCash > 0 ? (
          <>
            <span aria-hidden="true">+</span>
            <div>
              <small>{t('panels.kassa.creditBackCash')}</small>
              <Money value={data.credit.backCash} strong />
            </div>
          </>
        ) : null}
        <span aria-hidden="true">=</span>
        {data.cashExpected === null ? (
          <div className="accent-box blind-box">
            <small>{t('panels.kassa.cashExpected')}</small>
            <strong>
              <EyeOff aria-hidden="true" /> {t('panels.kassa.blindTitle')}
            </strong>
          </div>
        ) : (
          <div className="accent-box">
            <small>{t('panels.kassa.cashExpected')}</small>
            <Money value={data.cashExpected} strong />
          </div>
        )}
      </div>
      {data.credit.backCard > 0 ? (
        <div className="muted sm" style={{ marginBottom: 10 }}>
          {t('panels.kassa.creditCardNote', { amount: formatNumber(data.credit.backCard) })}
        </div>
      ) : null}
      {data.cashExpected === null ? (
        <div className="alert info">{t('panels.kassa.blindHint')}</div>
      ) : data.cashExpected < 0 ? (
        <div className="alert">
          <TriangleAlert aria-hidden="true" /> {t('panels.kassa.negativeCash')}
        </div>
      ) : null}
      {data.terminal.length > 0 ? (
        <div className="kind-lines">
          {data.terminal.map((line) => (
            <div key={line.kind}>
              <KindBadge kind={line.kind} />
              <span className="muted sm">{t('panels.terminal.countN', { n: line.count })}</span>
              <Money value={line.paid - line.refunded} />
            </div>
          ))}
        </div>
      ) : (
        <div className="muted sm">{t('panels.kassa.noTerminal')}</div>
      )}
      {zMissing.length > 0 && data.day < data.today ? (
        <div className="alert info" style={{ marginTop: 10 }}>
          {t('panels.kassa.zMissing', { n: zMissing.length })}
        </div>
      ) : null}
    </div>
  )
}

/**
 * Kassa paneli: kassir yoqilg'i bo'yicha kunlik JAMI sotuvni kiritadi (kolonka hisoblagichi
 * yoki miqdor), summani tizim o'zi hisoblaydi; har bir kun saqlanadi. Kassir kiritgan
 * yozuvni o'zgartira olmaydi — ega yoki admin sabab yozib tuzatadi.
 */
export function KassaPage() {
  const { t } = useTranslation()
  const language = useLanguage()
  const profile = useCurrentProfile()
  const now = useNow()
  const todayKey = toDateKey(now)
  const manager = can(profile, 'kassa', 'edit')
  const canCreate = can(profile, 'kassa', 'create')
  const [day, setDay] = useState(todayKey)
  const isPast = day < todayKey
  const query = useKassaDay(day === todayKey ? null : day)
  // Qurilma ko'rsatkichi — hozirgi holat, o'tgan kunga yozib bo'lmaydi
  const meters = usePumpMeters(canCreate && !isPast)
  const data = query.data

  const stats = data
    ? [
        {
          label: t('panels.kassa.salesTotal'),
          value: formatNumber(data.salesTotal),
          icon: Receipt,
          tone: 'var(--c1)',
        },
        {
          label: t('panels.kassa.terminalNet'),
          value: formatNumber(data.terminalNet),
          icon: CreditCard,
          tone: 'var(--c2)',
        },
        data.cashExpected === null
          ? {
              label: t('panels.kassa.cashExpected'),
              value: t('panels.kassa.blindShort'),
              icon: EyeOff,
              tone: 'var(--muted)',
            }
          : {
              label: t('panels.kassa.cashExpected'),
              value: `${data.cashExpected < 0 ? '−' : ''}${formatNumber(Math.abs(data.cashExpected))}`,
              icon: Banknote,
              tone: data.cashExpected < 0 ? 'var(--bad)' : 'var(--ok)',
            },
        {
          label: t('panels.kassa.entriesCount'),
          value: formatNumber(data.entries.length),
          icon: Gauge,
          tone: 'var(--c4)',
        },
      ]
    : []

  return (
    <div className="view">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c1)' } as CSSProperties}>
          <div className="res-ico">
            <Receipt aria-hidden="true" />
          </div>
          <div>
            <h1>{t('nav.kassa')}</h1>
            <p>{formatLongDate(dateFromKey(day), language)}</p>
          </div>
        </div>
        <div className="btn-row">
          {isPast ? null : <QuickExpense />}
          {manager ? (
            <>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setDay(toDateKey(addDays(dateFromKey(day), -1)))}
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
                  if (next && next <= todayKey) setDay(next)
                }}
              />
              {isPast ? (
                <button type="button" className="btn btn-sm" onClick={() => setDay(todayKey)}>
                  {t('panels.today')}
                </button>
              ) : null}
            </>
          ) : (
            <span className="badge badge-info">{t('panels.kassa.onlyToday')}</span>
          )}
        </div>
      </div>

      {isPast ? <div className="alert info">{t('panels.kassa.pastNote')}</div> : null}

      {query.isPending ? (
        <Skel height={420} />
      ) : query.isError ? (
        <div className="alert">
          {t(`errors.${toAppError(query.error).code}`)}{' '}
          <button type="button" className="link-btn" onClick={() => void query.refetch()}>
            {t('common.retry')}
          </button>
        </div>
      ) : data ? (
        <>
          <div className="ad-grid mini-stats">
            {stats.map((item) => (
              <div key={item.label} className="card">
                <div className="stat-label">{item.label}</div>
                <div className="stat-value num" style={{ color: item.tone }}>
                  {item.value}
                </div>
              </div>
            ))}
          </div>

          {isPast ? null : (
            <>
              <TeamStrip />
              <QuickIncome />
              <TankStrip />
            </>
          )}

          <div className="kassa-layout">
            <div className="kassa-fuels">
              <div className="section-head">
                <div>
                  <h2 className="section-title">{t('panels.kassa.enterTitle')}</h2>
                  <div className="muted sm">{t('panels.kassa.enterSub')}</div>
                </div>
              </div>
              {data.fuels.length === 0 ? (
                <div className="card empty">{t('panels.kassa.noFuels')}</div>
              ) : (
                <div className="fuel-grid">
                  {data.fuels.map((fuel) => (
                    <FuelCard
                      key={fuel.id}
                      fuel={fuel}
                      pumps={data.pumps.filter((pump) => pump.fuelId === fuel.id)}
                      meters={isPast ? [] : (meters.data ?? [])}
                      day={isPast ? day : null}
                      manager={manager}
                      canCreate={canCreate && fuel.isActive}
                    />
                  ))}
                </div>
              )}
            </div>
            <CashCard data={data} showTerminalLink={canAccess(profile, 'terminal')} />
          </div>

          <div className="card">
            <div className="section-head">
              <div>
                <h2 className="section-title">{t('panels.kassa.entriesTitle')}</h2>
                <div className="muted sm">
                  {manager ? t('panels.kassa.entriesSubManager') : t('panels.kassa.entriesSub')}
                </div>
              </div>
            </div>
            <EntriesTable data={data} manager={manager} />
          </div>
        </>
      ) : null}
    </div>
  )
}
