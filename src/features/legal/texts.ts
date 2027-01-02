/**
 * Maxfiylik siyosati va foydalanish shartlari matni (o'zbekcha va ruscha).
 * Matn tizim haqiqatda nima qilishiga mos bo'lishi kerak: yangi ma'lumot turi yoki yangi xizmat
 * (masalan, boshqa AI yoki xarita) qo'shilsa — shu yerni ham yangilang va UPDATED sanasini o'zgartiring.
 */

import { LEGAL_TITLES, type LegalKind, type LegalLang } from './links'

export interface LegalSection {
  title: string
  paragraphs?: string[]
  items?: string[]
}

export interface LegalDoc {
  title: string
  intro: string
  sections: LegalSection[]
}

/** Oxirgi o'zgartirilgan sana (YYYY-MM-DD) */
export const LEGAL_UPDATED = '2027-01-02'

const privacyUz: LegalDoc = {
  title: LEGAL_TITLES.privacy.uz,
  intro:
    'Zapravka Manager — yoqilgʻi quyish shoxobchasini boshqarish tizimi (sayt va telefon ilovasi). Bu sahifada tizim qanday shaxsiy maʼlumotlarni yigʻishi, ulardan nima uchun foydalanishi, kimga uzatishi va siz qanday huquqlarga ega ekaningiz yozilgan. Maʼlumotlar egasi — tizimdan foydalanayotgan zapravka maʼmuriyati.',
  sections: [
    {
      title: '1. Qanday maʼlumotlar yigʻiladi',
      items: [
        'Mijozlar: email, ism, parol (faqat shifrlangan koʻrinishda), Google orqali kirilsa — Google akkauntidagi ism va email; oʻzingiz qoʻshgan mashina davlat raqamlari (5 tagacha) va ular boʻyicha tashriflar soni.',
        'Xodimlar: ism, telefon, lavozim, tugʻilgan sana, shaxsni tasdiqlovchi hujjat maʼlumotlari, rasm, ish haqi va toʻlovlar, smenalar, bajarilgan ishlar jurnali.',
        'Ish yozuvlari: sotuvlar, kirim-chiqim, kassa, terminal toʻlovlari (karta raqami faqat yashirilgan koʻrinishda, masalan 8600 **** 1234), yoqilgʻi qabuli va oʻlchovlar — kim va qachon kiritgani bilan.',
        'Kameralar: kirgan mashinaning davlat raqami va vaqti. Rasmlar bazada saqlanmaydi, yuz tanilmaydi.',
        'AI yordamchi: xodim yozgan (yoki aytgan) xabarlar va AI javoblari — xodimning oʻzi oʻchirmaguncha saqlanadi.',
        'Xavfsizlik: tizimga kirish vaqti, IP manzil va brauzer turi; ikki bosqichli himoya (2FA) holati.',
      ],
    },
    {
      title: '2. Nima uchun foydalaniladi',
      items: [
        'Xizmat koʻrsatish: narxlar, manzillar va tashriflar statistikasini koʻrsatish, xodimlarning ish joyi.',
        'Hisob-kitob va nazorat: daromad, xarajat, kassa va bank tushumlarini toʻgʻri yuritish, yozuvlarni qalbakilashtirishning oldini olish.',
        'Xavfsizlik: begona kirishni aniqlash va toʻxtatish.',
        'Maʼlumotlar reklama uchun ishlatilmaydi va sotilmaydi.',
      ],
    },
    {
      title: '3. Kimga uzatiladi',
      paragraphs: [
        'Maʼlumotlar faqat tizim ishlashi uchun zarur boʻlgan xizmatlarga, zarur hajmda uzatiladi:',
      ],
      items: [
        'Supabase — maʼlumotlar bazasi va tizimga kirish.',
        'Vercel — sayt joylashgan server.',
        'OpenAI (ChatGPT) va Anthropic (Claude AI) — hisobotlarni, smena va oylikni tahlil qilish, chek va kamera rasmidan davlat raqamini oʻqish va AI yordamchi (bittasi asosiy, ikkinchisi zaxira). Xodimlarning ismi AIʼga yuborilmaydi; rasm faqat oʻqish uchun yuboriladi va saqlanmaydi; AI yordamchiga xodimning oʻz xabari va unga ruxsat berilgan raqamlar boradi.',
        'Ovoz bilan aytish (AI yordamchida, ixtiyoriy) — brauzerning nutqni tanish xizmati (masalan, Chrome’da Google). Ovoz bizda saqlanmaydi, faqat matni yuboriladi.',
        'Telegram — faqat rahbar saytga Telegram bot ulaganda: botga yuborilgan xabar va rasmlar Telegram orqali keladi, ularni oʻqish uchun AI xizmatiga uzatiladi.',
        'Google — faqat “Google orqali kirish” tanlanganda.',
        'Microsoft — faqat Excel Online ulanganda: fayllar foydalanuvchining oʻz OneDrive’ida saqlanadi.',
        'OpenStreetMap va Open-Meteo — xarita va ob-havo; ularga shaxsiy maʼlumot yuborilmaydi.',
        'Qonunda belgilangan hollarda — vakolatli davlat organlariga.',
      ],
    },
    {
      title: '4. Qancha muddat saqlanadi',
      items: [
        'Mijoz akkaunti — oʻchirishni soʻraguningizcha.',
        'Hisob-kitob yozuvlari buxgalteriya hujjati sifatida saqlanadi: ular oʻchirilmaydi, notoʻgʻrisi sabab koʻrsatilib bekor qilinadi.',
        'Kameralar koʻrgan ish qaydlari — 90 kun.',
        'Kirish tarixi — xavfsizlik uchun zarur muddat davomida.',
      ],
    },
    {
      title: '5. Sizning huquqlaringiz',
      items: [
        'Oʻzingiz haqingizdagi maʼlumotlarni koʻrish va notoʻgʻrisini tuzattirish.',
        'Mijoz akkauntini va unga bogʻliq maʼlumotlarni oʻchirishni soʻrash (qonun boʻyicha saqlanishi shart boʻlgan hisob-kitob hujjatlaridan tashqari).',
        'Rozilikni qaytarib olish; Google orqali kirish ruxsatini Google akkauntingiz sozlamalarida istalgan vaqtda bekor qilish mumkin.',
      ],
    },
    {
      title: '6. Xavfsizlik',
      items: [
        'Barcha ulanishlar shifrlangan (HTTPS).',
        'Har bir xodim faqat oʻz ishiga kerakli boʻlimlarni koʻradi; har bir shoxobchaning maʼlumoti alohida saqlanadi.',
        'Administrator ikki bosqichli himoya (2FA) bilan kiradi.',
        'Har bir yozuv muhrlanadi: bazada qoʻlda oʻzgartirish ham koʻrinib qoladi.',
      ],
    },
    {
      title: '7. Cookie va brauzer xotirasi',
      paragraphs: [
        'Tizim reklama yoki kuzatuv cookie’laridan foydalanmaydi. Brauzer xotirasida kirish sessiyasi, tanlangan til, mavzu va oxirgi tanlangan shoxobcha saqlanadi. Ishga oid maʼlumotlar (sotuvlar, hisobotlar va boshqalar) qurilmada saqlab qoʻyilmaydi — har safar serverdan oʻqiladi.',
      ],
    },
    {
      title: '8. Google maʼlumotlari',
      paragraphs: [
        'Google orqali kirishda tizim faqat ismingiz va emailingizni oladi va ulardan faqat sizni tanish uchun foydalanadi. Google’dan olingan maʼlumotlardan foydalanish Google API Services User Data Policy, jumladan Limited Use talablariga mos keladi.',
      ],
    },
    {
      title: '9. Oʻzgarishlar',
      paragraphs: [
        'Siyosat oʻzgarsa, yangi matn shu sahifada eʼlon qilinadi va yuqoridagi sana yangilanadi.',
      ],
    },
  ],
}

const privacyRu: LegalDoc = {
  title: LEGAL_TITLES.privacy.ru,
  intro:
    'Zapravka Manager — система управления автозаправочной станцией (сайт и мобильное приложение). На этой странице описано, какие персональные данные собирает система, зачем они используются, кому передаются и какие у вас есть права. Владелец данных — администрация заправки, которая пользуется системой.',
  sections: [
    {
      title: '1. Какие данные собираются',
      items: [
        'Клиенты: email, имя, пароль (только в зашифрованном виде), при входе через Google — имя и email из аккаунта Google; добавленные вами госномера машин (до 5) и число посещений по ним.',
        'Сотрудники: имя, телефон, должность, дата рождения, данные документа, удостоверяющего личность, фото, зарплата и выплаты, смены, журнал выполненных работ.',
        'Рабочие записи: продажи, приход и расход, касса, оплаты через терминал (номер карты только в скрытом виде, например 8600 **** 1234), приём топлива и замеры — с указанием, кто и когда их внёс.',
        'Камеры: госномер въехавшей машины и время. Снимки в базе не хранятся, лица не распознаются.',
        'AI-помощник: сообщения, которые сотрудник написал (или сказал), и ответы AI — хранятся, пока сотрудник сам их не удалит.',
        'Безопасность: время входа в систему, IP-адрес и тип браузера; состояние двухфакторной защиты (2FA).',
      ],
    },
    {
      title: '2. Для чего используются',
      items: [
        'Оказание услуг: показ цен, адресов и статистики посещений, рабочие места сотрудников.',
        'Учёт и контроль: правильный учёт выручки, расходов, кассы и поступлений от банков, защита записей от подделки.',
        'Безопасность: обнаружение и пресечение чужого входа.',
        'Данные не используются для рекламы и не продаются.',
      ],
    },
    {
      title: '3. Кому передаются',
      paragraphs: [
        'Данные передаются только сервисам, без которых система не работает, и только в нужном объёме:',
      ],
      items: [
        'Supabase — база данных и вход в систему.',
        'Vercel — сервер, на котором размещён сайт.',
        'OpenAI (ChatGPT) и Anthropic (Claude AI) — анализ отчётов, смен и зарплаты, чтение чеков и госномера по снимку камеры и AI-помощник (один основной, второй запасной). Имена сотрудников в AI не передаются; снимок отправляется только для чтения и не хранится; AI-помощник получает сообщение сотрудника и только те цифры, которые ему разрешено видеть.',
        'Голосовой ввод (в AI-помощнике, по желанию) — служба распознавания речи браузера (например, Google в Chrome). Голос у нас не хранится, отправляется только текст.',
        'Telegram — только если руководитель подключил к сайту Telegram-бота: сообщения и снимки, отправленные боту, приходят через Telegram и передаются AI-сервису для чтения.',
        'Google — только если выбран «Вход через Google».',
        'Microsoft — только при подключении Excel Online: файлы хранятся в собственном OneDrive пользователя.',
        'OpenStreetMap и Open-Meteo — карта и погода; персональные данные им не передаются.',
        'В случаях, предусмотренных законом, — уполномоченным государственным органам.',
      ],
    },
    {
      title: '4. Сколько хранятся',
      items: [
        'Аккаунт клиента — пока вы не попросите его удалить.',
        'Учётные записи хранятся как бухгалтерские документы: они не удаляются, ошибочные отменяются с указанием причины.',
        'Заметки камер о работе — 90 дней.',
        'История входов — столько, сколько нужно для безопасности.',
      ],
    },
    {
      title: '5. Ваши права',
      items: [
        'Получить сведения о своих данных и исправить неверные.',
        'Попросить удалить аккаунт клиента и связанные с ним данные (кроме учётных документов, которые по закону нужно хранить).',
        'Отозвать согласие; доступ для входа через Google можно в любой момент отключить в настройках аккаунта Google.',
      ],
    },
    {
      title: '6. Безопасность',
      items: [
        'Все соединения зашифрованы (HTTPS).',
        'Каждый сотрудник видит только нужные для своей работы разделы; данные каждого филиала хранятся отдельно.',
        'Администратор входит с двухфакторной защитой (2FA).',
        'Каждая запись запечатывается: ручное изменение прямо в базе тоже становится видно.',
      ],
    },
    {
      title: '7. Cookie и память браузера',
      paragraphs: [
        'Система не использует рекламные и отслеживающие cookie. В памяти браузера хранятся сессия входа, выбранный язык, тема и последний выбранный филиал. Рабочие данные (продажи, отчёты и прочее) на устройстве не сохраняются — каждый раз читаются с сервера.',
      ],
    },
    {
      title: '8. Данные Google',
      paragraphs: [
        'При входе через Google система получает только ваше имя и email и использует их только для того, чтобы узнать вас. Использование данных, полученных от Google, соответствует Google API Services User Data Policy, включая требования Limited Use.',
      ],
    },
    {
      title: '9. Изменения',
      paragraphs: [
        'Если политика изменится, новый текст будет опубликован на этой странице, а дата вверху — обновлена.',
      ],
    },
  ],
}

const termsUz: LegalDoc = {
  title: LEGAL_TITLES.terms.uz,
  intro:
    'Zapravka Manager’dan (sayt va telefon ilovasi) foydalanish orqali siz quyidagi shartlarga rozilik bildirasiz.',
  sections: [
    {
      title: '1. Xizmat',
      paragraphs: [
        'Tizim zapravka xodimlariga sotuv, kassa, terminal, yoqilgʻi va jamoani yuritishga, mijozlarga esa narxlar, manzillar va tashriflarni koʻrishga yordam beradi. Mijozlar uchun koʻrsatilgan narx va holat maʼlumot uchun: yakuniy narx — shoxobchadagi narx.',
      ],
    },
    {
      title: '2. Akkaunt',
      items: [
        'Xodim akkauntini administrator yaratadi; mijoz oʻzi roʻyxatdan oʻtadi.',
        'Parolingizni hech kimga bermang. Akkauntingiz orqali qilingan ishlar uchun siz javobgarsiz.',
        'Administrator qoidabuzarlik boʻlsa, akkauntni toʻxtatishi mumkin.',
      ],
    },
    {
      title: '3. Yozuvlar va nazorat',
      items: [
        'Kiritilgan yozuvlar oʻchirilmaydi; notoʻgʻri yozuv sababi bilan bekor qilinadi va izi qoladi.',
        'Har bir harakat kim va qachon qilgani bilan saqlanadi.',
        'Kamera va AI ogohlantirishlari tekshirish uchun sabab, aybning isboti emas.',
      ],
    },
    {
      title: '4. Taqiqlanadi',
      items: [
        'Boshqa birovning akkauntidan foydalanish yoki ruxsatsiz boʻlimlarga kirishga urinish.',
        'Ataylab notoʻgʻri maʼlumot kiritish yoki yozuvlarni qalbakilashtirish.',
        'Tizim ishiga xalaqit beradigan harakatlar.',
      ],
    },
    {
      title: '5. Javobgarlik',
      paragraphs: [
        'Tizim imkon qadar uzluksiz ishlashi uchun choralar koʻriladi, lekin internet yoki tashqi xizmatlardagi uzilishlar boʻlishi mumkin. Tizim faqat internet bilan ishlaydi: aloqa uzilganda maʼlumot kiritib boʻlmaydi, aloqa tiklangach ish davom etadi.',
      ],
    },
    {
      title: '6. Oʻzgarishlar',
      paragraphs: [
        'Shartlar oʻzgarsa, yangi matn shu sahifada eʼlon qilinadi. Shundan keyin tizimdan foydalanish yangi shartlarga roziligingizni bildiradi.',
      ],
    },
  ],
}

const termsRu: LegalDoc = {
  title: LEGAL_TITLES.terms.ru,
  intro:
    'Пользуясь Zapravka Manager (сайтом и мобильным приложением), вы соглашаетесь со следующими условиями.',
  sections: [
    {
      title: '1. Сервис',
      paragraphs: [
        'Система помогает сотрудникам заправки вести продажи, кассу, терминал, топливо и команду, а клиентам — видеть цены, адреса и посещения. Цены и состояние, показанные клиентам, носят справочный характер: окончательная цена — на станции.',
      ],
    },
    {
      title: '2. Аккаунт',
      items: [
        'Аккаунт сотрудника создаёт администратор; клиент регистрируется сам.',
        'Никому не передавайте пароль. За действия, совершённые через ваш аккаунт, отвечаете вы.',
        'При нарушении правил администратор может приостановить аккаунт.',
      ],
    },
    {
      title: '3. Записи и контроль',
      items: [
        'Внесённые записи не удаляются; ошибочная запись отменяется с указанием причины, след остаётся.',
        'Каждое действие сохраняется с указанием, кто и когда его совершил.',
        'Предупреждения камер и AI — повод проверить, а не доказательство вины.',
      ],
    },
    {
      title: '4. Запрещено',
      items: [
        'Пользоваться чужим аккаунтом или пытаться войти в разделы без доступа.',
        'Намеренно вносить неверные данные или подделывать записи.',
        'Действия, мешающие работе системы.',
      ],
    },
    {
      title: '5. Ответственность',
      paragraphs: [
        'Мы стараемся, чтобы система работала без перерывов, но возможны сбои интернета или внешних сервисов. Система работает только с интернетом: при обрыве связи вносить данные нельзя, после восстановления работа продолжается.',
      ],
    },
    {
      title: '6. Изменения',
      paragraphs: [
        'Если условия изменятся, новый текст будет опубликован на этой странице. Дальнейшее использование системы означает согласие с новыми условиями.',
      ],
    },
  ],
}

export const LEGAL_DOCS: Record<LegalKind, Record<LegalLang, LegalDoc>> = {
  privacy: { uz: privacyUz, ru: privacyRu },
  terms: { uz: termsUz, ru: termsRu },
}
