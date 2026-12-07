import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { formatNumber } from '@/lib/format'
import { Button } from './Button'

interface PaginationProps {
  /** Hozirgi sahifa (0 dan boshlanadi) */
  page: number
  pageSize: number
  total: number
  onChange: (page: number) => void
  className?: string
}

/** Sahifalash: "21–40 / 57" va oldingi/keyingi tugmalari */
export function Pagination({ page, pageSize, total, onChange, className }: PaginationProps) {
  const { t } = useTranslation()
  const pages = Math.max(1, Math.ceil(total / pageSize))
  if (total <= pageSize && page === 0) return null

  const from = total === 0 ? 0 : page * pageSize + 1
  const to = Math.min(total, (page + 1) * pageSize)

  return (
    <nav
      aria-label={t('common.pagination')}
      className={cn('flex items-center justify-between gap-3', className)}
    >
      <p className="text-sm text-ink-muted tabular-nums">
        {t('common.pageRange', {
          from: formatNumber(from),
          to: formatNumber(to),
          total: formatNumber(total),
        })}
      </p>
      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => onChange(page - 1)}
          disabled={page <= 0}
          aria-label={t('common.previousPage')}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Button>
        <span className="text-sm text-ink-muted tabular-nums">
          {page + 1} / {pages}
        </span>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => onChange(page + 1)}
          disabled={page >= pages - 1}
          aria-label={t('common.nextPage')}
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </nav>
  )
}
