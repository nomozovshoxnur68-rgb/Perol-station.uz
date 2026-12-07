import { useCallback, useState } from 'react'

/**
 * true/false qiymatni brauzer xotirasida (localStorage) saqlaydigan useState.
 * Misol: sidebar yig'ilgan holati sahifa yangilanganda ham saqlanib qoladi.
 */
export function usePersistentBoolean(key: string, initial: boolean) {
  const [value, setValue] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(key)
      return saved === null ? initial : saved === 'true'
    } catch {
      return initial
    }
  })

  const update = useCallback(
    (next: boolean) => {
      setValue(next)
      try {
        localStorage.setItem(key, String(next))
      } catch {
        // saqlab bo'lmasa ham ishlashda davom etadi
      }
    },
    [key],
  )

  return [value, update] as const
}
