import { useQuery, useQueryClient } from '@tanstack/react-query'
import { LoaderCircle, Plus, QrCode as QrIcon, RefreshCw, Smartphone, Trash2 } from 'lucide-react'
import { useEffect, useEffectEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { QrCode } from '@/features/app-download/QrCode'
import { qrLoginUrl } from '@/features/auth/qrLogin'
import type { QrPhone } from '@/features/auth/types'
import { useAuth } from '@/features/auth/useAuth'
import { useLanguage } from '@/i18n/useLanguage'
import { formatDateTime, formatLongDate } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { ConfirmModal, Modal, SectionHead, Skel } from './kit'
import { SECURITY_KEYS } from './security'
import { useToast } from './toast'

/** Ulash kodi bazada 5 daqiqa amal qiladi */
const PAIR_MS = 5 * 60_000
/** Telefon ulanganini shuncha vaqtda bir tekshiramiz */
const CHECK_MS = 2500

/** Telefonni ulash oynasi: QR kod chiqadi, telefon skanerlagach oyna o'zi yopiladi */
function PairModal({
  phones,
  onClose,
  onPaired,
}: {
  phones: number
  onClose: () => void
  onPaired: () => void
}) {
  const { t } = useTranslation()
  const { mfa } = useAuth()
  const qr = mfa?.qr
  // Oyna ochilganda nechta telefon bor edi — bittaga ko'paysa, demak ulandi
  const [before] = useState(phones)
  const [run, setRun] = useState(0)
  const [code, setCode] = useState<string | null>(null)
  const [expired, setExpired] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const paired = useEffectEvent(onPaired)
  const fail = useEffectEvent((caught: unknown) => setError(t(`errors.${toAppError(caught).code}`)))

  useEffect(() => {
    if (!qr) return
    let active = true
    let check: ReturnType<typeof setInterval> | undefined
    let expiry: ReturnType<typeof setTimeout> | undefined
    const begin = setTimeout(() => {
      qr.pairStart().then(
        (value) => {
          if (!active) return
          setCode(value)
          check = setInterval(() => {
            qr.phones().then(
              (list) => {
                if (active && list.length > before) paired()
              },
              () => undefined, // Internet uzildi — keyingi tekshiruvda qayta urinamiz
            )
          }, CHECK_MS)
          expiry = setTimeout(() => {
            clearInterval(check)
            setExpired(true)
          }, PAIR_MS)
        },
        (caught: unknown) => {
          if (active) fail(caught)
        },
      )
    }, 0)
    return () => {
      active = false
      clearTimeout(begin)
      clearTimeout(expiry)
      clearInterval(check)
    }
  }, [qr, run, before])

  function renew() {
    setCode(null)
    setExpired(false)
    setError(null)
    setRun((value) => value + 1)
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t('admin.security.qr.addTitle')}
      sub={t('admin.security.qr.addSub')}
      footer={
        <button type="button" className="btn" onClick={onClose}>
          {t('common.close')}
        </button>
      }
    >
      {error ? <div className="alert">{error}</div> : null}
      {expired ? <div className="alert warn">{t('admin.security.qr.expired')}</div> : null}
      {error || expired ? (
        <div className="modal-actions">
          <button type="button" className="btn btn-primary" onClick={renew}>
            <RefreshCw aria-hidden="true" />
            {t('auth.qr.renew')}
          </button>
        </div>
      ) : (
        <div style={{ display: 'grid', justifyItems: 'center', gap: 12 }}>
          <div
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 232,
              height: 232,
              background: '#fff',
              borderRadius: 12,
              padding: 8,
            }}
          >
            {code ? (
              <QrCode
                value={qrLoginUrl(window.location.origin, code)}
                label={t('admin.security.qr.label')}
                className="size-full"
              />
            ) : (
              <LoaderCircle className="animate-spin" color="#94a3b8" aria-hidden="true" />
            )}
          </div>
          <p className="muted sm" style={{ textAlign: 'center' }}>
            {t('admin.security.qr.addValid')}
          </p>
        </div>
      )}
    </Modal>
  )
}

/** QR kod bilan kirish: admin kirishini tasdiqlay oladigan telefonlar */
export function QrPhonesCard({ demo, locked }: { demo: boolean; locked: boolean }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const queryClient = useQueryClient()
  const { mfa, completeMfa } = useAuth()
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<QrPhone | null>(null)
  const [removePending, setRemovePending] = useState(false)

  const phones = useQuery({
    queryKey: SECURITY_KEYS.phones(demo),
    queryFn: () => (mfa ? mfa.qr.phones() : Promise.resolve([])),
  })
  const list = phones.data ?? []
  const refresh = () => void queryClient.invalidateQueries({ queryKey: SECURITY_KEYS.phones(demo) })

  async function remove() {
    if (!mfa || !removing) return
    setRemovePending(true)
    try {
      await mfa.qr.removePhone(removing.id)
      toast(t('admin.security.qr.removed'))
      setRemoving(null)
      // Shu kirishning o'zini o'sha telefon ochgan bo'lsa — kod qayta so'raladi
      await completeMfa()
      refresh()
    } catch (caught) {
      toast(t(`errors.${toAppError(caught).code}`), true)
    } finally {
      setRemovePending(false)
    }
  }

  return (
    <div className="card">
      <SectionHead
        title={
          <>
            <QrIcon aria-hidden="true" /> {t('admin.security.qr.title')}
          </>
        }
        sub={t('admin.security.qr.sub')}
        actions={
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={demo || locked || phones.isPending || phones.isError}
            title={locked ? t('admin.security.step.first') : undefined}
            onClick={() => setAdding(true)}
          >
            <Plus aria-hidden="true" />
            {t('admin.security.qr.add')}
          </button>
        }
      />
      {phones.isPending ? (
        <Skel height={72} />
      ) : phones.isError ? (
        <div className="alert">{t(`errors.${toAppError(phones.error).code}`)}</div>
      ) : list.length === 0 ? (
        <div className="empty">
          <strong>{t('admin.security.qr.none')}</strong>
          <div className="sm">
            {demo ? t('admin.security.qr.demo') : t('admin.security.qr.noneHint')}
          </div>
        </div>
      ) : (
        <div className="todo-list">
          {list.map((phone) => (
            <div key={phone.id} className="todo">
              <div className="todo-ico ok">
                <Smartphone aria-hidden="true" />
              </div>
              <div className="main">
                <strong>{phone.name}</strong>
                <div className="muted sm">
                  {t('admin.security.mfa.addedAt', {
                    date: formatLongDate(new Date(phone.createdAt), language),
                  })}
                  {' · '}
                  {phone.lastUsedAt
                    ? t('admin.security.qr.lastUsed', {
                        date: formatDateTime(new Date(phone.lastUsedAt), language),
                      })
                    : t('admin.security.qr.neverUsed')}
                </div>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setRemoving(phone)}>
                <Trash2 aria-hidden="true" />
                {t('admin.security.mfa.remove')}
              </button>
            </div>
          ))}
        </div>
      )}

      {adding ? (
        <PairModal
          phones={list.length}
          onClose={() => setAdding(false)}
          onPaired={() => {
            setAdding(false)
            refresh()
            toast(t('admin.security.qr.added'))
          }}
        />
      ) : null}
      <ConfirmModal
        open={removing !== null}
        title={t('admin.security.mfa.removeTitle')}
        body={t('admin.security.qr.removeConfirm', { name: removing?.name ?? '' })}
        confirmLabel={t('admin.security.mfa.remove')}
        danger
        pending={removePending}
        onConfirm={() => void remove()}
        onClose={() => setRemoving(null)}
      />
    </div>
  )
}
