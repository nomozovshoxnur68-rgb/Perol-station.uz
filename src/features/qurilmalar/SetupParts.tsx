import { Check, CircleCheck, Copy, LoaderCircle, type LucideIcon } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '@/features/admin/toast'
import type { Bank } from '@/features/panels/terminal/banks'
import { cn } from '@/lib/cn'
import './setup.css'

/** Qadamlar chizig'i. onPick berilsa (tahrirlash) — qadamga bosib o'tiladi */
export function Stepper({
  labels,
  current,
  onPick,
}: {
  labels: readonly string[]
  /** 0 dan boshlanadi */
  current: number
  onPick?: ((step: number) => void) | undefined
}) {
  const { t } = useTranslation()
  return (
    <ol className="qs-steps" aria-label={t('setup.steps')}>
      {labels.map((label, index) => {
        const state = index < current ? 'done' : index === current ? 'now' : 'next'
        const body = (
          <>
            <span className="qs-step-n" aria-hidden="true">
              {state === 'done' ? <Check /> : index + 1}
            </span>
            <span className="qs-step-label">{label}</span>
          </>
        )
        return (
          <li key={label} className={state} aria-current={state === 'now' ? 'step' : undefined}>
            {onPick && state !== 'now' ? (
              <button type="button" onClick={() => onPick(index)}>
                {body}
              </button>
            ) : (
              body
            )}
          </li>
        )
      })}
    </ol>
  )
}

/** Katta tanlov plitkasi (radio) */
export function ChoiceTile({
  icon: Icon,
  mark,
  title,
  text,
  badge,
  checked,
  onSelect,
}: {
  icon?: LucideIcon
  /** Belgi o'rniga tayyor element (masalan, bank logotipi) */
  mark?: ReactNode
  title: string
  text?: string | undefined
  badge?: string | undefined
  checked: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      className={cn('qs-tile', checked && 'on')}
      onClick={onSelect}
    >
      {mark ?? (
        <span className="qs-tile-ico" aria-hidden="true">
          {Icon ? <Icon /> : null}
        </span>
      )}
      <span className="qs-tile-text">
        <strong>
          {title}
          {badge ? <span className="badge badge-ok">{badge}</span> : null}
        </strong>
        {text ? <span className="muted sm">{text}</span> : null}
      </span>
      <span className="qs-tile-check" aria-hidden="true">
        <Check />
      </span>
    </button>
  )
}

/** Nusxa olish: tayyor matn va tugma (kalitning o'zi logga ham, xabarga ham yozilmaydi) */
export function CopyRow({ label, value }: { label: string; value: string }) {
  const { t } = useTranslation()
  const toast = useToast()
  return (
    <div className="qs-copy">
      <span className="qs-copy-label">{label}</span>
      <code>{value}</code>
      <button
        type="button"
        className="btn btn-sm"
        aria-label={`${t('panels.device.copy')}: ${label}`}
        onClick={() => {
          navigator.clipboard.writeText(value).then(
            () => toast(t('panels.device.copied')),
            () => toast(t('panels.device.copyFailed'), true),
          )
        }}
      >
        <Copy aria-hidden="true" />
        <span className="qs-copy-text">{t('panels.device.copy')}</span>
      </button>
    </div>
  )
}

/** Jonli holat: qurilmaning birinchi xabari kutilmoqda → ulandi */
export function Signal({
  connected,
  waiting,
  done,
}: {
  connected: boolean
  waiting: string
  done: string
}) {
  return (
    <div className={cn('qs-signal', connected && 'ok')} role="status">
      {connected ? (
        <CircleCheck aria-hidden="true" />
      ) : (
        <LoaderCircle className="animate-spin" aria-hidden="true" />
      )}
      <span>{connected ? done : waiting}</span>
    </div>
  )
}

/** "Nomi: qiymati" qatorlari (qurilma kartasi) */
export function Facts({ rows }: { rows: readonly (readonly [string, ReactNode])[] }) {
  return (
    <dl className="qs-facts">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Bankning rangli belgisi (Terminal bo'limidagi kartalar bilan bir xil) */
export function BankMark({ bank }: { bank: Pick<Bank, 'name' | 'shortName' | 'color'> }) {
  return (
    <span
      className="bk-logo sm"
      style={{ '--bk': `var(--bk-${bank.color})` } as CSSProperties}
      aria-hidden="true"
    >
      {(bank.shortName ?? bank.name.slice(0, 2)).toUpperCase()}
    </span>
  )
}
