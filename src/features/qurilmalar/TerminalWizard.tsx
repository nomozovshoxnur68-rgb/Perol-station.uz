import {
  CircleCheck,
  Code,
  FileSpreadsheet,
  KeyRound,
  LoaderCircle,
  Plus,
  QrCode as QrIcon,
  ReceiptText,
  Sparkles,
  type LucideIcon,
} from 'lucide-react'
import { useRef, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Modal, Switch } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { Field } from '@/features/panels/components/Field'
import { KIND_COLOR } from '@/features/panels/kindColors'
import { INTAKES, type Intake, type TerminalSource } from '@/features/panels/terminal/api'
import { BANK_COLORS, type BankColor } from '@/features/panels/terminal/banks'
import { ImportModal } from '@/features/panels/terminal/ImportModal'
import {
  useIssueTerminalKey,
  useReadSlip,
  useSaveBank,
  useSaveTerminalSource,
  useTerminalBanks,
  useTerminalSources,
} from '@/features/panels/terminal/queries'
import { TERMINAL_KINDS, type TerminalKind } from '@/features/panels/types'
import { cn } from '@/lib/cn'
import { toDateKey } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { toDocumentImage } from '@/lib/image'
import { cleanTerminalNo, isQrKind, QR_KINDS, terminalNoValid, uniqueName } from './setup'
import { BankMark, ChoiceTile, CopyRow, Signal, Stepper } from './SetupParts'

const INTAKE_ICON: Record<Intake, LucideIcon> = {
  cheque: ReceiptText,
  statement: FileSpreadsheet,
  api: Code,
}
/** Terminal ulanishini kutayotganda holat shuncha vaqtda bir so'raladi */
const WAIT_POLL_MS = 4_000

const API_SAMPLE = JSON.stringify(
  {
    id: 'RRN412233',
    amount: 150000,
    time: '2026-12-15T10:42:00+05:00',
    kind: 'uzcard',
    type: 'payment',
    card: '8600 **** **** 1234',
  },
  null,
  2,
)

/** Karta turlari: bir nechtasini yoki (single) bittasini tanlash */
function KindChips({
  label,
  kinds,
  isOn,
  onPick,
  single = false,
}: {
  label: string
  kinds: readonly TerminalKind[]
  isOn: (kind: TerminalKind) => boolean
  onPick: (kind: TerminalKind) => void
  single?: boolean
}) {
  const { t } = useTranslation()
  return (
    <div className="qs-chips" role={single ? 'radiogroup' : 'group'} aria-label={label}>
      {kinds.map((kind) => (
        <button
          key={kind}
          type="button"
          className={cn('qs-chip', isOn(kind) && 'on')}
          style={{ '--k': KIND_COLOR[kind] } as CSSProperties}
          {...(single
            ? { role: 'radio', 'aria-checked': isOn(kind) }
            : { 'aria-pressed': isOn(kind) })}
          onClick={() => onPick(kind)}
        >
          <i aria-hidden="true" />
          {t(`panels.kinds.${kind}`)}
        </button>
      ))}
    </div>
  )
}

/** Yangi bank: faqat eng kerakli maydonlar (komissiyasi keyin Terminal → Banklarda yoziladi) */
function NewBank({
  onSaved,
  onCancel,
}: {
  onSaved: (id: string, bank: { name: string; kinds: TerminalKind[] }) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const save = useSaveBank()
  const [name, setName] = useState('')
  const [color, setColor] = useState<BankColor>('blue')
  const [kinds, setKinds] = useState<TerminalKind[]>(['uzcard', 'humo'])
  const [shown, setShown] = useState(false)
  const nameError = name.trim().length < 2 ? t('banks.form.nameError') : null

  function submit() {
    setShown(true)
    if (nameError || kinds.length === 0) return
    const input = {
      name: name.trim(),
      shortName: null,
      color,
      kinds: TERMINAL_KINDS.filter((kind) => kinds.includes(kind)),
      rates: {},
      arrivalDays: 1,
      note: null,
      isActive: true,
    }
    save.mutate(
      { id: null, input },
      {
        onSuccess: (id) => {
          toast(t('banks.form.saved'))
          onSaved(id, input)
        },
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      },
    )
  }

  return (
    <div className="card qs-card">
      <h4 className="qs-h">{t('setup.term.newBank')}</h4>
      <Field label={t('banks.form.name')} required error={shown ? nameError : null}>
        {(id) => (
          <input
            id={id}
            className="field"
            value={name}
            maxLength={60}
            placeholder={t('setup.term.bankPlaceholder')}
            onChange={(event) => setName(event.target.value)}
          />
        )}
      </Field>
      <div>
        <span className="lbl">{t('setup.term.bankKinds')}</span>
        <KindChips
          label={t('setup.term.bankKinds')}
          kinds={TERMINAL_KINDS}
          isOn={(kind) => kinds.includes(kind)}
          onPick={(kind) =>
            setKinds((current) =>
              current.includes(kind) ? current.filter((item) => item !== kind) : [...current, kind],
            )
          }
        />
        {shown && kinds.length === 0 ? (
          <div className="err">{t('banks.form.kindsError')}</div>
        ) : null}
      </div>
      <div>
        <span className="lbl">{t('banks.form.color')}</span>
        <div className="qs-chips qs-colors" role="radiogroup" aria-label={t('banks.form.color')}>
          {BANK_COLORS.map((item, index) => (
            <button
              key={item}
              type="button"
              role="radio"
              aria-checked={color === item}
              aria-label={`${t('banks.form.color')} ${index + 1}`}
              className={cn('qs-chip', color === item && 'on')}
              style={{ '--k': `var(--bk-${item})` } as CSSProperties}
              onClick={() => setColor(item)}
            >
              <i aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>
      <div className="btn-row">
        <button
          type="button"
          className="btn btn-primary"
          onClick={submit}
          disabled={save.isPending}
        >
          {t('setup.term.saveBank')}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </div>
  )
}

/** Kalit olingach: manzil, kalit, namuna va birinchi to'lovni jonli kutish */
function ApiGuide({ sourceId, sourceKey }: { sourceId: string; sourceKey: string }) {
  const { t } = useTranslation()
  const sources = useTerminalSources(true, WAIT_POLL_MS)
  const source = sources.data?.find((item) => item.id === sourceId)
  // Qayta ulashda eski vaqt turadi — faqat undan keyingi to'lov "ulandi" degani
  const [before] = useState(source?.lastSeenAt ?? null)
  const connected = Boolean(source?.lastSeenAt && source.lastSeenAt !== before)
  return (
    <>
      <div className="alert warn">{t('setup.keyOnce')}</div>
      <p className="muted">{t('setup.term.apiSub')}</p>
      <div className="qs-copies">
        <CopyRow label={t('setup.url')} value={`POST ${window.location.origin}/api/terminal`} />
        <CopyRow label={t('setup.header')} value={`Authorization: Bearer ${sourceKey}`} />
      </div>
      <div>
        <span className="lbl">{t('setup.sample')}</span>
        <pre className="dk-pre">{API_SAMPLE}</pre>
        <div className="hint">{t('panels.terminal.connect.fields')}</div>
      </div>
      <Signal
        connected={connected}
        waiting={t('setup.term.waiting')}
        done={t('setup.term.linked', { name: source?.name ?? '' })}
      />
    </>
  )
}

/** Terminal raqami chekning qayerida yozilgani (chizilgan namuna) */
function WhereIsNumber() {
  const { t } = useTranslation()
  return (
    <div className="qs-slip-help">
      <div className="qs-slip" aria-hidden="true">
        <span>
          <b>UZCARD</b>
        </span>
        <span className="hit">
          TERMINAL <b>92001234</b>
        </span>
        <span>
          CHEK <b>000412</b>
        </span>
        <span>
          RRN <b>653011000000</b>
        </span>
        <span>
          SUMMA <b>150 000</b>
        </span>
      </div>
      <p className="muted sm">{t('setup.term.noWhere')}</p>
    </div>
  )
}

/**
 * Terminal qo'shish va tahrirlash: 1) bank (yoki QR to'lov), 2) nomi, raqami va karta turi,
 * 3) puli tizimga qanday tushadi. Chek surati tashlansa, bank va raqamni AI o'zi to'ldiradi.
 */
export function TerminalWizard({
  source,
  reconnect = false,
  onClose,
}: {
  /** null — yangi terminal */
  source: TerminalSource | null
  /** Faqat ulash: yangi kalit beriladi */
  reconnect?: boolean
  onClose: (id: string | null) => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const isAdmin = useCurrentProfile().role === 'admin'
  const [today] = useState(() => toDateKey(new Date()))
  const banksQuery = useTerminalBanks({ from: today, to: today })
  const sources = useTerminalSources()
  const read = useReadSlip()
  const save = useSaveTerminalSource()
  const issue = useIssueTerminalKey()
  const slipInput = useRef<HTMLInputElement>(null)
  const adding = source === null

  const [step, setStep] = useState(reconnect ? 3 : 0)
  const [bankId, setBankId] = useState(source?.bankId ?? null)
  const [kind, setKind] = useState<TerminalKind>(source?.defaultKind ?? 'uzcard')
  const [name, setName] = useState(source?.name ?? '')
  const [named, setNamed] = useState(source !== null)
  const [terminalNo, setTerminalNo] = useState(source?.terminalNo ?? '')
  const [intake, setIntake] = useState<Intake>(source?.intake ?? 'cheque')
  const [active, setActive] = useState(source?.isActive ?? true)
  const [newBank, setNewBank] = useState(false)
  const [reading, setReading] = useState(false)
  const [filled, setFilled] = useState<{ text: string; bad: boolean } | null>(null)
  const [shown, setShown] = useState(false)
  const [savedId, setSavedId] = useState<string | null>(source?.id ?? null)
  const [key, setKey] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const busy = save.isPending || issue.isPending

  const banks = (banksQuery.data?.banks ?? []).filter((item) => item.isActive || item.id === bankId)
  const bank = banks.find((item) => item.id === bankId) ?? null
  // Click/Payme/Uzum biror bankka yozilgan bo'lsa — o'sha bank tanlanadi, alohida ko'rsatilmaydi
  const qrKinds = QR_KINDS.filter(
    (item) =>
      (bankId === null && kind === item) || !banks.some((entry) => entry.kinds.includes(item)),
  )
  const others = (sources.data ?? []).filter((item) => item.id !== savedId)
  const suggested = uniqueName(
    bank ? t('setup.term.autoName', { bank: bank.name }) : t(`panels.kinds.${kind}`),
    others.map((item) => item.name),
  )
  const finalName = named ? name : suggested
  const nameError =
    finalName.trim() === ''
      ? t('validation.required')
      : others.some((item) => item.name.trim().toLowerCase() === finalName.trim().toLowerCase())
        ? t('setup.nameTaken')
        : null
  const twin = terminalNo ? others.find((item) => item.terminalNo === terminalNo) : undefined
  const noError = !terminalNoValid(terminalNo)
    ? t('setup.term.noShort')
    : twin
      ? t('setup.term.noTaken', { name: twin.name })
      : null
  // Eski manbada bank yozilmagan bo'lishi mumkin — tahrirlashga to'sqinlik qilmaydi
  const bankError =
    bankId !== null || isQrKind(kind) || source?.bankId === null ? null : t('setup.term.pickBank')

  function pickBank(id: string, kinds: readonly TerminalKind[]) {
    setBankId(id)
    if (!kinds.includes(kind)) setKind(kinds[0] ?? 'uzcard')
  }

  /** Chekni AI o'qiydi: bank, terminal raqami va karta turi o'zi to'ladi */
  async function fromSlip(file: File | undefined) {
    if (!file) return
    setReading(true)
    setFilled(null)
    try {
      const result = await read(await toDocumentImage(file))
      if (!result.ok) {
        setFilled({ text: t(`aiTask.${result.error}`), bad: true })
        return
      }
      const slip = result.data
      const found = banks.find((item) => item.id === slip.bankId)
      const qr = slip.kind !== null && isQrKind(slip.kind)
      const number = cleanTerminalNo(slip.terminalNo ?? '')
      if (number) setTerminalNo(number)
      if (found) {
        setBankId(found.id)
        setKind(
          slip.kind && found.kinds.includes(slip.kind) ? slip.kind : (found.kinds[0] ?? 'uzcard'),
        )
      } else if (qr && slip.kind) {
        setBankId(null)
        setKind(slip.kind)
      }
      const parts = [
        found?.name,
        number ? `№ ${number}` : null,
        slip.kind ? t(`panels.kinds.${slip.kind}`) : null,
      ].filter(Boolean)
      if (parts.length === 0) {
        setFilled({ text: t('setup.term.slipNothing'), bad: true })
        return
      }
      const known = found !== undefined || qr
      const tail = known ? t('setup.term.slipCheck') : t('setup.term.slipNoBank')
      setFilled({ text: `${t('setup.term.slipFound')} ${parts.join(', ')}. ${tail}`, bad: false })
      if (known) setStep(1)
    } catch (error) {
      setFilled({ text: t(`errors.${toAppError(error).code}`), bad: true })
    } finally {
      setReading(false)
    }
  }

  function issueKey(id: string) {
    issue.mutate(id, {
      onSuccess: setKey,
      onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
    })
  }

  function next() {
    const blocked = step === 0 ? bankError : (nameError ?? noError)
    setShown(blocked !== null)
    if (blocked === null) setStep(step + 1)
  }

  function submit() {
    if (bankError || nameError || noError) {
      setShown(true)
      setStep(bankError ? 0 : 1)
      return
    }
    save.mutate(
      {
        id: savedId,
        input: {
          name: finalName.trim(),
          defaultKind: kind,
          bankId,
          terminalNo: terminalNo || null,
          intake,
          isActive: active,
        },
      },
      {
        onSuccess: (id) => {
          toast(t('setup.term.saved'))
          if (!adding) {
            onClose(id)
            return
          }
          // Nom endi band (o'zi saqlandi) — tayyor ekranda o'zgarib ketmasin
          setName(finalName.trim())
          setNamed(true)
          setSavedId(id)
          setStep(3)
          if (intake === 'api' && isAdmin) issueKey(id)
        },
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      },
    )
  }

  const close = () => onClose(savedId)
  const notice = filled ? (
    <div className={cn('alert', filled.bad ? 'warn' : 'info')} role="status">
      {filled.text}
    </div>
  ) : null

  if (importing) return <ImportModal open onClose={close} />

  return (
    <Modal
      open
      wide
      onClose={close}
      title={t(
        reconnect ? 'setup.term.reconnectTitle' : adding ? 'setup.term.add' : 'setup.term.edit',
      )}
      sub={source ? source.name : null}
      footer={
        step === 3 ? (
          <button type="button" className="btn btn-primary" onClick={close}>
            {t('setup.finish')}
          </button>
        ) : (
          <>
            <button
              type="button"
              className="btn"
              onClick={step === 0 ? close : () => setStep(step - 1)}
            >
              {step === 0 ? t('common.cancel') : t('setup.back')}
            </button>
            {step < 2 ? (
              <button type="button" className={cn('btn', adding && 'btn-primary')} onClick={next}>
                {t('setup.next')}
              </button>
            ) : null}
            {step === 2 || !adding ? (
              <button type="button" className="btn btn-primary" onClick={submit} disabled={busy}>
                {busy ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
                {adding && intake === 'api' ? t('setup.saveAndLink') : t('common.save')}
              </button>
            ) : null}
          </>
        )
      }
    >
      {reconnect ? null : (
        <Stepper
          labels={[t('setup.term.step1'), t('setup.term.step2'), t('setup.term.step3')]}
          current={step}
          onPick={adding ? undefined : setStep}
        />
      )}
      <div className="qs-body">
        {step === 0 ? (
          <>
            <div className="qs-test">
              <div>
                <strong>{t('setup.term.slipTitle')}</strong>
                <span className="muted sm">{t('setup.term.slipSub')}</span>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                disabled={reading || banksQuery.isPending}
                onClick={() => slipInput.current?.click()}
              >
                {reading ? (
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles aria-hidden="true" />
                )}
                {reading ? t('setup.term.slipReading') : t('setup.term.slipPick')}
              </button>
              <input
                ref={slipInput}
                type="file"
                accept="image/*"
                hidden
                data-testid="terminal-slip"
                onChange={(event) => {
                  void fromSlip(event.target.files?.[0])
                  event.target.value = ''
                }}
              />
            </div>
            {notice}
            <div>
              <h4 className="qs-h">{t('setup.term.bankTitle')}</h4>
              <p className="muted sm">{t('setup.term.bankSub')}</p>
            </div>
            {banksQuery.isError ? (
              <div className="alert">{t(`errors.${toAppError(banksQuery.error).code}`)}</div>
            ) : null}
            <div className="qs-tiles" role="radiogroup" aria-label={t('setup.term.bankTitle')}>
              {banks.map((item) => (
                <ChoiceTile
                  key={item.id}
                  mark={<BankMark bank={item} />}
                  title={item.name}
                  text={item.kinds.map((entry) => t(`panels.kinds.${entry}`)).join(', ')}
                  checked={bankId === item.id}
                  onSelect={() => pickBank(item.id, item.kinds)}
                />
              ))}
              {qrKinds.map((item) => (
                <ChoiceTile
                  key={item}
                  icon={QrIcon}
                  title={t(`panels.kinds.${item}`)}
                  text={t('setup.term.qrText')}
                  checked={bankId === null && kind === item}
                  onSelect={() => {
                    setBankId(null)
                    setKind(item)
                  }}
                />
              ))}
            </div>
            {shown && bankError ? (
              <div className="err" role="alert">
                {bankError}
              </div>
            ) : null}
            {newBank ? (
              <NewBank
                onSaved={(id, saved) => {
                  pickBank(id, saved.kinds)
                  setNewBank(false)
                }}
                onCancel={() => setNewBank(false)}
              />
            ) : isAdmin ? (
              <div className="btn-row">
                <button type="button" className="btn" onClick={() => setNewBank(true)}>
                  <Plus aria-hidden="true" />
                  {t('setup.term.newBank')}
                </button>
              </div>
            ) : null}
          </>
        ) : step === 1 ? (
          <>
            {notice}
            <div className="form-grid">
              <Field
                label={t('setup.term.name')}
                required
                error={shown || named ? nameError : null}
                hint={t('setup.nameHint')}
              >
                {(id) => (
                  <input
                    id={id}
                    className="field"
                    value={finalName}
                    maxLength={60}
                    onChange={(event) => {
                      setNamed(true)
                      setName(event.target.value)
                    }}
                  />
                )}
              </Field>
              <Field
                label={t('setup.term.no')}
                error={shown || twin ? noError : null}
                hint={t('setup.term.noHint')}
              >
                {(id) => (
                  <input
                    id={id}
                    className="field num"
                    value={terminalNo}
                    autoComplete="off"
                    placeholder="92001234"
                    onChange={(event) => setTerminalNo(cleanTerminalNo(event.target.value))}
                  />
                )}
              </Field>
            </div>
            <WhereIsNumber />
            {bank && bank.kinds.length > 1 ? (
              <div>
                <span className="lbl">{t('setup.term.mainKind')}</span>
                <KindChips
                  single
                  label={t('setup.term.mainKind')}
                  kinds={bank.kinds}
                  isOn={(item) => kind === item}
                  onPick={setKind}
                />
                <div className="hint">{t('setup.term.mainKindHint')}</div>
              </div>
            ) : null}
            {adding ? null : (
              <div className="qs-row">
                <span className="lbl">{t('setup.active')}</span>
                <Switch checked={active} onChange={setActive} label={t('setup.active')} />
              </div>
            )}
          </>
        ) : step === 2 ? (
          <>
            <div>
              <h4 className="qs-h">{t('setup.term.intakeTitle')}</h4>
              <p className="muted sm">{t('setup.term.intakeSub')}</p>
            </div>
            <div
              className="qs-tiles one"
              role="radiogroup"
              aria-label={t('setup.term.intakeTitle')}
            >
              {INTAKES.map((item) => (
                <ChoiceTile
                  key={item}
                  icon={INTAKE_ICON[item]}
                  title={t(`setup.term.intakes.${item}`)}
                  text={t(`setup.term.intakeText.${item}`)}
                  badge={item === 'cheque' ? t('setup.recommended') : undefined}
                  checked={intake === item}
                  onSelect={() => setIntake(item)}
                />
              ))}
            </div>
          </>
        ) : intake !== 'api' ? (
          <div className="qs-done">
            <CircleCheck aria-hidden="true" />
            <strong>{t('setup.term.ready', { name: finalName })}</strong>
            <p className="muted">{t(`setup.term.after.${intake}`)}</p>
            {intake === 'cheque' ? (
              <Link className="btn" to="/terminal">
                <ReceiptText aria-hidden="true" />
                {t('setup.term.openCheques')}
              </Link>
            ) : (
              <button type="button" className="btn" onClick={() => setImporting(true)}>
                <FileSpreadsheet aria-hidden="true" />
                {t('panels.terminal.import.button')}
              </button>
            )}
          </div>
        ) : key && savedId ? (
          <ApiGuide key={key} sourceId={savedId} sourceKey={key} />
        ) : (
          <>
            {source?.hasKey ? (
              <div className="alert warn">{t('setup.relinkWarn')}</div>
            ) : (
              <p className="muted">{t('setup.term.apiSub')}</p>
            )}
            <div className="btn-row">
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || !savedId}
                onClick={() => savedId && issueKey(savedId)}
              >
                {busy ? (
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                ) : (
                  <KeyRound aria-hidden="true" />
                )}
                {busy ? t('setup.gettingKey') : t('setup.getKey')}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}
