import {
  Download,
  Globe2,
  Link2,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  SquarePlus,
  Wifi,
} from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router'
import { Logo } from '@/components/brand/Logo'
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { Alert } from '@/components/ui/Alert'
import { buttonClasses } from '@/components/ui/button-styles'
import { useLanguage } from '@/i18n/useLanguage'
import { LEGAL_TITLES, PRIVACY_PATH, TERMS_PATH } from '@/features/legal/links'
import { cn } from '@/lib/cn'
import { APP_APK_PATH, APP_PAGE_PATH, APP_VERSION, detectPlatform, isInsideApp } from './download'
import { QrCode } from './QrCode'
import { useApkSize } from './useApkSize'

const ANDROID_STEPS = [
  { title: 'mobileApp.page.step1Title', body: 'mobileApp.page.step1' },
  { title: 'mobileApp.page.step2Title', body: 'mobileApp.page.step2' },
  { title: 'mobileApp.page.step3Title', body: 'mobileApp.page.step3' },
  { title: 'mobileApp.page.step4Title', body: 'mobileApp.page.step4' },
] as const

const IOS_STEPS = [
  { title: 'mobileApp.page.ios1Title', body: 'mobileApp.page.ios1' },
  { title: 'mobileApp.page.ios2Title', body: 'mobileApp.page.ios2' },
  { title: 'mobileApp.page.ios3Title', body: 'mobileApp.page.ios3' },
] as const

type Step = (typeof ANDROID_STEPS)[number] | (typeof IOS_STEPS)[number]

function StepList({ steps }: { steps: readonly Step[] }) {
  const { t } = useTranslation()
  return (
    <ol className="grid gap-3 sm:grid-cols-2">
      {steps.map((step, index) => (
        <li
          key={step.title}
          className="flex gap-3 rounded-2xl border border-line bg-card p-4 shadow-card"
        >
          <span
            aria-hidden="true"
            className="grid size-8 shrink-0 place-items-center rounded-full bg-brand/10 text-sm font-bold text-brand dark:bg-brand/20 dark:text-accent"
          >
            {index + 1}
          </span>
          <span className="min-w-0 space-y-1">
            <span className="block font-semibold">{t(step.title)}</span>
            <span className="block text-sm leading-relaxed text-ink-muted">{t(step.body)}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}

/**
 * /ilova — telefon ilovasini yuklab olish sahifasi (hamma uchun, kirmasdan ham).
 * Android — APK fayl va o'rnatish tartibi; iPhone — saytni bosh ekranga qo'shish;
 * kompyuter — telefonda ochish uchun QR kod.
 */
export function AppDownloadPage() {
  const { t } = useTranslation()
  const language = useLanguage()
  const location = useLocation()
  const platform = useMemo(() => detectPlatform(), [])
  const inApp = useMemo(() => isInsideApp(), [])
  const size = useApkSize(!inApp)
  const pageUrl = `${window.location.origin}${APP_PAGE_PATH}`
  const shortUrl = pageUrl.replace(/^https?:\/\//, '')

  useEffect(() => {
    const previous = document.title
    document.title = `${t('mobileApp.page.title')} · Zapravka Manager`
    return () => {
      document.title = previous
    }
  }, [t])

  // /ilova#iphone — iPhone bo'limiga o'tamiz (sahifa ichidan kelganda ham)
  useEffect(() => {
    if (location.hash !== '#iphone') return
    document.getElementById('iphone')?.scrollIntoView({ block: 'start' })
  }, [location.hash])

  const facts = [
    { title: 'mobileApp.page.fact1Title', body: 'mobileApp.page.fact1', icon: RefreshCw },
    { title: 'mobileApp.page.fact2Title', body: 'mobileApp.page.fact2', icon: Wifi },
    { title: 'mobileApp.page.fact3Title', body: 'mobileApp.page.fact3', icon: ShieldCheck },
  ] as const

  return (
    <div className="min-h-dvh bg-app text-ink">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link to="/" aria-label="Zapravka Manager">
            <Logo size="sm" />
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LanguageSwitcher />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-10 px-4 py-8 sm:px-6 sm:py-10">
        <section className="overflow-hidden rounded-3xl border border-line bg-card shadow-card">
          <div
            className={cn(
              'grid gap-6 p-5 sm:p-8',
              platform === 'desktop' &&
                !inApp &&
                'md:grid-cols-[minmax(0,1fr)_auto] md:items-center',
            )}
          >
            <div className="min-w-0 space-y-5">
              <div className="flex items-center gap-4">
                <img
                  src="/icons/icon-192.png"
                  alt=""
                  className="size-16 shrink-0 rounded-2xl shadow-card"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-accent">{t('mobileApp.page.kicker')}</p>
                  <h1 className="text-2xl leading-tight font-bold sm:text-3xl">
                    {t('mobileApp.page.heading')}
                  </h1>
                </div>
              </div>
              <p className="leading-relaxed text-ink-muted">{t('mobileApp.page.lead')}</p>

              <ul className="flex flex-wrap gap-2 text-xs font-medium text-ink-muted">
                <li className="rounded-full border border-line bg-panel-2 px-3 py-1">
                  {t('mobileApp.page.version', { version: APP_VERSION })}
                </li>
                {size ? (
                  <li className="rounded-full border border-line bg-panel-2 px-3 py-1">
                    {t('mobileApp.page.size', { size })}
                  </li>
                ) : null}
                <li className="rounded-full border border-line bg-panel-2 px-3 py-1">
                  {t('mobileApp.page.requires')}
                </li>
              </ul>

              {inApp ? (
                <Alert tone="success">{t('mobileApp.page.inApp')}</Alert>
              ) : (
                <div className="space-y-3">
                  {platform === 'ios' ? (
                    <Alert tone="info">{t('mobileApp.page.iosNote')}</Alert>
                  ) : null}
                  {platform === 'ios' ? (
                    <a
                      href="#iphone"
                      className={buttonClasses({
                        className: 'h-12 w-full px-6 text-base sm:w-auto',
                      })}
                    >
                      <SquarePlus className="size-5" aria-hidden="true" />
                      {t('mobileApp.page.iosButton')}
                    </a>
                  ) : (
                    <a
                      href={APP_APK_PATH}
                      download="Zapravka-Manager.apk"
                      className={buttonClasses({
                        className: 'h-12 w-full px-6 text-base sm:w-auto',
                      })}
                    >
                      <Download className="size-5" aria-hidden="true" />
                      {t('mobileApp.page.download')}
                    </a>
                  )}
                  {platform !== 'ios' ? (
                    <p className="text-xs leading-relaxed text-ink-faint">
                      {t('mobileApp.page.warning')}
                    </p>
                  ) : null}
                </div>
              )}
            </div>

            {platform === 'desktop' && !inApp ? (
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-panel-2 p-5 text-center md:w-64">
                <QrCode value={pageUrl} label={t('mobileApp.page.qrTitle')} className="size-44" />
                <p className="font-semibold">{t('mobileApp.page.qrTitle')}</p>
                <p className="text-xs leading-relaxed text-ink-muted">
                  {t('mobileApp.page.qrBody')}
                </p>
                <p className="flex items-center gap-1.5 text-xs font-medium break-all text-accent">
                  <Link2 className="size-3.5 shrink-0" aria-hidden="true" />
                  {shortUrl}
                </p>
              </div>
            ) : null}
          </div>
        </section>

        <section className="space-y-4" aria-labelledby="app-steps">
          <h2 id="app-steps" className="flex items-center gap-2 text-xl font-bold">
            <Smartphone className="size-5 text-accent" aria-hidden="true" />
            {t('mobileApp.page.stepsTitle')}
          </h2>
          <StepList steps={ANDROID_STEPS} />
        </section>

        <section className="grid gap-3 sm:grid-cols-3">
          {facts.map(({ title, body, icon: Icon }) => (
            <div key={title} className="space-y-2 rounded-2xl border border-line bg-panel-2 p-4">
              <Icon className="size-5 text-accent" aria-hidden="true" />
              <p className="font-semibold">{t(title)}</p>
              <p className="text-sm leading-relaxed text-ink-muted">{t(body)}</p>
            </div>
          ))}
        </section>

        <section id="iphone" className="scroll-mt-6 space-y-4" aria-labelledby="app-ios">
          <h2 id="app-ios" className="flex items-center gap-2 text-xl font-bold">
            <Globe2 className="size-5 text-accent" aria-hidden="true" />
            {t('mobileApp.page.iosTitle')}
          </h2>
          <p className="text-sm leading-relaxed text-ink-muted">{t('mobileApp.page.iosLead')}</p>
          <StepList steps={IOS_STEPS} />
        </section>
      </main>

      <footer className="border-t border-line">
        <nav
          aria-label={t('legal.nav')}
          className="mx-auto flex max-w-4xl flex-wrap gap-x-5 gap-y-2 px-4 py-5 text-sm sm:px-6"
        >
          <Link className="text-accent hover:underline" to={PRIVACY_PATH}>
            {LEGAL_TITLES.privacy[language]}
          </Link>
          <Link className="text-accent hover:underline" to={TERMS_PATH}>
            {LEGAL_TITLES.terms[language]}
          </Link>
          <Link className="text-accent hover:underline" to="/login">
            {t('legal.signIn')}
          </Link>
        </nav>
      </footer>
    </div>
  )
}
