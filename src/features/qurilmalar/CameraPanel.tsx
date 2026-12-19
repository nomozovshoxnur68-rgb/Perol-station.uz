import { Camera, Link2, Pencil, Plus, Trash2, Unplug } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { HealthChip } from '@/features/admin/devices/HealthChip'
import { cameraItems } from '@/features/admin/devices/model'
import { ConfirmModal, Skel } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { useCameraDevices, useDeleteCamera, useRevokeCameraKey } from '@/features/ai/queries'
import type { CameraDevice } from '@/features/ai/types'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { usePumps } from '@/features/panels/queries'
import { cn } from '@/lib/cn'
import { toAppError } from '@/lib/errors'
import { useNow } from '@/lib/useNow'
import { CameraWizard } from './CameraWizard'
import { cameraJob } from './setup'
import { Facts } from './SetupParts'

type Open = { mode: 'add' } | { mode: 'edit' | 'link'; camera: CameraDevice }

/**
 * Admin panel → Qurilmalar → Kameralar: ro'yxat, holati va qadamma-qadam qo'shish oynasi.
 * Kameralar o'qigan raqamlar — saytdagi Kameralar va AI nazorat → Mashinalar bo'limlarida.
 */
export function CameraDevicesPanel({ initialOpenId = null }: { initialOpenId?: string | null }) {
  const { t } = useTranslation()
  const toast = useToast()
  const profile = useCurrentProfile()
  const isAdmin = profile.role === 'admin'
  const now = useNow(30_000)
  const cameras = useCameraDevices()
  const pumps = usePumps()
  const revoke = useRevokeCameraKey()
  const remove = useDeleteCamera()
  const [openId, setOpenId] = useState<string | null>(initialOpenId)
  const [open, setOpen] = useState<Open | null>(null)
  const [asking, setAsking] = useState<'delete' | 'revoke' | null>(null)

  const list = cameras.data ?? []
  const items = cameraItems(list, now)
  const health = (id: string) => items.find((item) => item.id === id)?.health ?? 'none'
  const opened = list.find((camera) => camera.id === openId) ?? list[0] ?? null
  const pumpName = (id: string | null) => (pumps.data ?? []).find((pump) => pump.id === id)?.name

  const jobText = (camera: CameraDevice) => {
    const job = cameraJob(camera)
    if (job === 'watch' && camera.watchPost) {
      return `${t('setup.cam.jobs.watch')}: ${t(`team.post.${camera.watchPost}`)}`
    }
    const pump = pumpName(camera.pumpId)
    return job === 'pumps' && pump
      ? `${t('setup.cam.jobs.pumps')}: ${pump}`
      : t(`setup.cam.jobs.${job}`)
  }

  const addButton = can(profile, 'cameras', 'create') ? (
    <button type="button" className="btn btn-primary" onClick={() => setOpen({ mode: 'add' })}>
      <Plus aria-hidden="true" />
      {t('ai.cameras.add')}
    </button>
  ) : null

  function confirmed() {
    const action = asking
    setAsking(null)
    if (!opened) return
    const onError = (error: Error) => toast(t(`errors.${toAppError(error).code}`), true)
    if (action === 'revoke') {
      revoke.mutate(opened.id, { onSuccess: () => toast(t('panels.device.revoked')), onError })
      return
    }
    remove.mutate(opened.id, {
      onSuccess: () => {
        setOpenId(null)
        toast(t('ai.cameras.deleted'))
      },
      onError,
    })
  }

  return (
    <>
      <div className="qs-split">
        <div className="card">
          <div className="section-head">
            <div>
              <h2 className="section-title">{t('ai.cameras.title')}</h2>
              <div className="muted sm">{t('setup.cam.listSub')}</div>
            </div>
            {list.length > 0 ? addButton : null}
          </div>
          {cameras.isPending ? (
            <Skel height={180} />
          ) : cameras.isError ? (
            <div className="alert">{t(`errors.${toAppError(cameras.error).code}`)}</div>
          ) : list.length === 0 ? (
            <div className="qs-empty">
              <Camera aria-hidden="true" />
              <strong>{t('ai.cameras.empty')}</strong>
              <p className="muted">{t('setup.cam.emptyHint')}</p>
              {addButton}
            </div>
          ) : (
            <ul className="qs-list">
              {list.map((camera) => (
                <li key={camera.id}>
                  <button
                    type="button"
                    className={cn('qs-item', opened?.id === camera.id && 'active')}
                    aria-pressed={opened?.id === camera.id}
                    onClick={() => setOpenId(camera.id)}
                  >
                    <span className="qs-tile-ico" aria-hidden="true">
                      <Camera />
                    </span>
                    <span className="qs-item-text">
                      <strong>{camera.name}</strong>
                      <span className="muted sm">{jobText(camera)}</span>
                      <HealthChip health={health(camera.id)} at={camera.lastSeenAt} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {opened ? (
          <div className="card qs-card">
            <div className="section-head">
              <div>
                <h2 className="section-title">{opened.name}</h2>
                <HealthChip health={health(opened.id)} at={opened.lastSeenAt} />
              </div>
              <div className="btn-row">
                {can(profile, 'cameras', 'edit') ? (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setOpen({ mode: 'edit', camera: opened })}
                  >
                    <Pencil aria-hidden="true" />
                    {t('common.edit')}
                  </button>
                ) : null}
                {can(profile, 'cameras', 'delete') ? (
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    aria-label={t('ai.cameras.delete')}
                    onClick={() => setAsking('delete')}
                  >
                    <Trash2 aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>

            {opened.isActive && !opened.lastSeenAt ? (
              <div className="alert info">
                {opened.hasKey ? t('setup.cam.notYet') : t('setup.cam.notLinked')}
              </div>
            ) : health(opened.id) === 'stale' ? (
              <div className="alert warn">{t(`setup.cam.silent.${opened.link}`)}</div>
            ) : null}

            <Facts
              rows={[
                [t('setup.cam.fact.job'), jobText(opened)],
                [t('setup.cam.fact.link'), t(`setup.cam.links.${opened.link}`)],
                ...(opened.watchPost && cameraJob(opened) !== 'watch'
                  ? [
                      [
                        t('setup.cam.post'),
                        `${t(`team.post.${opened.watchPost}`)}, ${t('setup.cam.everyN', { n: opened.watchEvery }).toLowerCase()}`,
                      ] as const,
                    ]
                  : []),
                ...(isAdmin && opened.keyHint
                  ? [[t('setup.key'), <code key="key">{opened.keyHint}</code>] as const]
                  : []),
              ]}
            />

            {isAdmin ? (
              <div className="btn-row">
                <button
                  type="button"
                  className={cn('btn', !opened.hasKey && 'btn-primary')}
                  onClick={() => setOpen({ mode: 'link', camera: opened })}
                >
                  <Link2 aria-hidden="true" />
                  {opened.hasKey ? t('setup.relink') : t('setup.link')}
                </button>
                {opened.hasKey ? (
                  <button type="button" className="btn" onClick={() => setAsking('revoke')}>
                    <Unplug aria-hidden="true" />
                    {t('setup.unlink')}
                  </button>
                ) : null}
              </div>
            ) : (
              <p className="muted sm">{t('setup.adminKey')}</p>
            )}

            <p className="muted sm">
              {t('setup.cam.resultHint')}{' '}
              <Link className="link-btn" to="/cameras">
                {t('cameras.title')}
              </Link>
            </p>
          </div>
        ) : null}
      </div>

      {open ? (
        <CameraWizard
          camera={open.mode === 'add' ? null : open.camera}
          reconnect={open.mode === 'link'}
          onClose={(id) => {
            setOpen(null)
            if (id) setOpenId(id)
          }}
        />
      ) : null}
      <ConfirmModal
        open={asking !== null}
        title={asking === 'revoke' ? t('setup.unlink') : t('ai.cameras.delete')}
        body={
          asking === 'revoke'
            ? t('panels.device.revokeBody')
            : t('ai.cameras.deleteBody', { name: opened?.name ?? '' })
        }
        confirmLabel={asking === 'revoke' ? t('setup.unlink') : t('common.delete')}
        danger
        onConfirm={confirmed}
        onClose={() => setAsking(null)}
      />
    </>
  )
}
