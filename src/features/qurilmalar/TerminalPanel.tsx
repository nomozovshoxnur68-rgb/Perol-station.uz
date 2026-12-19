import {
  CreditCard,
  FileSpreadsheet,
  Landmark,
  Link2,
  Pencil,
  Plus,
  ReceiptText,
  Trash2,
  Unplug,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { HealthChip } from '@/features/admin/devices/HealthChip'
import { terminalItems } from '@/features/admin/devices/model'
import { ConfirmModal, Skel } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import type { TerminalSource } from '@/features/panels/terminal/api'
import { ImportModal } from '@/features/panels/terminal/ImportModal'
import {
  useDeleteTerminalSource,
  useRevokeTerminalKey,
  useTerminalBanks,
  useTerminalSources,
} from '@/features/panels/terminal/queries'
import '@/features/panels/terminal/terminal.css'
import { cn } from '@/lib/cn'
import { toDateKey } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { useNow } from '@/lib/useNow'
import { BankMark, Facts } from './SetupParts'
import { TerminalWizard } from './TerminalWizard'

type Open = { mode: 'add' } | { mode: 'edit' | 'link'; source: TerminalSource }

/**
 * Admin panel → Qurilmalar → To'lov terminallari: qaysi bankniki, raqami, puli qanday tushadi.
 * Qo'shish va ulash — qadamma-qadam oynada (TerminalWizard).
 */
export function TerminalDevicesPanel({
  isAdmin,
  canImport,
  initialOpenId = null,
}: {
  isAdmin: boolean
  canImport: boolean
  /** Qurilmalar → Umumiy ko'rinishdan kelinsa — shu terminal tanlangan holda ochiladi */
  initialOpenId?: string | null
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const now = useNow(30_000)
  const sources = useTerminalSources()
  const today = toDateKey(now)
  const banks = useTerminalBanks({ from: today, to: today })
  const revoke = useRevokeTerminalKey()
  const remove = useDeleteTerminalSource()
  const [openId, setOpenId] = useState<string | null>(initialOpenId)
  const [open, setOpen] = useState<Open | null>(null)
  const [asking, setAsking] = useState<'delete' | 'revoke' | null>(null)
  const [importing, setImporting] = useState(false)

  const list = sources.data ?? []
  const items = terminalItems(list, now)
  const health = (id: string) => items.find((item) => item.id === id)?.health ?? 'none'
  const opened = list.find((source) => source.id === openId) ?? list[0] ?? null
  const bankOf = (source: TerminalSource) =>
    banks.data?.banks.find((bank) => bank.id === source.bankId) ?? null

  const addButton = isAdmin ? (
    <button type="button" className="btn btn-primary" onClick={() => setOpen({ mode: 'add' })}>
      <Plus aria-hidden="true" />
      {t('setup.term.add')}
    </button>
  ) : null
  const importButton = canImport ? (
    <button type="button" className="btn" onClick={() => setImporting(true)}>
      <FileSpreadsheet aria-hidden="true" />
      {t('panels.terminal.import.button')}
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
        toast(t('setup.term.deleted'))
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
              <h2 className="section-title">{t('admin.devices.terminals')}</h2>
              <div className="muted sm">{t('setup.term.listSub')}</div>
            </div>
            {list.length > 0 ? addButton : null}
          </div>
          {sources.isPending ? (
            <Skel height={180} />
          ) : sources.isError ? (
            <div className="alert">{t(`errors.${toAppError(sources.error).code}`)}</div>
          ) : list.length === 0 ? (
            <div className="qs-empty">
              <CreditCard aria-hidden="true" />
              <strong>{t('setup.term.empty')}</strong>
              <p className="muted">
                {isAdmin ? t('setup.term.emptyHint') : t('setup.term.emptyOther')}
              </p>
              {addButton}
            </div>
          ) : (
            <ul className="qs-list">
              {list.map((source) => {
                const bank = bankOf(source)
                return (
                  <li key={source.id}>
                    <button
                      type="button"
                      className={cn('qs-item', opened?.id === source.id && 'active')}
                      aria-pressed={opened?.id === source.id}
                      onClick={() => setOpenId(source.id)}
                    >
                      {bank ? (
                        <BankMark bank={bank} />
                      ) : (
                        <span className="qs-tile-ico" aria-hidden="true">
                          <CreditCard />
                        </span>
                      )}
                      <span className="qs-item-text">
                        <strong>{source.name}</strong>
                        <span className="muted sm">
                          {[
                            bank?.name ?? t(`panels.kinds.${source.defaultKind}`),
                            source.terminalNo ? `№ ${source.terminalNo}` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                        <HealthChip health={health(source.id)} at={source.lastSeenAt} />
                      </span>
                    </button>
                  </li>
                )
              })}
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
              {isAdmin ? (
                <div className="btn-row">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setOpen({ mode: 'edit', source: opened })}
                  >
                    <Pencil aria-hidden="true" />
                    {t('common.edit')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    aria-label={t('setup.term.delete')}
                    onClick={() => setAsking('delete')}
                  >
                    <Trash2 aria-hidden="true" />
                  </button>
                </div>
              ) : null}
            </div>

            <Facts
              rows={[
                [t('setup.term.fact.bank'), bankOf(opened)?.name ?? t('setup.term.noBank')],
                [t('setup.term.fact.no'), opened.terminalNo ?? t('setup.term.noNumber')],
                [t('setup.term.mainKind'), t(`panels.kinds.${opened.defaultKind}`)],
                [t('setup.term.fact.intake'), t(`setup.term.intakes.${opened.intake}`)],
                ...(isAdmin && opened.keyHint
                  ? [[t('setup.key'), <code key="key">{opened.keyHint}</code>] as const]
                  : []),
              ]}
            />

            {opened.intake === 'api' ? (
              <>
                {health(opened.id) === 'stale' ? (
                  <div className="alert warn">{t('setup.term.silent')}</div>
                ) : !opened.hasKey ? (
                  <div className="alert info">{t('setup.term.notLinked')}</div>
                ) : null}
                {isAdmin ? (
                  <div className="btn-row">
                    <button
                      type="button"
                      className={cn('btn', !opened.hasKey && 'btn-primary')}
                      onClick={() => setOpen({ mode: 'link', source: opened })}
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
              </>
            ) : (
              <>
                <p className="muted sm">{t(`setup.term.after.${opened.intake}`)}</p>
                <div className="btn-row">
                  {opened.intake === 'cheque' ? (
                    <Link className="btn" to="/terminal">
                      <ReceiptText aria-hidden="true" />
                      {t('setup.term.openCheques')}
                    </Link>
                  ) : (
                    importButton
                  )}
                </div>
              </>
            )}
          </div>
        ) : null}
      </div>

      <div className="card ta-way qs-below">
        <Landmark aria-hidden="true" />
        <div>
          <strong>{t('setup.term.checkTitle')}</strong>
          <p className="muted sm">{t('setup.term.checkBody')}</p>
          {opened?.intake === 'statement' ? null : importButton}
        </div>
      </div>

      {open ? (
        <TerminalWizard
          source={open.mode === 'add' ? null : open.source}
          reconnect={open.mode === 'link'}
          onClose={(id) => {
            setOpen(null)
            if (id) setOpenId(id)
          }}
        />
      ) : null}
      {importing ? <ImportModal open onClose={() => setImporting(false)} /> : null}
      <ConfirmModal
        open={asking !== null}
        title={asking === 'revoke' ? t('setup.unlink') : t('setup.term.delete')}
        body={
          asking === 'revoke'
            ? t('panels.device.revokeBody')
            : t('setup.term.deleteBody', { name: opened?.name ?? '' })
        }
        confirmLabel={asking === 'revoke' ? t('setup.unlink') : t('common.delete')}
        danger
        onConfirm={confirmed}
        onClose={() => setAsking(null)}
      />
    </>
  )
}
