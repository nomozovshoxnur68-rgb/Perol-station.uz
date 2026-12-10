import { mapProfile } from '@/features/auth/supabaseGateway'
import { requireClient, toNumber } from '@/lib/api-client'
import { toAppError } from '@/lib/errors'
import type { AdminOverview, AdminUser, AuditEntry, AuditFilters, AuditPage } from './types'

/**
 * Admin panelning server bilan ishlashi.
 * Himoya bazada: admin_overview() admin bo'lmaganga xato qaytaradi,
 * audit_logs ni faqat admin o'qiy oladi (RLS).
 */

export async function fetchAdminOverview(): Promise<AdminOverview> {
  const { data, error } = await requireClient().rpc('admin_overview')
  if (error) throw toAppError(error)
  return {
    source: 'database',
    today: data.today,
    users: {
      total: toNumber(data.users.total),
      active: toNumber(data.users.active),
      pending: toNumber(data.users.pending),
      byRole: Object.fromEntries(
        Object.entries(data.users.by_role ?? {}).map(([role, count]) => [role, toNumber(count)]),
      ),
    },
    activity: (data.activity ?? []).map((day) => ({
      key: day.day,
      vehicles: toNumber(day.vehicles),
      revenue: toNumber(day.revenue),
      changes: toNumber(day.changes),
    })),
    tables: Object.fromEntries(
      Object.entries(data.tables ?? {}).map(([table, count]) => [table, toNumber(count)]),
    ),
    lastChangeAt: data.last_change_at,
  }
}

export async function fetchAdminUsers(): Promise<AdminUser[]> {
  const { data, error } = await requireClient()
    .from('profiles')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) throw toAppError(error)
  return data.map((row) => ({
    ...mapProfile(row),
    createdAt: row.created_at,
    stationId: row.station_id ?? null,
  }))
}

export async function fetchAuditLogs({
  table,
  action,
  actorId,
  stationId,
  page,
  pageSize,
}: AuditFilters): Promise<AuditPage> {
  let query = requireClient()
    .from('audit_logs')
    .select(
      'id, occurred_at, actor_id, actor_role, action, table_name, record_id, old_data, new_data',
      {
        count: 'exact',
      },
    )
    .order('occurred_at', { ascending: false })
    .order('id', { ascending: false })
    .range(page * pageSize, page * pageSize + pageSize - 1)
  if (table) query = query.eq('table_name', table)
  if (action) query = query.eq('action', action)
  if (actorId) query = query.eq('actor_id', actorId)
  // Admin bir zapravkaning jurnalini ko'radi; null — umumiy yozuvlar (rollar, xavfsizlik)
  if (stationId) query = query.or(`station_id.eq.${stationId},station_id.is.null`)

  const { data, error, count } = await query
  if (error) throw toAppError(error)
  return {
    total: count ?? data.length,
    rows: data.map((row): AuditEntry => ({
      id: row.id,
      occurredAt: row.occurred_at,
      actorId: row.actor_id,
      actorRole: row.actor_role,
      action: row.action,
      table: row.table_name,
      recordId: row.record_id,
      oldData: row.old_data,
      newData: row.new_data,
    })),
  }
}
