import { useQuery } from '@tanstack/react-query'
import { fetchApkSize, formatMegabytes } from './download'

/** APK hajmi MB da ("7.0"); bilib bo'lmasa — null (sahifa hajmsiz ko'rsatiladi) */
export function useApkSize(enabled = true): string | null {
  const { data } = useQuery({
    queryKey: ['app-download', 'apk-size'],
    queryFn: () => fetchApkSize().catch(() => null),
    enabled,
    staleTime: Infinity,
    retry: 0,
  })
  return typeof data === 'number' ? formatMegabytes(data) : null
}
