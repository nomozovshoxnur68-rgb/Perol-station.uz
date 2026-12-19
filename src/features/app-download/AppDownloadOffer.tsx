import { Download, Smartphone, X } from 'lucide-react'
import { useMemo, useState, type MouseEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { buttonClasses } from '@/components/ui/button-styles'
import { QR_LOGIN_PATH } from '@/features/auth/qrLogin'
import { PHONE_CAMERA_PATH } from '@/features/qurilmalar/setup'
import { useInstallPrompt } from '@/pwa/pwa'
import {
  APP_APK_PATH,
  APP_PAGE_PATH,
  detectPlatform,
  dismissOffer,
  isInsideApp,
  useOfferDismissed,
} from './download'
import { useApkSize } from './useApkSize'

type Navigate = (to: string) => void

/** Oddiy bosish — sahifani qayta yuklamasdan o'tamiz; yangi oyna (Ctrl/Cmd) — brauzerning o'zi */
function linkClick(navigate: Navigate, to: string) {
  return (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return
    event.preventDefault()
    navigate(to)
  }
}

/** iPhone'da sayt allaqachon bosh ekrandan (ilova kabi) ochilganmi */
function openedFromHomeScreen(): boolean {
  if (typeof window === 'undefined') return false
  const nav = window.navigator as Navigator & { standalone?: boolean }
  return (
    nav.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true
  )
}

function Card({ children }: { children: ReactNode }) {
  return (
    <div className="app-offer pointer-events-auto rounded-2xl border border-line bg-panel p-3 text-sm text-ink shadow-lg">
      {children}
    </div>
  )
}

function CloseButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="shrink-0 rounded-lg p-1.5 text-ink-muted hover:bg-panel-3"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <X className="size-4" aria-hidden="true" />
    </button>
  )
}

function AppIcon() {
  return (
    <img
      src="/icons/icon-192.png"
      alt=""
      className="size-10 shrink-0 rounded-xl ring-1 ring-line"
    />
  )
}

/**
 * Pastdagi taklif (hamma sahifalarda, kirmasdan ham):
 *  - Android telefon — "Zapravka Manager ilovasi · Yuklab olish" (APK);
 *  - iPhone — saytni bosh ekranga qo'shish yo'li (/ilova#iphone);
 *  - kompyuter — brauzer bergan "Ilovani o'rnatish" taklifi (bo'lsa).
 * Ilovaning ichida, /ilova sahifasida va "Yopish" dan keyin 14 kun ko'rsatilmaydi.
 */
export function AppDownloadOffer({ pathname, navigate }: { pathname: string; navigate: Navigate }) {
  const { t } = useTranslation()
  const platform = useMemo(() => detectPlatform(), [])
  const inApp = useMemo(() => isInsideApp(), [])
  const homeScreen = useMemo(() => openedFromHomeScreen(), [])
  const dismissed = useOfferDismissed()
  const installer = useInstallPrompt()
  const [started, setStarted] = useState(false)

  const hidden = inApp || [APP_PAGE_PATH, PHONE_CAMERA_PATH, QR_LOGIN_PATH].includes(pathname)
  const showAndroid = platform === 'android' && !hidden && (!dismissed || started)
  const size = useApkSize(showAndroid)

  if (hidden) return null

  if (platform === 'desktop') {
    if (!installer) return null
    return (
      <Card>
        <div className="flex items-center gap-3">
          <Download className="size-4 shrink-0 text-accent" aria-hidden="true" />
          <span className="min-w-0 flex-1">{t('pwa.offer')}</span>
          <button
            type="button"
            className={buttonClasses({ size: 'sm' })}
            onClick={() => void installer.install()}
          >
            {t('pwa.install')}
          </button>
          <CloseButton label={t('pwa.later')} onClick={installer.dismiss} />
        </div>
      </Card>
    )
  }

  if (platform === 'ios') {
    if (dismissed || homeScreen) return null
    return (
      <Card>
        <div className="flex items-start gap-3">
          <AppIcon />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="font-semibold">{t('mobileApp.offer.title')}</p>
            <p className="mt-0.5 text-xs text-ink-muted">{t('mobileApp.offer.ios')}</p>
          </div>
          <CloseButton label={t('mobileApp.offer.close')} onClick={dismissOffer} />
        </div>
        <a
          href={`${APP_PAGE_PATH}#iphone`}
          onClick={linkClick(navigate, `${APP_PAGE_PATH}#iphone`)}
          className={buttonClasses({ variant: 'secondary', className: 'mt-3 w-full' })}
        >
          {t('mobileApp.offer.how')}
        </a>
      </Card>
    )
  }

  if (!showAndroid) return null

  return (
    <Card>
      <div className="flex items-start gap-3">
        <AppIcon />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="font-semibold">{t('mobileApp.offer.title')}</p>
          <p className="mt-0.5 text-xs text-ink-muted">
            {size ? t('mobileApp.offer.android', { size }) : t('mobileApp.offer.androidNoSize')}
          </p>
        </div>
        <CloseButton
          label={t('mobileApp.offer.close')}
          onClick={() => (started ? setStarted(false) : dismissOffer())}
        />
      </div>
      {started ? null : (
        <a
          href={APP_APK_PATH}
          download="Zapravka-Manager.apk"
          className={buttonClasses({ className: 'mt-3 w-full' })}
          onClick={() => {
            setStarted(true)
            dismissOffer()
          }}
        >
          <Download className="size-4" aria-hidden="true" />
          {t('mobileApp.offer.download')}
        </a>
      )}
      {started ? (
        <p
          className="mt-3 flex items-start gap-2 border-t border-line pt-3 text-xs text-ink-muted"
          role="status"
        >
          <Smartphone className="mt-px size-4 shrink-0 text-accent" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            {t('mobileApp.offer.started')}{' '}
            <a
              href={APP_PAGE_PATH}
              onClick={linkClick(navigate, APP_PAGE_PATH)}
              className="font-medium text-accent hover:underline"
            >
              {t('mobileApp.offer.guide')}
            </a>
          </span>
        </p>
      ) : null}
    </Card>
  )
}
