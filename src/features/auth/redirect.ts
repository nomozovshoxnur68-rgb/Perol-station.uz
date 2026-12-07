/**
 * Kirishdan keyin qayerga qaytish. Faqat ilovaning o'z sahifalariga ruxsat beriladi:
 * "?next=https://boshqa-sayt.uz" yoki "//boshqa-sayt.uz" kabi manzillar e'tiborsiz qoldiriladi
 * (aks holda yomon niyatli havola foydalanuvchini soxta saytga olib ketishi mumkin).
 */
export function safeRedirectPath(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return '/'
  if (raw === '/login' || raw.startsWith('/login?') || raw.startsWith('/login/')) return '/'
  return raw
}

/** Himoyalangan sahifadan login sahifasiga yo'naltirish manzili */
export function loginPathFor(pathname: string, search: string): string {
  const target = `${pathname}${search}`
  return target === '/' ? '/login' : `/login?next=${encodeURIComponent(target)}`
}

/** Ism yoki emaildan 1–2 harfli belgi: "Shoxnur Nomozov" → "SN" */
export function initialsOf(fullName: string, email: string | null): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean)
  const letters =
    words.length > 0
      ? words
          .slice(0, 2)
          .map((word) => Array.from(word)[0] ?? '')
          .join('')
      : (Array.from(email?.trim() ?? '')[0] ?? '?')
  return letters.toLocaleUpperCase()
}
