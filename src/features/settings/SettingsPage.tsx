import { Building2, Send, UserRound, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { TabBar } from '@/components/ui/TabBar'
import { canSeeUsers } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { TelegramSection } from '@/features/telegram/TelegramSection'
import { ProfileSection } from './ProfileSection'
import { StationSection } from './StationSection'
import { UsersSection } from './UsersSection'

type TabKey = 'profile' | 'station' | 'users' | 'telegram'

const TAB_ICONS = {
  profile: UserRound,
  station: Building2,
  users: Users,
  telegram: Send,
} as const

/** Sozlamalar: profil, shoxobcha va (admin va ega uchun) foydalanuvchilar hamda Telegram bot */
export function SettingsPage() {
  const { t } = useTranslation()
  const { role } = useCurrentProfile()
  const [searchParams, setSearchParams] = useSearchParams()

  const tabs: TabKey[] = canSeeUsers(role)
    ? ['profile', 'station', 'users', 'telegram']
    : ['profile', 'station']
  const requested = searchParams.get('tab')
  const active: TabKey = tabs.find((tab) => tab === requested) ?? 'profile'

  function select(tab: TabKey) {
    setSearchParams(tab === 'profile' ? {} : { tab }, { replace: true })
  }

  return (
    <div className="animate-fade-in space-y-5 sm:space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-ink">{t('settings.title')}</h1>
        <p className="mt-1 text-sm text-ink-muted">{t('settings.subtitle')}</p>
      </div>

      <TabBar
        tabs={tabs.map((key) => ({ key, label: t(`settings.tabs.${key}`), icon: TAB_ICONS[key] }))}
        active={active}
        onSelect={select}
        label={t('settings.title')}
        idPrefix="settings"
      />

      <div
        role="tabpanel"
        id={`settings-panel-${active}`}
        aria-labelledby={`settings-tab-${active}`}
      >
        {active === 'profile' && <ProfileSection />}
        {active === 'station' && <StationSection />}
        {active === 'users' && <UsersSection />}
        {active === 'telegram' && <TelegramSection />}
      </div>
    </div>
  )
}
