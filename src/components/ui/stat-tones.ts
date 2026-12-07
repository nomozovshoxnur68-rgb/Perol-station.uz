/** Rangli ko'rsatkich kartalarining ranglari (StatCard va hisobot kartalari uchun) */
export type StatTone = 'blue' | 'green' | 'violet' | 'orange' | 'cyan' | 'rose'

/** Har bir rangdagi karta: fon gradienti, chet, belgi va tendensiya chizig'i rangi */
export const STAT_TONES: Record<
  StatTone,
  { card: string; icon: string; spark: string; glow: string }
> = {
  blue: {
    card: 'from-blue-600/50 via-blue-900/45 to-[#071235]/85 border-blue-400/30',
    icon: 'bg-blue-500/25 text-blue-200 ring-blue-300/25',
    spark: '#60a5fa',
    glow: 'shadow-[0_18px_44px_-20px_rgba(59,130,246,0.85)]',
  },
  green: {
    card: 'from-emerald-600/45 via-emerald-900/40 to-[#05201f]/85 border-emerald-400/30',
    icon: 'bg-emerald-500/25 text-emerald-200 ring-emerald-300/25',
    spark: '#34d399',
    glow: 'shadow-[0_18px_44px_-20px_rgba(16,185,129,0.75)]',
  },
  violet: {
    card: 'from-violet-600/50 via-violet-900/45 to-[#170c3d]/85 border-violet-400/30',
    icon: 'bg-violet-500/25 text-violet-200 ring-violet-300/25',
    spark: '#c084fc',
    glow: 'shadow-[0_18px_44px_-20px_rgba(139,92,246,0.85)]',
  },
  orange: {
    card: 'from-orange-600/45 via-orange-900/40 to-[#2a1208]/85 border-orange-400/30',
    icon: 'bg-orange-500/25 text-orange-200 ring-orange-300/25',
    spark: '#fb923c',
    glow: 'shadow-[0_18px_44px_-20px_rgba(249,115,22,0.75)]',
  },
  cyan: {
    card: 'from-cyan-600/40 via-cyan-900/40 to-[#04202b]/85 border-cyan-400/30',
    icon: 'bg-cyan-500/25 text-cyan-200 ring-cyan-300/25',
    spark: '#22d3ee',
    glow: 'shadow-[0_18px_44px_-20px_rgba(6,182,212,0.75)]',
  },
  rose: {
    card: 'from-rose-600/40 via-rose-900/40 to-[#2a0814]/85 border-rose-400/30',
    icon: 'bg-rose-500/25 text-rose-200 ring-rose-300/25',
    spark: '#fb7185',
    glow: 'shadow-[0_18px_44px_-20px_rgba(244,63,94,0.75)]',
  },
}
