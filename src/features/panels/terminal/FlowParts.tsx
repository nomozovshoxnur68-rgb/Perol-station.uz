import { CircleCheck, CircleDashed, FileX, TriangleAlert } from 'lucide-react'
import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { formatNumber } from '@/lib/format'
import { KIND_COLOR } from '../kindColors'
import type { TerminalKind } from '../types'
import { dayNet, flowState, type FlowDay, type KindSum } from './flow'

const kindStyle = (kind: TerminalKind) => ({ '--k': KIND_COLOR[kind] }) as CSSProperties

/** Karta turi: rangli nuqta va nomi. "Boshqa" bank fayllarida — QR orqali to'lov */
export function KindName({ kind }: { kind: TerminalKind }) {
  const { t } = useTranslation()
  return (
    <span className="fl-kind">
      <i style={kindStyle(kind)} aria-hidden="true" />
      {kind === 'other' ? t('panels.terminal.flow.qr') : t(`panels.kinds.${kind}`)}
    </span>
  )
}

/** Karta turlarining ulushi — bitta chiziqda */
export function KindShare({ kinds }: { kinds: readonly KindSum[] }) {
  return (
    <div className="bk-share" aria-hidden="true">
      {kinds.map((item) =>
        item.net > 0 ? (
          <i key={item.kind} style={{ ...kindStyle(item.kind), flexGrow: item.net }} />
        ) : null,
      )}
    </div>
  )
}

/** Saytga kiritilgan pul bank to'lovlariga mosmi */
export function FlowBadge({ day }: { day: FlowDay }) {
  const { t } = useTranslation()
  const state = flowState(day)
  if (state === 'match') {
    return (
      <span className="badge badge-ok">
        <CircleCheck aria-hidden="true" />
        {t('panels.terminal.flow.state.match')}
      </span>
    )
  }
  if (state === 'gap') {
    const diff = dayNet(day) - (day.entered ?? 0)
    return (
      <span className="badge badge-warn">
        <TriangleAlert aria-hidden="true" />
        {t('panels.terminal.flow.state.gap', {
          sum: `${diff > 0 ? '+' : '−'}${formatNumber(Math.abs(diff))}`,
        })}
      </span>
    )
  }
  return (
    <span className="badge">
      {state === 'noBank' ? <FileX aria-hidden="true" /> : <CircleDashed aria-hidden="true" />}
      {t(`panels.terminal.flow.state.${state}`)}
    </span>
  )
}
