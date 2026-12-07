import { createContext, useContext } from 'react'

export interface ToastApi {
  toast: (message: string, bad?: boolean) => void
}

export const ToastContext = createContext<ToastApi>({ toast: () => {} })

/** Pastki o'ng burchakda qisqa xabar: toast('Saqlandi') yoki toast('Xato', true) */
export function useToast(): ToastApi['toast'] {
  return useContext(ToastContext).toast
}

/** Bosh harf (avatar uchun) */
export function initial(name: string | null | undefined): string {
  return (name ?? '?').trim().charAt(0).toUpperCase() || '?'
}
