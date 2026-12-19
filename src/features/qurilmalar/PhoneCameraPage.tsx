import { Camera, CircleAlert, LoaderCircle, Moon, QrCode, Square, Video } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router'
import { Logo } from '@/components/brand/Logo'
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { formatTime } from '@/lib/dates'
import { formatPlate } from '@/lib/format'
import { KEY_PATTERN } from './cameraClient'
import { PHONE_CAMERA_PATH } from './setup'
import { DAILY_LIMIT, usePhoneCamera, wasRunning } from './usePhoneCamera'

const STORAGE_KEY = 'zapravka.phoneCamera'

function savedKey(): string | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    return value && KEY_PATTERN.test(value) ? value : null
  } catch {
    return null
  }
}

function saveKey(value: string | null) {
  try {
    if (value) localStorage.setItem(STORAGE_KEY, value)
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Maxfiy oyna: kalit faqat shu sahifa ochiq turganda ishlaydi
  }
}

/**
 * Eski telefon — tayyor kamera (/kamera-telefon). Admin panelda chiqqan QR kod shu sahifani kalit
 * bilan ochadi; akkauntga kirish shart emas. Kalit "#" dan keyin keladi (serverga yuborilmaydi)
 * va darhol manzildan olib tashlanadi.
 */
export function PhoneCameraPage() {
  const { t } = useTranslation()
  const { hash } = useLocation()
  const navigate = useNavigate()
  const fresh = KEY_PATTERN.test(hash.slice(1)) ? hash.slice(1) : null
  const [key, setKey] = useState<string | null>(() => fresh ?? savedKey())
  if (fresh && fresh !== key) setKey(fresh)

  useEffect(() => {
    if (!fresh) return
    saveKey(fresh)
    void navigate(PHONE_CAMERA_PATH, { replace: true })
  }, [fresh, navigate])

  useEffect(() => {
    const previous = document.title
    document.title = `${t('setup.phone.title')} · Zapravka Manager`
    return () => {
      document.title = previous
    }
  }, [t])

  return (
    <div className="flex min-h-dvh flex-col bg-app text-ink">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <Logo size="sm" />
          <LanguageSwitcher />
        </div>
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-5">
        {key ? (
          <Live
            key={key}
            cameraKey={key}
            onForget={() => {
              saveKey(null)
              setKey(null)
            }}
          />
        ) : (
          <section className="grid justify-items-center gap-3 py-12 text-center">
            <span className="grid size-16 place-items-center rounded-2xl border border-line bg-card text-accent">
              <QrCode className="size-8" aria-hidden="true" />
            </span>
            <h1 className="text-xl font-bold">{t('setup.phone.noKeyTitle')}</h1>
            <p className="max-w-md leading-relaxed text-ink-muted">{t('setup.phone.noKeyBody')}</p>
          </section>
        )}
      </main>
    </div>
  )
}

function Live({ cameraKey, onForget }: { cameraKey: string; onForget: () => void }) {
  const { t } = useTranslation()
  const video = useRef<HTMLVideoElement>(null)
  const camera = usePhoneCamera(cameraKey, video)
  const [dark, setDark] = useState(false)
  const running = camera.state === 'running'
  const lost = camera.problem === 'CAMERA_KEY_INVALID'

  // Sahifa qayta yuklansa (tok o'chib yonsa), kamera o'zi davom etadi
  const { start } = camera
  const resumed = useRef(false)
  useEffect(() => {
    if (resumed.current || !wasRunning()) return
    resumed.current = true
    start()
  }, [start])

  return (
    <section className="grid gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="min-w-0 truncate text-xl font-bold">
          {camera.name ?? t('setup.phone.title')}
        </h1>
        <span
          role="status"
          className={cn(
            'inline-flex shrink-0 items-center gap-2 rounded-full border px-3 py-1 text-sm font-semibold',
            running
              ? 'border-success/30 bg-success/10 text-success-ink'
              : 'border-line text-ink-muted',
          )}
        >
          <span
            className={cn('size-2 rounded-full', running ? 'bg-success' : 'bg-ink-muted')}
            aria-hidden="true"
          />
          {running ? t('setup.phone.on') : t('setup.phone.off')}
        </span>
      </div>

      <div className="relative grid aspect-video place-items-center overflow-hidden rounded-xl border border-line bg-black">
        <video
          ref={video}
          muted
          playsInline
          aria-label={t('setup.phone.view')}
          className={cn('size-full object-contain', !running && 'invisible')}
        />
        {running ? null : <Video className="absolute size-12 text-white/50" aria-hidden="true" />}
        {camera.sending ? (
          <span className="absolute top-3 right-3 inline-flex items-center gap-2 rounded-md bg-black/70 px-2.5 py-1 text-xs font-medium text-white">
            <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
            {t('setup.phone.reading')}
          </span>
        ) : null}
      </div>

      {camera.problem ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/5 px-3.5 py-3 text-sm text-danger-ink"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{t(`setup.phone.problem.${camera.problem}`)}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2.5">
        {running ? (
          <>
            <Button variant="secondary" onClick={camera.shoot} disabled={camera.sending}>
              <Camera className="size-4" aria-hidden="true" />
              {t('setup.phone.shoot')}
            </Button>
            <Button variant="secondary" onClick={camera.stop}>
              <Square className="size-4" aria-hidden="true" />
              {t('setup.phone.stop')}
            </Button>
            <Button variant="secondary" className="col-span-2" onClick={() => setDark(true)}>
              <Moon className="size-4" aria-hidden="true" />
              {t('setup.phone.dim')}
            </Button>
          </>
        ) : lost ? (
          <Button className="col-span-2" onClick={onForget}>
            <QrCode className="size-4" aria-hidden="true" />
            {t('setup.phone.forget')}
          </Button>
        ) : (
          <Button
            className="col-span-2"
            onClick={camera.start}
            disabled={camera.state === 'starting'}
          >
            {camera.state === 'starting' ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Video className="size-4" aria-hidden="true" />
            )}
            {t('setup.phone.start')}
          </Button>
        )}
      </div>

      {running ? (
        <dl className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-line bg-card p-3.5">
            <dt className="text-xs text-ink-muted">{t('setup.phone.last')}</dt>
            <dd className="mt-1 text-lg font-bold tabular-nums">
              {camera.last
                ? camera.last.plate
                  ? formatPlate(camera.last.plate)
                  : t('setup.phone.noPlate')
                : '—'}
            </dd>
            {camera.last ? (
              <dd className="text-xs text-ink-muted tabular-nums">{formatTime(camera.last.at)}</dd>
            ) : null}
          </div>
          <div className="rounded-xl border border-line bg-card p-3.5">
            <dt className="text-xs text-ink-muted">{t('setup.phone.shots')}</dt>
            <dd className="mt-1 text-lg font-bold tabular-nums">{camera.shots}</dd>
            {camera.shots >= DAILY_LIMIT ? (
              <dd className="text-xs text-danger-ink">{t('setup.phone.limit')}</dd>
            ) : null}
          </div>
        </dl>
      ) : null}

      <ul className="grid list-disc gap-1.5 pl-5 text-sm leading-relaxed text-ink-muted">
        {running ? (
          <>
            <li>
              {camera.plates
                ? t('setup.phone.tipAuto')
                : t('setup.phone.tipWatch', { n: camera.watchEvery ?? 5 })}
            </li>
            <li>{t('setup.phone.tipOpen')}</li>
          </>
        ) : (
          <>
            <li>{t('setup.phone.tipPlace')}</li>
            <li>{t('setup.phone.tipPower')}</li>
            <li>{t('setup.phone.tipAllow')}</li>
          </>
        )}
      </ul>

      {dark && running ? (
        <button
          type="button"
          className="fixed inset-0 z-50 grid place-items-center bg-black text-sm text-white/40"
          onClick={() => setDark(false)}
        >
          {t('setup.phone.dimmed')}
        </button>
      ) : null}
    </section>
  )
}
