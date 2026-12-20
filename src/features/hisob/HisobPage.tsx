import {
  ArrowDown,
  ArrowRight,
  Calculator,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'
import { type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { panelPath, type NavKey } from '@/app/navigation'
import { SectionHead, Skel } from '@/features/admin/kit'
import { canAccess } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useLanguage } from '@/i18n/useLanguage'
import { seriesColor } from '@/lib/chart-colors'
import { addDays, dateFromKey, formatLongDate, isDateKey, toDateKey } from '@/lib/dates'
import { useDayParam } from '@/lib/dayParam'
import { toAppError } from '@/lib/errors'
import { formatNumber, formatQuantity } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { auditFormulas, auditSummary, type Formula, type FormulaKey } from './calc'
import './hisob.css'
import { useCalcAudit } from './queries'
import type { AuditCheck, AuditCode, AuditFuelLine, AuditStatus, CalcAudit } from './types'

const STATUS_ICON: Record<AuditStatus, LucideIcon> = {
  ok: CircleCheck,
  warn: TriangleAlert,
  fail: CircleAlert,
  unknown: CircleHelp,
}

/** Tekshiruv muammo ko'rsatsa — qaysi bo'limda tuzatiladi */
const CHECK_LINK: Record<AuditCode, NavKey> = {
  revenue_link: 'kunlik',
  split: 'kunlik',
  terminal_sales: 'terminal',
  credit_sales: 'nasiya',
  cash: 'kunlik',
  stock_negative: 'qabul',
  stock_tanks: 'rezervuar',
  fifo: 'qabul',
  unknown_cost: 'qabul',
  meters: 'kassa',
  closing: 'kunlik',
}

type SourceKey =
  'kassa' | 'device' | 'vehicles' | 'terminal' | 'credit' | 'income' | 'expense' | 'deliveries'

/** Ro'yxatli tekshiruvda har bir yoqilg'i qatori qaysi ko'rinishda yoziladi */
const LINE_KIND: Partial<Record<AuditCode, 'credit' | 'tanks' | 'fifo' | 'book'>> = {
  credit_sales: 'credit',
  stock_tanks: 'tanks',
  fifo: 'fifo',
  stock_negative: 'book',
}

/**
 * Hisob markazi: bir kunning hamma hisobi — har bir raqam qayerdan olinadi (manba),
 * qanday qo'shiladi (formula), qaysi panelda ko'rinadi va panellar bir-biriga mosmi.
 */
export function HisobPage() {
  const { t } = useTranslation()
  const language = useLanguage()
  const today = toDateKey(useNow())
  const [picked, setDay] = useDayParam(today)
  const day = picked ?? today
  const query = useCalcAudit(day)
  const audit = query.data
  const move = (count: number) => setDay(toDateKey(addDays(dateFromKey(day), count)))

  return (
    <div className="view hb">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c2)' } as CSSProperties}>
          <div className="res-ico">
            <Calculator aria-hidden="true" />
          </div>
          <div>
            <h1>{t('hisob.title')}</h1>
            <p>{t('hisob.sub')}</p>
          </div>
        </div>
      </div>

      <div className="hb-daybar">
        <button
          type="button"
          className="btn btn-icon"
          onClick={() => move(-1)}
          aria-label={t('money.day.prev')}
        >
          <ChevronLeft aria-hidden="true" />
        </button>
        <strong>{formatLongDate(dateFromKey(day), language)}</strong>
        <button
          type="button"
          className="btn btn-icon"
          disabled={day >= today}
          onClick={() => move(1)}
          aria-label={t('money.day.next')}
        >
          <ChevronRight aria-hidden="true" />
        </button>
        <input
          type="date"
          className="field"
          value={day}
          max={today}
          aria-label={t('hisob.pickDay')}
          onChange={(event) => {
            if (isDateKey(event.target.value) && event.target.value <= today) {
              setDay(event.target.value)
            }
          }}
        />
      </div>

      {query.isError ? (
        <div className="card hb-error" role="alert">
          <CircleAlert aria-hidden="true" />
          <span>{t(`errors.${toAppError(query.error).code}`)}</span>
        </div>
      ) : !audit ? (
        <>
          <Skel height={86} />
          <Skel height={320} />
        </>
      ) : (
        <AuditView audit={audit} />
      )}
    </div>
  )
}

function AuditView({ audit }: { audit: CalcAudit }) {
  const { t } = useTranslation()
  const formulas = auditFormulas(audit)
  const summary = auditSummary(audit.checks, formulas)
  const Icon = STATUS_ICON[summary.worst]
  return (
    <>
      <div className={`card hb-summary ${summary.worst}`} role="status">
        <Icon aria-hidden="true" />
        <div>
          <strong>{t(`hisob.summary.${summary.worst}`)}</strong>
          <p>
            {t('hisob.summary.counts', {
              total: summary.total,
              ok: summary.ok,
              warn: summary.warn + summary.unknown,
              fail: summary.fail,
            })}
          </p>
        </div>
      </div>

      <section className="card">
        <SectionHead title={t('hisob.scheme.title')} sub={t('hisob.scheme.sub')} />
        <Scheme audit={audit} formulas={formulas} />
      </section>

      <section className="card">
        <SectionHead title={t('hisob.formulas.title')} sub={t('hisob.formulas.sub')} />
        <div className="hb-formulas">
          {formulas.map((formula) => (
            <FormulaCard key={formula.key} formula={formula} day={audit.day} />
          ))}
        </div>
      </section>

      <section className="card">
        <SectionHead title={t('hisob.checks.title')} sub={t('hisob.checks.sub')} />
        <ul className="hb-checks">
          {audit.checks.map((check) => (
            <CheckRow key={check.code} check={check} day={audit.day} />
          ))}
        </ul>
      </section>

      <section className="card">
        <SectionHead title={t('hisob.fuels.title')} sub={t('hisob.fuels.sub')} />
        <FuelTable audit={audit} />
      </section>

      <section className="card">
        <SectionHead title={t('hisob.terms.title')} />
        <dl className="hb-glossary">
          {(['fifo', 'book', 'live', 'credit', 'commission', 'closing'] as const).map((key) => (
            <div key={key}>
              <dt>{t(`hisob.glossary.${key}.title`)}</dt>
              <dd>{t(`hisob.glossary.${key}.text`)}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  )
}

/** Bo'limning shu kuniga havola (ruxsat bo'lmasa — oddiy matn) */
function PanelLink({ panel, day, children }: { panel: NavKey; day: string; children: ReactNode }) {
  const profile = useCurrentProfile()
  if (!canAccess(profile, panel)) return <span>{children}</span>
  return <Link to={panelPath(panel, day)}>{children}</Link>
}

function money(value: number | null): string {
  return value === null ? '—' : formatNumber(Math.round(value))
}

/** Manbalar → formulalar → panellar: har bir raqam qayerdan kelib, qayerda ko'rinadi */
function Scheme({ audit, formulas }: { audit: CalcAudit; formulas: Formula[] }) {
  const { t } = useTranslation()
  const { sources } = audit
  const items: { key: SourceKey; value: number; panel: NavKey }[] = [
    { key: 'kassa', value: sources.kassa.amount, panel: 'kassa' },
    { key: 'device', value: sources.device.amount, panel: 'kolonka' },
    { key: 'vehicles', value: sources.vehicles.amount, panel: 'sotuv' },
    { key: 'terminal', value: sources.terminal.fuel, panel: 'terminal' },
    { key: 'credit', value: sources.credit.given, panel: 'nasiya' },
    { key: 'income', value: sources.income.total, panel: 'kirim' },
    { key: 'expense', value: sources.expense.total, panel: 'chiqim' },
    { key: 'deliveries', value: sources.deliveries.cost, panel: 'qabul' },
  ]
  const shown = new Map<NavKey, FormulaKey[]>()
  for (const formula of formulas) {
    for (const panel of formula.panels) {
      shown.set(panel, [...(shown.get(panel) ?? []), formula.key])
    }
  }
  return (
    <div className="hb-scheme">
      <div className="hb-col">
        <h3>{t('hisob.scheme.sources')}</h3>
        <ul>
          {items.map((item) => (
            <li key={item.key}>
              <PanelLink panel={item.panel} day={audit.day}>
                {t(`hisob.source.${item.key}`)}
              </PanelLink>
              <b>{money(item.value)}</b>
            </li>
          ))}
        </ul>
      </div>
      <div className="hb-arrow" aria-hidden="true">
        <ArrowRight />
        <ArrowDown />
      </div>
      <div className="hb-col mid">
        <h3>{t('hisob.scheme.formulas')}</h3>
        <ul>
          {formulas.map((formula) => (
            <li key={formula.key} className={formula.ok ? 'ok' : 'fail'}>
              <span>{t(`hisob.formula.${formula.key}.title`)}</span>
              <b>{money(formula.result ?? formula.sum)}</b>
            </li>
          ))}
        </ul>
      </div>
      <div className="hb-arrow" aria-hidden="true">
        <ArrowRight />
        <ArrowDown />
      </div>
      <div className="hb-col">
        <h3>{t('hisob.scheme.panels')}</h3>
        <ul>
          {[...shown.entries()].map(([panel, keys]) => (
            <li key={panel} className="stack">
              <PanelLink panel={panel} day={audit.day}>
                {t(`nav.${panel}`)}
              </PanelLink>
              <small>{keys.map((key) => t(`hisob.formula.${key}.short`)).join(' · ')}</small>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function FormulaCard({ formula, day }: { formula: Formula; day: string }) {
  const { t } = useTranslation()
  const currency = t('common.currency')
  return (
    <article className={`hb-formula ${formula.ok ? 'ok' : 'fail'}`}>
      <header>
        <h3>{t(`hisob.formula.${formula.key}.title`)}</h3>
        <p className="muted sm">{t(`hisob.formula.${formula.key}.how`)}</p>
      </header>
      <ol>
        {formula.terms.map((term, index) => (
          <li key={term.key} className={term.sign < 0 ? 'minus' : 'plus'}>
            <i aria-hidden="true">
              {index === 0 && term.sign > 0 ? '' : term.sign < 0 ? '−' : '+'}
            </i>
            <span>
              {term.link ? (
                <PanelLink panel={term.link} day={day}>
                  {t(`hisob.term.${term.key}`)}
                </PanelLink>
              ) : (
                t(`hisob.term.${term.key}`)
              )}
            </span>
            <b>{money(term.value)}</b>
          </li>
        ))}
        <li className="total">
          <i aria-hidden="true">=</i>
          <span>{t(`hisob.formula.${formula.key}.title`)}</span>
          <b>
            {money(formula.result ?? formula.sum)} {currency}
          </b>
        </li>
      </ol>
      <footer>
        {formula.ok ? (
          <span className="hb-badge ok">
            <CircleCheck aria-hidden="true" />
            {t('hisob.formulas.match')}
          </span>
        ) : (
          <span className="hb-badge fail">
            <CircleAlert aria-hidden="true" />
            {t('hisob.formulas.mismatch', {
              sum: money(formula.sum),
              result: money(formula.result),
            })}
          </span>
        )}
        <span className="muted sm">
          {t('hisob.formulas.shownIn', {
            panels: formula.panels.map((panel) => t(`nav.${panel}`)).join(', '),
          })}
        </span>
      </footer>
    </article>
  )
}

function CheckRow({ check, day }: { check: AuditCheck; day: string }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const Icon = STATUS_ICON[check.status]
  const values = Object.fromEntries(
    Object.entries(check.values).map(([name, value]) => [
      name,
      name === 'gaps' ? String(value ?? 0) : money(value),
    ]),
  )
  const qty = (value: number | null, line: AuditFuelLine) =>
    value === null ? '—' : formatQuantity(value, line.unit, language)
  const lines = check.fuels.map((line) => {
    const name = language === 'ru' ? line.nameRu : line.nameUz
    return t(`hisob.line.${LINE_KIND[check.code] ?? 'book'}`, {
      name,
      book: qty(line.book, line),
      tanks: qty(line.tanks, line),
      fifo: qty(line.fifo, line),
      credit: qty(line.credit, line),
      sold: qty(line.sold, line),
      diff: qty(line.diff, line),
    })
  })
  return (
    <li className={`hb-check ${check.status}`}>
      <Icon aria-hidden="true" />
      <div>
        <strong>{t(`hisob.check.${check.code}.title`)}</strong>
        <p>
          {t(`hisob.check.${check.code}.${check.status}`, {
            ...values,
            list: lines.join('; '),
            defaultValue: t(`hisob.checks.generic.${check.status}`),
          })}
        </p>
      </div>
      {check.status !== 'ok' ? (
        <PanelLink panel={CHECK_LINK[check.code]} day={day}>
          {t('hisob.checks.open')}
        </PanelLink>
      ) : null}
    </li>
  )
}

function FuelTable({ audit }: { audit: CalcAudit }) {
  const { t } = useTranslation()
  const language = useLanguage()
  if (audit.fuels.length === 0) return <p className="muted">{t('hisob.fuels.empty')}</p>
  const today = audit.day === audit.today
  return (
    <div className="tbl-wrap">
      <table className="tbl hb-fuels">
        <thead>
          <tr>
            <th scope="col">{t('hisob.fuels.fuel')}</th>
            <th scope="col">{t('hisob.fuels.sold')}</th>
            <th scope="col">{t('hisob.fuels.came')}</th>
            <th scope="col">{t('hisob.fuels.credit')}</th>
            <th scope="col">{t('hisob.fuels.book')}</th>
            <th scope="col">{t('hisob.fuels.tanks')}</th>
            <th scope="col">{t('hisob.fuels.fifo')}</th>
          </tr>
        </thead>
        <tbody>
          {audit.fuels.map((fuel) => {
            const qty = (value: number) => formatQuantity(value, fuel.unit, language)
            return (
              <tr key={fuel.id}>
                <th scope="row">
                  <span
                    className="hb-dot"
                    style={{ background: seriesColor(fuel.colorSlot) }}
                    aria-hidden="true"
                  />
                  {language === 'ru' ? fuel.nameRu : fuel.nameUz}
                </th>
                <td>{qty(fuel.sold)}</td>
                <td>{fuel.came ? qty(fuel.came) : '—'}</td>
                <td>{fuel.credit ? qty(fuel.credit) : '—'}</td>
                <td className={fuel.book < 0 ? 'bad' : undefined}>
                  {fuel.hasBook ? qty(fuel.book) : t('hisob.fuels.noBook')}
                </td>
                <td>
                  {!today
                    ? t('hisob.fuels.onlyToday')
                    : fuel.tanksLive !== null
                      ? qty(fuel.tanksLive)
                      : '—'}
                </td>
                <td>{fuel.hasBook ? qty(fuel.fifo) : '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
