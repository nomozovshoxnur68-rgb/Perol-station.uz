import { History } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import {
  addDays,
  dateFromKey,
  formatDateTime,
  fromTashkentInputValue,
  toDateKey,
  toTashkentInputValue,
} from '@/lib/dates'
import { useNow } from '@/lib/useNow'
import { isPastDay, useCanBackdate } from './when'

/**
 * Sana va vaqt maydoni, tez tanlash tugmalari bilan: "Hozir", "Kecha", "O'tgan oy oxiri".
 * Kassir va boshqa xodimlar uchun — faqat bugun (server ham shunday tekshiradi);
 * Administrator / Rahbar — istalgan o'tgan sana. Kelajakdagi vaqt tanlanmaydi.
 */
export function WhenInput({
  id,
  value,
  onChange,
  invalid,
  describedBy,
  disabled,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  invalid?: boolean
  describedBy?: string
  disabled?: boolean
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const now = useNow(60_000)
  const backdate = useCanBackdate()
  const todayKey = toDateKey(now)
  const nowValue = toTashkentInputValue(now)
  const time = /T(\d{2}:\d{2})$/.exec(value)?.[1] ?? nowValue.slice(11)
  const yesterday = `${toDateKey(addDays(dateFromKey(todayKey), -1))}T${time}`
  // O'tgan oyning oxirgi kuni, 23:59
  const monthEnd = `${toDateKey(addDays(dateFromKey(`${todayKey.slice(0, 7)}-01`), -1))}T23:59`
  const chips = [
    { key: 'now', label: t('when.now'), value: nowValue },
    ...(backdate
      ? [
          { key: 'yesterday', label: t('when.yesterday'), value: yesterday },
          { key: 'monthEnd', label: t('when.monthEnd'), value: monthEnd },
        ]
      : []),
  ]
  const picked = fromTashkentInputValue(value)
  const past = isPastDay(value, now)

  return (
    <div className="when-input">
      <input
        id={id}
        type="datetime-local"
        className="field"
        value={value}
        min={backdate ? undefined : `${todayKey}T00:00`}
        max={nowValue}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.value)}
      />
      <div className="when-chips" role="group" aria-label={t('when.quick')}>
        {chips.map((chip) => (
          <button
            key={chip.key}
            type="button"
            className={cn('when-chip', chip.key !== 'now' && value === chip.value && 'on')}
            disabled={disabled}
            onClick={() => onChange(chip.value)}
          >
            {chip.label}
          </button>
        ))}
      </div>
      {past && picked ? (
        <div className={cn('when-note', !backdate && 'is-bad')}>
          <History aria-hidden="true" />
          {backdate
            ? t('when.pastNote', { when: formatDateTime(picked, language, now) })
            : t('errors.onlyToday')}
        </div>
      ) : !backdate ? (
        <div className="hint">{t('when.onlyToday')}</div>
      ) : null}
    </div>
  )
}
