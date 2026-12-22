import {
  ArrowRight,
  CalendarDays,
  CircleAlert,
  CircleCheck,
  Fuel,
  Gauge,
  LoaderCircle,
  Lock,
  PenLine,
  TriangleAlert,
  Wand2,
} from 'lucide-react'
import { useId, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { CloseButton, Drawer, Seg } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { useSavePriceMark } from '@/features/narx/queries'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import {
  dateFromKey,
  formatDateTime,
  formatLongDate,
  formatTime,
  fromTashkentInputValue,
  toDateKey,
} from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber, formatQuantity, formatUnit, type FuelUnit } from '@/lib/format'
import { decimalToInput, parseDecimal, roundTo, validateDecimal } from '@/lib/validation'
import { useDailyEntryContext, usePumpMeters, useSaveDailySale } from '../queries'
import type { DailyMode, DailyRow, EntryPoint, KunlikDay, MarkSource } from '../types'
import {
  chainCheck,
  dailyInputError,
  estimateStep,
  markField,
  markProblem,
  previewSteps,
  pricesFrom,
  stepOf,
  withoutEstimates,
  type Draft,
  type MarkField,
} from './calc'
import { PartsList } from './PartsList'
import { PriceMarkRow } from './PriceMarkRow'

export interface SheetTarget {
  lineKey: string
  /** Ochilgan yozuvni tuzatish (bo'sh — yangi yozuv) */
  rowId: string | null
}

/** Ikki vaqtdan keyingisi (bo'sh — ikkinchisi) */
const latest = (a: string | null | undefined, b: string): string =>
  a && new Date(a).getTime() > new Date(b).getTime() ? a : b

/**
 * "Qo'shish" oynasi — bitta kolonka uchun bitta yozuv (kuniga istalgancha):
 *   - kolonkani shu yerda almashtirish, "Saqlash va keyingisi" — navbatdagi kolonkaga o'tadi;
 *   - sana va vaqt: kassir — bugun, hozir; Administrator / Rahbar — istalgan o'tgan kun va vaqt;
 *   - zanjir: oldingi ko'rsatkich → shu yozuv → keyingi ko'rsatkich (eski kunga yozilganda
 *     keyingisidan oshmasin; bo'shliq qolsa — ko'rsatiladi);
 *   - boshlang'ich avtomatik, rahbar daftardan qo'lda yozishi mumkin;
 *   - narx o'zgargan bo'lsa — o'sha paytdagi ko'rsatkich; o'tgan kunda rahbar boshqa narx yozadi;
 *   - "Sotuvlar"da shu kunga yozilgan sotuv bo'lsa — ikki marta hisoblanmasin deb ogohlantiradi.
 * Saqlangach yozuv qulflanadi (server hisoblaydi).
 */
export function EntrySheet({
  data,
  target,
  todayKey,
  now,
  onClose,
  onSavedDay,
}: {
  data: KunlikDay
  target: SheetTarget
  todayKey: string
  now: Date
  onClose: () => void
  /** Boshqa kunga saqlandi — sahifa o'sha kunga o'tadi */
  onSavedDay: (day: string) => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const ids = { value: useId(), start: useId(), price: useId(), note: useId(), day: useId() }
  const timeId = useId()
  const manager = data.manager
  const lines = data.lines.filter((item) => item.isActive || item.key === target.lineKey)
  const editRow =
    target.rowId === null
      ? null
      : (data.lines.flatMap((item) => item.rows).find((item) => item.id === target.rowId) ?? null)

  const [lineKey, setLineKey] = useState(target.lineKey)
  const [day, setDay] = useState(editRow?.day ?? data.day)
  // Bo'sh — server qo'yadi (tuzatishda — yozuvning o'z vaqti qoladi)
  const [time, setTime] = useState('')
  const [startEdit, setStartEdit] = useState(manager && editRow?.prevManual === true)
  const [startText, setStartText] = useState(
    manager && editRow?.prevManual ? decimalToInput(editRow.prevReading, 3) : '',
  )
  const [value, setValue] = useState(editRow ? initialValue(editRow) : '')
  const [mode, setMode] = useState<Exclude<DailyMode, 'meter'>>(
    editRow?.mode === 'amount' ? 'amount' : 'quantity',
  )
  const [priceText, setPriceText] = useState(
    editRow?.manualPrice && manager ? decimalToInput(editRow.unitPrice, 2) : '',
  )
  const [note, setNote] = useState(editRow?.note ?? '')
  const [marks, setMarks] = useState<Draft['marks']>({})
  const [serverError, setServerError] = useState<string | null>(null)
  const [markErrors, setMarkErrors] = useState<Record<string, string>>({})
  const [savingMark, setSavingMark] = useState<string | null>(null)

  const line = lines.find((item) => item.key === lineKey) ?? lines[0]
  const fuel = data.fuels.find((item) => item.id === line?.fuelId)
  const unit: FuelUnit = fuel?.unit ?? 'l'
  const unitLabel = formatUnit(unit, language)
  const isToday = day === todayKey
  const rowId = editRow?.id ?? null

  // Vaqt: rahbar tanlasa — o'sha, aks holda server qo'yadi (bugun — hozir, o'tgan kunda — 23:59)
  const typedAt = manager && time ? fromTashkentInputValue(`${day}T${time}`) : null
  const timeInvalid = manager && time !== '' && typedAt === null
  const timeFuture = typedAt !== null && typedAt.getTime() > now.getTime() + 60_000
  const atIso = typedAt?.toISOString() ?? null

  const context = useDailyEntryContext(
    line
      ? {
          fuelId: line.fuelId,
          pumpId: line.pumpId,
          day: isToday ? null : day,
          at: timeInvalid ? null : atIso,
          id: rowId,
        }
      : null,
  )
  const ctx = context.isPlaceholderData ? undefined : context.data
  const meters = usePumpMeters(isToday && rowId === null)
  const save = useSaveDailySale()
  const saveMark = useSavePriceMark()

  if (!line) return null

  const meter = line.hasMeter
  const entryMode: DailyMode = meter ? 'meter' : mode
  const before = ctx?.prev ?? null
  const realBefore = before && (before.kind === 'daily' || before.kind === 'sale') ? before : null
  const next = ctx?.next ?? null

  // Boshlang'ich: avtomatik (zanjirdan) yoki rahbar qo'lda yozgan
  const startRaw = startText.trim()
  const startInvalid =
    startEdit && startRaw !== '' && validateDecimal(startRaw, { max: 1e11, decimals: 3 }) !== null
  const startParsed = startEdit && startRaw !== '' && !startInvalid ? parseDecimal(startRaw) : null
  // Kassir rahbar qo'lda yozgan boshlang'ichni o'zgartirmaydi — o'sha qoladi
  const keptManual = !manager && editRow?.prevManual === true
  const prev = !meter
    ? null
    : startParsed !== null
      ? roundTo(startParsed, 3)
      : keptManual
        ? (editRow?.prevReading ?? 0)
        : (before?.reading ?? line.initialMeter ?? 0)
  const prevManual =
    meter &&
    ((startParsed !== null &&
      (realBefore === null || roundTo(startParsed, 3) !== realBefore.reading)) ||
      keptManual)

  // Narxlar: qo'lda yozilgan boshlang'ich — hisob shu kun boshidan
  const prices = pricesFrom(
    ctx?.prices ?? null,
    prevManual && ctx ? latest(realBefore?.at, ctx.dayStart) : null,
  )
  const showPrice = manager && !isToday
  const priceRaw = showPrice ? priceText.trim() : ''
  const priceInvalid =
    priceRaw !== '' && validateDecimal(priceRaw, { positive: true, decimals: 2 }) !== null
  const customPrice = priceRaw && !priceInvalid ? parseDecimal(priceRaw) : null
  const fixedPrice = customPrice ?? (editRow?.manualPrice ? editRow.unitPrice : null)
  const basePrice = fixedPrice ?? prices?.basePrice ?? fuel?.price ?? 0
  const changes = fixedPrice === null ? (prices?.changes ?? []) : []
  const draft: Draft = { value, mode: entryMode, price: priceText, marks, untilNow: false }
  const fields = changes.map((change) => markField(change, entryMode, draft, manager))
  const steps = fields.map(stepOf)
  const price = steps[steps.length - 1]?.change.price ?? basePrice

  const raw = value.trim()
  const fieldError =
    raw === ''
      ? null
      : validateDecimal(raw, {
          positive: entryMode === 'meter',
          max: 1e11,
          decimals: entryMode === 'amount' ? 2 : 3,
        })
  const num = raw === '' || fieldError ? null : parseDecimal(raw)
  const preview = previewSteps(entryMode, num, prev, basePrice, steps)
  const markIssue = markProblem(entryMode, num, prev, steps)
  const chain = meter
    ? chainCheck(prev, num, realBefore?.reading ?? null, next?.reading ?? null)
    : null
  const valueError =
    fieldError || priceInvalid
      ? 'invalid'
      : raw === ''
        ? null
        : (dailyInputError(entryMode, num, prev, price) ??
          (chain?.issue === 'overlapNext' ? 'overlapNext' : null) ??
          markIssue?.error ??
          null)
  const startError = startInvalid
    ? 'invalid'
    : chain?.issue === 'overlapPrev'
      ? 'overlapPrev'
      : null
  const whenError = timeInvalid ? 'invalid' : timeFuture ? 'future' : ctx?.taken ? 'taken' : null
  const loading = context.isFetching && !ctx
  const canSave =
    data.canEnter &&
    ctx !== undefined &&
    raw !== '' &&
    preview !== null &&
    valueError === null &&
    startError === null &&
    whenError === null &&
    !save.isPending

  // Qurilma ko'rsatkichi — bugun, yangi yozuvda, boshlang'ichdan katta bo'lsa
  const device = meters.data?.find((item) => item.pumpId === line.pumpId)
  const offer =
    meter &&
    isToday &&
    rowId === null &&
    device?.meter != null &&
    prev !== null &&
    device.meter > prev
      ? device.meter
      : null

  const resetEntry = () => {
    setValue('')
    setMarks({})
    setStartEdit(false)
    setStartText('')
    setPriceText('')
    setNote('')
    setServerError(null)
    setMarkErrors({})
  }

  const switchTo = (key: string) => {
    if (key === lineKey || rowId !== null) return
    setLineKey(key)
    resetEntry()
  }

  const setMark = (field: MarkField, text: string, source: MarkSource) => {
    setMarks((current) => ({
      ...current,
      [field.change.id]: { value: text, source, mode: field.mode },
    }))
    setMarkErrors((current) => {
      const rest = { ...current }
      delete rest[field.change.id]
      return rest
    })
  }

  const storeMark = (field: MarkField) => {
    if (field.value === null || savingMark !== null) return
    setSavingMark(field.change.id)
    saveMark.mutate(
      {
        changeId: field.change.id,
        pumpId: line.pumpId,
        value: field.value,
        mode: field.mode,
        source: field.source,
      },
      {
        onSuccess: () => {
          toast(t('panels.kunlik.price.markSaved'))
          setMarks((current) => {
            const rest = { ...current }
            delete rest[field.change.id]
            return rest
          })
          void context.refetch()
        },
        onError: (error) =>
          setMarkErrors((current) => ({
            ...current,
            [field.change.id]: t(`errors.${toAppError(error).code}`),
          })),
        onSettled: () => setSavingMark(null),
      },
    )
  }

  const nextLine = (() => {
    const index = lines.findIndex((item) => item.key === line.key)
    return lines.slice(index + 1).find((item) => item.isActive) ?? null
  })()

  function submit(andNext: boolean) {
    if (!canSave || num === null) return
    setServerError(null)
    save.mutate(
      {
        fuelId: line.fuelId,
        pumpId: line.pumpId,
        value: num,
        mode: entryMode,
        day: isToday ? null : day,
        unitPrice: customPrice,
        marks: fields.flatMap((field) =>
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
        untilNow: false,
        id: rowId,
        at: atIso,
        // Rahbar: qo'lda yozgan boshlang'ich; avvalgi qo'lda yozilganini avtomatikka qaytarsa —
        // zanjirdagi raqam yuboriladi (server uni "qo'lda" deb belgilamaydi)
        prev: manager
          ? (startParsed ?? (editRow?.prevManual && realBefore ? realBefore.reading : null))
          : null,
        note: note.trim() || null,
      },
      {
        onSuccess: (saved) => {
          toast(
            t('panels.kunlik.entry.saved', {
              pump: line.pumpName ?? t('panels.kunlik.counter.noPump'),
              time: formatTime(new Date(saved.soldAt)),
            }),
          )
          if (andNext && nextLine) {
            setLineKey(nextLine.key)
            resetEntry()
            return
          }
          if (day !== data.day) onSavedDay(day)
          onClose()
        },
        onError: (error) => {
          const { code } = toAppError(error)
          setServerError(t(`errors.${code}`))
          // Oyna ochiq turganda narx o'zgargan yoki boshqa yozuv qo'shilgan — yangilanadi
          if (
            code === 'priceMarkRequired' ||
            code === 'meterOverlapNext' ||
            code === 'meterOverlapPrev' ||
            code === 'entryTimeTaken'
          ) {
            void context.refetch()
          }
        },
      },
    )
  }

  const pointWhen = (point: Pick<EntryPoint, 'at'> | null) => {
    if (!point?.at) return null
    const at = new Date(point.at)
    return toDateKey(at) === day ? formatTime(at) : formatDateTime(at, language, now)
  }
  const label = line.pumpName ?? t('panels.kunlik.counter.noPump')
  const entryWhen = ctx ? formatDateTime(new Date(ctx.at), language, now) : '…'

  return (
    <Drawer open onClose={onClose} label={t('panels.kunlik.entry.title', { pump: label })}>
      <div
        className="ks-sheet"
        style={{ '--k': `var(--c${fuel?.colorSlot ?? 8})` } as CSSProperties}
      >
        <div className="ks-sheet-head">
          <span className="ks-pc-ico" aria-hidden="true">
            <Fuel />
          </span>
          <div className="fill">
            <h2>
              {rowId
                ? t('panels.kunlik.entry.fixTitle', { pump: label })
                : t('panels.kunlik.entry.title', { pump: label })}
            </h2>
            <div className="muted sm">
              {fuel?.name[language] ?? '—'} ·{' '}
              {meter ? t('panels.kunlik.card.meter') : t('panels.kunlik.card.noMeter')}
            </div>
          </div>
          <CloseButton onClick={onClose} />
        </div>

        {lines.length > 1 && rowId === null ? (
          <div className="ks-sheet-pumps" role="group" aria-label={t('panels.kunlik.entry.pump')}>
            {lines.map((item) => {
              const itemFuel = data.fuels.find((f) => f.id === item.fuelId)
              return (
                <button
                  key={item.key}
                  type="button"
                  className={cn('ks-chip', item.key === line.key && 'on')}
                  style={{ '--k': `var(--c${itemFuel?.colorSlot ?? 8})` } as CSSProperties}
                  aria-pressed={item.key === line.key}
                  disabled={!item.isActive || save.isPending}
                  onClick={() => switchTo(item.key)}
                >
                  <i aria-hidden="true" />
                  {item.pumpName ?? itemFuel?.name[language] ?? '—'}
                  {item.rows.length > 0 && day === data.day ? (
                    <small>{item.rows.length}</small>
                  ) : null}
                </button>
              )
            })}
          </div>
        ) : null}

        <section className="ks-sheet-when">
          <div className="ks-field">
            <label className="lbl" htmlFor={ids.day}>
              <CalendarDays aria-hidden="true" /> {t('panels.kunlik.entry.day')}
            </label>
            {manager && rowId === null ? (
              <input
                id={ids.day}
                type="date"
                className="field"
                value={day}
                max={todayKey}
                onChange={(event) => {
                  const picked = event.target.value
                  if (picked && picked <= todayKey) {
                    setDay(picked)
                    setServerError(null)
                  }
                }}
              />
            ) : (
              <div id={ids.day} className="ks-static">
                {formatLongDate(dateFromKey(day), language)}
              </div>
            )}
          </div>
          <div className="ks-field">
            <label className="lbl" htmlFor={timeId}>
              {t('panels.kunlik.entry.time')}
            </label>
            {manager ? (
              <input
                id={timeId}
                type="time"
                className="field"
                value={time}
                aria-invalid={whenError !== null}
                onChange={(event) => {
                  setTime(event.target.value)
                  setServerError(null)
                }}
              />
            ) : (
              <div id={timeId} className="ks-static">
                {t('panels.kunlik.entry.now')}
              </div>
            )}
          </div>
          <p
            className={cn('ks-when-note', whenError && 'is-bad')}
            role={whenError ? 'alert' : undefined}
          >
            {whenError === 'invalid'
              ? t('validation.dateInvalid')
              : whenError === 'future'
                ? t('errors.timeInFuture')
                : whenError === 'taken'
                  ? t('panels.kunlik.entry.taken', {
                      time: ctx ? formatTime(new Date(ctx.at)) : '',
                    })
                  : manager
                    ? time
                      ? t('panels.kunlik.entry.timeSet', { when: entryWhen })
                      : editRow
                        ? t('panels.kunlik.entry.timeKeep', {
                            time: formatTime(new Date(editRow.soldAt)),
                          })
                        : isToday
                          ? t('panels.kunlik.entry.timeNow')
                          : t('panels.kunlik.entry.timeEnd')
                    : t('panels.kunlik.entry.cashierNow')}
          </p>
        </section>

        {!isToday && manager ? (
          <div className="ks-note is-info">{t('panels.kunlik.entry.pastNote')}</div>
        ) : null}

        {editRow?.unlockReason ? (
          <div className="ks-note">
            <TriangleAlert aria-hidden="true" />
            {t('panels.kunlik.counter.reopenedNote', {
              name: editRow.unlockedByName ?? '—',
              reason: editRow.unlockReason,
            })}
          </div>
        ) : null}

        {meter ? (
          <ChainView
            loading={loading}
            before={before}
            beforeWhen={pointWhen(before)}
            next={next}
            nextWhen={pointWhen(next)}
            start={prev}
            end={num}
            when={entryWhen}
            gapBefore={chain?.gapBefore ?? null}
            gapAfter={chain?.gapAfter ?? null}
            issue={chain?.issue ?? null}
            manual={prevManual}
            unit={unit}
          />
        ) : null}

        {meter ? (
          <div className="ks-field">
            <div className="ks-start-head">
              <label className="lbl" htmlFor={ids.start}>
                {t('panels.kunlik.entry.start')}
              </label>
              {manager ? (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => {
                    const on = !startEdit
                    setStartEdit(on)
                    setStartText(on ? decimalToInput(prev ?? 0, 3) : '')
                  }}
                >
                  {startEdit
                    ? t('panels.kunlik.entry.startAuto')
                    : t('panels.kunlik.entry.startEdit')}
                </button>
              ) : null}
            </div>
            {startEdit ? (
              <input
                id={ids.start}
                className="field ks-lcd-input is-small"
                inputMode="decimal"
                autoComplete="off"
                value={startText}
                aria-invalid={startError !== null}
                onChange={(event) => {
                  setStartText(event.target.value)
                  setMarks((current) => withoutEstimates(current))
                }}
              />
            ) : (
              <div
                id={ids.start}
                className="ks-lcd-input is-small is-readonly"
                aria-readonly="true"
              >
                {loading ? '…' : formatNumber(prev ?? 0, 3)}
              </div>
            )}
            <div className={cn('hint', startError && 'is-bad')}>
              {startError === 'overlapPrev'
                ? t('panels.kunlik.entry.overlapPrev', {
                    value: formatNumber(realBefore?.reading ?? 0, 3),
                  })
                : startError === 'invalid'
                  ? t('validation.numberInvalid')
                  : startEdit
                    ? t('panels.kunlik.entry.startManualHint')
                    : before?.kind === 'initial'
                      ? t('panels.kunlik.entry.startInitial')
                      : before?.kind === 'none'
                        ? t('panels.kunlik.entry.startNone')
                        : keptManual
                          ? t('panels.kunlik.card.prevManualHint')
                          : t('panels.kunlik.entry.startAutoHint')}
            </div>
          </div>
        ) : (
          <div className="ks-field">
            <span className="lbl">{t('panels.kunlik.counter.modeLabel')}</span>
            <Seg<Exclude<DailyMode, 'meter'>>
              label={t('panels.kunlik.counter.modeLabel')}
              value={mode}
              onChange={(nextMode) => {
                setMode(nextMode)
                setValue('')
                setMarks({})
              }}
              options={[
                { value: 'quantity', label: unitLabel },
                { value: 'amount', label: t('panels.som') },
              ]}
            />
          </div>
        )}

        {fields.map((field) => (
          <PriceMarkRow
            key={field.change.id}
            field={field}
            unit={unit}
            day={day}
            prevReading={prev}
            nextHint={false}
            editable={data.canEnter && !save.isPending}
            estimate={
              prices && ctx
                ? estimateStep(fields, field.change.id, prev, num, {
                    prevAt: prices.prevAt,
                    until: ctx.at,
                  })
                : null
            }
            estimateBlocked={raw === ''}
            error={
              field.invalid
                ? 'invalid'
                : markIssue?.id === field.change.id && raw !== ''
                  ? markIssue.error
                  : null
            }
            serverError={markErrors[field.change.id] ?? null}
            saving={savingMark === field.change.id}
            onChange={(text, source) => setMark(field, text, source)}
            onSave={() => storeMark(field)}
          />
        ))}

        <div className="ks-field">
          <label className="lbl" htmlFor={ids.value}>
            {meter
              ? t('panels.kunlik.entry.end')
              : mode === 'amount'
                ? t('panels.kunlik.counter.amountInput')
                : t('panels.kunlik.counter.quantityInput', { unit: unitLabel })}
          </label>
          <input
            id={ids.value}
            className="field ks-lcd-input"
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="done"
            data-autofocus
            placeholder={meter ? decimalToInput(prev ?? 0, 3) : '0'}
            value={value}
            disabled={!data.canEnter || save.isPending}
            aria-invalid={valueError !== null}
            onChange={(event) => {
              setValue(event.target.value)
              setMarks((current) => withoutEstimates(current))
              setServerError(null)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                submit(false)
              }
            }}
          />
          {meter && next ? (
            <div className="hint">
              {t('panels.kunlik.entry.endMax', { value: formatNumber(next.reading, 3) })}
            </div>
          ) : null}
        </div>

        {offer !== null ? (
          <button
            type="button"
            className="btn btn-sm ks-device"
            onClick={() => setValue(decimalToInput(offer, 3))}
          >
            <Wand2 aria-hidden="true" />
            {t('panels.kunlik.entry.fromDevice', { value: formatNumber(offer, 3) })}
          </button>
        ) : null}

        {showPrice ? (
          <div className="ks-field">
            <label className="lbl" htmlFor={ids.price}>
              {t('panels.kunlik.entry.price', { unit: unitLabel })}
            </label>
            <input
              id={ids.price}
              className="field"
              inputMode="decimal"
              autoComplete="off"
              placeholder={formatNumber(price, 2)}
              value={priceText}
              aria-invalid={priceInvalid}
              onChange={(event) => setPriceText(event.target.value)}
            />
            <div className="hint">{t('panels.kunlik.counter.priceHint')}</div>
          </div>
        ) : null}

        <div
          className={cn(
            'ks-preview',
            valueError ? 'is-bad' : preview && raw !== '' ? 'is-ok' : null,
          )}
          aria-live="polite"
        >
          {valueError ? (
            <>
              <CircleAlert aria-hidden="true" />
              {valueError === 'meterBelowPrev'
                ? t('panels.kunlik.counter.meterBelowPrev', { prev: formatNumber(prev ?? 0, 3) })
                : valueError === 'overlapNext'
                  ? t('panels.kunlik.entry.overlapNext', {
                      value: formatNumber(next?.reading ?? 0, 3),
                      when: pointWhen(next) ?? '',
                    })
                  : valueError === 'noPrice'
                    ? t('errors.noPrice')
                    : valueError === 'markRequired' || valueError === 'markRange'
                      ? t(
                          `errors.${valueError === 'markRange' ? 'markRange' : 'priceMarkRequired'}`,
                        )
                      : t('validation.numberInvalid')}
            </>
          ) : preview && raw !== '' ? (
            <>
              <CircleCheck aria-hidden="true" />
              {t('panels.kunlik.counter.soldLine', {
                quantity: formatQuantity(preview.quantity, unit, language),
                amount: formatNumber(preview.amount),
              })}
            </>
          ) : (
            <span>
              {meter
                ? t('panels.kunlik.counter.meterHint')
                : mode === 'amount'
                  ? t('panels.kunlik.counter.amountHint')
                  : t('panels.kunlik.counter.quantityHint')}
            </span>
          )}
        </div>
        {preview && !valueError && raw !== '' ? (
          <PartsList parts={preview.parts} unit={unit} />
        ) : null}

        <div className="ks-field">
          <label className="lbl" htmlFor={ids.note}>
            {t('panels.kunlik.entry.note')}
          </label>
          <input
            id={ids.note}
            className="field"
            maxLength={300}
            autoComplete="off"
            value={note}
            placeholder={t('panels.kunlik.entry.notePlaceholder')}
            onChange={(event) => setNote(event.target.value)}
          />
        </div>

        {ctx && ctx.otherSales.count > 0 ? (
          <div className="ks-note" role="note">
            <TriangleAlert aria-hidden="true" />
            {t('panels.kunlik.entry.otherSales', {
              n: ctx.otherSales.count,
              quantity: formatQuantity(ctx.otherSales.quantity, unit, language),
              amount: formatNumber(ctx.otherSales.amount),
            })}
          </div>
        ) : null}

        {serverError ? (
          <div className="ks-preview is-bad" role="alert">
            <CircleAlert aria-hidden="true" /> {serverError}
          </div>
        ) : null}

        <div className="ks-sheet-foot">
          <span className="ks-sheet-lock">
            <Lock aria-hidden="true" /> {t('panels.kunlik.entry.lockNote')}
          </span>
          <div className="ks-sheet-btns">
            <button type="button" className="btn" disabled={save.isPending} onClick={onClose}>
              {t('common.cancel')}
            </button>
            {nextLine && rowId === null ? (
              <button
                type="button"
                className="btn"
                disabled={!canSave}
                onClick={() => submit(true)}
              >
                {t('panels.kunlik.entry.saveNext')}
                <ArrowRight aria-hidden="true" />
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-primary"
              disabled={!canSave}
              onClick={() => submit(false)}
            >
              {save.isPending ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <Lock aria-hidden="true" />
              )}
              {t('panels.kunlik.counter.save')}
            </button>
          </div>
        </div>
      </div>
    </Drawer>
  )
}

/** Tuzatilayotgan yozuvning avvalgi qiymati (maydonda) */
function initialValue(row: DailyRow): string {
  if (!row.visible) return ''
  const number =
    row.mode === 'meter' ? row.currReading : row.mode === 'amount' ? row.amount : row.quantity
  return number === null ? '' : decimalToInput(number, row.mode === 'amount' ? 2 : 3)
}

/**
 * Hisoblagich zanjiri: oldingi ko'rsatkich → shu yozuv → keyingi ko'rsatkich.
 * Bo'shliq (yozilmay qolgan litr) va ustma-ust tushish shu yerda ko'rinadi.
 */
function ChainView({
  loading,
  before,
  beforeWhen,
  next,
  nextWhen,
  start,
  end,
  when,
  gapBefore,
  gapAfter,
  issue,
  manual,
  unit,
}: {
  loading: boolean
  before: EntryPoint | null
  beforeWhen: string | null
  next: EntryPoint | null
  nextWhen: string | null
  start: number | null
  end: number | null
  when: string
  gapBefore: number | null
  gapAfter: number | null
  issue: 'overlapPrev' | 'overlapNext' | null
  manual: boolean
  unit: FuelUnit
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const link = (gap: number | null, bad: boolean) => (
    <div
      className={cn('ks-chain-link', gap !== null && 'is-gap', bad && 'is-bad')}
      aria-hidden={gap === null && !bad}
    >
      {bad ? (
        <span>{t('panels.kunlik.chain.overlap')}</span>
      ) : gap !== null ? (
        <span>
          {t('panels.kunlik.chain.gap', { quantity: formatQuantity(gap, unit, language) })}
        </span>
      ) : (
        <ArrowRight aria-hidden="true" />
      )}
    </div>
  )
  return (
    <div
      className={cn('ks-chain', loading && 'is-loading')}
      aria-label={t('panels.kunlik.chain.title')}
    >
      <div className="ks-chain-node">
        <small>{t('panels.kunlik.chain.prev')}</small>
        <b className="num">{before ? formatNumber(before.reading, 3) : '—'}</b>
        <span>
          {before?.kind === 'initial'
            ? t('panels.kunlik.chain.initial')
            : before?.kind === 'none'
              ? t('panels.kunlik.chain.none')
              : before?.kind === 'sale'
                ? t('panels.kunlik.chain.sale', { when: beforeWhen ?? '' })
                : (beforeWhen ?? '—')}
        </span>
      </div>
      {link(gapBefore, issue === 'overlapPrev')}
      <div className="ks-chain-node is-this">
        <small>
          <Gauge aria-hidden="true" /> {t('panels.kunlik.chain.this')}
          {manual ? (
            <em className="ks-pc-tag">
              <PenLine aria-hidden="true" />
              {t('panels.kunlik.card.prevManual')}
            </em>
          ) : null}
        </small>
        <b className="num">
          {formatNumber(start ?? 0, 3)} → {end !== null ? formatNumber(end, 3) : '?'}
        </b>
        <span>{when}</span>
      </div>
      {link(gapAfter, issue === 'overlapNext')}
      <div className={cn('ks-chain-node', !next && 'is-empty')}>
        <small>{t('panels.kunlik.chain.next')}</small>
        <b className="num">{next ? formatNumber(next.reading, 3) : '—'}</b>
        <span>{next ? (nextWhen ?? '—') : t('panels.kunlik.chain.noNext')}</span>
      </div>
    </div>
  )
}
