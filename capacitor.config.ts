import type { CapacitorConfig } from '@capacitor/cli'

/**
 * Android ilova (APK) — Capacitor.
 *
 * Ilova saytning o'zini ochadi (server.url): /api funksiyalari, kirish va yangilanishlar saytdagi
 * kabi ishlaydi — sayt yangilansa, ilova ham o'zi yangilanadi (qayta o'rnatish shart emas).
 * Ilova faqat internet bilan ishlaydi (maʼlumotlar buzilmasligi uchun): ochilishda internet bo'lmasa —
 * ilova ichidagi offline.html ("Qayta urinish" tugmasi), ishlab turganda uzilsa — saytning o'zi
 * "Internet aloqasi yo'q" oynasini ko'rsatadi va aloqa tiklanguncha hech narsa saqlanmaydi.
 *
 * Boshqa manzil uchun (masalan, sinov sayti): ZAPRAVKA_APP_URL=https://... npx cap sync android
 * appId keyin o'zgartirilmaydi (Google Play ilovani shu nom bilan taniydi).
 */
const config: CapacitorConfig = {
  appId: 'uz.zapravka.manager',
  appName: 'Zapravka Manager',
  webDir: 'dist',
  server: {
    url: process.env.ZAPRAVKA_APP_URL ?? 'https://perol-stationuz.vercel.app',
    errorPath: 'offline.html',
  },
  android: {
    allowMixedContent: false,
  },
}

export default config
