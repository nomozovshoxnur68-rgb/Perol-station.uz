/** Oxirgi tanlangan bank terminali (shu brauzerda) — keyingi to'lovda birinchi taklif qilinadi */
const BANK_KEY = 'zapravka.terminal.bank'

export function usualBank(): string | null {
  try {
    return localStorage.getItem(BANK_KEY)
  } catch {
    return null
  }
}

export function rememberBank(id: string): void {
  try {
    localStorage.setItem(BANK_KEY, id)
  } catch {
    // Saqlab bo'lmasa — keyingi safar birinchi bank taklif qilinadi
  }
}
