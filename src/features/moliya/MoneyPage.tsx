import {
  ArrowLeftRight,
  ArrowRight,
  Banknote,
  Bot,
  Check,
  CreditCard,
  Download,
  Image as ImageIcon,
  Pencil,
  Plus,
  Repeat,
  Search,
  Settings2,
  TrendingDown,
  TrendingUp,
  Trash2,
  X,
} from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { SectionHead, Seg, Skel } from '@/features/admin/kit'
import { ReasonModal } from '@/features/panels/components/shared'
import { useToast } from '@/features/admin/toast'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { groupByCategory, METHODS, type Method } from '@/features/finance/calc'
import { useFinanceCategories, type Span } from '@/features/finance/queries'
import { useLanguage } from '@/i18n/useLanguage'
import { FLOW_COLORS } from '@/lib/chart-colors'
import {
  addDays,
  dateFromKey,
  formatDateTime,
  formatDayMonth,
  isDateKey,
  monthStartKey,
  toDateKey,
  weekStartKey,
} from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { decimalToInput, parseDecimal, validateDecimal } from '@/lib/validation'
import { autoShare } from './calc'
import { MoneyForm } from './MoneyForm'
import { ReceiptView } from './ReceiptView'
import { RulesModal, ServicesModal, SourcesModal } from './MoneySetup'
import './moliya.css'
import { useDeleteMoney, useMoney, useMoneyPanel, useResolveDraft } from './queries'
import { ServiceButtons } from './QuickIncome'
import { useCategoryName } from './texts'
import type { MoneyDraft, MoneyEntry, MoneyKind } from './types'

type Range = 'today' | 'week' | 'month' | 'previous' | 'custom'
const RANGES: readonly Range[] = ['today', 'week', 'month', 'previous', 'custom']
const PAGE = 50

function spanOf(range: Range, today: string, custom: Span): Span {
  const now = dateFromKey(today)
  if (range === 'today') return { from: today, to: today }
  if (range === 'week') return { from: weekStartKey(now), to: today }
  if (range === 'previous') {
    return {
      from: monthStartKey(now, 1),
      to: toDateKey(addDays(dateFromKey(monthStartKey(now)), -1)),
    }
  }
  if (
    range === 'custom' &&
    isDateKey(custom.from) &&
    isDateKey(custom.to) &&
    custom.from <= custom.to
  ) {
    return custom
  }
  return { from: monthStartKey(now), to: today }
}

// ── Tasdiq kutayotganlar ────────────────────────────────────────────────────

function DraftRow({ draft, category }: { draft: MoneyDraft; category: string }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const resolve = useResolveDraft()
  const [amount, setAmount] = useState(decimalToInput(draft.amount, 2))
  const [method, setMethod] = useState<Method>(draft.method)
  const error = validateDecimal(amount, {
    required: true,
    positive: true,
    max: 10_000_000_000,
    decimals: 2,
  })
  const run = (save: boolean) =>
    resolve.mutate(
      {
        id: draft.id,
        save,
        amount: save ? parseDecimal(amount) : null,
        method: save ? method : null,
      },
      {
        onSuccess: () => toast(t(save ? 'money.drafts.saved' : 'money.drafts.skipped')),
        onError: (err) => toast(t(`errors.${toAppError(err).code}`), true),
      },
    )
  return (
    <li>
      <span>
        <strong>{draft.name}</strong>
        <span className="muted sm">
          {formatDayMonth(dateFromKey(draft.day), language)} · {category}
        </span>
      </span>
      <input
        className="field num"
        inputMode="decimal"
        aria-label={`${t('money.form.amount')}: ${draft.name}`}
        aria-invalid={error !== null || undefined}
        value={amount}
        onChange={(event) => setAmount(event.target.value)}
      />
      <select
        className="field"
        aria-label={`${t('money.form.method')}: ${draft.name}`}
        value={method}
        onChange={(event) => setMethod(event.target.value as Method)}
      >
        {METHODS.map((item) => (
          <option key={item} value={item}>
            {t(`paymentMethods.${item}`)}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="btn btn-sm btn-primary"
        disabled={error !== null || resolve.isPending}
        onClick={() => run(true)}
      >
        <Check aria-hidden="true" />
        {t('money.drafts.save')}
      </button>
      <button
        type="button"
        className="btn btn-sm"
        disabled={resolve.isPending}
        onClick={() => run(false)}
      >
        <X aria-hidden="true" />
        {t('money.drafts.skip')}
      </button>
    </li>
  )
}

const SOURCE_ICON = { service: Bot, rule: Repeat, terminal: CreditCard, payroll: Bot } as const
const METHOD_ICON = { cash: Banknote, card: CreditCard, transfer: ArrowLeftRight } as const

/** Kirimlar yoki Xarajatlar: tez yozish, avtomatik yozuvlar, ro'yxat va toifalar bo'yicha tahlil */
export function MoneyPage({ kind, admin = false }: { kind: MoneyKind; admin?: boolean }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const profile = useCurrentProfile()
  const today = toDateKey(useNow())
  const [range, setRange] = useState<Range>('month')
  const [custom, setCustom] = useState<Span>({ from: today, to: today })
  const span = spanOf(range, today, custom)
  const entries = useMoney(kind, span)
  const panel = useMoneyPanel()
  const allCategories = useFinanceCategories()
  const remove = useDeleteMoney(kind)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [method, setMethod] = useState<Method | ''>('')
  const [origin, setOrigin] = useState<'' | 'auto' | 'manual'>('')
  const [limit, setLimit] = useState(PAGE)
  // Tezkor amaldan ("+" → Xarajat) "?new=1" bilan kelsa — forma darrov ochiq
  const [form, setForm] = useState<{ entry: MoneyEntry | null } | null>(() =>
    new URLSearchParams(window.location.search).get('new') ? { entry: null } : null,
  )
  const [setup, setSetup] = useState<'services' | 'rules' | 'sources' | null>(null)
  const [deleting, setDeleting] = useState<MoneyEntry | null>(null)
  const [viewing, setViewing] = useState<MoneyEntry | null>(null)
  const categories = (allCategories.data ?? []).filter((item) => item.type === kind)
  const categoryName = useCategoryName(categories)
  const canAdd = can(profile, 'finance', 'create')
  const canEdit = can(profile, 'finance', 'edit')
  const canDelete = can(profile, 'finance', 'delete')
  const drafts = (panel.data?.drafts ?? []).filter((draft) => draft.type === kind)
  const services = panel.data?.services ?? []

  const list = entries.data ?? []
  const query = search.trim().toLowerCase()
  const shown = list.filter(
    (entry) =>
      (!category || entry.categoryId === category) &&
      (!method || entry.method === method) &&
      (!origin || (entry.source === 'manual') === (origin === 'manual')) &&
      (!query ||
        `${entry.description ?? ''} ${categoryName(entry.categoryId)} ${entry.employee ?? ''} ${entry.recipient ?? ''} ${entry.author ?? ''} ${entry.amount}`
          .toLowerCase()
          .includes(query)),
  )
  const total = shown.reduce((sum, entry) => sum + entry.amount, 0)
  const groups = groupByCategory(list)
  const top = Math.max(1, ...groups.map((group) => group.amount))
  const all = list.reduce((sum, entry) => sum + entry.amount, 0)
  const byMethod = (value: Method) =>
    list.filter((entry) => entry.method === value).reduce((sum, entry) => sum + entry.amount, 0)
  const days =
    Math.round((dateFromKey(span.to).getTime() - dateFromKey(span.from).getTime()) / 86_400_000) + 1
  const color = FLOW_COLORS[kind]
  const Icon = kind === 'income' ? TrendingUp : TrendingDown

  async function exportExcel() {
    try {
      const { exportXlsx } = await import('@/lib/xlsx')
      await exportXlsx(
        `${kind === 'income' ? 'kirimlar' : 'xarajatlar'}_${span.from}_${span.to}.xlsx`,
        [
          {
            name: t(`money.${kind}.title`),
            columns: [
              { header: t('money.form.time'), width: 18 },
              { header: t('money.form.category'), width: 24 },
              ...(kind === 'expense' ? [{ header: t('money.form.recipient'), width: 28 }] : []),
              { header: t('money.form.description'), width: 36 },
              { header: t('money.form.method'), width: 12 },
              { header: t('money.form.amount'), width: 16, numFmt: '#,##0' },
              { header: t('money.col.source'), width: 18 },
              { header: t('money.col.author'), width: 22 },
            ],
            rows: shown.map((entry) => [
              formatDateTime(new Date(entry.at), language),
              categoryName(entry.categoryId),
              ...(kind === 'expense' ? [entry.recipient ?? entry.employee] : []),
              (kind === 'expense'
                ? entry.description
                : [entry.employee, entry.description].filter(Boolean).join(' · ')) || null,
              t(`paymentMethods.${entry.method}`),
              entry.amount,
              t(`money.source.${entry.source}`),
              entry.author,
            ]),
          },
        ],
      )
    } catch {
      toast(t('excel.exportError'), true)
    }
  }

  const stats = [
    { label: t(`money.${kind}.total`), value: formatNumber(all) },
    { label: t('money.stat.average'), value: formatNumber(Math.round(all / Math.max(1, days))) },
    {
      label: t('money.stat.cash'),
      value: formatNumber(byMethod('cash')),
      hint: t('money.stat.other', { amount: formatNumber(all - byMethod('cash')) }),
    },
    {
      label: t('money.stat.auto'),
      value: `${autoShare(list)}%`,
      hint: t('money.stat.autoHint'),
    },
  ]

  return (
    <div className="view">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': color } as CSSProperties}>
          <div className="res-ico">
            <Icon aria-hidden="true" />
          </div>
          <div>
            {admin ? <div className="eyebrow">{t('admin.title')}</div> : null}
            <h1>{t(`money.${kind}.title`)}</h1>
            <p>{t(`money.${kind}.sub`)}</p>
          </div>
        </div>
        <div className="btn-row">
          <button
            type="button"
            className="btn"
            onClick={() => void exportExcel()}
            disabled={shown.length === 0}
          >
            <Download aria-hidden="true" />
            Excel
          </button>
          {canAdd ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setForm({ entry: null })}
              disabled={categories.length === 0}
            >
              <Plus aria-hidden="true" />
              {t(`money.${kind}.newTitle`)}
            </button>
          ) : null}
        </div>
      </div>

      {drafts.length > 0 ? (
        <section className="card ml-drafts">
          <SectionHead title={t('money.drafts.title')} sub={t('money.drafts.sub')} />
          <ul className="ml-rows">
            {drafts.map((draft) => (
              <DraftRow key={draft.id} draft={draft} category={categoryName(draft.categoryId)} />
            ))}
          </ul>
        </section>
      ) : null}

      {kind === 'income' && (services.some((item) => item.isActive) || canEdit) ? (
        <section className="card">
          <SectionHead
            title={t('money.services.quick')}
            sub={t('money.services.quickSub')}
            actions={
              canEdit ? (
                <button type="button" className="btn btn-sm" onClick={() => setSetup('services')}>
                  <Settings2 aria-hidden="true" />
                  {t('money.services.title')}
                </button>
              ) : null
            }
          />
          {services.some((item) => item.isActive) ? (
            canAdd ? (
              <ServiceButtons services={services} />
            ) : null
          ) : (
            <p className="muted">{t('money.services.empty')}</p>
          )}
        </section>
      ) : null}

      {canEdit ? (
        <div className="ml-auto">
          <button type="button" className="card" onClick={() => setSetup('rules')}>
            <Repeat aria-hidden="true" />
            <span>
              <strong>{t('money.rules.title')}</strong>
              <span className="muted sm">{t(`money.${kind}.rulesSub`)}</span>
            </span>
            <b>
              {
                (panel.data?.rules ?? []).filter((rule) => rule.type === kind && rule.isActive)
                  .length
              }
            </b>
          </button>
          {kind === 'income' && profile.role === 'admin' ? (
            <button type="button" className="card" onClick={() => setSetup('sources')}>
              <CreditCard aria-hidden="true" />
              <span>
                <strong>{t('money.sources.title')}</strong>
                <span className="muted sm">{t('money.sources.short')}</span>
              </span>
              <b>{(panel.data?.sources ?? []).filter((item) => item.incomeCategoryId).length}</b>
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="toolbar ml-toolbar">
        <Seg<Range>
          label={t('money.range.label')}
          value={range}
          onChange={(value) => {
            setRange(value)
            setLimit(PAGE)
          }}
          options={RANGES.map((value) => ({ value, label: t(`money.range.${value}`) }))}
        />
        {range === 'custom'
          ? (['from', 'to'] as const).map((side) => (
              <input
                key={side}
                type="date"
                className="field"
                aria-label={t(`money.range.${side}`)}
                max={today}
                value={custom[side]}
                onChange={(event) => setCustom({ ...custom, [side]: event.target.value })}
              />
            ))
          : null}
      </div>

      <div className="ad-grid mini-stats">
        {stats.map((item) => (
          <div key={item.label} className="card">
            <div className="stat-label">{item.label}</div>
            <div className="stat-value num">{entries.data ? item.value : '—'}</div>
            {item.hint ? <div className="muted sm">{item.hint}</div> : null}
          </div>
        ))}
      </div>

      <div className="ml-main">
        <section className="card">
          <SectionHead
            title={t('money.list.title')}
            sub={t('money.list.sum', {
              n: formatNumber(shown.length),
              amount: formatNumber(total),
            })}
          />
          <div className="toolbar ml-toolbar">
            <label className="ml-search">
              <Search aria-hidden="true" />
              <span className="sr-only">{t('money.list.search')}</span>
              <input
                className="field"
                type="search"
                placeholder={t('money.list.search')}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <select
              className="field"
              aria-label={t('money.form.category')}
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              <option value="">{t('money.list.allCategories')}</option>
              {categories.map((item) => (
                <option key={item.id} value={item.id}>
                  {categoryName(item.id)}
                </option>
              ))}
            </select>
            <select
              className="field"
              aria-label={t('money.form.method')}
              value={method}
              onChange={(event) => setMethod(event.target.value as Method | '')}
            >
              <option value="">{t('money.list.allMethods')}</option>
              {METHODS.map((item) => (
                <option key={item} value={item}>
                  {t(`paymentMethods.${item}`)}
                </option>
              ))}
            </select>
            <select
              className="field"
              aria-label={t('money.col.source')}
              value={origin}
              onChange={(event) => setOrigin(event.target.value as typeof origin)}
            >
              <option value="">{t('money.list.allSources')}</option>
              <option value="auto">{t('money.list.auto')}</option>
              <option value="manual">{t('money.source.manual')}</option>
            </select>
          </div>
          {entries.isPending ? (
            <Skel height={320} />
          ) : entries.isError ? (
            <div className="alert">{t(`errors.${toAppError(entries.error).code}`)}</div>
          ) : shown.length === 0 ? (
            <p className="muted">
              {t(list.length === 0 ? 'money.list.empty' : 'money.list.noMatch')}
            </p>
          ) : (
            <>
              <ul className="ml-entries">
                {shown.slice(0, limit).map((entry) => {
                  const Auto = entry.source === 'manual' ? null : SOURCE_ICON[entry.source]
                  const whom = entry.recipient ?? entry.employee
                  const MethodIcon = METHOD_ICON[entry.method]
                  return (
                    <li key={entry.id}>
                      <span>
                        <strong>{categoryName(entry.categoryId)}</strong>
                        {whom ? (
                          <span className="ml-whom">
                            <ArrowRight aria-hidden="true" />
                            {whom}
                          </span>
                        ) : null}
                        {entry.description ? <span>{entry.description}</span> : null}
                        <span className="muted sm">
                          {formatDateTime(new Date(entry.at), language)}
                          {entry.author ? ` · ${t('money.list.by', { name: entry.author })}` : ''}
                        </span>
                      </span>
                      {Auto ? (
                        <span className="badge badge-info">
                          <Auto aria-hidden="true" />
                          {t(`money.source.${entry.source}`)}
                        </span>
                      ) : null}
                      <span className="ml-sum">
                        <b className="num">
                          {kind === 'income' ? '+' : '−'}
                          {formatNumber(entry.amount)}
                        </b>
                        <span className={`ml-method m-${entry.method}`}>
                          <MethodIcon aria-hidden="true" />
                          {t(`paymentMethods.${entry.method}`)}
                        </span>
                      </span>
                      {entry.hasReceipt || canEdit || canDelete ? (
                        <span className="actions">
                          {entry.hasReceipt ? (
                            <button
                              type="button"
                              className="btn btn-sm btn-icon ml-receipt-btn"
                              onClick={() => setViewing(entry)}
                              aria-label={t('money.photo.open')}
                              title={t('money.photo.open')}
                            >
                              <ImageIcon aria-hidden="true" />
                            </button>
                          ) : null}
                          {canEdit ? (
                            <button
                              type="button"
                              className="btn btn-sm btn-icon"
                              onClick={() => setForm({ entry })}
                              aria-label={`${t('common.edit')}: ${categoryName(entry.categoryId)}, ${formatNumber(entry.amount)}`}
                            >
                              <Pencil aria-hidden="true" />
                            </button>
                          ) : null}
                          {canDelete ? (
                            <button
                              type="button"
                              className="btn btn-sm btn-icon btn-danger"
                              onClick={() => setDeleting(entry)}
                              aria-label={`${t('common.delete')}: ${categoryName(entry.categoryId)}, ${formatNumber(entry.amount)}`}
                            >
                              <Trash2 aria-hidden="true" />
                            </button>
                          ) : null}
                        </span>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
              {shown.length > limit ? (
                <button
                  type="button"
                  className="btn btn-sm ml-more"
                  onClick={() => setLimit(limit + PAGE)}
                >
                  {t('money.list.more', { n: shown.length - limit })}
                </button>
              ) : null}
            </>
          )}
        </section>

        <section className="card">
          <SectionHead title={t('money.groups.title')} sub={t('money.groups.sub')} />
          {groups.length === 0 ? (
            <p className="muted">{t('money.list.empty')}</p>
          ) : (
            <ul className="ml-groups" style={{ '--k': color } as CSSProperties}>
              {groups.map((group) => (
                <li key={group.categoryId}>
                  <button
                    type="button"
                    aria-pressed={category === group.categoryId}
                    onClick={() =>
                      setCategory(category === group.categoryId ? '' : group.categoryId)
                    }
                  >
                    <span>{categoryName(group.categoryId)}</span>
                    <b className="num">{formatNumber(group.amount)}</b>
                    <i aria-hidden="true">
                      <em style={{ width: `${(group.amount / top) * 100}%` }} />
                    </i>
                    <small className="muted">
                      {t('money.groups.line', {
                        percent: Math.round((group.amount / Math.max(1, all)) * 100),
                        n: group.count,
                      })}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {form ? (
        <MoneyForm
          kind={kind}
          entry={form.entry}
          categories={categories}
          initialCategory={category}
          onClose={() => setForm(null)}
        />
      ) : null}
      {setup === 'services' ? (
        <ServicesModal services={services} categories={categories} onClose={() => setSetup(null)} />
      ) : null}
      {setup === 'rules' ? (
        <RulesModal
          kind={kind}
          rules={(panel.data?.rules ?? []).filter((rule) => rule.type === kind)}
          categories={categories}
          onClose={() => setSetup(null)}
        />
      ) : null}
      {setup === 'sources' ? (
        <SourcesModal
          sources={panel.data?.sources ?? []}
          categories={categories}
          onClose={() => setSetup(null)}
        />
      ) : null}
      <ReceiptView
        entry={viewing}
        category={viewing ? categoryName(viewing.categoryId) : ''}
        onClose={() => setViewing(null)}
      />
      <ReasonModal
        open={deleting !== null}
        title={t('void.title')}
        sub={t('void.body', {
          name: deleting
            ? `${categoryName(deleting.categoryId)}, ${formatNumber(deleting.amount)}`
            : '',
        })}
        confirmLabel={t('void.confirm')}
        danger
        pending={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={(reason) =>
          deleting &&
          remove.mutate(
            { id: deleting.id, reason },
            {
              onSuccess: () => {
                setDeleting(null)
                toast(t('void.done'))
              },
              onError: (error) => {
                setDeleting(null)
                toast(t(`errors.${toAppError(error).code}`), true)
              },
            },
          )
        }
      />
    </div>
  )
}
