import { LoaderCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert } from './Alert'
import { Button } from './Button'
import { Sheet } from './Sheet'

interface ConfirmDialogProps {
  open: boolean
  title: string
  /** Nima bo'lishini tushuntiruvchi matn */
  children: ReactNode
  confirmLabel: string
  onConfirm: () => void
  onClose: () => void
  pending?: boolean
  /** Xato matni (amal bajarilmagan bo'lsa) */
  error?: string | null
}

/** "Rostdan ham o'chirilsinmi?" kabi tasdiqlash oynasi */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  onConfirm,
  onClose,
  pending = false,
  error,
}: ConfirmDialogProps) {
  const { t } = useTranslation()

  return (
    <Sheet open={open} onClose={onClose} title={title} side="dialog">
      <div className="space-y-4">
        <div className="text-sm text-ink-muted">{children}</div>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            {t('common.cancel')}
          </Button>
          <Button variant="danger" onClick={onConfirm} disabled={pending}>
            {pending && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
