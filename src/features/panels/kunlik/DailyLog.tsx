import { Lock, LockOpen, Pencil, Trash2 } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '@/features/admin/toast'
import { useLanguage } from '@/i18n/useLanguage'
import { formatDateTime, formatTime, toDateKey } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber, formatQuantity, formatUnit } from '@/lib/format'
import { decimalToInput, parseDecimal, roundTo, validateDecimal } from '@/lib/validation'
import { Money, ReasonModal } from '../components/shared'
import { PartsList } from './PartsList'
import { useCorrectSale, useDeleteSale, useLockDailySale, useUnlockDailySale } from '../queries'
import type { DailyLine, DailyRow, KassaEntry, KassaFuel, KunlikDay } from '../types'

/** Jadvaldagi vaqt: shu kunning o'zida — soat, boshqa kunda — sana bilan */
function whenText(iso: string | null, day: string, language: ReturnType<typeof useLanguage>) {
  if (!iso) return '—'
  const date = new Date(iso)
  return toDateKey(date) === day ? formatTime(date) : formatDateTime(date, language)
}

type LogItem =
  | { type: 'daily'; at: string; line: DailyLine; row: DailyRow }
  | { type: 'legacy'; at: string; entry: KassaEntry }

/**
 * "Smena yozuvlari": shu kunning kunlik yozuvlari (har kolonkaga bittadan) — vaqt, kolonka,
 * oldingi va yangi ko'rsatkich, hajm, summa, holat. Rahbar / Administrator qulfni sabab bilan
 * ochadi yoki qayta qulflaydi. Kunlik usulgacha mashina bo'yicha kiritilgan yozuvlar ham
 * shu yerda ("Oldingi usul") — ularni rahbar avvalgidek tuzatadi.
 */
export function DailyLog({ data }: { data: KunlikDay }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const unlock = useUnlockDailySale()
  const relock = useLockDailySale()
  const remove = useDeleteSale()
  const [unlocking, setUnlocking] = useState<{ line: DailyLine; row: DailyRow } | null>(null)
  const [editing, setEditing] = useState<KassaEntry | null>(null)
  const [deleting, setDeleting] = useState<KassaEntry | null>(null)
  const manager = data.manager
  const fuelOf = (id: string) => data.fuels.find((fuel) => fuel.id === id)

  const linked = new Set(
    data.lines.flatMap((line) => (line.row?.transactionId ? [line.row.transactionId] : [])),
  )
  const items: LogItem[] = [
    ...data.lines.flatMap((line) =>
      line.row
        ? [
            {
              type: 'daily' as const,
              at: line.row.lockedAt ?? line.row.createdAt ?? line.row.soldAt,
              line,
              row: line.row,
            },
          ]
        : [],
    ),
    ...data.entries
      .filter((entry) => !linked.has(entry.id))
      .map((entry) => ({ type: 'legacy' as const, at: entry.createdAt ?? entry.soldAt, entry })),
  ].sort((a, b) => b.at.localeCompare(a.at))

  if (items.length === 0) {
    return <div className="empty">{t('panels.kunlik.log.empty')}</div>
  }

  const fuelCell = (fuelId: string, pumpName: string | null) => {
    const fuel = fuelOf(fuelId)
    return (
      <div
        className="ks-log-line"
        style={{ '--k': `var(--c${fuel?.colorSlot ?? 8})` } as CSSProperties}
      >
        <i aria-hidden="true" />
        <div>
          <strong>{pumpName ?? t('panels.kunlik.counter.noPump')}</strong>
          <div className="muted sm">{fuel?.name[language] ?? '—'}</div>
        </div>
      </div>
    )
  }

  return (
    <>
      <div className="table-wrap ks-log">
        <table className="tbl" style={{ minWidth: 880 }}>
          <thead>
            <tr>
              <th scope="col">{t('panels.kunlik.log.time')}</th>
              <th scope="col">{t('panels.kunlik.log.pump')}</th>
              <th scope="col" className="right">
                {t('panels.kunlik.log.prev')}
              </th>
              <th scope="col" className="right">
                {t('panels.kunlik.log.curr')}
              </th>
              <th scope="col" className="right">
                {t('panels.kunlik.log.quantity')}
              </th>
              <th scope="col" className="right">
                {t('panels.kunlik.log.amount')}
              </th>
              <th scope="col">{t('panels.kunlik.log.status')}</th>
              <th scope="col">{t('panels.kunlik.log.by')}</th>
              {manager ? (
                <th scope="col" className="right">
                  <span className="sr-only">{t('common.actions')}</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              if (item.type === 'legacy') {
                const { entry } = item
                const fuel = fuelOf(entry.fuelId)
                return (
                  <tr key={`tx-${entry.id}`}>
                    <td className="nowrap num">{whenText(item.at, data.day, language)}</td>
                    <td>{fuelCell(entry.fuelId, entry.pumpName)}</td>
                    <td className="right num">
                      {entry.meterStart !== null ? formatNumber(entry.meterStart, 3) : '—'}
                    </td>
                    <td className="right num">
                      {entry.meterEnd !== null ? formatNumber(entry.meterEnd, 3) : '—'}
                    </td>
                    <td className="right num">
                      {fuel ? formatQuantity(entry.quantity, fuel.unit, language) : entry.quantity}
                    </td>
                    <td className="right">
                      <Money value={entry.amount} strong />
                    </td>
                    <td>
                      <span className="badge" title={t('panels.kunlik.log.legacyHint')}>
                        {t('panels.kunlik.log.legacy')}
                      </span>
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
                    <td className="sm">{entry.createdByName ?? '—'}</td>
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
              }

              const { line, row } = item
              const fuel = fuelOf(row.fuelId)
              const meter = row.mode === 'meter'
              return (
                <tr key={row.id}>
                  <td className="nowrap num">{whenText(item.at, data.day, language)}</td>
                  <td>{fuelCell(row.fuelId, line.pumpName)}</td>
                  <td className="right num">
                    {meter && row.visible ? formatNumber(row.prevReading ?? 0, 3) : '—'}
                  </td>
                  <td className="right num">
                    {meter && row.visible ? (
                      <strong>{formatNumber(row.currReading ?? 0, 3)}</strong>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="right num">
                    {row.visible && row.quantity !== null && fuel
                      ? formatQuantity(row.quantity, fuel.unit, language)
                      : '—'}
                  </td>
                  <td className="right">
                    {row.visible ? (
                      <>
                        <Money value={row.amount} strong />
                        {row.parts.length > 1 ? (
                          <PartsList
                            unit={fuel?.unit ?? 'l'}
                            parts={row.parts.map((part) => ({
                              ...part,
                              estimate: part.source === 'estimate',
                            }))}
                          />
                        ) : (
                          <div className="muted sm num">× {formatNumber(row.unitPrice, 2)}</div>
                        )}
                      </>
                    ) : (
                      <span className="muted" title={t('panels.kunlik.counter.hidden')}>
                        —
                      </span>
                    )}
                  </td>
                  <td>
                    <span className={`ks-status ${row.isLocked ? 'is-locked' : 'is-open'}`}>
                      {row.isLocked ? <Lock aria-hidden="true" /> : <LockOpen aria-hidden="true" />}
                      {row.isLocked ? t('panels.kunlik.log.locked') : t('panels.kunlik.log.open')}
                    </span>
                    {row.unlockCount > 0 ? (
                      <div className="muted sm" title={row.unlockReason ?? undefined}>
                        {t('panels.kunlik.log.times', { n: row.unlockCount })}
                        {row.unlockReason ? ` · ${row.unlockReason}` : ''}
                      </div>
                    ) : null}
                  </td>
                  <td className="sm">
                    {row.employeeName ?? row.createdByName ?? '—'}
                    {row.lockedByName &&
                    row.lockedByName !== (row.employeeName ?? row.createdByName) ? (
                      <div className="muted">
                        {t('panels.kunlik.log.lockedBy', { name: row.lockedByName })}
                      </div>
                    ) : null}
                  </td>
                  {manager ? (
                    <td className="right nowrap">
                      {row.isLocked ? (
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={line.hasLater}
                          title={
                            line.hasLater
                              ? t('panels.kunlik.counter.hasLater')
                              : t('panels.kunlik.unlock.title')
                          }
                          onClick={() => setUnlocking({ line, row })}
                        >
                          <LockOpen aria-hidden="true" />
                          {t('panels.kunlik.log.unlock')}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={relock.isPending}
                          onClick={() =>
                            relock.mutate(row.id, {
                              onSuccess: () => toast(t('panels.kunlik.log.relocked')),
                              onError: (error) =>
                                toast(t(`errors.${toAppError(error).code}`), true),
                            })
                          }
                        >
                          <Lock aria-hidden="true" />
                          {t('panels.kunlik.log.lock')}
                        </button>
                      )}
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
              <td colSpan={manager ? 3 : 2} />
            </tr>
          </tfoot>
        </table>
      </div>

      {manager ? (
        <>
          <ReasonModal
            open={unlocking !== null}
            title={t('panels.kunlik.unlock.title')}
            sub={
              unlocking
                ? t('panels.kunlik.unlock.sub', {
                    pump: unlocking.line.pumpName ?? t('panels.kunlik.counter.noPump'),
                  })
                : null
            }
            confirmLabel={t('panels.kunlik.log.unlock')}
            pending={unlock.isPending}
            error={unlock.isError ? t(`errors.${toAppError(unlock.error).code}`) : null}
            onClose={() => {
              unlock.reset()
              setUnlocking(null)
            }}
            onConfirm={(reason) => {
              if (!unlocking) return
              unlock.mutate(
                { id: unlocking.row.id, reason },
                {
                  onSuccess: () => {
                    toast(t('panels.kunlik.unlock.done'))
                    setUnlocking(null)
                  },
                },
              )
            }}
          />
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

/** Oldingi usuldagi (mashina bo'yicha) yozuvni rahbar tuzatadi — sabab bilan */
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
              amount: formatNumber(roundTo(roundTo(quantity, 3) * priceValue, 2)),
            })
          : fieldError
            ? t(`validation.${fieldError}`)
            : t('errors.meterNotIncreased')}
      </div>
    </ReasonModal>
  )
}
