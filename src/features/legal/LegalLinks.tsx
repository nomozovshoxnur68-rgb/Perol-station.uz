import { Link } from 'react-router'
import { useLanguage } from '@/i18n/useLanguage'
import { LEGAL_TITLES, PRIVACY_PATH, TERMS_PATH } from './links'

/** Kirish sahifasi va mijoz sayti pastidagi havolalar */
export function LegalLinks({ className }: { className?: string }) {
  const language = useLanguage()
  return (
    <span className={className}>
      <Link className="hover:underline" to={PRIVACY_PATH}>
        {LEGAL_TITLES.privacy[language]}
      </Link>
      {' · '}
      <Link className="hover:underline" to={TERMS_PATH}>
        {LEGAL_TITLES.terms[language]}
      </Link>
    </span>
  )
}
