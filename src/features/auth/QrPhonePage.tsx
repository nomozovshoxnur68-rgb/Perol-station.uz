import { useQuery } from '@tanstack/react-query'
import {
  CircleCheck,
  LoaderCircle,
  MonitorSmartphone,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  TimerOff,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router'
import { Logo } from '@/components/brand/Logo'
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { formatTime } from '@/lib/dates'
import { AppError, toAppError, type AppErrorCode } from '@/lib/errors'
import { describeAgent } from '@/lib/userAgent'
import {
  canStoreKey,
  PAIR_PATTERN,
  QR_LOGIN_PATH,
  readPhoneKey,
  storePhoneKey,
  TOKEN_PATTERN,
} from './qrLogin'
import { useAuth } from './useAuth'

/** Manzildagi "#" dan keyingi kod: telefon ulash yoki kirish so'rovi */
function readCode(hash: string): string | null {
  const value = hash.slice(1)
  return PAIR_PATTERN.test(value) || TOKEN_PATTERN.test(value) ? value : null
}

/**
 * Adminning telefoni (/qr-kirish): kompyuterdagi QR kod shu sahifani ochadi. Akkauntga kirish
 * shart emas — telefonning o'z kaliti bor (u shu brauzerda saqlanadi, bir marta ulanadi).
 */
export function QrPhonePage() {
  const { t } = useTranslation()
  const { hash } = useLocation()
  const navigate = useNavigate()
  const fresh = readCode(hash)
  const [code, setCode] = useState(fresh)
  if (fresh && fresh !== code) setCode(fresh)

  // Kod manzilda (va brauzer tarixida) qolib ketmasin
  useEffect(() => {
    if (fresh) void navigate(QR_LOGIN_PATH, { replace: true })
  }, [fresh, navigate])

  useEffect(() => {
    const previous = document.title
    document.title = `${t('auth.qr.phone.title')} · Zapravka Manager`
    return () => {
      document.title = previous
    }
  }, [t])

  return (
    <div className="flex min-h-dvh flex-col bg-app text-ink">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-md items-center justify-between gap-3 px-4 py-3">
          <Logo size="sm" />
          <LanguageSwitcher />
        </div>
      </header>
      <main className="mx-auto w-full max-w-md flex-1 px-4 py-8">
        {code === null ? (
          <Ready />
        ) : PAIR_PATTERN.test(code) ? (
          <Pair key={code} code={code} />
        ) : (
          <Ask key={code} token={code} />
        )}
      </main>
    </div>
  )
}

const TONES = {
  brand: 'border-brand/30 bg-brand/10 text-accent',
  ok: 'border-success/30 bg-success/10 text-success-ink',
  bad: 'border-danger/30 bg-danger/10 text-danger-ink',
} as const

function Panel({
  icon: Icon,
  tone = 'brand',
  title,
  text,
  children,
}: {
  icon: LucideIcon
  tone?: keyof typeof TONES
  title: string
  text: string
  children?: ReactNode
}) {
  return (
    <section className="grid justify-items-center gap-3 text-center">
      <span className={cn('grid size-16 place-items-center rounded-2xl border', TONES[tone])}>
        <Icon className="size-8" aria-hidden="true" />
      </span>
      <h1 className="text-xl font-bold">{title}</h1>
      <p className="leading-relaxed text-ink-muted">{text}</p>
      {children}
    </section>
  )
}

/** Telefon adminga ulanmagan (yoki kompyuterdan uzib qo'yilgan) */
function NotPaired() {
  const { t } = useTranslation()
  return (
    <Panel
      icon={QrCode}
      title={t('auth.qr.phone.unknownTitle')}
      text={t('auth.qr.phone.unknownText')}
    >
      <p className="text-sm leading-relaxed text-ink-muted">{t('auth.qr.phone.unknownBrowser')}</p>
    </Panel>
  )
}

/** Sahifa QR kodsiz ochilgan */
function Ready() {
  const { t } = useTranslation()
  const [paired, setPaired] = useState(() => readPhoneKey() !== null)
  if (!paired) return <NotPaired />
  return (
    <Panel
      icon={Smartphone}
      tone="ok"
      title={t('auth.qr.phone.readyTitle')}
      text={t('auth.qr.phone.next')}
    >
      <Button
        variant="ghost"
        className="mt-4 w-full"
        onClick={() => {
          storePhoneKey(null)
          setPaired(false)
        }}
      >
        {t('auth.qr.phone.forget')}
      </Button>
    </Panel>
  )
}

/** Telefonni bir marta ulash: kod → maxfiy kalit */
function Pair({ code }: { code: string }) {
  const { t } = useTranslation()
  const { mfa } = useAuth()
  const [pending, setPending] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<AppErrorCode | 'storage' | null>(null)

  async function pair() {
    // Kalit faqat bir marta beriladi — avval uni saqlab bo'lishini tekshiramiz
    if (!canStoreKey()) {
      setError('storage')
      return
    }
    setPending(true)
    setError(null)
    try {
      if (!mfa) throw new AppError('notConfigured')
      storePhoneKey(await mfa.qr.pairFinish(code, describeAgent(navigator.userAgent)))
      setDone(true)
    } catch (caught) {
      setError(toAppError(caught).code)
    } finally {
      setPending(false)
    }
  }

  if (done) {
    return (
      <Panel
        icon={CircleCheck}
        tone="ok"
        title={t('auth.qr.phone.paired')}
        text={t('auth.qr.phone.next')}
      />
    )
  }
  if (error === 'qrExpired') return <Expired />
  return (
    <Panel
      icon={Smartphone}
      title={t('auth.qr.phone.pairTitle')}
      text={t('auth.qr.phone.pairText')}
    >
      <Alert tone="warning" className="mt-2 text-left">
        {t('auth.qr.phone.pairWarn')}
      </Alert>
      {error ? (
        <Alert tone="error" className="w-full text-left">
          {error === 'storage' ? t('auth.qr.phone.storage') : t(`errors.${error}`)}
        </Alert>
      ) : null}
      <Button className="mt-2 w-full" onClick={() => void pair()} disabled={pending}>
        {pending ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <Smartphone className="size-4" aria-hidden="true" />
        )}
        {t('auth.qr.phone.pair')}
      </Button>
    </Panel>
  )
}

function Expired() {
  const { t } = useTranslation()
  return (
    <Panel
      icon={TimerOff}
      title={t('auth.qr.phone.expiredTitle')}
      text={t('auth.qr.phone.expiredText')}
    />
  )
}

/** Kompyuter kirmoqchi: "Ruxsat berish" yoki "Bu men emas" */
function Ask({ token }: { token: string }) {
  const { t } = useTranslation()
  const { mfa } = useAuth()
  const qr = mfa?.qr
  const [key] = useState(readPhoneKey)
  const [pending, setPending] = useState<'allow' | 'deny' | null>(null)
  const [answer, setAnswer] = useState<'allow' | 'deny' | null>(null)
  const [error, setError] = useState<AppErrorCode | null>(null)

  const computer = useQuery({
    queryKey: ['auth', 'qr-computer', token],
    queryFn: () => {
      if (!qr || !key) throw new AppError('notConfigured')
      return qr.computer(token, key)
    },
    enabled: key !== null,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  })

  async function send(choice: 'allow' | 'deny') {
    if (!qr || !key) return
    setPending(choice)
    setError(null)
    try {
      await qr.answer(token, key, choice === 'allow')
      setAnswer(choice)
    } catch (caught) {
      setError(toAppError(caught).code)
    } finally {
      setPending(null)
    }
  }

  const failure = error ?? (computer.isError ? toAppError(computer.error).code : null)

  if (answer) {
    return answer === 'allow' ? (
      <Panel
        icon={ShieldCheck}
        tone="ok"
        title={t('auth.qr.phone.allowed')}
        text={t('auth.qr.phone.allowedText')}
      />
    ) : (
      <Panel
        icon={ShieldAlert}
        tone="bad"
        title={t('auth.qr.phone.denied')}
        text={t('auth.qr.phone.deniedText')}
      />
    )
  }
  if (key === null || failure === 'qrPhoneUnknown') return <NotPaired />
  if (failure === 'qrExpired') return <Expired />

  return (
    <Panel
      icon={MonitorSmartphone}
      title={t('auth.qr.phone.askTitle')}
      text={t('auth.qr.phone.askText')}
    >
      {computer.data ? (
        <dl className="mt-2 grid w-full gap-px overflow-hidden rounded-xl border border-line bg-line text-left">
          {[
            [t('auth.qr.phone.device'), describeAgent(computer.data.userAgent)],
            [t('auth.qr.phone.ip'), computer.data.ip ?? '—'],
            [t('auth.qr.phone.time'), formatTime(new Date(computer.data.createdAt))],
          ].map(([label, value]) => (
            <div
              key={label}
              className="flex items-baseline justify-between gap-4 bg-card px-4 py-3"
            >
              <dt className="shrink-0 text-sm text-ink-muted">{label}</dt>
              <dd className="min-w-0 text-right font-semibold break-words tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      ) : computer.isPending ? (
        <span role="status" className="flex items-center gap-2 py-6 text-sm text-ink-muted">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          {t('auth.loading')}
        </span>
      ) : null}
      {failure ? (
        <Alert tone="error" className="w-full text-left">
          {t(`errors.${failure}`)}
        </Alert>
      ) : null}
      {computer.data ? (
        <>
          <p className="text-sm text-ink-muted">{t('auth.qr.phone.askWarn')}</p>
          <Button
            className="mt-1 min-h-12 w-full"
            onClick={() => void send('allow')}
            disabled={pending !== null}
          >
            {pending === 'allow' ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <ShieldCheck className="size-4" aria-hidden="true" />
            )}
            {t('auth.qr.phone.allow')}
          </Button>
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => void send('deny')}
            disabled={pending !== null}
          >
            {pending === 'deny' ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : null}
            {t('auth.qr.phone.deny')}
          </Button>
        </>
      ) : computer.isError ? (
        <Button variant="secondary" className="w-full" onClick={() => void computer.refetch()}>
          {t('common.retry')}
        </Button>
      ) : null}
    </Panel>
  )
}
