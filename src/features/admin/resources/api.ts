import type { SupabaseClient } from '@supabase/supabase-js'
import { ensureAffected, requireClient, toNumber } from '@/lib/api-client'
import { toAppError } from '@/lib/errors'
import { isVoidTable, voidRecord } from '@/lib/void'
import type { ResourceApi } from './types'

/**
 * Oddiy jadvallar uchun umumiy server bilan ishlash: ro'yxat, qo'shish, o'zgartirish, o'chirish.
 * Kim nima qila olishini bazadagi RLS hal qiladi (admin — hammasini).
 * Jadval nomi bu yerda satr bo'lgani uchun mijoz turlanmagan holda ishlatiladi;
 * har bir bo'lim qatorlarni o'z turiga o'zi keltiradi.
 */
function client(): SupabaseClient {
  return requireClient() as unknown as SupabaseClient
}

interface TableOptions {
  columns: string
  order: string
  ascending?: boolean
  /** numeric ustunlar (bazadan satr bo'lib kelishi mumkin) → son */
  numeric?: readonly string[]
  limit?: number
}

export function tableApi<R>(table: string, options: TableOptions): Required<ResourceApi<R>> {
  const numeric = options.numeric ?? []
  return {
    async list() {
      const { data, error } = await client()
        .from(table)
        .select(options.columns)
        .order(options.order, { ascending: options.ascending ?? false })
        .limit(options.limit ?? 1000)
      if (error) throw toAppError(error)
      return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => {
        const copy = { ...row }
        for (const column of numeric) {
          if (copy[column] !== null && copy[column] !== undefined)
            copy[column] = toNumber(copy[column])
        }
        return copy as R
      })
    },
    async create(payload) {
      const { data, error } = await client().from(table).insert(payload).select('id')
      if (error) throw toAppError(error)
      ensureAffected(data)
    },
    async update(id, payload) {
      const { data, error } = await client().from(table).update(payload).eq('id', id).select('id')
      if (error) throw toAppError(error)
      ensureAffected(data)
    },
    // Pul, sotuv va o'lchov yozuvlari o'chirilmaydi — sabab bilan bekor qilinadi
    voids: isVoidTable(table),
    async remove(id: string, _row: R, reason = '') {
      if (isVoidTable(table)) {
        await voidRecord(table, id, reason)
        return
      }
      const { data, error } = await client().from(table).delete().eq('id', id).select('id')
      if (error) throw toAppError(error)
      ensureAffected(data)
    },
  }
}

/** Bir nechta jadvaldan qisqa ro'yxatlar (tanlov maydonlari uchun) */
export async function fetchLookupRows<R>(
  table: string,
  columns: string,
  order: string,
): Promise<R[]> {
  const { data, error } = await client()
    .from(table)
    .select(columns)
    .order(order, { ascending: true })
  if (error) throw toAppError(error)
  return (data ?? []) as unknown as R[]
}
