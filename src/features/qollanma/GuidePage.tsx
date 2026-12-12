import { BookOpen, CirclePlay, ExternalLink, ListOrdered, Lock } from 'lucide-react'
import { useRef, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getNavItem, NAV_GROUPS, ROLE_WORK, type NavKey } from '@/app/navigation'
import { SectionHead, Tabs } from '@/features/admin/kit'
import { canAccess } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { cn } from '@/lib/cn'
import type { AppRole } from '@/types/database'
import { GUIDE_FAQ, GUIDE_STEPS, GUIDE_VIDEOS } from './content'
import './qollanma.css'

const ROLES: readonly AppRole[] = ['cashier', 'operator', 'manager', 'accountant', 'owner', 'admin']

/** Qo'llanmadagi bo'limlar tartibi: bosh sahifa, keyin menyu guruhlari bo'yicha */
const SECTIONS: readonly NavKey[] = [
  'dashboard',
  ...NAV_GROUPS.flatMap((group) => group.items).filter((key) => key !== 'yordam'),
]

/**
 * Qo'llanma: saytni qanday boshqarish — video (har bir bo'lim alohida, ketma-ket o'ynaydi),
 * rol bo'yicha kundalik ish tartibi, har bir panelning vazifasi va qadamlari, savol-javoblar.
 */
export function GuidePage() {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const [role, setRole] = useState<AppRole>(profile.role)

  return (
    <div className="view gd">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c4)' } as CSSProperties}>
          <div className="res-ico">
            <BookOpen aria-hidden="true" />
          </div>
          <div>
            <h1>{t('guide.title')}</h1>
            <p>{t('guide.sub')}</p>
          </div>
        </div>
      </div>

      <VideoGuide />

      <section className="card">
        <SectionHead title={t('guide.roles.title')} sub={t('guide.roles.sub')} />
        <Tabs<AppRole>
          label={t('guide.roles.title')}
          value={role}
          onChange={setRole}
          options={ROLES.map((value) => ({ value, label: t(`roles.${value}`) }))}
        />
        <p className="gd-role-intro">{t(`guide.roles.${role}`)}</p>
        <ol className="gd-route">
          {ROLE_WORK[role].map((key, index) => (
            <li key={key}>
              <span className="gd-num" aria-hidden="true">
                {index + 1}
              </span>
              <div>
                <strong>{t(`nav.${key}`)}</strong>
                <p>{t(`guide.panels.${key}.what`)}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="card">
        <SectionHead title={t('guide.panels.title')} sub={t('guide.panels.sub')} />
        <div className="gd-panels">
          {SECTIONS.map((key) => (
            <PanelCard key={key} navKey={key} />
          ))}
        </div>
      </section>

      <section className="card">
        <SectionHead title={t('guide.faq.title')} />
        <div className="gd-faq">
          {GUIDE_FAQ.map((key) => (
            <details key={key}>
              <summary>{t(`guide.faq.${key}.q`)}</summary>
              <p>{t(`guide.faq.${key}.a`)}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  )
}

function PanelCard({ navKey }: { navKey: NavKey }) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const item = getNavItem(navKey)
  const Icon = item.icon
  const open = canAccess(profile, navKey)
  return (
    <article className={cn('gd-panel', !open && 'closed')} id={`guide-${navKey}`}>
      <header>
        <span className="gd-ico" aria-hidden="true">
          <Icon />
        </span>
        <h3>{t(`nav.${navKey}`)}</h3>
        {open ? (
          <Link className="gd-open" to={item.path}>
            {t('guide.panels.open')}
            <ExternalLink aria-hidden="true" />
          </Link>
        ) : (
          <span className="gd-lock">
            <Lock aria-hidden="true" />
            {t('guide.panels.closed')}
          </span>
        )}
      </header>
      <p>{t(`guide.panels.${navKey}.what`)}</p>
      <ol>
        {GUIDE_STEPS.map((step) => (
          <li key={step}>{t(`guide.panels.${navKey}.${step}`)}</li>
        ))}
      </ol>
    </article>
  )
}

/** Video qo'llanma: bo'limlar ro'yxati va pleyer; bittasi tugasa — keyingisi o'zi boshlanadi */
function VideoGuide() {
  const { t } = useTranslation()
  const [index, setIndex] = useState(0)
  const [failed, setFailed] = useState<Record<string, boolean>>({})
  const [auto, setAuto] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  const current = GUIDE_VIDEOS[index] ?? GUIDE_VIDEOS[0]
  if (!current) return null
  const missing = failed[current.file] === true

  const choose = (next: number) => {
    setIndex(next)
    setAuto(true)
  }

  return (
    <section className="card gd-video">
      <SectionHead
        title={
          <span className="gd-title">
            <CirclePlay aria-hidden="true" />
            {t('guide.video.title')}
          </span>
        }
        sub={t('guide.video.sub')}
      />
      <div className="gd-player">
        <div className="gd-screen">
          {missing ? (
            <div className="gd-missing" role="status">
              <CirclePlay aria-hidden="true" />
              <p>{t('guide.video.missing')}</p>
            </div>
          ) : (
            <video
              key={current.file}
              ref={video}
              src={`/guide/${current.file}`}
              controls
              playsInline
              preload="metadata"
              autoPlay={auto}
              aria-label={t(`guide.video.chapters.${current.key}`)}
              onEnded={() => {
                if (index < GUIDE_VIDEOS.length - 1) choose(index + 1)
              }}
              onError={() => setFailed((state) => ({ ...state, [current.file]: true }))}
            />
          )}
          <p className="gd-now">
            <strong>
              {index + 1}/{GUIDE_VIDEOS.length}
            </strong>{' '}
            {t(`guide.video.chapters.${current.key}`)}
          </p>
        </div>
        <nav className="gd-chapters" aria-label={t('guide.video.chaptersLabel')}>
          <h3>
            <ListOrdered aria-hidden="true" />
            {t('guide.video.chaptersLabel')}
          </h3>
          <ol>
            {GUIDE_VIDEOS.map((chapter, position) => (
              <li key={chapter.key}>
                <button
                  type="button"
                  className={cn(position === index && 'on')}
                  aria-current={position === index ? 'true' : undefined}
                  onClick={() => choose(position)}
                >
                  <span className="gd-num" aria-hidden="true">
                    {position + 1}
                  </span>
                  {t(`guide.video.chapters.${chapter.key}`)}
                </button>
              </li>
            ))}
          </ol>
        </nav>
      </div>
      <p className="muted sm">{t('guide.video.note')}</p>
    </section>
  )
}
