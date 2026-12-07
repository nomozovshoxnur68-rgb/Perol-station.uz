import { Fuel, Gauge, LayoutGrid, Tags, Truck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { PageHeader } from '@/components/ui/PageHeader'
import { TabBar } from '@/components/ui/TabBar'
import { DeliveriesTab } from './components/DeliveriesTab'
import { OverviewTab } from './components/OverviewTab'
import { StockTab } from './components/StockTab'
import { TypesTab } from './components/TypesTab'

type TabKey = 'overview' | 'stock' | 'deliveries' | 'types'

const TABS: readonly TabKey[] = ['overview', 'stock', 'deliveries', 'types']
const TAB_ICONS = { overview: LayoutGrid, stock: Gauge, deliveries: Truck, types: Tags } as const

/**
 * Yoqilg'i: umumiy hisobot, qoldiq, qabul qilish, turlar va narxlar.
 * Manzil: /fuel?tab=deliveries — kerakli bo'lim;
 *         /fuel?new=delivery   — qabul formasi darhol ochiladi (bosh sahifadagi tezkor tugma).
 */
export function FuelPage() {
  const { t } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams()
  // "Yangi qabul" buyrug'i bir marta bajariladi, keyin manzildan olib tashlanadi
  const [newRequest, setNewRequest] = useState(() => searchParams.get('new'))
  const [typeFormRequested, setTypeFormRequested] = useState(false)

  const requested = searchParams.get('tab') ?? (newRequest === 'delivery' ? 'deliveries' : null)
  const active: TabKey = TABS.find((tab) => tab === requested) ?? 'overview'

  useEffect(() => {
    if (searchParams.has('new')) {
      setSearchParams(newRequest === 'delivery' ? { tab: 'deliveries' } : {}, { replace: true })
    }
  }, [searchParams, setSearchParams, newRequest])

  function select(tab: TabKey) {
    // Boshqa bo'limga o'tilganda "yangi forma" so'rovlari bekor bo'ladi:
    // qaytib kelganda forma o'z-o'zidan qayta ochilmaydi
    setNewRequest(null)
    setTypeFormRequested(false)
    setSearchParams(tab === 'overview' ? {} : { tab }, { replace: true })
  }

  return (
    <div className="animate-fade-in space-y-5 sm:space-y-6">
      <PageHeader icon={Fuel} title={t('fuel.title')} subtitle={t('fuel.subtitle')} />

      <TabBar
        tabs={TABS.map((key) => ({ key, label: t(`fuel.tabs.${key}`), icon: TAB_ICONS[key] }))}
        active={active}
        onSelect={select}
        label={t('fuel.title')}
        idPrefix="fuel"
      />

      <div role="tabpanel" id={`fuel-panel-${active}`} aria-labelledby={`fuel-tab-${active}`}>
        {active === 'overview' && <OverviewTab onOpenStock={() => select('stock')} />}
        {active === 'stock' && (
          <StockTab
            onAddType={() => {
              select('types')
              setTypeFormRequested(true)
            }}
          />
        )}
        {active === 'deliveries' && <DeliveriesTab startWithNewForm={newRequest === 'delivery'} />}
        {active === 'types' && <TypesTab startWithNewForm={typeFormRequested} />}
      </div>
    </div>
  )
}
