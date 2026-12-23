/**
 * Sahifalar ro'yxati (marshrutlar).
 * Menyu bo'limlari src/app/navigation.ts dan olinadi.
 *
 *   /login          — kirish sahifasi (hamma uchun ochiq)
 *   /maxfiylik, /shartlar — maxfiylik siyosati va foydalanish shartlari (hamma uchun ochiq)
 *   /ilova          — telefon ilovasini (Android APK) yuklab olish, iPhone yo'riqnomasi (hamma uchun ochiq)
 *   /kamera-telefon — eski telefon kamera boʻlib ishlaydi (QR koddagi kalit bilan, kirish shart emas)
 *   /qr-kirish     — adminning telefoni kompyuterdagi QR kodni tasdiqlaydi (telefondagi kalit bilan)
 *   /admin/...     — admin panel (faqat administrator, AdminRoute)
 *   /mijoz/...     — oddiy foydalanuvchi (mijoz) paneli: 3 ta bo'lim (CustomerRoute)
 *   /  va boshqalar — xodimlar sayti, bitta ko'rinish (AppLayout: menyu, sarlavha, pastki menyu):
 *       /                — "Mening ishim" (har kim o'z ishini ko'radi)
 *       /kassa, /kolonkalar, /sotuvlar, /nasiya ... — ish sahifalari (PanelRoute, RequirePanel)
 *       /reports, /excel, /cameras, /settings      — RequireModule
 *     Eski manzillar (/vehicles, /fuel, /finance) yangi sahifalarga yo'naltiriladi.
 */
import { Suspense, type ReactNode } from 'react'
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router'
import { AppLayout } from '@/components/layout/AppLayout'
import { LoginPage } from '@/features/auth/LoginPage'
import { APP_PAGE_PATH } from '@/features/app-download/download'
import { PHONE_CAMERA_PATH } from '@/features/qurilmalar/setup'
import { PRIVACY_PATH, TERMS_PATH } from '@/features/legal/links'
import { QR_LOGIN_PATH } from '@/features/auth/qrLogin'
import { RequireAuth } from '@/features/auth/RequireAuth'
import { RequireModule } from '@/features/auth/RequireModule'
import { RequirePanel } from '@/features/panels/RequirePanel'
import { AdminRoute } from './AdminRoute'
import { CustomerRoute } from './CustomerRoute'
import { LegacyRedirect } from './LegacyRedirect'
import {
  AdminActivityPage,
  AdminBranchesPage,
  AdminCustomersPage,
  AdminDevicesPage,
  AdminDashboardPage,
  AdminResourcePage,
  AdminRolesPage,
  AdminSecurityPage,
  AdminSettingsPage,
  AdminStationPage,
  AdminSystemPage,
  AdminUsersPage,
  AiPage,
  AppDownloadPage,
  AutomationPage,
  CamerasPage,
  CreditPage,
  CustomerHomePage,
  CustomerLocationsPage,
  CustomerPricesPage,
  DayPage,
  GuidePage,
  HisobPage,
  EmployeesPage,
  ExcelPage,
  FaultsPage,
  HujjatlarPage,
  KassaPage,
  NaqdPage,
  KolonkalarPage,
  LegalPage,
  MoneyPage,
  NazoratPage,
  RahbarPage,
  ReportsPage,
  RezervuarSection,
  SettingsPage,
  ShiftsPage,
  OylikPage,
  PhoneCameraPage,
  QrPhonePage,
  TasksPage,
  TerminalPage,
  WorkHomePage,
} from './lazyPages'
import { ADMIN_PATH, CUSTOMER_PATH } from './navigation'
import { NotFoundPage } from './NotFoundPage'
import { PanelRoute } from './PanelRoute'
import { RouteErrorPage } from './RouteErrorPage'

/** Sayt bo'limlari (Tailwind ko'rinishidagi sahifalar) */
const readyRoutes: RouteObject[] = [
  { path: 'vehicles', element: <LegacyRedirect to="vehicles" /> },
  { path: 'fuel', element: <LegacyRedirect to="fuel" /> },
  { path: 'finance', element: <LegacyRedirect to="finance" /> },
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
  { path: 'employees', element: <EmployeesPage admin /> },
  { path: 'shifts', element: <ShiftsPage admin /> },
  { path: 'sales', element: <AdminResourcePage resource="sales" /> },
  { path: 'fuel', element: <AdminResourcePage resource="fuelTypes" /> },
  { path: 'deliveries', element: <AdminResourcePage resource="deliveries" /> },
  { path: 'stock', element: <RezervuarSection admin /> },
  { path: 'cameras', element: <AdminResourcePage resource="cameras" /> },
  { path: 'income', element: <MoneyPage key="income" kind="income" admin /> },
  { path: 'expenses', element: <MoneyPage key="expense" kind="expense" admin /> },
  { path: 'cash', element: <AdminResourcePage resource="cash" /> },
  { path: 'categories', element: <AdminResourcePage resource="categories" /> },
  { path: 'daily', element: <DayPage admin /> },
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

/** Ish sahifalari — admin panel uslubida (PanelLayout: .adm ramka), sayt menyusi ichida */
const panelRoutes: RouteObject[] = [
  { index: true, element: <WorkHomePage /> },
  {
    path: '/nasiya',
    element: (
      <RequirePanel panel="nasiya">
        <CreditPage />
      </RequirePanel>
    ),
  },
  {
    path: '/nosozliklar',
    element: (
      <RequirePanel panel="nosozlik">
        <FaultsPage />
      </RequirePanel>
    ),
  },
  {
    path: '/hujjatlar',
    element: (
      <RequirePanel panel="hujjat">
        <HujjatlarPage />
      </RequirePanel>
    ),
  },
  {
    path: '/vazifalar',
    element: (
      <RequirePanel panel="vazifa">
        <TasksPage />
      </RequirePanel>
    ),
  },
  {
    path: '/avtomatika',
    element: (
      <RequirePanel panel="avto">
        <AutomationPage />
      </RequirePanel>
    ),
  },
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
    path: '/nazorat',
    element: (
      <RequirePanel panel="nazorat">
        <NazoratPage />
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
  {
    path: '/kunlik-hisobot',
    element: (
      <RequirePanel panel="kunlik">
        <DayPage />
      </RequirePanel>
    ),
  },
  {
    path: '/hisob-markazi',
    element: (
      <RequirePanel panel="hisob">
        <HisobPage />
      </RequirePanel>
    ),
  },
  {
    path: '/qollanma',
    element: (
      <RequirePanel panel="yordam">
        <GuidePage />
      </RequirePanel>
    ),
  },
  {
    path: '/kirimlar',
    element: (
      <RequirePanel panel="kirim">
        <MoneyPage key="income" kind="income" />
      </RequirePanel>
    ),
  },
  {
    path: '/xarajatlar',
    element: (
      <RequirePanel panel="chiqim">
        <MoneyPage key="expense" kind="expense" />
      </RequirePanel>
    ),
  },
  {
    path: '/naqd-pul',
    element: (
      <RequirePanel panel="cash">
        <NaqdPage />
      </RequirePanel>
    ),
  },
  // Eski "Kassa" manzili (saqlangan havolalar uchun)
  { path: '/cash', element: <Navigate to="/naqd-pul" replace /> },
  {
    path: '/employees',
    element: (
      <RequirePanel panel="employees">
        <EmployeesPage />
      </RequirePanel>
    ),
  },
  {
    path: '/shifts',
    element: (
      <RequirePanel panel="shifts">
        <ShiftsPage />
      </RequirePanel>
    ),
  },
  {
    path: '/oylik',
    element: (
      <RequirePanel panel="oylik">
        <OylikPage />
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

/** Kirmasdan ochiladigan, kodi alohida yuklanadigan sahifa */
const open = (page: ReactNode) => (
  <Suspense fallback={<div className="min-h-dvh bg-app" />}>{page}</Suspense>
)

/** Marshrutlar ro'yxati (testlarda ham shu ro'yxat ishlatiladi) */
export const routes: RouteObject[] = [
  { path: '/login', element: <LoginPage />, errorElement: <RouteErrorPage /> },
  {
    path: PRIVACY_PATH,
    element: open(<LegalPage kind="privacy" />),
    errorElement: <RouteErrorPage />,
  },
  { path: TERMS_PATH, element: open(<LegalPage kind="terms" />), errorElement: <RouteErrorPage /> },
  { path: '/privacy', element: <Navigate to={PRIVACY_PATH} replace /> },
  { path: '/terms', element: <Navigate to={TERMS_PATH} replace /> },
  { path: APP_PAGE_PATH, element: open(<AppDownloadPage />), errorElement: <RouteErrorPage /> },
  { path: '/app', element: <Navigate to={APP_PAGE_PATH} replace /> },
  // Telefon-kamera: kalit bilan ishlaydi, kirish shart emas
  {
    path: PHONE_CAMERA_PATH,
    element: open(<PhoneCameraPage />),
    errorElement: <RouteErrorPage />,
  },
  // Adminning telefoni: QR kod bilan kirishni tasdiqlash
  {
    path: QR_LOGIN_PATH,
    element: open(<QrPhonePage />),
    errorElement: <RouteErrorPage />,
  },
  { path: '/download', element: <Navigate to={APP_PAGE_PATH} replace /> },
  {
    element: <RequireAuth />,
    errorElement: <RouteErrorPage />,
    children: [
      { path: ADMIN_PATH, element: <AdminRoute />, children: adminRoutes },
      { path: CUSTOMER_PATH, element: <CustomerRoute />, children: customerRoutes },
      {
        path: '/',
        element: <AppLayout />,
        children: [
          { element: <PanelRoute />, children: panelRoutes },
          ...readyRoutes,
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]

export const router = createBrowserRouter(routes)
