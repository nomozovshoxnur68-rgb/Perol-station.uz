import { Search } from 'lucide-react'
import { useId, useMemo, useState, type KeyboardEvent, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import type { NavItem } from '@/app/navigation'
import { useNavItems } from '@/app/useNavItems'
import { cn } from '@/lib/cn'
import { matchesSearch } from '@/lib/search'

interface SearchBoxProps {
  /** inline — sarlavhadagi maydon (natijalar ostida ochiladi); panel — telefondagi oyna */
  mode: 'inline' | 'panel'
  inputRef?: Ref<HTMLInputElement>
  autoFocus?: boolean
  /** Bo'limga o'tilgandan keyin chaqiriladi (masalan, oynani yopish uchun) */
  onNavigate?: () => void
}

/**
 * Bo'limlar bo'yicha qidiruv: "yoq" yozsangiz "Yoqilg'i" chiqadi, Enter — o'tish.
 * Keyingi bosqichlarda bu yerga mashina raqami va xodim bo'yicha qidiruv qo'shiladi.
 */
export function SearchBox({ mode, inputRef, autoFocus, onNavigate }: SearchBoxProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const listId = useId()
  const [query, setQuery] = useState('')
  const [focused, setFocused] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  // Faqat ruxsat berilgan bo'limlar ichidan qidiramiz
  const { items } = useNavItems()

  const results = useMemo(
    () =>
      items.filter(
        (item) => matchesSearch(t(`nav.${item.key}`), query) || matchesSearch(item.key, query),
      ),
    [items, query, t],
  )

  const showResults = mode === 'panel' || (focused && query.trim() !== '')
  const safeIndex = Math.min(activeIndex, Math.max(results.length - 1, 0))

  function go(item: NavItem) {
    navigate(item.path)
    setQuery('')
    setActiveIndex(0)
    onNavigate?.()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((index) => Math.min(index + 1, results.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((index) => Math.max(index - 1, 0))
    } else if (event.key === 'Enter' && results[safeIndex]) {
      event.preventDefault()
      go(results[safeIndex])
    } else if (event.key === 'Escape') {
      setQuery('')
      event.currentTarget.blur()
    }
  }

  return (
    <div className={cn('relative', mode === 'inline' && 'w-full max-w-md')}>
      <Search
        className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-ink-faint"
        aria-hidden="true"
      />
      <input
        ref={inputRef}
        type="search"
        role="combobox"
        aria-label={t('header.search')}
        aria-expanded={showResults}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={
          showResults && results[safeIndex] ? `${listId}-${safeIndex}` : undefined
        }
        autoFocus={autoFocus}
        value={query}
        placeholder={t('header.searchPlaceholder')}
        onChange={(event) => {
          setQuery(event.target.value)
          setActiveIndex(0)
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={handleKeyDown}
        className={cn(
          'w-full pr-3 pl-9 text-sm text-ink placeholder:text-ink-faint focus:border-brand focus:ring-2 focus:ring-brand/20 focus:outline-none',
          mode === 'inline'
            ? 'h-9 rounded-lg border border-line bg-card shadow-card'
            : 'h-11 rounded-lg border border-line bg-panel-2',
        )}
      />

      {showResults && (
        <ul
          id={listId}
          role="listbox"
          aria-label={t('header.search')}
          className={cn(
            'space-y-0.5',
            mode === 'inline'
              ? 'absolute top-full right-0 left-0 z-50 mt-2 animate-fade-in rounded-xl border border-line bg-panel p-1.5 shadow-pop'
              : 'mt-3',
          )}
        >
          {results.length === 0 && (
            <li className="px-3 py-3 text-sm text-ink-muted">{t('header.searchNoResults')}</li>
          )}
          {results.map((item, index) => {
            const Icon = item.icon
            const active = index === safeIndex
            return (
              <li
                key={item.key}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={active}
                // mousedown blur'dan oldin ishlaydi — ro'yxat yopilib qolmasin
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => go(item)}
                onMouseEnter={() => setActiveIndex(index)}
                className={cn(
                  'flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm',
                  active ? 'bg-brand/15 text-ink' : 'text-ink-muted',
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                {t(`nav.${item.key}`)}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
