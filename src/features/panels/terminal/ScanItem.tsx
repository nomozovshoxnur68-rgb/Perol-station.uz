import {
  CircleAlert,
  CircleCheck,
  Copy,
  LoaderCircle,
  Paperclip,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Switch } from '@/features/admin/kit'
import { useLanguage } from '@/i18n/useLanguage'
import type { AiTaskError } from '@/lib/ai-task'
import { cn } from '@/lib/cn'
import { formatDateTime, toDateKey, toTashkentInputValue } from '@/lib/dates'
import type { AppErrorCode } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { parseDecimal } from '@/lib/validation'
import { TERMINAL_KINDS, type TerminalKind } from '../types'
import type { Bank } from './banks'
import {
  draftError,
  earliestDay,
  pickBank,
  type AddReceiptResult,
  type Slip,
  type SlipDraft,
  type SlipProblem,
} from './receipts'
import { rememberBank, usualBank } from './usualBank'

/** Navbatdagi bitta surat va uning holati */
export interface ScanEntry {
  key: string
  status: 'reading' | 'saving' | 'review' | 'done' | 'failed'
  image: string | null
  slip: Slip | null
  draft: SlipDraft
  problems: SlipProblem[]
  /** AI o'qiy olmadi — qo'lda to'ldiriladi */
  readError: AiTaskError | null
  error: AppErrorCode | null
  result: AddReceiptResult | null
}

export function ScanItem({
  item,
  banks,
  now,
  manager,
  onChange,
  onSave,
  onRemove,
  onOpen,
  onZReport,
}: {
  item: ScanEntry
  banks: readonly Bank[]
  now: Date
  manager: boolean
  onChange: (draft: SlipDraft) => void
  onSave: (force: boolean) => void
  onRemove: () => void
  onOpen: (paymentId: string, day: string) => void
  onZReport: () => void
}) {
  const { t } = useTranslation()
  const [shown, setShown] = useState(false)
  const [zoom, setZoom] = useState(false)
  const { draft, result, status } = item
  const saving = status === 'saving'
  const twin = result?.status === 'duplicate'
  const invalid = draftError(draft, now, manager)
  const zreport = item.slip?.document === 'zreport'

  function submit() {
    setShown(true)
    if (invalid) return
    if (draft.bankId) rememberBank(draft.bankId)
    onSave(false)
  }

  return (
    <li className={cn('rs-item', status, twin && 'twin')}>
      {item.image ? (
        <button
          type="button"
          className="rs-thumb"
          aria-expanded={zoom}
          aria-label={t('cheques.scan.zoom')}
          title={t('cheques.scan.zoom')}
          onClick={() => setZoom(!zoom)}
        >
          <img src={item.image} alt="" />
        </button>
      ) : (
        <div className="rs-thumb">
          {status === 'failed' ? (
            <CircleAlert aria-hidden="true" />
          ) : (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          )}
        </div>
      )}
      <div className="rs-body">
        {status === 'reading' ? (
          <div className="rs-line">
            <Sparkles aria-hidden="true" />
            {t('cheques.scan.reading')}
          </div>
        ) : status === 'failed' ? (
          <div className="rs-line bad">{t(`errors.${item.error ?? 'unknown'}`)}</div>
        ) : status === 'done' && result ? (
          <DoneLine draft={draft} result={result} />
        ) : zreport ? (
          <div className="rs-line warn">
            <CircleAlert aria-hidden="true" />
            {t('cheques.problem.zreport')}
          </div>
        ) : (
          <>
            <div className="rs-line warn">
              <CircleAlert aria-hidden="true" />
              {item.readError ? t(`aiTask.${item.readError}`) : t('cheques.scan.check')}
            </div>
            {item.problems.length > 0 ? (
              <ul className="rs-problems">
                {item.problems.map((problem) => (
                  <li key={problem}>{t(`cheques.problem.${problem}`)}</li>
                ))}
              </ul>
            ) : null}
            <DraftForm
              draft={draft}
              banks={banks}
              now={now}
              manager={manager}
              onChange={onChange}
            />
            {shown && invalid ? <div className="err">{t(`cheques.invalid.${invalid}`)}</div> : null}
            {item.error ? <div className="err">{t(`errors.${item.error}`)}</div> : null}
          </>
        )}
        <div className="btn-row rs-buttons">
          {status === 'review' || saving ? (
            zreport ? (
              <button type="button" className="btn btn-sm btn-primary" onClick={onZReport}>
                {t('cheques.scan.toZReport')}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={saving}
                onClick={submit}
              >
                {saving ? (
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                ) : (
                  <Plus aria-hidden="true" />
                )}
                {t('cheques.scan.save')}
              </button>
            )
          ) : null}
          {status === 'done' && result ? (
            <>
              {twin && !result.exact ? (
                <button type="button" className="btn btn-sm" onClick={() => onSave(true)}>
                  {t('cheques.scan.force')}
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onOpen(result.paymentId, toDateKey(new Date(result.paidAt)))}
              >
                {t('cheques.scan.open')}
              </button>
            </>
          ) : null}
          {status === 'reading' || saving ? null : (
            <button
              type="button"
              className="btn btn-sm btn-icon"
              aria-label={t('cheques.scan.remove')}
              title={t('cheques.scan.remove')}
              onClick={onRemove}
            >
              <Trash2 aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      {zoom && item.image ? (
        <img className="rs-zoom" src={item.image} alt={t('cheques.view.photoAlt')} />
      ) : null}
    </li>
  )
}

/** Yozildi / rasm biriktirildi / takror */
function DoneLine({ draft, result }: { draft: SlipDraft; result: AddReceiptResult }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const when = formatDateTime(new Date(result.paidAt), language)
  const twin = result.status === 'duplicate'
  const Icon = twin ? Copy : result.status === 'attached' ? Paperclip : CircleCheck
  return (
    <>
      <div className={cn('rs-line', twin ? 'warn' : 'ok')}>
        <Icon aria-hidden="true" />
        {twin
          ? t(result.exact ? 'cheques.scan.duplicate' : 'cheques.scan.similar', { when })
          : t(result.status === 'attached' ? 'cheques.scan.attached' : 'cheques.scan.saved')}
      </div>
      <div className="rs-facts num">
        {draft.kind ? `${t(`panels.kinds.${draft.kind}`)} · ` : ''}
        {draft.isRefund ? '−' : ''}
        {formatNumber(parseDecimal(draft.amount) ?? 0)} {t('common.currency')} · {when}
      </div>
    </>
  )
}

/** AI o'qigan qiymatlar — odam tekshirib, kerak bo'lsa tuzatadi */
function DraftForm({
  draft,
  banks,
  now,
  manager,
  onChange,
}: {
  draft: SlipDraft
  banks: readonly Bank[]
  now: Date
  manager: boolean
  onChange: (draft: SlipDraft) => void
}) {
  const { t } = useTranslation()
  const active = banks.filter((bank) => bank.isActive)
  const first = earliestDay(now, manager)
  return (
    <div className="rs-form">
      <label>
        <span className="lbl">{t('panels.terminal.amount')}</span>
        <input
          className="field num"
          inputMode="decimal"
          value={draft.amount}
          onChange={(event) => onChange({ ...draft, amount: event.target.value })}
        />
      </label>
      <label>
        <span className="lbl">{t('panels.terminal.receipt')}</span>
        <input
          className="field"
          maxLength={40}
          value={draft.receiptNo}
          onChange={(event) => onChange({ ...draft, receiptNo: event.target.value })}
        />
      </label>
      <label className="wide">
        <span className="lbl">{t('cheques.form.at')}</span>
        <input
          type="datetime-local"
          className="field"
          value={draft.at}
          max={toTashkentInputValue(now)}
          {...(first ? { min: `${first}T00:00` } : {})}
          onChange={(event) => onChange({ ...draft, at: event.target.value })}
        />
      </label>
      <label>
        <span className="lbl">{t('panels.terminal.kind')}</span>
        <select
          className="field"
          value={draft.kind ?? ''}
          onChange={(event) => {
            const kind = (event.target.value || null) as TerminalKind | null
            // Tanlangan bank bu kartani qabul qilmasa — qabul qiladiganiga almashadi
            const bankId = pickBank(kind, draft.bankId, banks, usualBank()).id
            onChange({ ...draft, kind, bankId })
          }}
        >
          <option value="">{t('common.select')}</option>
          {TERMINAL_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {t(`panels.kinds.${kind}`)}
            </option>
          ))}
        </select>
      </label>
      {active.length > 0 ? (
        <label>
          <span className="lbl">{t('banks.pickBank')}</span>
          <select
            className="field"
            value={draft.bankId ?? ''}
            onChange={(event) => onChange({ ...draft, bankId: event.target.value || null })}
          >
            <option value="">{t('banks.noBank')}</option>
            {active
              .filter((bank) => draft.kind === null || bank.kinds.includes(draft.kind))
              .map((bank) => (
                <option key={bank.id} value={bank.id}>
                  {bank.name}
                </option>
              ))}
          </select>
        </label>
      ) : null}
      <div className="rs-refund">
        <span className="lbl">{t('panels.terminal.refund')}</span>
        <Switch
          checked={draft.isRefund}
          onChange={(isRefund) => onChange({ ...draft, isRefund })}
          label={t('panels.terminal.refund')}
        />
      </div>
    </div>
  )
}
