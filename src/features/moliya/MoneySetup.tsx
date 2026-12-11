import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal, Seg, Switch } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import type { FinanceCategory } from '@/features/finance/api'
import { METHODS, type Method } from '@/features/finance/calc'
import { Field } from '@/features/panels/components/Field'
import { useLanguage } from '@/i18n/useLanguage'
import { dateFromKey, formatDayMonth, formatWeekday, toDateKey } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { decimalToInput, parseDecimal, validateDecimal } from '@/lib/validation'
import { nextRuleDay } from './calc'
import {
  useDeleteRule,
  useDeleteService,
  useSaveRule,
  useSaveService,
  useSaveSourceCategory,
} from './queries'
import { useCategoryName, useRuleText } from './texts'
import {
  RULE_PERIODS,
  type MoneyKind,
  type MoneyRule,
  type RulePeriod,
  type Service,
  type TerminalIncomeSource,
} from './types'

function CategorySelect({
  id,
  categories,
  value,
  onChange,
}: {
  id: string
  categories: readonly FinanceCategory[]
  value: string
  onChange: (value: string) => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  return (
    <select
      id={id}
      className="field"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">{t('common.select')}</option>
      {categories
        .filter((item) => item.isActive || item.id === value)
        .map((item) => (
          <option key={item.id} value={item.id}>
            {language === 'ru' ? item.nameRu : item.nameUz}
          </option>
        ))}
    </select>
  )
}

const amountRule = { required: true, positive: true, decimals: 2 } as const

// ── Xizmatlar narxlari ──────────────────────────────────────────────────────

interface ServiceDraft {
  id: string | null
  name: string
  price: string
  categoryId: string
  sortOrder: number
  isActive: boolean
}

export function ServicesModal({
  services,
  categories,
  onClose,
}: {
  services: readonly Service[]
  categories: readonly FinanceCategory[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const profile = useCurrentProfile()
  const categoryName = useCategoryName(categories)
  const save = useSaveService()
  const remove = useDeleteService()
  const [draft, setDraft] = useState<ServiceDraft | null>(null)
  const [shown, setShown] = useState(false)
  const fail = (error: Error) => toast(t(`errors.${toAppError(error).code}`), true)
  const priceError = draft
    ? validateDecimal(draft.price, { ...amountRule, max: 1_000_000_000 })
    : null

  function open(value: ServiceDraft) {
    setShown(false)
    setDraft(value)
  }
  function submit() {
    if (!draft) return
    setShown(true)
    if (!draft.name.trim() || !draft.categoryId || priceError) return
    save.mutate(
      {
        id: draft.id,
        input: {
          name: draft.name.trim(),
          price: parseDecimal(draft.price) ?? 0,
          categoryId: draft.categoryId,
          sortOrder: draft.sortOrder,
          isActive: draft.isActive,
        },
      },
      {
        onSuccess: () => {
          setDraft(null)
          toast(t('admin.crud.updated'))
        },
        onError: fail,
      },
    )
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t('money.services.title')}
      sub={t('money.services.sub')}
      footer={
        <button type="button" className="btn" onClick={onClose}>
          {t('common.close')}
        </button>
      }
    >
      <ul className="ml-rows">
        {services.map((service) => (
          <li key={service.id} className={service.isActive ? undefined : 'off'}>
            <span>
              <strong>{service.name}</strong>
              <span className="muted sm">{categoryName(service.categoryId)}</span>
            </span>
            <b className="num">{formatNumber(service.price)}</b>
            <button
              type="button"
              className="btn btn-sm btn-icon"
              onClick={() => open({ ...service, price: decimalToInput(service.price, 2) })}
              aria-label={`${t('common.edit')}: ${service.name}`}
            >
              <Pencil aria-hidden="true" />
            </button>
            {can(profile, 'finance', 'delete') ? (
              <button
                type="button"
                className="btn btn-sm btn-icon btn-danger"
                disabled={remove.isPending}
                onClick={() =>
                  remove.mutate(service.id, {
                    onSuccess: () => toast(t('admin.crud.deleted')),
                    onError: fail,
                  })
                }
                aria-label={`${t('common.delete')}: ${service.name}`}
              >
                <Trash2 aria-hidden="true" />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {draft ? (
        <div className="box ml-edit">
          <div className="form-grid">
            <Field
              label={t('money.services.name')}
              required
              span
              error={shown && !draft.name.trim() ? t('validation.required') : null}
            >
              {(id) => (
                <input
                  id={id}
                  className="field"
                  maxLength={60}
                  placeholder={t('money.services.placeholder')}
                  value={draft.name}
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                />
              )}
            </Field>
            <Field
              label={t('money.services.price')}
              required
              error={shown && priceError ? t(`validation.${priceError}`) : null}
            >
              {(id) => (
                <input
                  id={id}
                  className="field"
                  inputMode="decimal"
                  value={draft.price}
                  onChange={(event) => setDraft({ ...draft, price: event.target.value })}
                />
              )}
            </Field>
            <Field
              label={t('money.form.category')}
              required
              error={shown && !draft.categoryId ? t('validation.required') : null}
            >
              {(id) => (
                <CategorySelect
                  id={id}
                  categories={categories}
                  value={draft.categoryId}
                  onChange={(categoryId) => setDraft({ ...draft, categoryId })}
                />
              )}
            </Field>
            {draft.id ? (
              <div className="span2 ml-switch">
                <Switch
                  checked={draft.isActive}
                  onChange={(isActive) => setDraft({ ...draft, isActive })}
                  label={t('money.services.active')}
                />
                <span>{t('money.services.active')}</span>
              </div>
            ) : null}
          </div>
          <div className="btn-row">
            <button type="button" className="btn btn-sm" onClick={() => setDraft(null)}>
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={submit}
              disabled={save.isPending}
            >
              {t('common.save')}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="btn btn-sm ml-add"
          onClick={() =>
            open({
              id: null,
              name: '',
              price: '',
              categoryId: categories.find((item) => item.isActive)?.id ?? '',
              sortOrder: services.length + 1,
              isActive: true,
            })
          }
        >
          <Plus aria-hidden="true" />
          {t('money.services.add')}
        </button>
      )}
    </Modal>
  )
}

// ── Takrorlanadigan yozuvlar ────────────────────────────────────────────────

type RuleDraft = Omit<MoneyRule, 'id' | 'amount' | 'endsOn'> & {
  id: string | null
  amount: string
  endsOn: string
}

export function RulesModal({
  kind,
  rules,
  categories,
  onClose,
}: {
  kind: MoneyKind
  rules: readonly MoneyRule[]
  categories: readonly FinanceCategory[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const profile = useCurrentProfile()
  const today = toDateKey(useNow())
  const ruleText = useRuleText()
  const categoryName = useCategoryName(categories)
  const save = useSaveRule()
  const remove = useDeleteRule()
  const [draft, setDraft] = useState<RuleDraft | null>(null)
  const [shown, setShown] = useState(false)
  const fail = (error: Error) => toast(t(`errors.${toAppError(error).code}`), true)
  const amountError = draft
    ? validateDecimal(draft.amount, { ...amountRule, max: 10_000_000_000 })
    : null
  const endError = Boolean(draft?.endsOn && draft.endsOn < draft.startsOn)

  function open(value: RuleDraft) {
    setShown(false)
    setDraft(value)
  }
  function submit() {
    if (!draft) return
    setShown(true)
    if (!draft.name.trim() || !draft.categoryId || !draft.startsOn || amountError || endError)
      return
    const { id, ...input } = draft
    save.mutate(
      {
        id,
        input: {
          ...input,
          name: input.name.trim(),
          amount: parseDecimal(input.amount) ?? 0,
          endsOn: input.endsOn || null,
        },
      },
      {
        onSuccess: () => {
          setDraft(null)
          toast(t('admin.crud.updated'))
        },
        onError: fail,
      },
    )
  }

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={t('money.rules.title')}
      sub={t(`money.${kind}.rulesSub`)}
      footer={
        <button type="button" className="btn" onClick={onClose}>
          {t('common.close')}
        </button>
      }
    >
      <ul className="ml-rows">
        {rules.map((rule) => {
          const next = nextRuleDay(rule, today)
          return (
            <li key={rule.id} className={rule.isActive ? undefined : 'off'}>
              <span>
                <strong>{rule.name}</strong>
                <span className="muted sm">
                  {[
                    categoryName(rule.categoryId),
                    ruleText(rule),
                    next
                      ? t('money.rules.next', { day: formatDayMonth(dateFromKey(next), language) })
                      : t('money.rules.stopped'),
                  ].join(' · ')}
                </span>
              </span>
              <span className={rule.auto ? 'badge badge-ok' : 'badge badge-info'}>
                {t(rule.auto ? 'money.rules.auto' : 'money.rules.confirm')}
              </span>
              <b className="num">{formatNumber(rule.amount)}</b>
              <button
                type="button"
                className="btn btn-sm btn-icon"
                onClick={() =>
                  open({
                    ...rule,
                    amount: decimalToInput(rule.amount, 2),
                    endsOn: rule.endsOn ?? '',
                  })
                }
                aria-label={`${t('common.edit')}: ${rule.name}`}
              >
                <Pencil aria-hidden="true" />
              </button>
              {can(profile, 'finance', 'delete') ? (
                <button
                  type="button"
                  className="btn btn-sm btn-icon btn-danger"
                  disabled={remove.isPending}
                  onClick={() =>
                    remove.mutate(rule.id, {
                      onSuccess: () => toast(t('admin.crud.deleted')),
                      onError: fail,
                    })
                  }
                  aria-label={`${t('common.delete')}: ${rule.name}`}
                >
                  <Trash2 aria-hidden="true" />
                </button>
              ) : null}
            </li>
          )
        })}
      </ul>
      {rules.length === 0 && !draft ? <p className="muted">{t('money.rules.empty')}</p> : null}
      {draft ? (
        <div className="box ml-edit">
          <div className="form-grid">
            <Field
              label={t('money.rules.name')}
              required
              error={shown && !draft.name.trim() ? t('validation.required') : null}
            >
              {(id) => (
                <input
                  id={id}
                  className="field"
                  maxLength={80}
                  placeholder={t(`money.${kind}.rulePlaceholder`)}
                  value={draft.name}
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                />
              )}
            </Field>
            <Field
              label={t('money.form.category')}
              required
              error={shown && !draft.categoryId ? t('validation.required') : null}
            >
              {(id) => (
                <CategorySelect
                  id={id}
                  categories={categories}
                  value={draft.categoryId}
                  onChange={(categoryId) => setDraft({ ...draft, categoryId })}
                />
              )}
            </Field>
            <Field
              label={t('money.form.amount')}
              required
              error={shown && amountError ? t(`validation.${amountError}`) : null}
            >
              {(id) => (
                <input
                  id={id}
                  className="field"
                  inputMode="decimal"
                  value={draft.amount}
                  onChange={(event) => setDraft({ ...draft, amount: event.target.value })}
                />
              )}
            </Field>
            <Field label={t('money.form.method')}>
              {(id) => (
                <select
                  id={id}
                  className="field"
                  value={draft.method}
                  onChange={(event) => setDraft({ ...draft, method: event.target.value as Method })}
                >
                  {METHODS.map((item) => (
                    <option key={item} value={item}>
                      {t(`paymentMethods.${item}`)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <div>
              <div className="lbl">{t('money.rules.every')}</div>
              <Seg<RulePeriod>
                label={t('money.rules.every')}
                value={draft.every}
                onChange={(every) =>
                  setDraft({
                    ...draft,
                    every,
                    weekDay: draft.weekDay ?? 1,
                    monthDay: draft.monthDay ?? 1,
                  })
                }
                options={RULE_PERIODS.map((value) => ({
                  value,
                  label: t(`money.rules.period.${value}`),
                }))}
              />
            </div>
            {draft.every === 'day' ? (
              <div />
            ) : (
              <Field label={t('money.rules.when')}>
                {(id) =>
                  draft.every === 'week' ? (
                    <select
                      id={id}
                      className="field"
                      value={draft.weekDay ?? 1}
                      onChange={(event) =>
                        setDraft({ ...draft, weekDay: Number(event.target.value) })
                      }
                    >
                      {[1, 2, 3, 4, 5, 6, 7].map((day) => (
                        <option key={day} value={day}>
                          {formatWeekday(dateFromKey(`2024-01-0${day}`), language)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <select
                      id={id}
                      className="field"
                      value={draft.monthDay ?? 1}
                      onChange={(event) =>
                        setDraft({ ...draft, monthDay: Number(event.target.value) })
                      }
                    >
                      {Array.from({ length: 31 }, (_, index) => index + 1).map((day) => (
                        <option key={day} value={day}>
                          {day === 31
                            ? t('money.rules.text.monthEnd')
                            : t('money.rules.text.month', { n: day })}
                        </option>
                      ))}
                    </select>
                  )
                }
              </Field>
            )}
            <Field
              label={t('money.rules.startsOn')}
              required
              error={shown && !draft.startsOn ? t('validation.required') : null}
            >
              {(id) => (
                <input
                  id={id}
                  type="date"
                  className="field"
                  value={draft.startsOn}
                  onChange={(event) => setDraft({ ...draft, startsOn: event.target.value })}
                />
              )}
            </Field>
            <Field
              label={t('money.rules.endsOn')}
              hint={t('money.rules.endsHint')}
              error={endError ? t('money.rules.endError') : null}
            >
              {(id) => (
                <input
                  id={id}
                  type="date"
                  className="field"
                  min={draft.startsOn}
                  value={draft.endsOn}
                  onChange={(event) => setDraft({ ...draft, endsOn: event.target.value })}
                />
              )}
            </Field>
            <div className="span2 ml-switch">
              <Switch
                checked={draft.auto}
                onChange={(auto) => setDraft({ ...draft, auto })}
                label={t('money.rules.autoTitle')}
              />
              <span>
                <strong>{t('money.rules.autoTitle')}</strong>
                <span className="muted sm">
                  {t(draft.auto ? 'money.rules.autoHint' : 'money.rules.confirmHint')}
                </span>
              </span>
            </div>
            {draft.id ? (
              <div className="span2 ml-switch">
                <Switch
                  checked={draft.isActive}
                  onChange={(isActive) => setDraft({ ...draft, isActive })}
                  label={t('money.rules.active')}
                />
                <span>{t('money.rules.active')}</span>
              </div>
            ) : null}
          </div>
          <div className="btn-row">
            <button type="button" className="btn btn-sm" onClick={() => setDraft(null)}>
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={submit}
              disabled={save.isPending}
            >
              {t('common.save')}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="btn btn-sm ml-add"
          onClick={() =>
            open({
              id: null,
              type: kind,
              categoryId: '',
              name: '',
              amount: '',
              method: 'cash',
              every: 'month',
              weekDay: null,
              monthDay: 1,
              startsOn: today,
              endsOn: '',
              auto: false,
              isActive: true,
            })
          }
        >
          <Plus aria-hidden="true" />
          {t('money.rules.add')}
        </button>
      )}
    </Modal>
  )
}

// ── Terminaldan avtomatik kirim ─────────────────────────────────────────────

export function SourcesModal({
  sources,
  categories,
  onClose,
}: {
  sources: readonly TerminalIncomeSource[]
  categories: readonly FinanceCategory[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const save = useSaveSourceCategory()
  return (
    <Modal
      open
      onClose={onClose}
      title={t('money.sources.title')}
      sub={t('money.sources.sub')}
      footer={
        <button type="button" className="btn" onClick={onClose}>
          {t('common.close')}
        </button>
      }
    >
      {sources.length === 0 ? (
        <p className="muted">{t('money.sources.empty')}</p>
      ) : (
        <ul className="ml-rows">
          {sources.map((source) => (
            <li key={source.id} className={source.isActive ? undefined : 'off'}>
              <span>
                <strong>{source.name}</strong>
                <span className="muted sm">
                  {t(source.incomeCategoryId ? 'money.sources.on' : 'money.sources.off')}
                </span>
              </span>
              <select
                className="field"
                aria-label={`${t('money.form.category')}: ${source.name}`}
                disabled={save.isPending}
                value={source.incomeCategoryId ?? ''}
                onChange={(event) =>
                  save.mutate(
                    { id: source.id, categoryId: event.target.value || null },
                    {
                      onSuccess: () => toast(t('admin.crud.updated')),
                      onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
                    },
                  )
                }
              >
                <option value="">{t('money.sources.fuel')}</option>
                {categories
                  .filter((item) => item.isActive || item.id === source.incomeCategoryId)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {language === 'ru' ? item.nameRu : item.nameUz}
                    </option>
                  ))}
              </select>
            </li>
          ))}
        </ul>
      )}
      <div className="alert info">{t('money.sources.note')}</div>
    </Modal>
  )
}
