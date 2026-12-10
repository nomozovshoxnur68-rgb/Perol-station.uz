/**
 * Uzun formada xato yuqorida qolib ketsa ham ko'rinsin: birinchi xato maydonga o'tadi.
 * Ekran yangilanib, maydonlar "xato" deb belgilangach ishlaydi (shuning uchun setTimeout).
 */
export function focusFirstError(form: HTMLElement) {
  setTimeout(() => {
    form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, 0)
}
