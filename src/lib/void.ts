import type { SupabaseClient } from '@supabase/supabase-js'
import { requireClient } from '@/lib/api-client'
import { toAppError } from '@/lib/errors'

/**
 * Yozuvni bekor qilish (M bosqich: nazorat).
 *
 * Pul, sotuv va o'lchov yozuvlari bazadan o'chirilmaydi: sababi bilan "bekor qilingan" deb
 * belgilanadi, joyida qoladi (kim, qachon, nega) va hisob-kitobga kirmaydi.
 * Kim bekor qila olishini har jadvalning o'chirish qoidasi (RLS) hal qiladi.
 * Baza: public.void_record() — supabase/migrations/20261221120000_nazorat.sql
 */
export const VOID_TABLES = [
  'fuel_transactions',
  'cash_records',
  'income',
  'expenses',
  'terminal_payments',
  'terminal_transactions',
  'terminal_zreports',
  'terminal_bank_arrivals',
  'fuel_deliveries',
  'fuel_stock_counts',
  'tank_readings',
  'pump_readings',
  'vehicles',
] as const
export type VoidTable = (typeof VOID_TABLES)[number]

export function isVoidTable(table: string): table is VoidTable {
  return (VOID_TABLES as readonly string[]).includes(table)
}

/** Sabab kamida 3 ta belgi (bazadagi qoida bilan bir xil) */
export const VOID_REASON_MIN = 3

export function validVoidReason(reason: string): boolean {
  return reason.trim().length >= VOID_REASON_MIN
}

export async function voidRecord(table: VoidTable, id: string, reason: string): Promise<void> {
  const client = requireClient() as unknown as SupabaseClient
  const { error } = await client.rpc('void_record', {
    p_table: table,
    p_id: id,
    p_reason: reason.trim(),
  })
  if (error) throw toAppError(error)
}
