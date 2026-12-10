import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AdminResourcePage } from '@/features/admin/AdminResourcePage'
import { Tabs } from '@/features/admin/kit'
import { RezervuarPage } from './RezervuarPage'

type Tab = 'tanks' | 'counts'

/**
 * Rezervuar bo'limi: rezervuarlar holati va hisobdagi qoldiq bilan solishtirish (inventarizatsiya).
 * Xodim panelida va admin panelda (/admin/stock) bir xil.
 */
export function RezervuarSection({ admin = false }: { admin?: boolean }) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<Tab>('tanks')
  return (
    <>
      <div className="tk-section-tabs">
        <Tabs<Tab>
          label={t('nav.rezervuar')}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'tanks', label: t('tank.tabs.tanks') },
            { value: 'counts', label: t('tank.tabs.counts') },
          ]}
        />
      </div>
      {tab === 'tanks' ? (
        <RezervuarPage admin={admin} />
      ) : (
        <AdminResourcePage resource="stock" module={admin ? undefined : 'fuel'} />
      )}
    </>
  )
}
