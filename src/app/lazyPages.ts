/**
 * Kerak bo'lganda yuklanadigan ("lazy") sahifalar.
 * Og'ir sahifalar (grafiklar, Excel) alohida faylga ajraladi — ilova tezroq ochiladi.
 */
import { lazy } from 'react'

export const DashboardPage = lazy(() =>
  import('@/features/dashboard/DashboardPage').then((module) => ({
    default: module.DashboardPage,
  })),
)

export const SettingsPage = lazy(() =>
  import('@/features/settings/SettingsPage').then((module) => ({
    default: module.SettingsPage,
  })),
)

export const VehiclesPage = lazy(() =>
  import('@/features/vehicles/VehiclesPage').then((module) => ({
    default: module.VehiclesPage,
  })),
)

export const FuelPage = lazy(() =>
  import('@/features/fuel/FuelPage').then((module) => ({
    default: module.FuelPage,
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

export const FinancePage = lazy(() =>
  import('@/features/finance/FinancePage').then((module) => ({
    default: module.FinancePage,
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

export const AdminDailyPage = lazy(() =>
  import('@/features/admin/AdminDailyPage').then((module) => ({ default: module.AdminDailyPage })),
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

export const TerminalPage = lazy(() =>
  import('@/features/panels/TerminalPage').then((module) => ({ default: module.TerminalPage })),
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
