import { BookOpen, CirclePlay, ExternalLink, ListOrdered, ScrollText } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { ROLE_WORK, type NavItem, type NavKey } from '@/app/navigation'
import { SectionHead, Tabs } from '@/features/admin/kit'
import { canAccess, type PermissionSubject } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { cn } from '@/lib/cn'
import type { AppRole } from '@/types/database'
import {
  clock,
  guideFaq,
  guideRoles,
  guideSections,
  GUIDE_STEPS,
  guideVideos,
  type GuideChapter,
  type GuideVideo,
} from './content'
import './qollanma.css'

/**
 * Qo'llanma: har bir xodim faqat o'z ishiga tegishli narsani ko'radi — ovozli videolar, kundalik
 * ish tartibi, bo'limlar va savol-javoblar. Ega va admin boshqa xodimnikini ham ochib ko'ra oladi.
 */
export function GuidePage() {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const [role, setRole] = useState<AppRole>(profile.role)
  const roles = guideRoles(profile.role)
  const mine = role === profile.role
  // O'ziniki — haqiqiy ruxsatlari bilan, boshqa rolniki — boshlang'ich ruxsatlar bilan
  const who: PermissionSubject = mine ? profile : role

  return (
    <div className="view gd">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c4)' } as CSSProperties}>
          <div className="res-ico">
            <BookOpen aria-hidden="true" />
          </div>
          <div>
            <h1>{t('guide.title')}</h1>
            <p>{t('guide.sub', { role: t(`roles.${role}`) })}</p>
          </div>
        </div>
      </div>

      {roles.length > 0 ? (
        <div className="gd-who">
          <span className="muted sm">{t('guide.who')}</span>
          <Tabs<AppRole>
            label={t('guide.who')}
            value={role}
            onChange={setRole}
            options={roles.map((value) => ({ value, label: t(`roles.${value}`) }))}
          />
        </div>
      ) : null}

      <Guide key={role} role={role} who={who} />
    </div>
  )
}

function Guide({ role, who }: { role: AppRole; who: PermissionSubject }) {
  const { t } = useTranslation()
  const videos = guideVideos(who).flatMap((group) => group.videos)
  const [chosen, setChosen] = useState<GuideChapter | null>(null)
  const [auto, setAuto] = useState(false)
  const player = useRef<HTMLElement>(null)
  const current = videos.find((video) => video.key === chosen) ?? videos[0]

  const play = (key: GuideChapter) => {
    setChosen(key)
    setAuto(true)
  }
  const watch = (key: GuideChapter) => {
    play(key)
    player.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <>
      {current ? (
        <VideoGuide ref={player} who={who} current={current} auto={auto} onChoose={play} />
      ) : null}

      <section className="card">
        <SectionHead title={t('guide.roles.title')} sub={t('guide.roles.sub')} />
        <p className="gd-role-intro">{t(`guide.roles.${role}`)}</p>
        <ol className="gd-route">
          {ROLE_WORK[role]
            .filter((key) => canAccess(who, key))
            .map((key, index) => (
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
          {guideSections(who)
            .flatMap((group) => group.items)
            .map((item) => {
              const nav: NavKey | 'start' = item.key === 'dashboard' ? 'start' : item.key
              return (
                <PanelCard
                  key={item.key}
                  item={item}
                  videos={videos.filter((video) => video.nav === nav)}
                  onWatch={watch}
                />
              )
            })}
        </div>
      </section>

      <section className="card">
        <SectionHead title={t('guide.faq.title')} />
        <div className="gd-faq">
          {guideFaq(who).map((key) => (
            <details key={key}>
              <summary>{t(`guide.faq.${key}.q`)}</summary>
              <p>{t(`guide.faq.${key}.a`)}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  )
}

function PanelCard({
  item,
  videos,
  onWatch,
}: {
  item: NavItem
  videos: readonly GuideVideo[]
  onWatch: (key: GuideChapter) => void
}) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const Icon = item.icon
  return (
    <article className="gd-panel" id={`guide-${item.key}`}>
      <header>
        <span className="gd-ico" aria-hidden="true">
          <Icon />
        </span>
        <h3>{t(`nav.${item.key}`)}</h3>
        {canAccess(profile, item.key) ? (
          <Link className="gd-open" to={item.path}>
            {t('guide.panels.open')}
            <ExternalLink aria-hidden="true" />
          </Link>
        ) : null}
      </header>
      <p>{t(`guide.panels.${item.key}.what`)}</p>
      <ol>
        {GUIDE_STEPS.map((step) => (
          <li key={step}>{t(`guide.panels.${item.key}.${step}`)}</li>
        ))}
      </ol>
      {videos.map((video) => (
        <button
          key={video.key}
          type="button"
          className="gd-watch"
          onClick={() => onWatch(video.key)}
        >
          <CirclePlay aria-hidden="true" />
          <span>{t(`guide.video.chapters.${video.key}`)}</span>
          <span className="gd-time">{clock(video.seconds)}</span>
        </button>
      ))}
    </article>
  )
}

/** Ovozli video: bo'limlar ro'yxati, pleyer va video matni; bittasi tugasa — keyingisi boshlanadi */
function VideoGuide({
  ref,
  who,
  current,
  auto,
  onChoose,
}: {
  ref: React.Ref<HTMLElement>
  who: PermissionSubject
  current: GuideVideo
  auto: boolean
  onChoose: (key: GuideChapter) => void
}) {
  const { t } = useTranslation()
  const [failed, setFailed] = useState<Record<string, boolean>>({})
  const video = useRef<HTMLVideoElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const groups = guideVideos(who)
  const videos = groups.flatMap((group) => group.videos)
  const index = videos.findIndex((item) => item.key === current.key)
  const total = videos.reduce((sum, item) => sum + item.seconds, 0)

  // Keyingi videoga o'zi o'tganda, u ro'yxatda ham ko'rinib tursin (sahifa surilmaydi)
  useEffect(() => {
    const box = list.current
    const row = box?.querySelector<HTMLElement>('[aria-current="true"]')
    if (!box || !row) return
    const top = row.offsetTop - box.offsetTop
    if (top < box.scrollTop || top + row.offsetHeight > box.scrollTop + box.clientHeight)
      box.scrollTop = top - box.clientHeight / 2
  }, [current.key])

  const seek = (seconds: number) => {
    if (!video.current) return
    video.current.currentTime = seconds
    void video.current.play().catch(() => undefined)
  }

  return (
    <section className="card gd-video" ref={ref}>
      <SectionHead
        title={
          <span className="gd-title">
            <CirclePlay aria-hidden="true" />
            {t('guide.video.title')}
          </span>
        }
        sub={t('guide.video.sub', { count: videos.length, minutes: Math.ceil(total / 60) })}
      />
      <div className="gd-player">
        <div className="gd-screen">
          {failed[current.key] ? (
            <div className="gd-missing" role="status">
              <CirclePlay aria-hidden="true" />
              <p>{t('guide.video.missing')}</p>
            </div>
          ) : (
            <video
              key={current.key}
              ref={video}
              src={`/guide/${current.key}.webm`}
              controls
              playsInline
              preload="metadata"
              autoPlay={auto}
              aria-label={t(`guide.video.chapters.${current.key}`)}
              onEnded={() => {
                const next = videos[index + 1]
                if (next) onChoose(next.key)
              }}
              onError={() => setFailed((state) => ({ ...state, [current.key]: true }))}
            />
          )}
          <p className="gd-now">
            <strong>
              {index + 1}/{videos.length}
            </strong>{' '}
            {t(`guide.video.chapters.${current.key}`)}
          </p>
          <Transcript key={`text-${current.key}`} current={current} video={video} onSeek={seek} />
        </div>
        <nav className="gd-chapters" aria-label={t('guide.video.chaptersLabel')}>
          <h3>
            <ListOrdered aria-hidden="true" />
            {t('guide.video.chaptersLabel')}
          </h3>
          <div className="gd-list" ref={list}>
            {groups.map((group) => (
              <div key={group.key}>
                <h4>
                  {group.key === 'start' || group.key === 'admin'
                    ? t(`guide.video.groups.${group.key}`)
                    : t(`nav.groups.${group.key}`)}
                </h4>
                <ol>
                  {group.videos.map((chapter) => (
                    <li key={chapter.key}>
                      <button
                        type="button"
                        className={cn(chapter.key === current.key && 'on')}
                        aria-current={chapter.key === current.key ? 'true' : undefined}
                        onClick={() => onChoose(chapter.key)}
                      >
                        <span className="gd-num" aria-hidden="true">
                          {videos.indexOf(chapter) + 1}
                        </span>
                        <span className="gd-name">{t(`guide.video.chapters.${chapter.key}`)}</span>
                        <span className="gd-time">{clock(chapter.seconds)}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </nav>
      </div>
      <p className="muted sm">{t('guide.video.note')}</p>
    </section>
  )
}

/** Video matni: gap bosilsa, video o'sha joydan o'ynaydi; aytilayotgani ajralib turadi */
function Transcript({
  current,
  video,
  onSeek,
}: {
  current: GuideVideo
  video: React.RefObject<HTMLVideoElement | null>
  onSeek: (seconds: number) => void
}) {
  const { t } = useTranslation()
  const [active, setActive] = useState(-1)

  useEffect(() => {
    const element = video.current
    if (!element) return
    const update = () =>
      setActive(current.steps.findLastIndex((step) => step.t <= element.currentTime + 0.05))
    element.addEventListener('timeupdate', update)
    element.addEventListener('seeked', update)
    return () => {
      element.removeEventListener('timeupdate', update)
      element.removeEventListener('seeked', update)
    }
  }, [current, video])

  if (current.steps.length === 0) return null
  return (
    <details className="gd-text">
      <summary>
        <ScrollText aria-hidden="true" />
        {t('guide.video.text')}
      </summary>
      <ol>
        {current.steps.map((step, index) => (
          <li key={step.t}>
            <button
              type="button"
              className={cn(index === active && 'on')}
              onClick={() => onSeek(step.t)}
            >
              <span className="gd-time">{clock(step.t)}</span>
              <span>{step.text}</span>
            </button>
          </li>
        ))}
      </ol>
    </details>
  )
}
