import { useId } from 'react'
import { cn } from '@/lib/cn'

interface LogoMarkProps {
  className?: string
}

/** Logotip belgisi: yashil chaqmoq */
export function LogoMark({ className }: LogoMarkProps) {
  // Bir sahifada bir nechta logo bo'lsa ham gradient ID lari to'qnashmasin
  const id = useId()
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn('size-10 shrink-0', className)}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#4fe0a0" />
          <stop offset="100%" stopColor="#1f9d66" />
        </linearGradient>
      </defs>
      <path
        d="M37 4 11 36.5a2.4 2.4 0 0 0 1.9 3.9H28L25.6 58c-.3 2.3 2.6 3.5 4 1.7L54 28.2a2.4 2.4 0 0 0-1.9-3.9H37.5L41 5.7C41.5 3.4 38.5 2.2 37 4Z"
        fill={`url(#${id})`}
      />
    </svg>
  )
}

/**
 * To'liq logo: belgi + "Zapravka Manager" yozuvi.
 * sm — menyu va sarlavha uchun bir qatorli; lg — kirish sahifasi uchun ikki qatorli.
 * inverted — to'q fon ustida (kirish sahifasining chap paneli): oq yozuv.
 */
export function Logo({
  className,
  size = 'lg',
  inverted = false,
}: LogoMarkProps & { size?: 'sm' | 'lg'; inverted?: boolean }) {
  if (size === 'sm') {
    return (
      <div className={cn('flex items-center gap-2.5', className)}>
        <LogoMark className="size-6" />
        <div className="leading-tight">
          <div className="text-[15px] font-semibold tracking-tight text-ink">Zapravka Manager</div>
        </div>
      </div>
    )
  }
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <LogoMark className="size-11" />
      <div className="leading-[1.05]">
        <div
          className={cn(
            'text-xl font-extrabold tracking-tight',
            inverted ? 'text-white' : 'text-ink',
          )}
        >
          Zapravka
        </div>
        <div
          className={cn(
            'text-xl font-extrabold tracking-tight',
            inverted ? 'text-[#3ecf8e]' : 'text-accent',
          )}
        >
          Manager
        </div>
      </div>
    </div>
  )
}
