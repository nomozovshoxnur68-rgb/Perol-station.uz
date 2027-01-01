import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CloudUpload, LoaderCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/i18n/useLanguage'
import { formatDateTime } from '@/lib/dates'
import { isDemoMode } from '@/lib/demo'
import { toAppError } from '@/lib/errors'
import {
  checkStore,
  fetchStoreStatus,
  runStore,
  switchStore,
  type StoreError,
  type StoreStatus,
} from '@/lib/fayl-ombori'
import { formatNumber } from '@/lib/format'
import { Skel } from './kit'
import { ADMIN_KEYS } from './queries'
import { useToast } from './toast'

type Action = 'connect' | 'check' | 'run' | 'disconnect'

const DEMO: StoreStatus = {
  enabled: true,
  total: 128,
  totalSize: 41_300_000,
  copied: 121,
  copiedSize: 38_900_000,
  failed: 0,
  lastError: null,
  lastRunAt: null,
}

/** Xato bo'lsa — uning kodi; null — bajarildi */
async function perform(action: Action): Promise<StoreError | null> {
  if (action === 'disconnect') {
    await switchStore(false)
    return null
  }
  if (action === 'run') return runStore()
  // Tekshiruvdan o'tmagan ombor yoqilmaydi
  const problem = await checkStore()
  if (problem || action === 'check') return problem
  await switchStore(true)
  return runStore()
}

const megabytes = (bytes: number) => formatNumber(bytes / 1_000_000, 1)

/** UzCloud fayl ombori: ulash, tekshirish va ko'chirish qayerga yetgani */
export function FileStoreCard() {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const queryClient = useQueryClient()
  const demo = import.meta.env.DEV && isDemoMode()
  const queryKey = [...ADMIN_KEYS.all, 'fileStore', demo ? 'demo' : 'live']

  const store = useQuery<StoreStatus>({
    queryKey,
    queryFn: () => (import.meta.env.DEV && demo ? Promise.resolve(DEMO) : fetchStoreStatus()),
    // Ko'chirish fonda ketadi — tugaguncha raqamlar o'zi yangilanib turadi
    refetchInterval: ({ state }) =>
      state.data?.enabled && state.data.copied < state.data.total ? 10_000 : false,
  })
  const action = useMutation({
    mutationFn: perform,
    onSuccess: (problem, name) =>
      problem
        ? toast(t(`admin.files.errors.${problem}`), true)
        : toast(t(`admin.files.done.${name}`)),
    onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  })

  const button = (name: Action, primary = false) => (
    <button
      type="button"
      className={primary ? 'btn btn-primary' : 'btn'}
      disabled={action.isPending || demo}
      onClick={() => action.mutate(name)}
    >
      {action.isPending && action.variables === name ? (
        <LoaderCircle className="animate-spin" aria-hidden="true" />
      ) : null}
      {t(`admin.files.${name}`)}
    </button>
  )

  const data = store.data
  return (
    <div className="card">
      <div className="section-head">
        <div>
          <h2 className="section-title">{t('admin.files.title')}</h2>
          <div className="muted sm">{t('admin.files.hint')}</div>
        </div>
      </div>
      {store.isPending ? (
        <Skel height={120} />
      ) : !data ? (
        <div className="alert" role="alert">
          {t(
            toAppError(store.error).code === 'migrationMissing'
              ? 'admin.files.migrationMissing'
              : `errors.${toAppError(store.error).code}`,
          )}
        </div>
      ) : (
        <>
          <div className="todo">
            <div className={data.enabled ? 'todo-ico ok' : 'todo-ico warn'}>
              <CloudUpload aria-hidden="true" />
            </div>
            <div className="main">
              <strong>{t(data.enabled ? 'admin.files.on' : 'admin.files.off')}</strong>
              <div className="muted sm">
                {t('admin.files.progress', {
                  copied: formatNumber(data.copied),
                  total: formatNumber(data.total),
                  size: megabytes(data.copiedSize),
                  totalSize: megabytes(data.totalSize),
                })}
              </div>
              {data.lastRunAt ? (
                <div className="muted sm">
                  {t('admin.files.lastRun', {
                    time: formatDateTime(new Date(data.lastRunAt), language),
                  })}
                </div>
              ) : null}
            </div>
          </div>
          {data.failed > 0 && data.lastError ? (
            <div className="alert warn" role="status">
              {t('admin.files.failed', { n: formatNumber(data.failed) })}{' '}
              {t(`admin.files.errors.${data.lastError}`)}
            </div>
          ) : null}
          <div className="btn-row" style={{ marginTop: 12 }}>
            {data.enabled ? (
              <>
                {button('run', true)}
                {button('check')}
                {button('disconnect')}
              </>
            ) : (
              button('connect', true)
            )}
          </div>
        </>
      )}
    </div>
  )
}
