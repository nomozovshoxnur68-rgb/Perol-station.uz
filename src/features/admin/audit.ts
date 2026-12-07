import type { TFunction } from 'i18next'
import type { AdminUser } from './types'

/** Kim qilgani: ism (profillardan) yoki "Tizim" */
export function actorName(
  actorId: string | null,
  users: readonly AdminUser[] | undefined,
  t: TFunction,
): string {
  if (!actorId) return t('admin.log.system')
  const user = users?.find((item) => item.id === actorId)
  return user ? user.fullName || user.email || t('common.unknownUser') : t('common.unknownUser')
}
