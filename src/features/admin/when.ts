import { useCurrentProfile } from '@/features/auth/useAuth'
import { fromTashkentInputValue, toDateKey } from '@/lib/dates'

/** Administrator va Rahbar o'tgan sanaga (o'tgan oyga ham) yozadi; boshqalar — faqat bugun */
export function useCanBackdate(): boolean {
  const profile = useCurrentProfile()
  return profile.role === 'admin' || profile.role === 'owner'
}

/** Tanlangan vaqt bugundan oldingi kunmi (Toshkent vaqti bilan) */
export function isPastDay(value: string, now: Date): boolean {
  const date = fromTashkentInputValue(value)
  return date !== null && toDateKey(date) < toDateKey(now)
}

/** Tanlangan vaqt hozirdan sezilarli oldinmi — rezervuar holati o'sha paytdagidek olinadi */
export function isEarlier(value: string, now: Date, minutes = 15): boolean {
  const date = fromTashkentInputValue(value)
  return date !== null && date.getTime() < now.getTime() - minutes * 60_000
}
