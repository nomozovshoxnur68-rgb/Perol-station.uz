import type { SupabaseClient } from '@supabase/supabase-js'
import { requireClient, toNumber } from '@/lib/api-client'
import { toAppError } from '@/lib/errors'
import type { SealGroup, SealItem, SealReport, VoidedRecord } from './types'

type Raw = Record<string, unknown>

function untyped(): SupabaseClient {
  return requireClient() as unknown as SupabaseClient
}

const str = (value: unknown) => (typeof value === 'string' ? value : '')
const strOrNull = (value: unknown) => (typeof value === 'string' && value !== '' ? value : null)
const numOrNull = (value: unknown) =>
  value === null || value === undefined ? null : toNumber(value)
const record = (value: unknown): Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Raw) : {}
const list = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : [])

const OPS = new Set(['insert', 'update', 'delete', 'init'])

function mapItem(row: Raw): SealItem {
  const op = str(row.op)
  return {
    table: str(row.tbl),
    id: str(row.id),
    op: OPS.has(op) ? (op as SealItem['op']) : null,
    at: strOrNull(row.at),
  }
}

function mapGroup(value: unknown): SealGroup {
  const group = record(value)
  return { count: toNumber(group.count ?? 0), items: list(group.items).map(mapItem) }
}

export function mapSealReport(value: unknown): SealReport {
  const row = record(value)
  return {
    ok: row.ok === true,
    chainOk: row.chain_ok === true,
    brokenAt: numOrNull(row.broken_at),
    entries: toNumber(row.entries ?? 0),
    changed: mapGroup(row.changed),
    missing: mapGroup(row.missing),
    gone: mapGroup(row.gone),
    direct: mapGroup(row.direct),
    checkedAt: str(row.checked_at),
  }
}

/** Muhrlarni hozir tekshiradi (ega va admin) */
export async function fetchSealCheck(): Promise<SealReport> {
  const { data, error } = await untyped().rpc('seal_check')
  if (error) throw toAppError(error)
  return mapSealReport(data)
}

export function mapVoided(row: Raw): VoidedRecord {
  return {
    table: str(row.table),
    id: str(row.id),
    amount: numOrNull(row.amount),
    quantity: numOrNull(row.quantity),
    at: strOrNull(row.at),
    createdBy: strOrNull(row.created_by),
    createdAt: strOrNull(row.created_at),
    voidedBy: strOrNull(row.voided_by),
    voidedAt: str(row.voided_at),
    reason: str(row.reason),
  }
}

/** Kunlar oralig'ida bekor qilingan yozuvlar (eng yangisi birinchi, ko'pi bilan 92 kun) */
export async function fetchVoidedRecords(from: string, to: string): Promise<VoidedRecord[]> {
  const { data, error } = await untyped().rpc('voided_records', { p_from: from, p_to: to })
  if (error) throw toAppError(error)
  return list(data).map(mapVoided)
}
