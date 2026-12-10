/**
 * NAMUNA MA'LUMOT — faqat ishlab chiqishda admin panel dizaynini ko'rish uchun (?demo=1).
 * Bu odamlar va yozuvlar haqiqiy emas. Tayyor ilovaga (npm run build) bu fayl kirmaydi.
 */
import type { AppRole } from '@/features/auth/types'
import { demoDay } from '@/features/reports/demo-data'
import { addDays, toDateKey } from '@/lib/dates'
import type {
  AdminOverview,
  AdminUser,
  AuditAction,
  AuditEntry,
  AuditFilters,
  AuditPage,
} from './types'

const DAY_MS = 86_400_000

const PEOPLE: { name: string; role: AppRole; active: boolean; daysAgo: number }[] = [
  { name: 'Namuna foydalanuvchi', role: 'admin', active: true, daysAgo: 120 },
  { name: 'Aziz Karimov', role: 'manager', active: true, daysAgo: 96 },
  { name: 'Dilnoza Rahimova', role: 'accountant', active: true, daysAgo: 80 },
  { name: 'Jasur Toshmatov', role: 'cashier', active: true, daysAgo: 64 },
  { name: 'Sardor Aliyev', role: 'operator', active: true, daysAgo: 41 },
  { name: 'Bekzod Yusupov', role: 'operator', active: true, daysAgo: 30 },
  { name: 'Malika Ergasheva', role: 'cashier', active: false, daysAgo: 12 },
  { name: 'Otabek Nazarov', role: 'operator', active: true, daysAgo: 6 },
  { name: 'Shoxrux Ismoilov', role: 'operator', active: false, daysAgo: 1 },
]

function emailOf(name: string): string {
  return `${name.split(' ')[0].toLowerCase()}@example.com`
}

export function createDemoUsers(now: Date): AdminUser[] {
  return PEOPLE.map((person, index) => ({
    id: index === 0 ? 'demo-user' : `demo-${index}`,
    email: index === 0 ? 'demo@example.com' : emailOf(person.name),
    fullName: person.name,
    phone:
      index % 3 === 0
        ? null
        : `+998 90 ${String(120 + index * 7).padStart(3, '0')} 45 ${String(10 + index).padStart(2, '0')}`,
    role: person.role,
    isActive: person.active,
    // 1–6-xodim birinchi zapravkada, 7-si ikkinchisida, 8-si hali biriktirilmagan
    stationId: index === 0 || index > 7 ? null : index === 7 ? 'demo-station-2' : 'demo-station-1',
    createdAt: new Date(now.getTime() - person.daysAgo * DAY_MS - index * 3_600_000).toISOString(),
  })).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

/** Bir xil natija beradigan "tasodifiy" son (0..1) */
function seeded(seed: number): number {
  const value = Math.sin(seed * 9301 + 49297) * 233280
  return value - Math.floor(value)
}

const TABLES = [
  'vehicles',
  'fuel_transactions',
  'fuel_deliveries',
  'expenses',
  'income',
  'fuel_categories',
  'profiles',
  'station_settings',
] as const

function demoRecord(table: string, seed: number): Record<string, unknown> {
  switch (table) {
    case 'vehicles':
      return { plate_number: `01A${100 + Math.floor(seed * 800)}BC`, vehicle_type: 'car' }
    case 'fuel_transactions':
      return {
        quantity: Math.round(10 + seed * 30),
        amount: Math.round(40_000 + seed * 120_000),
        payment_method: seed > 0.5 ? 'cash' : 'card',
      }
    case 'fuel_deliveries':
      return { quantity: 8000, total_cost: 78_400_000, supplier: 'Uzbekneftegaz' }
    case 'expenses':
      return { amount: Math.round(150_000 + seed * 900_000), description: 'Elektr energiyasi' }
    case 'income':
      return { amount: Math.round(80_000 + seed * 400_000), description: 'Avtomoyka' }
    case 'fuel_categories':
      return { name_uz: 'AI-92', price_per_unit: 9_800 + Math.round(seed * 10) * 50 }
    case 'profiles':
      return { role: 'operator', is_active: seed > 0.5 }
    default:
      return {
        station_name: 'Zapravka №1',
        phone: `+998 71 200 ${10 + Math.floor(seed * 89)} 00`,
        address: seed > 0.5 ? 'Toshkent, Chilonzor 12' : 'Toshkent, Chilonzor 12A',
      }
  }
}

function demoAuditEntries(now: Date, users: AdminUser[]): AuditEntry[] {
  const actors = users.filter((user) => user.isActive)
  return Array.from({ length: 84 }, (_, index) => {
    const seed = seeded(index + 1)
    const table = TABLES[Math.floor(seeded(index + 101) * TABLES.length)]
    const roll = seeded(index + 201)
    const action: AuditAction =
      table === 'station_settings' || table === 'profiles'
        ? 'update'
        : roll > 0.86
          ? 'delete'
          : roll > 0.62
            ? 'update'
            : 'insert'
    const actor = actors[Math.floor(seeded(index + 301) * actors.length)]
    const record = demoRecord(table, seed)
    // Yarim siljitilgan urug' — oldingi qiymat har doim farq qiladi
    const previous = demoRecord(table, (seed + 0.5) % 1)
    return {
      id: 5000 - index,
      occurredAt: new Date(
        now.getTime() - (index * 47 + Math.floor(seed * 30)) * 60_000,
      ).toISOString(),
      actorId: actor.id,
      actorRole: actor.role,
      action,
      table,
      recordId: `${1000 + index}`,
      oldData: action === 'insert' ? null : previous,
      newData: action === 'delete' ? null : record,
    }
  })
}

export function createDemoAuditPage(now: Date, filters: AuditFilters): AuditPage {
  const rows = demoAuditEntries(now, createDemoUsers(now)).filter(
    (entry) =>
      (!filters.table || entry.table === filters.table) &&
      (!filters.action || entry.action === filters.action) &&
      (!filters.actorId || entry.actorId === filters.actorId),
  )
  const start = filters.page * filters.pageSize
  return { total: rows.length, rows: rows.slice(start, start + filters.pageSize) }
}

export function createDemoOverview(now: Date): AdminOverview {
  const todayKey = toDateKey(now)
  const users = createDemoUsers(now)
  const byRole: Partial<Record<AppRole, number>> = {}
  for (const user of users) if (user.isActive) byRole[user.role] = (byRole[user.role] ?? 0) + 1
  const entries = demoAuditEntries(now, users)

  const activity = Array.from({ length: 14 }, (_, index) => {
    const key = toDateKey(addDays(now, index - 13))
    const detail = demoDay(key, todayKey)
    return {
      key,
      vehicles: detail.day.vehicles,
      revenue: detail.day.fuelRevenue,
      changes:
        detail.day.vehicles * 2 +
        Math.round(seeded(index + 7) * 12) +
        entries.filter((entry) => entry.occurredAt.slice(0, 10) === key).length,
    }
  })

  return {
    source: 'demo',
    today: todayKey,
    users: {
      total: users.length,
      active: users.filter((user) => user.isActive).length,
      pending: users.filter((user) => !user.isActive).length,
      byRole,
    },
    activity,
    tables: {
      vehicles: 4_826,
      fuel_transactions: 5_112,
      fuel_deliveries: 64,
      fuel_categories: 3,
      employees: 9,
      shifts: 412,
      income: 238,
      expenses: 391,
      camera_events: 0,
      audit_logs: 11_874,
    },
    lastChangeAt: entries[0]?.occurredAt ?? null,
  }
}
