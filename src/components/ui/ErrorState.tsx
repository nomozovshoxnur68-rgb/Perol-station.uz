import { RefreshCw, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { canRetry, toAppError } from '@/lib/errors'
import { Button } from './Button'

interface ErrorStateProps {
  title?: string
  /** Xatoning o'zi: nima bo'lganini tushunarli qilib yozish uchun */
  error?: unknown
  onRetry?: () => void
  className?: string
}

/** Xato holati: nima bo'lganini aytadi va qayta urinish tugmasini beradi */
export function ErrorState({ title, error, onRetry, className }: ErrorStateProps) {
  const { t } = useTranslation()
  const appError = error === undefined ? null : toAppError(error)
  const retryable = appError === null || canRetry(appError)

  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-2xl border border-danger/40 bg-danger/10 px-4 py-10 text-center backdrop-blur',
        className,
      )}
    >
      <TriangleAlert className="size-8 text-danger" aria-hidden="true" />
      <p className="font-semibold text-ink">{title ?? t('common.loadError')}</p>
      {appError && appError.code !== 'unknown' && (
        <p className="max-w-md text-sm text-ink-muted">{t(`errors.${appError.code}`)}</p>
      )}
      {onRetry && retryable && (
        <Button variant="secondary" onClick={onRetry}>
          <RefreshCw className="size-4" aria-hidden="true" />
          {t('common.retry')}
        </Button>
      )}
    </div>
  )
}
