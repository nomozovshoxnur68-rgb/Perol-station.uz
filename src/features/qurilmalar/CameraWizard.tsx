import {
  CircleParking,
  Cctv,
  Code,
  Eye,
  ImageUp,
  KeyRound,
  LoaderCircle,
  LogIn,
  LogOut,
  Fuel,
  Smartphone,
  type LucideIcon,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal, Switch } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { useCameraDevices, useIssueCameraKey, useSaveCamera } from '@/features/ai/queries'
import { WATCH_POSTS, type CameraDevice, type CameraLink } from '@/features/ai/types'
import { QrCode } from '@/features/app-download/QrCode'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { Field } from '@/features/panels/components/Field'
import { usePumps } from '@/features/panels/queries'
import { cn } from '@/lib/cn'
import { isDemoMode } from '@/lib/demo'
import { toAppError } from '@/lib/errors'
import { formatPlate } from '@/lib/format'
import { dataUrlToBlob, toDocumentImage } from '@/lib/image'
import { sendPhoto, type CameraResult } from './cameraClient'
import {
  cameraDraft,
  cameraInput,
  CAMERA_JOBS,
  ipCameraFields,
  phoneCameraUrl,
  uniqueName,
  type CameraDraft,
  type CameraJob,
} from './setup'
import { ChoiceTile, CopyRow, Signal, Stepper } from './SetupParts'

const JOB_ICON: Record<CameraJob, LucideIcon> = {
  entrance: LogIn,
  pumps: Fuel,
  exit: LogOut,
  watch: Eye,
  other: CircleParking,
}
const LINK_ICON: Record<CameraLink, LucideIcon> = { phone: Smartphone, ip: Cctv, api: Code }
/** Tavsiya etilgani birinchi turadi */
const LINK_ORDER: readonly CameraLink[] = ['phone', 'ip', 'api']
const EVERY = [2, 5, 10, 15, 30, 60] as const
/** Kamera ulanishini kutayotganda holat shuncha vaqtda bir so'raladi */
const WAIT_POLL_MS = 4_000

const API_SAMPLE = JSON.stringify(
  { plate: '01A123BC', time: '2026-12-15T10:42:00+05:00', confidence: 97, id: 'evt-77' },
  null,
  2,
)

/** "Surat bilan sinash": raqam o'qiladi, lekin bazaga yozilmaydi */
function PhotoTest({ cameraKey }: { cameraKey: string }) {
  const { t } = useTranslation()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<CameraResult | null>(null)

  async function run(file: File | undefined) {
    if (!file) return
    setBusy(true)
    setResult(null)
    try {
      const image = dataUrlToBlob(await toDocumentImage(file))
      setResult(
        import.meta.env.DEV && isDemoMode()
          ? {
              ok: true,
              camera: null,
              plates: true,
              watchEvery: null,
              plate: '01A123BC',
              confidence: 96,
            }
          : await sendPhoto(cameraKey, image, true),
      )
    } catch {
      setResult({ ok: false, error: 'IMAGE_INVALID' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="qs-test">
      <div>
        <strong>{t('setup.cam.test.title')}</strong>
        <span className="muted sm">{t('setup.cam.test.sub')}</span>
      </div>
      <button
        type="button"
        className="btn btn-sm"
        onClick={() => input.current?.click()}
        disabled={busy}
      >
        {busy ? (
          <LoaderCircle className="animate-spin" aria-hidden="true" />
        ) : (
          <ImageUp aria-hidden="true" />
        )}
        {busy ? t('setup.cam.test.reading') : t('setup.cam.test.pick')}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          void run(event.target.files?.[0])
          event.target.value = ''
        }}
      />
      {result ? (
        <div className={cn('qs-test-result', !result.ok && 'err')} role="status">
          {!result.ok
            ? t(`setup.cam.fail.${result.error}`)
            : result.plate
              ? t('setup.cam.test.found', {
                  plate: formatPlate(result.plate),
                  n: result.confidence ?? 0,
                })
              : t('setup.cam.test.none')}
        </div>
      ) : null}
    </div>
  )
}

/** 3-qadam: tanlangan usul bo'yicha yo'riqnoma va "ulandi" ni jonli kutish */
function ConnectStep({
  cameraId,
  cameraKey,
  link,
  watching,
}: {
  cameraId: string
  cameraKey: string
  link: CameraLink
  watching: boolean
}) {
  const { t } = useTranslation()
  const cameras = useCameraDevices(true, WAIT_POLL_MS)
  const camera = cameras.data?.find((item) => item.id === cameraId)
  // Qayta ulashda eski vaqt turadi — faqat undan keyingi xabar "ulandi" degani
  const [before] = useState(camera?.lastSeenAt ?? null)
  const connected = Boolean(camera?.lastSeenAt && camera.lastSeenAt !== before)
  const origin = window.location.origin
  const url = phoneCameraUrl(origin, cameraKey)

  return (
    <>
      <div className="alert warn">{t('setup.keyOnce')}</div>
      {link === 'phone' ? (
        <>
          <div className="qs-guide">
            <div className="qs-qr">
              <QrCode value={url} label={t('setup.cam.phone.qr')} />
            </div>
            <ol className="qs-todo">
              {([1, 2, 3, 4] as const).map((step) => (
                <li key={step}>
                  <span>{t(`setup.cam.phone.step${step}`)}</span>
                </li>
              ))}
            </ol>
          </div>
          <div className="qs-copies">
            <CopyRow label={t('setup.cam.phone.link')} value={url} />
          </div>
        </>
      ) : link === 'ip' ? (
        <>
          <ol className="qs-todo">
            {([1, 2, 3] as const).map((step) => (
              <li key={step}>
                <span>{t(`setup.cam.ip.step${step}`)}</span>
              </li>
            ))}
          </ol>
          <IpFields origin={origin} cameraKey={cameraKey} />
          <div className="alert info">{t('setup.cam.ip.note')}</div>
        </>
      ) : (
        <>
          <p className="muted">{t('setup.cam.apiSub')}</p>
          <div className="qs-copies">
            <CopyRow label={t('setup.url')} value={`POST ${origin}/api/kamera`} />
            <CopyRow label={t('setup.header')} value={`Authorization: Bearer ${cameraKey}`} />
          </div>
          <div>
            <span className="lbl">{t('setup.sample')}</span>
            <pre className="dk-pre">{API_SAMPLE}</pre>
            <div className="hint">{t('setup.cam.apiImage')}</div>
          </div>
        </>
      )}
      {watching ? null : <PhotoTest cameraKey={cameraKey} />}
      <Signal
        connected={connected}
        waiting={t('setup.cam.waiting')}
        done={t('setup.cam.linked', { name: camera?.name ?? '' })}
      />
    </>
  )
}

function IpFields({ origin, cameraKey }: { origin: string; cameraKey: string }) {
  const { t } = useTranslation()
  const fields = ipCameraFields(origin, cameraKey)
  return (
    <div className="qs-copies">
      {(['host', 'port', 'protocol', 'path'] as const).map((name) => (
        <CopyRow key={name} label={t(`setup.cam.ip.${name}`)} value={fields[name]} />
      ))}
    </div>
  )
}

/**
 * Kamera qo'shish va tahrirlash: 1) vazifasi va nomi, 2) qanday ulanadi, 3) ulash (QR kod,
 * IP kamera sozlamasi yoki dasturchi uchun manzil) va birinchi xabarni jonli kutish.
 */
export function CameraWizard({
  camera,
  reconnect = false,
  onClose,
}: {
  /** null — yangi kamera */
  camera: CameraDevice | null
  /** Faqat ulash: yangi kalit beriladi va 3-qadam ochiladi */
  reconnect?: boolean
  onClose: (id: string | null) => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const isAdmin = useCurrentProfile().role === 'admin'
  const cameras = useCameraDevices()
  const pumps = usePumps()
  const save = useSaveCamera()
  const issue = useIssueCameraKey()
  const [step, setStep] = useState(reconnect ? 2 : 0)
  const [draft, setDraft] = useState<CameraDraft>(() => cameraDraft(camera))
  const [named, setNamed] = useState(camera !== null)
  const [shown, setShown] = useState(false)
  const [savedId, setSavedId] = useState<string | null>(camera?.id ?? null)
  const [key, setKey] = useState<string | null>(null)
  const adding = camera === null
  const busy = save.isPending || issue.isPending

  const pumpList = pumps.data ?? []
  const taken = (cameras.data ?? []).filter((item) => item.id !== savedId).map((item) => item.name)
  const pumpName = pumpList.find((pump) => pump.id === draft.pumpId)?.name
  const suggested = uniqueName(
    draft.job === 'watch'
      ? t('setup.cam.names.watch', { post: t(`team.post.${draft.post}`) })
      : draft.job === 'pumps' && pumpName
        ? t('setup.cam.names.pump', { pump: pumpName })
        : t(`setup.cam.names.${draft.job}`),
    taken,
  )
  // Nomni odam yozmaguncha u tanlangan vazifaga qarab o'zgarib turadi
  const name = named ? draft.name : suggested
  const nameError =
    name.trim() === ''
      ? t('validation.required')
      : taken.some((item) => item.trim().toLowerCase() === name.trim().toLowerCase())
        ? t('setup.nameTaken')
        : null
  const set = (patch: Partial<CameraDraft>) => setDraft((current) => ({ ...current, ...patch }))

  function issueKey(id: string) {
    issue.mutate(id, {
      onSuccess: setKey,
      onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
    })
  }

  function submit() {
    setShown(true)
    if (nameError) {
      setStep(0)
      return
    }
    save.mutate(
      { id: savedId, input: cameraInput({ ...draft, name }, camera) },
      {
        onSuccess: (id) => {
          toast(t('ai.cameras.saved'))
          if (!adding) {
            onClose(id)
            return
          }
          setSavedId(id)
          setStep(2)
          if (isAdmin) issueKey(id)
        },
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      },
    )
  }

  /** Qayta ulash: usul almashgan bo'lsa — avval saqlanadi, keyin yangi kalit beriladi */
  function relink() {
    if (!savedId) return
    if (!camera || camera.link === draft.link) {
      issueKey(savedId)
      return
    }
    save.mutate(
      { id: savedId, input: cameraInput(draft, camera) },
      {
        onSuccess: issueKey,
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      },
    )
  }

  const linkTiles = (
    <div className="qs-tiles one" role="radiogroup" aria-label={t('setup.cam.linkTitle')}>
      {LINK_ORDER.map((link) => (
        <ChoiceTile
          key={link}
          icon={LINK_ICON[link]}
          title={t(`setup.cam.links.${link}`)}
          text={t(`setup.cam.linkText.${link}`)}
          badge={link === 'phone' ? t('setup.recommended') : undefined}
          checked={draft.link === link}
          onSelect={() => set({ link })}
        />
      ))}
    </div>
  )
  const labels = [t('setup.cam.step1'), t('setup.cam.step2'), t('setup.cam.step3')]
  const close = () => onClose(savedId)

  return (
    <Modal
      open
      wide
      onClose={close}
      title={
        reconnect
          ? t('setup.cam.reconnectTitle')
          : adding
            ? t('ai.cameras.add')
            : t('ai.cameras.edit')
      }
      sub={camera ? camera.name : null}
      footer={
        step === 2 ? (
          <button type="button" className="btn btn-primary" onClick={close}>
            {t('setup.finish')}
          </button>
        ) : (
          <>
            <button type="button" className="btn" onClick={step === 0 ? close : () => setStep(0)}>
              {step === 0 ? t('common.cancel') : t('setup.back')}
            </button>
            {step === 0 ? (
              <button
                type="button"
                className={cn('btn', adding && 'btn-primary')}
                onClick={() => {
                  setShown(true)
                  if (!nameError) setStep(1)
                }}
              >
                {t('setup.next')}
              </button>
            ) : null}
            {step === 1 || !adding ? (
              <button type="button" className="btn btn-primary" onClick={submit} disabled={busy}>
                {busy ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
                {adding ? t('setup.saveAndLink') : t('common.save')}
              </button>
            ) : null}
          </>
        )
      }
    >
      {reconnect ? null : (
        <Stepper
          labels={adding ? labels : labels.slice(0, 2)}
          current={step}
          onPick={adding ? undefined : setStep}
        />
      )}
      <div className="qs-body">
        {step === 0 ? (
          <>
            <div>
              <h4 className="qs-h">{t('setup.cam.jobTitle')}</h4>
              <p className="muted sm">{t('setup.cam.jobSub')}</p>
            </div>
            <div className="qs-tiles" role="radiogroup" aria-label={t('setup.cam.jobTitle')}>
              {[...CAMERA_JOBS, ...(draft.job === 'other' ? (['other'] as const) : [])].map(
                (job) => (
                  <ChoiceTile
                    key={job}
                    icon={JOB_ICON[job]}
                    title={t(`setup.cam.jobs.${job}`)}
                    text={t(`setup.cam.jobText.${job}`)}
                    checked={draft.job === job}
                    onSelect={() => set({ job })}
                  />
                ),
              )}
            </div>
            {draft.job === 'pumps' ? (
              <Field label={t('ai.cameras.pump')} hint={t('ai.cameras.pumpHint')}>
                {(id) => (
                  <select
                    id={id}
                    className="field"
                    value={draft.pumpId}
                    onChange={(event) => set({ pumpId: event.target.value })}
                  >
                    <option value="">{t('setup.cam.allPumps')}</option>
                    {pumpList.map((pump) => (
                      <option key={pump.id} value={pump.id}>
                        {pump.name}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            ) : null}
            {draft.job === 'watch' ? (
              <>
                <div className="form-grid">
                  <Field label={t('setup.cam.post')}>
                    {(id) => (
                      <select
                        id={id}
                        className="field"
                        value={draft.post}
                        onChange={(event) =>
                          set({
                            post:
                              WATCH_POSTS.find((post) => post === event.target.value) ?? 'other',
                          })
                        }
                      >
                        {WATCH_POSTS.map((post) => (
                          <option key={post} value={post}>
                            {t(`team.post.${post}`)}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                  <Field label={t('setup.cam.every')}>
                    {(id) => (
                      <select
                        id={id}
                        className="field"
                        value={draft.every}
                        onChange={(event) => set({ every: Number(event.target.value) })}
                      >
                        {[...new Set([...EVERY, draft.every])]
                          .sort((a, b) => a - b)
                          .map((minutes) => (
                            <option key={minutes} value={minutes}>
                              {t('setup.cam.everyN', { n: minutes })}
                            </option>
                          ))}
                      </select>
                    )}
                  </Field>
                </div>
                <div className="alert info">{t('setup.cam.watchNote')}</div>
              </>
            ) : null}
            <Field
              label={t('ai.cameras.name')}
              required
              error={shown || named ? nameError : null}
              hint={t('setup.nameHint')}
            >
              {(id) => (
                <input
                  id={id}
                  className="field"
                  value={name}
                  maxLength={60}
                  aria-invalid={(shown || named) && nameError !== null}
                  onChange={(event) => {
                    setNamed(true)
                    set({ name: event.target.value })
                  }}
                />
              )}
            </Field>
            {adding ? null : (
              <div className="qs-row">
                <span className="lbl">{t('setup.active')}</span>
                <Switch
                  checked={draft.active}
                  onChange={(active) => set({ active })}
                  label={t('setup.active')}
                />
              </div>
            )}
          </>
        ) : step === 1 ? (
          <>
            <div>
              <h4 className="qs-h">{t('setup.cam.linkTitle')}</h4>
              <p className="muted sm">{t('setup.cam.linkSub')}</p>
            </div>
            {linkTiles}
            {draft.link === 'api' ? null : (
              <div className="alert info">{t('setup.cam.aiCost')}</div>
            )}
          </>
        ) : key && savedId ? (
          <ConnectStep
            key={key}
            cameraId={savedId}
            cameraKey={key}
            link={draft.link}
            watching={draft.job === 'watch'}
          />
        ) : !isAdmin ? (
          <div className="qs-empty">
            <KeyRound aria-hidden="true" />
            <strong>{t('setup.cam.savedTitle')}</strong>
            <p className="muted">{t('setup.adminKey')}</p>
          </div>
        ) : (
          <>
            {reconnect ? linkTiles : null}
            {reconnect && camera?.hasKey ? (
              <div className="alert warn">{t('setup.relinkWarn')}</div>
            ) : null}
            <button type="button" className="btn btn-primary" disabled={busy} onClick={relink}>
              {busy ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <KeyRound aria-hidden="true" />
              )}
              {busy ? t('setup.gettingKey') : t('setup.getKey')}
            </button>
          </>
        )}
      </div>
    </Modal>
  )
}
