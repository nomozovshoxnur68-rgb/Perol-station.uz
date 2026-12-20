import {
  ArrowLeftRight,
  CircleCheck,
  CircleDashed,
  FileX,
  SearchX,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'
import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { KIND_COLOR } from '../kindColors'
import type { TerminalKind } from '../types'
import { signedNumber, type ScopeDay, type ScopeState } from './scope'
import { useScopeName } from './useScopeName'

/** Karta turi: rangli nuqta va nomi */
export function KindName({ kind }: { kind: TerminalKind }) {
  const name = useScopeName()
  return (
    <span className="fl-kind">
      <i style={{ '--k': KIND_COLOR[kind] } as CSSProperties} aria-hidden="true" />
      {name(kind)}
    </span>
  )
}

const STATE_LOOK: Record<ScopeState, { icon: LucideIcon; tone: string | null }> = {
  match: { icon: CircleCheck, tone: 'badge-ok' },
  gap: { icon: TriangleAlert, tone: 'badge-warn' },
  kinds: { icon: ArrowLeftRight, tone: 'badge-warn' },
  missing: { icon: SearchX, tone: 'badge-warn' },
  notEntered: { icon: CircleDashed, tone: 'badge-warn' },
  noBank: { icon: FileX, tone: null },
}

/** Kun holati: kassaga kiritilgan pul bank to'lovlariga mosmi */
export function StateBadge({ day }: { day: Pick<ScopeDay, 'state' | 'diff'> }) {
  const { t } = useTranslation()
  const { icon: Icon, tone } = STATE_LOOK[day.state]
  return (
    <span className={cn('badge', tone)} title={t(`panels.terminal.scope.hint.${day.state}`)}>
      <Icon aria-hidden="true" />
      {day.state === 'gap' && day.diff !== null
        ? t('panels.terminal.scope.gap', { sum: signedNumber(day.diff) })
        : t(`panels.terminal.scope.state.${day.state}`)}
    </span>
  )
}
