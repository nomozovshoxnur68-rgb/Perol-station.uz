import { Calculator, CircleAlert, CircleCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getNavItem, panelPath, type NavKey } from '@/app/navigation'
import { Card, CardHeader } from '@/components/ui/Card'
import { canAccess } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { formatNumber, formatQuantity } from '@/lib/format'
import { rowLabel } from '../labels'
import type { IssueKey, MoneyIssue, SchemeLine, SchemePart, SchemeStep } from '../money'

/** Muammoli kun qaysi bo'limda tuzatiladi */
const ISSUE_PANEL: Record<IssueKey, NavKey> = {
  mismatch: 'hisob',
  noSale: 'kassa',
  negativeCash: 'kassa',
  noTerminal: 'terminal',
  cashGap: 'cash',
}

/** Ro'yxatda ko'rsatiladigan kunlar soni (qolgani "yana N kun") */
const DAYS_SHOWN = 8

/**
 * Hisoblash sxemasi: savdodan qo'lda qolgan naqd pulgacha 4 qadam. Har qadamning natijasi
 * keyingisining birinchi qatori — raqam qayerdan chiqqani ko'zga ko'rinib turadi.
 */
export function MoneyScheme({
  steps,
  issues,
}: {
  steps: readonly SchemeStep[]
  /** null — yangi davr yuklanmoqda: eski va yangi raqamlar aralash, tekshiruv ko'rsatilmaydi */
  issues: readonly MoneyIssue[] | null
}) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  return (
    <Card>
      <CardHeader
        icon={<Calculator className="size-5" aria-hidden="true" />}
        title={t('reports.scheme.title')}
        description={t('reports.scheme.subtitle')}
        action={
          canAccess(profile, 'hisob') ? (
            <Link
              to={getNavItem('hisob').path}
              className="text-sm font-medium text-accent hover:underline print:hidden"
            >
              {t('reports.scheme.oneDay')}
            </Link>
          ) : undefined
        }
      />
      <ol className="grid gap-3 @3xl:grid-cols-2 @7xl:grid-cols-4">
        {steps.map((step, index) => (
          <StepCard key={step.key} step={step} number={index + 1} />
        ))}
      </ol>
      {issues && <Checks issues={issues} />}
    </Card>
  )
}

function StepCard({ step, number }: { step: SchemeStep; number: number }) {
  const { t } = useTranslation()
  return (
    <li className="flex min-w-0 flex-col rounded-lg border border-line bg-panel-2 p-3">
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="grid size-5 shrink-0 place-items-center rounded-full bg-panel-3 font-mono text-xs font-semibold text-ink-muted"
        >
          {number}
        </span>
        <h3 className="text-sm font-semibold text-ink">
          {t(`reports.scheme.step.${step.key}.title`)}
        </h3>
      </div>
      <p className="mt-1 text-xs text-ink-muted">{t(`reports.scheme.step.${step.key}.how`)}</p>
      <dl className="mt-3 mb-3 space-y-2 text-sm">
        {step.lines.map((line, index) => (
          <Line key={line.fuel?.id ?? line.key} line={line} first={index === 0} />
        ))}
      </dl>
      <div className="mt-auto flex items-baseline justify-between gap-3 border-t border-line pt-2">
        <span className="min-w-0 text-sm font-semibold text-ink">
          {t(`reports.scheme.line.${step.total}`)}
        </span>
        <span
          className={cn(
            'shrink-0 font-mono text-[15px] font-semibold tabular-nums',
            step.value < 0 ? 'text-danger-ink' : 'text-ink',
          )}
        >
          = {formatNumber(step.value)}
        </span>
      </div>
    </li>
  )
}

function Line({ line, first }: { line: SchemeLine; first: boolean }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const { fuel } = line
  const sign = line.sign < 0 ? '−' : first ? '' : '+'
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <dt className="min-w-0 text-ink">
          {fuel ? fuel.name[language] : t(`reports.scheme.line.${line.key}`)}
        </dt>
        <dd
          className={cn(
            'shrink-0 font-mono tabular-nums',
            line.value < 0 ? 'text-danger-ink' : 'text-ink',
          )}
        >
          {sign && <span className="text-ink-muted">{sign} </span>}
          {formatNumber(line.value)}
        </dd>
      </div>
      {fuel && fuel.price !== null && (
        <p className="text-xs text-ink-muted tabular-nums">
          {formatQuantity(fuel.quantity, fuel.unit, language)} × {formatNumber(fuel.price)}
        </p>
      )}
      {line.parts?.map((part) => (
        <div
          key={`${part.type}-${part.key}`}
          className="flex items-baseline justify-between gap-3 pl-3 text-xs text-ink-muted"
        >
          <span className="min-w-0">
            <PartLabel part={part} />
          </span>
          <span className="shrink-0 font-mono tabular-nums">{formatNumber(part.value)}</span>
        </div>
      ))}
    </div>
  )
}

function PartLabel({ part }: { part: SchemePart }) {
  const { t } = useTranslation()
  switch (part.type) {
    case 'kind':
      return t(`panels.kinds.${part.key}`)
    case 'extra':
      return t(`reports.scheme.extra.${part.key}`)
    case 'method':
      return t(`reports.scheme.method.${part.key}`)
  }
}

/** Sxema ostidagi tekshiruv: hamma narsa mosmi, bo'lmasa — qaysi kunlarni tuzatish kerak */
function Checks({ issues }: { issues: readonly MoneyIssue[] }) {
  const { t } = useTranslation()
  if (issues.length === 0) {
    return (
      <p className="mt-3 flex items-start gap-2 text-sm text-success-ink">
        <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {t('reports.check.ok')}
      </p>
    )
  }
  return (
    <section aria-label={t('reports.check.title')} className="mt-4">
      <h3 className="mb-2 text-sm font-semibold text-ink">{t('reports.check.title')}</h3>
      <ul className="space-y-2">
        {issues.map((issue) => (
          <Issue key={issue.key} issue={issue} />
        ))}
      </ul>
    </section>
  )
}

function Issue({ issue }: { issue: MoneyIssue }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const profile = useCurrentProfile()
  const panel = ISSUE_PANEL[issue.key]
  const open = canAccess(profile, panel)
  const serious = issue.key === 'mismatch' || issue.key === 'negativeCash'
  const more = issue.days.length - DAYS_SHOWN
  return (
    <li
      className={cn(
        'flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-sm',
        serious ? 'border-danger/40 bg-danger/10' : 'border-warning/40 bg-warning/10',
      )}
    >
      <CircleAlert
        className={cn('mt-0.5 size-4 shrink-0', serious ? 'text-danger' : 'text-warning')}
        aria-hidden="true"
      />
      <div className="min-w-0">
        <p className="font-medium text-ink">
          {t(`reports.check.${issue.key}.title`, {
            n: issue.days.length,
            amount: formatNumber(issue.amount ?? 0),
          })}
        </p>
        <p className="text-xs text-ink-muted">{t(`reports.check.${issue.key}.text`)}</p>
        {issue.days.length > 0 && (
          <p className="mt-1.5 flex flex-wrap gap-1.5">
            {issue.days.slice(0, DAYS_SHOWN).map((day) => {
              const label = rowLabel(day, false, language).short
              const chip =
                'inline-flex min-h-7 items-center rounded-md border border-line bg-card px-2 text-xs font-medium'
              return open ? (
                <Link
                  key={day}
                  to={panelPath(panel, day)}
                  className={cn(chip, 'text-accent hover:bg-panel-3')}
                >
                  {label}
                </Link>
              ) : (
                <span key={day} className={cn(chip, 'text-ink')}>
                  {label}
                </span>
              )
            })}
            {more > 0 && (
              <span className="self-center text-xs text-ink-muted">
                {t('reports.check.more', { n: more })}
              </span>
            )}
          </p>
        )}
      </div>
    </li>
  )
}
