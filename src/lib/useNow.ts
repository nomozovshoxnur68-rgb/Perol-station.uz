import { useEffect, useState } from 'react'

/**
 * Hozirgi vaqt, har `intervalMs` da yangilanadi.
 * Masalan, sahifa yarim tunda ochiq qolsa ham sana o'zi almashadi.
 */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), intervalMs)
    return () => window.clearInterval(timer)
  }, [intervalMs])

  return now
}
