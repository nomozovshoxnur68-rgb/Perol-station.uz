import {
  ArrowUpRight,
  Banknote,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  EyeOff,
  Lock,
  LockOpen,
  Plus,
  Receipt,
  Tag,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { panelPath } from '@/app/navigation'
import { Skel } from '@/features/admin/kit'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { can, canAccess, canSeeAll } from '@/features/auth/permissions'
import { TeamStrip } from '@/features/jamoa/TeamStrip'
import { QuickIncome } from '@/features/moliya/QuickIncome'
import { PriceDialog } from '@/features/narx/PriceDialog'
import { TankStrip } from '@/features/rezervuar/TankStrip'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import {
  addDays,
  dateFromKey,
  formatDateTime,
  formatLongDate,
  formatTime,
  toDateKey,
} from '@/lib/dates'
import { useDayParam } from '@/lib/dayParam'
import { toAppError } from '@/lib/errors'
import { formatNumber, formatUnit } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { CashPanel } from './kunlik/CashPanel'
import { DailyLog } from './kunlik/DailyLog'
import { EntrySheet, type SheetTarget } from './kunlik/EntrySheet'
import { PumpCard } from './kunlik/PumpCard'
import { RemoveEntryModal, type RemoveTarget } from './kunlik/RemoveEntry'
import { ShiftBadge } from './kunlik/ShiftBadge'
import { canAddTo, dayState, rowEditable } from './kunlik/calc'
import './kunlik/kunlik.css'
import { useKunlikSotuv, useOpenKassaShift } from './queries'
import type { DailyLine, DailyRow, DayPriceChange, KassaFuel, KunlikDay } from './types'

interface Kpi {
  key: string
  label: string
  value: string
  unit?: string
  sub?: string
  icon: LucideIcon
  color: string
  tone?: 'ok' | 'bad' | 'muted'
  /** Shu raqam qayerdan keladi: o'sha panelning shu kuni */
  link?: string
}

/** Shu kundagi narx: bugun — joriy, o'tgan kunda — o'sha kundagi oxirgi narx */
function dayPrice(
  fuel: KassaFuel,
  lines: readonly DailyLine[],
  data: KunlikDay,
  isPast: boolean,
): number {
  if (!isPast) return fuel.price
  const changed = data.priceChanges.filter((change) => change.fuelId === fuel.id)
  const last = changed[changed.length - 1]
  if (last) return last.price
  for (const line of lines) {
    const row = line.rows.findLast((item) => !item.manualPrice && item.visible)
    const known = row ? (row.parts[row.parts.length - 1]?.price ?? row.unitPrice) : null
    if (known) return known
    if (line.prices?.basePrice) return line.prices.basePrice
  }
  return fuel.price
}

/**
 * Kunlik sotuv: har kolonka — yoqilg'i quyish kolonkasi ko'rinishidagi karta. Kuniga
 * istalgancha yozuv qo'shiladi (har smena, istalgan payt), har yozuv o'z vaqti bilan alohida
 * qulflanadi, kun jami — yig'indisi:
 *   sotilgan litr = yakuniy − boshlang'ich (boshlang'ich — shu paytgacha oxirgi ko'rsatkich);
 *   summa = litr × o'sha paytdagi narx (kun davomida narx o'zgarsa — har narxda alohida);
 *   kassada naqd = jami sotuv − terminal − xarajatlar.
 * Kassir — faqat bugun, o'z smenasida. Administrator / Rahbar — istalgan o'tgan kun (o'tgan oy
 * ham), vaqtni va boshlang'ich ko'rsatkichni o'zi yozadi, qulfni sabab bilan ochadi, noto'g'ri
 * yozuvni sabab bilan o'chiradi.
 */
export function KassaPage() {
  const { t } = useTranslation()
  const language = useLanguage()
  const profile = useCurrentProfile()
  const now = useNow(30_000)
  const todayKey = toDateKey(now)
  // null — har doim bugun (yarim tunda o'zi keyingi kunga o'tadi)
  const [pickedDay, setPickedDay] = useDayParam(
    todayKey,
    canSeeAll(profile, 'kassa') || can(profile, 'kassa', 'edit'),
  )
  const day = pickedDay ?? todayKey
  const isPast = day < todayKey
  const query = useKunlikSotuv(isPast ? day : null)
  const data = query.data
  const shownDay = data?.day === day ? data : undefined
  const canPickDay = Boolean(data && (data.manager || data.seeAll))
  const openShift = useOpenKassaShift()

  const [sheet, setSheet] = useState<SheetTarget | null>(null)
  const [removing, setRemoving] = useState<RemoveTarget | null>(null)
  const [pricing, setPricing] = useState<string | null>(null)

  // Smena vaqti kelgan (jadval bo'yicha) — sahifa ochilganda smena o'zi boshlanadi
  const autoOpened = useRef<string | null>(null)
  const startShift = openShift.mutate
  const shift = data?.shift
  const shiftDue =
    !isPast &&
    shift?.state === 'scheduled' &&
    shift.id !== null &&
    shift.scheduledStart !== null &&
    new Date(shift.scheduledStart).getTime() <= now.getTime()
  useEffect(() => {
    if (!shiftDue || !shift?.id || autoOpened.current === shift.id) return
    autoOpened.current = shift.id
    startShift()
  }, [shiftDue, shift?.id, startShift])

  const state = shownDay ? dayState(shownDay.lines) : null
  const blocked =
    shownDay !== undefined &&
    !shownDay.manager &&
    shownDay.canCreate &&
    !isPast &&
    shownDay.shift.state === 'none'
  const firstAddable = shownDay?.lines.find((line) => canAddTo(line, shownDay)) ?? null
  const entries = shownDay?.lines.reduce((sum, line) => sum + line.rows.length, 0) ?? 0

  const goDay = (next: string) => setPickedDay(next >= todayKey ? null : next)

  // Kolonkalarni yoqilg'i bo'yicha guruhlash (tartib — serverdagidek)
  const groups: { fuelId: string; fuel: KassaFuel | undefined; lines: DailyLine[] }[] = []
  for (const line of shownDay?.lines ?? []) {
    const last = groups[groups.length - 1]
    if (last && last.fuelId === line.fuelId) last.lines.push(line)
    else {
      groups.push({
        fuelId: line.fuelId,
        fuel: shownDay?.fuels.find((item) => item.id === line.fuelId),
        lines: [line],
      })
    }
  }

  const askRemove = (line: DailyLine, row: DailyRow) =>
    setRemoving({
      row,
      pumpName: line.pumpName,
      unit: shownDay?.fuels.find((item) => item.id === line.fuelId)?.unit ?? 'l',
    })

  const kpis: Kpi[] = shownDay
    ? [
        {
          key: 'sales',
          label: t('panels.kunlik.kpi.sales'),
          value: formatNumber(shownDay.salesTotal),
          unit: t('panels.som'),
          sub: t('panels.kunlik.kpi.entriesSub', { n: entries }),
          icon: Receipt,
          color: 'var(--c1)',
        },
        {
          key: 'terminal',
          label: t('panels.kunlik.kpi.terminal'),
          value: formatNumber(shownDay.terminalNet),
          unit: t('panels.som'),
          sub: t('panels.terminal.countN', {
            n: shownDay.terminal.reduce((sum, line) => sum + line.count, 0),
          }),
          icon: CreditCard,
          color: 'var(--c2)',
          ...(canAccess(profile, 'terminal') ? { link: panelPath('terminal', day) } : {}),
        },
        shownDay.cashInTill === null
          ? {
              key: 'cash',
              label: t('panels.kunlik.kpi.cash'),
              value: t('panels.kassa.blindShort'),
              sub: t('panels.kunlik.kpi.cashBlind'),
              icon: EyeOff,
              color: 'var(--muted)',
              tone: 'muted',
            }
          : {
              key: 'cash',
              label: t('panels.kunlik.kpi.cash'),
              value: `${shownDay.cashInTill < 0 ? '−' : ''}${formatNumber(Math.abs(shownDay.cashInTill))}`,
              unit: t('panels.som'),
              sub: t('panels.kunlik.kpi.cashSub'),
              icon: Banknote,
              color: 'var(--ok)',
              tone: shownDay.cashInTill < 0 ? 'bad' : 'ok',
            },
        {
          key: 'state',
          label: t('panels.kunlik.kpi.state'),
          value:
            state?.state === 'locked'
              ? t('panels.kunlik.kpi.locked')
              : state?.state === 'empty'
                ? t('panels.kunlik.kpi.empty')
                : t('panels.kunlik.kpi.open'),
          sub:
            state && state.reopened > 0
              ? t('panels.kunlik.kpi.reopened', { n: state.reopened })
              : state
                ? t('panels.kunlik.kpi.lockedOf', { done: state.done, total: state.total })
                : '',
          icon: state?.state === 'locked' ? Lock : LockOpen,
          color: state?.state === 'locked' ? 'var(--ok)' : 'var(--warn)',
          tone: state?.state === 'locked' ? 'ok' : undefined,
        },
      ]
    : []

  return (
    <div className="view ks">
      <div className="ks-hero">
        <div className="ks-hero-main">
          <div className="ks-hero-ico">
            <Receipt aria-hidden="true" />
          </div>
          <div>
            <h1>{t('nav.kassa')}</h1>
            <div className="ks-hero-sub">
              <span>{formatLongDate(dateFromKey(day), language)}</span>
              {shownDay ? (
                <ShiftBadge
                  shift={shownDay.shift}
                  opening={openShift.isPending}
                  onStart={() => startShift()}
                />
              ) : null}
            </div>
          </div>
        </div>
        <div className="ks-hero-tools">
          {canPickDay ? (
            <div className="ks-daynav" role="group" aria-label={t('panels.day')}>
              <button
                type="button"
                className="btn btn-sm btn-icon"
                aria-label={t('panels.prevDay')}
                title={t('panels.prevDay')}
                onClick={() => goDay(toDateKey(addDays(dateFromKey(day), -1)))}
              >
                <ChevronLeft aria-hidden="true" />
              </button>
              <input
                type="date"
                className="field"
                value={day}
                max={todayKey}
                aria-label={t('panels.day')}
                onChange={(event) => {
                  const next = event.target.value
                  if (next && next <= todayKey) goDay(next)
                }}
              />
              <button
                type="button"
                className="btn btn-sm btn-icon"
                aria-label={t('panels.kunlik.nextDay')}
                title={t('panels.kunlik.nextDay')}
                disabled={!isPast}
                onClick={() => goDay(toDateKey(addDays(dateFromKey(day), 1)))}
              >
                <ChevronRight aria-hidden="true" />
              </button>
              {isPast ? (
                <button type="button" className="btn btn-sm" onClick={() => setPickedDay(null)}>
                  {t('panels.today')}
                </button>
              ) : null}
            </div>
          ) : (
            <span className="ks-shift is-manager">{t('panels.kassa.onlyToday')}</span>
          )}
          {shownDay?.canEnter ? (
            <button
              type="button"
              className="btn btn-primary ks-hero-add"
              disabled={!firstAddable}
              onClick={() => firstAddable && setSheet({ lineKey: firstAddable.key, rowId: null })}
            >
              <Plus aria-hidden="true" />
              {t('panels.kunlik.add')}
            </button>
          ) : null}
        </div>
      </div>

      {isPast && shownDay?.manager ? (
        <div className="alert info">{t('panels.kunlik.pastNote')}</div>
      ) : null}

      {query.isPending ? (
        <Skel height={460} />
      ) : query.isError && !shownDay ? (
        <div className="alert">
          {t(`errors.${toAppError(query.error).code}`)}{' '}
          <button type="button" className="link-btn" onClick={() => void query.refetch()}>
            {t('common.retry')}
          </button>
        </div>
      ) : shownDay ? (
        <>
          <div className="ks-kpis">
            {kpis.map((kpi) => (
              <div
                key={kpi.key}
                className={cn('card ks-kpi', kpi.tone && `tone-${kpi.tone}`)}
                style={{ '--k': kpi.color } as CSSProperties}
              >
                <div className="ks-kpi-top">
                  <span>{kpi.label}</span>
                  {kpi.link ? (
                    <Link
                      className="btn btn-sm btn-icon"
                      to={kpi.link}
                      aria-label={t('nav.terminal')}
                      title={t('nav.terminal')}
                    >
                      <ArrowUpRight aria-hidden="true" />
                    </Link>
                  ) : (
                    <kpi.icon aria-hidden="true" />
                  )}
                </div>
                <div className="ks-kpi-value">
                  {kpi.key === 'state' ? <span className="ks-state">{kpi.value}</span> : kpi.value}
                  {kpi.unit ? <small>{kpi.unit}</small> : null}
                </div>
                {kpi.sub ? <div className="ks-kpi-sub">{kpi.sub}</div> : null}
              </div>
            ))}
          </div>

          <div className="ks-layout">
            <div className="card ks-counter">
              <div className="ks-counter-head">
                <div>
                  <h2>{t('panels.kunlik.counter.title')}</h2>
                  <div className="muted sm">
                    {shownDay.manager
                      ? t('panels.kunlik.counter.subManager')
                      : t('panels.kunlik.counter.sub')}
                  </div>
                </div>
              </div>

              {blocked ? (
                <div className="ks-blocked" role="status">
                  <CalendarClock aria-hidden="true" />
                  <div>
                    <b>{t('panels.kunlik.shift.blockedTitle')}</b>
                    <p>{t('panels.kunlik.shift.blockedText')}</p>
                    {shownDay.shift.nextStart ? (
                      <p>
                        {t('panels.kunlik.shift.next', {
                          when: formatDateTime(new Date(shownDay.shift.nextStart), language, now),
                        })}
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {groups.length === 0 ? (
                <div className="empty">{t('panels.kunlik.counter.noLines')}</div>
              ) : (
                <div className="ks-fuels">
                  {groups.map((group) => (
                    <section
                      key={group.fuelId}
                      className="ks-fuel"
                      style={{ '--k': `var(--c${group.fuel?.colorSlot ?? 8})` } as CSSProperties}
                    >
                      <div className="ks-fuel-head">
                        <span className="ks-fuel-name">
                          <i aria-hidden="true" />
                          {group.fuel?.name[language] ?? '—'}
                        </span>
                        {group.fuel ? (
                          <span className="ks-fuel-price">
                            {t('panels.kunlik.counter.pricePer', {
                              unit: formatUnit(group.fuel.unit, language),
                            })}{' '}
                            <b>
                              {formatNumber(dayPrice(group.fuel, group.lines, shownDay, isPast), 2)}
                            </b>{' '}
                            {t('panels.som')}
                            {shownDay.canPrice && !isPast ? (
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => setPricing(group.fuelId)}
                              >
                                <Tag aria-hidden="true" />
                                {t('narx.change')}
                              </button>
                            ) : null}
                          </span>
                        ) : null}
                      </div>
                      <PriceTimeline
                        changes={shownDay.priceChanges.filter(
                          (change) => change.fuelId === group.fuelId,
                        )}
                      />
                      <div className="ks-pumps">
                        {group.lines.map((line) => (
                          <PumpCard
                            key={line.key}
                            line={line}
                            fuel={group.fuel}
                            price={
                              group.fuel
                                ? dayPrice(group.fuel, [line], shownDay, isPast)
                                : (line.prices?.basePrice ?? 0)
                            }
                            canAdd={canAddTo(line, shownDay)}
                            manager={shownDay.manager}
                            editable={(row) => rowEditable(row, shownDay)}
                            onAdd={() => setSheet({ lineKey: line.key, rowId: null })}
                            onEdit={(row) => setSheet({ lineKey: line.key, rowId: row.id })}
                            onRemove={(row) => askRemove(line, row)}
                          />
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              )}
            </div>

            <div className="ks-side">
              <CashPanel data={shownDay} isPast={isPast} />
            </div>
          </div>

          <div className="card">
            <div className="section-head">
              <div>
                <h2 className="section-title">{t('panels.kunlik.log.title')}</h2>
                <div className="muted sm">
                  {shownDay.manager
                    ? t('panels.kunlik.log.subManager')
                    : t('panels.kunlik.log.sub')}
                </div>
              </div>
            </div>
            <DailyLog
              data={shownDay}
              onEdit={(line, row) => setSheet({ lineKey: line.key, rowId: row.id })}
              onRemove={askRemove}
            />
          </div>

          {isPast ? null : (
            <>
              <TeamStrip />
              <QuickIncome />
              <TankStrip />
            </>
          )}
        </>
      ) : (
        <Skel height={460} />
      )}

      {sheet && shownDay ? (
        <EntrySheet
          key={`${sheet.lineKey}|${sheet.rowId ?? 'new'}|${shownDay.day}`}
          data={shownDay}
          target={sheet}
          todayKey={todayKey}
          now={now}
          onClose={() => setSheet(null)}
          onSavedDay={goDay}
        />
      ) : null}

      <RemoveEntryModal target={removing} onClose={() => setRemoving(null)} />

      {pricing ? <PriceDialog fuelId={pricing} onClose={() => setPricing(null)} /> : null}
    </div>
  )
}

/** Shu kundagi narx o'zgarishlari: "14:30 · 4 300 → 4 500 · Rustam" */
function PriceTimeline({ changes }: { changes: readonly DayPriceChange[] }) {
  const { t } = useTranslation()
  if (changes.length === 0) return null
  return (
    <ul className="ks-timeline" aria-label={t('panels.kunlik.price.timeline')}>
      {changes.map((change) => (
        <li key={change.id}>
          <b>{formatTime(new Date(change.startsAt))}</b>
          <span className="num">
            {formatNumber(change.oldPrice, 2)} → <b>{formatNumber(change.price, 2)}</b>
          </span>
          {change.byName ? <span className="muted">{change.byName}</span> : null}
        </li>
      ))}
    </ul>
  )
}
