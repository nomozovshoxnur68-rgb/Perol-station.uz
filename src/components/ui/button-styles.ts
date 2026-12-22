import { cn } from '@/lib/cn'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success'
export type ButtonSize = 'sm' | 'md' | 'icon'

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-brand text-brand-ink shadow-card hover:bg-brand-hover',
  secondary: 'border border-line-strong bg-card text-ink shadow-card hover:bg-panel-3',
  ghost: 'text-ink-muted hover:bg-panel-3 hover:text-ink',
  danger: 'bg-danger text-white hover:bg-danger/90',
  success: 'bg-success text-white hover:bg-success/90',
}

/** Telefonda (sensorli ekran) tugmalar kattaroq: kamida 40–44 px — barmoq bilan adashmay bosiladi */
const SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-[13px] pointer-coarse:h-10',
  md: 'h-9 px-3.5 text-[13px] pointer-coarse:h-11 max-sm:h-11',
  icon: 'size-9 pointer-coarse:size-11',
}

/**
 * Tugma uslublari. <button> uchun ham, havola (<Link>) uchun ham ishlatiladi:
 *   <Link to="/" className={buttonClasses({ variant: 'secondary' })}>...</Link>
 */
export function buttonClasses({
  variant = 'primary',
  size = 'md',
  className,
}: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}): string {
  return cn(
    'inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-medium transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.98]',
    'disabled:pointer-events-none disabled:opacity-50',
    VARIANTS[variant],
    SIZES[size],
    className,
  )
}
