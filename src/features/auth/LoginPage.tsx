import { FlaskConical, LoaderCircle, LogIn, ShieldCheck } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useSearchParams } from 'react-router'
import { Logo } from '@/components/brand/Logo'
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { PasswordField, TextField } from '@/components/ui/Field'
import { StationIllustration } from '@/features/dashboard/components/StationIllustration'
import type { SupabaseConfigProblem } from '@/lib/supabase-config'
import { validateEmail, type ValidationCode } from '@/lib/validation'
import { SplashScreen } from './AuthScreens'
import { clearIdleLogoutFlag, readIdleLogoutFlag } from './idle'
import { safeRedirectPath } from './redirect'
import type { SignInErrorCode } from './types'
import { useAuth } from './useAuth'

/** Supabase sozlanmagan bo'lsa — nima qilish kerakligini aytadi */
function ConfigProblem({ problem }: { problem: SupabaseConfigProblem }) {
  const { t } = useTranslation()
  return (
    <div className="space-y-4">
      <Alert tone={problem === 'secret-key' ? 'error' : 'warning'}>
        <p className="font-semibold">{t(`auth.config.${problem}`)}</p>
        <p className="mt-1 text-ink-muted">
          {import.meta.env.DEV ? t('auth.config.devHint') : t('auth.config.prodHint')}
        </p>
      </Alert>
      {import.meta.env.DEV && (
        <a
          href="/?demo=1"
          className="flex items-center justify-center gap-2 rounded-xl border border-warning/40 bg-warning/10 px-4 py-2.5 text-sm font-semibold text-ink hover:bg-warning/20"
        >
          <FlaskConical className="size-4 text-warning" aria-hidden="true" />
          {t('auth.config.openDemo')}
        </a>
      )}
    </div>
  )
}

/** Tizimga kirish sahifasi (email + parol) */
export function LoginPage() {
  const { t } = useTranslation()
  const { state, signIn } = useAuth()
  const [searchParams] = useSearchParams()
  const next = safeRedirectPath(searchParams.get('next'))

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [emailError, setEmailError] = useState<ValidationCode | null>(null)
  const [passwordError, setPasswordError] = useState<ValidationCode | null>(null)
  const [formError, setFormError] = useState<SignInErrorCode | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  // Uzoq vaqt faol bo'lmagani uchun avtomatik chiqarilgan bo'lsa — tushuntiramiz
  const [idleNotice] = useState(readIdleLogoutFlag)
  useEffect(() => {
    if (idleNotice) clearIdleLogoutFlag()
  }, [idleNotice])

  if (state.status === 'loading') return <SplashScreen />
  // Sessiya bor (faol yoki muammoli) — himoyalangan qism o'zi hal qiladi
  if (state.status !== 'signed-out' && state.status !== 'not-configured') {
    return <Navigate to={next} replace />
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextEmailError = validateEmail(email)
    const nextPasswordError = password ? null : 'required'
    setEmailError(nextEmailError)
    setPasswordError(nextPasswordError)
    if (nextEmailError) return emailRef.current?.focus()
    if (nextPasswordError) return passwordRef.current?.focus()

    setSubmitting(true)
    setFormError(null)
    const error = await signIn(email.trim(), password)
    setSubmitting(false)
    if (error) {
      setFormError(error)
      if (error === 'invalidCredentials') {
        setPassword('')
        passwordRef.current?.focus()
      }
    }
  }

  return (
    <div className="flex min-h-dvh bg-app">
      {/* Kompyuterda chap tomonda bezak panel */}
      {/* Ikkala mavzuda ham bir xil to'q ko'k panel (tungi zapravka rasmi shunga mos) */}
      <aside className="relative hidden w-[46%] max-w-3xl flex-col overflow-hidden bg-linear-to-br from-[#0b1a45] via-[#10287a] to-[#1d4ed8] p-10 lg:flex">
        <Logo inverted />
        <div className="relative z-10 mt-16 max-w-md">
          <h2 className="text-3xl leading-tight font-bold text-white">{t('auth.heroTitle')}</h2>
          <p className="mt-3 text-blue-100/80">{t('app.tagline')}</p>
        </div>
        <StationIllustration className="pointer-events-none absolute right-0 bottom-0 h-[55%] w-[95%]" />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between p-4 sm:p-6">
          <div className="lg:invisible">
            <Logo size="sm" />
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LanguageSwitcher />
          </div>
        </div>

        <main className="flex flex-1 items-center justify-center px-4 pb-16">
          <div className="w-full max-w-sm animate-fade-in">
            <h1 className="text-2xl font-bold text-ink">{t('auth.title')}</h1>
            <p className="mt-1.5 text-sm text-ink-muted">{t('auth.subtitle')}</p>

            <div className="mt-8">
              {state.status === 'not-configured' ? (
                <ConfigProblem problem={state.problem} />
              ) : (
                <form
                  noValidate
                  onSubmit={(event) => void handleSubmit(event)}
                  className="space-y-5"
                >
                  {idleNotice && !formError && (
                    <Alert tone="info">{t('auth.idle.loggedOut')}</Alert>
                  )}
                  <TextField
                    label={t('auth.email')}
                    type="email"
                    name="email"
                    autoComplete="username"
                    inputMode="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    inputRef={emailRef}
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    error={emailError ? t(`validation.${emailError}`) : null}
                    disabled={submitting}
                  />
                  <PasswordField
                    label={t('auth.password')}
                    name="password"
                    autoComplete="current-password"
                    inputRef={passwordRef}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    error={passwordError ? t(`validation.${passwordError}`) : null}
                    disabled={submitting}
                  />

                  {formError && <Alert tone="error">{t(`auth.errors.${formError}`)}</Alert>}

                  <Button type="submit" className="w-full" disabled={submitting}>
                    {submitting ? (
                      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <LogIn className="size-4" aria-hidden="true" />
                    )}
                    {submitting ? t('auth.submitting') : t('auth.submit')}
                  </Button>
                </form>
              )}
            </div>

            <p className="mt-8 flex items-start gap-2 text-xs text-ink-faint">
              <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {t('auth.noAccount')}
            </p>
          </div>
        </main>
      </div>
    </div>
  )
}
