import { useId, useState, type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from '@/features/admin/kit'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/cn'
import type { TerminalKind } from '../types'

/** Pul: "1 250 000"; null — "—" */
export function Money({ value, strong }: { value: number | null; strong?: boolean }) {
  if (value === null) return <span className="muted">—</span>
  const text = `${value < 0 ? '−' : ''}${formatNumber(Math.abs(value))}`
  return strong ? <strong className="num">{text}</strong> : <span className="num">{text}</span>
}

/** Farq: 0 — yashil, kam — qizil, ortiqcha — sariq */
export function Diff({ value }: { value: number | null }) {
  if (value === null) return <span className="muted">—</span>
  const color = value === 0 ? 'var(--ok)' : value < 0 ? 'var(--bad)' : 'var(--warn)'
  return (
    <strong className="num" style={{ color }}>
      {value === 0 ? '0' : `${value < 0 ? '−' : '+'}${formatNumber(Math.abs(value))}`}
    </strong>
  )
}

const KIND_COLOR: Record<TerminalKind, string> = {
  uzcard: 'var(--c1)',
  humo: 'var(--c2)',
  click: 'var(--c3)',
  payme: 'var(--c4)',
  other: 'var(--c5)',
}

/** Terminal turi belgisi (Uzcard, Humo, Click, Payme) */
export function KindBadge({ kind }: { kind: TerminalKind }) {
  const { t } = useTranslation()
  return (
    <span className="kind-badge" style={{ '--k': KIND_COLOR[kind] } as CSSProperties}>
      <i aria-hidden="true" />
      {t(`panels.kinds.${kind}`)}
    </span>
  )
}

export const REASON_MIN = 3
export const REASON_MAX = 300

/** Sabab maydoni: tuzatish va o'chirishda majburiy (audit jurnalida qoladi) */
export function ReasonField({
  value,
  onChange,
  showError,
}: {
  value: string
  onChange: (value: string) => void
  showError: boolean
}) {
  const { t } = useTranslation()
  const id = useId()
  const invalid = value.trim().length < REASON_MIN
  return (
    <div className="span2">
      <label className="lbl" htmlFor={id}>
        {t('panels.reason.label')}
        <span className="req">*</span>
      </label>
      <textarea
        id={id}
        className="field"
        rows={2}
        maxLength={REASON_MAX}
        value={value}
        placeholder={t('panels.reason.placeholder')}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={showError && invalid}
      />
      {showError && invalid ? (
        <div className="err">{t('panels.reason.required')}</div>
      ) : (
        <div className="hint">{t('panels.reason.hint')}</div>
      )}
    </div>
  )
}

/**
 * Sabab so'raladigan oyna (o'chirish va tuzatish uchun).
 * children — qo'shimcha maydonlar (masalan, yangi miqdor).
 */
export function ReasonModal({
  open,
  title,
  sub,
  confirmLabel,
  danger,
  pending,
  error,
  children,
  canSubmit = true,
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  sub?: ReactNode
  confirmLabel: string
  danger?: boolean
  pending?: boolean
  error?: string | null
  children?: ReactNode
  canSubmit?: boolean
  onConfirm: (reason: string) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [reason, setReason] = useState('')
  const [shown, setShown] = useState(false)
  const [wasOpen, setWasOpen] = useState(open)
  // Har safar ochilganda bo'sh maydon bilan boshlanadi
  if (wasOpen !== open) {
    setWasOpen(open)
    if (open) {
      setReason('')
      setShown(false)
    }
  }

  function submit() {
    setShown(true)
    if (reason.trim().length < REASON_MIN || !canSubmit) return
    onConfirm(reason.trim())
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      sub={sub}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} data-autofocus>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className={cn('btn', danger ? 'btn-danger' : 'btn-primary')}
            onClick={submit}
            disabled={pending}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="form-grid">
        {children}
        <ReasonField value={reason} onChange={setReason} showError={shown} />
      </div>
      {error ? (
        <div className="alert" style={{ marginTop: 12 }}>
          {error}
        </div>
      ) : null}
    </Modal>
  )
}
