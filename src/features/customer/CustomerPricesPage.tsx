import { Star } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Seg } from '@/features/admin/kit'
import type { FuelKind } from '@/features/dashboard/types'
import { toAppError } from '@/lib/errors'
import { BranchMeta, FuelList, StatusBadge } from './components'
import { useBranchText } from './hooks'
import { useBranches } from './queries'

const KIND_ORDER: readonly FuelKind[] = ['methane', 'propane', 'petrol', 'diesel']

/** Narxlar va holat: har bir filialda yoqilg'i narxi, bosimi, ochiq/yopiq, ish vaqti */
export function CustomerPricesPage() {
  const { t } = useTranslation()
  const text = useBranchText()
  const branches = useBranches()
  const [kind, setKind] = useState<FuelKind | 'all'>('all')
  const list = branches.data ?? []
  const kinds = KIND_ORDER.filter((value) =>
    list.some((branch) => branch.fuels.some((fuel) => fuel.kind === value)),
  )

  return (
    <div className="view">
      <div className="dash-hero">
        <div>
          <div className="eyebrow">{t('customer.prices.eyebrow')}</div>
          <h1>{t('customer.prices.title')}</h1>
          <p>{t('customer.prices.sub')}</p>
        </div>
        {kinds.length > 1 ? (
          <Seg
            label={t('customer.prices.filter')}
            value={kind}
            onChange={setKind}
            options={[
              { value: 'all', label: t('common.all') },
              ...kinds.map((value) => ({ value, label: t(`fuelKinds.${value}`) })),
            ]}
          />
        ) : null}
      </div>

      {branches.isError ? (
        <div className="alert">{t(`errors.${toAppError(branches.error).code}`)}</div>
      ) : branches.isPending ? (
        <div className="cu-branches">
          <div className="card skeleton" style={{ height: 320 }} />
          <div className="card skeleton" style={{ height: 320 }} />
        </div>
      ) : list.length === 0 ? (
        <div className="card empty">{t('customer.noBranches')}</div>
      ) : (
        <div className="cu-branches">
          {list.map((branch) => {
            const fuels =
              kind === 'all' ? branch.fuels : branch.fuels.filter((fuel) => fuel.kind === kind)
            return (
              <section key={branch.id} className="card cu-branch" aria-label={text.name(branch)}>
                <div className="cu-branch-head">
                  <h2>{text.name(branch)}</h2>
                  {branch.isMain ? (
                    <span className="badge badge-info">
                      <Star aria-hidden="true" />
                      {t('customer.main')}
                    </span>
                  ) : null}
                </div>
                <StatusBadge branch={branch} large />
                {branch.statusNote ? <div className="cu-note">{branch.statusNote}</div> : null}
                <BranchMeta branch={branch} />
                {fuels.length === 0 && kind !== 'all' ? (
                  <div className="muted sm">
                    {t('customer.prices.noKind', { kind: t(`fuelKinds.${kind}`) })}
                  </div>
                ) : (
                  <FuelList fuels={fuels} />
                )}
              </section>
            )
          })}
        </div>
      )}

      <p className="muted sm" style={{ marginTop: 18 }}>
        {t('customer.prices.note')}
      </p>
    </div>
  )
}
