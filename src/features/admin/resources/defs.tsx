import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  Camera,
  Car,
  Cctv,
  Contact,
  Fuel,
  Gauge,
  Tags,
  Truck,
  Wallet,
} from 'lucide-react'
import { recordStockCount } from '@/features/fuel/api'
import { createVehicleSale } from '@/features/network/sales'
import {
  deleteVehicle,
  listVehicleSales,
  PAYMENT_METHODS,
  saveVehicleSale,
  VEHICLE_TYPES,
} from '@/features/vehicles/api'
import { getTashkentDayRange, getTashkentLastDaysRange, getTashkentMonthRange } from '@/lib/dates'
import { formatPlate, type FuelUnit } from '@/lib/format'
import { normalizePlate, roundTo, validatePlate } from '@/lib/validation'
import type {
  FuelKindEnum,
  FuelUnitEnum,
  PaymentMethodEnum,
  VehicleTypeEnum,
} from '@/types/database'
import { initial } from '../toast'
import { tableApi } from './api'
import { formToPayload, fromInput, nowInput, rowToForm } from './form'
import { DeliveryForm } from './forms/DeliveryForm'
import { FuelTypeForm } from './forms/FuelTypeForm'
import { SaleForm } from './forms/SaleForm'
import type { ResourceCtx } from './ResourcePage'
import {
  CAMERA_EVENT_TYPES,
  CAMERA_STATUSES,
  CASH_TYPES,
  SHIFT_STATUSES,
  type CameraEventRow,
  type CashRow,
  type CategoryRow,
  type DeliveryRow,
  type EmployeeRow,
  type ExpenseRow,
  type FinanceType,
  type FuelTypeRow,
  type IncomeRow,
  type SaleRow,
  type ShiftRow,
  type StockCountRow,
} from './rows'
import type { FieldDef, FormValues, ResourceDef, SelectOption } from './types'

/*
 * Admin paneldagi har bir "yozuvlar" bo'limining tavsifi.
 * Ustun va maydon nomlari bazadagi ustunlar bilan bir xil (oddiy jadvallar uchun).
 */

const FUEL_KINDS: readonly FuelKindEnum[] = ['methane', 'propane', 'petrol', 'diesel']
const FUEL_UNITS: readonly FuelUnitEnum[] = ['m3', 'l', 'kg']

/* ───────── umumiy yordamchilar ───────── */
function merge<R>(previous: R | null, payload: Record<string, unknown>, id: string): R {
  return { ...(previous ?? {}), ...payload, id } as R
}

function inTodayOrMonth(iso: string | null | undefined, range: 'day' | 'month'): boolean {
  if (!iso) return false
  const time = new Date(iso).getTime()
  const span = range === 'day' ? getTashkentDayRange() : getTashkentMonthRange()
  return time >= new Date(span.start).getTime() && time < new Date(span.end).getTime()
}

function sum<R>(rows: readonly R[], pick: (row: R) => number): number {
  return rows.reduce((total, row) => total + pick(row), 0)
}

function paymentOptions(ctx: ResourceCtx): SelectOption[] {
  return PAYMENT_METHODS.map((value) => ({ value, label: ctx.t(`paymentMethods.${value}`) }))
}

/** Faol xodimlar (+ yozuvdagi hozirgi xodim, u faol bo'lmasa ham) */
function employeeOptions(ctx: ResourceCtx): SelectOption[] {
  return ctx.lookups.employees.map((employee) => ({
    value: employee.id,
    label: employee.is_active
      ? employee.full_name
      : `${employee.full_name} (${ctx.t('admin.crud.inactive')})`,
  }))
}

function fuelOptions(ctx: ResourceCtx): SelectOption[] {
  return ctx.lookups.fuels.map((fuel) => ({
    value: fuel.id,
    label: `${ctx.language === 'ru' ? fuel.name_ru : fuel.name_uz}${fuel.is_active ? '' : ` (${ctx.t('admin.crud.inactive')})`}`,
  }))
}

function categoryOptions(ctx: ResourceCtx, type: FinanceType): SelectOption[] {
  return ctx.lookups.categories
    .filter((category) => category.type === type)
    .map((category) => ({
      value: category.id,
      label: ctx.language === 'ru' ? category.name_ru : category.name_uz,
    }))
}

function activeBadge(ctx: ResourceCtx, active: boolean) {
  return (
    <span className={active ? 'badge badge-ok' : 'badge'}>
      {active ? ctx.t('admin.crud.active') : ctx.t('admin.crud.inactive')}
    </span>
  )
}

function unitOf(ctx: ResourceCtx, fuelId: unknown): FuelUnit | null {
  return ctx.names.fuelItem(fuelId)?.unit ?? null
}

/** fromCamera — raqamni kamera ko'rib avtomatik qo'ygan (sotuvda yozilmagan edi) */
function plateBadge(plate: string | null, fromCamera?: { title: string }) {
  return plate ? (
    <span
      className="badge"
      style={{ fontFamily: 'ui-monospace, monospace', letterSpacing: '0.04em' }}
      title={fromCamera?.title}
    >
      {fromCamera ? (
        <Camera size={12} aria-label={fromCamera.title} style={{ marginRight: 4 }} />
      ) : null}
      {formatPlate(plate)}
    </span>
  ) : (
    <span className="muted">—</span>
  )
}

function notesField(ctx: ResourceCtx, name = 'notes', maxLength = 1000): FieldDef {
  return { name, label: ctx.t('admin.f.notes'), type: 'textarea', maxLength }
}

function employeeField(ctx: ResourceCtx, required = false): FieldDef {
  return {
    name: 'employee_id',
    label: ctx.t('admin.f.employee'),
    type: 'select',
    required,
    options: employeeOptions(ctx),
    placeholder: required ? undefined : ctx.t('admin.crud.none'),
  }
}

/* ───────── Xodimlar ───────── */
export function employeesDef(ctx: ResourceCtx): ResourceDef<EmployeeRow> {
  const { t } = ctx
  const fields: FieldDef[] = [
    {
      name: 'full_name',
      label: t('admin.f.fullName'),
      type: 'text',
      required: true,
      maxLength: 120,
    },
    { name: 'job_title', label: t('admin.f.jobTitle'), type: 'text', maxLength: 80 },
    {
      name: 'phone',
      label: t('admin.f.phone'),
      type: 'text',
      maxLength: 30,
      placeholder: '+998 90 123 45 67',
    },
    { name: 'hired_on', label: t('admin.f.hiredOn'), type: 'date' },
    {
      name: 'profile_id',
      label: t('admin.f.account'),
      type: 'select',
      options: ctx.lookups.stationUsers.map((user) => ({
        value: user.id,
        label: user.email ? `${user.full_name} · ${user.email}` : user.full_name,
      })),
      placeholder: t('admin.crud.none'),
      hint: t('admin.f.accountHint'),
    },
    { name: 'is_active', label: t('admin.f.activeEmployee'), type: 'switch' },
    notesField(ctx),
  ]
  return {
    key: 'employees',
    icon: Contact,
    color: 'var(--c1)',
    title: t('admin.res.employees.title'),
    subtitle: t('admin.res.employees.sub'),
    addLabel: t('admin.res.employees.add'),
    newTitle: t('admin.res.employees.new'),
    editTitle: t('admin.res.employees.edit'),
    emptyText: t('admin.res.employees.empty'),
    fields,
    columns: [
      {
        key: 'name',
        label: t('admin.f.employee'),
        render: (row) => (
          <div className="cell-user">
            <div className="avatar">{initial(row.full_name)}</div>
            <div>
              <strong>{row.full_name}</strong>
              <span>{row.job_title ?? '—'}</span>
            </div>
          </div>
        ),
      },
      { key: 'phone', label: t('admin.f.phone'), render: (row) => row.phone ?? '—', nowrap: true },
      {
        key: 'account',
        label: t('admin.f.account'),
        render: (row) => ctx.names.user(row.profile_id),
      },
      {
        key: 'hired',
        label: t('admin.f.hiredOn'),
        render: (row) => row.hired_on ?? '—',
        nowrap: true,
      },
      {
        key: 'status',
        label: t('admin.f.status'),
        render: (row) => activeBadge(ctx, row.is_active),
      },
    ],
    tabs: [
      { value: 'all', label: t('common.all'), test: () => true },
      { value: 'active', label: t('admin.crud.active'), test: (row) => row.is_active },
      { value: 'inactive', label: t('admin.crud.inactive'), test: (row) => !row.is_active },
    ],
    stats: (rows) => [
      { label: t('admin.res.employees.statTotal'), value: rows.length },
      { label: t('admin.crud.active'), value: rows.filter((row) => row.is_active).length },
      {
        label: t('admin.res.employees.statLinked'),
        value: rows.filter((row) => row.profile_id).length,
        sub: t('admin.res.employees.statLinkedSub'),
      },
      { label: t('admin.crud.inactive'), value: rows.filter((row) => !row.is_active).length },
    ],
    searchText: (row) => `${row.full_name} ${row.job_title ?? ''} ${row.phone ?? ''}`,
    toForm: (row) => rowToForm(fields, row, { is_active: true }),
    toPayload: (values) => formToPayload(fields, values),
    fromPayload: (payload, previous, id) => merge(previous, payload, id),
    rowName: (row) => row.full_name,
    isInactive: (row) => !row.is_active,
    api: tableApi<EmployeeRow>('employees', {
      columns: 'id, profile_id, full_name, job_title, phone, hired_on, is_active, notes',
      order: 'full_name',
      ascending: true,
    }),
    demo: () => import('./demo').then((module) => module.demoEmployees()),
    csv: (row) => ({
      [t('admin.f.fullName')]: row.full_name,
      [t('admin.f.jobTitle')]: row.job_title ?? '',
      [t('admin.f.phone')]: row.phone ?? '',
      [t('admin.f.hiredOn')]: row.hired_on ?? '',
      [t('admin.f.status')]: row.is_active ? t('admin.crud.active') : t('admin.crud.inactive'),
    }),
  }
}

/* ───────── Smenalar ───────── */
const SHIFT_TONE: Record<ShiftRow['status'], string> = {
  scheduled: 'badge badge-info',
  open: 'badge badge-ok',
  closed: 'badge',
  cancelled: 'badge badge-bad',
}

export function shiftsDef(ctx: ResourceCtx): ResourceDef<ShiftRow> {
  const { t } = ctx
  const status = (values: FormValues) => values.status
  const fields: FieldDef[] = [
    employeeField(ctx, true),
    {
      name: 'status',
      label: t('admin.f.status'),
      type: 'select',
      required: true,
      options: SHIFT_STATUSES.map((value) => ({ value, label: t(`admin.enums.shift.${value}`) })),
    },
    { name: 'scheduled_start', label: t('admin.f.scheduledStart'), type: 'datetime' },
    { name: 'scheduled_end', label: t('admin.f.scheduledEnd'), type: 'datetime' },
    {
      name: 'opened_at',
      label: t('admin.f.openedAt'),
      type: 'datetime',
      visible: (values) => status(values) === 'open' || status(values) === 'closed',
    },
    {
      name: 'closed_at',
      label: t('admin.f.closedAt'),
      type: 'datetime',
      visible: (values) => status(values) === 'closed',
    },
    notesField(ctx),
  ]
  const time = (iso: string | null) => ctx.when(iso)
  return {
    key: 'shifts',
    icon: CalendarClock,
    color: 'var(--c2)',
    title: t('admin.res.shifts.title'),
    subtitle: t('admin.res.shifts.sub'),
    addLabel: t('admin.res.shifts.add'),
    newTitle: t('admin.res.shifts.new'),
    editTitle: t('admin.res.shifts.edit'),
    emptyText: t('admin.res.shifts.empty'),
    fields,
    columns: [
      {
        key: 'employee',
        label: t('admin.f.employee'),
        render: (row) => <strong>{ctx.names.employee(row.employee_id)}</strong>,
      },
      {
        key: 'status',
        label: t('admin.f.status'),
        render: (row) => (
          <span className={SHIFT_TONE[row.status]}>{t(`admin.enums.shift.${row.status}`)}</span>
        ),
      },
      {
        key: 'plan',
        label: t('admin.f.plan'),
        render: (row) =>
          row.scheduled_start ? (
            <>
              {time(row.scheduled_start)}
              <div className="muted sm">→ {time(row.scheduled_end)}</div>
            </>
          ) : (
            '—'
          ),
        nowrap: true,
      },
      {
        key: 'opened',
        label: t('admin.f.openedAt'),
        render: (row) => time(row.opened_at),
        nowrap: true,
      },
      {
        key: 'closed',
        label: t('admin.f.closedAt'),
        render: (row) => time(row.closed_at),
        nowrap: true,
      },
    ],
    tabs: [
      { value: 'all', label: t('common.all'), test: () => true },
      ...SHIFT_STATUSES.map((value) => ({
        value,
        label: t(`admin.enums.shift.${value}`),
        test: (row: ShiftRow) => row.status === value,
      })),
    ],
    stats: (rows) => [
      {
        label: t('admin.res.shifts.statOpen'),
        value: rows.filter((row) => row.status === 'open').length,
      },
      {
        label: t('admin.enums.shift.scheduled'),
        value: rows.filter((row) => row.status === 'scheduled').length,
      },
      {
        label: t('admin.res.shifts.statToday'),
        value: rows.filter((row) => inTodayOrMonth(row.opened_at ?? row.scheduled_start, 'day'))
          .length,
      },
      { label: t('admin.crud.total'), value: rows.length },
    ],
    searchText: (row) => `${ctx.names.employee(row.employee_id)} ${row.notes ?? ''}`,
    toForm: (row) => rowToForm(fields, row, { status: 'scheduled', scheduled_start: nowInput() }),
    toPayload: (values) => formToPayload(fields, values),
    validate: (values) => {
      const value = (name: string) =>
        fromInput(
          fields.find((field) => field.name === name)!,
          values[name],
        )
      const start = value('scheduled_start')
      const end = value('scheduled_end')
      if (status(values) === 'scheduled' && !start) return t('admin.valid.shiftNeedsStart')
      if ((status(values) === 'open' || status(values) === 'closed') && !value('opened_at'))
        return t('admin.valid.shiftNeedsOpen')
      if (status(values) === 'closed' && !value('closed_at'))
        return t('admin.valid.shiftNeedsClose')
      if (start && end && String(end) <= String(start)) return t('admin.valid.endAfterStart')
      const opened = value('opened_at')
      const closed = value('closed_at')
      if (opened && closed && String(closed) < String(opened)) return t('admin.valid.endAfterStart')
      return null
    },
    fromPayload: (payload, previous, id) => merge(previous, payload, id),
    rowName: (row) =>
      `${ctx.names.employee(row.employee_id)} · ${time(row.scheduled_start ?? row.opened_at)}`,
    isInactive: (row) => row.status === 'cancelled',
    api: tableApi<ShiftRow>('shifts', {
      columns:
        'id, employee_id, status, scheduled_start, scheduled_end, opened_at, closed_at, notes',
      order: 'created_at',
    }),
    demo: () => import('./demo').then((module) => module.demoShifts()),
    csv: (row) => ({
      [t('admin.f.employee')]: ctx.names.employee(row.employee_id),
      [t('admin.f.status')]: t(`admin.enums.shift.${row.status}`),
      [t('admin.f.scheduledStart')]: row.scheduled_start ?? '',
      [t('admin.f.openedAt')]: row.opened_at ?? '',
      [t('admin.f.closedAt')]: row.closed_at ?? '',
    }),
  }
}

/* ───────── Sotuvlar (mashina + yoqilg'i) ───────── */
export function salesDef(ctx: ResourceCtx): ResourceDef<SaleRow> {
  const { t } = ctx
  const fields: FieldDef[] = [
    { name: 'recordedAt', label: t('admin.f.when'), type: 'datetime', required: true },
    {
      name: 'plate',
      label: t('admin.f.plate'),
      type: 'text',
      maxLength: 20,
      placeholder: '01 A 123 BC',
      hint: t('admin.f.plateCameraHint'),
    },
    {
      name: 'vehicleType',
      label: t('admin.f.vehicleType'),
      type: 'select',
      required: true,
      options: VEHICLE_TYPES.map((value) => ({ value, label: t(`vehicleTypes.${value}`) })),
    },
    {
      name: 'categoryId',
      label: t('admin.f.fuel'),
      type: 'select',
      required: true,
      options: fuelOptions(ctx),
    },
    {
      name: 'quantity',
      label: t('admin.f.quantity'),
      type: 'number',
      required: true,
      positive: true,
    },
    {
      name: 'amount',
      label: t('admin.f.amount'),
      type: 'number',
      positive: true,
      decimals: 2,
      hint: t('admin.f.amountHint'),
    },
    {
      name: 'paymentMethod',
      label: t('admin.f.paymentMethod'),
      type: 'select',
      required: true,
      options: paymentOptions(ctx),
    },
    notesField(ctx),
  ]
  const toPayload = (values: FormValues) => {
    const payload = formToPayload(fields, values)
    const quantity = Number(payload.quantity)
    const price = ctx.names.fuelItem(payload.categoryId)?.price_per_unit ?? 0
    return {
      ...payload,
      plate: typeof values.plate === 'string' ? normalizePlate(values.plate) : null,
      amount: payload.amount ?? roundTo(quantity * price, 2),
    }
  }
  return {
    key: 'sales',
    icon: Car,
    color: 'var(--c1)',
    title: t('admin.res.sales.title'),
    subtitle: t('admin.res.sales.sub'),
    addLabel: t('admin.res.sales.add'),
    newTitle: t('admin.res.sales.new'),
    editTitle: t('admin.res.sales.edit'),
    emptyText: t('admin.res.sales.empty'),
    fields,
    Form: SaleForm,
    columns: [
      {
        key: 'when',
        label: t('admin.f.when'),
        render: (row) => ctx.when(row.recordedAt),
        nowrap: true,
      },
      {
        key: 'plate',
        label: t('admin.f.plate'),
        render: (row) =>
          plateBadge(
            row.plate,
            row.plateFromCamera ? { title: t('admin.f.plateFromCamera') } : undefined,
          ),
      },
      {
        key: 'type',
        label: t('admin.f.vehicleType'),
        render: (row) => t(`vehicleTypes.${row.vehicleType}`),
      },
      { key: 'fuel', label: t('admin.f.fuel'), render: (row) => ctx.names.fuel(row.categoryId) },
      {
        key: 'quantity',
        label: t('admin.f.quantity'),
        render: (row) => ctx.qty(row.quantity, unitOf(ctx, row.categoryId)),
        align: 'right',
        nowrap: true,
      },
      {
        key: 'amount',
        label: t('admin.f.amount'),
        render: (row) => <strong>{ctx.money(row.amount)}</strong>,
        align: 'right',
        nowrap: true,
      },
      {
        key: 'pay',
        label: t('admin.f.paymentMethod'),
        render: (row) => (row.paymentMethod ? t(`paymentMethods.${row.paymentMethod}`) : '—'),
      },
      {
        key: 'by',
        label: t('admin.f.employee'),
        render: (row) => row.employeeName ?? row.createdByName ?? '—',
      },
    ],
    tabs: [
      { value: 'all', label: t('common.all'), test: () => true },
      ...PAYMENT_METHODS.map((value) => ({
        value,
        label: t(`paymentMethods.${value}`),
        test: (row: SaleRow) => row.paymentMethod === value,
      })),
    ],
    stats: (rows) => {
      const today = rows.filter((row) => inTodayOrMonth(row.recordedAt, 'day'))
      return [
        {
          label: t('admin.res.sales.statVehicles'),
          value: new Set(today.map((row) => row.vehicleId)).size,
        },
        {
          label: t('admin.res.sales.statRevenue'),
          value: ctx.money(sum(today, (row) => row.amount ?? 0)),
        },
        {
          label: t('admin.res.sales.statMonth'),
          value: ctx.money(
            sum(
              rows.filter((row) => inTodayOrMonth(row.recordedAt, 'month')),
              (row) => row.amount ?? 0,
            ),
          ),
        },
        {
          label: t('admin.res.sales.statRows'),
          value: rows.length,
          sub: t('admin.res.sales.statRowsSub'),
        },
      ]
    },
    searchText: (row) =>
      `${row.plate ?? ''} ${formatPlate(row.plate ?? '')} ${ctx.names.fuel(row.categoryId)} ${row.employeeName ?? ''} ${row.notes ?? ''}`,
    toForm: (row) =>
      rowToForm(fields, row ? { ...row, plate: row.plate ? formatPlate(row.plate) : null } : null, {
        recordedAt: nowInput(),
        vehicleType: 'car',
        paymentMethod: 'cash',
        categoryId: ctx.lookups.fuels.find((fuel) => fuel.is_active)?.id ?? '',
      }),
    toPayload,
    validate: (values) =>
      typeof values.plate === 'string' && validatePlate(values.plate)
        ? t('validation.plateInvalid')
        : null,
    fromPayload: (payload, previous, id) => {
      const fuel = ctx.names.fuelItem(payload.categoryId)
      return {
        ...(previous ?? {
          employeeName: null,
          createdByName: null,
          vehicleId: id,
          rowKey: id,
        }),
        id,
        recordedAt: String(payload.recordedAt),
        plate: (payload.plate as string | null) ?? null,
        plateFromCamera:
          previous?.plate === payload.plate ? (previous?.plateFromCamera ?? false) : false,
        vehicleType: payload.vehicleType as VehicleTypeEnum,
        categoryId: String(payload.categoryId),
        quantity: Number(payload.quantity),
        unitPrice: fuel?.price_per_unit ?? null,
        amount: Number(payload.amount),
        paymentMethod: payload.paymentMethod as PaymentMethodEnum,
        notes: (payload.notes as string | null) ?? null,
      } as SaleRow
    },
    rowName: (row) =>
      `${row.plate ? formatPlate(row.plate) : t(`vehicleTypes.${row.vehicleType}`)} · ${ctx.when(row.recordedAt)}`,
    api: {
      list: async () => {
        const page = await listVehicleSales({
          range: getTashkentLastDaysRange(90),
          categoryId: null,
          paymentMethod: null,
          vehicleType: null,
          plate: null,
          page: 0,
          pageSize: 1000,
        })
        return page.rows.map((sale) => ({ ...sale, id: sale.rowKey, vehicleId: sale.id }))
      },
      // Faqat internet bilan; javob kelmay qolsa ham bazada bitta yozuv bo'ladi
      create: async (payload) => {
        await createVehicleSale(salePayload(null, payload))
      },
      update: async (_id, payload, row) => {
        await saveVehicleSale(salePayload(row.vehicleId, payload))
      },
      remove: async (_id, row, reason) => {
        await deleteVehicle(row.vehicleId, reason)
      },
      voids: true,
    },
    demo: () => import('./demo').then((module) => module.demoSales()),
    csv: (row) => ({
      [t('admin.f.when')]: row.recordedAt,
      [t('admin.f.plate')]: row.plate ?? '',
      [t('admin.f.fuel')]: ctx.names.fuel(row.categoryId),
      [t('admin.f.quantity')]: row.quantity ?? '',
      [t('admin.f.amount')]: row.amount ?? '',
      [t('admin.f.paymentMethod')]: row.paymentMethod
        ? t(`paymentMethods.${row.paymentMethod}`)
        : '',
    }),
  }
}

function salePayload(id: string | null, payload: Record<string, unknown>) {
  return {
    id,
    recordedAt: String(payload.recordedAt),
    plate: (payload.plate as string | null) ?? null,
    vehicleType: payload.vehicleType as VehicleTypeEnum,
    categoryId: String(payload.categoryId),
    quantity: Number(payload.quantity),
    amount: Number(payload.amount),
    paymentMethod: payload.paymentMethod as PaymentMethodEnum,
    notes: (payload.notes as string | null) ?? null,
  }
}

/* ───────── Yoqilg'i turlari va narxlar ───────── */
export function fuelTypesDef(ctx: ResourceCtx): ResourceDef<FuelTypeRow> {
  const { t } = ctx
  const fields: FieldDef[] = [
    { name: 'name_uz', label: t('admin.f.nameUz'), type: 'text', required: true, maxLength: 60 },
    { name: 'name_ru', label: t('admin.f.nameRu'), type: 'text', required: true, maxLength: 60 },
    {
      name: 'kind',
      label: t('admin.f.kind'),
      type: 'select',
      required: true,
      options: FUEL_KINDS.map((value) => ({ value, label: t(`fuelKinds.${value}`) })),
    },
    {
      name: 'unit',
      label: t('admin.f.unit'),
      type: 'select',
      required: true,
      options: FUEL_UNITS.map((value) => ({ value, label: t(`fuelUnits.${value}`) })),
    },
    {
      name: 'price_per_unit',
      label: t('admin.f.price'),
      type: 'number',
      required: true,
      decimals: 2,
      hint: t('narx.fieldHint'),
    },
    {
      name: 'tank_capacity',
      label: t('admin.f.capacity'),
      type: 'number',
      positive: true,
      hint: t('admin.f.capacityHint'),
    },
    {
      name: 'color_slot',
      label: t('admin.f.color'),
      type: 'select',
      required: true,
      options: Array.from({ length: 8 }, (_, index) => ({
        value: String(index + 1),
        label: t('admin.f.colorN', { n: index + 1 }),
      })),
    },
    { name: 'sort_order', label: t('admin.f.sortOrder'), type: 'number', decimals: 0 },
    { name: 'is_active', label: t('admin.f.activeFuel'), type: 'switch' },
  ]
  return {
    key: 'fuelTypes',
    icon: Fuel,
    color: 'var(--c3)',
    title: t('admin.res.fuelTypes.title'),
    subtitle: t('admin.res.fuelTypes.sub'),
    addLabel: t('admin.res.fuelTypes.add'),
    newTitle: t('admin.res.fuelTypes.new'),
    editTitle: t('admin.res.fuelTypes.edit'),
    emptyText: t('admin.res.fuelTypes.empty'),
    fields,
    Form: FuelTypeForm,
    createAction: 'edit',
    columns: [
      {
        key: 'name',
        label: t('admin.f.name'),
        render: (row) => (
          <>
            <strong>{ctx.language === 'ru' ? row.name_ru : row.name_uz}</strong>
            <div className="muted sm">{ctx.language === 'ru' ? row.name_uz : row.name_ru}</div>
          </>
        ),
      },
      { key: 'kind', label: t('admin.f.kind'), render: (row) => t(`fuelKinds.${row.kind}`) },
      { key: 'unit', label: t('admin.f.unit'), render: (row) => t(`fuelUnits.${row.unit}`) },
      {
        key: 'price',
        label: t('admin.f.price'),
        render: (row) => <strong>{ctx.money(row.price_per_unit)}</strong>,
        align: 'right',
        nowrap: true,
      },
      {
        key: 'capacity',
        label: t('admin.f.capacity'),
        render: (row) => {
          const tanks = ctx.lookups.tanks.filter((tank) => tank.fuel_category_id === row.id).length
          return (
            <>
              {row.tank_capacity ? ctx.qty(row.tank_capacity, row.unit) : '—'}
              {tanks > 0 ? (
                <div className="muted sm">{t('tank.fuelForm.count', { n: tanks })}</div>
              ) : null}
            </>
          )
        },
        align: 'right',
        nowrap: true,
      },
      {
        key: 'order',
        label: t('admin.f.sortOrder'),
        render: (row) => row.sort_order,
        align: 'right',
      },
      {
        key: 'status',
        label: t('admin.f.status'),
        render: (row) => activeBadge(ctx, row.is_active),
      },
    ],
    stats: (rows) => [
      { label: t('admin.res.fuelTypes.statTotal'), value: rows.length },
      { label: t('admin.crud.active'), value: rows.filter((row) => row.is_active).length },
      { label: t('admin.crud.inactive'), value: rows.filter((row) => !row.is_active).length },
      {
        label: t('admin.res.fuelTypes.statTanks'),
        value: rows.filter((row) => row.tank_capacity).length,
      },
    ],
    searchText: (row) => `${row.name_uz} ${row.name_ru}`,
    toForm: (row) =>
      rowToForm(fields, row, {
        kind: 'methane',
        unit: 'm3',
        // Band bo'lmagan birinchi rang — grafiklarda yoqilg'ilar aralashmasin
        color_slot: String(
          [1, 2, 3, 4, 5, 6, 7, 8].find(
            (slot) => !ctx.lookups.fuels.some((fuel) => fuel.color_slot === slot),
          ) ?? 1,
        ),
        sort_order: String(ctx.lookups.fuels.length),
        is_active: true,
      }),
    toPayload: (values) => {
      const payload = formToPayload(fields, values)
      return {
        ...payload,
        color_slot: Number(payload.color_slot ?? 1),
        sort_order: Math.round(Number(payload.sort_order ?? 0)),
      }
    },
    fromPayload: (payload, previous, id) => merge(previous, payload, id),
    rowName: (row) => (ctx.language === 'ru' ? row.name_ru : row.name_uz),
    isInactive: (row) => !row.is_active,
    api: tableApi<FuelTypeRow>('fuel_categories', {
      columns:
        'id, kind, name_uz, name_ru, unit, price_per_unit, tank_capacity, color_slot, sort_order, is_active',
      order: 'sort_order',
      ascending: true,
      numeric: ['price_per_unit', 'tank_capacity'],
    }),
    demo: () => import('./demo').then((module) => module.demoFuelTypes()),
  }
}

/* ───────── Yoqilg'i qabuli ───────── */
export function deliveriesDef(ctx: ResourceCtx): ResourceDef<DeliveryRow> {
  const { t } = ctx
  const fields: FieldDef[] = [
    {
      name: 'fuel_category_id',
      label: t('admin.f.fuel'),
      type: 'select',
      required: true,
      options: fuelOptions(ctx),
    },
    {
      name: 'quantity',
      label: t('admin.f.quantity'),
      type: 'number',
      required: true,
      positive: true,
    },
    { name: 'unit_cost', label: t('admin.f.unitCost'), type: 'number', decimals: 2 },
    {
      name: 'total_cost',
      label: t('admin.f.totalCost'),
      type: 'number',
      decimals: 2,
      hint: t('admin.f.totalCostHint'),
    },
    {
      name: 'sale_price',
      label: t('admin.f.salePrice'),
      type: 'number',
      decimals: 2,
      hint: t('admin.f.salePriceHint'),
    },
    { name: 'supplier', label: t('admin.f.supplier'), type: 'text', maxLength: 120 },
    { name: 'document_number', label: t('admin.f.document'), type: 'text', maxLength: 60 },
    {
      name: 'delivered_at',
      label: t('admin.f.when'),
      type: 'datetime',
      required: true,
      when: true,
    },
    // Quyidagilarni DeliveryForm to'ldiradi
    { name: 'tank_id', label: t('tank.delivery.tank'), type: 'text' },
    { name: 'entry_method', label: t('tank.delivery.method'), type: 'text' },
    { name: 'refill_id', label: t('tank.delivery.by.sensor'), type: 'text' },
    {
      name: 'document_quantity',
      label: t('tank.delivery.document'),
      type: 'number',
      positive: true,
    },
    { name: 'volume_before', label: t('tank.delivery.before'), type: 'number' },
    { name: 'volume_after', label: t('tank.delivery.after'), type: 'number' },
    notesField(ctx),
  ]
  return {
    key: 'deliveries',
    icon: Truck,
    color: 'var(--c4)',
    title: t('admin.res.deliveries.title'),
    subtitle: t('admin.res.deliveries.sub'),
    addLabel: t('admin.res.deliveries.add'),
    newTitle: t('admin.res.deliveries.new'),
    editTitle: t('admin.res.deliveries.edit'),
    emptyText: t('admin.res.deliveries.empty'),
    fields,
    Form: DeliveryForm,
    columns: [
      {
        key: 'when',
        label: t('admin.f.when'),
        render: (row) => ctx.when(row.delivered_at),
        nowrap: true,
      },
      {
        key: 'fuel',
        label: t('admin.f.fuel'),
        render: (row) => (
          <>
            <strong>{ctx.names.fuel(row.fuel_category_id)}</strong>
            {row.tank_id ? <div className="muted sm">{ctx.names.tank(row.tank_id)}</div> : null}
          </>
        ),
      },
      {
        key: 'qty',
        label: t('admin.f.quantity'),
        render: (row) => {
          const gap = row.document_quantity ? roundTo(row.quantity - row.document_quantity, 3) : 0
          return (
            <>
              {ctx.qty(row.quantity, unitOf(ctx, row.fuel_category_id))}
              {gap !== 0 ? (
                <div className="muted sm">
                  {t('tank.delivery.gapCell', {
                    value: `${gap > 0 ? '+' : '−'}${ctx.qty(Math.abs(gap), unitOf(ctx, row.fuel_category_id))}`,
                  })}
                </div>
              ) : null}
            </>
          )
        },
        align: 'right',
        nowrap: true,
      },
      {
        key: 'unit',
        label: t('admin.f.unitCost'),
        render: (row) => ctx.money(row.unit_cost),
        align: 'right',
        nowrap: true,
      },
      {
        key: 'total',
        label: t('admin.f.totalCost'),
        render: (row) => <strong>{ctx.money(row.total_cost)}</strong>,
        align: 'right',
        nowrap: true,
      },
      {
        key: 'sale',
        label: t('admin.f.salePrice'),
        render: (row) => ctx.money(row.sale_price),
        align: 'right',
        nowrap: true,
      },
      {
        key: 'supplier',
        label: t('admin.f.supplier'),
        render: (row) => (
          <>
            {row.supplier ?? '—'}
            {row.document_number ? <div className="muted sm">№ {row.document_number}</div> : null}
          </>
        ),
      },
      {
        key: 'method',
        label: t('tank.delivery.method'),
        render: (row) => (
          <span className={row.entry_method === 'sensor' ? 'badge badge-info' : 'badge'}>
            {t(`tank.delivery.by.${row.entry_method}`)}
          </span>
        ),
      },
      {
        key: 'by',
        label: t('admin.f.employee'),
        render: (row) => ctx.names.employee(row.employee_id),
      },
    ],
    stats: (rows) => {
      const month = rows.filter((row) => inTodayOrMonth(row.delivered_at, 'month'))
      return [
        { label: t('admin.res.deliveries.statMonth'), value: month.length },
        {
          label: t('admin.res.deliveries.statCost'),
          value: ctx.money(sum(month, (row) => row.total_cost ?? 0)),
        },
        {
          label: t('admin.res.deliveries.statSuppliers'),
          value: new Set(rows.map((row) => row.supplier).filter(Boolean)).size,
        },
        { label: t('admin.crud.total'), value: rows.length },
      ]
    },
    searchText: (row) =>
      `${ctx.names.fuel(row.fuel_category_id)} ${row.supplier ?? ''} ${row.document_number ?? ''}`,
    tabs: [
      { value: 'all', label: t('common.all'), test: () => true },
      ...(['quantity', 'levels', 'sensor'] as const).map((value) => ({
        value,
        label: t(`tank.delivery.by.${value}`),
        test: (row: DeliveryRow) => row.entry_method === value,
      })),
    ],
    toForm: (row) => {
      const values = rowToForm(fields, row, { delivered_at: nowInput(), entry_method: 'quantity' })
      // O'lchov maydonlari formada hajm ko'rinishida ochiladi
      return { ...values, before_raw: values.volume_before, after_raw: values.volume_after }
    },
    validate: (values) =>
      values.entry_method === 'sensor' && !values.refill_id ? t('tank.delivery.pickRefill') : null,
    toPayload: (values) => {
      const payload = formToPayload(fields, values)
      const quantity = Number(payload.quantity)
      const unit = payload.unit_cost as number | null
      const total = payload.total_cost as number | null
      return {
        ...payload,
        total_cost: total ?? (unit !== null ? roundTo(unit * quantity, 2) : null),
        unit_cost: unit ?? (total !== null && quantity > 0 ? roundTo(total / quantity, 2) : null),
      }
    },
    fromPayload: (payload, previous, id) => merge(previous, payload, id),
    rowName: (row) => `${ctx.names.fuel(row.fuel_category_id)} · ${ctx.when(row.delivered_at)}`,
    api: tableApi<DeliveryRow>('fuel_deliveries', {
      columns:
        'id, fuel_category_id, quantity, unit_cost, total_cost, sale_price, supplier, document_number, delivered_at, tank_id, refill_id, document_quantity, volume_before, volume_after, entry_method, employee_id, notes',
      order: 'delivered_at',
      numeric: [
        'quantity',
        'unit_cost',
        'total_cost',
        'sale_price',
        'document_quantity',
        'volume_before',
        'volume_after',
      ],
    }),
    demo: () => import('./demo').then((module) => module.demoDeliveries()),
    csv: (row) => ({
      [t('admin.f.when')]: row.delivered_at,
      [t('admin.f.fuel')]: ctx.names.fuel(row.fuel_category_id),
      [t('admin.f.quantity')]: row.quantity,
      [t('tank.delivery.document')]: row.document_quantity ?? '',
      [t('tank.delivery.tank')]: ctx.names.tank(row.tank_id) ?? '',
      [t('admin.f.totalCost')]: row.total_cost ?? '',
      [t('admin.f.supplier')]: row.supplier ?? '',
    }),
  }
}

/* ───────── Rezervuar o'lchovlari ───────── */
const stockTable = tableApi<StockCountRow>('fuel_stock_counts', {
  columns:
    'id, fuel_category_id, measured_quantity, book_quantity, difference, counted_at, employee_id, notes',
  order: 'counted_at',
  numeric: ['measured_quantity', 'book_quantity', 'difference'],
})

export function stockDef(ctx: ResourceCtx): ResourceDef<StockCountRow> {
  const { t } = ctx
  const fields: FieldDef[] = [
    {
      name: 'fuel_category_id',
      label: t('admin.f.fuel'),
      type: 'select',
      required: true,
      options: fuelOptions(ctx),
    },
    {
      name: 'measured_quantity',
      label: t('admin.f.measured'),
      type: 'number',
      required: true,
      hint: t('admin.f.measuredHint'),
    },
    { name: 'counted_at', label: t('admin.f.when'), type: 'datetime', required: true, when: true },
    notesField(ctx),
  ]
  return {
    key: 'stock',
    icon: Gauge,
    color: 'var(--c5)',
    title: t('admin.res.stock.title'),
    subtitle: t('admin.res.stock.sub'),
    addLabel: t('admin.res.stock.add'),
    newTitle: t('admin.res.stock.new'),
    editTitle: t('admin.res.stock.new'),
    emptyText: t('admin.res.stock.empty'),
    fields,
    createAction: 'edit',
    columns: [
      {
        key: 'when',
        label: t('admin.f.when'),
        render: (row) => ctx.when(row.counted_at),
        nowrap: true,
      },
      {
        key: 'fuel',
        label: t('admin.f.fuel'),
        render: (row) => <strong>{ctx.names.fuel(row.fuel_category_id)}</strong>,
      },
      {
        key: 'measured',
        label: t('admin.f.measured'),
        render: (row) => ctx.qty(row.measured_quantity, unitOf(ctx, row.fuel_category_id)),
        align: 'right',
        nowrap: true,
      },
      {
        key: 'book',
        label: t('admin.f.book'),
        render: (row) => ctx.qty(row.book_quantity, unitOf(ctx, row.fuel_category_id)),
        align: 'right',
        nowrap: true,
      },
      {
        key: 'diff',
        label: t('admin.f.difference'),
        render: (row) => (
          <span
            className={
              row.difference === 0
                ? 'badge badge-ok'
                : row.difference < 0
                  ? 'badge badge-bad'
                  : 'badge badge-warn'
            }
          >
            {row.difference > 0 ? '+' : ''}
            {ctx.qty(row.difference, unitOf(ctx, row.fuel_category_id))}
          </span>
        ),
        align: 'right',
        nowrap: true,
      },
      {
        key: 'by',
        label: t('admin.f.employee'),
        render: (row) => ctx.names.employee(row.employee_id),
      },
    ],
    searchText: (row) => `${ctx.names.fuel(row.fuel_category_id)} ${row.notes ?? ''}`,
    toForm: (row) => rowToForm(fields, row, { counted_at: nowInput() }),
    toPayload: (values) => formToPayload(fields, values),
    fromPayload: (payload, previous, id) => {
      const measured = Number(payload.measured_quantity)
      const book = previous?.book_quantity ?? measured
      return merge(
        previous,
        { ...payload, book_quantity: book, difference: roundTo(measured - book, 3) },
        id,
      )
    },
    rowName: (row) => `${ctx.names.fuel(row.fuel_category_id)} · ${ctx.when(row.counted_at)}`,
    api: {
      list: stockTable.list,
      remove: stockTable.remove,
      voids: stockTable.voids,
      create: async (payload) => {
        await recordStockCount({
          categoryId: String(payload.fuel_category_id),
          measured: Number(payload.measured_quantity),
          countedAt: (payload.counted_at as string | null) ?? null,
          notes: (payload.notes as string | null) ?? null,
        })
      },
    },
    demo: () => import('./demo').then((module) => module.demoStockCounts()),
  }
}

/* ───────── Kirim va chiqim ───────── */
function moneyDef<R extends IncomeRow | ExpenseRow>(
  ctx: ResourceCtx,
  type: FinanceType,
): ResourceDef<R> {
  const { t } = ctx
  const income = type === 'income'
  const timeField = income ? 'received_at' : 'spent_at'
  const res = income ? 'income' : 'expenses'
  const fields: FieldDef[] = [
    {
      name: 'category_id',
      label: t('admin.f.category'),
      type: 'select',
      required: true,
      options: categoryOptions(ctx, type),
    },
    {
      name: 'amount',
      label: t('admin.f.amount'),
      type: 'number',
      required: true,
      positive: true,
      decimals: 2,
    },
    {
      name: 'payment_method',
      label: t('admin.f.paymentMethod'),
      type: 'select',
      required: true,
      options: paymentOptions(ctx),
    },
    { name: timeField, label: t('admin.f.when'), type: 'datetime', required: true },
    employeeField(ctx),
    { name: 'description', label: t('admin.f.description'), type: 'textarea', maxLength: 500 },
  ]
  const time = (row: R) => (income ? (row as IncomeRow).received_at : (row as ExpenseRow).spent_at)
  return {
    key: res,
    icon: income ? ArrowDownLeft : ArrowUpRight,
    color: income ? 'var(--c3)' : 'var(--c5)',
    title: t(`admin.res.${res}.title`),
    subtitle: t(`admin.res.${res}.sub`),
    addLabel: t(`admin.res.${res}.add`),
    newTitle: t(`admin.res.${res}.new`),
    editTitle: t(`admin.res.${res}.edit`),
    emptyText:
      categoryOptions(ctx, type).length === 0
        ? t('admin.crud.needCategories')
        : t(`admin.res.${res}.empty`),
    fields,
    columns: [
      { key: 'when', label: t('admin.f.when'), render: (row) => ctx.when(time(row)), nowrap: true },
      {
        key: 'cat',
        label: t('admin.f.category'),
        render: (row) => <strong>{ctx.names.category(row.category_id)}</strong>,
      },
      {
        key: 'amount',
        label: t('admin.f.amount'),
        render: (row) => (
          <strong style={{ color: income ? 'var(--ok)' : 'var(--bad)' }}>
            {income ? '+' : '−'}
            {ctx.money(row.amount)}
          </strong>
        ),
        align: 'right',
        nowrap: true,
      },
      {
        key: 'pay',
        label: t('admin.f.paymentMethod'),
        render: (row) => t(`paymentMethods.${row.payment_method}`),
      },
      {
        key: 'by',
        label: t('admin.f.employee'),
        render: (row) => ctx.names.employee(row.employee_id),
      },
      {
        key: 'desc',
        label: t('admin.f.description'),
        render: (row) => <span className="muted">{row.description ?? '—'}</span>,
      },
    ],
    tabs: [
      { value: 'all', label: t('common.all'), test: () => true },
      ...PAYMENT_METHODS.map((value) => ({
        value,
        label: t(`paymentMethods.${value}`),
        test: (row: R) => row.payment_method === value,
      })),
    ],
    stats: (rows) => [
      {
        label: t('admin.crud.today'),
        value: ctx.money(
          sum(
            rows.filter((row) => inTodayOrMonth(time(row), 'day')),
            (row) => row.amount,
          ),
        ),
      },
      {
        label: t('admin.crud.thisMonth'),
        value: ctx.money(
          sum(
            rows.filter((row) => inTodayOrMonth(time(row), 'month')),
            (row) => row.amount,
          ),
        ),
      },
      { label: t('admin.crud.records'), value: rows.length },
      {
        label: t('admin.crud.categories'),
        value: new Set(rows.map((row) => row.category_id)).size,
      },
    ],
    searchText: (row) =>
      `${ctx.names.category(row.category_id)} ${row.description ?? ''} ${ctx.names.employee(row.employee_id)}`,
    toForm: (row) =>
      rowToForm(fields, row as Record<string, unknown> | null, {
        payment_method: 'cash',
        [timeField]: nowInput(),
      }),
    toPayload: (values) => formToPayload(fields, values),
    fromPayload: (payload, previous, id) => merge(previous, payload, id),
    rowName: (row) => `${ctx.names.category(row.category_id)} · ${ctx.money(row.amount)}`,
    api: tableApi<R>(income ? 'income' : 'expenses', {
      columns: `id, category_id, amount, payment_method, ${timeField}, employee_id, description`,
      order: timeField,
      numeric: ['amount'],
    }),
    demo: () =>
      import('./demo').then(
        (module) => (income ? module.demoIncome() : module.demoExpenses()) as Promise<R[]>,
      ),
    csv: (row) => ({
      [t('admin.f.when')]: time(row),
      [t('admin.f.category')]: ctx.names.category(row.category_id),
      [t('admin.f.amount')]: row.amount,
      [t('admin.f.paymentMethod')]: t(`paymentMethods.${row.payment_method}`),
      [t('admin.f.description')]: row.description ?? '',
    }),
  }
}

export const incomeDef = (ctx: ResourceCtx) => moneyDef<IncomeRow>(ctx, 'income')
export const expensesDef = (ctx: ResourceCtx) => moneyDef<ExpenseRow>(ctx, 'expense')

/* ───────── Kassa ───────── */
const CASH_TONE: Record<CashRow['record_type'], string> = {
  opening: 'badge badge-info',
  closing: 'badge',
  cash_in: 'badge badge-ok',
  cash_out: 'badge badge-warn',
}

export function cashDef(ctx: ResourceCtx): ResourceDef<CashRow> {
  const { t } = ctx
  const fields: FieldDef[] = [
    {
      name: 'record_type',
      label: t('admin.f.cashType'),
      type: 'select',
      required: true,
      options: CASH_TYPES.map((value) => ({ value, label: t(`admin.enums.cash.${value}`) })),
    },
    { name: 'amount', label: t('admin.f.amount'), type: 'number', required: true, decimals: 2 },
    { name: 'recorded_at', label: t('admin.f.when'), type: 'datetime', required: true },
    employeeField(ctx),
    { name: 'description', label: t('admin.f.description'), type: 'textarea', maxLength: 500 },
  ]
  return {
    key: 'cash',
    icon: Wallet,
    color: 'var(--c4)',
    title: t('admin.res.cash.title'),
    subtitle: t('admin.res.cash.sub'),
    addLabel: t('admin.res.cash.add'),
    newTitle: t('admin.res.cash.new'),
    editTitle: t('admin.res.cash.edit'),
    emptyText: t('admin.res.cash.empty'),
    fields,
    columns: [
      {
        key: 'when',
        label: t('admin.f.when'),
        render: (row) => ctx.when(row.recorded_at),
        nowrap: true,
      },
      {
        key: 'type',
        label: t('admin.f.cashType'),
        render: (row) => (
          <span className={CASH_TONE[row.record_type]}>
            {t(`admin.enums.cash.${row.record_type}`)}
          </span>
        ),
      },
      {
        key: 'amount',
        label: t('admin.f.amount'),
        render: (row) => <strong>{ctx.money(row.amount)}</strong>,
        align: 'right',
        nowrap: true,
      },
      {
        key: 'by',
        label: t('admin.f.employee'),
        render: (row) => ctx.names.employee(row.employee_id),
      },
      {
        key: 'desc',
        label: t('admin.f.description'),
        render: (row) => <span className="muted">{row.description ?? '—'}</span>,
      },
    ],
    tabs: [
      { value: 'all', label: t('common.all'), test: () => true },
      ...CASH_TYPES.map((value) => ({
        value,
        label: t(`admin.enums.cash.${value}`),
        test: (row: CashRow) => row.record_type === value,
      })),
    ],
    stats: (rows) => {
      const latest = (type: CashRow['record_type']) =>
        rows
          .filter((row) => row.record_type === type)
          .sort((a, b) => b.recorded_at.localeCompare(a.recorded_at))[0]
      const closing = latest('closing')
      const today = rows.filter((row) => inTodayOrMonth(row.recorded_at, 'day'))
      return [
        {
          label: t('admin.res.cash.statClosing'),
          value: closing ? ctx.money(closing.amount) : '—',
          sub: closing ? ctx.when(closing.recorded_at) : undefined,
        },
        {
          label: t('admin.res.cash.statIn'),
          value: ctx.money(
            sum(
              today.filter((row) => row.record_type === 'cash_in'),
              (row) => row.amount,
            ),
          ),
        },
        {
          label: t('admin.res.cash.statOut'),
          value: ctx.money(
            sum(
              today.filter((row) => row.record_type === 'cash_out'),
              (row) => row.amount,
            ),
          ),
        },
        { label: t('admin.crud.records'), value: rows.length },
      ]
    },
    searchText: (row) =>
      `${t(`admin.enums.cash.${row.record_type}`)} ${row.description ?? ''} ${ctx.names.employee(row.employee_id)}`,
    toForm: (row) => rowToForm(fields, row, { record_type: 'cash_in', recorded_at: nowInput() }),
    toPayload: (values) => formToPayload(fields, values),
    fromPayload: (payload, previous, id) => merge(previous, payload, id),
    rowName: (row) => `${t(`admin.enums.cash.${row.record_type}`)} · ${ctx.money(row.amount)}`,
    api: tableApi<CashRow>('cash_records', {
      columns: 'id, record_type, amount, recorded_at, employee_id, description',
      order: 'recorded_at',
      numeric: ['amount'],
    }),
    demo: () => import('./demo').then((module) => module.demoCash()),
    csv: (row) => ({
      [t('admin.f.when')]: row.recorded_at,
      [t('admin.f.cashType')]: t(`admin.enums.cash.${row.record_type}`),
      [t('admin.f.amount')]: row.amount,
      [t('admin.f.description')]: row.description ?? '',
    }),
  }
}

/* ───────── Moliya toifalari ───────── */
export function categoriesDef(ctx: ResourceCtx): ResourceDef<CategoryRow> {
  const { t } = ctx
  const fields: FieldDef[] = [
    {
      name: 'type',
      label: t('admin.f.type'),
      type: 'select',
      required: true,
      options: (['income', 'expense'] as const).map((value) => ({
        value,
        label: t(`admin.enums.finance.${value}`),
      })),
    },
    { name: 'name_uz', label: t('admin.f.nameUz'), type: 'text', required: true, maxLength: 60 },
    { name: 'name_ru', label: t('admin.f.nameRu'), type: 'text', required: true, maxLength: 60 },
    { name: 'sort_order', label: t('admin.f.sortOrder'), type: 'number', decimals: 0 },
    { name: 'is_active', label: t('admin.f.activeCategory'), type: 'switch' },
  ]
  return {
    key: 'categories',
    icon: Tags,
    color: 'var(--c2)',
    title: t('admin.res.categories.title'),
    subtitle: t('admin.res.categories.sub'),
    addLabel: t('admin.res.categories.add'),
    newTitle: t('admin.res.categories.new'),
    editTitle: t('admin.res.categories.edit'),
    emptyText: t('admin.res.categories.empty'),
    fields,
    columns: [
      {
        key: 'name',
        label: t('admin.f.name'),
        render: (row) => (
          <>
            <strong>{ctx.language === 'ru' ? row.name_ru : row.name_uz}</strong>
            <div className="muted sm">{ctx.language === 'ru' ? row.name_uz : row.name_ru}</div>
          </>
        ),
      },
      {
        key: 'type',
        label: t('admin.f.type'),
        render: (row) => (
          <span className={row.type === 'income' ? 'badge badge-ok' : 'badge badge-bad'}>
            {t(`admin.enums.finance.${row.type}`)}
          </span>
        ),
      },
      {
        key: 'order',
        label: t('admin.f.sortOrder'),
        render: (row) => row.sort_order,
        align: 'right',
      },
      {
        key: 'status',
        label: t('admin.f.status'),
        render: (row) => activeBadge(ctx, row.is_active),
      },
    ],
    tabs: [
      { value: 'all', label: t('common.all'), test: () => true },
      {
        value: 'income',
        label: t('admin.enums.finance.income'),
        test: (row) => row.type === 'income',
      },
      {
        value: 'expense',
        label: t('admin.enums.finance.expense'),
        test: (row) => row.type === 'expense',
      },
    ],
    searchText: (row) => `${row.name_uz} ${row.name_ru}`,
    toForm: (row) => rowToForm(fields, row, { type: 'expense', sort_order: '0', is_active: true }),
    toPayload: (values) => {
      const payload = formToPayload(fields, values)
      return { ...payload, sort_order: Math.round(Number(payload.sort_order ?? 0)) }
    },
    fromPayload: (payload, previous, id) => merge(previous, payload, id),
    rowName: (row) => (ctx.language === 'ru' ? row.name_ru : row.name_uz),
    isInactive: (row) => !row.is_active,
    api: tableApi<CategoryRow>('finance_categories', {
      columns: 'id, type, name_uz, name_ru, sort_order, is_active',
      order: 'sort_order',
      ascending: true,
    }),
    demo: () => import('./demo').then((module) => module.demoCategories()),
  }
}

/* ───────── Kamera hodisalari ───────── */
const CAMERA_TONE: Record<CameraEventRow['status'], string> = {
  new: 'badge badge-warn',
  confirmed: 'badge badge-ok',
  dismissed: 'badge',
}

export function camerasDef(ctx: ResourceCtx): ResourceDef<CameraEventRow> {
  const { t } = ctx
  const fields: FieldDef[] = [
    {
      name: 'camera_name',
      label: t('admin.f.camera'),
      type: 'text',
      required: true,
      maxLength: 80,
    },
    {
      name: 'event_type',
      label: t('admin.f.eventType'),
      type: 'select',
      required: true,
      options: CAMERA_EVENT_TYPES.map((value) => ({
        value,
        label: t(`admin.enums.camera.${value}`),
      })),
    },
    {
      name: 'status',
      label: t('admin.f.status'),
      type: 'select',
      required: true,
      options: CAMERA_STATUSES.map((value) => ({
        value,
        label: t(`admin.enums.cameraStatus.${value}`),
      })),
    },
    { name: 'occurred_at', label: t('admin.f.when'), type: 'datetime', required: true },
    { name: 'detected_plate', label: t('admin.f.detectedPlate'), type: 'text', maxLength: 20 },
    {
      name: 'corrected_plate',
      label: t('admin.f.correctedPlate'),
      type: 'text',
      maxLength: 20,
      hint: t('admin.f.correctedHint'),
    },
    notesField(ctx),
  ]
  const plate = (value: string | boolean | undefined) =>
    typeof value === 'string' ? normalizePlate(value) : null
  return {
    key: 'cameras',
    icon: Cctv,
    color: 'var(--c1)',
    title: t('admin.res.cameras.title'),
    subtitle: t('admin.res.cameras.sub'),
    addLabel: t('admin.res.cameras.add'),
    newTitle: t('admin.res.cameras.new'),
    editTitle: t('admin.res.cameras.edit'),
    emptyText: t('admin.res.cameras.empty'),
    fields,
    columns: [
      {
        key: 'when',
        label: t('admin.f.when'),
        render: (row) => ctx.when(row.occurred_at),
        nowrap: true,
      },
      {
        key: 'camera',
        label: t('admin.f.camera'),
        render: (row) => <strong>{row.camera_name}</strong>,
      },
      {
        key: 'type',
        label: t('admin.f.eventType'),
        render: (row) => t(`admin.enums.camera.${row.event_type}`),
      },
      {
        key: 'plate',
        label: t('admin.f.plate'),
        render: (row) => (
          <>
            {plateBadge(row.corrected_plate ?? row.detected_plate)}
            {row.plate_confidence !== null ? (
              <span className="muted sm"> {Math.round(row.plate_confidence)}%</span>
            ) : null}
          </>
        ),
        nowrap: true,
      },
      {
        key: 'status',
        label: t('admin.f.status'),
        render: (row) => (
          <span className={CAMERA_TONE[row.status]}>
            {t(`admin.enums.cameraStatus.${row.status}`)}
          </span>
        ),
      },
      {
        key: 'source',
        label: t('admin.f.source'),
        render: (row) => <span className="muted">{t(`admin.enums.source.${row.source}`)}</span>,
      },
    ],
    tabs: [
      { value: 'all', label: t('common.all'), test: () => true },
      ...CAMERA_STATUSES.map((value) => ({
        value,
        label: t(`admin.enums.cameraStatus.${value}`),
        test: (row: CameraEventRow) => row.status === value,
      })),
    ],
    stats: (rows) => [
      {
        label: t('admin.res.cameras.statNew'),
        value: rows.filter((row) => row.status === 'new').length,
      },
      {
        label: t('admin.crud.today'),
        value: rows.filter((row) => inTodayOrMonth(row.occurred_at, 'day')).length,
      },
      {
        label: t('admin.enums.cameraStatus.confirmed'),
        value: rows.filter((row) => row.status === 'confirmed').length,
      },
      { label: t('admin.crud.total'), value: rows.length },
    ],
    searchText: (row) =>
      `${row.camera_name} ${row.detected_plate ?? ''} ${row.corrected_plate ?? ''} ${row.notes ?? ''}`,
    toForm: (row) =>
      rowToForm(
        fields,
        row
          ? {
              ...row,
              detected_plate: row.detected_plate ? formatPlate(row.detected_plate) : null,
              corrected_plate: row.corrected_plate ? formatPlate(row.corrected_plate) : null,
            }
          : null,
        { event_type: 'vehicle_arrival', status: 'new', occurred_at: nowInput() },
      ),
    toPayload: (values) => ({
      ...formToPayload(fields, values),
      detected_plate: plate(values.detected_plate),
      corrected_plate: plate(values.corrected_plate),
    }),
    validate: (values) =>
      (typeof values.detected_plate === 'string' && validatePlate(values.detected_plate)) ||
      (typeof values.corrected_plate === 'string' && validatePlate(values.corrected_plate))
        ? t('validation.plateInvalid')
        : null,
    fromPayload: (payload, previous, id) =>
      merge(
        previous ?? ({ source: 'manual', plate_confidence: null } as CameraEventRow),
        payload,
        id,
      ),
    rowName: (row) => `${row.camera_name} · ${ctx.when(row.occurred_at)}`,
    isInactive: (row) => row.status === 'dismissed',
    api: (() => {
      const base = tableApi<CameraEventRow>('camera_events', {
        columns:
          'id, camera_name, event_type, source, status, occurred_at, detected_plate, plate_confidence, corrected_plate, notes',
        order: 'occurred_at',
        numeric: ['plate_confidence'],
        limit: 500,
      })
      return {
        ...base,
        create: (payload: Record<string, unknown>) => base.create({ ...payload, source: 'manual' }),
      }
    })(),
    demo: () => import('./demo').then((module) => module.demoCameraEvents()),
  }
}
