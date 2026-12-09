import {
  ArrowLeft,
  ArrowRight,
  FlaskConical,
  LoaderCircle,
  LogIn,
  Mail,
  ShieldCheck,
  UserPlus,
} from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useSearchParams } from 'react-router'
import { Logo } from '@/components/brand/Logo'
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { PasswordField, SelectField, TextField } from '@/components/ui/Field'
import { StationIllustration } from '@/features/dashboard/components/StationIllustration'
import { cn } from '@/lib/cn'
import type { SupabaseConfigProblem } from '@/lib/supabase-config'
import {
  PASSWORD_MIN_LENGTH,
  validateEmail,
  validateNewPassword,
  validateRequired,
  type ValidationCode,
} from '@/lib/validation'
import { SplashScreen } from './AuthScreens'
import { clearIdleLogoutFlag, readIdleLogoutFlag } from './idle'
import { safeRedirectPath } from './redirect'
import type { AuthSettings, BranchRef, SignInErrorCode, SignUpErrorCode } from './types'
import { useAuth } from './useAuth'

/** Oxirgi marta tanlangan shoxobcha (keyingi kirishda o'zi tanlanib turadi) */
const LAST_BRANCH_KEY = 'zapravka.lastBranch'

function readLastBranch(): string {
  try {
    return localStorage.getItem(LAST_BRANCH_KEY) ?? ''
  } catch {
    return ''
  }
}

function saveLastBranch(id: string) {
  try {
    localStorage.setItem(LAST_BRANCH_KEY, id)
  } catch {
    // Brauzer saqlashga ruxsat bermasa — muhim emas
  }
}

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

/** Google'ning rangli "G" belgisi (Google bilan kirish tugmasi uchun) */
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="size-[18px]" aria-hidden="true">
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
      />
    </svg>
  )
}

/** Google'dan qaytgandagi xato (masalan, foydalanuvchi "Bekor qilish"ni bosgan) */
function readOAuthError(): string | null {
  const params = [
    new URLSearchParams(window.location.search),
    new URLSearchParams(window.location.hash.replace(/^#/, '')),
  ]
  for (const param of params) {
    const description = param.get('error_description') ?? param.get('error')
    if (description) return description.replace(/\+/g, ' ').slice(0, 200)
  }
  return null
}

type Mode = 'signin' | 'signup'

/** "Google bilan kirish" tugmasi va "yoki" ajratgichi */
function GoogleButton({
  settings,
  disabled,
  onError,
}: {
  settings: AuthSettings | null
  disabled: boolean
  onError: (code: SignInErrorCode) => void
}) {
  const { t } = useTranslation()
  const { signInWithGoogle } = useAuth()
  const [pending, setPending] = useState(false)
  const off = settings !== null && !settings.google

  async function start() {
    setPending(true)
    const error = await signInWithGoogle()
    // Muvaffaqiyatli bo'lsa, brauzer Google sahifasiga o'tib ketadi
    if (error) {
      setPending(false)
      onError(error)
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => void start()}
        disabled={disabled || pending || off || settings === null}
        className="flex h-11 w-full items-center justify-center gap-3 rounded-xl border border-line bg-panel px-4 text-sm font-semibold text-ink transition hover:bg-panel-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <GoogleMark />
        )}
        {t('auth.google.button')}
      </button>
      {off && <p className="text-center text-xs text-ink-faint">{t('auth.google.off')}</p>}
    </div>
  )
}

/** Tizimga kirish va ro'yxatdan o'tish sahifasi (email + parol yoki Google) */
export function LoginPage() {
  const { t, i18n } = useTranslation()
  const { state, signIn, signUp, authSettings, loginBranches } = useAuth()
  const [searchParams] = useSearchParams()
  const next = safeRedirectPath(searchParams.get('next'))

  const [mode, setMode] = useState<Mode>(
    searchParams.get('mode') === 'signup' ? 'signup' : 'signin',
  )
  const [settings, setSettings] = useState<AuthSettings | null>(null)
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [nameError, setNameError] = useState<ValidationCode | null>(null)
  const [emailError, setEmailError] = useState<ValidationCode | null>(null)
  const [passwordError, setPasswordError] = useState<ValidationCode | null>(null)
  const [confirmationError, setConfirmationError] = useState<ValidationCode | null>(null)
  const [formError, setFormError] = useState<SignInErrorCode | null>(null)
  const [signUpError, setSignUpError] = useState<SignUpErrorCode | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  // Kirish ikki bosqichda: 1) email; 2) shoxobcha va parol
  const [step, setStep] = useState<'email' | 'password'>('email')
  const [branches, setBranches] = useState<BranchRef[] | null>(null)
  const [branchId, setBranchId] = useState(readLastBranch)
  const nameRef = useRef<HTMLInputElement>(null)
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const confirmationRef = useRef<HTMLInputElement>(null)
  // Uzoq vaqt faol bo'lmagani uchun avtomatik chiqarilgan bo'lsa — tushuntiramiz
  const [idleNotice] = useState(readIdleLogoutFlag)
  const [oauthError] = useState(readOAuthError)
  useEffect(() => {
    if (idleNotice) clearIdleLogoutFlag()
  }, [idleNotice])

  const configured = state.status !== 'not-configured' && state.status !== 'loading'
  useEffect(() => {
    if (!configured) return
    let active = true
    void authSettings().then((value) => {
      if (active) setSettings(value)
    })
    void loginBranches().then((list) => {
      if (!active) return
      setBranches(list)
      // Oxirgi tanlangani ro'yxatda bo'lmasa — asosiy shoxobcha
      setBranchId((current) =>
        list.some((branch) => branch.id === current) ? current : (list[0]?.id ?? ''),
      )
    })
    return () => {
      active = false
    }
  }, [configured, authSettings, loginBranches])

  // Ikkinchi bosqichga o'tilganda — parolga
  useEffect(() => {
    if (step === 'password') passwordRef.current?.focus()
  }, [step])

  if (state.status === 'loading') return <SplashScreen />
  // Sessiya bor (faol yoki muammoli) — himoyalangan qism o'zi hal qiladi
  if (state.status !== 'signed-out' && state.status !== 'not-configured') {
    return <Navigate to={next} replace />
  }

  function switchMode(target: Mode) {
    setMode(target)
    setStep('email')
    setFormError(null)
    setSignUpError(null)
    setPasswordError(null)
    setConfirmationError(null)
    setSentTo(null)
    setPassword('')
    setConfirmation('')
  }

  // 1-bosqich: email
  function handleEmailStep(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextEmailError = validateEmail(email)
    setEmailError(nextEmailError)
    if (nextEmailError) return emailRef.current?.focus()
    setFormError(null)
    setStep('password')
  }

  function backToEmail() {
    setStep('email')
    setPassword('')
    setPasswordError(null)
    setFormError(null)
    window.setTimeout(() => emailRef.current?.focus(), 0)
  }

  // 2-bosqich: shoxobcha va parol
  async function handleSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextPasswordError = password ? null : 'required'
    setPasswordError(nextPasswordError)
    if (nextPasswordError) return passwordRef.current?.focus()

    const chosen = branches && branches.length > 0 ? branchId || branches[0]?.id || null : null
    setSubmitting(true)
    setFormError(null)
    const error = await signIn(email.trim(), password, chosen)
    setSubmitting(false)
    if (!error && chosen) saveLastBranch(chosen)
    if (error) {
      setFormError(error)
      if (error === 'invalidCredentials') {
        setPassword('')
        passwordRef.current?.focus()
      }
    }
  }

  const branchName = (branch: BranchRef) =>
    i18n.language.startsWith('ru') ? branch.nameRu || branch.nameUz : branch.nameUz

  async function handleSignUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextNameError = validateRequired(fullName, 120)
    const nextEmailError = validateEmail(email)
    const checks = validateNewPassword(password, confirmation)
    setNameError(nextNameError)
    setEmailError(nextEmailError)
    setPasswordError(checks.password)
    setConfirmationError(checks.confirmation)
    if (nextNameError) return nameRef.current?.focus()
    if (nextEmailError) return emailRef.current?.focus()
    if (checks.password) return passwordRef.current?.focus()
    if (checks.confirmation) return confirmationRef.current?.focus()

    setSubmitting(true)
    setSignUpError(null)
    const result = await signUp({
      email: email.trim().toLowerCase(),
      password,
      fullName: fullName.trim(),
    })
    setSubmitting(false)
    if (result.kind === 'error') {
      setSignUpError(result.code)
      if (result.code === 'emailTaken') emailRef.current?.focus()
      return
    }
    if (result.kind === 'confirm-email') {
      setSentTo(email.trim().toLowerCase())
      setPassword('')
      setConfirmation('')
    }
  }

  const signupClosed = settings !== null && !settings.signup
  const fieldError = (code: ValidationCode | null) =>
    code ? t(`validation.${code}`, { min: PASSWORD_MIN_LENGTH }) : null

  return (
    <div className="flex min-h-dvh bg-app">
      {/* Kompyuterda chap tomonda bezak panel */}
      {/* Ikkala mavzuda ham bir xil to'q ko'k panel (tungi zapravka rasmi shunga mos) */}
      <aside className="relative hidden w-[46%] max-w-3xl flex-col overflow-hidden bg-linear-to-br from-[#0b1a45] via-[#10287a] to-[#1d4ed8] p-10 lg:flex">
        <Logo inverted />
        <div className="relative z-10 mt-16 max-w-md">
          <h2 className="text-3xl leading-tight font-bold text-white">{t('auth.heroTitle')}</h2>
          <p className="mt-3 text-blue-100/80">{t('auth.heroText')}</p>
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
            <h1 className="text-2xl font-bold text-ink">
              {mode === 'signin' ? t('auth.title') : t('auth.signup.title')}
            </h1>
            <p className="mt-1.5 text-sm text-ink-muted">
              {mode === 'signin' ? t('auth.subtitle') : t('auth.signup.subtitle')}
            </p>

            {state.status !== 'not-configured' && (
              <div
                role="tablist"
                aria-label={t('auth.modes')}
                className="mt-6 grid grid-cols-2 gap-1 rounded-xl border border-line bg-panel-2 p-1"
              >
                {(['signin', 'signup'] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    role="tab"
                    aria-selected={mode === value}
                    onClick={() => switchMode(value)}
                    className={cn(
                      'h-9 rounded-lg text-sm font-semibold transition',
                      mode === value
                        ? 'bg-panel text-ink shadow-sm'
                        : 'text-ink-muted hover:text-ink',
                    )}
                  >
                    {value === 'signin' ? t('auth.submit') : t('auth.signup.tab')}
                  </button>
                ))}
              </div>
            )}

            <div className="mt-6">
              {state.status === 'not-configured' ? (
                <ConfigProblem problem={state.problem} />
              ) : sentTo ? (
                <div className="space-y-4">
                  <Alert tone="success">
                    <p className="font-semibold">{t('auth.signup.sentTitle')}</p>
                    <p className="mt-1 text-ink-muted">
                      {t('auth.signup.sentText', { email: sentTo })}
                    </p>
                  </Alert>
                  <Button
                    variant="secondary"
                    className="w-full"
                    onClick={() => switchMode('signin')}
                  >
                    <LogIn className="size-4" aria-hidden="true" />
                    {t('auth.signup.toSignIn')}
                  </Button>
                </div>
              ) : (
                <div className="space-y-5">
                  {oauthError && (
                    <Alert tone="error">{t('auth.google.failed', { reason: oauthError })}</Alert>
                  )}
                  {idleNotice && !formError && mode === 'signin' && (
                    <Alert tone="info">{t('auth.idle.loggedOut')}</Alert>
                  )}

                  {/* Google — mijozlar uchun; parol bosqichida yashiriladi */}
                  {!(mode === 'signin' && step === 'password') && (
                    <>
                      <GoogleButton
                        settings={settings}
                        disabled={submitting}
                        onError={(code) => setFormError(code)}
                      />

                      <div
                        className="flex items-center gap-3 text-xs text-ink-faint"
                        aria-hidden="true"
                      >
                        <span className="h-px flex-1 bg-line" />
                        {t('auth.or')}
                        <span className="h-px flex-1 bg-line" />
                      </div>
                    </>
                  )}

                  {mode === 'signin' && step === 'email' ? (
                    <form noValidate onSubmit={handleEmailStep} className="space-y-5">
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
                        error={fieldError(emailError)}
                        disabled={submitting}
                      />
                      {formError && <Alert tone="error">{t(`auth.errors.${formError}`)}</Alert>}
                      <Button type="submit" className="w-full">
                        {t('auth.next')}
                        <ArrowRight className="size-4" aria-hidden="true" />
                      </Button>
                    </form>
                  ) : mode === 'signin' ? (
                    <form
                      noValidate
                      onSubmit={(event) => void handleSignIn(event)}
                      className="space-y-5"
                    >
                      <div className="flex items-center gap-2 rounded-xl border border-line bg-panel-2 px-3 py-2.5">
                        <Mail className="size-4 shrink-0 text-ink-faint" aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">
                          {email.trim()}
                        </span>
                        <button
                          type="button"
                          onClick={backToEmail}
                          disabled={submitting}
                          className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-brand hover:underline"
                        >
                          <ArrowLeft className="size-3.5" aria-hidden="true" />
                          {t('auth.changeEmail')}
                        </button>
                      </div>
                      {/* Bir nechta shoxobcha bo'lsa — qaysi biriga kirilishini tanlaydi */}
                      {branches && branches.length > 1 && (
                        <SelectField
                          label={t('auth.branch')}
                          hint={t('auth.branchHint')}
                          name="branch"
                          value={branchId}
                          onChange={(event) => setBranchId(event.target.value)}
                          options={branches.map((branch) => ({
                            value: branch.id,
                            label: branchName(branch),
                          }))}
                          disabled={submitting}
                        />
                      )}
                      <PasswordField
                        label={t('auth.password')}
                        name="password"
                        autoComplete="current-password"
                        inputRef={passwordRef}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        error={fieldError(passwordError)}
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
                  ) : signupClosed ? (
                    <Alert tone="warning">{t('auth.signup.closed')}</Alert>
                  ) : (
                    <form
                      noValidate
                      onSubmit={(event) => void handleSignUp(event)}
                      className="space-y-5"
                    >
                      <TextField
                        label={t('auth.signup.fullName')}
                        name="name"
                        autoComplete="name"
                        maxLength={120}
                        inputRef={nameRef}
                        value={fullName}
                        onChange={(event) => setFullName(event.target.value)}
                        error={fieldError(nameError)}
                        disabled={submitting}
                      />
                      <TextField
                        label={t('auth.email')}
                        type="email"
                        name="email"
                        autoComplete="email"
                        inputMode="email"
                        autoCapitalize="none"
                        spellCheck={false}
                        inputRef={emailRef}
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        error={fieldError(emailError)}
                        disabled={submitting}
                      />
                      <PasswordField
                        label={t('auth.password')}
                        name="new-password"
                        autoComplete="new-password"
                        inputRef={passwordRef}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        error={fieldError(passwordError)}
                        hint={t('auth.signup.passwordHint', { min: PASSWORD_MIN_LENGTH })}
                        disabled={submitting}
                      />
                      <PasswordField
                        label={t('auth.signup.confirm')}
                        name="confirm-password"
                        autoComplete="new-password"
                        inputRef={confirmationRef}
                        value={confirmation}
                        onChange={(event) => setConfirmation(event.target.value)}
                        error={fieldError(confirmationError)}
                        disabled={submitting}
                      />

                      {signUpError && (
                        <Alert tone="error">{t(`auth.signup.errors.${signUpError}`)}</Alert>
                      )}

                      <Button type="submit" className="w-full" disabled={submitting}>
                        {submitting ? (
                          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <UserPlus className="size-4" aria-hidden="true" />
                        )}
                        {submitting ? t('auth.signup.submitting') : t('auth.signup.submit')}
                      </Button>
                    </form>
                  )}
                </div>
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
