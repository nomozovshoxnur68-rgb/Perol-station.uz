import { ArrowUpRight, CircleCheck, Link2, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { panelPath, type NavKey } from '@/app/navigation'
import { Skel } from '@/features/admin/kit'
import { canAccess } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { dateFromKey, formatDayMonth } from '@/lib/dates'
import { formatNumber } from '@/lib/format'
import { Money } from '../components/shared'
import { cashBreakdown } from '../kunlik/calc'
import { useKunlikSotuv, useRahbarDays, type Span } from '../queries'
import type { FlowDay } from './flow'
import { compareDays, signedNumber } from './scope'

/** Terminal puli kiradigan panellar: shu tartibda ko'rsatiladi */
const LINKED: readonly NavKey[] = ['kassa', 'cash', 'kunlik', 'rahbar', 'hisob']

/** Panellarga havolalar — faqat ruxsati borlari; kun berilsa, o'sha kun ochiladi */
function PanelLinks({ day }: { day: string | null }) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  // Rahbar paneli bitta kun emas, davr bo'yicha ishlaydi
  const links = LINKED.filter(
    (key) => canAccess(profile, key) && (day === null || key !== 'rahbar'),
  )
  if (links.length === 0) return null
  return (
    <div className="tm-links">
      {links.map((key) => (
        <Link key={key} className="btn btn-sm" to={panelPath(key, day)}>
          {t(`nav.${key}`)}
          <ArrowUpRight aria-hidden="true" />
        </Link>
      ))}
    </div>
  )
}

/**
 * Davr bo'yicha tekshiruv: Terminalga kiritilgan pul Rahbar panelidagi karta tushumi bilan har
 * bir kun bo'yicha tengmi. Ikkalasi bazada alohida hisoblanadi — farq chiqsa, xato bor.
 */
export function PeriodCheck({ span, days }: { span: Span; days: readonly FlowDay[] | undefined }) {
  const profile = useCurrentProfile()
  return canAccess(profile, 'rahbar') ? (
    <RahbarCheck span={span} days={days} />
  ) : (
    <LinkStrip state={null} />
  )
}

function RahbarCheck({ span, days }: { span: Span; days: readonly FlowDay[] | undefined }) {
  const other = useRahbarDays(span)
  // Davr almashayotganda eski va yangi davr raqamlari solishtirilmaydi
  const ready = days && other.data && !other.isPlaceholderData
  return <LinkStrip state={ready ? compareDays(days, other.data) : null} />
}

function LinkStrip({ state }: { state: { day: string; diff: number }[] | null }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const bad = state !== null && state.length > 0
  const Icon = state === null ? Link2 : bad ? TriangleAlert : CircleCheck
  return (
    <div className={cn('card tm-linked', bad ? 'warn' : state && 'ok')}>
      <Icon aria-hidden="true" />
      <p>
        {state === null
          ? t('panels.terminal.linked.sub')
          : bad
            ? t('panels.terminal.linked.gap', {
                days: state
                  .slice(0, 4)
                  .map(
                    (item) =>
                      `${formatDayMonth(dateFromKey(item.day), language)} (${signedNumber(item.diff)})`,
                  )
                  .join(', '),
              })
            : t('panels.terminal.linked.same')}
      </p>
      <PanelLinks day={null} />
    </div>
  )
}

/**
 * Shu kunning hisobi: terminal puli kassadagi naqdga qanday ta'sir qilgani. Formula va raqamlar
 * Kunlik sotuv sahifasiniki bilan bir xil manbadan olinadi.
 */
export function DayCash({
  day,
  today,
  entered,
}: {
  day: string
  today: string
  /** Terminalda shu kunga kiritilgan jami (hamma kartalar); null — kiritilmagan */
  entered: number | null
}) {
  const { t } = useTranslation()
  const query = useKunlikSotuv(day < today ? day : null)
  const data = query.data?.day === day ? query.data : undefined
  const same = data && Math.abs(data.terminalNet - (entered ?? 0)) < 1
  const { lines, cash } = data ? cashBreakdown(data) : { lines: [], cash: null }

  return (
    <div className="card">
      <h2 className="section-title">{t('panels.terminal.linked.dayTitle')}</h2>
      {query.isError ? (
        <p className="muted sm">{t('panels.terminal.linked.dayError')}</p>
      ) : !data ? (
        <Skel height={150} />
      ) : (
        <>
          <dl className="tm-cash">
            {lines.map((line) => (
              <div key={line.key} className={line.key === 'terminal' ? 'on' : undefined}>
                <dt>
                  {line.sign < 0 ? '−' : '+'} {t(`panels.kunlik.cash.${line.key}`)}
                </dt>
                <dd>{line.value === 0 ? '0' : <Money value={line.value} />}</dd>
              </div>
            ))}
            <div className="sum">
              <dt>{t('panels.kunlik.cash.result')}</dt>
              <dd>
                {cash === null ? t('panels.kassa.blindShort') : <Money value={cash} strong />}
              </dd>
            </div>
          </dl>
          <p className={cn('tm-same', same ? 'ok' : 'warn')}>
            {same ? <CircleCheck aria-hidden="true" /> : <TriangleAlert aria-hidden="true" />}
            {same
              ? t('panels.terminal.linked.daySame')
              : t('panels.terminal.linked.dayGap', {
                  here: formatNumber(entered ?? 0),
                  there: formatNumber(data.terminalNet),
                })}
          </p>
        </>
      )}
      <PanelLinks day={day < today ? day : null} />
    </div>
  )
}
