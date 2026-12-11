import { X } from 'lucide-react'
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { ToastContext } from './toast'

/**
 * Admin panelning kichik qismlari (ielts-x.uz/admin dagidek): bildirishnoma (toast),
 * oyna (modal), o'ng panel (drawer), tasdiqlash oynasi, tugmachalar guruhi, yorliqlar.
 */

/* ───────── toast ───────── */

export function ToastProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ message: string; bad: boolean; show: boolean }>({
    message: '',
    bad: false,
    show: false,
  })
  const timer = useRef<number | undefined>(undefined)
  const toast = useCallback((message: string, bad = false) => {
    window.clearTimeout(timer.current)
    setState({ message, bad, show: true })
    timer.current = window.setTimeout(
      () => setState((current) => ({ ...current, show: false })),
      bad ? 4200 : 2600,
    )
  }, [])
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const api = useMemo(() => ({ toast }), [toast])
  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className={cn('toast', state.show && 'show', state.bad && 'bad')}
      >
        {state.message}
      </div>
    </ToastContext.Provider>
  )
}

/* ───────── oyna va panel: Escape, fokus aylanishi, sahifa qulfi ───────── */
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Ochiq oynalar: panel ustida oyna ochilsa, Escape va Tab faqat eng ustidagisiga tegishli */
const dialogs: symbol[] = []

function useDialog(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })
  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const panel = ref.current
    const first = panel?.querySelector<HTMLElement>('[data-autofocus]')
    ;(first ?? panel)?.focus()
    const self = Symbol('dialog')
    dialogs.push(self)
    const onKey = (event: KeyboardEvent) => {
      if (dialogs[dialogs.length - 1] !== self) return
      if (event.key === 'Escape') {
        event.stopPropagation()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab' || !panel) return
      const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)]
      if (items.length === 0) return
      const firstItem = items[0]
      const lastItem = items[items.length - 1]
      if (event.shiftKey && document.activeElement === firstItem) {
        event.preventDefault()
        lastItem.focus()
      } else if (!event.shiftKey && document.activeElement === lastItem) {
        event.preventDefault()
        firstItem.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      dialogs.splice(dialogs.indexOf(self), 1)
      document.body.style.overflow = overflow
      previous?.focus?.()
    }
  }, [open])
  return ref
}

interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  sub?: ReactNode
  wide?: boolean
  children?: ReactNode
  footer?: ReactNode
}

export function Modal({ open, onClose, title, sub, wide, children, footer }: ModalProps) {
  const ref = useDialog(open, onClose)
  const titleId = useId()
  if (!open) return null
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn('modal', wide && 'wide')}
      >
        <h3 id={titleId}>{title}</h3>
        {sub ? <p className="modal-sub">{sub}</p> : null}
        {children}
        {footer ? <div className="modal-actions">{footer}</div> : null}
      </div>
    </div>
  )
}

interface DrawerProps {
  open: boolean
  onClose: () => void
  label: string
  children: ReactNode
}

export function Drawer({ open, onClose, label, children }: DrawerProps) {
  const ref = useDialog(open, onClose)
  if (!open) return null
  return (
    <div
      className="drawer-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <aside
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className="drawer"
      >
        {children}
      </aside>
    </div>
  )
}

export function CloseButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      className="btn btn-sm btn-icon"
      onClick={onClick}
      aria-label={t('common.close')}
    >
      <X aria-hidden="true" />
    </button>
  )
}

interface ConfirmProps {
  open: boolean
  title: string
  body: ReactNode
  confirmLabel: string
  danger?: boolean
  pending?: boolean
  onConfirm: () => void
  onClose: () => void
}

/** "Rostdan ham...?" oynasi (ielts-x dagi confirm() o'rniga) */
export function ConfirmModal({
  open,
  title,
  body,
  confirmLabel,
  danger,
  pending,
  onConfirm,
  onClose,
}: ConfirmProps) {
  const { t } = useTranslation()
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      sub={body}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} data-autofocus>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className={cn('btn', danger ? 'btn-danger' : 'btn-primary')}
            onClick={onConfirm}
            disabled={pending}
          >
            {confirmLabel}
          </button>
        </>
      }
    />
  )
}

/* ───────── tanlov tugmalari ───────── */
export interface Option<V extends string> {
  value: V
  label: string
  count?: number
}

export function Seg<V extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: V
  options: readonly Option<V>[]
  onChange: (value: V) => void
  label: string
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={cn(option.value === value && 'on')}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function Tabs<V extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: V
  options: readonly Option<V>[]
  onChange: (value: V) => void
  label: string
}) {
  return (
    <div className="tabs" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={cn('tab', option.value === value && 'active')}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
          {option.count !== undefined ? <span className="n">{option.count}</span> : null}
        </button>
      ))}
    </div>
  )
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className="st-switch"
      onClick={() => onChange(!checked)}
    />
  )
}

export function SectionHead({
  title,
  sub,
  actions,
}: {
  title: ReactNode
  sub?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="section-head">
      <div>
        <div className="section-title">{title}</div>
        {sub ? <div className="muted sm">{sub}</div> : null}
      </div>
      {actions}
    </div>
  )
}

export function Skel({ height }: { height: number }) {
  return <div className="skeleton" style={{ height }} aria-hidden="true" />
}
