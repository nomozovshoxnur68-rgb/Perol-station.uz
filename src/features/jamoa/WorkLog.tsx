import { Camera, NotebookPen, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '@/features/admin/toast'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useLanguage } from '@/i18n/useLanguage'
import { formatTime } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { useAddWorkNote, useDeleteWorkLog } from './queries'
import { useMinutesText } from './texts'
import { ACTIVITIES, type Activity, type WorkLog } from './types'

/** Ish turlari: nima qancha davom etdi (kamera yozuvidan) */
export function ActivityBars({
  items,
}: {
  items: readonly { activity: Activity; minutes: number }[]
}) {
  const { t } = useTranslation()
  const minutesText = useMinutesText()
  const total = items.reduce((sum, item) => sum + item.minutes, 0)
  const top = Math.max(1, ...items.map((item) => item.minutes))
  return (
    <ul className="jm-bars">
      {items.map((item) => (
        <li key={item.activity}>
          <span>{t(`team.activity.${item.activity}`)}</span>
          <i aria-hidden="true">
            <b style={{ width: `${(item.minutes / top) * 100}%` }} />
          </i>
          <span className="num">
            {minutesText(item.minutes)}
            <small>{total > 0 ? ` · ${Math.round((item.minutes / total) * 100)}%` : ''}</small>
          </span>
        </li>
      ))}
    </ul>
  )
}

/** Ish jurnali: kamera va odamlar yozgan qaydlar, yangisi yuqorida */
export function WorkLogList({
  logs,
  nameOf,
}: {
  logs: readonly WorkLog[]
  /** Umumiy jurnalda — kimning smenasi ekani */
  nameOf?: (log: WorkLog) => string | null
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const profile = useCurrentProfile()
  const minutesText = useMinutesText()
  const remove = useDeleteWorkLog()
  const canDelete = can(profile, 'shifts', 'delete')
  return (
    <ol className="jm-log">
      {logs.map((log) => {
        const start = new Date(log.startedAt)
        const minutes = (new Date(log.endedAt).getTime() - start.getTime()) / 60_000
        const Icon = log.source === 'camera' ? Camera : NotebookPen
        const details = [
          log.source === 'camera' ? (log.cameraName ?? t('team.log.camera')) : t('team.log.manual'),
          t(`team.post.${log.post}`),
          nameOf?.(log),
          log.people !== null && log.people > 1 ? t('team.log.people', { n: log.people }) : null,
          log.confidence !== null ? t('team.log.confidence', { n: log.confidence }) : null,
        ].filter(Boolean)
        return (
          <li key={log.id} className={log.activity === 'absent' ? 'away' : undefined}>
            <time dateTime={log.startedAt}>{formatTime(start)}</time>
            <span>
              <strong>
                {t(`team.activity.${log.activity}`)}
                {minutes >= 1 ? <small> · {minutesText(minutes)}</small> : null}
              </strong>
              {log.note ? <span>{language === 'ru' ? log.note.ru : log.note.uz}</span> : null}
              <span className="muted sm">
                <Icon aria-hidden="true" />
                {details.join(' · ')}
              </span>
            </span>
            {canDelete ? (
              <button
                type="button"
                className="btn btn-sm btn-icon"
                disabled={remove.isPending}
                onClick={() =>
                  remove.mutate(log.id, {
                    onSuccess: () => toast(t('admin.crud.deleted')),
                    onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
                  })
                }
                aria-label={t('team.log.remove', { time: formatTime(start) })}
                title={t('team.log.wrong')}
              >
                <Trash2 aria-hidden="true" />
              </button>
            ) : null}
          </li>
        )
      })}
    </ol>
  )
}

/** Qo'lda qayd: kamera ko'rmagan ish ham jurnalga tushadi */
export function WorkNoteForm({ shiftId }: { shiftId: string }) {
  const { t } = useTranslation()
  const toast = useToast()
  const add = useAddWorkNote()
  const [text, setText] = useState('')
  const [activity, setActivity] = useState<Activity>('other')
  const ready = text.trim().length >= 2
  return (
    <form
      className="jm-note-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (!ready) return
        add.mutate(
          { shiftId, text: text.trim(), activity },
          {
            onSuccess: () => {
              setText('')
              toast(t('team.log.added'))
            },
            onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
          },
        )
      }}
    >
      <select
        className="field"
        aria-label={t('team.log.kind')}
        value={activity}
        onChange={(event) => setActivity(event.target.value as Activity)}
      >
        {ACTIVITIES.filter((value) => value !== 'absent' && value !== 'phone').map((value) => (
          <option key={value} value={value}>
            {t(`team.activity.${value}`)}
          </option>
        ))}
      </select>
      <input
        className="field"
        aria-label={t('team.log.text')}
        placeholder={t('team.log.placeholder')}
        maxLength={500}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <button type="submit" className="btn" disabled={!ready || add.isPending}>
        {t('team.log.add')}
      </button>
    </form>
  )
}
