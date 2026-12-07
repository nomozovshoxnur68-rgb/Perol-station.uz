import { Navigate, Outlet, useLocation } from 'react-router'
import { AccountProblemScreen, SplashScreen } from './AuthScreens'
import { loginPathFor } from './redirect'
import { useAuth } from './useAuth'

/**
 * Himoyalangan qism: tizimga kirmagan odam login sahifasiga yo'naltiriladi,
 * kirgandan keyin esa ochmoqchi bo'lgan sahifasiga qaytariladi.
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
    case 'signed-in':
      return <Outlet />
  }
}
