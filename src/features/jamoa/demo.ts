import { can } from '@/features/auth/permissions'
import { addDays, dateFromKey, monthStartKey, toDateKey } from '@/lib/dates'
import { demoRole } from '@/lib/demo'
import type { AppRole } from '@/types/database'
import { dayKeys, templateSpan } from './calc'
import type {
  Account,
  Activity,
  CameraWatch,
  Employee,
  EmployeePersonal,
  CheckSeverity,
  PayAiReport,
  PayCheck,
  PayChecks,
  PayDay,
  PayDetail,
  PayRate,
  PayRow,
  Payroll,
  Post,
  RateInput,
  Shift,
  ShiftBoard,
  ShiftReport,
  ShiftTemplate,
  Tabel,
  TabelCell,
  TabelRow,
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
  'demo-emp-1': {
    kind: 'month',
    amount: 4_500_000,
    salesPercent: 0.2,
    overtimeRate: 0,
    workDays: 15,
    startsOn: '2026-01-01',
  },
  'demo-emp-2': {
    kind: 'shift',
    amount: 180_000,
    salesPercent: 0,
    overtimeRate: 20_000,
    workDays: null,
    startsOn: '2026-01-01',
  },
  'demo-emp-3': {
    kind: 'month',
    amount: 4_000_000,
    salesPercent: 0.2,
    overtimeRate: 0,
    workDays: 15,
    startsOn: '2025-09-01',
  },
  'demo-emp-4': {
    kind: 'hour',
    amount: 14_000,
    salesPercent: 0,
    overtimeRate: 6_000,
    workDays: null,
    startsOn: '2026-10-01',
  },
  'demo-emp-5': {
    kind: 'day',
    amount: 130_000,
    salesPercent: 0,
    overtimeRate: 0,
    workDays: null,
    startsOn: '2025-01-01',
  },
}

export function demoRates(employeeId: string): PayRate[] {
  const rate = RATES[employeeId]
  return rate ? [{ ...rate, id: `${employeeId}-rate`, note: null }] : []
}

/** Bitta xodimning oydagi yopilgan smenalari va har birining puli (baza: private.pay_shift_rows) */
function demoPayDays(employeeId: string, month: string, now: Date): PayDay[] {
  const today = toDateKey(now)
  const last = toDateKey(addDays(dateFromKey(monthStartKey(dateFromKey(month), -1)), -1))
  if (month > today) return []
  const rate = RATES[employeeId] ?? null
  const paidDays = new Set<string>()
  return demoShifts(month, last < today ? last : today, now)
    .filter((shift) => shift.employeeId === employeeId && shift.state === 'done')
    .map((shift): PayDay => {
      const hours = Math.round((shift.hours ?? 0) * 100) / 100
      const planned = shift.plannedHours
      const overtime = planned === null ? 0 : Math.max(0, Math.round((hours - planned) * 100) / 100)
      // Kunlik: bir kunda ikki smena bo'lsa ham bir marta
      const firstToday = !paidDays.has(shiftDayKey(shift))
      paidDays.add(shiftDayKey(shift))
      const pay = !rate
        ? 0
        : rate.kind === 'shift' || (rate.kind === 'day' && firstToday)
          ? rate.amount
          : rate.kind === 'hour'
            ? Math.round(rate.amount * hours)
            : 0
      return {
        shiftId: shift.id,
        day: shiftDayKey(shift),
        openedAt: shift.openedAt as string,
        closedAt: shift.closedAt as string,
        scheduledStart: shift.scheduledStart,
        scheduledEnd: shift.scheduledEnd,
        breakMinutes: shift.breakMinutes,
        hours,
        planned,
        overtime,
        kind: rate?.kind ?? null,
        amount: rate?.amount ?? null,
        overtimeRate: rate?.overtimeRate || null,
        pay,
        overtimePay: Math.round(overtime * (rate?.overtimeRate ?? 0)),
        lateMinutes: shift.lateMinutes,
        earlyMinutes: shift.earlyMinutes,
        fixed: shift.fixedAt !== null,
        fixReason: shift.fixReason,
        openSource: shift.openSource,
        closeSource: shift.closeSource,
      }
    })
}

const shiftDayKey = (shift: Shift) =>
  toDateKey(new Date(shift.scheduledStart ?? shift.openedAt ?? Date.now()))

/** Oylik ruxsati yo'q rollar namunada qaysi xodim sifatida o'z oyligini ko'radi */
const DEMO_OWN: Partial<Record<AppRole, string>> = {
  cashier: 'demo-emp-1',
  operator: 'demo-emp-2',
  accountant: 'demo-emp-6',
}

export function demoPayroll(month: string, now: Date): Payroll {
  const today = toDateKey(now)
  const running = month === monthStartKey(now)
  const next = monthStartKey(dateFromKey(month), -1)
  const days = Math.round((dateFromKey(next).getTime() - dateFromKey(month).getTime()) / 86_400_000)
  const passed = running ? Number(today.slice(8)) : days
  const last = toDateKey(addDays(dateFromKey(next), -1))
  const monthShifts = month > today ? [] : demoShifts(month, last, now)
  // Oylik ruxsati yo'q rol (kassir, operator, boshqaruvchi) faqat o'zinikini ko'radi
  const role = demoRole()
  const all = can(role, 'payroll', 'view')
  const own = DEMO_OWN[role] ?? null
  const rows = demoEmployees(now)
    .filter((employee) => employee.isActive)
    .map((employee, index): PayRow => {
      const rate = RATES[employee.id] ?? null
      const list = demoPayDays(employee.id, month, now)
      const shiftPay = list.reduce((total, day) => total + day.pay, 0)
      const overtimePay = list.reduce((total, day) => total + day.overtimePay, 0)
      const monthFull = rate?.kind === 'month' ? rate.amount : 0
      const monthNow = Math.round((monthFull * passed) / days)
      const sales =
        rate && rate.salesPercent > 0
          ? demoShifts(month, today < next ? today : next, now)
              .filter((shift) => shift.employeeId === employee.id)
              .reduce((total, shift) => total + shift.salesAmount, 0)
          : 0
      const percent = Math.round((sales * (rate?.salesPercent ?? 0)) / 100)
      const ownShifts = monthShifts.filter((shift) => shift.employeeId === employee.id)
      // Oyning qolgan qismi: hozir ochiq va jadvaldagi smenalar
      const ahead = running
        ? ownShifts.filter((shift) => ['now', 'late', 'planned'].includes(shift.state))
        : []
      const planHours =
        Math.round(ahead.reduce((total, shift) => total + (shift.plannedHours ?? 0), 0) * 100) / 100
      const planPay =
        rate?.kind === 'shift' || rate?.kind === 'day'
          ? rate.amount * ahead.length
          : rate?.kind === 'hour'
            ? Math.round(rate.amount * planHours)
            : 0
      const bonus = index === 0 ? 300_000 : 0
      const fine = index === 3 ? 50_000 : 0
      // 3-xodim oyda bir kun kelmagan: oylikdan shu kunning ulushi ayiriladi
      const missedDays = index === 2 && passed > 5 ? 1 : 0
      const absence = rate?.workDays ? Math.round((rate.amount / rate.workDays) * missedDays) : 0
      const extra = shiftPay + overtimePay + percent + bonus - fine - absence
      const totalNow = monthNow + extra
      const totalFull = monthFull + extra
      const paid = running ? (index < 3 ? 1_000_000 : 0) : totalFull
      return {
        employeeId: employee.id,
        fullName: employee.fullName,
        position: employee.position,
        jobTitle: employee.jobTitle,
        isActive: true,
        mine: employee.id === (own ?? 'demo-emp-1'),
        rate,
        shifts: list.length,
        days: new Set(list.map((day) => day.day)).size,
        hours: Math.round(list.reduce((total, day) => total + day.hours, 0) * 100) / 100,
        late: list.filter((day) => day.lateMinutes !== null).length,
        missed: ownShifts.filter((shift) => shift.state === 'absent').length + missedDays,
        missedDays,
        absence,
        cars: employee.position === 'operator' ? list.length * 74 : null,
        carsSource: employee.position === 'operator' ? 'camera' : null,
        planShifts: ahead.length,
        planHours,
        planPay,
        forecast: totalFull + planPay,
        overtimeHours: Math.round(list.reduce((total, day) => total + day.overtime, 0) * 100) / 100,
        overtimePay,
        openShifts: running && CREW.some((crew) => crew.employee === index + 1) ? 1 : 0,
        monthNow,
        monthFull,
        shiftPay,
        baseNow: monthNow + shiftPay,
        baseFull: monthFull + shiftPay,
        sales,
        percent,
        bonus,
        allowance: 0,
        fine,
        totalNow,
        totalFull,
        paid,
        leftNow: totalNow - paid,
        leftFull: totalFull - paid,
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
  return {
    month,
    today,
    all,
    budget: all
      ? {
          amount: 18_000_000,
          note: null,
          by: 'Rustam Karimov',
          updatedAt: dateFromKey(month).toISOString(),
        }
      : null,
    budgetPrev: all ? 17_000_000 : null,
    rows: all ? rows : rows.filter((row) => row.employeeId === own),
  }
}

export function demoPayDetail(employeeId: string, month: string, now: Date): PayDetail {
  const employee = demoEmployees(now).find((item) => item.id === employeeId)
  const pay = demoPayroll(month, now).rows.find((row) => row.employeeId === employeeId) ?? null
  const open = demoShifts(toDateKey(addDays(now, -1)), toDateKey(now), now).filter(
    (shift) => shift.employeeId === employeeId && shift.state === 'now',
  )
  return {
    month,
    today: toDateKey(now),
    employeeId,
    fullName: employee?.fullName ?? '',
    position: employee?.position ?? 'other',
    jobTitle: employee?.jobTitle ?? null,
    hiredOn: employee?.hiredOn ?? null,
    leftOn: employee?.leftOn ?? null,
    pay,
    rates: demoRates(employeeId),
    days: demoPayDays(employeeId, month, now),
    open: open.map((shift) => ({
      id: shift.id,
      openedAt: shift.openedAt as string,
      hours: shift.hours ?? 0,
    })),
  }
}

export function demoTabel(month: string, now: Date): Tabel {
  const today = toDateKey(now)
  const next = monthStartKey(dateFromKey(month), -1)
  const last = toDateKey(addDays(dateFromKey(next), -1))
  const days = Number(last.slice(8))
  const shifts = month > today ? [] : demoShifts(month, last, now)
  const rows = demoEmployees(now)
    .filter((employee) => employee.isActive)
    .map((employee): TabelRow => {
      const cells: Record<number, TabelCell> = {}
      for (const shift of shifts.filter((item) => item.employeeId === employee.id)) {
        const day = Number(shiftDayKey(shift).slice(8))
        const state =
          shift.state === 'now'
            ? 'open'
            : shift.state === 'done'
              ? 'work'
              : shift.state === 'absent'
                ? 'absent'
                : 'plan'
        cells[day] = {
          state,
          hours: shift.hours === null ? null : Math.round(shift.hours * 100) / 100,
          planned: shift.plannedHours,
          late: shift.lateMinutes,
          early: shift.earlyMinutes,
          fixed: shift.fixedAt !== null,
          count: 1,
          shiftId: shift.id,
        }
      }
      const list = Object.values(cells)
      const worked = list.filter((cell) => cell.state === 'work' || cell.state === 'open')
      return {
        employeeId: employee.id,
        fullName: employee.fullName,
        position: employee.position,
        jobTitle: employee.jobTitle,
        isActive: true,
        mine: employee.id === 'demo-emp-1',
        cells,
        totals: {
          days: worked.length,
          hours:
            Math.round(worked.reduce((total, cell) => total + (cell.hours ?? 0), 0) * 100) / 100,
          planned: list.reduce((total, cell) => total + (cell.planned ?? 0), 0),
          late: list.filter((cell) => cell.late !== null).length,
          lateMinutes: list.reduce((total, cell) => total + (cell.late ?? 0), 0),
          early: list.filter((cell) => cell.early !== null).length,
          absent: list.filter((cell) => cell.state === 'absent').length,
          open: list.filter((cell) => cell.state === 'open').length,
        },
      }
    })
  return { month, today, days, all: true, rows }
}

export function demoChecks(month: string, now: Date): PayChecks {
  const tabel = demoTabel(month, now)
  const people = demoEmployees(now)
  const name = (id: string) => people.find((person) => person.id === id)?.fullName ?? ''
  const items: PayCheck[] = []
  const add = (item: Omit<PayCheck, 'fullName' | 'hours' | 'reason'> & Partial<PayCheck>) =>
    items.push({ hours: null, reason: null, fullName: name(item.employeeId), ...item })
  for (const row of tabel.rows) {
    const cells = Object.entries(row.cells)
    for (const [day, cell] of cells) {
      const key = `${month.slice(0, 8)}${day.padStart(2, '0')}`
      if (cell.state === 'absent') {
        add({
          employeeId: row.employeeId,
          kind: 'absent',
          severity: 'warn',
          count: 1,
          minutes: null,
          amount: null,
          shiftId: cell.shiftId,
          day: key,
        })
      }
      if (cell.fixed) {
        add({
          employeeId: row.employeeId,
          kind: 'fixed',
          severity: 'info',
          count: 1,
          minutes: null,
          amount: null,
          shiftId: cell.shiftId,
          day: key,
          reason: 'Kartani unutgan — kamera boʻyicha',
        })
      }
    }
    if (row.totals.late > 0) {
      add({
        employeeId: row.employeeId,
        kind: 'late',
        severity: 'info',
        count: row.totals.late,
        minutes: row.totals.lateMinutes,
        amount: null,
        shiftId: cells.find(([, cell]) => cell.late !== null)?.[1].shiftId ?? null,
        day: null,
      })
    }
  }
  add({
    employeeId: 'demo-emp-6',
    kind: 'no_rate',
    severity: 'warn',
    count: 1,
    minutes: null,
    amount: null,
    shiftId: null,
    day: null,
  })
  if (month <= toDateKey(now)) {
    add({
      employeeId: 'demo-emp-2',
      kind: 'camera_absent',
      severity: 'info',
      count: 1,
      minutes: 55,
      amount: null,
      shiftId: `demo-shift-2-${toDateKey(addDays(now, -2))}`,
      day: toDateKey(addDays(now, -2)),
    })
    add({
      employeeId: 'demo-emp-3',
      kind: 'sales_no_shift',
      severity: 'warn',
      count: 2,
      minutes: null,
      amount: 380_000,
      shiftId: null,
      day: toDateKey(addDays(now, -3)),
    })
  }
  const order = { critical: 0, warn: 1, info: 2 }
  items.sort(
    (a, b) => order[a.severity] - order[b.severity] || a.fullName.localeCompare(b.fullName),
  )
  const count = (severity: CheckSeverity) =>
    items.filter((item) => item.severity === severity).length
  return {
    month,
    today: toDateKey(now),
    all: true,
    employees: tabel.rows.length,
    shifts: tabel.rows.reduce((total, row) => total + Object.keys(row.cells).length, 0),
    counts: { critical: count('critical'), warn: count('warn'), info: count('info') },
    items,
  }
}

export function demoPayAi(month: string, now: Date): PayAiReport | null {
  if (month > toDateKey(now)) return null
  const people = {
    X1: { employeeId: 'demo-emp-4', fullName: 'Jasur Andozayev' },
    X2: { employeeId: 'demo-emp-3', fullName: 'Dilnoza Sinovova' },
    X3: { employeeId: 'demo-emp-2', fullName: 'Bahrom Misolov' },
  }
  return {
    id: 'demo-pay-ai',
    status: 'warn',
    model: 'gpt-6.1-terra',
    createdAt: new Date(now.getTime() - 3 * HOUR).toISOString(),
    people,
    uz: {
      title: 'Davomat yaxshi, ikki joyni tekshirish kerak',
      summary:
        'Xodimlarning koʻpchiligi rejadagi soatni toʻliq ishlagan. Bitta xodim tez-tez kechikmoqda, bittasining nomidan smenasiz paytda sotuv yozilgan.',
      people: [
        {
          code: 'X1',
          status: 'warn',
          text: 'Bu oy bir necha marta kechikib kelgan — sababini soʻrang.',
        },
        {
          code: 'X2',
          status: 'warn',
          text: 'Smena ochilmagan paytda 2 ta sotuv yozilgan: smena ochishni unutgan boʻlishi mumkin.',
        },
        {
          code: 'X3',
          status: 'ok',
          text: 'Rejadan ortiq ishlagan soatlari ustama bilan hisoblangan.',
        },
      ],
      actions: [
        'Smenasiz sotuvlar uchun kassirdan izoh soʻrang va kerak boʻlsa vaqtni tuzating.',
        'Stavkasi yoʻq xodimga stavka belgilang — aks holda oyligi hisoblanmaydi.',
      ],
    },
    ru: {
      title: 'Посещаемость хорошая, два момента стоит проверить',
      summary:
        'Большинство сотрудников отработали плановые часы полностью. Один сотрудник часто опаздывает, на другого записаны продажи вне смены.',
      people: [
        {
          code: 'X1',
          status: 'warn',
          text: 'В этом месяце несколько раз опоздал — уточните причину.',
        },
        {
          code: 'X2',
          status: 'warn',
          text: 'Две продажи записаны, когда смена не была открыта: возможно, забыл открыть смену.',
        },
        { code: 'X3', status: 'ok', text: 'Сверхплановые часы посчитаны с надбавкой.' },
      ],
      actions: [
        'Попросите кассира объяснить продажи вне смены и при необходимости исправьте время.',
        'Назначьте ставку сотруднику без ставки — иначе зарплата не считается.',
      ],
    },
  }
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
        const date = Number(day.slice(8))
        // 4-xodim har 7 kunda bir marta 35 daqiqa kechikadi; 2-xodim har 5 kunda 1,5 soat ko'p ishlaydi
        const lateBy = crew.employee === 4 && date % 7 === 3 ? 35 * MINUTE : 0
        const opened =
          time >= start && !missing ? start + (crew.employee - 2) * 3 * MINUTE + lateBy : null
        const stay = crew.employee === 2 && date % 5 === 0 ? 90 * MINUTE : 4 * MINUTE
        const closed = opened !== null && time >= end + stay ? end + stay : null
        const pause = crew.post === 'cashbox' ? 30 : crew.post === 'pumps' ? 20 : 0
        // 2-xodim hozir tanaffusda (smenaning 5-soatidan keyin)
        const onBreak =
          crew.employee === 2 && opened !== null && closed === null && time > start + 5 * HOUR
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
        const breakMinutes = closed !== null ? pause : 0
        const hours =
          opened === null
            ? null
            : Math.max(0, ((closed ?? time) - opened) / HOUR - breakMinutes / 60)
        const planned = Math.round(((end - start) / HOUR) * 100) / 100
        const fixed = crew.employee === 5 && date % 9 === 4 && closed !== null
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
          lateMinutes:
            state === 'late'
              ? Math.floor((time - start) / MINUTE)
              : lateBy > 0 && opened !== null
                ? 35
                : null,
          earlyMinutes: null,
          hours,
          plannedHours: planned,
          overtimeHours:
            closed !== null && hours !== null
              ? Math.max(0, Math.round((hours - planned) * 100) / 100)
              : null,
          breakMinutes,
          breakStartedAt: onBreak ? new Date(time - 12 * MINUTE).toISOString() : null,
          openSource:
            opened === null ? null : fixed ? 'manager' : crew.employee === 2 ? 'camera' : 'self',
          closeSource: closed === null ? null : fixed ? 'manager' : 'self',
          fixedAt: fixed ? new Date(end + HOUR).toISOString() : null,
          fixedBy: fixed ? 'Rustam Karimov' : null,
          fixReason: fixed ? 'Kartani unutgan — kamera boʻyicha' : null,
          salesCount: crew.post === 'cashbox' && hours ? Math.round(hours * 14) : 0,
          salesAmount: crew.post === 'cashbox' && hours ? Math.round(hours * 2_600) * 1000 : 0,
          incomeAmount: crew.post === 'cashbox' && hours ? Math.round(hours * 45) * 1000 : 0,
          cars: crew.employee === 2 && hours ? Math.round(hours * 7) : null,
          carsSource: crew.employee === 2 && hours ? 'camera' : null,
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
