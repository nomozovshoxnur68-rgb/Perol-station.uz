import {
  Archive,
  ArchiveRestore,
  CalendarClock,
  CircleCheck,
  Download,
  Eye,
  FileCheck2,
  FileQuestion,
  FileText,
  FileUp,
  Lock,
  PencilLine,
  Plus,
  RefreshCw,
  Search,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'
import { useMemo, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal, SectionHead, Skel } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { ReasonModal } from '@/features/panels/components/shared'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { dateFromKey, formatDateTime, formatLongDate } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { dataUrlToBlob } from '@/lib/image'
import { DocForm } from './DocForm'
import './hujjatlar.css'
import { useArchiveDocument, useDocuments, useOpenDocument } from './queries'
import { countDocs, daysLeft, docStatus, missingKinds, termShare, type DocStatus } from './status'
import type { DocFile, DocKind, DocsPanel, DocUpload, StationDoc } from './types'

type Filter = 'all' | 'expired' | 'soon' | 'valid' | 'noFile' | 'archive'

const BADGE: Record<DocStatus, string> = {
  expired: 'badge-bad',
  soon: 'badge-warn',
  valid: 'badge-ok',
  forever: 'badge-ok',
}
const ORDER: Record<DocStatus, number> = { expired: 0, soon: 1, valid: 2, forever: 3 }

interface Editing {
  doc: StationDoc | null
  renew: boolean
  kind?: DocKind
}

/**
 * Zapravka hujjatlari: litsenziya, sertifikat, shartnoma... Raqami, berilgan sanasi, muddati va
 * elektron nusxasi. Ro'yxatni ruxsati bor xodim ko'radi, asl nusxani — faqat admin va ega
 * (buni baza tekshiradi va kim ochganini yozib qo'yadi).
 */
export function HujjatlarPage() {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const panel = useDocuments()
  const [editing, setEditing] = useState<Editing | null>(null)
  const canCreate = can(profile, 'documents', 'create')

  return (
    <div className="view hj">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c1)' } as CSSProperties}>
          <div className="res-ico">
            <FileCheck2 aria-hidden="true" />
          </div>
          <div>
            <h1>{t('hujjat.title')}</h1>
            <p>{t('hujjat.sub')}</p>
          </div>
        </div>
        {canCreate ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setEditing({ doc: null, renew: false })}
          >
            <Plus aria-hidden="true" />
            {t('hujjat.add')}
          </button>
        ) : null}
      </div>

      {panel.isPending ? (
        <Skel height={360} />
      ) : panel.isError ? (
        <div className="alert warn" role="alert">
          {t(`errors.${toAppError(panel.error).code}`)}
        </div>
      ) : (
        <Board panel={panel.data} canCreate={canCreate} onEdit={setEditing} />
      )}

      {editing && panel.data ? (
        <DocForm
          doc={editing.doc}
          renew={editing.renew}
          kind={editing.kind}
          today={panel.data.today}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  )
}

function Board({
  panel,
  canCreate,
  onEdit,
}: {
  panel: DocsPanel
  canCreate: boolean
  onEdit: (editing: Editing) => void
}) {
  const { t } = useTranslation()
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [detailId, setDetailId] = useState<string | null>(null)
  const { documents, today } = panel
  const counts = useMemo(() => countDocs(documents, today), [documents, today])
  const missing = useMemo(() => missingKinds(documents), [documents])
  const archived = documents.filter((doc) => doc.archivedAt).length
  const active = documents.length - archived
  const detail = documents.find((doc) => doc.id === detailId)

  const shown = useMemo(() => {
    const text = query.trim().toLowerCase()
    return documents
      .filter((doc) => {
        if ((filter === 'archive') !== (doc.archivedAt !== null)) return false
        const status = docStatus(doc, today)
        if (filter === 'noFile' && doc.files.length > 0) return false
        if ((filter === 'expired' || filter === 'soon') && status !== filter) return false
        if (filter === 'valid' && status !== 'valid' && status !== 'forever') return false
        return (
          !text ||
          [doc.title, doc.number, doc.issuedBy, t(`hujjat.kind.${doc.kind}`)].some((value) =>
            value?.toLowerCase().includes(text),
          )
        )
      })
      .sort(
        (a, b) =>
          ORDER[docStatus(a, today)] - ORDER[docStatus(b, today)] ||
          (a.expiresOn ?? '9999').localeCompare(b.expiresOn ?? '9999') ||
          a.title.localeCompare(b.title),
      )
  }, [documents, filter, query, today, t])

  const tiles: {
    key: Exclude<Filter, 'all' | 'archive'>
    icon: LucideIcon
    count: number
    tone: string
  }[] = [
    { key: 'expired', icon: TriangleAlert, count: counts.expired, tone: 'bad' },
    { key: 'soon', icon: CalendarClock, count: counts.soon, tone: 'warn' },
    { key: 'valid', icon: CircleCheck, count: counts.valid, tone: 'ok' },
    { key: 'noFile', icon: FileQuestion, count: counts.noFile, tone: 'info' },
  ]

  return (
    <>
      <div className="hj-tiles" role="group" aria-label={t('hujjat.filter')}>
        {tiles.map(({ key, icon: Icon, count, tone }) => (
          <button
            key={key}
            type="button"
            className={cn('hj-tile', count > 0 && tone, filter === key && 'on')}
            aria-pressed={filter === key}
            onClick={() => setFilter(filter === key ? 'all' : key)}
          >
            <Icon aria-hidden="true" />
            <b>{count}</b>
            <span>{t(`hujjat.tile.${key}`)}</span>
          </button>
        ))}
      </div>

      {panel.canOpen ? null : (
        <div className="alert info">
          <Lock aria-hidden="true" /> {t('hujjat.lockedNote')}
        </div>
      )}

      <section className="card">
        <SectionHead
          title={t(filter === 'archive' ? 'hujjat.archiveTitle' : 'hujjat.listTitle')}
          sub={t('hujjat.listSub', { count: active })}
          actions={
            <div className="hj-tools">
              <label className="hj-search">
                <Search aria-hidden="true" />
                <input
                  className="field"
                  type="search"
                  value={query}
                  placeholder={t('hujjat.search')}
                  aria-label={t('hujjat.search')}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              {archived > 0 ? (
                <button
                  type="button"
                  className={cn('btn btn-sm', filter === 'archive' && 'btn-primary')}
                  aria-pressed={filter === 'archive'}
                  onClick={() => setFilter(filter === 'archive' ? 'all' : 'archive')}
                >
                  <Archive aria-hidden="true" />
                  {t('hujjat.archive')} ({archived})
                </button>
              ) : null}
            </div>
          }
        />
        {shown.length === 0 ? (
          <div className="empty">{t(active === 0 ? 'hujjat.empty' : 'hujjat.nothing')}</div>
        ) : (
          <ul className="hj-list">
            {shown.map((doc) => (
              <DocRow
                key={doc.id}
                doc={doc}
                panel={panel}
                onOpen={() => setDetailId(doc.id)}
                onRenew={() => onEdit({ doc, renew: true })}
              />
            ))}
          </ul>
        )}
      </section>

      {missing.length > 0 && filter !== 'archive' ? (
        <section className="card">
          <SectionHead title={t('hujjat.missingTitle')} sub={t('hujjat.missingSub')} />
          <div className="hj-missing">
            {missing.map((kind) =>
              canCreate ? (
                <button
                  key={kind}
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onEdit({ doc: null, renew: false, kind })}
                >
                  <Plus aria-hidden="true" />
                  {t(`hujjat.kind.${kind}`)}
                </button>
              ) : (
                <span key={kind} className="badge">
                  {t(`hujjat.kind.${kind}`)}
                </span>
              ),
            )}
          </div>
        </section>
      ) : null}

      {detail ? (
        <DocDetail
          doc={detail}
          panel={panel}
          onClose={() => setDetailId(null)}
          onEdit={(renew) => {
            setDetailId(null)
            onEdit({ doc: detail, renew })
          }}
        />
      ) : null}
    </>
  )
}

/** "12 kun qoldi", "5 kun oʻtib ketgan", "Muddatsiz" */
function useLeftText() {
  const { t } = useTranslation()
  return (doc: StationDoc, today: string) => {
    const left = daysLeft(doc, today)
    if (left === null) return t('hujjat.forever')
    if (left < 0) return t('hujjat.overBy', { days: formatNumber(-left) })
    return left === 0 ? t('hujjat.lastDay') : t('hujjat.left', { days: formatNumber(left) })
  }
}

function DocRow({
  doc,
  panel,
  onOpen,
  onRenew,
}: {
  doc: StationDoc
  panel: DocsPanel
  onOpen: () => void
  onRenew: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const profile = useCurrentProfile()
  const leftText = useLeftText()
  const status = docStatus(doc, panel.today)
  const share = termShare(doc, panel.today)
  const date = (key: string | null) => (key ? formatLongDate(dateFromKey(key), language) : '—')
  const urgent = !doc.archivedAt && (status === 'expired' || status === 'soon')
  return (
    <li className={cn('hj-doc', !doc.archivedAt && status)}>
      <button type="button" className="hj-main" onClick={onOpen}>
        <span className="hj-ico">
          <FileText aria-hidden="true" />
        </span>
        <span className="hj-name">
          <strong>{doc.title}</strong>
          <small>
            {t(`hujjat.kind.${doc.kind}`)}
            {doc.number ? ` · № ${doc.number}` : ''}
            {doc.issuedBy ? ` · ${doc.issuedBy}` : ''}
          </small>
        </span>
      </button>
      <div className="hj-term">
        <div>
          <span>
            <small>{t('hujjat.issued')}</small>
            {date(doc.issuedOn)}
          </span>
          <span>
            <small>{t('hujjat.expires')}</small>
            {doc.expiresOn ? date(doc.expiresOn) : t('hujjat.forever')}
          </span>
        </div>
        {share === null ? null : (
          <span className="hj-bar" aria-hidden="true">
            <i style={{ width: `${Math.round(share * 100)}%` }} />
          </span>
        )}
      </div>
      <div className="hj-side">
        <span className={cn('badge', doc.archivedAt ? undefined : BADGE[status])}>
          {doc.archivedAt ? t('hujjat.archived') : leftText(doc, panel.today)}
        </span>
        {doc.files.length === 0 ? <small>{t('hujjat.noFile')}</small> : null}
        {urgent && can(profile, 'documents', 'edit') ? (
          <button type="button" className="btn btn-sm" onClick={onRenew}>
            <RefreshCw aria-hidden="true" />
            {t('hujjat.renew')}
          </button>
        ) : (
          <button type="button" className="btn btn-sm" onClick={onOpen}>
            {t('hujjat.details')}
          </button>
        )}
      </div>
    </li>
  )
}

function DocDetail({
  doc,
  panel,
  onClose,
  onEdit,
}: {
  doc: StationDoc
  panel: DocsPanel
  onClose: () => void
  onEdit: (renew: boolean) => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const profile = useCurrentProfile()
  const toast = useToast()
  const leftText = useLeftText()
  const open = useOpenDocument()
  const archive = useArchiveDocument()
  const [viewing, setViewing] = useState<{ file: DocUpload; url: string } | null>(null)
  const [asking, setAsking] = useState(false)
  const status = docStatus(doc, panel.today)
  const canEdit = can(profile, 'documents', 'edit') && !doc.archivedAt
  const canArchive = can(profile, 'documents', 'delete')
  const date = (key: string | null) => (key ? formatLongDate(dateFromKey(key), language) : '—')
  const fail = (error: unknown) => toast(t(`errors.${toAppError(error).code}`), true)

  const move = (reason: string | null) =>
    archive.mutate(
      { id: doc.id, reason },
      {
        onSuccess: () => {
          toast(t(reason ? 'hujjat.archivedToast' : 'hujjat.restoredToast'))
          onClose()
        },
        onError: fail,
      },
    )

  // Asl nusxa faqat oyna ochiq turganda xotirada: yopilganda havola bekor qilinadi
  const view = (file: DocUpload) =>
    setViewing({
      file,
      url: URL.createObjectURL(dataUrlToBlob(`data:${file.mime};base64,${file.data}`)),
    })
  if (viewing) {
    return (
      <Viewer
        {...viewing}
        onClose={() => {
          URL.revokeObjectURL(viewing.url)
          setViewing(null)
        }}
      />
    )
  }
  if (asking) {
    return (
      <ReasonModal
        open
        title={t('hujjat.archiveAsk')}
        sub={t('hujjat.archiveAskSub', { title: doc.title })}
        confirmLabel={t('hujjat.toArchive')}
        pending={archive.isPending}
        onConfirm={move}
        onClose={() => setAsking(false)}
      />
    )
  }

  const facts: [string, string][] = [
    [t('hujjat.form.kind'), t(`hujjat.kind.${doc.kind}`)],
    [t('hujjat.form.number'), doc.number ?? '—'],
    [t('hujjat.form.issuedBy'), doc.issuedBy ?? '—'],
    [t('hujjat.issued'), date(doc.issuedOn)],
    [t('hujjat.expires'), doc.expiresOn ? date(doc.expiresOn) : t('hujjat.forever')],
    [t('hujjat.form.remind'), t('hujjat.remindText', { days: doc.remindDays })],
  ]

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={doc.title}
      sub={
        <span className={cn('badge', doc.archivedAt ? undefined : BADGE[status])}>
          {doc.archivedAt
            ? `${t('hujjat.archived')}: ${doc.archiveReason ?? ''}`
            : leftText(doc, panel.today)}
        </span>
      }
      footer={
        <>
          {canArchive && doc.archivedAt ? (
            <button
              type="button"
              className="btn"
              disabled={archive.isPending}
              onClick={() => move(null)}
            >
              <ArchiveRestore aria-hidden="true" />
              {t('hujjat.restore')}
            </button>
          ) : canArchive ? (
            <button type="button" className="btn" onClick={() => setAsking(true)}>
              <Archive aria-hidden="true" />
              {t('hujjat.toArchive')}
            </button>
          ) : null}
          {canEdit ? (
            <>
              <button type="button" className="btn" onClick={() => onEdit(false)}>
                <PencilLine aria-hidden="true" />
                {t('common.edit')}
              </button>
              <button type="button" className="btn btn-primary" onClick={() => onEdit(true)}>
                <RefreshCw aria-hidden="true" />
                {t('hujjat.renew')}
              </button>
            </>
          ) : null}
          <button type="button" className="btn" onClick={onClose}>
            {t('common.close')}
          </button>
        </>
      }
    >
      <dl className="hj-facts">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {doc.note ? <p className="hj-note">{doc.note}</p> : null}

      <h4>{t('hujjat.files')}</h4>
      {doc.files.length === 0 ? (
        <p className="muted sm">{t('hujjat.noFileText')}</p>
      ) : (
        <ul className="hj-files">
          {doc.files.map((file, index) => (
            <FileRow
              key={file.id}
              file={file}
              current={index === 0}
              canOpen={panel.canOpen}
              pending={open.isPending && open.variables === file.id}
              onOpen={() => open.mutate(file.id, { onSuccess: view, onError: fail })}
            />
          ))}
        </ul>
      )}
      {panel.canOpen && doc.views.length > 0 ? (
        <>
          <h4>{t('hujjat.viewsTitle')}</h4>
          <ul className="hj-views">
            {doc.views.map((view) => (
              <li key={view.at}>
                <Eye aria-hidden="true" />
                {view.name ?? '—'}
                <small>{formatDateTime(new Date(view.at), language)}</small>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </Modal>
  )
}

function FileRow({
  file,
  current,
  canOpen,
  pending,
  onOpen,
}: {
  file: DocFile
  current: boolean
  canOpen: boolean
  pending: boolean
  onOpen: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const until = file.expiresOn ? formatLongDate(dateFromKey(file.expiresOn), language) : null
  return (
    <li>
      <FileUp aria-hidden="true" />
      <span className="hj-name">
        <strong>{file.name}</strong>
        <small>
          {t(current ? 'hujjat.current' : 'hujjat.old')}
          {until ? ` · ${t('hujjat.until', { date: until })}` : ''}
          {` · ${formatNumber(Math.max(1, file.size / 1024))} KB · `}
          {t('hujjat.uploaded', {
            name: file.uploadedBy ?? '—',
            time: formatDateTime(new Date(file.uploadedAt), language),
          })}
        </small>
      </span>
      {canOpen ? (
        <button type="button" className="btn btn-sm" disabled={pending} onClick={onOpen}>
          <Eye aria-hidden="true" />
          {pending ? t('common.loading') : t('hujjat.openOriginal')}
        </button>
      ) : (
        <span className="badge" title={t('hujjat.lockedNote')}>
          <Lock aria-hidden="true" />
          {t('hujjat.locked')}
        </span>
      )}
    </li>
  )
}

/** Asl nusxa: rasm yoki PDF. Yopilganda xotiradan o'chiriladi */
function Viewer({ file, url, onClose }: { file: DocUpload; url: string; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={file.name}
      sub={t('hujjat.viewerNote')}
      footer={
        <>
          <a className="btn" href={url} download={file.name}>
            <Download aria-hidden="true" />
            {t('hujjat.download')}
          </a>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            {t('common.close')}
          </button>
        </>
      }
    >
      <div className="hj-viewer">
        {file.mime === 'application/pdf' ? (
          <iframe src={url} title={file.name} />
        ) : (
          <img src={url} alt={file.name} />
        )}
      </div>
    </Modal>
  )
}
