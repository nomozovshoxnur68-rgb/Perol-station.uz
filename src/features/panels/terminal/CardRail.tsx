import { CircleCheck, Layers, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { formatNumber } from '@/lib/format'
import { KIND_COLOR } from '../kindColors'
import type { RailCard, Scope } from './scope'
import { useScopeName } from './useScopeName'
import './payCard.css'

/** Haqiqiy kartadagi oltin chip */
function Chip() {
  return (
    <svg className="pc-chip" viewBox="0 0 44 32" aria-hidden="true">
      <rect x="0.5" y="0.5" width="43" height="31" rx="6" fill="#e3c070" stroke="#a8843a" />
      <path
        d="M0 11h14v10H0M44 11H30v10h14M14 11V1M30 11V1M14 21v10M30 21v10M14 16h16"
        fill="none"
        stroke="#a8843a"
        strokeWidth="1.4"
      />
    </svg>
  )
}

/** Karta turining yozuvi: Mastercard — ikki halqa bilan */
export function CardMark({ scope }: { scope: Scope }) {
  const name = useScopeName()
  return (
    <span className="pc-mark">
      {scope === 'mastercard' ? (
        <span className="pc-rings" aria-hidden="true">
          <i />
          <i />
        </span>
      ) : null}
      <span className="pc-name">{name(scope)}</span>
    </span>
  )
}

/**
 * Tepadagi kartalar — panelning asosiy yo'li. Bittasi bosilsa, pastdagi hamma narsa faqat shu
 * kartaniki bo'ladi; «Umumiy» — hammasi birga. Har bir karta o'z rangida, kichik bank kartasi kabi.
 */
export function CardRail({
  cards,
  picked,
  pending,
  onPick,
}: {
  cards: readonly RailCard[]
  picked: Scope
  pending: boolean
  onPick: (scope: Scope) => void
}) {
  const { t } = useTranslation()
  const active = useRef<HTMLButtonElement>(null)
  // Telefonda kartalar yon tomonga suriladi: tanlangani ko'rinib tursin
  useEffect(() => {
    const card = active.current
    const rail = card?.parentElement
    if (!card || !rail || rail.scrollWidth <= rail.clientWidth) return
    rail.scrollTo({ left: card.offsetLeft - 16 })
  }, [picked, cards.length])
  const whole = cards.filter((card) => card.scope !== null)

  return (
    <div className="pc-rail" role="group" aria-label={t('panels.terminal.rail.label')}>
      {cards.map(({ scope, totals }) => {
        const on = scope === picked
        const amount = totals.entered || totals.bank
        return (
          <button
            key={scope ?? 'all'}
            ref={on ? active : undefined}
            type="button"
            className={cn('pc', `pc-${scope ?? 'all'}`, on && 'on', amount === 0 && 'idle')}
            aria-pressed={on}
            onClick={() => onPick(scope)}
          >
            <span className="pc-top">
              {scope === null ? <Layers className="pc-all-ico" aria-hidden="true" /> : <Chip />}
              {totals.problems > 0 ? (
                <span className="pc-flag warn">
                  <TriangleAlert aria-hidden="true" />
                  {t('panels.terminal.rail.problems', { n: totals.problems })}
                </span>
              ) : totals.compared ? (
                <span className="pc-flag">
                  <CircleCheck role="img" aria-label={t('panels.terminal.scope.state.match')} />
                </span>
              ) : null}
            </span>
            <span className="pc-sum num">{pending ? '…' : formatNumber(amount)}</span>
            <span className="pc-foot">
              <span className="pc-count num">
                {amount === 0
                  ? t('panels.terminal.rail.empty')
                  : `${formatNumber(totals.count)} ${t('panels.terminal.rail.pieces')}`}
              </span>
              <CardMark scope={scope} />
            </span>
            {scope === null && amount > 0 ? (
              <span className="pc-share" aria-hidden="true">
                {whole.map((card) => {
                  const part = card.totals.entered || card.totals.bank
                  return card.scope && part > 0 ? (
                    <i
                      key={card.scope}
                      style={{ '--k': KIND_COLOR[card.scope], flexGrow: part } as CSSProperties}
                    />
                  ) : null
                })}
              </span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
