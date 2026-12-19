import { Camera, CircleAlert, CircleCheck, Images, LoaderCircle, ScanLine } from 'lucide-react'
import { useRef, type Dispatch, type SetStateAction } from 'react'
import { useTranslation } from 'react-i18next'
import { Switch } from '@/features/admin/kit'
import { toDateKey, toTashkentInputValue } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { toDocumentImage, toReceiptImage } from '@/lib/image'
import { useNow } from '@/lib/useNow'
import { usePersistentBoolean } from '@/lib/usePersistentBoolean'
import { useAddReceipt, useReadSlip, useTerminalBanks } from './queries'
import { EMPTY_DRAFT, slipDraft, slipProblems, type Slip, type SlipDraft } from './receipts'
import { ScanItem, type ScanEntry } from './ScanItem'
import { usualBank } from './usualBank'
import './receipts.css'

/** Bir yo'la shuncha surat olinadi (AI limiti va telefon xotirasi uchun) */
const MAX_FILES = 20
/** Bir vaqtda ikkita chek o'qiladi */
const WORKERS = 2

/**
 * Chekni suratga olish: bir yoki bir nechta surat → AI o'qiydi → aniq o'qilgani o'zi yoziladi,
 * shubhalisi shu yerda tekshirib saqlanadi. Bir chek ikki marta yozilmaydi (baza ushlaydi).
 */
export function ReceiptScanner({
  items,
  setItems,
  manager,
  onOpen,
  onZReport,
}: {
  /** Navbat sahifada turadi: bo'lim almashsa ham tekshirilmagan cheklar yo'qolmaydi */
  items: readonly ScanEntry[]
  setItems: Dispatch<SetStateAction<ScanEntry[]>>
  /** Ega/admin istalgan o'tgan kunni kirita oladi */
  manager: boolean
  /** Yozilgan chekni ochish: to'lov id va kuni */
  onOpen: (paymentId: string, day: string) => void
  onZReport: () => void
}) {
  const { t } = useTranslation()
  const now = useNow()
  const today = toDateKey(now)
  const banksQuery = useTerminalBanks({ from: today, to: today })
  const banks = banksQuery.data?.banks ?? []
  const read = useReadSlip()
  const add = useAddReceipt()
  const [auto, setAuto] = usePersistentBoolean('zapravka.terminal.autosave', true)
  const cameraRef = useRef<HTMLInputElement>(null)
  const filesRef = useRef<HTMLInputElement>(null)

  const patch = (key: string, next: Partial<ScanEntry>) =>
    setItems((current) => current.map((item) => (item.key === key ? { ...item, ...next } : item)))
  const remove = (key: string) => setItems((current) => current.filter((item) => item.key !== key))

  async function save(
    key: string,
    draft: SlipDraft,
    slip: Slip | null,
    image: string,
    force = false,
  ) {
    patch(key, { status: 'saving', error: null })
    try {
      const result = await add.mutateAsync({ draft, slip, image, force })
      patch(key, { status: 'done', draft, result })
    } catch (error) {
      patch(key, { status: 'review', result: null, error: toAppError(error).code })
    }
  }

  async function scan(key: string, file: File) {
    try {
      const image = await toReceiptImage(file)
      patch(key, { image })
      const result = await read(await toDocumentImage(file))
      const at = new Date()
      if (!result.ok) {
        // AI o'qiy olmadi: surat bor, raqamlarni odam yozadi
        const draft = { ...EMPTY_DRAFT, at: toTashkentInputValue(at), bankId: usualBank() }
        patch(key, { status: 'review', readError: result.error, draft })
        return
      }
      const slip = result.data
      const draft = slipDraft(slip, banks, at, usualBank())
      const problems = slipProblems(slip, banks, at, manager)
      patch(key, { slip, draft, problems, status: 'review' })
      if (auto && problems.length === 0) await save(key, draft, slip, image)
    } catch (error) {
      patch(key, { status: 'failed', error: toAppError(error).code })
    }
  }

  async function start(list: FileList | null) {
    const queue = [...(list ?? [])]
      .slice(0, MAX_FILES)
      .map((file) => ({ key: crypto.randomUUID(), file }))
    const fresh = queue.map(({ key }): ScanEntry => ({
      key,
      status: 'reading',
      image: null,
      slip: null,
      draft: EMPTY_DRAFT,
      problems: [],
      readError: null,
      error: null,
      result: null,
    }))
    setItems((current) => [...fresh, ...current])
    const worker = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) await scan(next.key, next.file)
    }
    await Promise.all(Array.from({ length: WORKERS }, worker))
  }

  const count = (test: (item: ScanEntry) => boolean) => items.filter(test).length
  const busy = count((item) => item.status === 'reading' || item.status === 'saving')
  const waiting = count((item) => item.status === 'review')
  const saved = count((item) => item.status === 'done' && item.result?.status !== 'duplicate')

  return (
    <section className="card rs" aria-label={t('cheques.scan.title')}>
      <div className="section-head">
        <div>
          <h2 className="section-title">
            <ScanLine aria-hidden="true" />
            {t('cheques.scan.title')}
          </h2>
          <div className="muted sm">{t('cheques.scan.sub')}</div>
        </div>
      </div>
      <div className="rs-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={banksQuery.isPending}
          onClick={() => cameraRef.current?.click()}
        >
          <Camera aria-hidden="true" />
          {t('cheques.scan.camera')}
        </button>
        <button
          type="button"
          className="btn"
          disabled={banksQuery.isPending}
          onClick={() => filesRef.current?.click()}
        >
          <Images aria-hidden="true" />
          {t('cheques.scan.files')}
        </button>
      </div>
      <div className="rs-auto">
        <Switch checked={auto} onChange={setAuto} label={t('cheques.scan.auto')} />
        <div>
          <div>{t('cheques.scan.auto')}</div>
          <div className="muted sm">{t('cheques.scan.autoSub')}</div>
        </div>
      </div>
      {/* Kamera: telefonda orqa kamera darhol ochiladi; kompyuterda fayl oynasi */}
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(event) => {
          void start(event.target.files)
          event.target.value = ''
        }}
      />
      <input
        ref={filesRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        data-testid="slip-files"
        onChange={(event) => {
          void start(event.target.files)
          event.target.value = ''
        }}
      />

      {items.length > 0 ? (
        <>
          <div className="rs-state" role="status">
            {busy > 0 ? (
              <span>
                <LoaderCircle className="animate-spin" aria-hidden="true" />
                {t('cheques.scan.busy', { n: busy })}
              </span>
            ) : null}
            {saved > 0 ? (
              <span className="ok">
                <CircleCheck aria-hidden="true" />
                {t('cheques.scan.savedN', { n: saved })}
              </span>
            ) : null}
            {waiting > 0 ? (
              <span className="warn">
                <CircleAlert aria-hidden="true" />
                {t('cheques.scan.waitingN', { n: waiting })}
              </span>
            ) : null}
            {busy === 0 && items.length > waiting ? (
              <button
                type="button"
                className="link-btn"
                onClick={() =>
                  setItems((current) => current.filter((item) => item.status === 'review'))
                }
              >
                {t('cheques.scan.clear')}
              </button>
            ) : null}
          </div>
          <ul className="rs-list">
            {items.map((item) => (
              <ScanItem
                key={item.key}
                item={item}
                banks={banks}
                now={now}
                manager={manager}
                onChange={(draft) => patch(item.key, { draft, error: null })}
                onSave={(force) => {
                  if (item.image) void save(item.key, item.draft, item.slip, item.image, force)
                }}
                onRemove={() => remove(item.key)}
                onOpen={onOpen}
                onZReport={onZReport}
              />
            ))}
          </ul>
        </>
      ) : null}
    </section>
  )
}
