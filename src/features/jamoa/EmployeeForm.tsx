import { Camera, Trash2 } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal, Seg, Switch } from '@/features/admin/kit'
import { initial, useToast } from '@/features/admin/toast'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { Field } from '@/features/panels/components/Field'
import { toDateKey } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { toPhoto } from '@/lib/image'
import { useNow } from '@/lib/useNow'
import {
  emptyToNull,
  parseDecimal,
  validateDecimal,
  validatePhone,
  type ValidationCode,
} from '@/lib/validation'
import { ageOn, birthDateFromPinfl, cleanDocNumber, formatPhone, spanBetween } from './calc'
import { useAccounts, usePhotos, useSaveEmployee } from './queries'
import { useSpanText } from './texts'
import {
  DOC_TYPES,
  POSITIONS,
  RATE_KINDS,
  type DocType,
  type Employee,
  type Position,
  type RateKind,
} from './types'

interface Draft {
  fullName: string
  position: Position
  jobTitle: string
  phone: string
  hiredOn: string
  active: boolean
  leftOn: string
  profileId: string
  notes: string
  noticed: boolean
  noticeOn: string
  birthDate: string
  docType: DocType
  docNumber: string
  docIssuedOn: string
  docExpiresOn: string
  docIssuedBy: string
  pinfl: string
  address: string
  emergencyName: string
  emergencyPhone: string
  rateKind: RateKind
  rateAmount: string
  ratePercent: string
  rateWorkDays: string
}

function draftOf(employee: Employee | null, today: string): Draft {
  const personal = employee?.personal
  return {
    fullName: employee?.fullName ?? '',
    position: employee?.position ?? 'operator',
    jobTitle: employee?.jobTitle ?? '',
    phone: employee?.phone ?? '+998 ',
    hiredOn: employee ? (employee.hiredOn ?? '') : today,
    active: employee?.isActive ?? true,
    leftOn: employee?.leftOn ?? '',
    profileId: employee?.profileId ?? '',
    notes: employee?.notes ?? '',
    noticed: Boolean(employee?.cameraNoticeOn),
    noticeOn: employee?.cameraNoticeOn ?? today,
    birthDate: personal?.birthDate ?? '',
    docType: personal?.docType ?? 'id_card',
    docNumber: personal?.docNumber ?? '',
    docIssuedOn: personal?.docIssuedOn ?? '',
    docExpiresOn: personal?.docExpiresOn ?? '',
    docIssuedBy: personal?.docIssuedBy ?? '',
    pinfl: personal?.pinfl ?? '',
    address: personal?.address ?? '',
    emergencyName: personal?.emergencyName ?? '',
    emergencyPhone: personal?.emergencyPhone ?? '',
    rateKind: 'month',
    rateAmount: '',
    ratePercent: '',
    rateWorkDays: '',
  }
}

/** "+998 " — hali yozilmagan raqam */
const phoneOrNull = (value: string) =>
  value.replace(/\D/g, '') === '998' ? null : emptyToNull(formatPhone(value))

type ErrorCode = ValidationCode | 'pinflInvalid' | 'docInvalid' | 'tooYoung' | 'dateOrder'

function Section({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <section className="jm-section">
      <h4>{title}</h4>
      {sub ? <p className="muted sm">{sub}</p> : null}
      <div className="form-grid">{children}</div>
    </section>
  )
}

/** Xodim qo'shish yoki tahrirlash: rasm, lavozim, hujjatlar, maosh — hammasi bitta oynada */
export function EmployeeForm({
  employee,
  onClose,
  onSaved,
}: {
  /** null — yangi xodim */
  employee: Employee | null
  onClose: () => void
  onSaved?: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const profile = useCurrentProfile()
  const spanText = useSpanText()
  const today = toDateKey(useNow())
  const save = useSaveEmployee()
  const photos = usePhotos()
  // Hujjatni tuzatish — "o'zgartirish", yangi kartada — "qo'shish" ruxsati bilan
  const canDocs = can(profile, 'employees', employee ? 'edit' : 'create')
  const canPay = !employee && can(profile, 'payroll', 'create')
  const accounts = useAccounts(canDocs)
  const [draft, setDraft] = useState(() => draftOf(employee, today))
  const [photo, setPhoto] = useState<string | null | undefined>(undefined)
  const [shown, setShown] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const set = (patch: Partial<Draft>) => setDraft((old) => ({ ...old, ...patch }))

  const image = photo === undefined ? (employee ? photos.data?.[employee.id] : undefined) : photo
  const pastDate = (value: string): ErrorCode | null =>
    value && value > today ? 'dateInFuture' : null
  const phoneError = (value: string) => (phoneOrNull(value) === null ? null : validatePhone(value))

  const errors: Partial<Record<keyof Draft, ErrorCode | null>> = {
    fullName: draft.fullName.trim().length < 3 ? 'required' : null,
    phone: phoneError(draft.phone),
    leftOn:
      !draft.active && draft.leftOn && draft.hiredOn && draft.leftOn < draft.hiredOn
        ? 'dateOrder'
        : null,
    noticeOn: draft.noticed ? (draft.noticeOn ? pastDate(draft.noticeOn) : 'required') : null,
    ...(canDocs
      ? {
          birthDate:
            pastDate(draft.birthDate) ??
            (draft.birthDate && ageOn(draft.birthDate, today) < 14 ? 'tooYoung' : null),
          docNumber:
            draft.docNumber && !/^[A-Z0-9]{4,20}$/.test(cleanDocNumber(draft.docNumber))
              ? 'docInvalid'
              : null,
          docIssuedOn: pastDate(draft.docIssuedOn),
          docExpiresOn:
            draft.docIssuedOn && draft.docExpiresOn && draft.docExpiresOn <= draft.docIssuedOn
              ? 'dateOrder'
              : null,
          pinfl: draft.pinfl && !/^\d{14}$/.test(draft.pinfl) ? 'pinflInvalid' : null,
          emergencyPhone: phoneError(draft.emergencyPhone),
        }
      : {}),
    ...(canPay
      ? {
          rateAmount: validateDecimal(draft.rateAmount, {
            required: false,
            max: 1_000_000_000,
            decimals: 2,
          }),
          ratePercent: validateDecimal(draft.ratePercent, {
            required: false,
            max: 20,
            decimals: 2,
          }),
          rateWorkDays:
            draft.rateKind === 'month'
              ? validateDecimal(draft.rateWorkDays, { required: false, max: 31, decimals: 0 })
              : null,
        }
      : {}),
  }
  const invalid = Object.values(errors).some(Boolean)
  const errorOf = (key: keyof Draft) => {
    const code = errors[key]
    if (!shown || !code) return null
    switch (code) {
      case 'pinflInvalid':
      case 'docInvalid':
      case 'tooYoung':
      case 'dateOrder':
        return t(`team.form.errors.${code}`)
      default:
        return t(`validation.${code}`)
    }
  }

  async function choose(chosen: File | undefined) {
    if (!chosen) return
    try {
      setPhoto(await toPhoto(chosen))
    } catch (error) {
      toast(t(`errors.${toAppError(error).code}`), true)
    }
  }

  function submit() {
    setShown(true)
    if (invalid) {
      toast(t('team.form.check'), true)
      return
    }
    const amount = parseDecimal(draft.rateAmount)
    const percent = parseDecimal(draft.ratePercent) ?? 0
    save.mutate(
      {
        id: employee?.id ?? null,
        card: {
          fullName: draft.fullName.trim().replace(/\s+/g, ' '),
          position: draft.position,
          jobTitle: emptyToNull(draft.jobTitle),
          phone: phoneOrNull(draft.phone),
          profileId: draft.profileId || null,
          hiredOn: draft.hiredOn || null,
          leftOn: draft.active ? null : draft.leftOn || today,
          cameraNoticeOn: draft.noticed ? draft.noticeOn : null,
          isActive: draft.active,
          notes: emptyToNull(draft.notes),
        },
        personal: canDocs
          ? {
              birthDate: draft.birthDate || null,
              docType: draft.docType,
              docNumber: emptyToNull(cleanDocNumber(draft.docNumber)),
              docIssuedOn: draft.docIssuedOn || null,
              docExpiresOn: draft.docExpiresOn || null,
              docIssuedBy: emptyToNull(draft.docIssuedBy),
              pinfl: draft.pinfl || null,
              address: emptyToNull(draft.address),
              emergencyName: emptyToNull(draft.emergencyName),
              emergencyPhone: phoneOrNull(draft.emergencyPhone),
            }
          : null,
        photo,
        rate:
          canPay && (amount || percent)
            ? {
                // Ishga kirgan kunidan: birinchi oylik ham to'g'ri chiqadi
                startsOn: draft.hiredOn || today,
                kind: draft.rateKind,
                amount: amount ?? 0,
                salesPercent: percent,
                overtimeRate: 0,
                workDays:
                  draft.rateKind === 'month' ? parseDecimal(draft.rateWorkDays) || null : null,
                note: null,
              }
            : null,
      },
      {
        onSuccess: () => {
          toast(t(employee ? 'team.form.updated' : 'team.form.added'))
          onSaved?.()
          onClose()
        },
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      },
    )
  }

  const text = (
    key:
      | 'fullName'
      | 'jobTitle'
      | 'phone'
      | 'docNumber'
      | 'docIssuedBy'
      | 'pinfl'
      | 'address'
      | 'emergencyName'
      | 'emergencyPhone'
      | 'rateAmount'
      | 'ratePercent'
      | 'rateWorkDays',
    label: string,
    options: {
      required?: boolean
      span?: boolean
      hint?: ReactNode
      maxLength?: number
      placeholder?: string
      inputMode?: 'tel' | 'numeric' | 'decimal'
      focus?: boolean
      clean?: (value: string) => Partial<Draft>
      onBlur?: () => void
    } = {},
  ) => (
    <Field
      label={label}
      error={errorOf(key)}
      required={options.required}
      span={options.span}
      hint={options.hint}
    >
      {(id) => (
        <input
          id={id}
          className="field"
          data-autofocus={options.focus || undefined}
          autoComplete="off"
          maxLength={options.maxLength}
          placeholder={options.placeholder}
          inputMode={options.inputMode}
          value={draft[key]}
          aria-invalid={Boolean(errorOf(key)) || undefined}
          onChange={(event) =>
            set(options.clean?.(event.target.value) ?? { [key]: event.target.value })
          }
          onBlur={options.onBlur}
        />
      )}
    </Field>
  )
  const date = (
    key: 'hiredOn' | 'leftOn' | 'noticeOn' | 'birthDate' | 'docIssuedOn' | 'docExpiresOn',
    label: string,
    options: { max?: string; hint?: ReactNode } = {},
  ) => (
    <Field label={label} error={errorOf(key)} hint={options.hint}>
      {(id) => (
        <input
          id={id}
          type="date"
          className="field"
          max={options.max}
          value={draft[key]}
          aria-invalid={Boolean(errorOf(key)) || undefined}
          onChange={(event) => set({ [key]: event.target.value })}
        />
      )}
    </Field>
  )

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={t(employee ? 'team.form.editTitle' : 'team.form.newTitle')}
      sub={t('team.form.sub')}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={submit}
            disabled={save.isPending}
          >
            {save.isPending ? t('common.loading') : t('common.save')}
          </button>
        </>
      }
    >
      <div className="jm-form">
        <div className="jm-form-photo">
          <button
            type="button"
            className="jm-photo"
            onClick={() => file.current?.click()}
            aria-label={t(image ? 'team.form.photoChange' : 'team.form.photoAdd')}
          >
            {image ? <img src={image} alt="" /> : <span>{initial(draft.fullName)}</span>}
            <i>
              <Camera aria-hidden="true" />
            </i>
          </button>
          <div>
            <button type="button" className="btn btn-sm" onClick={() => file.current?.click()}>
              <Camera aria-hidden="true" />
              {t(image ? 'team.form.photoChange' : 'team.form.photoAdd')}
            </button>
            {image ? (
              <button
                type="button"
                className="btn btn-sm btn-icon btn-danger"
                onClick={() => setPhoto(null)}
                aria-label={t('team.form.photoRemove')}
              >
                <Trash2 aria-hidden="true" />
              </button>
            ) : null}
            <p className="muted sm">{t('team.form.photoHint')}</p>
          </div>
          <input
            ref={file}
            type="file"
            accept="image/*"
            hidden
            onChange={(event) => {
              void choose(event.target.files?.[0])
              event.target.value = ''
            }}
          />
        </div>

        <div className="lbl">{t('team.form.position')}</div>
        <div className="jm-chips" role="group" aria-label={t('team.form.position')}>
          {POSITIONS.map((value) => (
            <button
              key={value}
              type="button"
              className={draft.position === value ? 'on' : undefined}
              aria-pressed={draft.position === value}
              onClick={() => set({ position: value })}
            >
              {t(`team.position.${value}`)}
            </button>
          ))}
        </div>

        <Section title={t('team.form.main')}>
          {text('fullName', t('team.form.fullName'), {
            required: true,
            maxLength: 120,
            placeholder: t('team.form.fullNamePlaceholder'),
            focus: !employee,
          })}
          {text('phone', t('team.form.phone'), {
            maxLength: 30,
            inputMode: 'tel',
            onBlur: () =>
              set({
                phone: phoneOrNull(draft.phone) === null ? '+998 ' : formatPhone(draft.phone),
              }),
          })}
          {text('jobTitle', t('team.form.jobTitle'), {
            maxLength: 80,
            placeholder: t('team.form.jobTitlePlaceholder'),
          })}
          {date('hiredOn', t('team.form.hiredOn'), {
            hint:
              draft.hiredOn && draft.hiredOn <= today
                ? t('team.form.works', { span: spanText(spanBetween(draft.hiredOn, today)) })
                : undefined,
          })}
        </Section>

        {canDocs ? (
          <Section title={t('team.form.documents')} sub={t('team.form.documentsSub')}>
            <div className="span2">
              <Seg<DocType>
                label={t('team.form.docType')}
                value={draft.docType}
                onChange={(docType) => set({ docType })}
                options={DOC_TYPES.map((value) => ({ value, label: t(`team.doc.${value}`) }))}
              />
            </div>
            {text('docNumber', t('team.form.docNumber'), {
              maxLength: 24,
              placeholder: 'AD 1234567',
              clean: (value) => ({ docNumber: value.toUpperCase() }),
            })}
            {text('pinfl', t('team.form.pinfl'), {
              maxLength: 14,
              inputMode: 'numeric',
              hint: t('team.form.pinflHint'),
              clean: (value) => {
                const pinfl = value.replace(/\D/g, '')
                // JSHSHIR ichida tug'ilgan sana bor — qayta yozish shart emas
                const birthDate = draft.birthDate ? null : birthDateFromPinfl(pinfl)
                return birthDate ? { pinfl, birthDate } : { pinfl }
              },
            })}
            {date('birthDate', t('team.form.birthDate'), {
              max: today,
              hint:
                draft.birthDate && draft.birthDate <= today
                  ? t('team.age', { n: ageOn(draft.birthDate, today) })
                  : undefined,
            })}
            {text('docIssuedBy', t('team.form.docIssuedBy'), { maxLength: 160 })}
            {date('docIssuedOn', t('team.form.docIssuedOn'), { max: today })}
            {date('docExpiresOn', t('team.form.docExpiresOn'), {
              hint: t('team.form.docExpiresHint'),
            })}
            {text('address', t('team.form.address'), { span: true, maxLength: 300 })}
            {text('emergencyName', t('team.form.emergencyName'), {
              maxLength: 120,
              placeholder: t('team.form.emergencyPlaceholder'),
            })}
            {text('emergencyPhone', t('team.form.emergencyPhone'), {
              maxLength: 30,
              inputMode: 'tel',
              placeholder: '+998 90 123 45 67',
            })}
          </Section>
        ) : null}

        {canPay ? (
          <Section title={t('team.form.salary')} sub={t('team.form.salarySub')}>
            <div className="span2">
              <Seg<RateKind>
                label={t('team.form.salary')}
                value={draft.rateKind}
                onChange={(rateKind) => set({ rateKind })}
                options={RATE_KINDS.map((value) => ({ value, label: t(`team.rate.${value}`) }))}
              />
            </div>
            {text('rateAmount', t(`team.rate.amount.${draft.rateKind}`), {
              inputMode: 'decimal',
              placeholder: draft.rateKind === 'month' ? '4 000 000' : '150 000',
            })}
            {text('ratePercent', t('team.rate.percent'), {
              inputMode: 'decimal',
              placeholder: '0',
              hint: t('team.rate.percentHint'),
            })}
            {draft.rateKind === 'month'
              ? text('rateWorkDays', t('team.rate.workDays'), {
                  inputMode: 'numeric',
                  placeholder: '26',
                  hint: t('team.rate.workDaysHint'),
                  span: true,
                })
              : null}
          </Section>
        ) : null}

        <Section title={t('team.form.work')}>
          <Field label={t('team.form.account')} hint={t('team.form.accountHint')} span>
            {(id) => (
              <select
                id={id}
                className="field"
                value={draft.profileId}
                onChange={(event) => set({ profileId: event.target.value })}
              >
                <option value="">{t('team.form.accountNone')}</option>
                {draft.profileId &&
                !accounts.data?.some((account) => account.id === draft.profileId) ? (
                  <option value={draft.profileId}>{t('team.form.accountLinked')}</option>
                ) : null}
                {accounts.data?.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.email ? `${account.name} · ${account.email}` : account.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <div className="span2 jm-switch">
            <Switch
              checked={draft.noticed}
              onChange={(noticed) => set({ noticed })}
              label={t('team.form.notice')}
            />
            <span>
              <strong>{t('team.form.notice')}</strong>
              <span className="muted sm">{t('team.form.noticeHint')}</span>
            </span>
          </div>
          {draft.noticed ? date('noticeOn', t('team.form.noticeOn'), { max: today }) : null}
          {employee ? (
            <div className="span2 jm-switch">
              <Switch
                checked={draft.active}
                onChange={(active) => set({ active })}
                label={t('team.form.active')}
              />
              <span>
                <strong>{t('team.form.active')}</strong>
                <span className="muted sm">{t('team.form.activeHint')}</span>
              </span>
            </div>
          ) : null}
          {draft.active ? null : date('leftOn', t('team.form.leftOn'), { max: today })}
          <Field label={t('team.form.notes')} span>
            {(id) => (
              <textarea
                id={id}
                className="field"
                rows={2}
                maxLength={500}
                value={draft.notes}
                onChange={(event) => set({ notes: event.target.value })}
              />
            )}
          </Field>
        </Section>
      </div>
    </Modal>
  )
}
