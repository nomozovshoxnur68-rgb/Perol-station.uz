import type { SupabaseClient } from '@supabase/supabase-js'
import { spanToTimes } from '@/features/finance/api'
import { ensureAffected, requireClient, toNullableNumber, toNumber } from '@/lib/api-client'
import { toAppError } from '@/lib/errors'
import { isTerminalKind, type TerminalKind } from '../types'
import type { StatementItem } from './bankStatement'

/**
 * Terminal pulining avtomatik qismi: bank/terminal yuborgan to'lovlar, bank ko'chirmasini
 * yuklash, solishtirish va ulash (manba + kalit). Himoya bazada:
 * supabase/migrations/20261215120000_ai_nazorat.sql
 */

function untyped(): SupabaseClient {
  return requireClient() as unknown as SupabaseClient
}

type Raw = Record<string, unknown>

const str = (value: unknown): string => (typeof value === 'string' ? value : '')
const strOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null
const list = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : [])
const kindOf = (value: unknown): TerminalKind => (isTerminalKind(value) ? value : 'other')

export interface TerminalTransaction {
  id: string
  origin: 'device' | 'bank_file'
  sourceName: string | null
  kind: TerminalKind
  direction: 'in' | 'out'
  amount: number
  occurredAt: string
  reference: string | null
  cardMask: string | null
  description: string | null
  importFile: string | null
}

export interface ReconcileRow {
  day: string
  kind: TerminalKind
  manualIn: number
  manualRefund: number
  manualCount: number
  autoIn: number
  autoOut: number
  autoCount: number
  zTotal: number | null
  bank: number | null
}

/**
 * Terminal puli tizimga qanday tushadi: chek (surat yoki qo'lda), bank ko'chirmasi (Excel)
 * yoki terminal/bank dasturi o'zi yuboradi (kalit bilan)
 */
export const INTAKES = ['cheque', 'statement', 'api'] as const
export type Intake = (typeof INTAKES)[number]

export interface TerminalSource {
  id: string
  name: string
  defaultKind: TerminalKind
  /** Qaysi bankniki; QR to'lovda (Click, Payme) bo'sh bo'lishi mumkin */
  bankId: string | null
  /** Chekdagi terminal raqami (TID) */
  terminalNo: string | null
  intake: Intake
  isActive: boolean
  hasKey: boolean
  keyHint: string | null
  lastSeenAt: string | null
}

export type TerminalSourceInput = Pick<
  TerminalSource,
  'name' | 'defaultKind' | 'bankId' | 'terminalNo' | 'intake' | 'isActive'
>

export function mapTransaction(row: Raw): TerminalTransaction {
  const source = row.source as { name?: unknown } | null | undefined
  return {
    id: str(row.id),
    origin: row.origin === 'bank_file' ? 'bank_file' : 'device',
    sourceName: strOrNull(source?.name),
    kind: kindOf(row.kind),
    direction: row.direction === 'out' ? 'out' : 'in',
    amount: toNumber(row.amount),
    occurredAt: str(row.occurred_at),
    reference: strOrNull(row.reference),
    cardMask: strOrNull(row.card_mask),
    description: strOrNull(row.description),
    importFile: strOrNull(row.import_file),
  }
}

export async function fetchTerminalTransactions(
  from: string,
  to: string,
): Promise<TerminalTransaction[]> {
  const { start, end } = spanToTimes(from, to)
  const { data, error } = await untyped()
    .from('terminal_transactions')
    .select(
      'id, origin, kind, direction, amount, occurred_at, reference, card_mask, description, import_file, source:terminal_sources(name)',
    )
    .gte('occurred_at', start)
    .lt('occurred_at', end)
    .order('occurred_at', { ascending: false })
    .limit(2000)
  if (error) throw toAppError(error)
  return ((data ?? []) as Raw[]).map(mapTransaction)
}

export function mapReconcile(row: Raw): ReconcileRow {
  return {
    day: str(row.day).slice(0, 10),
    kind: kindOf(row.kind),
    manualIn: toNumber(row.manual_in),
    manualRefund: toNumber(row.manual_refund),
    manualCount: toNumber(row.manual_count),
    autoIn: toNumber(row.auto_in),
    autoOut: toNumber(row.auto_out),
    autoCount: toNumber(row.auto_count),
    zTotal: toNullableNumber(row.z_total),
    bank: toNullableNumber(row.bank),
  }
}

/** Kun va to'lov turi bo'yicha: kassir, avtomatik, Z-hisobot va bank tushumi */
export async function fetchReconcile(from: string, to: string): Promise<ReconcileRow[]> {
  const { data, error } = await untyped().rpc('terminal_reconcile', { p_from: from, p_to: to })
  if (error) throw toAppError(error)
  return list(data).map(mapReconcile)
}

/** Bir so'rovda yuboriladigan qatorlar (bazadagi chegara — 5000) */
const IMPORT_CHUNK = 2000

/** Bank ko'chirmasi: qatorlar bazada tekshiriladi, takrorlar tashlanadi */
export async function importStatement(
  items: StatementItem[],
  file: string,
): Promise<{ received: number; saved: number; duplicates: number }> {
  const total = { received: 0, saved: 0, duplicates: 0 }
  for (let start = 0; start < items.length; start += IMPORT_CHUNK) {
    const { data, error } = await untyped().rpc('terminal_import', {
      p_rows: items.slice(start, start + IMPORT_CHUNK),
      p_file: file.slice(0, 200),
    })
    if (error) throw toAppError(error)
    const raw = (data ?? {}) as Raw
    total.received += toNumber(raw.received)
    total.saved += toNumber(raw.saved)
    total.duplicates += toNumber(raw.duplicates)
  }
  return total
}

export async function fetchTerminalSources(): Promise<TerminalSource[]> {
  const client = untyped()
  const [sources, keys] = await Promise.all([
    client
      .from('terminal_sources')
      .select('id, name, default_kind, bank_id, terminal_no, intake, is_active')
      .order('name'),
    client.rpc('device_keys_overview'),
  ])
  if (sources.error) throw toAppError(sources.error)
  if (keys.error) throw toAppError(keys.error)
  const overview = (keys.data ?? {}) as Raw
  const byId = new Map(list(overview.terminal_sources).map((row) => [str(row.id), row]))
  return ((sources.data ?? []) as Raw[]).map((row) => {
    const key = byId.get(str(row.id))
    return {
      id: str(row.id),
      name: str(row.name),
      defaultKind: kindOf(row.default_kind),
      bankId: strOrNull(row.bank_id),
      terminalNo: strOrNull(row.terminal_no),
      intake: INTAKES.find((item) => item === row.intake) ?? 'api',
      isActive: row.is_active !== false,
      hasKey: key?.has_key === true,
      keyHint: strOrNull(key?.key_hint),
      lastSeenAt: strOrNull(key?.last_seen_at),
    }
  })
}

export async function saveTerminalSource(
  id: string | null,
  input: TerminalSourceInput,
): Promise<string> {
  const values = {
    name: input.name.trim(),
    default_kind: input.defaultKind,
    bank_id: input.bankId,
    terminal_no: input.terminalNo,
    intake: input.intake,
    is_active: input.isActive,
  }
  if (id) {
    const { data, error } = await untyped()
      .from('terminal_sources')
      .update(values)
      .eq('id', id)
      .select('id')
    if (error) throw toAppError(error)
    ensureAffected(data)
    return id
  }
  const { data, error } = await untyped()
    .from('terminal_sources')
    .insert(values)
    .select('id')
    .single()
  if (error) throw toAppError(error)
  return str((data as Raw).id)
}

export async function deleteTerminalSource(id: string): Promise<void> {
  const { data, error } = await untyped()
    .from('terminal_sources')
    .delete()
    .eq('id', id)
    .select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

export async function issueTerminalKey(id: string): Promise<string> {
  const { data, error } = await untyped().rpc('terminal_key_issue', { p_source_id: id })
  if (error) throw toAppError(error)
  return str(data)
}

export async function revokeTerminalKey(id: string): Promise<void> {
  const { error } = await untyped().rpc('terminal_key_revoke', { p_source_id: id })
  if (error) throw toAppError(error)
}
