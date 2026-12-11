import type { AppRole } from '@/types/database'
import type { CheckState, Duty, DutyPhase, MyWork } from './types'

/**
 * Har bir rolning kunlik ishlari — kun boshida, kun davomida va kun oxirida.
 * Bajarilganini baza o'zi tekshiradi (my_work → checks): masalan, kassir kassani ochgani
 * cash_records dagi "opening" yozuvidan ko'rinadi. Avtomatik rejimdagi ish "o'zi bajariladi".
 * Matnlar: work.duty.<key> (uz/ru).
 */
export const ROLE_DUTIES: Record<AppRole, readonly Duty[]> = {
  cashier: [
    { key: 'shiftStart', phase: 'start' },
    { key: 'opening', phase: 'start', check: 'opening', to: 'kassa' },
    { key: 'pumps', phase: 'start', check: 'pumps', to: 'kolonka' },
    { key: 'sales', phase: 'day', check: 'sales', to: 'kassa', auto: 'pump_sales' },
    { key: 'credit', phase: 'day', to: 'nasiya' },
    { key: 'terminal', phase: 'day', to: 'terminal', auto: 'terminal' },
    { key: 'zreport', phase: 'end', check: 'zreport', to: 'terminal' },
    { key: 'closing', phase: 'end', check: 'closing', to: 'kassa' },
    { key: 'shiftEnd', phase: 'end', auto: 'shift_close' },
  ],
  operator: [
    { key: 'shiftStart', phase: 'start' },
    { key: 'pumpsCheck', phase: 'start', check: 'pumps', to: 'kolonka' },
    { key: 'tanks', phase: 'start', check: 'tanks', to: 'rezervuar' },
    { key: 'refills', phase: 'day', check: 'refills', to: 'qabul' },
    { key: 'faultsReport', phase: 'day', check: 'faults', to: 'nosozlik' },
    { key: 'yard', phase: 'day' },
    { key: 'shiftEnd', phase: 'end', auto: 'shift_close' },
  ],
  owner: [
    { key: 'alerts', phase: 'start', check: 'alerts', to: 'ai' },
    { key: 'dayClosed', phase: 'start', check: 'day_closed', to: 'kunlik', auto: 'day_close' },
    { key: 'team', phase: 'day', check: 'team', to: 'shifts' },
    { key: 'drafts', phase: 'day', check: 'drafts', to: 'kunlik' },
    { key: 'creditOverdue', phase: 'day', check: 'credit', to: 'nasiya' },
    { key: 'faultsFix', phase: 'day', check: 'faults', to: 'nosozlik' },
    { key: 'plan', phase: 'end', check: 'plan', to: 'shifts' },
    { key: 'salary', phase: 'end', check: 'salary', to: 'employees' },
  ],
  manager: [
    { key: 'shiftStart', phase: 'start' },
    { key: 'team', phase: 'start', check: 'team', to: 'shifts' },
    { key: 'tanks', phase: 'start', check: 'tanks', to: 'rezervuar' },
    { key: 'refills', phase: 'day', check: 'refills', to: 'qabul' },
    { key: 'salesWatch', phase: 'day', check: 'sales', to: 'sotuv', auto: 'pump_sales' },
    { key: 'faultsFix', phase: 'day', check: 'faults', to: 'nosozlik' },
    { key: 'creditOverdue', phase: 'day', check: 'credit', to: 'nasiya' },
    { key: 'plan', phase: 'end', check: 'plan', to: 'shifts' },
    { key: 'shiftEnd', phase: 'end', auto: 'shift_close' },
  ],
  accountant: [
    { key: 'dayClosed', phase: 'start', check: 'day_closed', to: 'kunlik', auto: 'day_close' },
    { key: 'drafts', phase: 'day', check: 'drafts', to: 'kunlik' },
    { key: 'cashCheck', phase: 'day', check: 'closing', to: 'cash' },
    { key: 'creditOverdue', phase: 'day', check: 'credit', to: 'nasiya' },
    { key: 'salary', phase: 'end', check: 'salary', to: 'employees' },
  ],
  admin: [
    { key: 'alerts', phase: 'start', check: 'alerts', to: 'ai' },
    { key: 'dayClosed', phase: 'start', check: 'day_closed', to: 'kunlik', auto: 'day_close' },
    { key: 'faultsFix', phase: 'day', check: 'faults', to: 'nosozlik' },
    { key: 'creditOverdue', phase: 'day', check: 'credit', to: 'nasiya' },
    { key: 'team', phase: 'day', check: 'team', to: 'shifts' },
  ],
}

export const PHASES: readonly DutyPhase[] = ['start', 'day', 'end']

export type DutyStatus = 'done' | 'todo' | 'auto' | 'info'

export interface DutyView extends Duty {
  status: DutyStatus
  state: CheckState | null
}

/**
 * Rolning bugungi ro'yxati. Tekshiruvi bazadan kelmagan (ruxsati yo'q) ish chiqmaydi,
 * tekshiruvsiz ish (masalan, hovli tozaligi) — eslatma sifatida.
 * Smena ishlari — faqat xodim kartasi akkauntga bog'langan bo'lsa.
 */
export function dutiesFor(role: AppRole, work: MyWork): DutyView[] {
  return ROLE_DUTIES[role].flatMap((duty): DutyView[] => {
    if (duty.key === 'shiftStart' || duty.key === 'shiftEnd') {
      if (!work.employee) return []
      const open = work.shift?.status === 'open'
      if (duty.key === 'shiftStart')
        return [{ ...duty, status: open ? 'done' : 'todo', state: null }]
      return [
        {
          ...duty,
          status: open ? (work.modes.shift_close === 'auto' ? 'auto' : 'todo') : 'info',
          state: null,
        },
      ]
    }
    const state = duty.check ? (work.checks[duty.check] ?? null) : null
    if (duty.check && !state) return []
    const auto = duty.auto ? work.modes[duty.auto] === 'auto' : false
    const status: DutyStatus = state?.done ? 'done' : auto ? 'auto' : state ? 'todo' : 'info'
    return [{ ...duty, status, state }]
  })
}

/** Nechta ish bajarildi (avtomatik bajariladiganlari ham hisobga kiradi) */
export function dutyProgress(duties: readonly DutyView[]): { done: number; total: number } {
  const counted = duties.filter((duty) => duty.status !== 'info')
  return {
    done: counted.filter((duty) => duty.status === 'done' || duty.status === 'auto').length,
    total: counted.length,
  }
}
