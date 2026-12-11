import { useTranslation } from 'react-i18next'
import type { FinanceCategory } from '@/features/finance/api'
import { useLanguage } from '@/i18n/useLanguage'
import { dateFromKey, formatWeekday } from '@/lib/dates'
import type { MoneyRule } from './types'

/** Toifa nomi tanlangan tilda */
export function useCategoryName(categories: readonly FinanceCategory[]) {
  const language = useLanguage()
  return (id: string): string => {
    const category = categories.find((item) => item.id === id)
    return category ? (language === 'ru' ? category.nameRu : category.nameUz) : '—'
  }
}

/** "har oy 5-kuni", "har dushanba", "har kuni" */
export function useRuleText() {
  const { t } = useTranslation()
  const language = useLanguage()
  return (rule: Pick<MoneyRule, 'every' | 'weekDay' | 'monthDay'>): string => {
    if (rule.every === 'day') return t('money.rules.text.day')
    if (rule.every === 'week') {
      // 2024-01-01 — dushanba
      const day = dateFromKey(`2024-01-0${rule.weekDay ?? 1}`)
      return t('money.rules.text.week', { day: formatWeekday(day, language) })
    }
    return rule.monthDay === 31
      ? t('money.rules.text.monthEnd')
      : t('money.rules.text.month', { n: rule.monthDay ?? 1 })
  }
}
