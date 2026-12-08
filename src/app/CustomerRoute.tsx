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
      style={{ background: dark ? '#212121' : '#ffffff', color: dark ? '#a3a3a3' : '#64748b' }}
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
