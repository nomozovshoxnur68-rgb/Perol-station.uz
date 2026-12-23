import { can } from '@/features/auth/permissions'
import { addDays, toDateKey } from '@/lib/dates'
import type { AppRole } from '@/types/database'
import type {
  CheckKey,
  CheckState,
  CreditEntry,
  CreditPanel,
  FaultsPanel,
  ModesPanel,
  MyWork,
  StaffTask,
  StationLive,
  TasksPanel,
} from './types'

/**
 * Namuna rejimi (npm run dev, ?demo=kassir | ega | menejer | operator | buxgalter | 1):
 * serversiz, rolga qarab bir xil "kun" ko'rinishi.
 */

const iso = (now: Date, minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString()

const FUELS = [
  {
    id: 'demo-fuel-metan',
    nameUz: 'Metan',
    nameRu: 'Метан',
    unit: 'm3',
    price: 4300,
    colorSlot: 1,
  },
  { id: 'demo-fuel-ai92', nameUz: 'AI-92', nameRu: 'АИ-92', unit: 'l', price: 10900, colorSlot: 3 },
  {
    id: 'demo-fuel-propan',
    nameUz: 'Propan',
    nameRu: 'Пропан',
    unit: 'l',
    price: 7800,
    colorSlot: 4,
  },
] as const

/** Bazadagi private.work_checks bilan bir xil: faqat ruxsati bor bo'limlar */
function demoChecks(role: AppRole): Partial<Record<CheckKey, CheckState>> {
  const all: Record<CheckKey, CheckState> = {
    opening: { done: true, count: 0, total: null, extra: null },
    closing: { done: false, count: 0, total: null, extra: null },
    sales: { done: true, count: 14, total: null, extra: null },
    pumps: { done: false, count: 5, total: 6, extra: null },
    zreport: { done: false, count: 1, total: 2, extra: null },
    tanks: { done: true, count: 3, total: 3, extra: null },
    refills: { done: false, count: 1, total: null, extra: null },
    drafts: { done: false, count: 2, total: null, extra: null },
    day_closed: { done: true, count: 0, total: null, extra: null },
    team: { done: false, count: 3, total: 5, extra: 1 },
    plan: { done: false, count: 0, total: null, extra: null },
    salary: { done: true, count: 0, total: null, extra: null },
    faults: { done: false, count: 2, total: null, extra: 1 },
    credit: { done: false, count: 1, total: null, extra: 1_850_000 },
    alerts: { done: false, count: 3, total: null, extra: 1 },
  }
  const allowed: Record<CheckKey, boolean> = {
    opening: can(role, 'cash', 'view') || can(role, 'kassa', 'view'),
    closing: can(role, 'cash', 'view') || can(role, 'kassa', 'view'),
    sales: can(role, 'vehicles', 'view') || can(role, 'kassa', 'view'),
    pumps: can(role, 'kolonka', 'view') || can(role, 'kassa', 'view'),
    zreport: can(role, 'terminal', 'view'),
    tanks: can(role, 'fuel', 'view'),
    refills: can(role, 'fuel', 'view'),
    drafts: can(role, 'finance', 'edit'),
    day_closed: can(role, 'finance', 'edit'),
    team: can(role, 'shifts', 'view'),
    plan: can(role, 'shifts', 'edit'),
    salary: can(role, 'payroll', 'view'),
    faults: can(role, 'faults', 'view'),
    credit: can(role, 'credit', 'view'),
    alerts: can(role, 'ai', 'view'),
  }
  return Object.fromEntries(
    (Object.keys(all) as CheckKey[]).filter((key) => allowed[key]).map((key) => [key, all[key]]),
  )
}

const NAMES: Record<AppRole, string> = {
  admin: 'Namuna foydalanuvchi',
  owner: 'Rustam Karimov',
  manager: 'Dilshod Yusupov',
  accountant: 'Malika Rahimova',
  cashier: 'Nodira Aliyeva',
  operator: 'Olim Tursunov',
}

function demoTasks(role: AppRole, now: Date): StaffTask[] {
  const today = toDateKey(now)
  const base = {
    note: null,
    profileId: null,
    person: null,
    weekDay: null,
    dueOn: today,
    isActive: true,
    doneBy: null,
  }
  const byRole: Partial<Record<AppRole, StaffTask[]>> = {
    cashier: [
      {
        ...base,
        id: 'demo-task-1',
        title: 'Chek lentasini almashtirish',
        role: 'cashier',
        repeat: 'day',
        urgent: false,
        doneAt: iso(now, 90),
      },
      {
        ...base,
        id: 'demo-task-2',
        title: 'Yoʻlchi MChJ ga qarz eslatmasi',
        role: 'cashier',
        repeat: 'once',
        urgent: true,
        doneAt: null,
        note: 'Telefon: +998 90 123 45 67',
      },
    ],
    operator: [
      {
        ...base,
        id: 'demo-task-3',
        title: 'Kolonka shlanglarini koʻzdan kechirish',
        role: 'operator',
        repeat: 'day',
        urgent: false,
        doneAt: null,
      },
      {
        ...base,
        id: 'demo-task-4',
        title: 'Oʻt oʻchirgichlar bosimini tekshirish',
        role: 'operator',
        repeat: 'week',
        weekDay: ((now.getDay() + 6) % 7) + 1,
        urgent: false,
        doneAt: null,
      },
    ],
    manager: [
      {
        ...base,
        id: 'demo-task-5',
        title: 'Kompressor xizmatini chaqirish',
        role: 'manager',
        repeat: 'once',
        urgent: true,
        doneAt: null,
      },
    ],
    accountant: [
      {
        ...base,
        id: 'demo-task-6',
        title: 'Bank koʻchirmasini yuklash',
        role: 'accountant',
        repeat: 'day',
        urgent: false,
        doneAt: null,
      },
    ],
  }
  return byRole[role] ?? []
}

export function demoMyWork(role: AppRole, now: Date): MyWork {
  const staff = role !== 'admin' && role !== 'owner'
  const start = new Date(now)
  start.setHours(8, 0, 0, 0)
  const end = new Date(start)
  end.setHours(20)
  return {
    day: toDateKey(now),
    employee: staff ? { id: `demo-employee-${role}`, name: NAMES[role], positionKey: role } : null,
    shift: staff
      ? {
          id: `demo-shift-${role}`,
          status: role === 'accountant' ? 'scheduled' : 'open',
          post: role === 'cashier' ? 'cashbox' : role === 'operator' ? 'pumps' : 'office',
          openedAt: role === 'accountant' ? null : start.toISOString(),
          scheduledStart: start.toISOString(),
          scheduledEnd: end.toISOString(),
          breakMinutes: 0,
          breakStartedAt: null,
        }
      : null,
    checks: demoChecks(role),
    tasks: demoTasks(role, now),
    modes: {
      pump_sales: 'manual',
      terminal: 'auto',
      shift_open: 'auto',
      shift_close: 'manual',
      day_close: 'auto',
    },
    setup:
      role === 'admin' || role === 'owner'
        ? {
            taxId: true,
            address: true,
            fuels: 3,
            noPrice: 0,
            pumps: 6,
            tanks: 3,
            employees: 9,
            unlinked: 2,
            accounts: 6,
            deliveries: 1,
            sales: 1,
          }
        : null,
  }
}

export function demoStationLive(now: Date): StationLive {
  const seen = iso(now, 2)
  return {
    fuels: FUELS.map((fuel) => ({ ...fuel })),
    pumps: [
      {
        id: 'demo-pump-1',
        name: '1-kolonka',
        fuelId: 'demo-fuel-metan',
        state: 'busy',
        pressure: 198,
        lastAt: seen,
        tankId: 'demo-tank-1',
        soldToday: 412,
      },
      {
        id: 'demo-pump-2',
        name: '2-kolonka',
        fuelId: 'demo-fuel-metan',
        state: 'ready',
        pressure: 201,
        lastAt: seen,
        tankId: 'demo-tank-1',
        soldToday: 268,
      },
      {
        id: 'demo-pump-3',
        name: '3-kolonka',
        fuelId: 'demo-fuel-metan',
        state: 'busy',
        pressure: 196,
        lastAt: seen,
        tankId: 'demo-tank-1',
        soldToday: 412,
      },
      {
        id: 'demo-pump-4',
        name: '4-kolonka',
        fuelId: 'demo-fuel-metan',
        state: 'fault',
        pressure: null,
        lastAt: iso(now, 300),
        tankId: 'demo-tank-1',
        soldToday: 0,
      },
      {
        id: 'demo-pump-5',
        name: '5-kolonka',
        fuelId: 'demo-fuel-ai92',
        state: 'ready',
        pressure: null,
        lastAt: seen,
        tankId: 'demo-tank-2',
        soldToday: 268,
      },
      {
        id: 'demo-pump-6',
        name: '6-kolonka',
        fuelId: 'demo-fuel-propan',
        state: 'manual',
        pressure: null,
        lastAt: null,
        tankId: 'demo-tank-3',
        soldToday: 150,
      },
    ],
    tanks: [
      {
        id: 'demo-tank-1',
        name: 'Gaz ballonlari',
        fuelId: 'demo-fuel-metan',
        shape: 'cascade',
        placement: 'above',
        percent: 72,
        volume: 2_880,
        capacity: 4_000,
        low: 25,
        lastAt: seen,
      },
      {
        id: 'demo-tank-2',
        name: 'AI-92 rezervuar',
        fuelId: 'demo-fuel-ai92',
        shape: 'horizontal',
        placement: 'under',
        percent: 38,
        volume: 7_600,
        capacity: 20_000,
        low: 15,
        lastAt: seen,
      },
      {
        id: 'demo-tank-3',
        name: 'Propan rezervuar',
        fuelId: 'demo-fuel-propan',
        shape: 'horizontal',
        placement: 'above',
        percent: 12,
        volume: 1_200,
        capacity: 10_000,
        low: 15,
        lastAt: iso(now, 40),
      },
    ],
  }
}

export function demoTasksPanel(now: Date): TasksPanel {
  const tasks = (['cashier', 'operator', 'manager', 'accountant'] as const).flatMap((role) =>
    demoTasks(role, now).map((task) => ({
      ...task,
      dueToday: true,
      doneWeek: task.doneAt ? 5 : 3,
    })),
  )
  return {
    today: toDateKey(now),
    tasks: [
      ...tasks,
      {
        id: 'demo-task-7',
        title: 'Hovli va kirish yoʻlini tozalash',
        note: null,
        role: null,
        profileId: null,
        person: null,
        repeat: 'day',
        weekDay: null,
        dueOn: toDateKey(addDays(now, -20)),
        urgent: false,
        isActive: true,
        doneAt: iso(now, 200),
        doneBy: NAMES.operator,
        dueToday: true,
        doneWeek: 7,
      },
    ],
    people: (['owner', 'manager', 'accountant', 'cashier', 'operator'] as const).map((role) => ({
      id: `demo-profile-${role}`,
      name: NAMES[role],
      role,
    })),
  }
}

export function demoModesPanel(role: AppRole, now: Date): ModesPanel {
  return {
    canEdit: role === 'admin' || role === 'owner',
    areas: {
      pump_sales: { mode: 'manual', since: null, lastRunAt: null, lastCount: 0 },
      terminal: {
        mode: 'auto',
        since: iso(now, 60 * 24 * 6),
        lastRunAt: iso(now, 12),
        lastCount: 1,
      },
      refills: { mode: 'manual', since: null, lastRunAt: null, lastCount: 0, auto: 1, total: 3 },
      shift_open: { mode: 'auto', since: null, lastRunAt: iso(now, 60 * 5), lastCount: 1 },
      shift_close: { mode: 'manual', since: null, lastRunAt: null, lastCount: 0 },
      day_close: { mode: 'auto', since: null, lastRunAt: iso(now, 60 * 9), lastCount: 1 },
    },
    devices: {
      pumps: { total: 6, linked: 5, live: 4, lastAt: iso(now, 2) },
      tanks: { total: 3, linked: 3, live: 2, lastAt: iso(now, 3) },
      terminals: { total: 2, linked: 1, live: 1, lastAt: iso(now, 12) },
      cameras: { total: 4, linked: 2, live: 2, lastAt: iso(now, 1) },
    },
    rules: { total: 4, auto: 2 },
    ai: { alerts: 3, lastSummary: iso(now, 60 * 10) },
  }
}

export function demoCreditPanel(now: Date): CreditPanel {
  const day = (offset: number) => toDateKey(addDays(now, offset))
  return {
    today: day(0),
    givenToday: 640_000,
    backToday: 300_000,
    fuels: FUELS.map((fuel) => ({ ...fuel })),
    clients: [
      {
        id: 'demo-credit-1',
        name: 'Yoʻlchi MChJ',
        kind: 'company',
        phone: '+998 90 123 45 67',
        taxId: '305123456',
        plates: '01 A 123 BC, 01 B 456 CD',
        creditLimit: 5_000_000,
        dueDays: 30,
        note: 'Oyning oxirida bank orqali toʻlaydi',
        isActive: true,
        taken: 6_250_000,
        paid: 2_400_000,
        balance: 3_850_000,
        overdue: 1_850_000,
        overdueSince: day(-12),
        lastAt: iso(now, 50),
      },
      {
        id: 'demo-credit-2',
        name: 'Baxtiyor Qodirov (taksi)',
        kind: 'person',
        phone: '+998 93 555 11 22',
        taxId: null,
        plates: '01 C 777 AA',
        creditLimit: 800_000,
        dueDays: 7,
        note: null,
        isActive: true,
        taken: 940_000,
        paid: 400_000,
        balance: 540_000,
        overdue: 0,
        overdueSince: null,
        lastAt: iso(now, 180),
      },
      {
        id: 'demo-credit-3',
        name: 'Sergeli Avtobaza',
        kind: 'company',
        phone: null,
        taxId: '301987654',
        plates: null,
        creditLimit: null,
        dueDays: 15,
        note: null,
        isActive: true,
        taken: 1_200_000,
        paid: 1_500_000,
        balance: -300_000,
        overdue: 0,
        overdueSince: null,
        lastAt: iso(now, 60 * 30),
      },
    ],
  }
}

export function demoCreditHistory(now: Date): CreditEntry[] {
  const base = { cancelledAt: null, cancelReason: null, note: null, plate: null }
  return [
    {
      ...base,
      id: 'demo-ce-1',
      type: 'sale',
      amount: 430_000,
      fuelId: 'demo-fuel-metan',
      quantity: 100,
      unitPrice: 4300,
      dueOn: toDateKey(addDays(now, 30)),
      method: null,
      happenedAt: iso(now, 50),
      by: NAMES.cashier,
      plate: '01 A 123 BC',
    },
    {
      ...base,
      id: 'demo-ce-2',
      type: 'payment',
      amount: 1_000_000,
      fuelId: null,
      quantity: null,
      unitPrice: null,
      dueOn: null,
      method: 'transfer',
      happenedAt: iso(now, 60 * 24 * 3),
      by: NAMES.accountant,
    },
    {
      ...base,
      id: 'demo-ce-3',
      type: 'sale',
      amount: 1_850_000,
      fuelId: 'demo-fuel-ai92',
      quantity: 169.725,
      unitPrice: 10900,
      dueOn: toDateKey(addDays(now, -12)),
      method: null,
      happenedAt: iso(now, 60 * 24 * 42),
      by: NAMES.cashier,
    },
  ]
}

export function demoFaults(now: Date): FaultsPanel {
  return {
    pumps: [1, 2, 3, 4, 5, 6].map((n) => ({ id: `demo-pump-${n}`, name: `${n}-kolonka` })),
    tanks: [
      { id: 'demo-tank-1', name: 'Gaz ballonlari' },
      { id: 'demo-tank-2', name: 'AI-92 rezervuar' },
    ],
    faults: [
      {
        id: 'demo-fault-1',
        title: 'Shlang yorilgan, gaz chiqyapti',
        note: 'Kolonka toʻxtatildi',
        equipment: 'pump',
        pumpId: 'demo-pump-4',
        pump: '4-kolonka',
        tankId: null,
        tank: null,
        priority: 'stop',
        status: 'open',
        createdAt: iso(now, 300),
        by: NAMES.operator,
        startedAt: null,
        fixedAt: null,
        fixedBy: null,
        result: null,
        cost: null,
        inExpenses: false,
      },
      {
        id: 'demo-fault-2',
        title: 'Kompressor shovqini oshgan',
        note: null,
        equipment: 'compressor',
        pumpId: null,
        pump: null,
        tankId: null,
        tank: null,
        priority: 'normal',
        status: 'work',
        createdAt: iso(now, 60 * 30),
        by: NAMES.manager,
        startedAt: iso(now, 60 * 5),
        fixedAt: null,
        fixedBy: null,
        result: null,
        cost: null,
        inExpenses: false,
      },
      {
        id: 'demo-fault-3',
        title: 'Kassadagi terminal qogʻoz chiqarmayapti',
        note: null,
        equipment: 'terminal',
        pumpId: null,
        pump: null,
        tankId: null,
        tank: null,
        priority: 'low',
        status: 'done',
        createdAt: iso(now, 60 * 50),
        by: NAMES.cashier,
        startedAt: iso(now, 60 * 49),
        fixedAt: iso(now, 60 * 47),
        fixedBy: NAMES.manager,
        result: 'Printer kallagi tozalandi',
        cost: 150_000,
        inExpenses: true,
      },
    ],
  }
}
