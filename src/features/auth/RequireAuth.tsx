import { Navigate, Outlet, useLocation } from 'react-router'
import { CUSTOMER_PATH, isCustomerPath } from '@/app/navigation'
import { AccountProblemScreen, SplashScreen } from './AuthScreens'
import { IdleGuard } from './IdleGuard'
import { MfaScreen } from './MfaScreen'
import { loginPathFor } from './redirect'
import { StationScreen } from './StationScreen'
import { useAuth } from './useAuth'

/**
 * Himoyalangan qism: tizimga kirmagan odam login sahifasiga yo'naltiriladi,
 * kirgandan keyin esa ochmoqchi bo'lgan sahifasiga qaytariladi.
 * Admin parol bilan kirgach, avval 2FA kodini kiritadi (MfaScreen).
 * Xodim zapravkasining STIRini kiritmagan bo'lsa, avval shuni kiritadi (StationScreen).
 * Uzoq vaqt hech narsa bosilmasa — avtomatik chiqariladi (IdleGuard, faqat xodimlar).
 * Mijoz (oddiy foydalanuvchi) faqat /mijoz bo'limini ko'radi — boshqa har qanday
 * manzil uni o'sha yerga qaytaradi (ichki ma'lumotlarni baza ham bermaydi).
 */
export function RequireAuth() {
  const { state } = useAuth()
  const { pathname, search } = useLocation()

  switch (state.status) {
    case 'loading':
      return <SplashScreen />
    case 'signed-out':
    case 'not-configured':
      return <Navigate to={loginPathFor(pathname, search)} replace />
    case 'inactive':
    case 'no-station':
    case 'no-profile':
    case 'error':
      return <AccountProblemScreen kind={state.status} />
    case 'customer':
      return isCustomerPath(pathname) ? <Outlet /> : <Navigate to={CUSTOMER_PATH} replace />
    case 'mfa-required':
      return (
        <>
          <MfaScreen />
          <IdleGuard role={state.profile.role} verified={false} />
        </>
      )
    case 'station-required':
      return (
        <>
          <StationScreen station={state.station} />
          <IdleGuard role={state.profile.role} verified={false} />
        </>
      )
    case 'signed-in':
      return (
        <>
          <Outlet />
          <IdleGuard role={state.profile.role} verified />
        </>
      )
  }
}
