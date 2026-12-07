import {
  camerasDef,
  cashDef,
  categoriesDef,
  deliveriesDef,
  employeesDef,
  expensesDef,
  fuelTypesDef,
  incomeDef,
  salesDef,
  shiftsDef,
  stockDef,
} from './resources/defs'
import { ResourcePage } from './resources/ResourcePage'

export type ResourceKey =
  | 'employees'
  | 'shifts'
  | 'sales'
  | 'fuelTypes'
  | 'deliveries'
  | 'stock'
  | 'income'
  | 'expenses'
  | 'cash'
  | 'categories'
  | 'cameras'

/** Admin paneldagi "yozuvlar" bo'limlari: qo'shish, o'zgartirish, o'chirish */
export function AdminResourcePage({ resource }: { resource: ResourceKey }) {
  switch (resource) {
    case 'employees':
      return <ResourcePage key={resource} build={employeesDef} />
    case 'shifts':
      return <ResourcePage key={resource} build={shiftsDef} />
    case 'sales':
      return <ResourcePage key={resource} build={salesDef} />
    case 'fuelTypes':
      return <ResourcePage key={resource} build={fuelTypesDef} />
    case 'deliveries':
      return <ResourcePage key={resource} build={deliveriesDef} />
    case 'stock':
      return <ResourcePage key={resource} build={stockDef} />
    case 'income':
      return <ResourcePage key={resource} build={incomeDef} />
    case 'expenses':
      return <ResourcePage key={resource} build={expensesDef} />
    case 'cash':
      return <ResourcePage key={resource} build={cashDef} />
    case 'categories':
      return <ResourcePage key={resource} build={categoriesDef} />
    case 'cameras':
      return <ResourcePage key={resource} build={camerasDef} />
  }
}
