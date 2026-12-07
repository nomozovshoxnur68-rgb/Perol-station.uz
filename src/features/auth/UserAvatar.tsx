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
        'grid size-10 shrink-0 place-items-center rounded-full bg-linear-to-br from-[#4f8dff] to-[#1d3fb8] text-sm font-bold text-white shadow-[0_0_14px_-2px_rgba(59,130,246,0.7)] ring-2 ring-white/10',
        className,
      )}
    >
      {initialsOf(profile.fullName, profile.email)}
    </span>
  )
}
