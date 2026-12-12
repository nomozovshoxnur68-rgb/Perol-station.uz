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
 *
 * appendUserAgent — sayt o'zini ilova ichida ochilganini biladi va "Ilovani yuklab oling"
 * taklifini ko'rsatmaydi (src/features/app-download/download.ts, APP_USER_AGENT).
 * Saytdagi yuklab olish fayli: public/download/zapravka-manager.apk (yangi APK yig'ilgach
 * android/app/build/outputs/apk/debug/app-debug.apk shu yerga ko'chiriladi).
 */
const config: CapacitorConfig = {
  appId: 'uz.zapravka.manager',
  appName: 'Zapravka Manager',
  webDir: 'dist',
  appendUserAgent: 'ZapravkaManagerApp',
  server: {
    url: process.env.ZAPRAVKA_APP_URL ?? 'https://perol-stationuz.vercel.app',
    errorPath: 'offline.html',
  },
  android: {
    allowMixedContent: false,
  },
}

export default config
