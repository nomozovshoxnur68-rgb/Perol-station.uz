import { useEffect, useState } from 'react'

/**
 * Qiymat o'zgarishini biroz kechiktiradi: masalan, qidiruv maydoniga har bir harf
 * yozilganda emas, foydalanuvchi to'xtagandan keyin serverga so'rov yuboriladi.
 */
export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs)
    return () => window.clearTimeout(timer)
  }, [value, delayMs])

  return debounced
}
