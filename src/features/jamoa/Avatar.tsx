import { initial } from '@/features/admin/toast'
import { cn } from '@/lib/cn'
import { usePhotos } from './queries'

/** Xodim rasmi; rasm yo'q bo'lsa — ismining bosh harfi */
export function Avatar({
  employeeId,
  name,
  size = 'md',
}: {
  employeeId: string
  name: string
  size?: 'sm' | 'md' | 'lg'
}) {
  const photo = usePhotos().data?.[employeeId]
  return (
    <span className={cn('jm-avatar', size)} aria-hidden="true">
      {photo ? <img src={photo} alt="" /> : initial(name)}
    </span>
  )
}
