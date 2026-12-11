import type { NavKey } from '@/app/navigation'
import type { AppRole } from './types'

/**
 * Ruxsatlar: har bir bo'limda 4 ta amal — ko'rish, qo'shish, o'zgartirish, o'chirish.
 *
 * Haqiqiy qiymatlar bazada (role_permissions + user_permissions, admin panelda
 * o'zgartiriladi) va RLS qoidalari aynan shularga amal qiladi. Ilova ularni kirishda
 * my_permissions() orqali oladi va menyu/tugmalarni shunga qarab ko'rsatadi.
 * Quyidagi ROLE_DEFAULTS — bazadagi boshlang'ich qiymatlarning nusxasi: namuna rejimi,
 * testlar va baza hali yangilanmagan holat uchun.
 */

export const PERMISSION_MODULES = [
  'dashboard',
  'vehicles',
  'fuel',
  'finance',
  'cash',
  'employees',
  'shifts',
  'reports',
  'excel',
  'cameras',
  'audit',
  'kassa',
  'terminal',
  'rahbar',
  'branches',
  'customers',
  'kolonka',
  'ai',
  // Xodimlarning oyligi, mukofoti va avansi (baza: 20261219120000_jamoa_moliya.sql)
  'payroll',
  // Vazifalar, nasiya va nosozliklar (baza: 20261220120000_ish_tartibi.sql)
  'tasks',
  'credit',
  'faults',
] as const
export type PermModule = (typeof PERMISSION_MODULES)[number]

/**
 * 5-amal "admin" — bo'lim admin panelda ko'rinadimi (admin uni boshqa xodimga beradi).
 * Faqat ADMIN_MODULES dagi bo'limlarda bo'ladi.
 */
export const PERMISSION_ACTIONS = ['view', 'create', 'edit', 'delete', 'admin'] as const
export type PermAction = (typeof PERMISSION_ACTIONS)[number]

export type PermFlags = Record<PermAction, boolean>
export type PermissionSet = Record<PermModule, PermFlags>

/** Rol jadvalda yo'q bo'lgan admin — hamma narsaga ruxsat */
export type ConfigurableRole = Exclude<AppRole, 'admin'>

/** Panel bo'limlari */
export const PANEL_MODULES = ['kassa', 'terminal', 'rahbar', 'kolonka'] as const
export type PanelModule = (typeof PANEL_MODULES)[number]

/**
 * Panellarga kira oladigan rollar (admin doim kiradi) — bazadagi private.panel_roles() bilan
 * bir xil. Boshqa rolga belgi qo'yib bo'lmaydi, alohida istisno ham ishlamaydi.
 */
export const PANEL_ROLES: Record<PanelModule, readonly ConfigurableRole[]> = {
  kassa: ['owner', 'cashier'],
  terminal: ['owner', 'cashier', 'accountant'],
  rahbar: ['owner'],
  kolonka: ['owner', 'cashier', 'operator'],
}

/**
 * Admin panelda sahifasi bor bo'limlar (bazadagi private.admin_modules() bilan bir xil).
 * Faqat shularga "Admin panelda" belgisi qo'yiladi. Xavfsizlik, Rollar, Foydalanuvchilar,
 * Tizim va Sozlamalar bu ro'yxatda yo'q — ular hech kimga berilmaydi.
 */
export const ADMIN_MODULES = [
  'vehicles',
  'fuel',
  'finance',
  'cash',
  'employees',
  'shifts',
  'cameras',
  'audit',
  'excel',
  'branches',
  'customers',
] as const satisfies readonly PermModule[]

export function isAdminModule(module: PermModule): boolean {
  return (ADMIN_MODULES as readonly string[]).includes(module)
}

/** Jadvaldagi katakni belgilash mumkinmi: panel cheklovi va "Admin panelda" faqat ADMIN_MODULES uchun */
export function cellAllowed(role: AppRole, module: PermModule, action: PermAction): boolean {
  if (!roleMayHave(role, module)) return false
  return action !== 'admin' || isAdminModule(module)
}

export function isPanelModule(module: PermModule): module is PanelModule {
  return (PANEL_MODULES as readonly string[]).includes(module)
}

/** Shu rol bu bo'limga umuman kira oladimi (panel cheklovi) */
export function roleMayHave(role: AppRole, module: PermModule): boolean {
  if (role === 'admin' || !isPanelModule(module)) return true
  return PANEL_ROLES[module].includes(role)
}

/** "VCEDA" → { view, create, edit, delete, admin } */
function flags(code: string): PermFlags {
  return {
    view: code.includes('V'),
    create: code.includes('C'),
    edit: code.includes('E'),
    delete: code.includes('D'),
    admin: code.includes('A'),
  }
}

function set(codes: Partial<Record<PermModule, string>>): PermissionSet {
  return Object.fromEntries(
    PERMISSION_MODULES.map((module) => [module, flags(codes[module] ?? '')]),
  ) as PermissionSet
}

/**
 * supabase/migrations/20261210130000_permissions.sql, 20261212120000_kassa_terminal.sql,
 * 20261215120000_ai_nazorat.sql, 20261218120000_rezervuar.sql, 20261219120000_jamoa_moliya.sql va
 * 20261220120000_ish_tartibi.sql dagi
 * boshlang'ich qiymatlar bilan bir xil
 */
export const ROLE_DEFAULTS: Record<ConfigurableRole, PermissionSet> = {
  owner: set({
    dashboard: 'V',
    vehicles: 'VCED',
    fuel: 'VCED',
    finance: 'VCED',
    cash: 'VCED',
    employees: 'VCED',
    shifts: 'VCED',
    reports: 'VCED',
    excel: 'VCED',
    cameras: 'VCED',
    audit: 'V',
    kassa: 'VCED',
    terminal: 'VCED',
    rahbar: 'V',
    customers: 'V',
    kolonka: 'VCED',
    ai: 'VE',
    payroll: 'VCED',
    tasks: 'VCED',
    credit: 'VCED',
    faults: 'VCED',
  }),
  manager: set({
    dashboard: 'V',
    vehicles: 'VCED',
    fuel: 'VCED',
    finance: 'VCED',
    cash: 'VCED',
    employees: 'VCE',
    shifts: 'VCE',
    reports: 'VC',
    excel: 'VC',
    cameras: 'VCE',
    payroll: 'VCE',
    tasks: 'VCED',
    credit: 'VCED',
    faults: 'VCED',
  }),
  cashier: set({
    dashboard: 'V',
    vehicles: 'VC',
    fuel: 'VC',
    finance: 'VC',
    cash: 'VC',
    kassa: 'VC',
    terminal: 'VC',
    kolonka: 'V',
    employees: 'V',
    shifts: 'V',
    tasks: 'V',
    credit: 'VC',
    faults: 'VC',
  }),
  operator: set({
    dashboard: 'V',
    vehicles: 'VC',
    fuel: 'VC',
    cameras: 'VCE',
    kolonka: 'V',
    shifts: 'V',
    tasks: 'V',
    faults: 'VCE',
  }),
  accountant: set({
    dashboard: 'V',
    vehicles: 'V',
    fuel: 'V',
    finance: 'VCE',
    cash: 'VCE',
    employees: 'V',
    shifts: 'V',
    reports: 'VC',
    excel: 'VC',
    terminal: 'V',
    payroll: 'VCE',
    tasks: 'V',
    credit: 'VCE',
    faults: 'V',
  }),
}

const ALL = set(Object.fromEntries(PERMISSION_MODULES.map((module) => [module, 'VCED'])))

/** Rolning boshlang'ich ruxsatlari (admin — hammasi) */
export function defaultPermissions(role: AppRole): PermissionSet {
  return role === 'admin' ? ALL : ROLE_DEFAULTS[role]
}

/** Alohida odam uchun istisno: null — rol bo'yicha */
export type PermOverride = Record<PermAction, boolean | null>

/** Rol ruxsatlari + istisnolar → haqiqiy ruxsat (bazadagi private.can() bilan bir xil) */
export function applyOverrides(
  base: PermissionSet,
  overrides: Partial<Record<PermModule, PermOverride>>,
): PermissionSet {
  return Object.fromEntries(
    PERMISSION_MODULES.map((module) => {
      const override = overrides[module]
      const flagsFor = Object.fromEntries(
        PERMISSION_ACTIONS.map((action) => [action, override?.[action] ?? base[module][action]]),
      ) as PermFlags
      return [module, flagsFor]
    }),
  ) as PermissionSet
}

/** Ruxsat so'raladigan "kim": rol (boshlang'ich qiymatlar) yoki profil (haqiqiy ruxsatlari bilan) */
export type PermissionSubject = AppRole | { role: AppRole; permissions?: PermissionSet }

function permissionsOf(subject: PermissionSubject): { role: AppRole; set: PermissionSet } {
  if (typeof subject === 'string') return { role: subject, set: defaultPermissions(subject) }
  return { role: subject.role, set: subject.permissions ?? defaultPermissions(subject.role) }
}

/** Shu bo'limda shu amal mumkinmi? Admin — doim ha. */
export function can(subject: PermissionSubject, module: PermModule, action: PermAction): boolean {
  const { role, set: perms } = permissionsOf(subject)
  if (role === 'admin') return true
  if (!cellAllowed(role, module, action)) return false
  return perms[module][action]
}

/** Menyu bo'limi → ruxsat bo'limi (sozlamalar — hamma uchun: o'z profili; avtomatika — rahbarlar) */
const NAV_MODULE: Record<Exclude<NavKey, 'settings' | 'avto'>, PermModule> = {
  dashboard: 'dashboard',
  cash: 'cash',
  employees: 'employees',
  shifts: 'shifts',
  reports: 'reports',
  excel: 'excel',
  cameras: 'cameras',
  kassa: 'kassa',
  terminal: 'terminal',
  rahbar: 'rahbar',
  kolonka: 'kolonka',
  ai: 'ai',
  rezervuar: 'fuel',
  sotuv: 'vehicles',
  qabul: 'fuel',
  yoqilgi: 'fuel',
  kunlik: 'finance',
  kirim: 'finance',
  chiqim: 'finance',
  nasiya: 'credit',
  nosozlik: 'faults',
  vazifa: 'tasks',
}

/** Avtomatika sahifasi: ega va admin o'zgartiradi, boshqaruvchi ko'radi (bazadagi work_modes_panel) */
const AUTOMATION_ROLES: readonly AppRole[] = ['admin', 'owner', 'manager']

/** Bo'limni ochish mumkinmi (menyu va sahifalar uchun) */
export function canAccess(subject: PermissionSubject, module: NavKey): boolean {
  if (module === 'settings') return true
  if (module === 'avto') return AUTOMATION_ROLES.includes(permissionsOf(subject).role)
  return can(subject, NAV_MODULE[module], 'view')
}

/** Foydalanuvchilar, rollar va ruxsatlarni boshqarish — faqat admin (super admin) */
export function canManageUsers(role: AppRole): boolean {
  return role === 'admin'
}

/** Xodimlar ro'yxatini ko'rish va faollashtirish — admin va ega */
export function canSeeUsers(role: AppRole): boolean {
  return role === 'admin' || role === 'owner'
}

/**
 * Kimni faollashtirish / to'xtatish mumkin (bazadagi qoida bilan bir xil):
 * admin — hammani (o'zidan tashqari); ega — admin va boshqa egalardan tashqari hammani.
 */
export function canToggleActive(actor: AppRole, target: AppRole): boolean {
  if (actor === 'admin') return true
  return actor === 'owner' && target !== 'admin' && target !== 'owner'
}

/** Shoxobcha sozlamalari — admin va ega */
export function canEditStation(role: AppRole): boolean {
  return role === 'admin' || role === 'owner'
}

/** Mashina va sotuv kiritish */
export function canRecordSales(subject: PermissionSubject): boolean {
  return can(subject, 'vehicles', 'create')
}

/** Kiritilgan mashina/sotuv yozuvini o'zgartirish */
export function canEditRecords(subject: PermissionSubject): boolean {
  return can(subject, 'vehicles', 'edit')
}

/** Yoqilg'i qabul qilishni yozish */
export function canReceiveFuel(subject: PermissionSubject): boolean {
  return can(subject, 'fuel', 'create')
}

/** Yoqilg'i turlari, narxlar, qabullarni tuzatish va rezervuar o'lchovlari */
export function canManageFuel(subject: PermissionSubject): boolean {
  return can(subject, 'fuel', 'edit')
}

/** Yoqilg'i turini yoki qabul yozuvini o'chirish */
export function canDeleteFuelType(subject: PermissionSubject): boolean {
  return can(subject, 'fuel', 'delete')
}

/** my_permissions() javobini o'qish; yetishmagan qismlar rol bo'yicha to'ldiriladi */
export function parsePermissions(raw: unknown, role: AppRole): PermissionSet {
  const base = defaultPermissions(role)
  if (!raw || typeof raw !== 'object') return base
  const source = raw as Record<string, Partial<Record<PermAction, unknown>> | undefined>
  return Object.fromEntries(
    PERMISSION_MODULES.map((module) => {
      const entry = source[module]
      const parsed = Object.fromEntries(
        PERMISSION_ACTIONS.map((action) => [
          action,
          typeof entry?.[action] === 'boolean' ? (entry[action] as boolean) : base[module][action],
        ]),
      ) as PermFlags
      return [module, parsed]
    }),
  ) as PermissionSet
}
