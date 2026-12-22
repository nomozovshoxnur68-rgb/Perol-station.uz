import { Sparkles } from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router'

const AiChat = lazy(() => import('./AiChat').then((module) => ({ default: module.AiChat })))

/**
 * Har sahifada pastki o'ng burchakdagi "AI yordamchi" tugmasi: suhbatni yon oynada ochadi.
 * AI sahifasida ko'rinmaydi (u yerda suhbat sahifaning o'zida).
 */
export function AiChatLauncher() {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  if (pathname === '/ai' || pathname.startsWith('/ai/')) return null

  return (
    <>
      <button
        type="button"
        className="ai-launcher fixed right-4 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] z-[60] flex size-12 items-center justify-center rounded-full bg-brand text-brand-ink shadow-lg hover:bg-brand-hover lg:right-6 lg:bottom-6 print:hidden"
        aria-label={t('ai.chat.open')}
        title={t('ai.chat.open')}
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Sparkles className="size-5" aria-hidden="true" />
      </button>
      {open ? (
        <div
          className="fixed inset-0 z-[80] flex justify-end print:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={t('ai.chat.title')}
        >
          <button
            type="button"
            className="absolute inset-0 cursor-default bg-black/40"
            aria-label={t('ai.chat.close')}
            tabIndex={-1}
            onClick={() => setOpen(false)}
          />
          <div className="relative flex h-full w-full max-w-md flex-col bg-panel shadow-2xl">
            <Suspense fallback={null}>
              <AiChat variant="drawer" onClose={() => setOpen(false)} />
            </Suspense>
          </div>
        </div>
      ) : null}
    </>
  )
}
