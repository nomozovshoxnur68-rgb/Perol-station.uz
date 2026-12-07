import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { cn } from '@/lib/cn'

interface PopoverProps {
  /** Tugmaning ekran o'quvchilar uchun nomi */
  label: string
  /** Tugma ichidagi ko'rinish (ikonka, matn) */
  trigger: ReactNode
  triggerClassName?: string
  panelClassName?: string
  align?: 'left' | 'right'
  /** Panel ichidagisi; close() ni chaqirib panelni yopish mumkin */
  children: (close: () => void) => ReactNode
}

/**
 * Tugma bosilganda ostida ochiladigan kichik panel (til tanlash, bildirishnomalar).
 * Tashqariga bosilganda yoki Escape tugmasida yopiladi.
 */
export function Popover({
  label,
  trigger,
  triggerClassName,
  panelClassName,
  align = 'right',
  children,
}: PopoverProps) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()

  useEffect(() => {
    if (!open) return

    function handlePointerDown(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const close = () => setOpen(false)

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((value) => !value)}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {open && (
        <div
          id={panelId}
          className={cn(
            'absolute top-full z-50 mt-2 min-w-48 animate-fade-in rounded-xl border border-glass-line bg-panel/95 p-1.5 shadow-2xl shadow-black/60 backdrop-blur-xl',
            align === 'right' ? 'right-0' : 'left-0',
            panelClassName,
          )}
        >
          {children(close)}
        </div>
      )}
    </div>
  )
}
