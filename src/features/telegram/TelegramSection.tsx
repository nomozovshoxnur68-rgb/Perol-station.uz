import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ExternalLink, LoaderCircle, MessageCircle, Plus, Send, Unlink } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { buttonClasses } from '@/components/ui/button-styles'
import { Card, CardHeader } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { ErrorState } from '@/components/ui/ErrorState'
import { Sheet } from '@/components/ui/Sheet'
import { Skeleton } from '@/components/ui/Skeleton'
import { QrCode } from '@/features/app-download/QrCode'
import { useLanguage } from '@/i18n/useLanguage'
import { formatDateTime } from '@/lib/dates'
import { canRetry, toAppError } from '@/lib/errors'
import {
  createTelegramLink,
  fetchTelegram,
  isTelegramDemo,
  manageBot,
  unlinkTelegram,
  type TelegramLink,
  type TelegramState,
} from './api'

const QUERY_KEY = ['settings', 'telegram'] as const
/** Ulash havolasi bazada 10 daqiqa amal qiladi */
const LINK_MS = 10 * 60_000
/** Odam Telegram'da "Start" bosganini shuncha vaqtda bir tekshiramiz */
const CHECK_MS = 3_000

const SETUP_STEPS = ['create', 'token', 'redeploy', 'connect'] as const
const EXAMPLES = ['slip', 'receipt', 'document', 'text', 'report'] as const

/** O'z Telegram'ini ulash oynasi: telefonda — tugma, kompyuterda — QR kod */
function LinkSheet({ mine, onClose }: { mine: number; onClose: () => void }) {
  const { t } = useTranslation()
  // Oyna ochilganda nechta akkaunt ulangan edi — ko'paysa, demak ulandi
  const [before] = useState(mine)
  const [expired, setExpired] = useState(false)
  const link = useMutation({ mutationFn: createTelegramLink, onSuccess: () => setExpired(false) })
  const { mutate, data: url } = link
  const linked = mine > before

  // Havola bir martalik: oyna ochilganda bittasi olinadi (StrictMode ikki marta chaqirmasin)
  useEffect(() => {
    const begin = setTimeout(() => mutate(), 0)
    return () => clearTimeout(begin)
  }, [mutate])
  useEffect(() => {
    if (!url) return
    const expiry = setTimeout(() => setExpired(true), LINK_MS)
    return () => clearTimeout(expiry)
  }, [url])
  // Ulanganini shu oyna ochiq turganda tekshirib turamiz
  useQuery({
    queryKey: QUERY_KEY,
    queryFn: fetchTelegram,
    refetchInterval: linked || expired ? false : CHECK_MS,
  })

  return (
    <Sheet open onClose={onClose} title={t('telegram.link.title')} side="dialog">
      <div className="space-y-4">
        {linked ? (
          <Alert tone="success">{t('telegram.link.done')}</Alert>
        ) : link.isError ? (
          <Alert tone="error">{t(`errors.${toAppError(link.error).code}`)}</Alert>
        ) : expired ? (
          <Alert tone="warning">{t('telegram.link.expired')}</Alert>
        ) : (
          <>
            <p className="text-sm text-ink-muted">{t('telegram.link.hint')}</p>
            {url ? (
              <>
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonClasses({ className: 'w-full' })}
                >
                  <Send className="size-4" aria-hidden="true" />
                  {t('telegram.link.open')}
                </a>
                {/* Faqat telefonda yashirin (u oʻzini skanerlay olmaydi); tor kompyuter oynasida koʻrinadi */}
                <div className="grid justify-items-center gap-2 max-sm:pointer-coarse:hidden">
                  <QrCode value={url} label={t('telegram.link.qr')} className="size-52" />
                  <p className="text-center text-xs text-ink-muted">{t('telegram.link.qr')}</p>
                </div>
              </>
            ) : (
              <Skeleton className="h-11 rounded-lg" />
            )}
            <p className="text-xs text-ink-muted">{t('telegram.link.valid')}</p>
          </>
        )}
        <div className="flex justify-end gap-2">
          {(link.isError || expired) && !linked && (
            <Button onClick={() => mutate()} disabled={link.isPending}>
              {t('telegram.link.renew')}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            {t('common.close')}
          </Button>
        </div>
      </div>
    </Sheet>
  )
}

/** Ulangan Telegram akkauntlar */
function LinksCard({ state }: { state: TelegramState }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const queryClient = useQueryClient()
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<TelegramLink | null>(null)
  const remove = useMutation({
    mutationFn: unlinkTelegram,
    onSuccess: () => {
      setRemoving(null)
      return queryClient.invalidateQueries({ queryKey: QUERY_KEY })
    },
  })
  const demo = isTelegramDemo()

  return (
    <Card>
      <CardHeader
        icon={<MessageCircle className="size-5" aria-hidden="true" />}
        title={t('telegram.links.title')}
        description={t('telegram.links.hint')}
      />
      {state.links.length === 0 ? (
        <p className="rounded-xl border border-line bg-panel-2 p-3.5 text-sm text-ink-muted">
          {t('telegram.links.none')}
        </p>
      ) : (
        <ul className="space-y-2">
          {state.links.map((link) => (
            <li
              key={link.id}
              className="flex flex-col gap-3 rounded-xl border border-line bg-panel-2 p-3.5 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-ink">
                  {link.name ?? link.user}
                  {link.mine && (
                    <span className="ml-2 rounded-full bg-brand/20 px-2 py-0.5 text-[11px] font-semibold text-accent">
                      {t('settings.users.you')}
                    </span>
                  )}
                </p>
                <p className="text-sm text-ink-muted">
                  {[
                    link.user,
                    link.place ?? t('telegram.links.noPlace'),
                    link.lastUsedAt &&
                      t('telegram.links.lastUsed', {
                        time: formatDateTime(new Date(link.lastUsedAt), language),
                      }),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                disabled={demo}
                onClick={() => {
                  remove.reset()
                  setRemoving(link)
                }}
              >
                <Unlink className="size-4" aria-hidden="true" />
                {t('telegram.links.remove')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button className="mt-3 max-sm:w-full" onClick={() => setAdding(true)} disabled={demo}>
        <Plus className="size-4" aria-hidden="true" />
        {t('telegram.links.add')}
      </Button>
      {adding && (
        <LinkSheet
          mine={state.links.filter((link) => link.mine).length}
          onClose={() => setAdding(false)}
        />
      )}
      <ConfirmDialog
        open={removing !== null}
        title={t('telegram.links.removeTitle')}
        confirmLabel={t('telegram.links.remove')}
        pending={remove.isPending}
        error={remove.isError ? t(`errors.${toAppError(remove.error).code}`) : null}
        onConfirm={() => removing && remove.mutate(removing.id)}
        onClose={() => setRemoving(null)}
      >
        {t('telegram.links.removeBody', { name: removing?.name ?? removing?.user ?? '' })}
      </ConfirmDialog>
    </Card>
  )
}

/** Botning o'zi: ulash (admin) va holati */
function BotCard({ state }: { state: TelegramState }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [asking, setAsking] = useState(false)
  const manage = useMutation({
    mutationFn: manageBot,
    onSuccess: () => setAsking(false),
    onSettled: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
  })
  const demo = isTelegramDemo()
  const problem = manage.isError
    ? t(`errors.${toAppError(manage.error).code}`)
    : manage.data
      ? t(`telegram.errors.${manage.data}`)
      : null
  const connect = (label: string, primary: boolean) => (
    <Button
      variant={primary ? 'primary' : 'secondary'}
      disabled={manage.isPending || demo}
      onClick={() => manage.mutate('connect')}
    >
      {manage.isPending && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
      {label}
    </Button>
  )

  return (
    <Card>
      <CardHeader
        icon={<Send className="size-5" aria-hidden="true" />}
        title={t('telegram.title')}
        description={t('telegram.hint')}
      />
      <div className="space-y-4">
        {state.bot ? (
          <Alert tone="success">
            {t('telegram.on')}{' '}
            <a
              href={`https://t.me/${state.bot}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-accent underline"
            >
              @{state.bot}
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
          </Alert>
        ) : state.canManage ? (
          <ol className="list-decimal space-y-2 pl-5 text-sm text-ink">
            {SETUP_STEPS.map((step) => (
              <li key={step}>{t(`telegram.steps.${step}`)}</li>
            ))}
          </ol>
        ) : (
          <Alert tone="info">{t('telegram.adminOnly')}</Alert>
        )}
        {!state.bot && state.canManage && (
          <Alert tone="warning">{t('telegram.tokenWarning')}</Alert>
        )}

        <div>
          <p className="mb-2 text-sm font-medium text-ink">{t('telegram.what')}</p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-ink-muted">
            {EXAMPLES.map((key) => (
              <li key={key}>{t(`telegram.examples.${key}`)}</li>
            ))}
          </ul>
          <p className="mt-2 text-sm text-ink-muted">{t('telegram.doubt')}</p>
        </div>

        {problem && <Alert tone="error">{problem}</Alert>}
        {state.canManage && (
          <div className="flex flex-wrap gap-2">
            {state.bot ? (
              <>
                {connect(t('telegram.reconnect'), false)}
                <Button
                  variant="ghost"
                  disabled={manage.isPending || demo}
                  onClick={() => setAsking(true)}
                >
                  {t('telegram.disconnect')}
                </Button>
              </>
            ) : (
              connect(t('telegram.connect'), true)
            )}
          </div>
        )}
      </div>
      <ConfirmDialog
        open={asking}
        title={t('telegram.disconnectTitle')}
        confirmLabel={t('telegram.disconnect')}
        pending={manage.isPending}
        error={problem}
        onConfirm={() => manage.mutate('disconnect')}
        onClose={() => setAsking(false)}
      >
        {t('telegram.disconnectBody')}
      </ConfirmDialog>
    </Card>
  )
}

/** Sozlamalar → Telegram bot (administrator va ega) */
export function TelegramSection() {
  const { t } = useTranslation()
  const query = useQuery({ queryKey: QUERY_KEY, queryFn: fetchTelegram })

  if (query.isPending) {
    return (
      <div className="max-w-2xl space-y-4" aria-busy="true">
        <Skeleton className="h-52 rounded-xl" />
        <Skeleton className="h-28 rounded-xl" />
      </div>
    )
  }
  if (query.isError) {
    const error = toAppError(query.error)
    return (
      <Card className="max-w-2xl">
        <ErrorState
          title={t(
            error.code === 'migrationMissing'
              ? 'telegram.migrationMissing'
              : `errors.${error.code}`,
          )}
          onRetry={canRetry(error) ? () => void query.refetch() : undefined}
        />
      </Card>
    )
  }
  return (
    <div className="max-w-2xl space-y-4">
      <BotCard state={query.data} />
      {query.data.bot && <LinksCard state={query.data} />}
    </div>
  )
}
