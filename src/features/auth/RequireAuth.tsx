import { Navigate, Outlet, useLocation } from 'react-router'
import { AccountProblemScreen, SplashScreen } from './AuthScreens'
import { IdleGuard } from './IdleGuard'
import { MfaScreen } from './MfaScreen'
import { loginPathFor } from './redirect'
import { useAuth } from './useAuth'

/**
 * Himoyalangan qism: tizimga kirmagan odam login sahifasiga yo'naltiriladi,
 * kirgandan keyin esa ochmoqchi bo'lgan sahifasiga qaytariladi.
 * Admin parol bilan kirgach, avval 2FA kodini kiritadi (MfaScreen).
 * Uzoq vaqt hech narsa bosilmasa — avtomatik chiqariladi (IdleGuard).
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
    case 'no-profile':
    case 'error':
      return <AccountProblemScreen kind={state.status} />
    case 'mfa-required':
      return (
        <>
          <MfaScreen />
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
