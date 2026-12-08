import { X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'

/**
 * bottom — pastdan (telefon menyusi)
 * left   — chapdan
 * drawer — telefonda pastdan, kattaroq ekranda o'ngdan chiqadigan forma paneli
 * dialog — ekran o'rtasidagi kichik oyna (masalan, "O'chirilsinmi?")
 */
export type SheetSide = 'bottom' | 'left' | 'drawer' | 'dialog'

interface SheetProps {
  open: boolean
  onClose: () => void
  title: string
  side?: SheetSide
  children: ReactNode
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

const SIDE_CLASSES: Record<SheetSide, string> = {
  bottom:
    'inset-x-0 bottom-0 max-h-[85dvh] animate-slide-up rounded-t-3xl border-t pb-[env(safe-area-inset-bottom)]',
  left: 'inset-y-0 left-0 w-72 max-w-[85vw] animate-slide-right border-r',
  drawer: cn(
    'inset-x-0 bottom-0 max-h-[92dvh] animate-slide-up rounded-t-3xl border-t pb-[env(safe-area-inset-bottom)]',
    'sm:inset-y-0 sm:left-auto sm:max-h-none sm:w-[30rem] sm:max-w-[92vw] sm:animate-slide-left sm:rounded-none sm:border-t-0 sm:border-l sm:pb-0',
  ),
  dialog:
    'inset-x-4 top-1/2 mx-auto max-h-[85dvh] w-auto max-w-md -translate-y-1/2 animate-fade-in rounded-2xl border',
}

/**
 * Ekran ustidan chiqadigan panel (modal oyna).
 * - Escape yoki orqa fonga bosilganda yopiladi
 * - ochiq paytda sahifa aylanmaydi (scroll qulflanadi)
 * - Tab tugmasi panel ichida aylanadi, yopilganda fokus joyiga qaytadi
 */
export function Sheet({ open, onClose, title, side = 'bottom', children }: SheetProps) {
  const { t } = useTranslation()
  const panelRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  // onClose har safar yangi funksiya bo'lsa ham, panel qayta "ochilmasin" (fokus sakramasin)
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })

  useEffect(() => {
    if (!open) return

    const previouslyFocused = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panelRef.current?.focus()

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab' || !panelRef.current) return

      const items = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
      previouslyFocused?.focus()
    }
  }, [open])

  if (!open) return null

  return createPortal(
    <div className="fixed inset-0 z-50">
      <button
        type="button"
        tabIndex={-1}
        aria-label={t('common.close')}
        onClick={onClose}
        className="absolute inset-0 animate-fade-in bg-slate-950/45 dark:bg-black/60"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          'absolute flex flex-col border-line bg-panel shadow-pop outline-none',
          SIDE_CLASSES[side],
        )}
      >
        {side === 'bottom' || side === 'drawer' ? (
          <span
            aria-hidden="true"
            className={cn(
              'mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-line-strong',
              side === 'drawer' && 'sm:hidden',
            )}
          />
        ) : null}
        <div className="flex items-center justify-between gap-3 px-5 pt-3 pb-2">
          <h2 id={titleId} className="font-semibold text-ink">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="grid size-9 shrink-0 place-items-center rounded-lg text-ink-muted hover:bg-panel-3 hover:text-ink"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 pb-5">{children}</div>
      </div>
    </div>,
    document.body,
  )
}
