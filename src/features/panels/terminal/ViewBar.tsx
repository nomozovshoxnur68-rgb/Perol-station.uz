import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Tabs } from '@/features/admin/kit'
import { addDays, dateFromKey, toDateKey } from '@/lib/dates'
import type { Period, Section, TerminalView, ViewPatch } from './view'

const PERIODS: readonly Period[] = ['week', 'month', 'last30', 'previous', 'custom']

/** Bo'limlar va bitta davr boshqaruvi: hamma bo'lim shu davr (yoki kun) bo'yicha ishlaydi */
export function ViewBar({
  view,
  today,
  sections,
  onChange,
}: {
  view: TerminalView
  today: string
  sections: readonly Section[]
  /** replace — brauzer tarixiga yozilmaydi (kunlarni varaqlash) */
  onChange: (patch: ViewPatch, replace?: boolean) => void
}) {
  const { t } = useTranslation()
  const { day, section, span } = view
  const shift = (count: number) => {
    if (day) onChange({ day: toDateKey(addDays(dateFromKey(day), count)) }, true)
  }
  const pickDay = (value: string) => {
    if (value && value <= today) onChange({ day: value }, true)
  }

  return (
    <div className="tm-bar">
      <Tabs<Section>
        label={t('nav.terminal')}
        value={section}
        onChange={(next) => onChange({ section: next })}
        options={sections.map((value) => ({
          value,
          label: t(`panels.terminal.sections.${value}`),
        }))}
      />
      {day ? (
        <div className="tm-when">
          {section === 'entry' ? null : (
            <button type="button" className="btn btn-sm" onClick={() => onChange({ day: null })}>
              <ArrowLeft aria-hidden="true" />
              {t('panels.terminal.flow.back')}
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm btn-icon"
            aria-label={t('panels.terminal.flow.prev')}
            title={t('panels.terminal.flow.prev')}
            onClick={() => shift(-1)}
          >
            <ChevronLeft aria-hidden="true" />
          </button>
          <input
            type="date"
            className="field"
            value={day}
            max={today}
            aria-label={t('panels.day')}
            onChange={(event) => pickDay(event.target.value)}
          />
          <button
            type="button"
            className="btn btn-sm btn-icon"
            aria-label={t('panels.terminal.flow.next')}
            title={t('panels.terminal.flow.next')}
            disabled={day >= today}
            onClick={() => shift(1)}
          >
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
      ) : (
        <div className="tm-when">
          <select
            className="field"
            aria-label={t('admin.daily.range')}
            value={view.period}
            onChange={(event) => {
              const period = event.target.value as Period
              onChange(period === 'custom' ? { period, span } : { period }, true)
            }}
          >
            {PERIODS.map((value) => (
              <option key={value} value={value}>
                {t(`panels.terminal.periods.${value}`)}
              </option>
            ))}
          </select>
          {view.period === 'custom' ? (
            <>
              <input
                type="date"
                className="field"
                aria-label={t('cheques.filter.from')}
                value={span.from}
                max={today}
                onChange={(event) => {
                  const from = event.target.value
                  if (from && from <= today) onChange({ span: { ...span, from } }, true)
                }}
              />
              <span aria-hidden="true">–</span>
              <input
                type="date"
                className="field"
                aria-label={t('cheques.filter.to')}
                value={span.to}
                max={today}
                onChange={(event) => {
                  const to = event.target.value
                  if (to && to <= today) onChange({ span: { ...span, to } }, true)
                }}
              />
            </>
          ) : null}
        </div>
      )}
    </div>
  )
}
