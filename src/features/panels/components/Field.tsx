import { useId, type ReactNode } from 'react'
import { cn } from '@/lib/cn'

/** Forma maydoni: nomi, "majburiy" belgisi, xato yoki izoh. Maydonning o'zi — children(id) */
export function Field({
  label,
  error,
  hint,
  required,
  span,
  children,
}: {
  label: string
  error?: string | null
  hint?: ReactNode
  required?: boolean
  span?: boolean
  children: (id: string) => ReactNode
}) {
  const id = useId()
  return (
    <div className={cn(span && 'span2')}>
      <label className="lbl" htmlFor={id}>
        {label}
        {required ? (
          <span className="req" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      {children(id)}
      {error ? (
        <div className="err">{error}</div>
      ) : hint ? (
        <div className="hint">{hint}</div>
      ) : null}
    </div>
  )
}
