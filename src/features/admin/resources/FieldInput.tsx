import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { WhenInput } from '../WhenInput'
import type { FieldDef } from './types'

/** Formaning bitta maydoni: yozuvi, kiritish joyi, xatosi yoki izohi */
export function FieldInput({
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
  } else if (field.type === 'datetime' && field.when) {
    input = (
      <WhenInput
        id={id}
        value={text}
        invalid={Boolean(error)}
        describedBy={describedBy}
        onChange={onChange}
      />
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
