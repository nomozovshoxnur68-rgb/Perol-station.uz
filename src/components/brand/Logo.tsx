import { useId } from 'react'
import { cn } from '@/lib/cn'

interface LogoMarkProps {
  className?: string
}

/** Logotip belgisi: ko'k tomchi ichida olov */
export function LogoMark({ className }: LogoMarkProps) {
  // Bir sahifada bir nechta logo bo'lsa ham gradient ID lari to'qnashmasin
  const id = useId()
  const dropId = `${id}-drop`
  const flameId = `${id}-flame`

  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn('size-10', className)}>
      <defs>
        <linearGradient id={dropId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#5ea2ff" />
          <stop offset="100%" stopColor="#1546d8" />
        </linearGradient>
        <linearGradient id={flameId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e0f2fe" />
          <stop offset="100%" stopColor="#38bdf8" />
        </linearGradient>
      </defs>
      <path
        d="M32 4C32 4 11 27.5 11 40.5C11 52.4 20.4 61 32 61C43.6 61 53 52.4 53 40.5C53 27.5 32 4 32 4Z"
        fill={`url(#${dropId})`}
      />
      <path
        d="M32.5 25C32.5 25 23 34.5 23 42.5C23 48 27 52 32 52C37 52 41 48 41 43C41 38.5 38 34.5 36 32.5C36 36 34.8 38.2 32.8 39.2C34 34 32.5 29 32.5 25Z"
        fill={`url(#${flameId})`}
      />
    </svg>
  )
}

/**
 * To'liq logo: belgi + "Zapravka Manager" yozuvi.
 * sm — menyu va sarlavha uchun bir qatorli; lg — kirish sahifasi uchun ikki qatorli.
 * inverted — to'q ko'k fon ustida (kirish sahifasining chap paneli): oq yozuv.
 */
export function Logo({
  className,
  size = 'lg',
  inverted = false,
}: LogoMarkProps & { size?: 'sm' | 'lg'; inverted?: boolean }) {
  if (size === 'sm') {
    return (
      <div className={cn('flex items-center gap-2.5', className)}>
        <LogoMark className="size-8" />
        <div className="leading-tight">
          <div className="text-[15px] font-bold tracking-tight text-ink">Zapravka Manager</div>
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
            inverted ? 'text-blue-300' : 'text-brand dark:text-accent',
          )}
        >
          Manager
        </div>
      </div>
    </div>
  )
}
