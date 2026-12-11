import { Dices, KeyRound, LoaderCircle, RotateCcw, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  applyOverrides,
  cellAllowed,
  PERMISSION_ACTIONS,
  PERMISSION_MODULES,
  roleMayHave,
  type ConfigurableRole,
  type PermAction,
  type PermModule,
  type PermOverride,
} from '@/features/auth/permissions'
import { ASSIGNABLE_ROLES, type AppRole } from '@/features/auth/types'
import { toAppError } from '@/lib/errors'
import {
  emptyToNull,
  PASSWORD_MIN_LENGTH,
  validatePassword,
  validateEmail,
  validatePhone,
  validateRequired,
} from '@/lib/validation'
import {
  isEmptyOverride,
  normalizeFlags,
  useCreateUser,
  useDeleteUser,
  useResetPassword,
  useRoleMatrix,
  useSaveUserOverride,
  useUserOverrides,
} from './access'
import { useCurrentBranch } from '@/components/layout/branch'
import { useBranches } from '@/features/customer/queries'
import { BranchPicker, StationSelect } from './BranchStaffBoxes'
import { defaultBranches, needsBranch, useSetUserStation } from './branchStaff'
import { focusFirstError } from './focusError'
import { ConfirmModal, Modal, Skel, Switch } from './kit'
import { useStations } from './stations'
import { useToast } from './toast'
import type { AdminUser } from './types'

/**
 * Tasodifiy parol: chalkashtiradigan belgilarsiz (0/O, 1/l/I).
 * Parol talabiga (harf + raqam) mos kelmaguncha qayta yaratiladi.
 */
function generatePassword(length = 12): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  for (;;) {
    const bytes = new Uint32Array(length)
    crypto.getRandomValues(bytes)
    const password = Array.from(bytes, (value) => alphabet[value % alphabet.length]).join('')
    if (validatePassword(password) === null) return password
  }
}

// ─── Alohida ruxsatlar ───────────────────────────────────────────────────────

/**
 * Bitta odamning ruxsatlari. Belgi — haqiqiy holat (rol + istisno).
 * Rangli belgi — roldan farq qiladi (shu odam uchun alohida berilgan yoki olingan).
 * Rol bilan bir xil holatga qaytarilsa — istisno o'zi o'chadi.
 */
export function UserPermissionsBox({ user }: { user: AdminUser }) {
  const { t } = useTranslation()
  const toast = useToast()
  const matrix = useRoleMatrix()
  const overrides = useUserOverrides(user.role === 'admin' ? null : user.id)
  const save = useSaveUserOverride()

  if (user.role === 'admin') {
    return (
      <div className="box">
        <h4>{t('admin.perm.userTitle')}</h4>
        <div className="muted sm">{t('admin.perm.adminAll')}</div>
      </div>
    )
  }

  const role = user.role as ConfigurableRole
  const base = matrix.data?.[role]
  const own = overrides.data ?? {}
  const effective = base ? applyOverrides(base, own) : null
  const changed = PERMISSION_MODULES.filter((module) => !isEmptyOverride(own[module]))

  function onError(error: unknown) {
    toast(t(`errors.${toAppError(error).code}`), true)
  }

  function toggle(module: PermModule, action: PermAction, value: boolean) {
    if (!base || !effective) return
    const flags = normalizeFlags({ ...effective[module], [action]: value }, action)
    // Rol bilan bir xil bo'lsa — null (rol bo'yicha), farq qilsa — alohida qiymat
    const override = Object.fromEntries(
      PERMISSION_ACTIONS.map((item) => [
        item,
        flags[item] === base[module][item] ? null : flags[item],
      ]),
    ) as PermOverride
    save.mutate({ userId: user.id, module, override }, { onError })
  }

  function resetAll() {
    const empty: PermOverride = {
      view: null,
      create: null,
      edit: null,
      delete: null,
      admin: null,
      all: null,
    }
    for (const module of changed) {
      save.mutate({ userId: user.id, module, override: empty }, { onError })
    }
    toast(t('admin.perm.userResetDone'))
  }

  return (
    <div className="box">
      <div className="perm-box-head">
        <h4>{t('admin.perm.userTitle')}</h4>
        {changed.length > 0 ? (
          <button type="button" className="btn btn-sm" onClick={resetAll}>
            <RotateCcw aria-hidden="true" />
            {t('admin.perm.userReset')}
          </button>
        ) : null}
      </div>
      <div className="hint" style={{ marginTop: 0, marginBottom: 10 }}>
        {t('admin.perm.userHint', { role: t(`roles.${role}`) })}
      </div>
      {matrix.isPending || overrides.isPending ? (
        <Skel height={300} />
      ) : matrix.isError || overrides.isError || !base || !effective ? (
        <div className="alert warn">
          {t(`errors.${toAppError(matrix.error ?? overrides.error).code}`)}
        </div>
      ) : (
        <div className="table-wrap">
          <table className="tbl perm-tbl compact">
            <thead>
              <tr>
                <th scope="col">{t('admin.roles.modules')}</th>
                {PERMISSION_ACTIONS.map((action) => (
                  <th key={action} scope="col" className="perm-col">
                    {t(`admin.perm.actions.${action}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PERMISSION_MODULES.map((module) => {
                const locked = !roleMayHave(role, module)
                return (
                  <tr key={module} className={locked ? 'perm-locked' : undefined}>
                    <th scope="row" className="perm-name">
                      <strong>{t(`admin.perm.modules.${module}`)}</strong>
                      {locked ? (
                        <span className="muted sm">{t('admin.perm.panelLocked')}</span>
                      ) : null}
                    </th>
                    {PERMISSION_ACTIONS.map((action) => {
                      const special = own[module]?.[action] != null
                      if (!cellAllowed(role, module, action)) {
                        return (
                          <td key={action} className="perm-col">
                            <span className="muted" aria-hidden="true">
                              —
                            </span>
                          </td>
                        )
                      }
                      return (
                        <td key={action} className="perm-col">
                          <input
                            type="checkbox"
                            className={special ? 'perm-check special' : 'perm-check'}
                            checked={effective[module][action]}
                            onChange={(event) => toggle(module, action, event.target.checked)}
                            aria-label={`${t(`admin.perm.modules.${module}`)} — ${t(`admin.perm.actions.${action}`)}${special ? ` (${t('admin.perm.special')})` : ''}`}
                          />
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="perm-legend">
        <span className="perm-swatch special" aria-hidden="true" />
        <span>{t('admin.perm.legend')}</span>
      </div>
    </div>
  )
}

// ─── Akkaunt: parol va o'chirish ─────────────────────────────────────────────

function PasswordField({
  id,
  value,
  onChange,
  error,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  error?: string
}) {
  const { t } = useTranslation()
  return (
    <>
      <div className="input-row">
        <input
          id={id}
          className="field"
          type="text"
          autoComplete="new-password"
          spellCheck={false}
          value={value}
          maxLength={72}
          aria-invalid={error ? true : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
        <button
          type="button"
          className="btn"
          onClick={() => onChange(generatePassword())}
          title={t('admin.accounts.generate')}
        >
          <Dices aria-hidden="true" />
          <span className="hide-sm">{t('admin.accounts.generate')}</span>
        </button>
      </div>
      {error ? (
        <div className="err">{error}</div>
      ) : (
        <div className="hint">{t('admin.accounts.passwordHint', { min: PASSWORD_MIN_LENGTH })}</div>
      )}
    </>
  )
}

export function UserAccountBox({
  user,
  isSelf,
  onDeleted,
}: {
  user: AdminUser
  isSelf: boolean
  onDeleted: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const reset = useResetPassword()
  const remove = useDeleteUser()
  const [resetOpen, setResetOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string>()
  const name = user.fullName || user.email || '—'

  function openReset() {
    setPassword(generatePassword())
    setError(undefined)
    setResetOpen(true)
  }

  function submitReset(event: FormEvent) {
    event.preventDefault()
    const problem = validatePassword(password)
    if (problem) {
      setError(t(`validation.${problem}`, { min: PASSWORD_MIN_LENGTH }))
      return
    }
    reset.mutate(
      { userId: user.id, password },
      {
        onSuccess: () => {
          setResetOpen(false)
          toast(t('admin.accounts.passwordSaved'))
        },
        onError: (failure) => setError(t(`errors.${toAppError(failure).code}`)),
      },
    )
  }

  function confirmDelete() {
    remove.mutate(user.id, {
      onSuccess: () => {
        setDeleteOpen(false)
        toast(t('admin.accounts.deleted', { name }))
        onDeleted()
      },
      onError: (failure) => {
        setDeleteOpen(false)
        toast(t(`errors.${toAppError(failure).code}`), true)
      },
    })
  }

  return (
    <div className="box">
      <h4>{t('admin.accounts.title')}</h4>
      <div className="btn-row">
        <button type="button" className="btn btn-sm" onClick={openReset}>
          <KeyRound aria-hidden="true" />
          {t('admin.accounts.resetPassword')}
        </button>
        <button
          type="button"
          className="btn btn-sm btn-danger"
          onClick={() => setDeleteOpen(true)}
          disabled={isSelf}
          title={isSelf ? t('admin.accounts.cannotDeleteSelf') : undefined}
        >
          <Trash2 aria-hidden="true" />
          {t('admin.accounts.delete')}
        </button>
      </div>
      <div className="hint">{t('admin.accounts.hint')}</div>

      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title={t('admin.accounts.resetPassword')}
        sub={name}
      >
        <form onSubmit={submitReset} noValidate>
          <label className="lbl" htmlFor="reset-password">
            {t('admin.accounts.newPassword')}
          </label>
          <PasswordField
            id="reset-password"
            value={password}
            onChange={(value) => {
              setPassword(value)
              setError(undefined)
            }}
            error={error}
          />
          <div className="alert info" style={{ margin: '14px 0 0' }}>
            {t('admin.accounts.passwordShare')}
          </div>
          <div className="modal-actions">
            <button type="button" className="btn" onClick={() => setResetOpen(false)}>
              {t('common.cancel')}
            </button>
            <button type="submit" className="btn btn-primary" disabled={reset.isPending}>
              {reset.isPending ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : null}
              {t('common.save')}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={deleteOpen}
        title={t('admin.accounts.delete')}
        body={t('admin.accounts.deleteConfirm', { name })}
        confirmLabel={t('admin.accounts.delete')}
        danger
        pending={remove.isPending}
        onConfirm={confirmDelete}
        onClose={() => setDeleteOpen(false)}
      />
    </div>
  )
}

// ─── Yangi foydalanuvchi ─────────────────────────────────────────────────────

interface CreateErrors {
  fullName?: string
  email?: string
  password?: string
  phone?: string
  station?: string
  branch?: string
  form?: string
}

/**
 * Yangi xodim akkaunti: email, parol, rol va ishlaydigan zapravkasi (shoxobchalari bilan).
 * Xodim keyin saytga shu email, zapravkaning STIRi va parol bilan kiradi.
 */
export function CreateUserModal({
  open,
  stationId: initialStation,
  onClose,
  onCreated,
}: {
  open: boolean
  /** Zapravka kartasidan ochilganda — o'sha zapravka tanlanib turadi */
  stationId?: string
  onClose: () => void
  onCreated: (userId: string | null) => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const create = useCreateUser()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState(() => generatePassword())
  const [phone, setPhone] = useState('')
  const [role, setRole] = useState<AppRole>('cashier')
  const [isActive, setIsActive] = useState(true)
  const [errors, setErrors] = useState<CreateErrors>({})
  const [serverMissing, setServerMissing] = useState(false)
  // Qaysi zapravkada (boshida — hozir tanlangani) va uning qaysi shoxobcha(lar)ida ishlaydi
  const currentStation = useCurrentBranch()?.stationId
  const stations = useStations(open)
  const branches = useBranches()
  const assign = useSetUserStation()
  const [pickedStation, setPickedStation] = useState<string | null>(null)
  const [branchIds, setBranchIds] = useState<string[] | null>(null)
  const station = (stations.data ?? []).find(
    (item) => item.id === (pickedStation ?? initialStation ?? currentStation),
  )
  const branchList = (branches.data ?? []).filter((branch) => branch.stationId === station?.id)
  const chosenBranches = branchIds ?? (station ? defaultBranches(branchList, station.id) : [])
  const showBranches = needsBranch(role) && branchList.length > 0
  const pending = create.isPending || assign.isPending

  function reset() {
    setPickedStation(null)
    setBranchIds(null)
    setFullName('')
    setEmail('')
    setPassword(generatePassword())
    setPhone('')
    setRole('cashier')
    setIsActive(true)
    setErrors({})
    setServerMissing(false)
  }

  function close() {
    reset()
    onClose()
  }

  /** Akkaunt yaratilgach — zapravkaga biriktiradi (biriktirilmagan xodim hech narsa ko'rmaydi) */
  async function finish(userId: string | null) {
    const name = fullName.trim()
    try {
      if (userId && station) {
        await assign.mutateAsync({
          userId,
          stationId: station.id,
          branchIds: showBranches ? chosenBranches : [],
        })
      }
      toast(t('admin.accounts.created', { name }))
    } catch (error) {
      // Akkaunt bor, lekin biriktirilmadi: foydalanuvchi oynasida qayta biriktirsa bo'ladi
      toast(
        t('admin.accounts.notAssigned', { name, reason: t(`errors.${toAppError(error).code}`) }),
        true,
      )
    }
    reset()
    onCreated(userId)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const nameError = validateRequired(fullName, 120)
    const emailError = validateEmail(email)
    const passwordCode = validatePassword(password)
    const passwordMessage = passwordCode
      ? t(`validation.${passwordCode}`, { min: PASSWORD_MIN_LENGTH })
      : undefined
    const phoneError = validatePhone(phone)
    const next: CreateErrors = {
      fullName: nameError ? t(`validation.${nameError}`) : undefined,
      email: emailError ? t(`validation.${emailError}`) : undefined,
      password: passwordMessage,
      phone: phoneError ? t(`validation.${phoneError}`) : undefined,
      station: station ? undefined : t('admin.staff.chooseStation'),
      branch: showBranches && chosenBranches.length === 0 ? t('admin.staff.pickOne') : undefined,
    }
    setErrors(next)
    if (Object.values(next).some(Boolean)) {
      focusFirstError(event.currentTarget)
      return
    }
    setServerMissing(false)
    create.mutate(
      {
        email: email.trim().toLowerCase(),
        password,
        fullName: fullName.trim(),
        phone: emptyToNull(phone),
        role,
        isActive,
      },
      {
        onSuccess: (userId) => void finish(userId),
        onError: (failure) => {
          const code = toAppError(failure).code
          if (code === 'serverMissing') setServerMissing(true)
          else if (code === 'emailTaken') setErrors({ email: t('errors.emailTaken') })
          else if (code === 'weakPassword') setErrors({ password: t('errors.weakPassword') })
          else setErrors({ form: t(`errors.${code}`) })
        },
      },
    )
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title={t('admin.accounts.createTitle')}
      sub={t('admin.accounts.createSub')}
      wide
    >
      <form onSubmit={submit} noValidate>
        {serverMissing ? (
          <div className="alert warn">
            <strong>{t('errors.serverMissing')}</strong>
            <ol style={{ margin: '8px 0 0', paddingLeft: 18, display: 'grid', gap: 4 }}>
              <li>{t('settings.users.addStep1')}</li>
              <li>{t('settings.users.addStep2')}</li>
              <li>{t('settings.users.addStep3')}</li>
            </ol>
          </div>
        ) : null}
        {errors.form ? <div className="alert">{errors.form}</div> : null}
        <div className="form-grid">
          <div>
            <label className="lbl" htmlFor="new-name">
              {t('admin.f.fullName')}
              <span className="req">*</span>
            </label>
            <input
              id="new-name"
              className="field"
              value={fullName}
              maxLength={120}
              autoComplete="off"
              aria-invalid={errors.fullName ? true : undefined}
              onChange={(event) => setFullName(event.target.value)}
              data-autofocus
            />
            {errors.fullName ? <div className="err">{errors.fullName}</div> : null}
          </div>
          <div>
            <label className="lbl" htmlFor="new-phone">
              {t('admin.f.phone')}
            </label>
            <input
              id="new-phone"
              className="field"
              type="tel"
              value={phone}
              maxLength={30}
              placeholder="+998 90 123 45 67"
              aria-invalid={errors.phone ? true : undefined}
              onChange={(event) => setPhone(event.target.value)}
            />
            {errors.phone ? <div className="err">{errors.phone}</div> : null}
          </div>
          <div>
            <label className="lbl" htmlFor="new-email">
              Email
              <span className="req">*</span>
            </label>
            <input
              id="new-email"
              className="field"
              type="email"
              value={email}
              maxLength={200}
              autoComplete="off"
              placeholder="kassir@zapravka.uz"
              aria-invalid={errors.email ? true : undefined}
              onChange={(event) => setEmail(event.target.value)}
            />
            {errors.email ? <div className="err">{errors.email}</div> : null}
          </div>
          <div>
            <label className="lbl" htmlFor="new-password">
              {t('admin.accounts.password')}
              <span className="req">*</span>
            </label>
            <PasswordField
              id="new-password"
              value={password}
              onChange={setPassword}
              error={errors.password}
            />
          </div>
          <div>
            <label className="lbl" htmlFor="new-role">
              {t('admin.users.columns.role')}
            </label>
            <select
              id="new-role"
              className="field"
              value={role}
              onChange={(event) => setRole(event.target.value as AppRole)}
            >
              {ASSIGNABLE_ROLES.map((item) => (
                <option key={item} value={item}>
                  {t(`roles.${item}`)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <span className="lbl">{t('admin.users.columns.status')}</span>
            <div className="check" style={{ minHeight: 36 }}>
              <Switch
                checked={isActive}
                label={t('admin.accounts.activeNow')}
                onChange={setIsActive}
              />
              <span>{isActive ? t('admin.users.canSignIn') : t('admin.users.cannotSignIn')}</span>
            </div>
          </div>
          <div className="span2">
            <label className="lbl" htmlFor="new-station">
              {t('admin.staff.station')}
              <span className="req">*</span>
            </label>
            {stations.isError ? (
              <div className="alert">{t(`errors.${toAppError(stations.error).code}`)}</div>
            ) : (
              <StationSelect
                id="new-station"
                stations={stations.data ?? []}
                value={station?.id ?? ''}
                invalid={Boolean(errors.station)}
                onChange={(next) => {
                  setPickedStation(next)
                  setBranchIds(null)
                }}
              />
            )}
            {errors.station ? <div className="err">{errors.station}</div> : null}
            {needsBranch(role) ? null : <div className="hint">{t('admin.staff.ownerHint')}</div>}
          </div>
          {showBranches ? (
            <div className="span2">
              <span className="lbl">
                {t('admin.staff.title')}
                <span className="req">*</span>
              </span>
              <BranchPicker
                branches={branchList}
                value={chosenBranches}
                onChange={setBranchIds}
                label={t('admin.staff.title')}
              />
              {errors.branch ? <div className="err">{errors.branch}</div> : null}
            </div>
          ) : null}
        </div>
        <div className="alert info" style={{ margin: '16px 0 0' }}>
          {station?.taxId ? (
            <strong style={{ display: 'block', marginBottom: 4 }}>
              {t('admin.accounts.loginWith', { taxId: station.taxId })}
            </strong>
          ) : null}
          {t('admin.accounts.passwordShare')}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={close}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="btn btn-primary" disabled={pending}>
            {pending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
            {t('admin.accounts.create')}
          </button>
        </div>
      </form>
    </Modal>
  )
}
