import { RefreshCw, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useRouteError } from 'react-router'
import { Button } from '@/components/ui/Button'
import { isMissingPageCode, shouldReloadOnce } from './missingPage'

/**
 * Sahifada kutilmagan xato bo'lsa, oq ekran o'rniga shu chiqadi.
 * Texnik tafsilot faqat ishlab chiqish rejimida ko'rsatiladi.
 */
export function RouteErrorPage() {
  const { t } = useTranslation()
  const error = useRouteError()
  const details = error instanceof Error ? error.message : String(error)
  // Sayt yangilangan, ochiq turgan eski sahifa esa endi yo'q faylni so'ragan: bir marta o'zi
  // yangilanadi. Yana takrorlansa — odatdagi xato oynasi va tugma ko'rinadi.
  const [reloading] = useState(() => isMissingPageCode(error) && shouldReloadOnce())
  useEffect(() => {
    if (reloading) window.location.reload()
  }, [reloading])
  if (reloading) return <div className="min-h-dvh bg-app" aria-busy="true" />

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4 text-center">
      <TriangleAlert className="size-12 text-danger" aria-hidden="true" />
      <h1 className="text-xl font-semibold text-ink">{t('errorPage.title')}</h1>
      <p className="max-w-md text-ink-muted">{t('errorPage.description')}</p>
      {import.meta.env.DEV && (
        <pre className="max-w-xl overflow-x-auto rounded-xl border border-line bg-panel p-3 text-left text-xs text-danger">
          {details}
        </pre>
      )}
      <Button onClick={() => window.location.reload()}>
        <RefreshCw className="size-4" aria-hidden="true" />
        {t('errorPage.reload')}
      </Button>
    </main>
  )
}
