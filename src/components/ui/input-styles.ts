/**
 * Matn maydoni va tanlov ro'yxati (select) uchun umumiy uslub.
 * Telefonda (sensorli ekran yoki tor ekran) — 48 px balandlik va 16 px shrift: iPhone maydonni
 * bosganda sahifani kattalashtirmaydi, barmoq bilan bosish oson. Chet rangi fonga nisbatan ≥ 3:1.
 */
export const INPUT_CLASSES =
  'h-11 w-full rounded-xl border border-field-line bg-field px-3.5 text-sm text-ink placeholder:text-ink-faint ' +
  'pointer-coarse:h-12 pointer-coarse:text-base max-sm:h-12 max-sm:text-base ' +
  'transition-colors hover:border-ink-muted focus:border-brand focus:ring-2 focus:ring-brand/30 focus:outline-none ' +
  'disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-danger aria-invalid:focus:ring-danger/30'
