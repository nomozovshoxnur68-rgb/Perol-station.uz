import { cn } from '@/lib/cn'
import { initialsOf } from './redirect'
import type { Profile } from './types'

/** Foydalanuvchi bosh harflari yozilgan doira */
export function UserAvatar({
  profile,
  className,
}: {
  profile: Pick<Profile, 'fullName' | 'email'>
  className?: string
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid size-10 shrink-0 place-items-center rounded-full border border-line-strong bg-panel-3 text-sm font-semibold text-ink',
        className,
      )}
    >
      {initialsOf(profile.fullName, profile.email)}
    </span>
  )
}
