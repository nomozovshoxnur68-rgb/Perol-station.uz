import { LogIn, LogOut } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { Field } from '@/features/panels/components/Field'
import { formatTime } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { useFinishShift, useStartShift } from './queries'
import { shiftHours } from './texts'
import { POSTS, type Post, type ShiftBoard } from './types'

/** Smenani tugatish oynasi: kun davomida nima bo'lgani ixtiyoriy yoziladi */
export function FinishModal({
  shiftId,
  name,
  onClose,
}: {
  shiftId: string
  name: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const finish = useFinishShift()
  const [note, setNote] = useState('')
  return (
    <Modal
      open
      onClose={onClose}
      title={t('team.shift.finishTitle')}
      sub={t('team.shift.finishSub', { name })}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={finish.isPending}
            onClick={() =>
              finish.mutate(
                { id: shiftId, note: note.trim() || null },
                {
                  onSuccess: () => {
                    toast(t('team.shift.finished'))
                    onClose()
                  },
                  onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
                },
              )
            }
          >
            <LogOut aria-hidden="true" />
            {finish.isPending ? t('common.loading') : t('team.shift.finish')}
          </button>
        </>
      }
    >
      <Field label={t('team.shift.finishNote')} hint={t('team.shift.finishNoteHint')}>
        {(id) => (
          <textarea
            id={id}
            className="field"
            rows={3}
            maxLength={300}
            data-autofocus
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        )}
      </Field>
    </Modal>
  )
}

/** Xodimning o'z smenasi: "Ishni boshladim" / "Ishni tugatdim". Xodimga bog'lanmagan akkauntda ko'rinmaydi */
export function MyShift({ board }: { board: ShiftBoard }) {
  const { t } = useTranslation()
  const toast = useToast()
  const start = useStartShift()
  const [post, setPost] = useState<Post | ''>('')
  const [finishing, setFinishing] = useState(false)
  const { me } = board
  if (!me) return null
  const open = board.shifts.find((shift) => shift.id === me.openShift)
  const next = board.shifts.find(
    (shift) => shift.employeeId === me.id && (shift.state === 'planned' || shift.state === 'late'),
  )

  return (
    <div className={me.openShift ? 'jm-me on' : 'jm-me'}>
      <div>
        <strong>{t(me.openShift ? 'team.me.working' : 'team.me.notWorking')}</strong>
        <span className="muted sm">
          {open?.openedAt
            ? t('team.me.since', {
                time: formatTime(new Date(open.openedAt)),
                post: t(`team.post.${open.post}`),
              })
            : next
              ? t('team.me.next', { hours: shiftHours(next), post: t(`team.post.${next.post}`) })
              : t('team.me.noPlan')}
        </span>
      </div>
      {me.openShift ? (
        <button type="button" className="btn" onClick={() => setFinishing(true)}>
          <LogOut aria-hidden="true" />
          {t('team.me.finish')}
        </button>
      ) : (
        <div className="btn-row">
          {next ? null : (
            <select
              className="field"
              aria-label={t('team.shift.post')}
              value={post}
              onChange={(event) => setPost(event.target.value as Post | '')}
            >
              <option value="">{t('team.shift.postAuto')}</option>
              {POSTS.map((value) => (
                <option key={value} value={value}>
                  {t(`team.post.${value}`)}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            className="btn btn-primary"
            disabled={start.isPending}
            onClick={() =>
              start.mutate(
                { employeeId: null, post: post || null },
                {
                  onSuccess: () => toast(t('team.shift.started')),
                  onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
                },
              )
            }
          >
            <LogIn aria-hidden="true" />
            {start.isPending ? t('common.loading') : t('team.me.start')}
          </button>
        </div>
      )}
      {finishing && me.openShift ? (
        <FinishModal
          shiftId={me.openShift}
          name={me.fullName}
          onClose={() => setFinishing(false)}
        />
      ) : null}
    </div>
  )
}
