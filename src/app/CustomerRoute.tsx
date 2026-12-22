import { LoaderCircle } from 'lucide-react'
import { Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { useResolvedTheme } from '@/lib/theme'
import { CustomerLayout } from './lazyPages'

function CustomerLoading() {
  const { t } = useTranslation()
  const dark = useResolvedTheme() === 'dark'
  return (
    <div
      className="grid min-h-dvh place-items-center"
      style={{ background: dark ? '#121212' : '#f7f8f7', color: dark ? '#a9a9a9' : '#4f5752' }}
      aria-busy="true"
    >
      <LoaderCircle className="size-6 animate-spin" aria-label={t('common.loading')} />
    </div>
  )
}

/**
 * /mijoz — oddiy foydalanuvchi (mijoz) paneli: Bosh sahifa, Narxlar va holat, Manzillar.
 * Mijozni RequireAuth faqat shu yerga kiritadi. Xodimlar ham ochib ko'rishi mumkin
 * ("mijoz nimani ko'radi" — tepada ogohlantirish chiqadi). Ma'lumotni baza himoya qiladi:
 * filiallar hammaga ochiq, tashriflar esa faqat mijozning o'ziga.
 */
export function CustomerRoute() {
  return (
    <Suspense fallback={<CustomerLoading />}>
      <CustomerLayout />
    </Suspense>
  )
}
