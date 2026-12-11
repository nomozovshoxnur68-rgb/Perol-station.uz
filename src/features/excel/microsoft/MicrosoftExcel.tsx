import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Check,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  LoaderCircle,
  LogIn,
  LogOut,
  RefreshCw,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { useLanguage } from '@/i18n/useLanguage'
import { formatDateTime } from '@/lib/dates'
import { isDemoMode } from '@/lib/demo'
import { formatNumber } from '@/lib/format'
import type { CellValue } from '@/lib/xlsx'
import { toSheetData, type Sheet } from '../workbook'
import {
  downloadExcel,
  excelViewerUrl,
  GraphError,
  listExcelFiles,
  ONEDRIVE_FOLDER,
  uploadExcel,
  type DriveFile,
} from './graph'
import {
  currentMicrosoftAccount,
  MicrosoftError,
  microsoftClientId,
  microsoftRedirectUri,
  signInMicrosoft,
  signOutMicrosoft,
  type MicrosoftAccount,
} from './msal'

type Busy = 'signin' | 'upload' | { open: string } | { view: string } | null

const FILES_KEY = ['excel', 'microsoft', 'files']

/** Xatoni tarjima kalitiga keltiradi */
function errorKey(error: unknown) {
  if (error instanceof MicrosoftError) return `excel.ms.errors.${error.code}` as const
  if (error instanceof GraphError) {
    if (error.status === 403) return 'excel.ms.errors.forbidden' as const
    if (error.status === 507 || error.code === 'quotaLimitReached') {
      return 'excel.ms.errors.quota' as const
    }
  }
  if (error instanceof TypeError) return 'excel.ms.errors.network' as const
  return 'excel.ms.errors.failed' as const
}

/**
 * Microsoft Excel (Excel Online): saytdagi jadval foydalanuvchining OneDrive'iga .xlsx bo'lib
 * yoziladi, haqiqiy Excel'da ochiladi va saytning ichida ko'rinadi. OneDrive'dagi faylni
 * saytdagi jadvalga qaytarib ochish ham mumkin.
 */
export function MicrosoftExcel({
  sheets,
  fileName,
  beforeSave,
  onOpen,
}: {
  sheets: readonly Sheet[]
  fileName: string
  /** Tahrir qilinayotgan katakni saqlab qo'yish */
  beforeSave: () => void
  /** OneDrive'dagi faylni saytdagi jadvalga ochish */
  onOpen: (imported: { name: string; rows: CellValue[][] }[]) => void
}) {
  const configured = microsoftClientId() !== null
  const demo = import.meta.env.DEV && isDemoMode()

  if (!configured || demo) return <SetupCard demo={demo && configured} />
  return <Connected sheets={sheets} fileName={fileName} beforeSave={beforeSave} onOpen={onOpen} />
}

function Connected({
  sheets,
  fileName,
  beforeSave,
  onOpen,
}: {
  sheets: readonly Sheet[]
  fileName: string
  beforeSave: () => void
  onOpen: (imported: { name: string; rows: CellValue[][] }[]) => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const queryClient = useQueryClient()
  const [account, setAccount] = useState<MicrosoftAccount | null | undefined>(undefined)
  const [busy, setBusy] = useState<Busy>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [viewer, setViewer] = useState<{ file: DriveFile; url: string | null } | null>(null)

  useEffect(() => {
    let alive = true
    currentMicrosoftAccount()
      .then((value) => {
        if (alive) setAccount(value)
      })
      .catch((err: unknown) => {
        if (!alive) return
        setAccount(null)
        setError(t(errorKey(err)))
      })
    return () => {
      alive = false
    }
  }, [t])

  const files = useQuery({
    queryKey: FILES_KEY,
    queryFn: listExcelFiles,
    enabled: Boolean(account),
    staleTime: 30_000,
    retry: false,
  })

  function fail(err: unknown) {
    if (err instanceof MicrosoftError && err.code === 'signedOut') setAccount(null)
    setError(t(errorKey(err)))
  }

  async function signIn() {
    setBusy('signin')
    setError(null)
    try {
      setAccount(await signInMicrosoft())
    } catch (err) {
      fail(err)
    } finally {
      setBusy(null)
    }
  }

  async function signOut() {
    await signOutMicrosoft().catch(() => undefined)
    setAccount(null)
    setViewer(null)
    queryClient.removeQueries({ queryKey: FILES_KEY })
  }

  async function upload() {
    beforeSave()
    setBusy('upload')
    setError(null)
    setNotice(null)
    try {
      const { buildXlsx } = await import('@/lib/xlsx')
      const blob = await buildXlsx(sheets.map(toSheetData))
      const saved = await uploadExcel(fileName, blob)
      setNotice(t('excel.ms.saved', { name: saved.name, folder: ONEDRIVE_FOLDER }))
      await queryClient.invalidateQueries({ queryKey: FILES_KEY })
      await view(saved)
    } catch (err) {
      fail(err)
    } finally {
      setBusy(null)
    }
  }

  async function view(file: DriveFile) {
    setBusy({ view: file.id })
    setError(null)
    try {
      setViewer({ file, url: await excelViewerUrl(file.id) })
    } catch (err) {
      fail(err)
    } finally {
      setBusy(null)
    }
  }

  async function openInSite(file: DriveFile) {
    setBusy({ open: file.id })
    setError(null)
    try {
      const { importXlsx } = await import('@/lib/xlsx')
      const imported = await importXlsx(await downloadExcel(file.id))
      if (imported.length === 0) throw new GraphError(422, 'empty')
      onOpen(imported)
    } catch (err) {
      fail(err)
    } finally {
      setBusy(null)
    }
  }

  const spinner = <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
  const isBusy = (kind: 'view' | 'open', id: string) =>
    typeof busy === 'object' && busy !== null && kind in busy && Object.values(busy)[0] === id

  if (account === undefined) {
    return (
      <Card className="flex items-center gap-2 text-sm text-ink-muted">
        {spinner}
        {t('excel.ms.checking')}
      </Card>
    )
  }

  if (account === null) {
    return (
      <Card className="space-y-4">
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-success/15 text-success">
            <FileSpreadsheet className="size-6" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-ink">{t('excel.ms.signInTitle')}</h2>
            <p className="text-sm text-ink-muted">{t('excel.ms.signInBody')}</p>
          </div>
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        <Button onClick={() => void signIn()} disabled={busy !== null}>
          {busy === 'signin' ? spinner : <LogIn className="size-4" aria-hidden="true" />}
          {t('excel.ms.signIn')}
        </Button>
        <p className="text-xs text-ink-faint">{t('excel.ms.privacy')}</p>
      </Card>
    )
  }

  const list = files.data ?? []

  return (
    <div className="space-y-4">
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-success/15 text-success">
            <FileSpreadsheet className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-ink">{account.name}</p>
            <p className="truncate text-sm text-ink-muted">
              {account.email} · OneDrive / {ONEDRIVE_FOLDER}
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => void signOut()}>
            <LogOut className="size-4" aria-hidden="true" />
            {t('excel.ms.signOut')}
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="success" onClick={() => void upload()} disabled={busy !== null}>
            {busy === 'upload' ? spinner : <CloudUpload className="size-4" aria-hidden="true" />}
            {t('excel.ms.upload')}
          </Button>
          <Button
            variant="secondary"
            onClick={() => void files.refetch()}
            disabled={files.isFetching}
          >
            <RefreshCw
              className={files.isFetching ? 'size-4 animate-spin' : 'size-4'}
              aria-hidden="true"
            />
            {t('excel.ms.refresh')}
          </Button>
        </div>
        <p className="text-sm text-ink-muted">{t('excel.ms.uploadHint', { name: fileName })}</p>
        {notice && <Alert tone="success">{notice}</Alert>}
        {error && <Alert tone="error">{error}</Alert>}
        {files.isError && <Alert tone="error">{t(errorKey(files.error))}</Alert>}
      </Card>

      {viewer && (
        <Card className="overflow-hidden p-0 sm:p-0">
          <div className="flex flex-wrap items-center gap-2 border-b border-glass-line px-4 py-2.5">
            <FileSpreadsheet className="size-4 text-success" aria-hidden="true" />
            <p className="min-w-0 flex-1 truncate text-sm font-medium text-ink">
              {viewer.file.name}
            </p>
            <a
              href={viewer.file.webUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline"
            >
              <ExternalLink className="size-4" aria-hidden="true" />
              {t('excel.ms.openExcel')}
            </a>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setViewer(null)}
              aria-label={t('common.close')}
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>
          {viewer.url ? (
            <>
              <iframe
                title={t('excel.ms.viewerTitle', { name: viewer.file.name })}
                src={viewer.url}
                className="block h-[70vh] min-h-[420px] w-full border-0 bg-white"
                referrerPolicy="strict-origin-when-cross-origin"
              />
              <p className="px-4 py-2 text-xs text-ink-faint">{t('excel.ms.viewerHint')}</p>
            </>
          ) : (
            <div className="p-4">
              <Alert tone="info">{t('excel.ms.noPreview')}</Alert>
            </div>
          )}
        </Card>
      )}

      <Card className="space-y-3">
        <h2 className="text-base font-semibold text-ink">
          {t('excel.ms.files', { folder: ONEDRIVE_FOLDER })}
        </h2>
        {files.isPending ? (
          <div className="flex items-center gap-2 text-sm text-ink-muted">
            {spinner}
            {t('excel.ms.loading')}
          </div>
        ) : list.length === 0 ? (
          <EmptyState
            icon={<FileSpreadsheet className="size-5" aria-hidden="true" />}
            title={t('excel.ms.emptyTitle')}
            description={t('excel.ms.emptyBody')}
          />
        ) : (
          <ul className="divide-y divide-glass-line">
            {list.map((file) => (
              <li key={file.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <FileSpreadsheet className="size-5 shrink-0 text-success" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">{file.name}</p>
                  <p className="text-xs text-ink-muted">
                    {file.modifiedAt ? formatDateTime(new Date(file.modifiedAt), language) : ''}
                    {' · '}
                    {formatNumber(Math.max(1, Math.round(file.size / 1024)))} KB
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void view(file)}
                    disabled={busy !== null}
                  >
                    {isBusy('view', file.id) ? (
                      spinner
                    ) : (
                      <Eye className="size-4" aria-hidden="true" />
                    )}
                    {t('excel.ms.view')}
                  </Button>
                  <a
                    href={file.webUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-card px-3 text-sm font-medium text-ink shadow-card hover:bg-panel-3"
                  >
                    <ExternalLink className="size-4" aria-hidden="true" />
                    {t('excel.ms.openExcel')}
                  </a>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void openInSite(file)}
                    disabled={busy !== null}
                  >
                    {isBusy('open', file.id) ? (
                      spinner
                    ) : (
                      <Download className="size-4" aria-hidden="true" />
                    )}
                    {t('excel.ms.openHere')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

/** Sozlanmagan: Azure'da ilova ochish bo'yicha qadamlar */
function SetupCard({ demo }: { demo: boolean }) {
  const { t } = useTranslation()
  const redirect = microsoftRedirectUri()
  const [copied, setCopied] = useState(false)

  function copy() {
    void navigator.clipboard
      ?.writeText(redirect)
      .then(() => {
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1500)
      })
      .catch(() => undefined)
  }

  return (
    <Card className="space-y-4">
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-success/15 text-success">
          <FileSpreadsheet className="size-6" aria-hidden="true" />
        </span>
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-ink">{t('excel.ms.setupTitle')}</h2>
          <p className="text-sm text-ink-muted">{t('excel.ms.setupBody')}</p>
        </div>
      </div>
      {demo && <Alert tone="info">{t('excel.ms.demo')}</Alert>}
      <ol className="list-decimal space-y-2 pl-5 text-sm text-ink">
        <li>{t('excel.ms.steps.register')}</li>
        <li>{t('excel.ms.steps.accounts')}</li>
        <li>
          {t('excel.ms.steps.redirect')}
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <code className="rounded-md bg-panel-2 px-2 py-1 text-xs break-all">{redirect}</code>
            <Button variant="secondary" size="sm" onClick={copy}>
              {copied ? (
                <Check className="size-4" aria-hidden="true" />
              ) : (
                <Copy className="size-4" aria-hidden="true" />
              )}
              {copied ? t('excel.ms.copied') : t('excel.ms.copy')}
            </Button>
          </div>
        </li>
        <li>{t('excel.ms.steps.permissions')}</li>
        <li>{t('excel.ms.steps.env')}</li>
      </ol>
      <p className="text-xs text-ink-faint">{t('excel.ms.setupNote')}</p>
    </Card>
  )
}
