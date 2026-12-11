import { Navigate, useLocation } from 'react-router'

/**
 * Eski manzillar (oldingi "Mashinalar", "Yoqilg'i", "Moliya" sahifalari) — ularning ishi endi
 * alohida sahifalarda. Saqlangan havola yoki "?new=..." bilan kelgan tugma ham to'g'ri joyga olib boradi.
 */
export function LegacyRedirect({ to }: { to: 'vehicles' | 'fuel' | 'finance' }) {
  const { search } = useLocation()
  const next = new URLSearchParams(search).get('new')
  let path: string
  if (to === 'vehicles') path = next ? '/sotuvlar?new=1' : '/sotuvlar'
  else if (to === 'fuel') path = next === 'delivery' ? '/yoqilgi-qabuli?new=1' : '/rezervuar'
  else if (next === 'expense') path = '/xarajatlar?new=1'
  else if (next === 'income') path = '/kirimlar?new=1'
  else path = '/kunlik-hisobot'
  return <Navigate to={path} replace />
}
