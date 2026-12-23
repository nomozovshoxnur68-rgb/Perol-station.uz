import { navItemFromPath, type NavKey } from './navigation'

/**
 * Sahifa kodini oldindan yuklash. Har bir sahifa alohida faylda: bosilgandan keyin yuklansa,
 * foydalanuvchi bo'sh ekranga qarab turadi. Shuning uchun kod uch paytda oldindan olinadi:
 *   1) sayt ochilayotganda — kirish tekshirilguncha ochilishi kerak bo'lgan sahifa;
 *   2) havola ustiga borilganda yoki barmoq tekkanda — bosib ulgurguncha;
 *   3) ish boshlangach, bo'sh paytda — menyudagi tez-tez ochiladigan sahifalar.
 */

const frame = () => import('@/features/panels/PanelLayout')
const resource = () => import('@/features/admin/AdminResourcePage')

const PAGES: Partial<Record<NavKey, () => Promise<unknown>>> = {
  dashboard: () => import('@/features/ish/WorkHomePage'),
  kassa: () => import('@/features/panels/KassaPage'),
  terminal: () => import('@/features/panels/TerminalPage'),
  rahbar: () => import('@/features/panels/RahbarPage'),
  kunlik: () => import('@/features/moliya/DayPage'),
  hisob: () => import('@/features/hisob/HisobPage'),
  kirim: () => import('@/features/moliya/MoneyPage'),
  chiqim: () => import('@/features/moliya/MoneyPage'),
  cash: () => import('@/features/naqd/NaqdPage'),
  kolonka: () => import('@/features/kolonka/KolonkalarPage'),
  rezervuar: () => import('@/features/rezervuar/RezervuarSection'),
  nasiya: () => import('@/features/ish/CreditPage'),
  vazifa: () => import('@/features/ish/TasksPage'),
  nosozlik: () => import('@/features/ish/FaultsPage'),
  hujjat: () => import('@/features/hujjatlar/HujjatlarPage'),
  avto: () => import('@/features/ish/AutomationPage'),
  nazorat: () => import('@/features/nazorat/NazoratPage'),
  ai: () => import('@/features/ai/AiPage'),
  employees: () => import('@/features/jamoa/EmployeesPage'),
  shifts: () => import('@/features/jamoa/ShiftsPage'),
  oylik: () => import('@/features/oylik/OylikPage'),
  yordam: () => import('@/features/qollanma/GuidePage'),
  sotuv: resource,
  qabul: resource,
  yoqilgi: resource,
}

/** Xato jim o'tadi: sahifa baribir bosilganda odatdagidek yuklanadi */
export async function preloadPage(key: NavKey): Promise<void> {
  const page = PAGES[key]
  if (!page) return
  await Promise.allSettled([frame(), page()])
}

export function preloadPath(pathname: string): void {
  const item = navItemFromPath(pathname)
  if (item) void preloadPage(item.key)
}

/** Trafikni tejash yoqilgan yoki aloqa juda sekin — oldindan hech narsa yuklanmaydi */
function savesData(): boolean {
  const { connection } = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string }
  }
  return connection?.saveData === true || /2g/.test(connection?.effectiveType ?? '')
}

/** Bo'sh paytda, birma-bir: ochiq sahifaning so'rovlariga xalaqit bermasin */
export function preloadWhenIdle(keys: readonly NavKey[]): () => void {
  if (savesData()) return () => undefined
  let stopped = false
  const timer = window.setTimeout(() => {
    void (async () => {
      for (const key of keys) {
        if (stopped) return
        await preloadPage(key)
      }
    })()
  }, 4_000)
  return () => {
    stopped = true
    window.clearTimeout(timer)
  }
}

/** main.tsx chaqiradi: ochilayotgan sahifa va ustiga borilgan havolalar */
export function startPreload(): void {
  const { pathname, search } = window.location
  if (pathname === '/login') {
    // Parol yozilguncha keyingi sahifa tayyor bo'ladi
    const next = new URLSearchParams(search).get('next')
    window.setTimeout(() => preloadPath(next?.startsWith('/') ? next.split('?')[0]! : '/'), 1_500)
  } else {
    preloadPath(pathname)
  }

  const onHint = (event: Event) => {
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null
    if (!(link instanceof HTMLAnchorElement) || link.origin !== window.location.origin) return
    if (link.pathname !== window.location.pathname) preloadPath(link.pathname)
  }
  for (const type of ['pointerover', 'focusin', 'touchstart']) {
    document.addEventListener(type, onHint, { passive: true })
  }
}
