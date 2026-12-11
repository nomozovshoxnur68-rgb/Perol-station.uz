import { ArrowRight, Minus, Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getNavItem } from '@/app/navigation'
import { Modal, SectionHead } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { METHODS, type Method } from '@/features/finance/calc'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import './moliya.css'
import { useMoneyPanel, useSellService } from './queries'
import type { Service } from './types'

/** Xizmat sotildi: soni tanlanadi, to'lov turi bosilsa — darrov yoziladi */
function SellModal({ service, onClose }: { service: Service; onClose: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const sell = useSellService()
  const [quantity, setQuantity] = useState(1)
  const [note, setNote] = useState('')
  const run = (method: Method) =>
    sell.mutate(
      { id: service.id, quantity, method, note: note.trim() || null },
      {
        onSuccess: (amount) => {
          toast(t('money.sell.done', { name: service.name, amount: formatNumber(amount) }))
          onClose()
        },
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      },
    )
  return (
    <Modal open onClose={onClose} title={service.name} sub={t('money.sell.sub')}>
      <div className="ml-sell">
        <div className="ml-stepper">
          <button
            type="button"
            className="btn btn-icon"
            disabled={quantity <= 1}
            onClick={() => setQuantity(quantity - 1)}
            aria-label={t('money.sell.less')}
          >
            <Minus aria-hidden="true" />
          </button>
          <output className="num" aria-label={t('money.sell.quantity')}>
            {quantity}
          </output>
          <button
            type="button"
            className="btn btn-icon"
            disabled={quantity >= 100}
            onClick={() => setQuantity(quantity + 1)}
            aria-label={t('money.sell.more')}
          >
            <Plus aria-hidden="true" />
          </button>
        </div>
        <div className="ml-sell-total num">
          {formatNumber(service.price * quantity)} <small>{t('common.currency')}</small>
        </div>
        <input
          className="field"
          aria-label={t('money.form.description')}
          placeholder={t('money.sell.note')}
          maxLength={200}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
        <div className="ml-pay">
          {METHODS.map((method) => (
            <button
              key={method}
              type="button"
              className={method === 'cash' ? 'btn btn-primary' : 'btn'}
              data-autofocus={method === 'cash' || undefined}
              disabled={sell.isPending}
              onClick={() => run(method)}
            >
              {t(`paymentMethods.${method}`)}
            </button>
          ))}
        </div>
      </div>
    </Modal>
  )
}

/** Tez kirim: har bir xizmat — bitta tugma */
export function ServiceButtons({ services }: { services: readonly Service[] }) {
  const { t } = useTranslation()
  const [selling, setSelling] = useState<Service | null>(null)
  return (
    <>
      <div className="ml-services">
        {services
          .filter((service) => service.isActive)
          .map((service) => (
            <button key={service.id} type="button" onClick={() => setSelling(service)}>
              <strong>{service.name}</strong>
              <span className="num">{formatNumber(service.price)}</span>
              {service.soldToday > 0 ? (
                <small className="muted">
                  {t('money.services.sold', { n: formatNumber(service.soldToday, 2) })}
                </small>
              ) : null}
            </button>
          ))}
      </div>
      {selling ? <SellModal service={selling} onClose={() => setSelling(null)} /> : null}
    </>
  )
}

/** Kassir panelida: moyka, balon, suv — sahifadan chiqmasdan yoziladi. Xizmat yo'q bo'lsa, ko'rinmaydi */
export function QuickIncome() {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const allowed = can(profile, 'finance', 'create')
  const panel = useMoneyPanel(allowed)
  const services = panel.data?.services ?? []
  if (!allowed || !services.some((service) => service.isActive)) return null
  return (
    <section className="card">
      <SectionHead
        title={t('money.services.quick')}
        sub={t('money.services.quickSub')}
        actions={
          <Link className="btn btn-sm" to={getNavItem('kirim').path}>
            {t('nav.kirim')}
            <ArrowRight aria-hidden="true" />
          </Link>
        }
      />
      <ServiceButtons services={services} />
    </section>
  )
}
