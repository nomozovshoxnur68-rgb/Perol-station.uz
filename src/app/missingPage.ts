/**
 * Saytning yangi versiyasi chiqqanda eski sahifa fayllari o'chadi. Ochiq turgan eski oynada
 * yangi bo'lim bosilsa, brauzer o'sha yo'q faylni topa olmaydi.
 */
const KEY = 'zapravka.reloadedAt'
const PAUSE_MS = 60_000

/** Sahifa kodi yuklanmadimi (brauzerlar buni har xil yozadi) */
export function isMissingPageCode(error: unknown): boolean {
  return (
    error instanceof Error &&
    /dynamically imported module|importing a module script failed|unable to preload css/i.test(
      error.message,
    )
  )
}

/** Ketma-ket cheksiz yangilanmasin: bir daqiqada ko'pi bilan bir marta */
export function shouldReloadOnce(now = Date.now()): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0)
    if (now - last < PAUSE_MS) return false
    sessionStorage.setItem(KEY, String(now))
    return true
  } catch {
    // Xotiraga yozib bo'lmasa, takrorlanishni to'xtatib bo'lmaydi — o'zi yangilamaydi
    return false
  }
}
