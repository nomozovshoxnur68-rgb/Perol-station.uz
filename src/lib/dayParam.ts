import { useCallback } from 'react'
import { useSearchParams } from 'react-router'
import { isDateKey } from './dates'

/**
 * Sahifada ochiq turgan o'tgan kun manzilda saqlanadi: /naqd-pul?kun=2026-12-05. Shunda bir
 * paneldan ikkinchisining aynan o'sha kuniga o'tish mumkin. Bugun — parametrsiz.
 */
const KEY = 'kun'

/** Manzildagi o'tgan kun; bugungi, kelajakdagi yoki noto'g'ri sana — null */
export function readDay(params: URLSearchParams, today: string): string | null {
  const value = params.get(KEY)
  return value && isDateKey(value) && value < today ? value : null
}

/** Panelning aniq kuniga havola */
export function dayLink(path: string, day: string | null): string {
  return day ? `${path}?${KEY}=${day}` : path
}

/**
 * Ochiq kun (null — bugun) va uni almashtirish: tarixga har bosish alohida yozilmaydi.
 * allowed = false — o'tgan kunlarni ko'rishga ruxsati yo'q xodim: havola bilan kelsa ham bugun.
 */
export function useDayParam(
  today: string,
  allowed = true,
): [string | null, (day: string | null) => void] {
  const [params, setParams] = useSearchParams()
  const setDay = useCallback(
    (day: string | null) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current)
          if (day && day < today) next.set(KEY, day)
          else next.delete(KEY)
          return next
        },
        { replace: true },
      ),
    [setParams, today],
  )
  return [allowed ? readDay(params, today) : null, setDay]
}
