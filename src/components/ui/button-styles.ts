import { cn } from '@/lib/cn'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success'
export type ButtonSize = 'sm' | 'md' | 'icon'

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-brand-gradient text-white shadow-glow hover:brightness-110',
  secondary: 'glass-inset text-ink hover:bg-panel-3',
  ghost: 'text-ink-muted hover:bg-panel-3 hover:text-ink',
  danger: 'bg-danger text-white hover:bg-danger/90',
  success: 'bg-emerald-600 text-white hover:bg-emerald-500',
}

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-9 px-3 text-sm',
  md: 'h-11 px-4 text-sm',
  icon: 'size-10',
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
    'inline-flex shrink-0 items-center justify-center gap-2 rounded-xl font-semibold transition-[background-color,filter,color] duration-150',
    'disabled:pointer-events-none disabled:opacity-50',
    VARIANTS[variant],
    SIZES[size],
    className,
  )
}
