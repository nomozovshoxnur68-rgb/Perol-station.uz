import { Crosshair, ExternalLink, LoaderCircle, MapPin, Navigation, Star } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { toAppError } from '@/lib/errors'
import { BranchMeta, FuelList, StatusBadge } from './components'
import { useBranchText } from './hooks'
import {
  distanceKm,
  formatDistance,
  googleDirectionsUrl,
  mapEmbedUrl,
  yandexDirectionsUrl,
  type LatLng,
} from './geo'
import { useBranches } from './queries'
import type { Branch } from './types'

const pointOf = (branch: Branch): LatLng | null =>
  branch.latitude !== null && branch.longitude !== null
    ? { lat: branch.latitude, lng: branch.longitude }
    : null

type Locate = 'idle' | 'pending' | 'denied' | 'unavailable'

/** Manzillar: filiallar xaritada, eng yaqini, yo'l ko'rsatish (Google / Yandex) */
export function CustomerLocationsPage() {
  const { t } = useTranslation()
  const text = useBranchText()
  const branches = useBranches()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [me, setMe] = useState<LatLng | null>(null)
  const [locate, setLocate] = useState<Locate>('idle')
  const mapRef = useRef<HTMLDivElement>(null)

  const list = useMemo(() => {
    const all = branches.data ?? []
    if (!me) return all
    // Joylashuv ma'lum bo'lsa — eng yaqini birinchi (xaritasiz filiallar oxirida)
    return [...all].sort((a, b) => {
      const pa = pointOf(a)
      const pb = pointOf(b)
      if (!pa || !pb) return pa ? -1 : pb ? 1 : 0
      return distanceKm(me, pa) - distanceKm(me, pb)
    })
  }, [branches.data, me])

  const withMap = list.filter((branch) => pointOf(branch))
  const selected = withMap.find((branch) => branch.id === selectedId) ?? withMap[0] ?? null
  const selectedPoint = selected ? pointOf(selected) : null

  function show(branch: Branch) {
    setSelectedId(branch.id)
    mapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function findNearest() {
    if (!('geolocation' in navigator)) {
      setLocate('unavailable')
      return
    }
    setLocate('pending')
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const point = { lat: position.coords.latitude, lng: position.coords.longitude }
        setMe(point)
        setLocate('idle')
        const nearest = [...(branches.data ?? [])]
          .filter((branch) => pointOf(branch))
          .sort(
            (a, b) =>
              distanceKm(point, pointOf(a) as LatLng) - distanceKm(point, pointOf(b) as LatLng),
          )[0]
        if (nearest) setSelectedId(nearest.id)
      },
      (error) => setLocate(error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 5 * 60_000 },
    )
  }

  return (
    <div className="view">
      <div className="dash-hero">
        <div>
          <div className="eyebrow">{t('customer.locations.eyebrow')}</div>
          <h1>{t('customer.locations.title')}</h1>
          <p>{t('customer.locations.sub')}</p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={findNearest}
          disabled={locate === 'pending' || withMap.length === 0}
        >
          {locate === 'pending' ? (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          ) : (
            <Crosshair aria-hidden="true" />
          )}
          {t('customer.locations.nearest')}
        </button>
      </div>

      {locate === 'denied' || locate === 'unavailable' ? (
        <div className="alert warn">{t(`customer.locations.${locate}`)}</div>
      ) : null}

      {branches.isError ? (
        <div className="alert">{t(`errors.${toAppError(branches.error).code}`)}</div>
      ) : null}

      {selected && selectedPoint ? (
        <div className="card" ref={mapRef} style={{ scrollMarginTop: 72 }}>
          <div className="section-head" style={{ marginBottom: 12 }}>
            <div>
              <h2 className="section-title">{text.name(selected)}</h2>
              <div className="muted sm" style={{ fontWeight: 400 }}>
                {text.address(selected) ?? t('customer.locations.noAddress')}
              </div>
            </div>
            <StatusBadge branch={selected} />
          </div>
          <div className="cu-map tall">
            <iframe
              key={selected.id}
              title={t('customer.locations.mapTitle', { name: text.name(selected) })}
              src={mapEmbedUrl(selectedPoint)}
              loading="lazy"
              referrerPolicy="no-referrer"
              sandbox="allow-scripts allow-same-origin allow-popups"
            />
          </div>
          <div className="cu-actions" style={{ marginTop: 12 }}>
            <a
              className="btn btn-primary"
              href={googleDirectionsUrl(selectedPoint)}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Navigation aria-hidden="true" />
              {t('customer.locations.google')}
            </a>
            <a
              className="btn"
              href={yandexDirectionsUrl(selectedPoint)}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink aria-hidden="true" />
              {t('customer.locations.yandex')}
            </a>
          </div>
        </div>
      ) : null}

      {branches.isPending ? (
        <div className="cu-branches">
          <div className="card skeleton" style={{ height: 280 }} />
          <div className="card skeleton" style={{ height: 280 }} />
        </div>
      ) : list.length === 0 && !branches.isError ? (
        <div className="card empty">{t('customer.noBranches')}</div>
      ) : (
        <>
          <h2 className="section-title" style={{ margin: '6px 0 12px' }}>
            {t('customer.locations.all', { n: list.length })}
          </h2>
          <div className="cu-branches">
            {list.map((branch) => {
              const point = pointOf(branch)
              const distance = me && point ? distanceKm(me, point) : null
              return (
                <section
                  key={branch.id}
                  className={cn('card cu-branch', selected?.id === branch.id && 'selected')}
                  aria-label={text.name(branch)}
                  style={
                    selected?.id === branch.id ? { borderColor: 'var(--accent-line)' } : undefined
                  }
                >
                  <div className="cu-branch-head">
                    <h3>{text.name(branch)}</h3>
                    <span className="cu-status">
                      {distance !== null ? (
                        <span className="badge">{formatDistance(distance, text.language)}</span>
                      ) : null}
                      {branch.isMain ? (
                        <span className="badge badge-info">
                          <Star aria-hidden="true" />
                          {t('customer.main')}
                        </span>
                      ) : null}
                    </span>
                  </div>
                  <StatusBadge branch={branch} />
                  {branch.statusNote ? <div className="cu-note">{branch.statusNote}</div> : null}
                  <BranchMeta branch={branch} />
                  <FuelList fuels={branch.fuels} compact />
                  <div className="cu-actions">
                    {point ? (
                      <>
                        <button type="button" className="btn btn-sm" onClick={() => show(branch)}>
                          <MapPin aria-hidden="true" />
                          {t('customer.locations.showOnMap')}
                        </button>
                        <a
                          className="btn btn-sm"
                          href={googleDirectionsUrl(point)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Navigation aria-hidden="true" />
                          {t('customer.locations.route')}
                        </a>
                      </>
                    ) : (
                      <span className="muted sm">{t('customer.locations.noMap')}</span>
                    )}
                  </div>
                </section>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
