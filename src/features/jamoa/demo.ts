import { addDays, dateFromKey, monthStartKey, toDateKey } from '@/lib/dates'
import { dayKeys, templateSpan } from './calc'
import type {
  Account,
  Activity,
  CameraWatch,
  Employee,
  EmployeePersonal,
  PayRate,
  PayRow,
  Payroll,
  Post,
  RateInput,
  Shift,
  ShiftBoard,
  ShiftReport,
  ShiftTemplate,
  WorkLog,
} from './types'

/** Namuna rejimi (?demo=1, faqat dev): olti xodim, ikki smena, bitta kuzatuvchi kamera. Ismlar o'ylab topilgan. */

const HOUR = 3_600_000
const MINUTE = 60_000

export const DEMO_ACCOUNTS: Account[] = [
  { id: 'demo-account-1', name: 'Namuna Kassir', email: 'kassir@example.uz' },
  { id: 'demo-account-2', name: 'Namuna Menejer', email: 'menejer@example.uz' },
]

const PERSONAL: EmployeePersonal = {
  birthDate: null,
  docType: 'id_card',
  docNumber: null,
  docIssuedOn: null,
  docExpiresOn: null,
  docIssuedBy: null,
  pinfl: null,
  address: null,
  emergencyName: null,
  emergencyPhone: null,
}

const person = (
  id: number,
  fullName: string,
  values: Partial<Omit<Employee, 'personal'>>,
  personal: Partial<EmployeePersonal> | null,
): Employee => ({
  id: `demo-emp-${id}`,
  fullName,
  position: 'operator',
  jobTitle: null,
  phone: null,
  profileId: null,
  hiredOn: null,
  leftOn: null,
  cameraNoticeOn: null,
  isActive: true,
  notes: null,
  ...values,
  personal: personal && { ...PERSONAL, ...personal },
})

export function demoEmployees(now: Date): Employee[] {
  const inDays = (days: number) => toDateKey(addDays(now, days))
  return [
    person(
      1,
      'Akmal Namunov',
      {
        position: 'cashier',
        phone: '+998 90 000 00 01',
        profileId: 'demo-account-1',
        hiredOn: '2023-03-01',
        cameraNoticeOn: '2026-11-20',
      },
      {
        // Tug'ilgan kuni yaqin
        birthDate: `1994${inDays(3).slice(4)}`,
        docNumber: 'AD0000001',
        docIssuedOn: '2022-05-10',
        docExpiresOn: '2032-05-09',
        docIssuedBy: 'Namuna tumani IIB',
        address: 'Namuna koʻchasi, 1-uy',
        emergencyName: 'Akasi',
        emergencyPhone: '+998 90 000 00 11',
      },
    ),
    person(
      2,
      'Bahrom Misolov',
      {
        position: 'operator',
        phone: '+998 90 000 00 02',
        hiredOn: '2024-06-15',
        cameraNoticeOn: '2026-11-20',
      },
      {
        birthDate: '1999-02-11',
        docNumber: 'AD0000002',
        docIssuedOn: '2017-01-10',
        docExpiresOn: inDays(12),
      },
    ),
    person(
      3,
      'Dilnoza Sinovova',
      { position: 'cashier', phone: '+998 90 000 00 03', hiredOn: '2025-09-01' },
      { birthDate: '2001-07-24', docType: 'passport', docNumber: 'AB0000003' },
    ),
    person(
      4,
      'Jasur Andozayev',
      {
        position: 'operator',
        phone: '+998 90 000 00 04',
        hiredOn: inDays(-40),
        cameraNoticeOn: inDays(-40),
      },
      null,
    ),
    person(
      5,
      'Karim Qorovulov',
      {
        position: 'security',
        jobTitle: 'Tungi qorovul',
        phone: '+998 90 000 00 05',
        hiredOn: '2021-01-12',
      },
      { birthDate: '1972-04-02', docNumber: 'AD0000005', docExpiresOn: '2030-01-01' },
    ),
    person(
      6,
      'Nodira Hisobova',
      { position: 'accountant', phone: '+998 90 000 00 06', hiredOn: '2022-10-03' },
      { birthDate: '1988-12-30', docNumber: 'AD0000006', docExpiresOn: '2031-06-15' },
    ),
    person(
      7,
      'Sardor Eskiyev',
      { position: 'operator', hiredOn: '2023-01-10', leftOn: '2026-08-31', isActive: false },
      null,
    ),
  ]
}

/** Rasm o'rnida oddiy chizma: haqiqiy odamning surati ishlatilmaydi */
export function demoPhotos(): Record<string, string> {
  const face = (background: string, shirt: string) =>
    `data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" fill="${background}"/><circle cx="40" cy="31" r="15" fill="#f1c9a5"/><path d="M25 29a15 15 0 0 1 30 0c-5-5-10-7-15-7s-10 2-15 7z" fill="#3b2a20"/><path d="M12 80c2-20 14-28 28-28s26 8 28 28z" fill="${shirt}"/></svg>`,
    )}`
  return {
    'demo-emp-1': face('#dbeafe', '#338ced'),
    'demo-emp-2': face('#ffedd5', '#e76624'),
    'demo-emp-5': face('#e2e8f0', '#334155'),
  }
}

const RATES: Record<string, Omit<RateInput, 'note'>> = {
  'demo-emp-1': { kind: 'month', amount: 4_500_000, salesPercent: 0.2, startsOn: '2026-01-01' },
  'demo-emp-2': { kind: 'shift', amount: 180_000, salesPercent: 0, startsOn: '2026-01-01' },
  'demo-emp-3': { kind: 'month', amount: 4_000_000, salesPercent: 0.2, startsOn: '2025-09-01' },
  'demo-emp-4': { kind: 'shift', amount: 150_000, salesPercent: 0, startsOn: '2026-10-01' },
  'demo-emp-5': { kind: 'month', amount: 2_800_000, salesPercent: 0, startsOn: '2025-01-01' },
}

export function demoRates(employeeId: string): PayRate[] {
  const rate = RATES[employeeId]
  return rate ? [{ ...rate, id: `${employeeId}-rate`, note: null }] : []
}

export function demoPayroll(month: string, now: Date): Payroll {
  const today = toDateKey(now)
  const running = month === monthStartKey(now)
  const next = monthStartKey(dateFromKey(month), -1)
  const days = Math.round((dateFromKey(next).getTime() - dateFromKey(month).getTime()) / 86_400_000)
  const passed = running ? Number(today.slice(8)) : days
  const rows = demoEmployees(now)
    .filter((employee) => employee.isActive)
    .map((employee, index): PayRow => {
      const rate = RATES[employee.id] ?? null
      const shifts = rate ? Math.round(passed / 2) : 0
      const full = Math.round(days / 2)
      const baseFull = rate ? (rate.kind === 'month' ? rate.amount : rate.amount * full) : 0
      const baseNow = rate
        ? rate.kind === 'month'
          ? Math.round((rate.amount * passed) / days / 1000) * 1000
          : rate.amount * shifts
        : 0
      const sales = rate && rate.salesPercent > 0 ? shifts * 31_400_000 : 0
      const percent = Math.round((sales * (rate?.salesPercent ?? 0)) / 100)
      const bonus = index === 0 ? 300_000 : 0
      const fine = index === 3 ? 50_000 : 0
      const extra = percent + bonus - fine
      const paid = running ? (index < 3 ? 1_000_000 : 0) : baseFull + extra
      return {
        employeeId: employee.id,
        fullName: employee.fullName,
        position: employee.position,
        jobTitle: employee.jobTitle,
        isActive: true,
        mine: false,
        rate,
        shifts,
        hours: shifts * 12,
        late: index === 3 ? 2 : 0,
        baseNow,
        baseFull,
        sales,
        percent,
        bonus,
        allowance: 0,
        fine,
        totalNow: baseNow + extra,
        totalFull: baseFull + extra,
        paid,
        leftNow: baseNow + extra - paid,
        leftFull: baseFull + extra - paid,
        items: [
          ...(bonus
            ? [
                {
                  id: 'demo-item-1',
                  kind: 'bonus' as const,
                  amount: bonus,
                  note: 'Oy boshidagi eng yaxshi savdo',
                  createdAt: now.toISOString(),
                },
              ]
            : []),
          ...(fine
            ? [
                {
                  id: 'demo-item-2',
                  kind: 'fine' as const,
                  amount: fine,
                  note: 'Kassadagi kamomad',
                  createdAt: now.toISOString(),
                },
              ]
            : []),
        ],
        payments:
          paid > 0
            ? [
                {
                  id: `demo-pay-${index}`,
                  amount: paid,
                  method: 'cash' as const,
                  at: dateFromKey(running ? month : next).toISOString(),
                  note: running ? 'Avans' : 'Oylik',
                },
              ]
            : [],
      }
    })
  return { month, today, all: true, rows }
}

// ── Smenalar ────────────────────────────────────────────────────────────────

const DAY_TEMPLATE: ShiftTemplate = {
  id: 'demo-template-day',
  name: 'Kunduzgi',
  startsAt: '08:00',
  endsAt: '20:00',
  colorSlot: 4,
  sortOrder: 1,
  isActive: true,
}
const NIGHT_TEMPLATE: ShiftTemplate = {
  id: 'demo-template-night',
  name: 'Tungi',
  startsAt: '20:00',
  endsAt: '08:00',
  colorSlot: 7,
  sortOrder: 2,
  isActive: true,
}

const CREW: { employee: number; template: ShiftTemplate; post: Post; even: boolean | null }[] = [
  { employee: 1, template: DAY_TEMPLATE, post: 'cashbox', even: true },
  { employee: 2, template: DAY_TEMPLATE, post: 'pumps', even: true },
  { employee: 3, template: DAY_TEMPLATE, post: 'cashbox', even: false },
  { employee: 4, template: DAY_TEMPLATE, post: 'pumps', even: null },
  { employee: 5, template: NIGHT_TEMPLATE, post: 'gate', even: null },
]

function demoShifts(from: string, to: string, now: Date): Shift[] {
  const people = demoEmployees(now)
  const today = toDateKey(now)
  const count =
    Math.round((dateFromKey(to).getTime() - dateFromKey(from).getTime()) / 86_400_000) + 1
  const parity = (day: string) => Math.floor(dateFromKey(day).getTime() / 86_400_000) % 2
  return dayKeys(from, count).flatMap((day) =>
    CREW.filter((crew) => crew.even === null || (parity(day) === parity(today)) === crew.even).map(
      (crew): Shift => {
        const employee = people[crew.employee - 1] as Employee
        const span = templateSpan(day, crew.template)
        const start = new Date(span.start).getTime()
        const end = new Date(span.end).getTime()
        const time = now.getTime()
        // 4-xodim bugun hali kelmagan, qolganlari vaqtida kelgan
        const missing = crew.employee === 4 && day === today
        const opened = time >= start && !missing ? start + (crew.employee - 2) * 3 * MINUTE : null
        const closed = opened !== null && time >= end ? end + 4 * MINUTE : null
        const state =
          opened !== null
            ? closed !== null
              ? 'done'
              : 'now'
            : time >= end
              ? 'absent'
              : time > start + 15 * MINUTE
                ? 'late'
                : 'planned'
        const hours = opened === null ? null : ((closed ?? time) - opened) / HOUR
        return {
          id: `demo-shift-${crew.employee}-${day}`,
          employeeId: employee.id,
          employee: employee.fullName,
          position: employee.position,
          jobTitle: employee.jobTitle,
          mine: crew.employee === 1,
          post: crew.post,
          templateId: crew.template.id,
          scheduledStart: span.start,
          scheduledEnd: span.end,
          openedAt: opened === null ? null : new Date(opened).toISOString(),
          closedAt: closed === null ? null : new Date(closed).toISOString(),
          notes: null,
          state,
          lateMinutes: state === 'late' ? Math.floor((time - start) / MINUTE) : null,
          earlyMinutes: null,
          hours,
          salesCount: crew.post === 'cashbox' && hours ? Math.round(hours * 14) : 0,
          salesAmount: crew.post === 'cashbox' && hours ? Math.round(hours * 2_600) * 1000 : 0,
          incomeAmount: crew.post === 'cashbox' && hours ? Math.round(hours * 45) * 1000 : 0,
          work:
            crew.employee === 2 && hours
              ? [
                  { activity: 'serving', minutes: Math.round(hours * 38) },
                  { activity: 'waiting', minutes: Math.round(hours * 12) },
                ]
              : null,
          hasReport: crew.employee === 2 && closed !== null,
        }
      },
    ),
  )
}

export function demoBoard(from: string, to: string, now: Date): ShiftBoard {
  const shifts = demoShifts(from, to, now)
  return {
    me: {
      id: 'demo-emp-1',
      fullName: 'Akmal Namunov',
      position: 'cashier',
      cameraNoticeOn: '2026-11-20',
      openShift:
        shifts.find((shift) => shift.employeeId === 'demo-emp-1' && shift.state === 'now')?.id ??
        null,
    },
    shifts,
    templates: [DAY_TEMPLATE, NIGHT_TEMPLATE],
    cameras: [
      {
        id: 'demo-camera-1',
        name: 'Kolonkalar kamerasi',
        post: 'pumps',
        every: 5,
        connected: true,
        lastSeenAt: new Date(now.getTime() - 2 * MINUTE).toISOString(),
        lastWorkAt: new Date(now.getTime() - 4 * MINUTE).toISOString(),
      },
      {
        id: 'demo-camera-2',
        name: 'Kassa kamerasi',
        post: 'cashbox',
        every: 10,
        connected: false,
        lastSeenAt: null,
        lastWorkAt: null,
      },
    ],
  }
}

export const DEMO_WATCH: CameraWatch[] = [
  { id: 'demo-camera-1', name: 'Kolonkalar kamerasi', post: 'pumps', every: 5, isActive: true },
  { id: 'demo-camera-2', name: 'Kassa kamerasi', post: 'cashbox', every: 10, isActive: true },
  { id: 'demo-camera-3', name: 'Kirish darvozasi', post: null, every: 5, isActive: true },
]

const SCRIPT: { activity: Activity; minutes: number; uz: string; ru: string }[] = [
  {
    activity: 'serving',
    minutes: 55,
    uz: 'Mashinalarga yoqilgʻi quymoqda',
    ru: 'Заправляет машины',
  },
  {
    activity: 'cleaning',
    minutes: 20,
    uz: 'Kolonka atrofini supurmoqda',
    ru: 'Подметает у колонок',
  },
  {
    activity: 'waiting',
    minutes: 15,
    uz: 'Mijoz yoʻq, joyida turibdi',
    ru: 'Клиентов нет, стоит на месте',
  },
  {
    activity: 'serving',
    minutes: 70,
    uz: 'Navbatdagi mashinalarga xizmat koʻrsatmoqda',
    ru: 'Обслуживает очередь машин',
  },
  {
    activity: 'absent',
    minutes: 10,
    uz: 'Kolonkalar yonida xodim koʻrinmadi',
    ru: 'У колонок сотрудника не видно',
  },
]

export function demoWorkLogs(
  filter: { shiftId: string } | { start: string; end: string },
  now: Date,
): WorkLog[] {
  const today = toDateKey(now)
  const day = 'shiftId' in filter ? filter.shiftId.slice(-10) : toDateKey(new Date(filter.start))
  const shift = demoShifts(day, day, now).find((item) =>
    'shiftId' in filter ? item.id === filter.shiftId : item.post === 'pumps' && item.openedAt,
  )
  if (!shift?.openedAt || shift.post !== 'pumps' || day > today) return []
  const end = shift.closedAt ? new Date(shift.closedAt).getTime() : now.getTime()
  const logs: WorkLog[] = []
  let at = new Date(shift.openedAt).getTime()
  for (let index = 0; at < end && index < 40; index += 1) {
    const step = SCRIPT[index % SCRIPT.length] as (typeof SCRIPT)[number]
    const finish = Math.min(end, at + step.minutes * MINUTE)
    logs.push({
      id: `${shift.id}-log-${index}`,
      shiftId: shift.id,
      cameraId: 'demo-camera-1',
      cameraName: 'Kolonkalar kamerasi',
      post: 'pumps',
      source: 'camera',
      activity: step.activity,
      people: step.activity === 'absent' ? 0 : 1,
      confidence: 86,
      startedAt: new Date(at).toISOString(),
      endedAt: new Date(finish).toISOString(),
      frames: Math.max(1, Math.round((finish - at) / (5 * MINUTE))),
      note: { uz: step.uz, ru: step.ru },
    })
    at = finish
  }
  return logs.reverse()
}

export function demoShiftReport(shiftId: string, now: Date): ShiftReport | null {
  const shift = demoShifts(shiftId.slice(-10), shiftId.slice(-10), now).find(
    (item) => item.id === shiftId,
  )
  if (!shift?.hasReport || !shift.closedAt) return null
  return {
    uz: {
      title: 'Smena tinch oʻtdi',
      summary: 'Xodim vaqtida kelgan va smenaning katta qismida mashinalarga xizmat koʻrsatgan.',
      done: ['Mashinalarga yoqilgʻi quydi', 'Kolonka atrofini bir necha marta supurdi'],
      attention: ['Bir necha marta 10 daqiqadan joyida koʻrinmagan — sababini soʻrab koʻring'],
    },
    ru: {
      title: 'Смена прошла спокойно',
      summary: 'Сотрудник пришёл вовремя и большую часть смены обслуживал машины.',
      done: ['Заправлял машины', 'Несколько раз подмёл у колонок'],
      attention: ['Несколько раз по 10 минут его не было видно — уточните причину'],
    },
    createdAt: shift.closedAt,
  }
}
