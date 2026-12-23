/**
 * Kerak bo'lganda yuklanadigan ("lazy") sahifalar.
 * Og'ir sahifalar (grafiklar, Excel) alohida faylga ajraladi — ilova tezroq ochiladi.
 */
import { lazy } from 'react'

// Hamma uchun ochiq sahifalar: maxfiylik, shartlar, telefon ilovasi
export const LegalPage = lazy(() =>
  import('@/features/legal/LegalPage').then((module) => ({ default: module.LegalPage })),
)

export const AppDownloadPage = lazy(() =>
  import('@/features/app-download/AppDownloadPage').then((module) => ({
    default: module.AppDownloadPage,
  })),
)

/** Bosh sahifa — "Mening ishim" (har kim o'z ishini ko'radi) */
export const WorkHomePage = lazy(() =>
  import('@/features/ish/WorkHomePage').then((module) => ({
    default: module.WorkHomePage,
  })),
)

// Vazifalar, nasiya, nosozliklar, avtomatika
export const TasksPage = lazy(() =>
  import('@/features/ish/TasksPage').then((module) => ({ default: module.TasksPage })),
)

export const CreditPage = lazy(() =>
  import('@/features/ish/CreditPage').then((module) => ({ default: module.CreditPage })),
)

export const FaultsPage = lazy(() =>
  import('@/features/ish/FaultsPage').then((module) => ({ default: module.FaultsPage })),
)

export const HujjatlarPage = lazy(() =>
  import('@/features/hujjatlar/HujjatlarPage').then((module) => ({
    default: module.HujjatlarPage,
  })),
)

export const AutomationPage = lazy(() =>
  import('@/features/ish/AutomationPage').then((module) => ({
    default: module.AutomationPage,
  })),
)

export const SettingsPage = lazy(() =>
  import('@/features/settings/SettingsPage').then((module) => ({
    default: module.SettingsPage,
  })),
)

export const ReportsPage = lazy(() =>
  import('@/features/reports/ReportsPage').then((module) => ({
    default: module.ReportsPage,
  })),
)

export const CamerasPage = lazy(() =>
  import('@/features/cameras/CamerasPage').then((module) => ({
    default: module.CamerasPage,
  })),
)

export const ExcelPage = lazy(() =>
  import('@/features/excel/ExcelPage').then((module) => ({
    default: module.ExcelPage,
  })),
)

/** Adminning telefoni: kompyuterdagi QR kodni tasdiqlash (akkauntsiz, o'z kaliti bilan) */
export const QrPhonePage = lazy(() =>
  import('@/features/auth/QrPhonePage').then((module) => ({
    default: module.QrPhonePage,
  })),
)

/** Eski telefon — kamera (QR kod bilan ochiladi, akkauntsiz) */
export const PhoneCameraPage = lazy(() =>
  import('@/features/qurilmalar/PhoneCameraPage').then((module) => ({
    default: module.PhoneCameraPage,
  })),
)

// Admin panel — alohida ko'rinish va sahifalar (faqat administrator uchun)
export const AdminLayout = lazy(() =>
  import('@/features/admin/AdminLayout').then((module) => ({ default: module.AdminLayout })),
)

export const AdminDashboardPage = lazy(() =>
  import('@/features/admin/AdminDashboardPage').then((module) => ({
    default: module.AdminDashboardPage,
  })),
)

export const AdminUsersPage = lazy(() =>
  import('@/features/admin/AdminUsersPage').then((module) => ({ default: module.AdminUsersPage })),
)

export const AdminActivityPage = lazy(() =>
  import('@/features/admin/AdminActivityPage').then((module) => ({
    default: module.AdminActivityPage,
  })),
)

export const AdminRolesPage = lazy(() =>
  import('@/features/admin/AdminRolesPage').then((module) => ({ default: module.AdminRolesPage })),
)

export const AdminSecurityPage = lazy(() =>
  import('@/features/admin/AdminSecurityPage').then((module) => ({
    default: module.AdminSecurityPage,
  })),
)
export const AdminSystemPage = lazy(() =>
  import('@/features/admin/AdminSystemPage').then((module) => ({
    default: module.AdminSystemPage,
  })),
)

export const AdminStationPage = lazy(() =>
  import('@/features/admin/AdminSettingsPages').then((module) => ({
    default: module.AdminStationPage,
  })),
)

export const AdminSettingsPage = lazy(() =>
  import('@/features/admin/AdminSettingsPages').then((module) => ({
    default: module.AdminSettingsPage,
  })),
)

/** Qo'shish / o'zgartirish / o'chirish bo'limlari (xodimlar, smenalar, sotuvlar, moliya...) */
export const AdminDevicesPage = lazy(() =>
  import('@/features/admin/AdminDevicesPage').then((module) => ({
    default: module.AdminDevicesPage,
  })),
)

export const AdminResourcePage = lazy(() =>
  import('@/features/admin/AdminResourcePage').then((module) => ({
    default: module.AdminResourcePage,
  })),
)

// Kassa, Terminal va Rahbar panellari (kassir, ega, admin)
export const PanelLayout = lazy(() =>
  import('@/features/panels/PanelLayout').then((module) => ({ default: module.PanelLayout })),
)

export const KassaPage = lazy(() =>
  import('@/features/panels/KassaPage').then((module) => ({ default: module.KassaPage })),
)

export const NaqdPage = lazy(() =>
  import('@/features/naqd/NaqdPage').then((module) => ({ default: module.NaqdPage })),
)

export const TerminalPage = lazy(() =>
  import('@/features/panels/TerminalPage').then((module) => ({ default: module.TerminalPage })),
)

export const NazoratPage = lazy(() =>
  import('@/features/nazorat/NazoratPage').then((module) => ({ default: module.NazoratPage })),
)
export const RahbarPage = lazy(() =>
  import('@/features/panels/RahbarPage').then((module) => ({ default: module.RahbarPage })),
)
export const KolonkalarPage = lazy(() =>
  import('@/features/kolonka/KolonkalarPage').then((module) => ({
    default: module.KolonkalarPage,
  })),
)

/** Rezervuarlar: 3D ko'rinish, o'lchovlar, tekshiruvlar, AI (panelda va admin panelda bitta sahifa) */
export const RezervuarSection = lazy(() =>
  import('@/features/rezervuar/RezervuarSection').then((module) => ({
    default: module.RezervuarSection,
  })),
)

// Xodimlar, smenalar, kirim-xarajat va kunlik hisobot — panelda va admin panelda bitta sahifa
export const EmployeesPage = lazy(() =>
  import('@/features/jamoa/EmployeesPage').then((module) => ({ default: module.EmployeesPage })),
)

export const ShiftsPage = lazy(() =>
  import('@/features/jamoa/ShiftsPage').then((module) => ({ default: module.ShiftsPage })),
)

// Oylik paneli: hisob-kitob, tabel, stavkalar, tekshiruv va AI xulosasi
export const OylikPage = lazy(() =>
  import('@/features/oylik/OylikPage').then((module) => ({ default: module.OylikPage })),
)

export const MoneyPage = lazy(() =>
  import('@/features/moliya/MoneyPage').then((module) => ({ default: module.MoneyPage })),
)

export const DayPage = lazy(() =>
  import('@/features/moliya/DayPage').then((module) => ({ default: module.DayPage })),
)

// Hisob markazi va qo'llanma (video bilan)
export const HisobPage = lazy(() =>
  import('@/features/hisob/HisobPage').then((module) => ({ default: module.HisobPage })),
)

export const GuidePage = lazy(() =>
  import('@/features/qollanma/GuidePage').then((module) => ({ default: module.GuidePage })),
)

// Admin → Shoxobchalar (zapravkalar), Mijozlar
export const AdminBranchesPage = lazy(() =>
  import('@/features/admin/AdminBranchesPage').then((module) => ({
    default: module.AdminBranchesPage,
  })),
)

export const AdminCustomersPage = lazy(() =>
  import('@/features/admin/AdminCustomersPage').then((module) => ({
    default: module.AdminCustomersPage,
  })),
)

// Mijoz (oddiy foydalanuvchi) paneli — faqat 3 ta bo'lim
export const CustomerLayout = lazy(() =>
  import('@/features/customer/CustomerLayout').then((module) => ({
    default: module.CustomerLayout,
  })),
)

export const CustomerHomePage = lazy(() =>
  import('@/features/customer/CustomerHomePage').then((module) => ({
    default: module.CustomerHomePage,
  })),
)

export const CustomerPricesPage = lazy(() =>
  import('@/features/customer/CustomerPricesPage').then((module) => ({
    default: module.CustomerPricesPage,
  })),
)

export const CustomerLocationsPage = lazy(() =>
  import('@/features/customer/CustomerLocationsPage').then((module) => ({
    default: module.CustomerLocationsPage,
  })),
)
export const AiPage = lazy(() =>
  import('@/features/ai/AiPage').then((module) => ({ default: module.AiPage })),
)
