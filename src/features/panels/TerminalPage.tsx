import { CreditCard, FileSpreadsheet, Plus, Settings2 } from 'lucide-react'
import { useMemo, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { adminItemsFor, adminPath } from '@/features/admin/admin-nav'
import { Skel } from '@/features/admin/kit'
import { can, canSeeAll } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { toDateKey } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { useNow } from '@/lib/useNow'
import { BanksTab } from './terminal/BanksTab'
import { CardRail } from './terminal/CardRail'
import { DayPanel } from './terminal/DayPanel'
import { DaysPanel } from './terminal/DaysPanel'
import { EntryPanel } from './terminal/EntryPanel'
import { ImportModal } from './terminal/ImportModal'
import { PeriodCheck } from './terminal/PanelLinks'
import { useTerminalBanks, useTerminalFlow } from './terminal/queries'
import { ReceiptsTab } from './terminal/ReceiptsTab'
import type { ScanEntry } from './terminal/ScanItem'
import { commonUnit, linesToFlow, railCards, scopeDays, scopeTotals } from './terminal/scope'
import { ScopeHero } from './terminal/ScopeHero'
import { readView, writeView, type Section, type ViewPatch } from './terminal/view'
import { ViewBar } from './terminal/ViewBar'
import './terminal/flow.css'
import './terminal/terminal.css'

const SECTIONS: readonly Section[] = ['days', 'entry', 'receipts', 'bank']

/**
 * Terminal paneli. Tartibi bitta: tepada kartalar («Umumiy», Uzcard, Humo …) — bosilgani ochiladi,
 * pastdagi hamma narsa faqat shu kartaniki; davr yoki kun ham bitta joyda tanlanadi. Bo'limlar:
 * Kunma-kun (bank bilan tekshirish), Kiritish, Cheklar va Bank puli.
 * Kassir faqat o'zi kiritganini ko'radi; tuzatish — faqat ega/admin, sabab bilan.
 */
export function TerminalPage() {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const today = toDateKey(useNow())
  const manager = can(profile, 'terminal', 'edit')
  const canCreate = can(profile, 'terminal', 'create')
  // Terminalni ulash (kalit, manbalar) — admin panelda (Qurilmalar)
  const canManage = adminItemsFor(profile).some((item) => item.key === 'devices')
  const seesAll = canSeeAll(profile, 'terminal')

  const [params, setParams] = useSearchParams()
  const view = readView(params, today, seesAll)
  const { kind: scope, section, span } = view
  const change = (patch: ViewPatch, replace = false) =>
    setParams((current) => writeView(current, patch), { replace })

  const [scans, setScans] = useState<ScanEntry[]>([])
  const [importing, setImporting] = useState(false)

  // Butun shoxobcha hisobi — kunma-kun so'rovdan; kassirniki — o'zi kiritgan qatorlardan
  const flow = useTerminalFlow(span, seesAll)
  const banks = useTerminalBanks(seesAll ? { from: today, to: today } : span)
  const query = seesAll ? flow : banks
  const days = useMemo(
    () => (seesAll ? (flow.data ?? []) : linesToFlow(banks.data?.lines ?? [])),
    [seesAll, flow.data, banks.data],
  )
  const cards = useMemo(() => {
    const accepted = (banks.data?.banks ?? [])
      .filter((bank) => bank.isActive)
      .flatMap((bank) => bank.kinds)
    return railCards(days, accepted, scope)
  }, [days, banks.data, scope])
  const totals = useMemo(() => scopeTotals(scopeDays(days, scope)), [days, scope])
  const unit = commonUnit(days)

  return (
    <div className="view tm">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c2)' } as CSSProperties}>
          <div className="res-ico">
            <CreditCard aria-hidden="true" />
          </div>
          <div>
            <h1>{t('nav.terminal')}</h1>
            <p>{t('panels.terminal.sub')}</p>
          </div>
        </div>
        <div className="btn-row tm-actions">
          {canCreate && section !== 'entry' ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => change({ section: 'entry' })}
            >
              <Plus aria-hidden="true" />
              {t('panels.terminal.enter')}
            </button>
          ) : null}
          {canCreate && seesAll ? (
            <button type="button" className="btn" onClick={() => setImporting(true)}>
              <FileSpreadsheet aria-hidden="true" />
              {t('panels.terminal.import.button')}
            </button>
          ) : null}
          {canManage ? (
            <Link
              className="btn btn-icon"
              to={`${adminPath('devices')}?tab=terminals`}
              aria-label={t('panels.terminal.connectLabel')}
              title={t('panels.terminal.connectLabel')}
            >
              <Settings2 aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      </div>

      <CardRail
        cards={cards}
        picked={scope}
        pending={query.isPending}
        onPick={(kind) => change({ kind })}
      />
      <ViewBar
        view={view}
        today={today}
        sections={seesAll ? SECTIONS : SECTIONS.filter((item) => item !== 'days')}
        onChange={change}
      />
      <ScopeHero
        scope={scope}
        span={span}
        totals={totals}
        share={cards.find((card) => card.scope === scope)?.share ?? null}
        unit={unit}
        pending={query.isPending}
        ownOnly={!seesAll}
      />

      {query.isError ? (
        <div className="alert">{t(`errors.${toAppError(query.error).code}`)}</div>
      ) : null}

      {section === 'entry' ? (
        <EntryPanel
          day={view.day ?? today}
          scope={scope}
          manager={manager}
          canCreate={canCreate}
          scans={scans}
          setScans={setScans}
          onDay={(day) => change({ day }, true)}
        />
      ) : section === 'receipts' ? (
        <ReceiptsTab
          key={`${scope}-${span.from}-${span.to}`}
          span={span}
          scope={scope}
          manager={manager}
          canCreate={canCreate}
        />
      ) : section === 'bank' ? (
        <BanksTab span={span} scope={scope} manager={manager} canCreate={canCreate} />
      ) : view.day ? (
        <DayPanel
          key={view.day}
          day={view.day}
          today={today}
          scope={scope}
          info={days.find((item) => item.day === view.day)}
          manager={manager}
          onKind={(kind) => change({ kind })}
        />
      ) : flow.isPending ? (
        <Skel height={360} />
      ) : (
        <>
          <DaysPanel
            days={days}
            scope={scope}
            totals={totals}
            unit={unit}
            onOpen={(day) => change({ day })}
          />
          {scope === null ? (
            <PeriodCheck span={span} days={flow.isPlaceholderData ? undefined : flow.data} />
          ) : null}
        </>
      )}

      {importing ? <ImportModal open onClose={() => setImporting(false)} /> : null}
    </div>
  )
}
