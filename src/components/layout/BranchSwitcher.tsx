import { Building2, Check, ChevronDown, LoaderCircle } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Popover } from '@/components/ui/Popover'
import { useAuth } from '@/features/auth/useAuth'
import { cn } from '@/lib/cn'
import { branchLabel, groupByStation } from './branch'
import { toAppError } from '@/lib/errors'

/**
 * Yuqori paneldagi shoxobcha: qaysi shoxobcha ma'lumotlari ko'rinayotgani.
 * Bir nechta shoxobchaga kira oladigan odam (admin, ega yoki bir nechtasiga biriktirilgan xodim)
 * shu yerdan boshqasiga o'tadi — sahifadagi hamma raqamlar yangi shoxobchaniki bo'ladi.
 * Admin bir nechta zapravkani ko'radi: ro'yxat zapravkalar bo'yicha guruhlanadi.
 */
export function BranchSwitcher({
  className,
  size = 'md',
}: {
  className?: string
  /** sm — admin panel va panellarning ixcham yuqori qatori uchun */
  size?: 'md' | 'sm'
}) {
  const { t, i18n } = useTranslation()
  const { state, switchBranch } = useAuth()
  const [pending, setPending] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  if (state.status !== 'signed-in') return null
  const { branches = [], branchId } = state.profile
  const current = branches.find((branch) => branch.id === branchId)
  if (!current) return null

  const stations = groupByStation(branches)
  const manyStations = stations.length > 1
  const label = branchLabel(current, i18n.language)
  // Qaysi zapravka ekani ham ko'rinsin (shoxobcha nomi bilan bir xil bo'lsa — takrorlanmaydi)
  const name =
    manyStations && current.stationName && current.stationName !== current.nameUz
      ? `${current.stationName} · ${label}`
      : label
  const chipClass = cn(
    'flex max-w-36 items-center gap-1.5 rounded-lg border border-line bg-card font-semibold text-ink shadow-card',
    manyStations ? 'sm:max-w-48 xl:max-w-72' : 'sm:max-w-48',
    size === 'sm' ? 'h-8 px-2 text-[13px]' : 'h-9 px-2.5 text-sm',
  )

  if (branches.length < 2) {
    return (
      <div className={cn(chipClass, className)} title={t('branch.current', { name })}>
        <Building2 className="size-4 shrink-0 text-brand dark:text-accent" aria-hidden="true" />
        <span className="min-w-0 truncate">{name}</span>
      </div>
    )
  }

  async function choose(id: string, close: () => void) {
    if (id === branchId) return close()
    setPending(id)
    setFailed(false)
    try {
      await switchBranch(id)
      close()
    } catch (error) {
      setFailed(true)
      console.warn(toAppError(error))
    } finally {
      setPending(null)
    }
  }

  return (
    <div className={className}>
      <Popover
        label={t('branch.switch', { name })}
        align="left"
        triggerClassName={cn(chipClass, 'transition-colors hover:bg-panel-3')}
        panelClassName="max-h-[70dvh] w-64 overflow-y-auto"
        trigger={
          <>
            <Building2 className="size-4 shrink-0 text-brand dark:text-accent" aria-hidden="true" />
            <span className="min-w-0 truncate">{name}</span>
            <ChevronDown className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
          </>
        }
      >
        {(close) => (
          <div>
            <p className="px-3 pt-1.5 pb-2 text-xs font-medium text-ink-faint">
              {t('branch.choose')}
            </p>
            {stations.map((station) => (
              <div key={station.id}>
                {manyStations && (
                  <p className="truncate px-3 pt-2 pb-1 text-xs font-semibold text-ink">
                    {station.name}
                  </p>
                )}
                <ul className="space-y-0.5" aria-label={station.name || undefined}>
                  {station.branches.map((branch) => {
                    const active = branch.id === branchId
                    return (
                      <li key={branch.id}>
                        <button
                          type="button"
                          aria-current={active ? 'true' : undefined}
                          disabled={pending !== null}
                          onClick={() => void choose(branch.id, close)}
                          className={cn(
                            'flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm',
                            active
                              ? 'bg-brand/10 font-medium text-ink'
                              : 'text-ink-muted hover:bg-panel-3 hover:text-ink',
                          )}
                        >
                          <span className="min-w-0 truncate">
                            {branchLabel(branch, i18n.language)}
                            {branch.isMain && (
                              <span className="ml-1.5 text-xs font-normal text-ink-faint">
                                {t('branch.main')}
                              </span>
                            )}
                          </span>
                          {pending === branch.id ? (
                            <LoaderCircle
                              className="size-4 animate-spin text-ink-muted"
                              aria-hidden="true"
                            />
                          ) : (
                            active && <Check className="size-4 text-accent" aria-hidden="true" />
                          )}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
            {failed && (
              <p role="alert" className="px-3 pt-2 pb-1 text-xs text-danger">
                {t('branch.failed')}
              </p>
            )}
          </div>
        )}
      </Popover>
    </div>
  )
}
