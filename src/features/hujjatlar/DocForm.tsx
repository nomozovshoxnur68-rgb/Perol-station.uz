import { FileUp, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { Field } from '@/features/panels/components/Field'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { readUpload } from './api'
import { useSaveDocument } from './queries'
import { DOC_KINDS, type DocKind, type DocUpload, type StationDoc } from './types'

const REMIND = [7, 14, 30, 60, 90] as const

/**
 * Hujjat qo'shish, tuzatish yoki uzaytirish. Uzaytirishda (renew) raqam, sanalar va fayl yangidan
 * so'raladi: eski nusxa va uning sanalari tarixda qoladi.
 */
export function DocForm({
  doc,
  renew,
  kind: startKind,
  today,
  onClose,
}: {
  doc: StationDoc | null
  renew: boolean
  kind?: DocKind
  today: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const save = useSaveDocument()
  const [kind, setKind] = useState<DocKind>(doc?.kind ?? startKind ?? 'license')
  const [title, setTitle] = useState(doc?.title ?? (startKind ? t(`hujjat.kind.${startKind}`) : ''))
  const [number, setNumber] = useState(renew ? '' : (doc?.number ?? ''))
  const [issuedBy, setIssuedBy] = useState(doc?.issuedBy ?? '')
  const [issuedOn, setIssuedOn] = useState(renew ? '' : (doc?.issuedOn ?? ''))
  const [forever, setForever] = useState(!renew && doc !== null && doc.expiresOn === null)
  const [expiresOn, setExpiresOn] = useState(renew ? '' : (doc?.expiresOn ?? ''))
  const [remindDays, setRemindDays] = useState(doc?.remindDays ?? 30)
  const [note, setNote] = useState(doc?.note ?? '')
  const [file, setFile] = useState<DocUpload | null>(null)
  const [reading, setReading] = useState(false)
  const [shown, setShown] = useState(false)

  const errors = {
    title: title.trim().length < 2 ? t('validation.required') : null,
    issuedOn: !issuedOn
      ? t('validation.required')
      : issuedOn > today
        ? t('validation.dateInFuture')
        : null,
    expiresOn: forever
      ? null
      : !expiresOn
        ? t('hujjat.form.expiresRequired')
        : issuedOn && expiresOn < issuedOn
          ? t('errors.documentDates')
          : null,
    file: renew && !file ? t('hujjat.form.fileRequired') : null,
  }

  async function choose(picked: File | undefined) {
    if (!picked) return
    setReading(true)
    try {
      setFile(await readUpload(picked))
    } catch (error) {
      toast(t(`errors.${toAppError(error).code}`), true)
    } finally {
      setReading(false)
    }
  }

  function submit() {
    setShown(true)
    if (Object.values(errors).some(Boolean)) return
    save.mutate(
      {
        id: doc?.id ?? null,
        kind,
        title: title.trim(),
        number: number.trim(),
        issuedBy: issuedBy.trim(),
        issuedOn,
        expiresOn: forever ? null : expiresOn,
        remindDays,
        note: note.trim(),
        file,
      },
      {
        onSuccess: () => {
          toast(t('hujjat.form.saved'))
          onClose()
        },
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      },
    )
  }

  const heading = renew ? 'renewTitle' : doc ? 'editTitle' : 'newTitle'
  return (
    <Modal
      open
      onClose={onClose}
      title={t(`hujjat.form.${heading}`)}
      sub={t(renew ? 'hujjat.form.renewSub' : 'hujjat.form.sub')}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={save.isPending || reading}
            onClick={submit}
          >
            {save.isPending ? t('hujjat.form.saving') : t('common.save')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label={t('hujjat.form.kind')}>
          {(id) => (
            <select
              id={id}
              className="field"
              value={kind}
              onChange={(event) => setKind(event.target.value as DocKind)}
            >
              {DOC_KINDS.map((item) => (
                <option key={item} value={item}>
                  {t(`hujjat.kind.${item}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t('hujjat.form.number')}>
          {(id) => (
            <input
              id={id}
              className="field"
              value={number}
              maxLength={80}
              onChange={(event) => setNumber(event.target.value)}
            />
          )}
        </Field>
        <Field label={t('hujjat.form.title')} required error={shown ? errors.title : null} span>
          {(id) => (
            <input
              id={id}
              className="field"
              value={title}
              maxLength={160}
              autoFocus
              placeholder={t('hujjat.form.titlePlaceholder')}
              onChange={(event) => setTitle(event.target.value)}
            />
          )}
        </Field>
        <Field label={t('hujjat.form.issuedBy')} span>
          {(id) => (
            <input
              id={id}
              className="field"
              value={issuedBy}
              maxLength={160}
              placeholder={t('hujjat.form.issuedByPlaceholder')}
              onChange={(event) => setIssuedBy(event.target.value)}
            />
          )}
        </Field>
        <Field label={t('hujjat.form.issuedOn')} required error={shown ? errors.issuedOn : null}>
          {(id) => (
            <input
              id={id}
              type="date"
              className="field"
              value={issuedOn}
              max={today}
              onChange={(event) => setIssuedOn(event.target.value)}
            />
          )}
        </Field>
        <Field
          label={t('hujjat.form.expiresOn')}
          required={!forever}
          error={shown ? errors.expiresOn : null}
        >
          {(id) => (
            <input
              id={id}
              type="date"
              className="field"
              value={forever ? '' : expiresOn}
              min={issuedOn || undefined}
              disabled={forever}
              onChange={(event) => setExpiresOn(event.target.value)}
            />
          )}
        </Field>
        <label className="hj-check span2">
          <input
            type="checkbox"
            checked={forever}
            onChange={(event) => setForever(event.target.checked)}
          />
          {t('hujjat.form.forever')}
        </label>
        {forever ? null : (
          <Field label={t('hujjat.form.remind')} hint={t('hujjat.form.remindHint')} span>
            {(id) => (
              <select
                id={id}
                className="field"
                value={remindDays}
                onChange={(event) => setRemindDays(Number(event.target.value))}
              >
                {[...new Set([...REMIND, remindDays])]
                  .sort((a, b) => a - b)
                  .map((days) => (
                    <option key={days} value={days}>
                      {t('hujjat.remindText', { days })}
                    </option>
                  ))}
              </select>
            )}
          </Field>
        )}
        <Field
          label={t('hujjat.form.file')}
          required={renew}
          error={shown ? errors.file : null}
          hint={
            doc && !renew && doc.files.length > 0
              ? t('hujjat.form.fileKeep')
              : t('hujjat.form.fileHint')
          }
          span
        >
          {(id) =>
            file ? (
              <div className="hj-picked">
                <FileUp aria-hidden="true" />
                <span>
                  {file.name}
                  <small>{formatNumber(Math.max(1, (file.data.length * 3) / 4096))} KB</small>
                </span>
                <button
                  type="button"
                  className="btn btn-sm btn-icon"
                  aria-label={t('hujjat.form.fileRemove')}
                  onClick={() => setFile(null)}
                >
                  <X aria-hidden="true" />
                </button>
              </div>
            ) : (
              <label className="hj-drop">
                <FileUp aria-hidden="true" />
                {reading ? t('common.loading') : t('hujjat.form.filePick')}
                <input
                  id={id}
                  type="file"
                  accept="application/pdf,image/*"
                  disabled={reading}
                  onChange={(event) => void choose(event.target.files?.[0])}
                />
              </label>
            )
          }
        </Field>
        <Field label={t('hujjat.form.note')} span>
          {(id) => (
            <textarea
              id={id}
              className="field"
              rows={2}
              maxLength={1000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          )}
        </Field>
      </div>
    </Modal>
  )
}
