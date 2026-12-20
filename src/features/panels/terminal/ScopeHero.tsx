import { CircleCheck, FileX, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { dateFromKey, formatDayMonth, formatLongDate, formatWeekday } from '@/lib/dates'
import { formatNumber, formatUnit, type FuelUnit } from '@/lib/format'
import type { Span } from '../queries'
import { CardMark } from './CardRail'
import { signedNumber, type Scope, type ScopeTotals } from './scope'

/**
 * Tanlangan kartaning asosiy raqamlari, o'sha karta rangida: kassaga kiritilgan pul (boshqa
 * panellarda ham shu summa), to'lovlar soni, bank ko'chirmasidagi pul va farqi.
 */
export function ScopeHero({
  scope,
  span,
  totals,
  share,
  unit,
  pending,
  ownOnly,
}: {
  scope: Scope
  span: Span
  totals: ScopeTotals
  share: number | null
  /** Taxminiy hajm birligi; null — hajm ko'rsatilmaydi */
  unit: FuelUnit | null
  pending: boolean
  /** Kassir: faqat o'zi kiritgan to'lovlar, bank bilan solishtirish yo'q */
  ownOnly: boolean
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const from = dateFromKey(span.from)
  const when =
    span.from === span.to
      ? `${formatLongDate(from, language)}, ${formatWeekday(from, language).toLowerCase()}`
      : `${formatDayMonth(from, language)} – ${formatDayMonth(dateFromKey(span.to), language)}`
  const notes = [
    ownOnly ? t('panels.terminal.scope.own') : t('panels.terminal.scope.entered'),
    share !== null && scope !== null && totals.entered > 0
      ? t('panels.terminal.scope.share', { percent: formatNumber(share, 1) })
      : null,
    unit && totals.volume !== null
      ? // Uzilmas bo'shliq: "179 L" ikki qatorga bo'linmasin
        `≈\u00A0${formatNumber(totals.volume)}\u00A0${formatUnit(unit, language)}`
      : null,
  ].filter(Boolean)

  return (
    <section className={cn('tm-hero', `pc-${scope ?? 'all'}`)}>
      <div className="tm-hero-main">
        <div className="tm-hero-top">
          <CardMark scope={scope} />
          <span>{when}</span>
        </div>
        <div className="tm-hero-sum num">
          {pending ? '…' : formatNumber(totals.entered)}
          <small>{t('common.currency')}</small>
        </div>
        <div className="tm-hero-note num">{notes.join(' · ')}</div>
      </div>
      <dl className="tm-facts">
        <div>
          <dt>{t('panels.terminal.flow.payments')}</dt>
          <dd className="num">{pending ? '…' : formatNumber(totals.count)}</dd>
        </div>
        {ownOnly ? null : (
          <>
            <div>
              <dt>{t('panels.terminal.flow.average')}</dt>
              <dd className="num">
                {totals.average === null ? '—' : formatNumber(totals.average)}
              </dd>
            </div>
            <div>
              <dt>{t('panels.terminal.scope.bank')}</dt>
              <dd className="num">{totals.compared ? formatNumber(totals.bank) : '—'}</dd>
            </div>
            <CheckFact totals={totals} />
          </>
        )}
      </dl>
    </section>
  )
}

/** Bank bilan solishtirish natijasi: mos, farqi bor yoki bank fayli yo'q */
function CheckFact({ totals }: { totals: ScopeTotals }) {
  const { t } = useTranslation()
  const { problems, compared, noBank } = totals
  const tone = problems > 0 ? 'warn' : compared ? 'ok' : undefined
  return (
    <div className={tone}>
      <dt>{t('panels.terminal.scope.diff')}</dt>
      <dd className="num">
        {problems > 0 ? (
          <TriangleAlert aria-hidden="true" />
        ) : compared ? (
          <CircleCheck aria-hidden="true" />
        ) : (
          <FileX aria-hidden="true" />
        )}
        {!compared
          ? t('panels.terminal.scope.state.noBank')
          : problems === 0
            ? t('panels.terminal.scope.state.match')
            : Math.round(totals.diff) === 0
              ? t('panels.terminal.scope.problemDays', { n: problems })
              : signedNumber(totals.diff)}
      </dd>
      {problems > 0 && Math.round(totals.diff) !== 0 ? (
        <dd className="tm-fact-sub">{t('panels.terminal.scope.problemDays', { n: problems })}</dd>
      ) : compared && noBank > 0 ? (
        <dd className="tm-fact-sub">{t('panels.terminal.scope.noBankDays', { n: noBank })}</dd>
      ) : null}
    </div>
  )
}
