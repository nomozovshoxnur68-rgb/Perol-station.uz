import type { PermModule } from '@/features/auth/permissions'
import { PricePanel } from '@/features/narx/PricePanel'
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

/**
 * "Yozuvlar" bo'limlari: qo'shish, o'zgartirish, o'chirish. Admin panelda, sotuv va yoqilg'i
 * bo'limlari esa xodim panellarida ham (module — tugmalar qaysi ruxsatga qarab ko'rinadi).
 */
export function AdminResourcePage({
  resource,
  module,
}: {
  resource: ResourceKey
  module?: PermModule
}) {
  switch (resource) {
    case 'employees':
      return <ResourcePage key={resource} build={employeesDef} />
    case 'shifts':
      return <ResourcePage key={resource} build={shiftsDef} />
    case 'sales':
      return <ResourcePage key={resource} build={salesDef} module={module} />
    case 'fuelTypes':
      return (
        <ResourcePage key={resource} build={fuelTypesDef} module={module} intro={<PricePanel />} />
      )
    case 'deliveries':
      return <ResourcePage key={resource} build={deliveriesDef} module={module} />
    case 'stock':
      return <ResourcePage key={resource} build={stockDef} module={module} />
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
