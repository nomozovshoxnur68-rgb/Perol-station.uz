import { Building2, LoaderCircle, Users } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useBranches } from '@/features/customer/queries'
import type { AppRole } from '@/features/auth/types'
import type { Branch } from '@/features/customer/types'
import { useLanguage } from '@/i18n/useLanguage'
import { toAppError } from '@/lib/errors'
import {
  branchName,
  needsBranch,
  useCanAssignBranches,
  useSetUserBranches,
  useStaffBranches,
  type StaffBranches,
} from './branchStaff'
import { Modal } from './kit'
import { useAdminUsers } from './queries'
import { useToast } from './toast'
import type { AdminUser } from './types'

/** Shoxobchalar ro'yxati — belgilash uchun (chip ko'rinishida) */
export function BranchPicker({
  branches,
  value,
  onChange,
  disabled,
  label,
}: {
  branches: Branch[]
  value: string[]
  onChange: (next: string[]) => void
  disabled?: boolean
  label: string
}) {
  const language = useLanguage()
  const toggle = (id: string) =>
    onChange(value.includes(id) ? value.filter((item) => item !== id) : [...value, id])
  return (
    <div className="pick-list" role="group" aria-label={label}>
      {branches.map((branch) => (
        <label key={branch.id} className="pick">
          <input
            type="checkbox"
            checked={value.includes(branch.id)}
            disabled={disabled}
            onChange={() => toggle(branch.id)}
          />
          <Building2 aria-hidden="true" />
          {branchName(branch, language)}
        </label>
      ))}
    </div>
  )
}

/** Foydalanuvchi oynasidagi bo'lim: "Qaysi shoxobchalarda ishlaydi" */
export function UserBranchesBox({ userId, role }: { userId: string; role: AppRole }) {
  const { t } = useTranslation()
  const toast = useToast()
  const canAssign = useCanAssignBranches()
  const branches = useBranches()
  const staff = useStaffBranches(canAssign)
  const save = useSetUserBranches()
  const [draft, setDraft] = useState<string[] | null>(null)
  const list = branches.data ?? []
  const current = staff.data?.[userId] ?? []
  const value = draft ?? current
  const changed =
    draft !== null && (draft.length !== current.length || draft.some((id) => !current.includes(id)))

  if (!needsBranch(role)) {
    return (
      <div className="box">
        <h4>{t('admin.staff.title')}</h4>
        <div className="muted sm">{t('admin.staff.allBranches')}</div>
      </div>
    )
  }

  function submit() {
    if (draft === null) return
    save.mutate(
      { userId, branchIds: draft },
      {
        onSuccess: () => {
          setDraft(null)
          toast(t('admin.staff.saved'))
        },
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      },
    )
  }

  return (
    <div className="box">
      <h4>{t('admin.staff.title')}</h4>
      {!canAssign ? (
        <div className="muted sm">{t('admin.staff.onlyAdmin')}</div>
      ) : branches.isPending || staff.isPending ? (
        <div className="muted sm">{t('common.loading')}</div>
      ) : staff.isError ? (
        <div className="alert">{t(`errors.${toAppError(staff.error).code}`)}</div>
      ) : (
        <>
          <BranchPicker
            branches={list}
            value={value}
            onChange={setDraft}
            disabled={save.isPending}
            label={t('admin.staff.title')}
          />
          {value.length === 0 ? (
            <div className="alert warn" style={{ margin: '10px 0 0' }}>
              {t('admin.staff.none')}
            </div>
          ) : null}
          <div className="modal-actions" style={{ marginTop: 12 }}>
            <span className="hint" style={{ marginRight: 'auto' }}>
              {t('admin.staff.hint')}
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!changed || save.isPending}
              onClick={submit}
            >
              {save.isPending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
              {t('common.save')}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

/** Shoxobcha kartasidagi "Xodimlar" bo'limi: kimlar shu shoxobchada ishlaydi */
export function BranchStaffSection({
  branchId,
  branchTitle,
}: {
  branchId: string
  branchTitle: string
}) {
  const { t } = useTranslation()
  const canAssign = useCanAssignBranches()
  const users = useAdminUsers()
  const staff = useStaffBranches(canAssign)
  const [open, setOpen] = useState(false)
  if (!canAssign) return null

  const people = (users.data ?? []).filter((user) => needsBranch(user.role))
  const here = people.filter((user) => staff.data?.[user.id]?.includes(branchId))

  return (
    <>
      <div className="section-head" style={{ margin: '18px 0 10px' }}>
        <h3 className="section-title">{t('admin.staff.section', { n: here.length })}</h3>
        <button type="button" className="btn btn-sm" onClick={() => setOpen(true)}>
          <Users aria-hidden="true" />
          {t('admin.staff.manage')}
        </button>
      </div>
      {users.isPending || staff.isPending ? (
        <div className="muted sm">{t('common.loading')}</div>
      ) : here.length === 0 ? (
        <div className="empty">{t('admin.staff.empty')}</div>
      ) : (
        <div className="staff-chips">
          {here.map((user) => (
            <span key={user.id} className={user.isActive ? 'badge badge-info' : 'badge'}>
              {user.fullName || user.email}
              <span className="muted" style={{ fontWeight: 400 }}>
                · {t(`roles.${user.role}`)}
              </span>
            </span>
          ))}
        </div>
      )}
      {open ? (
        <BranchStaffModal
          branchId={branchId}
          branchTitle={branchTitle}
          people={people}
          staff={staff.data ?? {}}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  )
}

function BranchStaffModal({
  branchId,
  branchTitle,
  people,
  staff,
  onClose,
}: {
  branchId: string
  branchTitle: string
  people: AdminUser[]
  staff: StaffBranches
  onClose: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const save = useSetUserBranches()
  const initial = people.filter((user) => staff[user.id]?.includes(branchId)).map((user) => user.id)
  const [chosen, setChosen] = useState<string[]>(initial)
  const [query, setQuery] = useState('')
  const [saving, setSaving] = useState(false)
  const needle = query.trim().toLowerCase()
  const shown = people.filter(
    (user) =>
      !needle ||
      (user.fullName ?? '').toLowerCase().includes(needle) ||
      (user.email ?? '').toLowerCase().includes(needle),
  )

  async function submit() {
    setSaving(true)
    try {
      for (const user of people) {
        const had = initial.includes(user.id)
        const has = chosen.includes(user.id)
        if (had === has) continue
        const others = (staff[user.id] ?? []).filter((id) => id !== branchId)
        await save.mutateAsync({ userId: user.id, branchIds: has ? [...others, branchId] : others })
      }
      toast(t('admin.staff.saved'))
      onClose()
    } catch (error) {
      toast(t(`errors.${toAppError(error).code}`), true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={t('admin.staff.modalTitle', { name: branchTitle })}
      sub={t('admin.staff.modalSub')}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={saving}
            onClick={() => void submit()}
          >
            {saving ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
            {t('common.save')}
          </button>
        </>
      }
    >
      <input
        className="field"
        type="search"
        value={query}
        placeholder={t('admin.staff.search')}
        aria-label={t('admin.staff.search')}
        onChange={(event) => setQuery(event.target.value)}
        style={{ marginBottom: 12 }}
      />
      {people.length === 0 ? (
        <div className="empty">{t('admin.staff.noPeople')}</div>
      ) : (
        <div className="table-wrap">
          <table className="tbl">
            <tbody>
              {shown.map((user) => {
                const checked = chosen.includes(user.id)
                const elsewhere = (staff[user.id] ?? []).filter((id) => id !== branchId).length
                return (
                  <tr key={user.id}>
                    <td style={{ width: 36 }}>
                      <input
                        type="checkbox"
                        className="perm-check"
                        checked={checked}
                        disabled={saving}
                        aria-label={user.fullName || user.email || user.id}
                        onChange={() =>
                          setChosen((current) =>
                            checked
                              ? current.filter((id) => id !== user.id)
                              : [...current, user.id],
                          )
                        }
                      />
                    </td>
                    <td>
                      <strong>{user.fullName || '—'}</strong>
                      <div className="muted sm">{user.email ?? '—'}</div>
                    </td>
                    <td>{t(`roles.${user.role}`)}</td>
                    <td className="muted sm">
                      {!user.isActive
                        ? t('settings.users.pending')
                        : elsewhere > 0
                          ? t('admin.staff.elsewhere', { n: elsewhere })
                          : ''}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  )
}
