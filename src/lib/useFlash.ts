import { useCallback, useEffect, useState } from 'react'

/**
 * Qisqa muddatli xabar ("Saqlandi"): ko'rsatiladi va bir necha soniyadan keyin yo'qoladi.
 *   const [flash, showFlash] = useFlash()
 *   showFlash(t('vehicles.saved'))
 */
export function useFlash(durationMs = 4000): [string | null, (message: string) => void] {
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(() => setMessage(null), durationMs)
    return () => window.clearTimeout(timer)
  }, [message, durationMs])

  const show = useCallback((text: string) => setMessage(text), [])
  return [message, show]
}
