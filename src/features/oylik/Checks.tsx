import type { UseQueryResult } from '@tanstack/react-query'
import {
  CircleCheck,
  Info,
  OctagonAlert,
  PencilLine,
  Sparkles,
  TriangleAlert,
  UserRound,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SectionHead, Skel } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useTimeAgo } from '@/features/customer/hooks'
import { FixShiftById } from '@/features/jamoa/Attendance'
import { usePayAi, useWritePayAi } from '@/features/jamoa/queries'
import { useMinutesText } from '@/features/jamoa/texts'
import type { CheckKind, CheckSeverity, PayAiReport, PayCheck, PayChecks } from '@/features/jamoa/types'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { dateFromKey, formatDayMonth } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'

const ICON = { critical: OctagonAlert, warn: TriangleAlert, info: Info } as const
const SEVERITIES: readonly CheckSeverity[] = ['critical', 'warn', 'info']
/** Smena vaqtini tuzatish bilan hal bo'ladigan muammolar */
const FIXABLE: ReadonlySet<CheckKind> = new Set([
  'open_long',
  'absent',
  'long_shift',
  'short_shift',
  'break_long',
  'fixed_no_reason',
])

// ── AI xulosasi ─────────────────────────────────────────────────────────────

function AiCard({ month, onOpen }: { month: string; onOpen: (employeeId: string) => void }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const timeAgo = useTimeAgo()
  const profile = useCurrentProfile()
  const report = usePayAi(month)
  const write = useWritePayAi()
  // Oylikni koʻradigan har kim (buxgalter ham) — baza ham shuni tekshiradi, kuniga 10 marta
  const canRun = can(profile, 'payroll', 'view')
  const data: PayAiReport | null | undefined = report.data
  const text = data ? data[language] : null
  // AI odamlarni X1, X2 deb yozadi — saytda ismga almashtiriladi
  const named = (value: string) =>
    data ? value.replace(/\bX\d{1,3}\b/g, (code) => data.people[code]?.fullName ?? code) : value

  function run() {
    write.mutate(month, {
      onSuccess: (result) => {
        if (result.ok) toast(t('oylik.ai.done'))
        else toast(t(`aiTask.${result.error}`), true)
      },
      onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
    })
  }

  return (
    <section className={cn('card oy-ai', data && `s-${data.status}`)}>
      <SectionHead
        title={
          <>
            <Sparkles aria-hidden="true" />
            {t('oylik.ai.title')}
          </>
        }
        sub={t('oylik.ai.sub')}
        actions={
          canRun ? (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={run}
              disabled={write.isPending}
            >
              <Sparkles aria-hidden="true" />
              {write.isPending ? t('oylik.ai.running') : t(data ? 'oylik.ai.again' : 'oylik.ai.run')}
            </button>
          ) : null
        }
      />
      {report.isPending ? (
        <Skel height={120} />
      ) : report.isError ? (
        <div className="alert">{t(`errors.${toAppError(report.error).code}`)}</div>
      ) : !data || !text ? (
        <p className="muted sm">{t('oylik.ai.empty')}</p>
      ) : (
        <div className="oy-ai-body">
          <div className="oy-ai-head">
            <span className={cn('badge', `badge-${data.status === 'ok' ? 'ok' : data.status === 'info' ? 'info' : data.status === 'warn' ? 'warn' : 'bad'}`)}>
              {t(`oylik.ai.status.${data.status}`)}
            </span>
            <strong>{named(text.title)}</strong>
          </div>
          <p>{named(text.summary)}</p>
          {text.people.length > 0 ? (
            <ul className="oy-ai-people">
              {text.people.map((item) => {
                const person = data.people[item.code]
                return (
                  <li key={item.code} className={`s-${item.status}`}>
                    {person ? (
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => onOpen(person.employeeId)}
                      >
                        <UserRound aria-hidden="true" />
                        {person.fullName}
                      </button>
                    ) : (
                      <strong>{item.code}</strong>
                    )}
                    <span>{named(item.text)}</span>
                  </li>
                )
              })}
            </ul>
          ) : null}
          {text.actions.length > 0 ? (
            <>
              <h4>{t('oylik.ai.actions')}</h4>
              <ol className="oy-ai-actions">
                {text.actions.map((action) => (
                  <li key={action}>{named(action)}</li>
                ))}
              </ol>
            </>
          ) : null}
          <p className="muted sm">
            {t('oylik.ai.meta', { ago: timeAgo(data.createdAt), model: data.model ?? 'AI' })}
            {' · '}
            {t('oylik.ai.note')}
          </p>
        </div>
      )}
    </section>
  )
}

// ── Tekshiruv ───────────────────────────────────────────────────────────────

function CheckItem({
  item,
  canFix,
  onOpen,
  onFix,
}: {
  item: PayCheck
  canFix: boolean
  onOpen: (employeeId: string) => void
  onFix: (item: PayCheck) => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const minutesText = useMinutesText()
  const Icon = ICON[item.severity]
  const values = {
    name: item.fullName,
    count: item.count,
    time: item.minutes !== null ? minutesText(item.minutes) : '',
    amount: item.amount !== null ? formatNumber(item.amount) : '',
    hours: item.hours !== null ? formatNumber(item.hours, 1) : '',
    day: item.day ? formatDayMonth(dateFromKey(item.day), language) : '',
    reason: item.reason ?? '',
  }
  return (
    <li className={`oy-check s-${item.severity}`}>
      <Icon aria-hidden="true" />
      <div className="fill">
        <strong>{t(`oylik.check.${item.kind}.title`, values)}</strong>
        <span className="sm">{t(`oylik.check.${item.kind}.text`, values)}</span>
      </div>
      <div className="actions">
        {canFix && item.shiftId && item.day && FIXABLE.has(item.kind) ? (
          <button type="button" className="btn btn-sm btn-primary" onClick={() => onFix(item)}>
            <PencilLine aria-hidden="true" />
            {t('team.att.fix')}
          </button>
        ) : null}
        <button type="button" className="btn btn-sm" onClick={() => onOpen(item.employeeId)}>
          {t('oylik.check.open')}
        </button>
      </div>
    </li>
  )
}

export function ChecksTab({
  month,
  checks,
  onOpen,
}: {
  month: string
  checks: UseQueryResult<PayChecks>
  onOpen: (employeeId: string) => void
}) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const [fixing, setFixing] = useState<PayCheck | null>(null)
  const canFix = can(profile, 'shifts', 'edit')
  const data = checks.data

  return (
    <div className="oy-checks-grid">
      <section className="card">
        <SectionHead
          title={t('oylik.check.title')}
          sub={
            data
              ? t('oylik.check.sub', {
                  people: formatNumber(data.employees),
                  shifts: formatNumber(data.shifts),
                })
              : t('oylik.check.subLoading')
          }
        />
        {checks.isError ? (
          <div className="alert">{t(`errors.${toAppError(checks.error).code}`)}</div>
        ) : !data ? (
          <Skel height={280} />
        ) : data.items.length === 0 ? (
          <div className="oy-clean">
            <CircleCheck aria-hidden="true" />
            <strong>{t('oylik.check.clean')}</strong>
            <p className="muted sm">{t('oylik.check.cleanText')}</p>
          </div>
        ) : (
          <>
            <ul className="oy-sev">
              {SEVERITIES.map((severity) => (
                <li key={severity} className={`s-${severity}`}>
                  <b className="num">{data.counts[severity]}</b>
                  <small>{t(`oylik.check.sev.${severity}`)}</small>
                </li>
              ))}
            </ul>
            {SEVERITIES.map((severity) => {
              const items = data.items.filter((item) => item.severity === severity)
              if (items.length === 0) return null
              return (
                <div key={severity} className="oy-check-group">
                  <h4>{t(`oylik.check.sev.${severity}`)}</h4>
                  <ul className="oy-check-list">
                    {items.map((item, index) => (
                      <CheckItem
                        key={`${item.kind}-${item.employeeId}-${item.shiftId ?? index}`}
                        item={item}
                        canFix={canFix}
                        onOpen={onOpen}
                        onFix={setFixing}
                      />
                    ))}
                  </ul>
                </div>
              )
            })}
          </>
        )}
      </section>
      <AiCard month={month} onOpen={onOpen} />
      {fixing?.shiftId && fixing.day ? (
        <FixShiftById shiftId={fixing.shiftId} day={fixing.day} onClose={() => setFixing(null)} />
      ) : null}
    </div>
  )
}
