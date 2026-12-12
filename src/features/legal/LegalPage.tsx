import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Logo } from '@/components/brand/Logo'
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { AppDownloadLink } from '@/features/app-download/AppDownloadLink'
import { useLanguage } from '@/i18n/useLanguage'
import { dateFromKey, formatLongDate } from '@/lib/dates'
import { LEGAL_DOCS, LEGAL_UPDATED, PRIVACY_PATH, TERMS_PATH, type LegalKind } from './texts'

/** Murojaat uchun aloqa (Vercel'da VITE_PRIVACY_CONTACT); bo'lmasa umumiy matn */
function contact(): string | null {
  const value = import.meta.env.VITE_PRIVACY_CONTACT?.trim() ?? ''
  return value.length > 0 && value.length <= 200 ? value : null
}

/**
 * Maxfiylik siyosati va foydalanish shartlari — hammaga ochiq (kirmasdan ham).
 * Google "OAuth consent screen" shu manzillarni talab qiladi: /maxfiylik va /shartlar.
 */
export function LegalPage({ kind }: { kind: LegalKind }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const doc = LEGAL_DOCS[kind][language]
  const reach = contact()

  useEffect(() => {
    const previous = document.title
    document.title = `${doc.title} · Zapravka Manager`
    return () => {
      document.title = previous
    }
  }, [doc.title])

  return (
    <div className="min-h-dvh bg-app text-ink">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link to="/" aria-label="Zapravka Manager">
            <Logo size="sm" />
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LanguageSwitcher />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
        <article className="space-y-6">
          <header className="space-y-2">
            <h1 className="text-2xl font-bold sm:text-3xl">{doc.title}</h1>
            <p className="text-sm text-ink-muted">
              {t('legal.updated', { date: formatLongDate(dateFromKey(LEGAL_UPDATED), language) })}
            </p>
            <p className="leading-relaxed text-ink-muted">{doc.intro}</p>
          </header>

          {doc.sections.map((section) => (
            <section key={section.title} className="space-y-2">
              <h2 className="text-lg font-semibold">{section.title}</h2>
              {section.paragraphs?.map((text) => (
                <p key={text} className="leading-relaxed text-ink-muted">
                  {text}
                </p>
              ))}
              {section.items ? (
                <ul className="list-disc space-y-1.5 pl-5 leading-relaxed text-ink-muted">
                  {section.items.map((text) => (
                    <li key={text}>{text}</li>
                  ))}
                </ul>
              ) : null}
            </section>
          ))}

          <section className="space-y-2">
            <h2 className="text-lg font-semibold">{t('legal.contactTitle')}</h2>
            <p className="leading-relaxed text-ink-muted">
              {reach ? t('legal.contactBody', { contact: reach }) : t('legal.contactGeneric')}
            </p>
          </section>
        </article>
      </main>

      <footer className="border-t border-line">
        <nav
          aria-label={t('legal.nav')}
          className="mx-auto flex max-w-3xl flex-wrap gap-x-5 gap-y-2 px-4 py-5 text-sm sm:px-6"
        >
          <Link className="text-accent hover:underline" to={PRIVACY_PATH}>
            {LEGAL_DOCS.privacy[language].title}
          </Link>
          <Link className="text-accent hover:underline" to={TERMS_PATH}>
            {LEGAL_DOCS.terms[language].title}
          </Link>
          <Link className="text-accent hover:underline" to="/login">
            {t('legal.signIn')}
          </Link>
          <AppDownloadLink className="text-accent" />
        </nav>
      </footer>
    </div>
  )
}

/** Kirish sahifasi va mijoz sayti pastidagi havolalar */
export function LegalLinks({ className }: { className?: string }) {
  const language = useLanguage()
  return (
    <span className={className}>
      <Link className="hover:underline" to={PRIVACY_PATH}>
        {LEGAL_DOCS.privacy[language].title}
      </Link>
      {' · '}
      <Link className="hover:underline" to={TERMS_PATH}>
        {LEGAL_DOCS.terms[language].title}
      </Link>
    </span>
  )
}
