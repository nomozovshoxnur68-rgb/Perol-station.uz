import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { LogoMark } from '@/components/brand/Logo'
import { buttonClasses } from '@/components/ui/button-styles'

/** Mavjud bo'lmagan manzil ochilganda ko'rsatiladi (404) */
export function NotFoundPage() {
  const { t } = useTranslation()

  return (
    <div className="flex flex-col items-center justify-center gap-4 py-16 text-center">
      <LogoMark className="size-14" />
      <p className="text-5xl font-bold text-accent">404</p>
      <h1 className="text-xl font-semibold">{t('notFound.title')}</h1>
      <Link to="/" className={buttonClasses()}>
        {t('notFound.back')}
      </Link>
    </div>
  )
}
