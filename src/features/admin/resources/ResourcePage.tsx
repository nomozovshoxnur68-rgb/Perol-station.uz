import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { ChevronLeft, ChevronRight, Download, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { useMemo, useState, type CSSProperties, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router'
import { can, type PermAction } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useLanguage } from '@/i18n/useLanguage'
import { formatDateTime } from '@/lib/dates'
import { isDemoMode } from '@/lib/demo'
import { toAppError } from '@/lib/errors'
import { formatNumber, formatQuantity, formatUZS, type FuelUnit } from '@/lib/format'
import type { Language } from '@/lib/language'
import { cn } from '@/lib/cn'
import { adminPageFromPath } from '../admin-nav'
import { downloadCsv } from '../csv'
import { ConfirmModal, Modal, Skel, Tabs } from '../kit'
import { useToast } from '../toast'
import { validateFields } from './form'
import { EMPTY_LOOKUPS, lookupNames, useLookups, type Lookups } from './lookups'
import type { FieldDef, FormValues, ResourceDef } from './types'

/** Bo'lim tavsifi yasaladigan muhit: tarjima, til, nomlar va formatlash */
export interface ResourceCtx {
  t: TFunction
  language: Language
  lookups: Lookups
  names: ReturnType<typeof lookupNames>
  money: (value: number | null | undefined) => string
  qty: (value: number | null | undefined, unit: FuelUnit | null | undefined) => string
  when: (iso: string | null | undefined) => string
}

const PAGE_SIZE = 25

type FormState<R> = { row: R | null } | null

/**
 * Umumiy "yozuvlar" sahifasi (ielts-x.uz/admin dagi Videos / Books sahifalari kabi):
 * sarlavha va "Qo'shish" tugmasi, qisqa raqamlar, yorliqlar, qidiruv, jadval,
 * o'zgartirish oynasi va o'chirishni tasdiqlash.
 */
export function ResourcePage<R extends { id: string }>({
  build,
}: {
  build: (ctx: ResourceCtx) => ResourceDef<R>
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const queryClient = useQueryClient()
  const profile = useCurrentProfile()
  const pageModule = adminPageFromPath(useLocation().pathname).module
  const demo = import.meta.env.DEV && isDemoMode()
  const lookupsQuery = useLookups()
  const lookups = lookupsQuery.data ?? EMPTY_LOOKUPS

  const def = useMemo(() => {
    const ctx: ResourceCtx = {
      t,
      language,
      lookups,
      names: lookupNames(lookups, language),
      money: (value) => (value === null || value === undefined ? '—' : formatUZS(value, language)),
      qty: (value, unit) =>
        value === null || value === undefined
          ? '—'
          : unit
            ? formatQuantity(value, unit, language)
            : formatNumber(value, 3),
      when: (iso) => (iso ? formatDateTime(new Date(iso), language) : '—'),
    }
    return build(ctx)
  }, [build, t, language, lookups])

  const queryKey = ['admin', 'res', def.key, demo ? 'demo' : 'live']
  const list = useQuery<R[]>({
    queryKey,
    queryFn: () => (demo ? def.demo() : def.api.list()),
    staleTime: demo ? Infinity : 15_000,
  })

  const [tab, setTab] = useState(def.tabs?.[0]?.value ?? '')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [form, setForm] = useState<FormState<R>>(null)
  const [values, setValues] = useState<FormValues>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [toDelete, setToDelete] = useState<R | null>(null)

  const rows = useMemo(() => list.data ?? [], [list.data])
  const activeTab = def.tabs?.find((item) => item.value === tab)
  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return rows.filter(
      (row) =>
        (!activeTab || activeTab.test(row)) &&
        (!needle || def.searchText(row).toLowerCase().includes(needle)),
    )
  }, [rows, activeTab, search, def])
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const slice = filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE)

  const errorText = (error: unknown) => t(`errors.${toAppError(error).code}`)

  const save = useMutation({
    mutationFn: async ({ row, payload }: { row: R | null; payload: Record<string, unknown> }) => {
      if (demo) {
        queryClient.setQueryData<R[]>(queryKey, (old = []) =>
          row
            ? old.map((item) =>
                item.id === row.id ? def.fromPayload(payload, item, item.id) : item,
              )
            : [def.fromPayload(payload, null, `demo-new-${Date.now()}`), ...old],
        )
        return
      }
      if (row) await def.api.update?.(row.id, payload, row)
      else await def.api.create?.(payload)
    },
    onSuccess: (_, { row }) => {
      setForm(null)
      toast(row ? t('admin.crud.updated') : t('admin.crud.created'))
      // Bu o'zgarish bosh sahifa, hisobot va boshqa bo'limlarga ham ta'sir qiladi
      if (!demo) void queryClient.invalidateQueries()
    },
    onError: (error) => setFormError(errorText(error)),
  })

  const remove = useMutation({
    mutationFn: async (row: R) => {
      if (demo) {
        queryClient.setQueryData<R[]>(queryKey, (old = []) =>
          old.filter((item) => item.id !== row.id),
        )
        return
      }
      await def.api.remove?.(row.id, row)
    },
    onSuccess: () => {
      setToDelete(null)
      toast(t('admin.crud.deleted'))
      if (!demo) void queryClient.invalidateQueries()
    },
    onError: (error) => {
      setToDelete(null)
      toast(errorText(error), true)
    },
  })

  function openForm(row: R | null) {
    setValues(def.toForm(row))
    setErrors({})
    setFormError(null)
    setForm({ row })
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!form) return
    const fieldErrors = validateFields(def.fields, values)
    const messages = Object.fromEntries(
      Object.entries(fieldErrors).map(([name, code]) => [name, t(`validation.${code}`)]),
    )
    setErrors(messages)
    if (Object.keys(messages).length > 0) return
    const whole = def.validate?.(values) ?? null
    setFormError(whole)
    if (whole) return
    save.mutate({ row: form.row, payload: def.toPayload(values) })
  }

  const Icon = def.icon
  // Admin — hammasi; bo'lim berilgan xodim — o'z ruxsatlari bo'yicha (baza ham shunday tekshiradi)
  const allowed = (action: PermAction) => !pageModule || can(profile, pageModule, action)
  const canCreate = Boolean(def.api.create) && allowed('create')
  const canEdit = Boolean(def.api.update) && allowed('edit')
  const canDelete = Boolean(def.api.remove) && allowed('delete')
  const formId = `form-${def.key}`

  return (
    <div className="view">
      <div className="dash-hero">
        <div className="res-head">
          <div className="res-ico" style={{ '--k': def.color } as CSSProperties}>
            <Icon aria-hidden="true" />
          </div>
          <div>
            <div className="eyebrow">{t('admin.title')}</div>
            <h1>{def.title}</h1>
            <p>{def.subtitle}</p>
          </div>
        </div>
        {canCreate ? (
          <div className="btn-row">
            <button type="button" className="btn btn-primary" onClick={() => openForm(null)}>
              <Plus aria-hidden="true" />
              {def.addLabel}
            </button>
          </div>
        ) : null}
      </div>

      {demo ? <div className="alert warn">{t('admin.crud.demoNote')}</div> : null}

      {def.stats && list.data ? (
        <div className="ad-grid mini-stats">
          {def.stats(rows).map((stat) => (
            <div key={stat.label} className="card">
              <div className="stat-label">{stat.label}</div>
              <div className="stat-value">{stat.value}</div>
              {stat.sub ? <div className="stat-sub">{stat.sub}</div> : null}
            </div>
          ))}
        </div>
      ) : null}

      <div className="card">
        <div className="section-head">
          <div>
            <div className="section-title">{t('admin.crud.records')}</div>
            <div className="muted sm">{t('admin.crud.count', { n: filtered.length })}</div>
          </div>
          {def.csv && filtered.length > 0 ? (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                downloadCsv(
                  def.key,
                  filtered.map((row) => def.csv!(row)),
                )
              }
            >
              <Download aria-hidden="true" />
              CSV
            </button>
          ) : null}
        </div>

        {def.tabs ? (
          <Tabs
            label={t('admin.crud.filter')}
            value={tab}
            onChange={(value) => {
              setTab(value)
              setPage(0)
            }}
            options={def.tabs.map((item) => ({
              value: item.value,
              label: item.label,
              count: rows.filter(item.test).length,
            }))}
          />
        ) : null}

        <div className="toolbar">
          <input
            className="field wide"
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(0)
            }}
            placeholder={t('admin.crud.search')}
            aria-label={t('admin.crud.search')}
          />
        </div>

        {list.isPending ? (
          <Skel height={260} />
        ) : list.isError ? (
          <div className="alert">
            {errorText(list.error)}{' '}
            <button type="button" className="link-btn" onClick={() => void list.refetch()}>
              <RefreshCw className="i" aria-hidden="true" /> {t('common.retry')}
            </button>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  {def.columns.map((column) => (
                    <th key={column.key} className={cn(column.align === 'right' && 'right')}>
                      {column.label}
                    </th>
                  ))}
                  {canEdit || canDelete ? <th>{t('common.actions')}</th> : null}
                </tr>
              </thead>
              <tbody>
                {slice.map((row) => (
                  <tr key={row.id} className={cn(def.isInactive?.(row) && 'off')}>
                    {def.columns.map((column) => (
                      <td
                        key={column.key}
                        className={cn(
                          column.align === 'right' && 'right num',
                          column.nowrap && 'nowrap',
                        )}
                      >
                        {column.render(row)}
                      </td>
                    ))}
                    {canEdit || canDelete ? (
                      <td>
                        <div className="actions">
                          {canEdit ? (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => openForm(row)}
                              aria-label={`${t('common.edit')}: ${def.rowName(row)}`}
                            >
                              <Pencil aria-hidden="true" />
                              {t('common.edit')}
                            </button>
                          ) : null}
                          {canDelete ? (
                            <button
                              type="button"
                              className="btn btn-sm btn-danger btn-icon"
                              onClick={() => setToDelete(row)}
                              aria-label={`${t('common.delete')}: ${def.rowName(row)}`}
                            >
                              <Trash2 aria-hidden="true" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))}
                {slice.length === 0 ? (
                  <tr>
                    <td colSpan={def.columns.length + 1} className="empty">
                      {rows.length === 0 ? def.emptyText : t('admin.crud.noMatch')}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        )}

        {filtered.length > PAGE_SIZE ? (
          <div className="pager">
            <span className="muted sm">
              {t('common.pageRange', {
                from: current * PAGE_SIZE + 1,
                to: Math.min((current + 1) * PAGE_SIZE, filtered.length),
                total: filtered.length,
              })}
            </span>
            <div className="actions">
              <button
                type="button"
                className="btn btn-sm"
                disabled={current === 0}
                onClick={() => setPage(current - 1)}
              >
                <ChevronLeft aria-hidden="true" />
                {t('common.previousPage')}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={current >= pages - 1}
                onClick={() => setPage(current + 1)}
              >
                {t('common.nextPage')}
                <ChevronRight aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}
      </div>

      <Modal
        open={form !== null}
        onClose={() => setForm(null)}
        wide
        title={form?.row ? def.editTitle : def.newTitle}
        sub={form?.row ? def.rowName(form.row) : def.subtitle}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setForm(null)}>
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form={formId}
              className="btn btn-primary"
              disabled={save.isPending}
            >
              {save.isPending ? t('common.loading') : t('common.save')}
            </button>
          </>
        }
      >
        <form id={formId} onSubmit={submit} noValidate>
          <div className="form-grid">
            {def.fields
              .filter((field) => !field.visible || field.visible(values))
              .map((field, index) => (
                <FieldInput
                  key={field.name}
                  field={field}
                  value={values[field.name]}
                  error={errors[field.name]}
                  autoFocus={index === 0}
                  onChange={(value) => setValues((old) => ({ ...old, [field.name]: value }))}
                  formId={formId}
                />
              ))}
          </div>
          {formError ? (
            <div className="alert" role="alert" style={{ marginTop: 14, marginBottom: 0 }}>
              {formError}
            </div>
          ) : null}
        </form>
      </Modal>

      <ConfirmModal
        open={toDelete !== null}
        title={t('admin.crud.deleteTitle')}
        body={toDelete ? t('admin.crud.deleteBody', { name: def.rowName(toDelete) }) : ''}
        confirmLabel={t('common.delete')}
        danger
        pending={remove.isPending}
        onConfirm={() => toDelete && remove.mutate(toDelete)}
        onClose={() => setToDelete(null)}
      />
    </div>
  )
}

function FieldInput({
  field,
  value,
  error,
  onChange,
  autoFocus,
  formId,
}: {
  field: FieldDef
  value: string | boolean | undefined
  error: string | undefined
  onChange: (value: string | boolean) => void
  autoFocus: boolean
  formId: string
}) {
  const { t } = useTranslation()
  const id = `${formId}-${field.name}`
  const describedBy = error || field.hint ? `${id}-note` : undefined
  const common = {
    id,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy,
    'data-autofocus': autoFocus ? true : undefined,
  }
  const text = typeof value === 'string' ? value : ''

  if (field.type === 'switch') {
    return (
      <div className="span2">
        <label className="check" htmlFor={id}>
          <input
            {...common}
            type="checkbox"
            checked={value === true}
            onChange={(event) => onChange(event.target.checked)}
          />
          {field.label}
        </label>
      </div>
    )
  }

  let input
  if (field.type === 'select') {
    input = (
      <select
        {...common}
        className="field"
        value={text}
        onChange={(event) => onChange(event.target.value)}
      >
        {!field.required || text === '' ? (
          <option value="">{field.placeholder ?? t('common.select')}</option>
        ) : null}
        {field.options?.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    )
  } else if (field.type === 'textarea') {
    input = (
      <textarea
        {...common}
        className="field"
        value={text}
        maxLength={field.maxLength}
        placeholder={field.placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    )
  } else {
    input = (
      <input
        {...common}
        className="field"
        type={
          field.type === 'datetime' ? 'datetime-local' : field.type === 'date' ? 'date' : 'text'
        }
        inputMode={field.type === 'number' ? 'decimal' : undefined}
        value={text}
        maxLength={field.maxLength}
        placeholder={field.placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    )
  }

  return (
    <div className={cn((field.span || field.type === 'textarea') && 'span2')}>
      <label className="lbl" htmlFor={id}>
        {field.label}
        {field.required ? (
          <span className="req" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      {input}
      {error ? (
        <div className="err" id={`${id}-note`}>
          {error}
        </div>
      ) : field.hint ? (
        <div className="hint" id={`${id}-note`}>
          {field.hint}
        </div>
      ) : null}
    </div>
  )
}
