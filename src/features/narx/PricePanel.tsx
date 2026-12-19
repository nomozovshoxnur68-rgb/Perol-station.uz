import { History, Tag, TrendingDown, TrendingUp, Undo2 } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Skel, Tabs } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { ReasonModal } from '@/features/panels/components/shared'
import { usePanelFuels } from '@/features/panels/queries'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { formatDateTime } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber, formatUnit } from '@/lib/format'
import { changePercent, currentItem } from './calc'
import { PriceDialog } from './PriceDialog'
import { useCancelFuelPrice, useFuelPrices } from './queries'
import type { PriceItem } from './types'
import './narx.css'

const FIRST_ROWS = 10

/** Narx necha foizga o'zgargani: yuqoriga / pastga */
function Change({ item }: { item: PriceItem }) {
  const percent = changePercent(item.oldPrice, item.price)
  if (percent === null || percent === 0) return null
  const up = percent > 0
  return (
    <span className={cn('nx-change', up ? 'is-up' : 'is-down')}>
      {up ? <TrendingUp aria-hidden="true" /> : <TrendingDown aria-hidden="true" />}
      {up ? '+' : '−'}
      {formatNumber(Math.abs(percent), 1)}%
    </span>
  )
}

/**
 * Narxlar: har yoqilg'ining hozirgi narxi (qachondan beri) va hamma o'zgarishlar tarixi —
 * sana, soat, eski va yangi narx, kim. Xato kiritilgan oxirgi narx sabab bilan bekor qilinadi.
 */
export function PricePanel() {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const history = useFuelPrices()
  const fuels = usePanelFuels()
  const cancel = useCancelFuelPrice()
  const [pricing, setPricing] = useState<string | null>(null)
  const [cancelling, setCancelling] = useState<PriceItem | null>(null)
  const [filter, setFilter] = useState('all')
  const [all, setAll] = useState(false)

  if (history.isPending || fuels.isPending) return <Skel height={220} />
  if (!history.data || !fuels.data) {
    return (
      <div className="alert">
        {t(`errors.${toAppError(history.error ?? fuels.error).code}`)}{' '}
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            void history.refetch()
            void fuels.refetch()
          }}
        >
          {t('common.retry')}
        </button>
      </div>
    )
  }

  const { items, canEdit } = history.data
  const fuelList = fuels.data
  const active = fuelList.filter((fuel) => fuel.isActive)
  if (active.length === 0) return null
  const rows = items.filter((item) => filter === 'all' || item.fuelId === filter)
  const shown = all ? rows : rows.slice(0, FIRST_ROWS)

  return (
    <div className="card nx">
      <div className="section-head">
        <div>
          <h2 className="section-title">{t('narx.panelTitle')}</h2>
          <div className="muted sm">{t('narx.panelSub')}</div>
        </div>
      </div>

      <div className="nx-cards">
        {active.map((fuel) => {
          const current = currentItem(items, fuel.id)
          return (
            <div
              key={fuel.id}
              className="nx-card"
              style={{ '--k': `var(--c${fuel.colorSlot})` } as CSSProperties}
            >
              <div className="nx-card-name">
                <i aria-hidden="true" />
                {fuel.name[language]}
                {current ? <Change item={current} /> : null}
              </div>
              <div className="nx-card-price">
                {formatNumber(current?.price ?? fuel.price, 2)}
                <small>
                  {t('panels.som')} / {formatUnit(fuel.unit, language)}
                </small>
              </div>
              <div className="muted sm">
                {current
                  ? t('narx.since', { time: formatDateTime(new Date(current.startsAt), language) })
                  : t('narx.noHistory')}
              </div>
              {canEdit ? (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  aria-label={`${t('narx.change')}: ${fuel.name[language]}`}
                  onClick={() => setPricing(fuel.id)}
                >
                  <Tag aria-hidden="true" />
                  {t('narx.change')}
                </button>
              ) : null}
            </div>
          )
        })}
      </div>

      <h3 className="nx-sub">
        <History aria-hidden="true" />
        {t('narx.history')}
      </h3>
      {active.length > 1 ? (
        <Tabs
          label={t('narx.history')}
          value={filter}
          onChange={(value) => {
            setFilter(value)
            setAll(false)
          }}
          options={[
            { value: 'all', label: t('narx.all') },
            ...active.map((fuel) => ({ value: fuel.id, label: fuel.name[language] })),
          ]}
        />
      ) : null}
      <div className="table-wrap">
        <table className="tbl" style={{ minWidth: 640 }}>
          <thead>
            <tr>
              <th scope="col">{t('narx.cols.when')}</th>
              <th scope="col">{t('narx.cols.fuel')}</th>
              <th scope="col" className="right">
                {t('narx.cols.old')}
              </th>
              <th scope="col" className="right">
                {t('narx.cols.new')}
              </th>
              <th scope="col">{t('narx.cols.by')}</th>
              {canEdit ? (
                <th scope="col" className="right">
                  <span className="sr-only">{t('common.actions')}</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {shown.map((item) => {
              const fuel = fuelList.find((entry) => entry.id === item.fuelId)
              return (
                <tr key={item.id} className={cn(item.cancelledAt !== null && 'off')}>
                  <td className="nowrap num">
                    <strong>{formatDateTime(new Date(item.startsAt), language)}</strong>
                  </td>
                  <td>
                    <span
                      className="nx-fuel"
                      style={{ '--k': `var(--c${fuel?.colorSlot ?? 8})` } as CSSProperties}
                    >
                      <i aria-hidden="true" />
                      {fuel?.name[language] ?? '—'}
                    </span>
                  </td>
                  <td className="right num">
                    {item.oldPrice !== null ? formatNumber(item.oldPrice, 2) : '—'}
                  </td>
                  <td className="right num nowrap">
                    <Change item={item} /> <strong>{formatNumber(item.price, 2)}</strong>
                  </td>
                  <td className="sm">
                    {item.byName ?? '—'}
                    {item.note ? <div className="muted">{item.note}</div> : null}
                    {item.cancelledAt ? (
                      <div className="nx-cancelled">
                        {t('narx.cancelled', { reason: item.cancelReason ?? '—' })}
                      </div>
                    ) : null}
                  </td>
                  {canEdit ? (
                    <td className="right nowrap">
                      {item.isLast && item.oldPrice !== null ? (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setCancelling(item)}
                        >
                          <Undo2 aria-hidden="true" />
                          {t('narx.cancel')}
                        </button>
                      ) : null}
                    </td>
                  ) : null}
                </tr>
              )
            })}
            {shown.length === 0 ? (
              <tr>
                <td colSpan={canEdit ? 6 : 5} className="empty">
                  {t('narx.empty')}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {rows.length > shown.length ? (
        <button type="button" className="btn btn-sm nx-more" onClick={() => setAll(true)}>
          {t('narx.showAll', { n: rows.length })}
        </button>
      ) : null}

      {pricing ? <PriceDialog fuelId={pricing} onClose={() => setPricing(null)} /> : null}
      <ReasonModal
        open={cancelling !== null}
        title={t('narx.cancelTitle')}
        sub={
          cancelling
            ? t('narx.cancelSub', {
                price: formatNumber(cancelling.price, 2),
                old: formatNumber(cancelling.oldPrice ?? 0, 2),
              })
            : null
        }
        confirmLabel={t('narx.cancelOk')}
        danger
        pending={cancel.isPending}
        error={cancel.isError ? t(`errors.${toAppError(cancel.error).code}`) : null}
        onClose={() => {
          cancel.reset()
          setCancelling(null)
        }}
        onConfirm={(reason) => {
          if (!cancelling) return
          cancel.mutate(
            { id: cancelling.id, reason },
            {
              onSuccess: () => {
                toast(t('narx.cancelDone'))
                setCancelling(null)
              },
            },
          )
        }}
      />
    </div>
  )
}
