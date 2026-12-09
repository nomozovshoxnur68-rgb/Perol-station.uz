import type { UseMutationResult } from '@tanstack/react-query'
import { Copy, KeyRound, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmModal } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { useTimeAgo } from '@/features/customer/hooks'
import { toAppError } from '@/lib/errors'
import { useNow } from '@/lib/useNow'

/**
 * Qurilma (kamera, terminal manbasi) kaliti: holati, admin uchun kalit berish / bekor qilish
 * va ulash yo'riqnomasi. Kalitning o'zi bazada saqlanmaydi — faqat bir marta ko'rsatiladi.
 */
export function DeviceKeyPanel({
  id,
  isAdmin,
  hasKey,
  keyHint,
  lastSeenAt,
  onlineMinutes,
  keyPrefix,
  endpoint,
  sample,
  extra,
  issue,
  revoke,
}: {
  id: string
  isAdmin: boolean
  hasKey: boolean
  keyHint: string | null
  lastSeenAt: string | null
  /** Shuncha daqiqa ichida ma'lumot kelgan bo'lsa — "ulangan" */
  onlineMinutes: number
  keyPrefix: string
  /** Masalan, "/api/kamera" */
  endpoint: string
  sample: string
  /** Qo'shimcha yo'riqnoma (masalan, rasm yuborish usuli) */
  extra?: ReactNode
  issue: UseMutationResult<string, Error, string>
  revoke: UseMutationResult<void, Error, string>
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const now = useNow(30_000)
  const ago = useTimeAgo()
  const [key, setKey] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<'issue' | 'revoke' | null>(null)
  const url = `${window.location.origin}${endpoint}`
  const state = !lastSeenAt
    ? 'never'
    : now.getTime() - new Date(lastSeenAt).getTime() <= onlineMinutes * 60_000
      ? 'online'
      : 'stale'

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      toast(t('panels.device.copied'))
    } catch {
      toast(t('panels.device.copyFailed'), true)
    }
  }

  function run() {
    const action = confirm
    setConfirm(null)
    if (action === 'issue') {
      issue.mutate(id, {
        onSuccess: (value) => setKey(value),
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      })
    } else if (action === 'revoke') {
      revoke.mutate(id, {
        onSuccess: () => {
          setKey(null)
          toast(t('panels.device.revoked'))
        },
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      })
    }
  }

  return (
    <div className="dk">
      <div className="dk-head">
        <span className={`dk-state ${hasKey ? state : 'never'}`}>
          <span className="dot" aria-hidden="true" />
          {!hasKey
            ? t('panels.device.noKey')
            : state === 'never'
              ? t('panels.device.never')
              : t(`panels.device.${state}`, { ago: ago(lastSeenAt) })}
        </span>
        {isAdmin && keyHint ? (
          <span className="muted sm">{t('panels.device.keyHint', { hint: keyHint })}</span>
        ) : null}
      </div>

      {isAdmin ? (
        <>
          {key ? (
            <div className="dk-key" role="status">
              <div className="alert warn">{t('panels.device.keyOnce')}</div>
              <div className="input-row">
                <code className="dk-code">{key}</code>
                <button type="button" className="btn" onClick={() => void copy(key)}>
                  <Copy aria-hidden="true" />
                  {t('panels.device.copy')}
                </button>
              </div>
            </div>
          ) : null}
          <div className="btn-row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setConfirm('issue')}
              disabled={issue.isPending}
            >
              <KeyRound aria-hidden="true" />
              {hasKey ? t('panels.device.reissue') : t('panels.device.issue')}
            </button>
            {hasKey ? (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => setConfirm('revoke')}
                disabled={revoke.isPending}
              >
                <Trash2 aria-hidden="true" />
                {t('panels.device.revoke')}
              </button>
            ) : null}
          </div>
        </>
      ) : (
        <p className="muted sm">{t('panels.device.adminOnly')}</p>
      )}

      <h4 className="dk-h4">{t('panels.device.howTitle')}</h4>
      <ol className="dk-steps">
        <li>{t('panels.device.step1')}</li>
        <li>
          {t('panels.device.step2')}
          <div className="input-row">
            <code className="dk-code">POST {url}</code>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void copy(url)}
              aria-label={t('panels.device.copy')}
            >
              <Copy aria-hidden="true" />
            </button>
          </div>
        </li>
        <li>
          {t('panels.device.step3')}
          <code className="dk-code">Authorization: Bearer {keyPrefix}_…</code>
        </li>
        <li>
          {t('panels.device.step4')}
          <pre className="dk-pre">{sample}</pre>
        </li>
      </ol>
      {extra}

      <ConfirmModal
        open={confirm !== null}
        title={confirm === 'revoke' ? t('panels.device.revoke') : t('panels.device.issueTitle')}
        body={
          confirm === 'revoke'
            ? t('panels.device.revokeBody')
            : hasKey
              ? t('panels.device.reissueBody')
              : t('panels.device.issueBody')
        }
        confirmLabel={
          confirm === 'revoke' ? t('panels.device.revoke') : t('panels.device.issueConfirm')
        }
        danger={confirm === 'revoke' || hasKey}
        onConfirm={run}
        onClose={() => setConfirm(null)}
      />
    </div>
  )
}
