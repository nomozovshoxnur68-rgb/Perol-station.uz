import { cn } from '@/lib/cn'

interface SwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  /** Ekran o'quvchilar uchun nom */
  label: string
  disabled?: boolean
}

/** Yoqish/o'chirish tugmasi (masalan, foydalanuvchi faol yoki yo'q) */
export function Switch({ checked, onChange, label, disabled }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'border-brand bg-brand' : 'border-line-strong bg-panel-3',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'inline-block size-4.5 rounded-full bg-white shadow-sm ring-1 ring-black/5 transition-transform',
          checked ? 'translate-x-5.5' : 'translate-x-0.5',
        )}
      />
    </button>
  )
}
