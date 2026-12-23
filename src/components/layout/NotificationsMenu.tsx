import {
  Bell,
  BellOff,
  BellRing,
  Bot,
  CalendarX,
  ChevronRight,
  FileClock,
  Fuel,
  HandCoins,
  ReceiptText,
  UserX,
  Wrench,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { getNavItem } from '@/app/navigation'
import { Popover } from '@/components/ui/Popover'
import { buildNotifications } from '@/features/dashboard/calc'
import { useDocuments } from '@/features/hujjatlar/queries'
import { countDocs } from '@/features/hujjatlar/status'
import { canAccess } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useDashboard } from '@/features/dashboard/useDashboard'
import { useMyWork } from '@/features/ish/queries'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { formatNumber, formatQuantity } from '@/lib/format'
import {
  type AppNote,
  type NoteLevel,
  disablePush,
  enablePush,
  isUnseen,
  markSeen,
  pushDenied,
  pushEnabled,
  pushSupported,
  readSeen,
  showPush,
  sortNotes,
} from './notifications'

const LEVEL_STYLE: Record<NoteLevel, string> = {
  critical: 'bg-danger/10 text-danger-ink dark:bg-danger/20',
  warning: 'bg-warning/12 text-warning-ink dark:bg-warning/20',
  info: 'bg-brand/10 text-accent dark:bg-brand/20',
}

/** Hamma manbalardan bildirishnomalar ro'yxati (har biri faqat ruxsati borlarga) */
function useNotes(): AppNote[] {
  const { t } = useTranslation()
  const language = useLanguage()
  const profile = useCurrentProfile()
  const { data } = useDashboard()
  const work = useMyWork({ poll: true })
  const docs = useDocuments(canAccess(profile, 'hujjat'))

  return useMemo(() => {
    const checks = work.data?.checks ?? {}
    const list: AppNote[] = []

    const faults = checks.faults
    if (faults && faults.count > 0 && canAccess(profile, 'nosozlik')) {
      const stopped = faults.extra ?? 0
      list.push({
        id: 'faults',
        to: getNavItem('nosozlik').path,
        icon: Wrench,
        level: stopped > 0 ? 'critical' : 'warning',
        title: stopped > 0 ? t('header.faultsStop', { count: stopped }) : t('header.faultsOpen'),
        sub: t('header.faultsCount', { count: faults.count }),
        sig: `${faults.count}:${stopped}`,
      })
    }
    for (const item of buildNotifications(data)) {
      const critical = item.level === 'critical'
      list.push({
        id: `stock-${item.id}`,
        to: getNavItem('rezervuar').path,
        icon: Fuel,
        level: critical ? 'critical' : 'warning',
        title: t(critical ? 'header.criticalStock' : 'header.lowStock', {
          name: item.item.name[language],
        }),
        sub: t('header.stockLeft', {
          amount: formatQuantity(item.item.stock, item.item.unit, language),
        }),
        sig: item.level,
      })
    }
    const alerts = checks.alerts
    if (alerts && alerts.count > 0 && canAccess(profile, 'ai')) {
      const critical = (alerts.extra ?? 0) > 0
      list.push({
        id: 'alerts',
        to: getNavItem('ai').path,
        icon: Bot,
        level: critical ? 'critical' : 'warning',
        title: t('header.aiAlerts', { count: alerts.count }),
        sub: t('header.aiAlertsSub'),
        sig: `${alerts.count}:${alerts.extra ?? 0}`,
      })
    }
    const team = checks.team
    if (team && (team.extra ?? 0) > 0 && canAccess(profile, 'shifts')) {
      list.push({
        id: 'team',
        to: getNavItem('shifts').path,
        icon: UserX,
        level: 'warning',
        title: t('header.teamLate', { count: team.extra ?? 0 }),
        sub: t('header.teamLateSub'),
        sig: String(team.extra),
      })
    }
    if (docs.data) {
      const { expired, soon } = countDocs(docs.data.documents, docs.data.today)
      if (expired + soon > 0) {
        list.push({
          id: 'documents',
          to: getNavItem('hujjat').path,
          icon: FileClock,
          level: expired > 0 ? 'critical' : 'warning',
          title:
            expired > 0
              ? t('header.docsExpired', { count: expired })
              : t('header.docsSoon', { count: soon }),
          sub: t('header.docsSub'),
          sig: `${expired}:${soon}`,
        })
      }
    }
    const credit = checks.credit
    if (credit && credit.count > 0 && canAccess(profile, 'nasiya')) {
      list.push({
        id: 'credit',
        to: getNavItem('nasiya').path,
        icon: HandCoins,
        level: 'warning',
        title: t('header.creditOverdue', { count: credit.count }),
        sub: `${formatNumber(credit.extra ?? 0)} ${t('common.currency')}`,
        sig: String(credit.count),
      })
    }
    const drafts = checks.drafts
    if (drafts && drafts.count > 0 && canAccess(profile, 'kunlik')) {
      list.push({
        id: 'drafts',
        to: getNavItem('kunlik').path,
        icon: ReceiptText,
        level: 'info',
        title: t('header.drafts', { count: drafts.count }),
        sub: t('header.draftsSub'),
        sig: String(drafts.count),
      })
    }
    const closed = checks.day_closed
    if (closed && !closed.done && canAccess(profile, 'kunlik')) {
      list.push({
        id: 'day-closed',
        to: getNavItem('kunlik').path,
        icon: CalendarX,
        level: 'info',
        title: t('header.dayOpen'),
        sub: t('header.dayOpenSub'),
        sig: 'open',
      })
    }
    return sortNotes(list)
  }, [work.data, data, docs.data, profile, t, language])
}

/**
 * Bildirishnomalar (qo'ng'iroqcha): uskuna va nosozliklar, kam qolgan yoqilg'i, AI ogohlantirishlari,
 * kechikkan xodimlar, muddati o'tgan nasiya, tasdiq kutayotgan cheklar, yopilmagan kun.
 * Eng muhimlari tepada. Raqam — faqat hali ko'rilmaganlar; panel ochilganda hammasi "ko'rildi" bo'ladi.
 * Yangi muhim xabar paydo bo'lsa — ekranning tepasida qisqa xabar (va ruxsat berilgan bo'lsa,
 * kompyuter/telefon ekranida ham).
 */
export function NotificationsMenu() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const profile = useCurrentProfile()
  const userId = profile.id
  const notes = useNotes()
  const [seen, setSeen] = useState(() => readSeen(userId))
  // Panel ochilgan paytdagi "yangi"lar — ro'yxatda nuqta bilan ko'rsatiladi
  const [freshAtOpen, setFreshAtOpen] = useState<Set<string>>(new Set())
  const [push, setPush] = useState(pushEnabled)
  const [toast, setToast] = useState<AppNote | null>(null)

  const unseen = notes.filter((note) => isUnseen(note, seen))
  const unseenCritical = unseen.some((note) => note.level === 'critical')
  const label =
    unseen.length > 0
      ? `${t('header.notifications')} (${t('header.newCount', { count: unseen.length })})`
      : t('header.notifications')

  // Yangi paydo bo'lgan muhim xabarlar: birinchi yuklanishdagilar emas (ular raqamda ko'rinadi)
  const known = useRef<Set<string> | null>(null)
  useEffect(() => {
    const keys = new Set(notes.map((note) => `${note.id}:${note.sig}`))
    if (known.current === null) {
      if (notes.length > 0 || keys.size === 0) known.current = keys
      return
    }
    const fresh = notes.filter(
      (note) =>
        note.level !== 'info' &&
        !known.current?.has(`${note.id}:${note.sig}`) &&
        isUnseen(note, seen),
    )
    known.current = keys
    const top = fresh[0]
    if (!top) return
    setToast(top)
    showPush(top, (to) => void navigate(to))
  }, [notes, seen, navigate])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 10_000)
    return () => window.clearTimeout(timer)
  }, [toast])

  function handleOpenChange(open: boolean) {
    if (!open) return
    setFreshAtOpen(new Set(unseen.map((note) => note.id)))
    setSeen(markSeen(userId, notes))
    setToast(null)
  }

  async function togglePush() {
    if (push) {
      disablePush()
      setPush(false)
      return
    }
    setPush(await enablePush())
  }

  return (
    <>
      <Popover
        label={label}
        onOpenChange={handleOpenChange}
        triggerClassName="relative grid size-9 place-items-center rounded-lg border border-line bg-card text-ink-muted shadow-card transition-colors hover:bg-panel-3 hover:text-ink pointer-coarse:size-10"
        panelClassName="w-[22rem] max-w-[calc(100vw-1rem)] p-0 max-sm:fixed max-sm:inset-x-2 max-sm:top-12 max-sm:w-auto"
        trigger={
          <>
            {unseenCritical ? (
              <BellRing className="size-[18px] text-danger-ink" aria-hidden="true" />
            ) : (
              <Bell className="size-[18px]" aria-hidden="true" />
            )}
            {unseen.length > 0 && (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute -top-1.5 -right-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[10px] font-bold text-white ring-2 ring-app',
                  unseenCritical ? 'bg-danger' : 'bg-brand',
                )}
              >
                {unseen.length > 9 ? '9+' : unseen.length}
              </span>
            )}
          </>
        }
      >
        {(close) => (
          <div className="flex max-h-[min(75dvh,34rem)] flex-col">
            <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
              <p className="text-sm font-semibold text-ink">{t('header.notifications')}</p>
              {notes.length > 0 && (
                <span className="rounded-full bg-panel-3 px-2 py-0.5 text-xs font-semibold text-ink-muted tabular-nums">
                  {notes.length}
                </span>
              )}
            </div>
            {notes.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-6 py-8 text-center">
                <span className="grid size-11 place-items-center rounded-full bg-success/10 text-success-ink">
                  <BellOff className="size-5" aria-hidden="true" />
                </span>
                <p className="text-sm font-medium text-ink">{t('header.allClear')}</p>
                <p className="text-xs text-ink-muted">{t('header.noNotifications')}</p>
              </div>
            ) : (
              <ul className="overflow-y-auto p-1.5">
                {notes.map((note) => {
                  const fresh = freshAtOpen.has(note.id)
                  return (
                    <li key={note.id}>
                      <Link
                        to={note.to}
                        onClick={close}
                        className="flex min-h-14 items-center gap-3 rounded-lg px-2.5 py-2.5 hover:bg-panel-3"
                      >
                        <span
                          className={cn(
                            'grid size-9 shrink-0 place-items-center rounded-full',
                            LEVEL_STYLE[note.level],
                          )}
                        >
                          <note.icon className="size-[18px]" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-ink">
                            <span className="sr-only">{t(`header.level.${note.level}`)}: </span>
                            {note.title}
                          </span>
                          <span className="block text-xs text-ink-muted">{note.sub}</span>
                        </span>
                        {fresh && (
                          <span className="size-2 shrink-0 rounded-full bg-brand">
                            <span className="sr-only">{t('header.new')}</span>
                          </span>
                        )}
                        <ChevronRight
                          className="size-4 shrink-0 text-ink-faint"
                          aria-hidden="true"
                        />
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
            {pushSupported() && (
              <div className="border-t border-line px-4 py-3">
                <button
                  type="button"
                  role="switch"
                  aria-checked={push}
                  onClick={() => void togglePush()}
                  className="flex w-full items-center justify-between gap-3 text-left"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-ink">
                      {t('header.pushTitle')}
                    </span>
                    <span className="block text-xs text-ink-muted">
                      {pushDenied() ? t('header.pushDenied') : t('header.pushSub')}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      'relative h-6 w-10 shrink-0 rounded-full transition-colors',
                      push ? 'bg-brand' : 'bg-line-strong',
                    )}
                  >
                    <span
                      className={cn(
                        'absolute top-0.5 size-5 rounded-full bg-white shadow-card transition-[left]',
                        push ? 'left-[1.125rem]' : 'left-0.5',
                      )}
                    />
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </Popover>

      {toast && (
        <div
          role="status"
          className="fixed inset-x-2 top-16 z-[70] mx-auto flex max-w-sm animate-fade-in items-start gap-3 rounded-xl border border-line bg-panel p-3 shadow-pop sm:right-4 sm:left-auto"
        >
          <span
            className={cn(
              'grid size-9 shrink-0 place-items-center rounded-full',
              LEVEL_STYLE[toast.level],
            )}
          >
            <toast.icon className="size-[18px]" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink">{toast.title}</p>
            <p className="text-xs text-ink-muted">{toast.sub}</p>
            <Link
              to={toast.to}
              onClick={() => {
                setSeen(markSeen(userId, notes))
                setToast(null)
              }}
              className="mt-1.5 inline-flex min-h-8 items-center text-sm font-semibold text-accent"
            >
              {t('header.open')}
            </Link>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label={t('common.close')}
            className="grid size-8 shrink-0 place-items-center rounded-lg text-ink-muted hover:bg-panel-3"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  )
}
