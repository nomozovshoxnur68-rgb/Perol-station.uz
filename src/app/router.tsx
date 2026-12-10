/**
 * Sahifalar ro'yxati (marshrutlar).
 * Menyu bo'limlari src/app/navigation.ts dan olinadi.
 *
 *   /login          — kirish sahifasi (hamma uchun ochiq)
 *   /admin/...     — admin panel (faqat administrator, AdminRoute)
 *   /kassa, /terminal, /rahbar, /kolonkalar, /rezervuar, /sotuvlar ... — xodim panellari (PanelRoute, admin panel uslubida)
 *   /mijoz/...     — oddiy foydalanuvchi (mijoz) paneli: 3 ta bo'lim (CustomerRoute)
 *   /  va boshqalar — faqat tizimga kirgan faol foydalanuvchilar uchun (RequireAuth);
 *                     har bir bo'lim foydalanuvchi roliga qarab ochiladi (RequireModule)
 */
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router'
import { AppLayout } from '@/components/layout/AppLayout'
import { LoginPage } from '@/features/auth/LoginPage'
import { RequireAuth } from '@/features/auth/RequireAuth'
import { RequireModule } from '@/features/auth/RequireModule'
import { ComingSoonPage, type ModuleKey } from '@/features/modules/ComingSoonPage'
import { RequirePanel } from '@/features/panels/RequirePanel'
import { AdminRoute } from './AdminRoute'
import { CustomerRoute } from './CustomerRoute'
import {
  AdminActivityPage,
  AdminBranchesPage,
  AdminCustomersPage,
  AdminDevicesPage,
  AdminDailyPage,
  AdminDashboardPage,
  AdminResourcePage,
  AdminRolesPage,
  AdminSecurityPage,
  AdminSettingsPage,
  AdminStationPage,
  AdminSystemPage,
  AdminUsersPage,
  AiPage,
  CamerasPage,
  CustomerHomePage,
  CustomerLocationsPage,
  CustomerPricesPage,
  DashboardPage,
  ExcelPage,
  FinancePage,
  FuelPage,
  KassaPage,
  KolonkalarPage,
  RahbarPage,
  ReportsPage,
  RezervuarSection,
  SettingsPage,
  TerminalPage,
  VehiclesPage,
} from './lazyPages'
import { ADMIN_PATH, CUSTOMER_PATH, isPanelKey, NAV_ITEMS } from './navigation'
import { NotFoundPage } from './NotFoundPage'
import { PanelRoute } from './PanelRoute'
import { RouteErrorPage } from './RouteErrorPage'

/** Tayyor bo'limlar */
const readyRoutes: RouteObject[] = [
  {
    path: 'vehicles',
    element: (
      <RequireModule module="vehicles">
        <VehiclesPage />
      </RequireModule>
    ),
  },
  {
    path: 'fuel',
    element: (
      <RequireModule module="fuel">
        <FuelPage />
      </RequireModule>
    ),
  },
  {
    path: 'finance',
    element: (
      <RequireModule module="finance">
        <FinancePage />
      </RequireModule>
    ),
  },
  {
    path: 'reports',
    element: (
      <RequireModule module="reports">
        <ReportsPage />
      </RequireModule>
    ),
  },
  {
    path: 'excel',
    element: (
      <RequireModule module="excel">
        <ExcelPage />
      </RequireModule>
    ),
  },
  {
    path: 'cameras',
    element: (
      <RequireModule module="cameras">
        <CamerasPage />
      </RequireModule>
    ),
  },
  {
    path: 'settings',
    element: (
      <RequireModule module="settings">
        <SettingsPage />
      </RequireModule>
    ),
  },
]

/** Admin panel sahifalari (/admin/...) */
const adminRoutes: RouteObject[] = [
  { index: true, element: <AdminDashboardPage /> },
  { path: 'users', element: <AdminUsersPage /> },
  { path: 'roles', element: <AdminRolesPage /> },
  { path: 'activity', element: <AdminActivityPage /> },
  { path: 'employees', element: <AdminResourcePage resource="employees" /> },
  { path: 'shifts', element: <AdminResourcePage resource="shifts" /> },
  { path: 'sales', element: <AdminResourcePage resource="sales" /> },
  { path: 'fuel', element: <AdminResourcePage resource="fuelTypes" /> },
  { path: 'deliveries', element: <AdminResourcePage resource="deliveries" /> },
  { path: 'stock', element: <RezervuarSection admin /> },
  { path: 'cameras', element: <AdminResourcePage resource="cameras" /> },
  { path: 'income', element: <AdminResourcePage resource="income" /> },
  { path: 'expenses', element: <AdminResourcePage resource="expenses" /> },
  { path: 'cash', element: <AdminResourcePage resource="cash" /> },
  { path: 'categories', element: <AdminResourcePage resource="categories" /> },
  { path: 'daily', element: <AdminDailyPage /> },
  // Saytdagi Excel bilan bir xil (to'liq ekran tugmasi bilan)
  { path: 'excel', element: <ExcelPage /> },
  { path: 'settings', element: <AdminSettingsPage /> },
  { path: 'station', element: <AdminStationPage /> },
  { path: 'system', element: <AdminSystemPage /> },
  { path: 'security', element: <AdminSecurityPage /> },
  { path: 'branches', element: <AdminBranchesPage /> },
  { path: 'customers', element: <AdminCustomersPage /> },
  { path: 'devices', element: <AdminDevicesPage /> },
  { path: '*', element: <NotFoundPage /> },
]

const READY_PATHS = new Set(readyRoutes.map((route) => route.path))

/** Kassa / Terminal / Rahbar — o'z ko'rinishi (PanelLayout) bilan */
const panelRoutes: RouteObject[] = [
  {
    path: '/kassa',
    element: (
      <RequirePanel panel="kassa">
        <KassaPage />
      </RequirePanel>
    ),
  },
  {
    path: '/terminal',
    element: (
      <RequirePanel panel="terminal">
        <TerminalPage />
      </RequirePanel>
    ),
  },
  {
    path: '/rahbar',
    element: (
      <RequirePanel panel="rahbar">
        <RahbarPage />
      </RequirePanel>
    ),
  },
  {
    path: '/kolonkalar',
    element: (
      <RequirePanel panel="kolonka">
        <KolonkalarPage />
      </RequirePanel>
    ),
  },
  {
    path: '/ai',
    element: (
      <RequirePanel panel="ai">
        <AiPage />
      </RequirePanel>
    ),
  },
  {
    path: '/rezervuar',
    element: (
      <RequirePanel panel="rezervuar">
        <RezervuarSection />
      </RequirePanel>
    ),
  },
  {
    path: '/sotuvlar',
    element: (
      <RequirePanel panel="sotuv">
        <AdminResourcePage resource="sales" module="vehicles" />
      </RequirePanel>
    ),
  },
  {
    path: '/yoqilgi-qabuli',
    element: (
      <RequirePanel panel="qabul">
        <AdminResourcePage resource="deliveries" module="fuel" />
      </RequirePanel>
    ),
  },
  {
    path: '/yoqilgi-turlari',
    element: (
      <RequirePanel panel="yoqilgi">
        <AdminResourcePage resource="fuelTypes" module="fuel" />
      </RequirePanel>
    ),
  },
]

/** Mijoz paneli (/mijoz/...) — faqat shu 3 ta sahifa, boshqa manzillar bosh sahifaga qaytadi */
const customerRoutes: RouteObject[] = [
  { index: true, element: <CustomerHomePage /> },
  { path: 'narxlar', element: <CustomerPricesPage /> },
  { path: 'manzillar', element: <CustomerLocationsPage /> },
  { path: '*', element: <Navigate to={CUSTOMER_PATH} replace /> },
]

/** Hali qurilmagan bo'limlar — keyingi bosqichlarda haqiqiy sahifalar bilan almashadi */
const comingSoonRoutes: RouteObject[] = NAV_ITEMS.filter(
  (item) =>
    item.key !== 'dashboard' && !isPanelKey(item.key) && !READY_PATHS.has(item.path.slice(1)),
).map((item) => ({
  path: item.path.slice(1),
  element: (
    <RequireModule module={item.key}>
      <ComingSoonPage moduleKey={item.key as ModuleKey} />
    </RequireModule>
  ),
}))

/** Marshrutlar ro'yxati (testlarda ham shu ro'yxat ishlatiladi) */
export const routes: RouteObject[] = [
  { path: '/login', element: <LoginPage />, errorElement: <RouteErrorPage /> },
  {
    element: <RequireAuth />,
    errorElement: <RouteErrorPage />,
    children: [
      { path: ADMIN_PATH, element: <AdminRoute />, children: adminRoutes },
      { element: <PanelRoute />, children: panelRoutes },
      { path: CUSTOMER_PATH, element: <CustomerRoute />, children: customerRoutes },
      {
        path: '/',
        element: <AppLayout />,
        children: [
          { index: true, element: <DashboardPage /> },
          ...readyRoutes,
          ...comingSoonRoutes,
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]

export const router = createBrowserRouter(routes)
