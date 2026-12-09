import { Check, KeyRound, Minus, RotateCcw, ShieldCheck } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import {
  cellAllowed,
  PERMISSION_ACTIONS,
  PERMISSION_MODULES,
  ROLE_DEFAULTS,
  roleMayHave,
  type ConfigurableRole,
  type PermAction,
  type PermModule,
} from '@/features/auth/permissions'
import { toAppError } from '@/lib/errors'
import {
  CONFIGURABLE_ROLES,
  normalizeFlags,
  useRoleMatrix,
  useSaveRoleCell,
  type RoleMatrix,
} from './access'
import { adminPagesOf } from './admin-nav'
import { ConfirmModal, Seg, Skel } from './kit'
import { useAdminUsers } from './queries'
import { useToast } from './toast'

function Mark({ allowed, label }: { allowed: boolean; label: string }) {
  return (
    <span className={allowed ? 'mark yes' : 'mark'}>
      {allowed ? <Check aria-hidden="true" /> : <Minus aria-hidden="true" />}
      <span className="sr-only">{label}</span>
    </span>
  )
}

/** Bitta rolning ruxsatlari: bo'limlar × 4 amal, belgini bosish — darhol saqlanadi */
function RoleEditor({ role, matrix }: { role: ConfigurableRole; matrix: RoleMatrix }) {
  const { t } = useTranslation()
  const toast = useToast()
  const save = useSaveRoleCell()
  const [resetOpen, setResetOpen] = useState(false)

  /** "Admin panelda" belgisi qaysi sahifalarni ochadi */
  function adminPagesTitle(module: PermModule): string {
    const pages = adminPagesOf(module)
      .map((item) => t(`admin.pages.${item.key}`))
      .join(', ')
    return t('admin.perm.adminOpens', { pages })
  }

  function toggle(module: PermModule, action: PermAction, value: boolean) {
    const flags = normalizeFlags({ ...matrix[role][module], [action]: value }, action)
    save.mutate(
      { role, module, flags },
      {
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      },
    )
  }

  function resetRole() {
    setResetOpen(false)
    for (const module of PERMISSION_MODULES) {
      save.mutate({ role, module, flags: ROLE_DEFAULTS[role][module] })
    }
    toast(t('admin.perm.resetDone', { role: t(`roles.${role}`) }))
  }

  return (
    <>
      <div className="table-wrap">
        <table className="tbl perm-tbl">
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
              // Kassa / Terminal / Rahbar faqat belgilangan rollarga ochiladi (bazada ham shunday)
              const locked = !roleMayHave(role, module)
              return (
                <tr key={module} className={locked ? 'perm-locked' : undefined}>
                  <th scope="row" className="perm-name">
                    <strong>{t(`admin.perm.modules.${module}`)}</strong>
                    <span className="muted sm">
                      {locked ? t('admin.perm.panelLocked') : t(`admin.perm.hints.${module}`)}
                    </span>
                  </th>
                  {PERMISSION_ACTIONS.map((action) => {
                    const allowed = cellAllowed(role, module, action)
                    return (
                      <td key={action} className="perm-col">
                        {allowed ? (
                          <input
                            type="checkbox"
                            className="perm-check"
                            checked={matrix[role][module][action]}
                            onChange={(event) => toggle(module, action, event.target.checked)}
                            title={action === 'admin' ? adminPagesTitle(module) : undefined}
                            aria-label={`${t(`roles.${role}`)}: ${t(`admin.perm.modules.${module}`)} — ${t(`admin.perm.actions.${action}`)}`}
                          />
                        ) : (
                          <span className="muted" aria-hidden="true">
                            —
                          </span>
                        )}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="perm-foot">
        <span className="muted sm">{t('admin.perm.autosave')}</span>
        <button type="button" className="btn btn-sm" onClick={() => setResetOpen(true)}>
          <RotateCcw aria-hidden="true" />
          {t('admin.perm.reset')}
        </button>
      </div>
      <ConfirmModal
        open={resetOpen}
        title={t('admin.perm.reset')}
        body={t('admin.perm.resetConfirm', { role: t(`roles.${role}`) })}
        confirmLabel={t('admin.perm.reset')}
        onConfirm={resetRole}
        onClose={() => setResetOpen(false)}
      />
    </>
  )
}

/**
 * Rollar va ruxsatlar (faqat super admin): har bir rol uchun bo'limlar bo'yicha
 * ko'rish / qo'shish / o'zgartirish / o'chirish. Bazada saqlanadi va RLS darhol amal qiladi.
 * Alohida odamga istisno — "Foydalanuvchilar" → odamni ochib → "Alohida ruxsatlar".
 */
export function AdminRolesPage() {
  const { t } = useTranslation()
  const users = useAdminUsers()
  const matrix = useRoleMatrix()
  const [role, setRole] = useState<ConfigurableRole>('owner')
  const yes = t('admin.roles.allowed')
  const no = t('admin.roles.denied')

  return (
    <div className="view">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c5)' } as CSSProperties}>
          <div className="res-ico">
            <KeyRound aria-hidden="true" />
          </div>
          <div>
            <h1>{t('admin.pages.roles')}</h1>
            <p>{t('admin.roles.sub')}</p>
          </div>
        </div>
      </div>

      <div className="alert info">{t('admin.perm.note')}</div>
      <div className="alert info">{t('admin.perm.adminNote')}</div>

      <div className="ad-grid mini-stats five">
        {CONFIGURABLE_ROLES.map((item) => (
          <div key={item} className="card">
            <div className="stat-label">{t(`roles.${item}`)}</div>
            <div className="stat-value">
              {users.data
                ? users.data.filter((user) => user.isActive && user.role === item).length
                : '—'}
            </div>
            <div className="stat-sub">{t('admin.roles.activeUsers')}</div>
          </div>
        ))}
      </div>

      <div className="card">
        <div className="section-head">
          <div>
            <h2 className="section-title">{t('admin.perm.editTitle')}</h2>
            <div className="muted sm">{t('admin.perm.editHint')}</div>
          </div>
          <Seg
            label={t('admin.perm.chooseRole')}
            value={role}
            onChange={setRole}
            options={CONFIGURABLE_ROLES.map((item) => ({ value: item, label: t(`roles.${item}`) }))}
          />
        </div>
        <div className="perm-admin">
          <ShieldCheck aria-hidden="true" />
          <span>{t('admin.perm.adminAll')}</span>
        </div>
        {matrix.isPending ? (
          <Skel height={420} />
        ) : matrix.isError ? (
          <div className="alert warn">{t(`errors.${toAppError(matrix.error).code}`)}</div>
        ) : (
          <RoleEditor role={role} matrix={matrix.data} />
        )}
      </div>

      {matrix.data && (
        <div className="card">
          <div className="section-head">
            <div>
              <h2 className="section-title">{t('admin.roles.modules')}</h2>
              <div className="muted sm">{t('admin.roles.modulesHint')}</div>
            </div>
          </div>
          <div className="table-wrap">
            <table className="tbl" style={{ minWidth: 640 }}>
              <thead>
                <tr>
                  <th scope="col">
                    <span className="sr-only">{t('admin.roles.modules')}</span>
                  </th>
                  <th scope="col" style={{ textAlign: 'center' }}>
                    {t('roles.admin')}
                  </th>
                  {CONFIGURABLE_ROLES.map((item) => (
                    <th key={item} scope="col" style={{ textAlign: 'center' }}>
                      {t(`roles.${item}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PERMISSION_MODULES.map((module) => (
                  <tr key={module}>
                    <th scope="row" style={{ fontWeight: 500, textAlign: 'left' }}>
                      {t(`admin.perm.modules.${module}`)}
                    </th>
                    <td style={{ textAlign: 'center' }}>
                      <Mark allowed label={yes} />
                    </td>
                    {CONFIGURABLE_ROLES.map((item) => {
                      const allowed = matrix.data[item][module].view
                      return (
                        <td key={item} style={{ textAlign: 'center' }}>
                          <Mark allowed={allowed} label={allowed ? yes : no} />
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
