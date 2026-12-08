/** Ko'rsatkich kartalarining urg'u ranglari (StatCard va hisobot kartalari uchun) */
export type StatTone = 'blue' | 'green' | 'violet' | 'orange' | 'cyan' | 'rose'

/**
 * Admin paneldagidek: karta o'zi oq/qora, rang faqat belgi ostidagi yumshoq
 * "chip" va tendensiya chizig'ida. spark — yorug' va qorong'i fonda ham ko'rinadigan o'rta ton.
 */
export const STAT_TONES: Record<StatTone, { icon: string; spark: string }> = {
  blue: {
    icon: 'bg-blue-500/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400',
    spark: '#3b82f6',
  },
  green: {
    icon: 'bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400',
    spark: '#10b981',
  },
  violet: {
    icon: 'bg-violet-500/10 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400',
    spark: '#8b5cf6',
  },
  orange: {
    icon: 'bg-orange-500/10 text-orange-600 dark:bg-orange-500/15 dark:text-orange-400',
    spark: '#f97316',
  },
  cyan: {
    icon: 'bg-cyan-500/10 text-cyan-600 dark:bg-cyan-500/15 dark:text-cyan-400',
    spark: '#06b6d4',
  },
  rose: {
    icon: 'bg-rose-500/10 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400',
    spark: '#f43f5e',
  },
}
