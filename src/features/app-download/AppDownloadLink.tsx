import { ChevronRight, Smartphone } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { cn } from '@/lib/cn'
import { APP_PAGE_PATH, isInsideApp } from './download'

/**
 * "Telefon ilovasi" havolasi (/ilova). Ilovaning ichida ko'rsatilmaydi.
 *  - inline — kirish sahifasi, mijoz sayti va maxfiylik sahifalari pastida;
 *  - menu — telefondagi "Menyu" ichida alohida qator.
 */
export function AppDownloadLink({
  variant = 'inline',
  className,
  onClick,
}: {
  variant?: 'inline' | 'menu'
  className?: string
  onClick?: () => void
}) {
  const { t } = useTranslation()
  const inApp = useMemo(() => isInsideApp(), [])
  if (inApp) return null

  if (variant === 'menu') {
    return (
      <Link
        to={APP_PAGE_PATH}
        onClick={onClick}
        className={cn(
          'flex items-center gap-3 rounded-xl border border-line bg-card px-3 py-3 text-sm font-semibold text-ink transition-colors hover:border-brand/40 hover:bg-brand/5',
          className,
        )}
      >
        <span className="grid size-8 place-items-center rounded-lg bg-brand/10 text-brand dark:bg-brand/20 dark:text-accent">
          <Smartphone className="size-[18px]" aria-hidden="true" />
        </span>
        <span className="flex-1">{t('mobileApp.menu')}</span>
        <ChevronRight className="size-4 text-ink-faint" aria-hidden="true" />
      </Link>
    )
  }

  return (
    <Link
      to={APP_PAGE_PATH}
      onClick={onClick}
      className={cn('inline-flex items-center gap-1.5 hover:underline', className)}
    >
      <Smartphone className="size-3.5" aria-hidden="true" />
      {t('mobileApp.link')}
    </Link>
  )
}
