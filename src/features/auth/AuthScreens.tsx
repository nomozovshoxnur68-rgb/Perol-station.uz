import {
  Building2,
  CircleUserRound,
  LoaderCircle,
  LogOut,
  RefreshCw,
  ShieldAlert,
  WifiOff,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { LogoMark } from '@/components/brand/Logo'
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { useAuth } from './useAuth'
import { useSignOut } from './useSignOut'

/** Sessiya tekshirilayotganda ko'rinadigan to'liq ekran */
export function SplashScreen() {
  const { t } = useTranslation()
  return (
    <div role="status" className="flex min-h-dvh flex-col items-center justify-center gap-4">
      <LogoMark className="size-14 animate-pulse" />
      <span className="flex items-center gap-2 text-sm text-ink-muted">
        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        {t('auth.loading')}
      </span>
    </div>
  )
}

type ProblemKind = 'inactive' | 'no-station' | 'no-profile' | 'error'

const PROBLEM_ICONS: Record<ProblemKind, LucideIcon> = {
  inactive: ShieldAlert,
  'no-station': Building2,
  'no-profile': CircleUserRound,
  error: WifiOff,
}

/**
 * Akkaunt bilan muammo: admin hali yoqmagan yoki zapravkaga biriktirmagan, profil topilmadi
 * yoki yuklab bo'lmadi.
 * Foydalanuvchi bu yerdan chiqib keta oladi yoki qayta urinadi.
 */
export function AccountProblemScreen({ kind }: { kind: ProblemKind }) {
  const { t } = useTranslation()
  const { state, refreshProfile } = useAuth()
  const { signOut, pending, error } = useSignOut()
  const email =
    state.status === 'inactive' || state.status === 'no-station' ? state.profile.email : null
  const Icon = PROBLEM_ICONS[kind]

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="flex justify-end p-4 sm:p-6">
        <LanguageSwitcher />
      </div>
      <main className="flex flex-1 items-center justify-center px-4 pb-16">
        <div className="w-full max-w-md animate-fade-in rounded-2xl border border-line bg-panel p-6 text-center sm:p-8">
          <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-warning/15 text-warning">
            <Icon className="size-7" aria-hidden="true" />
          </div>
          <h1 className="mt-5 text-xl font-bold text-ink">{t(`auth.problem.${kind}.title`)}</h1>
          <p className="mt-2 text-sm text-ink-muted">{t(`auth.problem.${kind}.text`)}</p>
          {email && <p className="mt-3 text-sm font-medium text-ink">{email}</p>}

          {error && (
            <Alert tone="error" className="mt-5 text-left">
              {t(`errors.${error}`)}
            </Alert>
          )}

          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
            {kind !== 'no-profile' && (
              <Button variant="secondary" onClick={() => void refreshProfile()}>
                <RefreshCw className="size-4" aria-hidden="true" />
                {t('auth.problem.check')}
              </Button>
            )}
            <Button variant="primary" onClick={() => void signOut()} disabled={pending}>
              <LogOut className="size-4" aria-hidden="true" />
              {t('auth.logout')}
            </Button>
          </div>
        </div>
      </main>
    </div>
  )
}
