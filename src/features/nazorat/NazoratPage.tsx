import {
  CircleCheck,
  History,
  LoaderCircle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { useMemo, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { SectionHead, Seg, Skel } from '@/features/admin/kit'
import { useLanguage } from '@/i18n/useLanguage'
import { addDays, formatDateTime, toDateKey } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import './nazorat.css'
import { useSealCheck, useVoidedRecords } from './queries'
import type { SealGroup, SealReport, VoidedRecord } from './types'

type Range = 'd7' | 'd30' | 'd90'
const RANGE_DAYS: Record<Range, number> = { d7: 7, d30: 30, d90: 90 }
const GROUPS = ['changed', 'missing', 'gone', 'direct'] as const

/**
 * Nazorat: raqamlarni soxtalashtirishga qarshi.
 * 1) Muhr — har bir pul, sotuv va o'lchov yozuvi yozilganda muhrlanadi; bazaga dasturni chetlab
 *    kirib o'zgartirilsa yoki o'chirilsa, shu yerda ko'rinadi.
 * 2) Bekor qilinganlar — hech narsa o'chirilmaydi: kim kiritgan, kim, qachon va nega bekor qilgan.
 * Faqat ega va admin ko'radi (audit ruxsati).
 */
export function NazoratPage() {
  const { t } = useTranslation()
  return (
    <div className="view nz">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c1)' } as CSSProperties}>
          <div className="res-ico">
            <ShieldCheck aria-hidden="true" />
          </div>
          <div>
            <h1>{t('nazorat.title')}</h1>
            <p>{t('nazorat.sub')}</p>
          </div>
        </div>
      </div>
      <SealCard />
      <VoidedCard />
    </div>
  )
}

function SealCard() {
  const { t } = useTranslation()
  const seal = useSealCheck()
  return (
    <div className="card nz-card">
      <SectionHead
        title={t('nazorat.seal.title')}
        sub={t('nazorat.seal.sub')}
        actions={
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void seal.refetch()}
            disabled={seal.isFetching}
          >
            {seal.isFetching ? (
              <LoaderCircle className="spin" aria-hidden="true" />
            ) : (
              <RefreshCw aria-hidden="true" />
            )}
            {t('nazorat.seal.recheck')}
          </button>
        }
      />
      {seal.isPending ? (
        <Skel height={120} />
      ) : seal.isError ? (
        <div className="alert warn" role="alert">
          {t(`errors.${toAppError(seal.error).code}`)}
        </div>
      ) : (
        <SealBody report={seal.data} />
      )}
    </div>
  )
}

function SealBody({ report }: { report: SealReport }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const Icon = report.ok ? CircleCheck : ShieldAlert
  return (
    <>
      <div className={report.ok ? 'nz-status ok' : 'nz-status bad'} role="status">
        <Icon aria-hidden="true" />
        <div>
          <strong>
            {report.ok
              ? t('nazorat.seal.ok', { n: formatNumber(report.entries) })
              : t('nazorat.seal.bad')}
          </strong>
          <span className="muted sm">
            {report.checkedAt
              ? t('nazorat.seal.checkedAt', {
                  time: formatDateTime(new Date(report.checkedAt), language),
                })
              : null}
          </span>
        </div>
      </div>
      {report.chainOk ? null : (
        <div className="alert bad" role="alert">
          {t('nazorat.seal.chainBroken', { n: report.brokenAt ?? '?' })}
        </div>
      )}
      <div className="nz-groups">
        {GROUPS.map((name) => (
          <SealGroupBox key={name} name={name} group={report[name]} />
        ))}
      </div>
    </>
  )
}

function SealGroupBox({ name, group }: { name: (typeof GROUPS)[number]; group: SealGroup }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const bad = group.count > 0
  return (
    <section className={bad ? 'nz-group bad' : 'nz-group'}>
      <div className="nz-group-head">
        <strong>{t(`nazorat.seal.groups.${name}`)}</strong>
        <span className={bad ? 'badge badge-bad' : 'badge badge-ok'}>{group.count}</span>
      </div>
      <p className="muted sm">{t(`nazorat.seal.groups.${name}Hint`)}</p>
      {bad ? (
        <ul className="nz-items">
          {group.items.map((item) => (
            <li key={`${item.table}-${item.id}-${item.at ?? ''}`}>
              <span>
                <TableLabel table={item.table} />
              </span>
              {item.op ? <span className="muted">{t(`nazorat.seal.ops.${item.op}`)}</span> : null}
              {item.at ? (
                <span className="muted">{formatDateTime(new Date(item.at), language)}</span>
              ) : null}
              <code title={item.id}>{item.id.slice(0, 8)}</code>
            </li>
          ))}
          {group.count > group.items.length ? (
            <li className="muted">
              {t('nazorat.seal.more', { n: group.count - group.items.length })}
            </li>
          ) : null}
        </ul>
      ) : null}
    </section>
  )
}

function VoidedCard() {
  const { t } = useTranslation()
  const language = useLanguage()
  const now = useNow()
  const [range, setRange] = useState<Range>('d30')
  const to = toDateKey(now)
  const from = toDateKey(addDays(now, -(RANGE_DAYS[range] - 1)))
  const voided = useVoidedRecords(from, to)
  const rows = useMemo(() => voided.data ?? [], [voided.data])
  const people = useMemo(() => byPerson(rows), [rows])
  const amount = rows.reduce((sum, row) => sum + (row.amount ?? 0), 0)

  return (
    <div className="card nz-card">
      <SectionHead
        title={
          <>
            <History aria-hidden="true" className="nz-title-ico" /> {t('nazorat.voided.title')}
          </>
        }
        sub={t('nazorat.voided.sub')}
        actions={
          <Seg
            label={t('admin.daily.range')}
            value={range}
            onChange={setRange}
            options={[
              { value: 'd7', label: t('nazorat.ranges.d7') },
              { value: 'd30', label: t('nazorat.ranges.d30') },
              { value: 'd90', label: t('nazorat.ranges.d90') },
            ]}
          />
        }
      />
      {voided.isPending ? (
        <Skel height={220} />
      ) : voided.isError ? (
        <div className="alert warn" role="alert">
          {t(`errors.${toAppError(voided.error).code}`)}
        </div>
      ) : rows.length === 0 ? (
        <p className="muted">{t('nazorat.voided.empty')}</p>
      ) : (
        <>
          <div className="nz-summary">
            <div>
              <div className="stat-label">{t('nazorat.voided.total')}</div>
              <div className="stat-value">{formatNumber(rows.length)}</div>
            </div>
            <div>
              <div className="stat-label">{t('nazorat.voided.amount')}</div>
              <div className="stat-value">{formatNumber(amount)}</div>
            </div>
            <div className="nz-people">
              <div className="stat-label">{t('nazorat.voided.byPerson')}</div>
              <ul>
                {people.map(([name, count]) => (
                  <li key={name}>
                    <UserRound aria-hidden="true" />
                    <span>{name}</span>
                    <strong>{t('nazorat.voided.count', { n: count })}</strong>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className="table-wrap">
            <table className="tbl" style={{ minWidth: 760 }}>
              <thead>
                <tr>
                  <th>{t('nazorat.voided.cols.when')}</th>
                  <th>{t('nazorat.voided.cols.what')}</th>
                  <th className="right">{t('nazorat.voided.cols.amount')}</th>
                  <th>{t('nazorat.voided.cols.createdBy')}</th>
                  <th>{t('nazorat.voided.cols.voidedBy')}</th>
                  <th>{t('nazorat.voided.cols.reason')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={`${row.table}-${row.id}`}>
                    <td className="nowrap">{formatDateTime(new Date(row.voidedAt), language)}</td>
                    <td>
                      <div>
                        <TableLabel table={row.table} />
                      </div>
                      {row.at ? (
                        <div className="muted sm">{formatDateTime(new Date(row.at), language)}</div>
                      ) : null}
                    </td>
                    <td className="right nowrap">
                      {row.amount !== null
                        ? formatNumber(row.amount)
                        : row.quantity !== null
                          ? formatNumber(row.quantity, 3)
                          : '—'}
                    </td>
                    <td>{row.createdBy ?? '—'}</td>
                    <td>{row.voidedBy ?? '—'}</td>
                    <td className="nz-reason">{row.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}

/** Kim necha marta bekor qilgan (ko'pi birinchi) */
function byPerson(rows: readonly VoidedRecord[]): [string, number][] {
  const counts = new Map<string, number>()
  for (const row of rows) {
    const name = row.voidedBy ?? '—'
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6)
}

const TABLE_NAMES = [
  'fuel_transactions',
  'cash_records',
  'income',
  'expenses',
  'terminal_payments',
  'terminal_transactions',
  'terminal_zreports',
  'terminal_bank_arrivals',
  'fuel_deliveries',
  'fuel_stock_counts',
  'tank_readings',
  'pump_readings',
  'vehicles',
  'credit_entries',
  'pay_items',
  'fuel_categories',
  'banks',
] as const
type TableName = (typeof TABLE_NAMES)[number]

function isTableName(table: string): table is TableName {
  return (TABLE_NAMES as readonly string[]).includes(table)
}

/** Jadval nomi odam tilida ("expenses" → "Chiqim") */
function TableLabel({ table }: { table: string }) {
  const { t } = useTranslation()
  return isTableName(table)
    ? t(`nazorat.tables.${table}`)
    : t('nazorat.tables.other', { name: table })
}
