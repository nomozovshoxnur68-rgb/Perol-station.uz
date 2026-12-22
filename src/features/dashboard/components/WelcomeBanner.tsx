import { CalendarDays } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useLanguage } from '@/i18n/useLanguage'
import { formatLongDate, formatTime, formatWeekday } from '@/lib/dates'
import { useNow } from '@/lib/useNow'
import { StationIllustration } from './StationIllustration'

/** Dashboard boshidagi salomlashish bloki: tungi zapravka, bugungi sana va soat (Toshkent) */
export function WelcomeBanner() {
  const { t } = useTranslation()
  const language = useLanguage()
  const now = useNow(30_000)
  const { fullName } = useCurrentProfile()
  const name = fullName.trim().split(/\s+/)[0] ?? ''

  return (
    <section className="relative isolate overflow-hidden rounded-2xl bg-[#101010] shadow-card">
      {/* Fon: ikkala mavzuda ham bir xil to'q yashil "vitrina" — tungi zapravka rasmi shunga mos */}
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-linear-to-r from-[#101010] via-[#10231a]/90 to-[#14553a]/70"
      />
      <StationIllustration className="pointer-events-none absolute inset-y-0 right-0 -z-10 h-full w-full opacity-70 hue-rotate-[-70deg] saturate-50 sm:w-[78%] sm:opacity-100" />

      <div className="flex min-h-40 flex-col justify-between gap-4 p-5 sm:min-h-52 sm:p-7 lg:min-h-60">
        <div className="max-w-[62%] sm:max-w-[48%]">
          <h1 className="text-2xl leading-tight font-extrabold break-words text-white sm:text-3xl xl:text-4xl">
            {name ? t('dashboard.greetingName', { name }) : t('dashboard.greeting')}
          </h1>
          <p className="mt-2 text-sm text-white/75 sm:text-base">{t('dashboard.subtitle')}</p>
        </div>

        <div className="inline-flex w-fit items-center gap-3 rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 backdrop-blur-md sm:absolute sm:top-5 sm:right-5">
          <CalendarDays className="size-5 text-[#3ecf8e]" aria-hidden="true" />
          <div className="leading-tight">
            <p className="text-sm font-semibold text-white">{formatLongDate(now, language)}</p>
            <p className="text-xs text-white/75">{formatWeekday(now, language)}</p>
          </div>
          <span aria-hidden="true" className="mx-1 h-8 w-px bg-white/20" />
          <time
            dateTime={now.toISOString()}
            className="text-xl font-bold text-white tabular-nums sm:text-2xl"
          >
            {formatTime(now)}
          </time>
        </div>
      </div>
    </section>
  )
}
