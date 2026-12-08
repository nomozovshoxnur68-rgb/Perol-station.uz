import { Search } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Sheet } from '@/components/ui/Sheet'
import { SearchBox } from './SearchBox'

/**
 * Sarlavhadagi qidiruv.
 * Kompyuter/planshetda — maydon (Ctrl+K bilan ham ochiladi),
 * telefonda — lupa tugmasi, bosilganda pastdan panel chiqadi.
 */
export function GlobalSearch() {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  const [mobileOpen, setMobileOpen] = useState(false)
  const closeMobile = useCallback(() => setMobileOpen(false), [])

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        if (inputRef.current?.offsetParent) inputRef.current.focus()
        else setMobileOpen(true)
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])

  return (
    <>
      <div className="hidden w-full max-w-md md:block">
        <SearchBox mode="inline" inputRef={inputRef} />
      </div>

      <button
        type="button"
        onClick={() => setMobileOpen(true)}
        aria-label={t('header.search')}
        className="grid size-9 place-items-center rounded-lg border border-line bg-card text-ink-muted shadow-card hover:bg-panel-3 hover:text-ink md:hidden"
      >
        <Search className="size-[18px]" aria-hidden="true" />
      </button>

      <Sheet open={mobileOpen} onClose={closeMobile} title={t('header.search')}>
        <SearchBox mode="panel" autoFocus onNavigate={closeMobile} />
      </Sheet>
    </>
  )
}
