import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { toDateKey } from '@/lib/dates'
import { isDemoMode } from '@/lib/demo'
import { pingCamera, sendPhoto, type CameraFailure, type CameraResult } from './cameraClient'
import { createMotionGate, FRAME_HEIGHT, FRAME_WIDTH, toFrame } from './motion'

/**
 * Telefon-kamera: videoni o'zi kuzatadi, mashina to'xtaganda bitta surat yuboradi va har 10
 * daqiqada "ishlayapman" deydi. Surat telefonda ham, bazada ham saqlanmaydi.
 */

const TICK_MS = 700
const PING_MS = 10 * 60_000
/** Aloqa uzilgan bo'lsa, tezroq qayta so'raladi */
const RETRY_MS = 30_000
/** Serverga yuboriladigan surat (uzun tomoni): raqam o'qilishi uchun yetadi */
const PHOTO_LONGEST = 1600
/** Kuniga shuncha suratdan keyin avtomatik olish to'xtaydi (AI puli behuda ketmasin) */
export const DAILY_LIMIT = 1000

const COUNT_KEY = 'zapravka.phoneCamera.count'
const ON_KEY = 'zapravka.phoneCamera.on'

/** Brauzer kameraga bog'liq to'siqlar: ruxsat yo'q, kamera yo'q, brauzer qo'llamaydi, uzilib qoldi */
export type PhoneProblem = CameraFailure | 'denied' | 'noCamera' | 'unsupported' | 'ended'

export interface PhoneCamera {
  state: 'idle' | 'starting' | 'running'
  problem: PhoneProblem | null
  name: string | null
  plates: boolean
  watchEvery: number | null
  /** Oxirgi surat natijasi; plate null — raqam ko'rinmadi */
  last: { plate: string | null; at: Date } | null
  shots: number
  sending: boolean
  start: () => void
  stop: () => void
  shoot: () => void
}

const store = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  },
  set(key: string, value: string | null) {
    try {
      if (value === null) localStorage.removeItem(key)
      else localStorage.setItem(key, value)
    } catch {
      // Xotira yopiq (maxfiy oyna) — sahifa ochiq turganda baribir ishlaydi
    }
  },
}

function shotsToday(): number {
  const [day, count] = (store.get(COUNT_KEY) ?? '').split('|')
  return day === toDateKey(new Date()) ? Number(count) || 0 : 0
}

export const wasRunning = () => store.get(ON_KEY) === '1'

const demoReply = (plate: string | null): CameraResult => ({
  ok: true,
  camera: 'Kirish kamerasi',
  plates: true,
  watchEvery: null,
  plate,
  confidence: plate ? 96 : null,
})

const ping = (key: string) =>
  import.meta.env.DEV && isDemoMode() ? Promise.resolve(demoReply(null)) : pingCamera(key)
const send = (key: string, image: Blob) =>
  import.meta.env.DEV && isDemoMode()
    ? Promise.resolve(demoReply('01A123BC'))
    : sendPhoto(key, image)

function mediaProblem(error: unknown): PhoneProblem {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied'
  return name === 'NotFoundError' || name === 'OverconstrainedError' ? 'noCamera' : 'unsupported'
}

/** Videoning hozirgi kadri — JPEG */
function takePhoto(video: HTMLVideoElement): Promise<Blob | null> {
  const scale = Math.min(1, PHOTO_LONGEST / Math.max(video.videoWidth, video.videoHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(video.videoWidth * scale)
  canvas.height = Math.round(video.videoHeight * scale)
  canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
}

export function usePhoneCamera(
  key: string | null,
  videoRef: RefObject<HTMLVideoElement | null>,
): PhoneCamera {
  const [state, setState] = useState<PhoneCamera['state']>('idle')
  const [problem, setProblem] = useState<PhoneProblem | null>(null)
  const [info, setInfo] = useState<{
    name: string | null
    plates: boolean
    watchEvery: number | null
  }>({ name: null, plates: true, watchEvery: null })
  const [last, setLast] = useState<PhoneCamera['last']>(null)
  const [shots, setShots] = useState(shotsToday)
  const [sending, setSending] = useState(false)
  const stream = useRef<MediaStream | null>(null)
  const gate = useRef(createMotionGate())
  const busy = useRef(false)
  const gone = useRef(false)

  const halt = useCallback((reason: PhoneProblem | null) => {
    stream.current?.getTracks().forEach((track) => track.stop())
    stream.current = null
    setState('idle')
    setProblem(reason)
  }, [])

  const stop = useCallback(() => {
    store.set(ON_KEY, null)
    halt(null)
  }, [halt])

  /** Server javobi: kalit o'chirilgan bo'lsa — to'xtaydi (false), tarmoq uzilsa — davom etadi */
  const settle = useCallback(
    (result: CameraResult): boolean => {
      if (result.ok) {
        setProblem(null)
        return true
      }
      if (result.error === 'CAMERA_KEY_INVALID' || result.error === 'CAMERA_INACTIVE') {
        store.set(ON_KEY, null)
        halt(result.error)
        return false
      }
      setProblem(result.error)
      return true
    },
    [halt],
  )

  const checkIn = useCallback(async () => {
    if (!key) return false
    const result = await ping(key)
    if (result.ok) {
      setInfo({ name: result.camera, plates: result.plates, watchEvery: result.watchEvery })
    }
    return settle(result)
  }, [key, settle])

  const shoot = useCallback(async () => {
    const view = videoRef.current
    if (!key || !view || view.videoWidth === 0 || busy.current) return
    busy.current = true
    setSending(true)
    try {
      const image = await takePhoto(view)
      if (!image) return
      const count = shotsToday() + 1
      store.set(COUNT_KEY, `${toDateKey(new Date())}|${count}`)
      setShots(count)
      const result = await send(key, image)
      const at = new Date()
      gate.current.result(result.ok && result.plate !== null, at.getTime())
      if (result.ok) setLast({ plate: result.plate, at })
      settle(result)
    } finally {
      busy.current = false
      setSending(false)
    }
  }, [key, settle, videoRef])

  const start = useCallback(async () => {
    if (!key) return
    setState('starting')
    setProblem(null)
    // Tok o'chib yonganda telefon routerdan oldin yonadi: internet bo'lmasa ham kamera ochiladi
    if (!(await checkIn()) || gone.current) return
    if (!navigator.mediaDevices?.getUserMedia) {
      halt('unsupported')
      return
    }
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      })
      if (gone.current) {
        media.getTracks().forEach((track) => track.stop())
        return
      }
      stream.current = media
      media.getVideoTracks()[0]?.addEventListener('ended', () => halt('ended'))
      if (videoRef.current) {
        videoRef.current.srcObject = media
        await videoRef.current.play().catch(() => undefined)
      }
      gate.current = createMotionGate()
      store.set(ON_KEY, '1')
      setState('running')
    } catch (error) {
      halt(mediaProblem(error))
    }
  }, [checkIn, halt, key, videoRef])

  // Kuzatish: harakat, ish joyini vaqti-vaqti bilan suratga olish va "ishlayapman"
  const running = state === 'running'
  const offline = problem === 'NETWORK'
  const { plates, watchEvery } = info
  useEffect(() => {
    if (!running) return
    const small = document.createElement('canvas')
    small.width = FRAME_WIDTH
    small.height = FRAME_HEIGHT
    const context = small.getContext('2d', { willReadFrequently: true })
    let watchedAt = Number.NEGATIVE_INFINITY
    const timer = window.setInterval(() => {
      const view = videoRef.current
      if (!view || !context || view.videoWidth === 0 || document.hidden) return
      if (shotsToday() >= DAILY_LIMIT) return
      const now = Date.now()
      if (watchEvery !== null && now - watchedAt >= watchEvery * 60_000) {
        watchedAt = now
        void shoot()
        return
      }
      if (!plates) return
      context.drawImage(view, 0, 0, FRAME_WIDTH, FRAME_HEIGHT)
      const { data } = context.getImageData(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
      if (gate.current.step(toFrame(data), now)) void shoot()
    }, TICK_MS)
    return () => window.clearInterval(timer)
  }, [plates, running, shoot, videoRef, watchEvery])

  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => void checkIn(), offline ? RETRY_MS : PING_MS)
    return () => window.clearInterval(timer)
  }, [checkIn, offline, running])

  // Ekran o'chib qolmasin (telefon quvvatda turadi)
  useEffect(() => {
    if (!running || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let closed = false
    const hold = () => {
      if (document.hidden) return
      navigator.wakeLock.request('screen').then(
        (value) => {
          if (closed) void value.release()
          else lock = value
        },
        () => undefined,
      )
    }
    hold()
    document.addEventListener('visibilitychange', hold)
    return () => {
      closed = true
      document.removeEventListener('visibilitychange', hold)
      void lock?.release()
    }
  }, [running])

  useEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
      stream.current?.getTracks().forEach((track) => track.stop())
    }
  }, [])

  return {
    state,
    problem,
    ...info,
    last,
    shots,
    sending,
    start: () => void start(),
    stop,
    shoot: () => void shoot(),
  }
}
