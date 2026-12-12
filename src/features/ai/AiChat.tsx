import { useQueryClient } from '@tanstack/react-query'
import {
  Check,
  CircleAlert,
  LoaderCircle,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { useNavItems } from '@/app/useNavItems'
import { branchLabel, useCurrentBranch } from '@/components/layout/branch'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useTimeAgo } from '@/features/customer/hooks'
import { saveRecord } from '@/features/finance/api'
import { createVehicleSale } from '@/features/offline/outbox'
import { useLanguage } from '@/i18n/useLanguage'
import { isDemoMode } from '@/lib/demo'
import { toAppError } from '@/lib/errors'
import { formatQuantity, formatUZS } from '@/lib/format'
import { cn } from '@/lib/cn'
import { useAiQuestions, useChatAi, useDeleteQuestion } from './queries'
import type { ChatAction } from './types'

/**
 * AI bilan suhbat: xodim oddiy tilda yozadi yoki aytadi ("Nexia, 20 kub metan, naqd"),
 * AI javob beradi va ishni tayyorlaydi. Tayyorlangan ish faqat xodim "Bajarish"ni bossa yoziladi —
 * odatdagi funksiyalar bilan, xodimning o'z ruxsatlari doirasida (sotuv internetsiz ham navbatga
 * tushadi). Takliflar oyna yopilib-ochilsa ham turadi, lekin sahifa yangilansa yo'qoladi (eski taklif
 * bajarilmaydi).
 */

type ActionState =
  'idle' | 'running' | 'saved' | 'queued' | 'opened' | 'skipped' | { error: string }

interface Proposal {
  actions: ChatAction[]
  branch: string | null
  states: ActionState[]
}

const SAMPLES = ['sale', 'expense', 'today', 'open'] as const

/** Oyna yopilib-ochilganda takliflar yo'qolmasin (sahifa yangilanguncha) */
let savedProposals: Record<string, Proposal> = {}

// ── Ovoz bilan aytish (brauzer qo'llasa: Chrome, Edge, Safari) ────────────────

interface SpeechResultList {
  length: number
  [index: number]: { 0: { transcript: string } }
}
interface Recognition {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((event: { results: SpeechResultList }) => void) | null
  onend: (() => void) | null
  onerror: (() => void) | null
  start(): void
  stop(): void
}

function speechRecognition(): (new () => Recognition) | null {
  if (typeof window === 'undefined') return null
  const scope = window as unknown as {
    SpeechRecognition?: new () => Recognition
    webkitSpeechRecognition?: new () => Recognition
  }
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null
}

function useChatError() {
  const { t } = useTranslation()
  return (code: string): string => {
    switch (code) {
      case 'QUESTION_INVALID':
      case 'ASK_LIMIT':
      case 'AI_REFUSED':
        return t(`ai.chat.errors.${code}`)
      case 'AI_NOT_CONFIGURED':
      case 'AI_KEY_INVALID':
      case 'AI_RATE_LIMIT':
        return t(`ai.analyze.${code}`)
      case 'FORBIDDEN':
        return t('errors.forbidden')
      default:
        return t('ai.analyze.AI_ERROR')
    }
  }
}

export function AiChat({ variant, onClose }: { variant: 'page' | 'drawer'; onClose?: () => void }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const profile = useCurrentProfile()
  const branch = useCurrentBranch()
  const ago = useTimeAgo()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { items } = useNavItems()
  const questions = useAiQuestions()
  const chat = useChatAi()
  const remove = useDeleteQuestion()
  const chatError = useChatError()
  const demo = import.meta.env.DEV && isDemoMode()
  const fieldId = useId()

  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const [proposals, setProposals] = useState<Record<string, Proposal>>(() => savedProposals)
  const [listening, setListening] = useState(false)
  const recognition = useRef<Recognition | null>(null)
  const end = useRef<HTMLDivElement | null>(null)
  const Speech = speechRecognition()

  // Faqat o'z suhbati (ega boshqalarning savollarini ham ko'radi — bu yerda ko'rsatilmaydi)
  const messages = (questions.data ?? [])
    .filter((item) => item.userId === profile.id)
    .slice(0, 20)
    .reverse()

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [messages.length, pending])

  useEffect(() => {
    savedProposals = proposals
  }, [proposals])

  // Oyna yopilsa — mikrofon ham o'chadi
  useEffect(() => () => recognition.current?.stop(), [])

  function send(value: string) {
    const message = value.trim()
    if (message.length < 2 || message.length > 1000) {
      setError(t('ai.chat.errors.QUESTION_INVALID'))
      return
    }
    recognition.current?.stop()
    setError(null)
    setPending(message)
    chat.mutate(
      { message, lang: language },
      {
        onSuccess: (result) => {
          if (!result.ok) {
            setError(chatError(result.error))
            return
          }
          setText('')
          if (result.id && result.actions.length > 0) {
            const id = result.id
            setProposals((list) => ({
              ...list,
              [id]: {
                actions: result.actions,
                branch: result.branch,
                states: result.actions.map(() => 'idle'),
              },
            }))
          }
        },
        onError: (failure) => {
          const code = toAppError(failure).code
          setError(code === 'serverMissing' ? t('ai.analyze.serverMissing') : t(`errors.${code}`))
        },
        onSettled: () => setPending(null),
      },
    )
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    send(text)
  }

  function listen() {
    if (listening) {
      recognition.current?.stop()
      return
    }
    if (!Speech) return
    const base = text.trim()
    const instance = new Speech()
    instance.lang = language === 'ru' ? 'ru-RU' : 'uz-UZ'
    instance.interimResults = true
    instance.continuous = false
    instance.onresult = (event) => {
      let heard = ''
      for (let index = 0; index < event.results.length; index += 1) {
        heard += event.results[index]?.[0].transcript ?? ''
      }
      setText(`${base}${base ? ' ' : ''}${heard}`.slice(0, 1000))
    }
    instance.onend = () => {
      setListening(false)
      recognition.current = null
    }
    instance.onerror = () => setListening(false)
    recognition.current = instance
    setError(null)
    setListening(true)
    try {
      instance.start()
    } catch {
      setListening(false)
    }
  }

  function setState(id: string, index: number, state: ActionState) {
    setProposals((list) => {
      const proposal = list[id]
      if (!proposal) return list
      const states = proposal.states.slice()
      states[index] = state
      return { ...list, [id]: { ...proposal, states } }
    })
  }

  async function run(id: string, index: number) {
    const proposal = proposals[id]
    const action = proposal?.actions[index]
    if (!proposal || !action) return
    // Taklif boshqa shoxobcha uchun tayyorlangan bo'lsa — yozilmaydi
    if (!demo && proposal.branch && proposal.branch !== branch?.id) {
      setState(id, index, { error: t('ai.chat.action.otherBranch') })
      return
    }
    if (action.type === 'open') {
      const item = items.find((nav) => nav.key === action.page)
      if (!item) {
        setState(id, index, { error: t('ai.chat.action.noPage') })
        return
      }
      setState(id, index, 'opened')
      onClose?.()
      void navigate(item.path)
      return
    }
    setState(id, index, 'running')
    try {
      const now = new Date().toISOString()
      let result: 'saved' | 'queued' = 'saved'
      if (demo) {
        result = 'saved'
      } else if (action.type === 'sale') {
        result = await createVehicleSale({
          id: null,
          recordedAt: now,
          plate: action.plate,
          vehicleType: action.vehicleType,
          categoryId: action.fuelId,
          quantity: action.quantity,
          amount: action.amount,
          paymentMethod: action.method,
          notes: null,
        })
      } else {
        await saveRecord(null, {
          kind: action.type,
          categoryId: action.categoryId,
          cashType: null,
          amount: action.amount,
          method: action.method,
          at: now,
          description: action.note,
        })
      }
      setState(id, index, result)
      if (!demo) void queryClient.invalidateQueries()
    } catch (failure) {
      setState(id, index, { error: t(`errors.${toAppError(failure).code}`) })
    }
  }

  const busy = chat.isPending
  const drawer = variant === 'drawer'

  return (
    <div className={cn('flex min-h-0 flex-col', drawer ? 'h-full' : 'h-[min(72dvh,760px)]')}>
      <div className="flex items-start gap-3 border-b border-line px-4 py-3">
        <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-brand text-white">
          <Sparkles className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-ink" id={`${fieldId}-title`}>
            {t('ai.chat.title')}
          </h2>
          <p className="text-xs text-ink-muted">
            {branch ? t('ai.chat.branch', { name: branchLabel(branch, language) }) : null}
            {drawer ? null : ` · ${t('ai.chat.sub')}`}
          </p>
        </div>
        {onClose ? (
          <button
            type="button"
            className="shrink-0 rounded-lg p-2 text-ink-muted hover:bg-panel-3"
            aria-label={t('ai.chat.close')}
            title={t('ai.chat.close')}
            onClick={onClose}
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3" aria-live="polite">
        {questions.isPending ? (
          <div className="flex justify-center py-10 text-ink-muted">
            <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
          </div>
        ) : messages.length === 0 && !pending ? (
          <div className="py-6 text-center text-sm text-ink-muted">
            <Sparkles className="mx-auto mb-2 size-6 text-accent" aria-hidden="true" />
            <p className="mx-auto max-w-sm">{t('ai.chat.empty')}</p>
          </div>
        ) : null}

        <ol className="space-y-3">
          {messages.map((item) => {
            const proposal = proposals[item.id]
            return (
              <li key={item.id} className="space-y-2">
                <div className="flex justify-end">
                  <p className="max-w-[85%] rounded-2xl rounded-br-md bg-brand px-3 py-2 text-sm whitespace-pre-wrap text-white">
                    {item.question}
                  </p>
                </div>
                <div className="flex flex-col items-start gap-1">
                  <p className="max-w-[85%] rounded-2xl rounded-bl-md border border-line bg-panel-2 px-3 py-2 text-sm whitespace-pre-wrap text-ink">
                    {item.answer}
                  </p>
                  {proposal
                    ? proposal.actions.map((action, index) => (
                        <ActionCard
                          key={`${item.id}-${index}`}
                          action={action}
                          state={proposal.states[index] ?? 'idle'}
                          onRun={() => void run(item.id, index)}
                          onSkip={() => setState(item.id, index, 'skipped')}
                        />
                      ))
                    : null}
                  <div className="flex items-center gap-1 pl-1 text-xs text-ink-faint">
                    <span>{ago(item.createdAt)}</span>
                    <button
                      type="button"
                      className="rounded p-1 hover:bg-panel-3 hover:text-ink-muted"
                      disabled={remove.isPending}
                      aria-label={t('ai.chat.delete')}
                      title={t('ai.chat.delete')}
                      onClick={() => remove.mutate(item.id)}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </li>
            )
          })}
          {pending ? (
            <li className="space-y-2">
              <div className="flex justify-end">
                <p className="max-w-[85%] rounded-2xl rounded-br-md bg-brand/80 px-3 py-2 text-sm whitespace-pre-wrap text-white">
                  {pending}
                </p>
              </div>
              <p className="flex items-center gap-2 text-sm text-ink-muted">
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                {t('ai.chat.thinking')}
              </p>
            </li>
          ) : null}
        </ol>
        <div ref={end} />
      </div>

      <form className="space-y-2 border-t border-line px-4 py-3" onSubmit={submit} noValidate>
        {messages.length === 0 && !pending ? (
          <div className="flex flex-wrap gap-1.5" aria-label={t('ai.chat.samples')}>
            {SAMPLES.map((key) => (
              <button
                key={key}
                type="button"
                className="rounded-full border border-line px-3 py-1 text-xs text-ink-muted hover:border-accent hover:text-ink"
                disabled={busy}
                onClick={() => setText(t(`ai.chat.sample.${key}`))}
              >
                {t(`ai.chat.sample.${key}`)}
              </button>
            ))}
          </div>
        ) : null}
        {error ? (
          <p className="flex items-start gap-2 text-sm text-danger-ink" role="alert">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {error}
          </p>
        ) : null}
        <div className="flex items-end gap-2">
          <label className="sr-only" htmlFor={fieldId}>
            {t('ai.chat.placeholder')}
          </label>
          <textarea
            id={fieldId}
            className="max-h-40 min-h-11 flex-1 resize-none rounded-xl border border-line bg-panel px-3 py-2.5 text-sm text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none"
            rows={1}
            maxLength={1000}
            value={text}
            placeholder={listening ? t('ai.chat.listening') : t('ai.chat.placeholder')}
            disabled={busy}
            autoFocus={drawer}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              // Enter — yuborish, Shift+Enter — yangi qator
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                send(text)
              }
            }}
          />
          {Speech ? (
            <button
              type="button"
              className={cn(
                'flex size-11 shrink-0 items-center justify-center rounded-xl border border-line',
                listening
                  ? 'border-danger bg-danger text-white'
                  : 'text-ink-muted hover:bg-panel-3',
              )}
              aria-pressed={listening}
              aria-label={listening ? t('ai.chat.stopListening') : t('ai.chat.listen')}
              title={listening ? t('ai.chat.stopListening') : t('ai.chat.listen')}
              disabled={busy}
              onClick={listen}
            >
              {listening ? (
                <MicOff className="size-5" aria-hidden="true" />
              ) : (
                <Mic className="size-5" aria-hidden="true" />
              )}
            </button>
          ) : null}
          <button
            type="submit"
            className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand text-white hover:bg-brand-hover disabled:opacity-60"
            disabled={busy}
            aria-label={t('ai.chat.send')}
            title={t('ai.chat.send')}
          >
            {busy ? (
              <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="size-5" aria-hidden="true" />
            )}
          </button>
        </div>
        <p className="text-xs text-ink-faint">{t('ai.chat.limit')}</p>
      </form>
    </div>
  )
}

function ActionCard({
  action,
  state,
  onRun,
  onSkip,
}: {
  action: ChatAction
  state: ActionState
  onRun: () => void
  onSkip: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const money = (value: number) => formatUZS(value, language)
  const done = state === 'saved' || state === 'queued' || state === 'opened'
  const failed = typeof state === 'object'

  return (
    <div
      className={cn(
        'w-full max-w-[85%] rounded-xl border bg-panel px-3 py-2 text-sm text-ink',
        done ? 'border-success' : failed ? 'border-danger' : 'border-accent',
        state === 'skipped' && 'opacity-60',
      )}
    >
      <div className="text-xs font-semibold tracking-wide text-accent uppercase">
        {t(`ai.chat.action.${action.type}`)}
      </div>
      {action.type === 'sale' ? (
        <dl className="mt-1 space-y-0.5">
          <div>
            <span className="font-medium">{action.fuel}</span> ·{' '}
            {formatQuantity(action.quantity, action.unit, language)}
          </div>
          <div className="text-ink-muted">
            {t('ai.chat.action.price')}: {money(action.price)} ·{' '}
            {t(`paymentMethods.${action.method}`)} · {t(`vehicleTypes.${action.vehicleType}`)}
          </div>
          <div className="text-ink-muted">
            {t('ai.chat.action.plate')}: {action.plate ?? t('ai.chat.action.plateCamera')}
          </div>
          <div className="font-semibold">
            {t('ai.chat.action.total')}: {money(action.amount)}
          </div>
        </dl>
      ) : action.type === 'open' ? (
        <div className="mt-1 font-medium">{t(`nav.${action.page}`)}</div>
      ) : (
        <dl className="mt-1 space-y-0.5">
          <div>
            <span className="font-medium">{action.category}</span> ·{' '}
            {t(`paymentMethods.${action.method}`)}
          </div>
          {action.note ? <div className="text-ink-muted">{action.note}</div> : null}
          <div className="font-semibold">
            {t('ai.chat.action.total')}: {money(action.amount)}
          </div>
        </dl>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-2">
        {state === 'idle' || failed ? (
          <>
            <button
              type="button"
              className="rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-hover"
              onClick={onRun}
            >
              {action.type === 'open' ? t('ai.chat.action.go') : t('ai.chat.action.run')}
            </button>
            <button
              type="button"
              className="rounded-lg px-3 py-1.5 text-sm text-ink-muted hover:bg-panel-3"
              onClick={onSkip}
            >
              {t('ai.chat.action.skip')}
            </button>
          </>
        ) : state === 'running' ? (
          <span className="flex items-center gap-2 text-ink-muted">
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            {t('ai.chat.action.running')}
          </span>
        ) : (
          <span
            className={cn(
              'flex items-center gap-1.5',
              state === 'skipped' ? 'text-ink-muted' : 'text-success-ink',
            )}
            role="status"
          >
            {state === 'skipped' ? null : <Check className="size-4" aria-hidden="true" />}
            {t(`ai.chat.action.${state}`)}
          </span>
        )}
      </div>
      {failed ? (
        <p className="mt-1 text-xs text-danger-ink" role="alert">
          {state.error}
        </p>
      ) : null}
    </div>
  )
}
