/**
 * Ilova xatolari: server, tarmoq yoki baza xatosini foydalanuvchiga tushunarli
 * bitta kodga keltiramiz. Matni tarjima faylida: errors.<kod>.
 */

export type AppErrorCode =
  | 'notConfigured' // Supabase sozlanmagan (.env.local yo'q)
  | 'demo' // namuna rejimida bu amal ishlamaydi
  | 'network' // internet yo'q yoki server javob bermadi
  | 'forbidden' // ruxsat yo'q (RLS yoki rol)
  | 'lastAdmin' // oxirgi administratorni o'chirib bo'lmaydi
  | 'invalidInput' // bazadagi tekshiruvdan o'tmadi
  | 'weakPassword'
  | 'samePassword'
  | 'reauthenticate' // xavfsizlik uchun qayta kirish kerak
  | 'inUse' // yozuvga boshqa yozuvlar bog'langan, o'chirib bo'lmaydi
  | 'duplicate' // shunday nomli yozuv allaqachon bor
  | 'timeInFuture' // kelajakdagi vaqt kiritilgan
  | 'fuelUnavailable' // yoqilg'i turi topilmadi yoki faol emas
  | 'multiLineSale' // bir nechta yoqilg'i qatori bor sotuvni oddiy forma bilan o'zgartirib bo'lmaydi
  | 'migrationMissing' // bazaga yangi SQL migratsiya hali qo'shilmagan (funksiya yoki jadval yo'q)
  | 'serverMissing' // server funksiyasi (Edge Function) hali o'rnatilmagan yoki sozlanmagan
  | 'emailTaken' // bu email bilan akkaunt allaqachon bor
  | 'adminUnique' // admin faqat bitta bo'ladi — boshqa odamni admin qilib bo'lmaydi
  | 'mfaRequired' // bu amal uchun 2FA kodi bilan kirish kerak
  | 'onlyToday' // kassir faqat bugungi kunga kirita oladi
  | 'onlyYesterday' // kassir terminal to'lovini faqat bugun yoki kecha uchun kiritadi
  | 'receiptInvalid' // chekdagi summa yoki karta turi yaroqsiz
  | 'futureDay' // kelajakdagi kunga kiritib bo'lmaydi
  | 'quantityRequired' // miqdor kiritilmagan
  | 'noPrice' // yoqilg'i turining narxi qo'yilmagan
  | 'meterRequired' // kolonka hisoblagichining ko'rsatkichi kiritilmagan
  | 'meterNotIncreased' // yangi ko'rsatkich oldingisidan katta emas
  | 'meterOrder' // kolonkada undan keyingi ko'rsatkich bor
  | 'pumpTankMismatch' // kolonka boshqa yoqilg'idagi rezervuarga ulanmoqda
  | 'meterHasLater' // faqat kolonkaning eng oxirgi ko'rsatkichini tuzatish mumkin
  | 'meterOverlapPrev' // boshlang'ich ko'rsatkich oldingi yozuvning yakuniysidan kichik
  | 'meterOverlapNext' // yakuniy ko'rsatkich keyingi yozuvning boshlang'ichidan katta
  | 'entryTimeTaken' // shu kolonkada shu daqiqada boshqa yozuv bor
  | 'entryTimeDay' // yozuv vaqti tanlangan kun ichida emas
  | 'pumpUnavailable' // kolonka topilmadi, faol emas yoki boshqa yoqilg'iniki
  | 'reasonRequired' // tuzatish yoki o'chirish sababi yozilmagan
  | 'notFound' // yozuv topilmadi (o'chirilgan bo'lishi mumkin)
  | 'plateTaken' // bu davlat raqamini boshqa mijoz allaqachon qo'shgan
  | 'tooManyPlates' // bitta akkauntga 5 tadan ko'p mashina qo'shib bo'lmaydi
  | 'branchForbidden' // bu shoxobchaga biriktirilmagan
  | 'branchMissing' // shoxobcha tanlanmagan yoki biriktirilmagan (ma'lumot yozib bo'lmaydi)
  | 'taxIdTaken' // bu STIR bilan boshqa zapravka allaqachon bor
  | 'taxIdRequired' // kiritilgan STIRni o'chirib bo'lmaydi (xodimlar u bilan kiradi)
  | 'taxIdWrong' // STIR xodimning o'z zapravkasiniki emas
  | 'stationNotAssigned' // xodim hech qaysi zapravkaga biriktirilmagan
  | 'stationMismatch' // shoxobcha boshqa zapravkaniki
  | 'tankUnavailable' // rezervuar topilmadi yoki boshqa yoqilg'iniki
  | 'tankLevel' // daraja yoki hajm rezervuar sig'imidan katta
  | 'deliveryLevels' // qabuldan keyingi hajm oldingisidan katta bo'lishi kerak
  | 'refillDone' // sensor topgan qabul allaqachon yozilgan yoki yopilgan
  | 'imageInvalid' // rasm o'qilmadi yoki juda katta
  | 'amountRequired' // kunlik sotuv summasi 0 dan katta bo'lishi kerak
  | 'quantityOrAmount' // miqdor yoki summadan faqat bittasi (hisoblagichli kolonkada — ko'rsatkich)
  | 'employeeNotFound' // xodim topilmadi yoki ishdan bo'shagan
  | 'employeeNotLinked' // akkaunt xodim kartasiga bog'lanmagan
  | 'shiftAlreadyOpen' // bu xodimning smenasi allaqachon boshlangan
  | 'shiftNotOpen' // smena boshlanmagan yoki yopilgan
  | 'shiftOverlap' // xodimning shu vaqtda boshqa smenasi bor
  | 'shiftTimesLocked' // kelish-ketish vaqtini faqat rahbar sabab bilan tuzatadi
  | 'timesInvalid' // ketgan vaqti kelganidan oldin, kelajakda yoki 36 soatdan uzun
  | 'breakInvalid' // tanaffus ish vaqtidan uzun
  | 'breakState' // tanaffus allaqachon boshlangan yoki boshlanmagan
  | 'shiftCancelled' // bekor qilingan smenani tuzatib bo'lmaydi
  | 'serviceUnavailable' // xizmat topilmadi yoki o'chirilgan
  | 'draftDone' // takrorlanadigan yozuv allaqachon tasdiqlangan yoki o'tkazib yuborilgan
  | 'creditLimit' // nasiya limiti yetmaydi (rahbar limitni oshirishi yoki ruxsat berishi kerak)
  | 'creditClientOff' // mijozga nasiya to'xtatilgan
  | 'taskPerson' // vazifa shu shoxobchada ishlamaydigan odamga berildi
  | 'creditLinked' // nasiyaga bog'langan terminal to'lovi — nasiyani bekor qilish kerak
  | 'bankKind' // tanlangan bank bu karta turini qabul qilmaydi
  | 'hasHistory' // pul yoki o'lchov tarixi bor narsani o'chirib bo'lmaydi — faolsizlantirish kerak
  | 'dayLocked' // kunlik yozuv qulflangan: o'zgartirib ham, ikkinchisini qo'shib ham bo'lmaydi
  | 'notOnShift' // kassir bugun smenada emas — kassa faqat o'z smenasida ochiladi
  | 'otherShift' // ochilgan yozuv boshqa xodim smenasiniki
  | 'pumpRequired' // kolonkasi bor yoqilg'i faqat kolonka bo'yicha kiritiladi
  | 'useUnlock' // kunlik yozuvni tuzatish uchun avval qulfni sabab bilan ochish kerak
  | 'countLocked' // kunlik naqd pul sanog'i qulflangan — faqat administrator o'zgartiradi
  | 'countInvalid' // kupyura soni noto'g'ri (butun son, 0 … 100 000)
  | 'priceMarkRequired' // kun davomida narx o'zgargan — o'sha paytdagi ko'rsatkich yozilmagan
  | 'markRange' // narx o'zgargan paytdagi ko'rsatkich oldingi va hozirgi ko'rsatkich orasida emas
  | 'markLocked' // bu ko'rsatkichni boshqa xodim yozgan — faqat rahbar o'zgartiradi
  | 'priceSame' // yangi narx hozirgisi bilan bir xil
  | 'priceOrder' // bu vaqtdan keyin boshqa narx o'zgarishi bor
  | 'priceAfterLock' // shu vaqtdan keyingi kunlik yozuv eski narxda qulflangan
  | 'priceTooOld' // narxni 31 kundan eski sana bilan kiritib bo'lmaydi
  | 'priceUsed' // shu narxda savdo yozilgan — bekor qilib bo'lmaydi
  | 'qrExpired' // QR kodning muddati o'tgan yoki u ishlatilgan
  | 'qrPhoneUnknown' // telefon adminga ulanmagan (yoki uzilgan)
  | 'qrPhoneLimit' // ko'pi bilan 5 ta telefon ulanadi
  | 'codeRequired' // bu amal uchun sessiyada 6 xonali kod kiritilgan bo'lishi kerak
  | 'documentDates' // hujjatning tugash sanasi berilgan sanadan oldin
  | 'documentFile' // hujjat fayli PDF yoki rasm emas, buzilgan yoki 8 MB dan katta
  | 'unknown'

export class AppError extends Error {
  readonly code: AppErrorCode

  constructor(code: AppErrorCode, message?: string) {
    super(message ?? code)
    this.name = 'AppError'
    this.code = code
  }
}

function readField(error: unknown, field: string): string {
  if (typeof error !== 'object' || error === null || !(field in error)) return ''
  const value = (error as Record<string, unknown>)[field]
  return typeof value === 'string' || typeof value === 'number' ? String(value) : ''
}

/** Har qanday xatoni AppError ga aylantiradi */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error

  const message = readField(error, 'message')
  const code = readField(error, 'code')
  const name = readField(error, 'name')
  const status = readField(error, 'status')

  if (message.includes('LAST_ADMIN')) return new AppError('lastAdmin', message)
  if (message.includes('ADMIN_IS_UNIQUE') || message.includes('profiles_single_admin_idx')) {
    return new AppError('adminUnique', message)
  }
  if (message.includes('MFA_REQUIRED')) return new AppError('mfaRequired', message)
  // QR kod bilan kirish (20270103120000_qr_kirish.sql). insufficient_aal — Supabase Auth'ning
  // o'zi: parol va 2FA sozlamasi QR bilan kirilgan sessiyada o'zgarmaydi
  if (message.includes('CODE_SESSION_REQUIRED') || code === 'insufficient_aal') {
    return new AppError('codeRequired', message)
  }
  if (message.includes('QR_EXPIRED')) return new AppError('qrExpired', message)
  if (message.includes('QR_PHONE_UNKNOWN')) return new AppError('qrPhoneUnknown', message)
  if (message.includes('QR_PHONE_LIMIT')) return new AppError('qrPhoneLimit', message)
  if (message.includes('TIME_IN_FUTURE')) return new AppError('timeInFuture', message)
  if (
    message.includes('FUEL_CATEGORY_') ||
    message.includes('FUEL_NOT_FOUND') ||
    message.includes('FUEL_INACTIVE')
  ) {
    return new AppError('fuelUnavailable', message)
  }
  // Kassa va terminal (20261212120000_kassa_terminal.sql)
  if (message.includes('ONLY_TODAY')) return new AppError('onlyToday', message)
  // Terminal cheklari (20270101120000_cheklar.sql)
  if (message.includes('ONLY_YESTERDAY')) return new AppError('onlyYesterday', message)
  if (message.includes('RECEIPT_INVALID')) return new AppError('receiptInvalid', message)
  if (message.includes('FUTURE_DAY')) return new AppError('futureDay', message)
  if (message.includes('QUANTITY_REQUIRED')) return new AppError('quantityRequired', message)
  // Kassa: summa bilan kiritish va xarajat cheki (20261227120000_kassa_xarajat.sql)
  if (message.includes('QUANTITY_OR_AMOUNT')) return new AppError('quantityOrAmount', message)
  if (message.includes('AMOUNT_REQUIRED')) return new AppError('amountRequired', message)
  if (
    message.includes('IMAGE_INVALID') ||
    message.includes('expense_receipts_image_check') ||
    message.includes('terminal_receipts_image_check')
  ) {
    return new AppError('imageInvalid', message)
  }
  // Kunlik sotuv: qulf va smena (20261228120000_kunlik_sotuv.sql)
  if (message.includes('DAY_LOCKED')) return new AppError('dayLocked', message)
  if (message.includes('NOT_ON_SHIFT')) return new AppError('notOnShift', message)
  if (message.includes('OTHER_SHIFT')) return new AppError('otherShift', message)
  if (message.includes('PUMP_REQUIRED')) return new AppError('pumpRequired', message)
  if (message.includes('USE_UNLOCK')) return new AppError('useUnlock', message)
  // Naqd pul paneli (20261229120000_naqd_pul.sql)
  if (message.includes('COUNT_LOCKED')) return new AppError('countLocked', message)
  if (message.includes('COUNT_INVALID')) return new AppError('countInvalid', message)
  // Narx tarixi (20261230120000_narx_tarixi.sql)
  if (message.includes('PRICE_MARK_REQUIRED')) return new AppError('priceMarkRequired', message)
  if (message.includes('MARK_RANGE')) return new AppError('markRange', message)
  if (message.includes('MARK_LOCKED')) return new AppError('markLocked', message)
  if (message.includes('PRICE_SAME')) return new AppError('priceSame', message)
  if (message.includes('PRICE_ORDER')) return new AppError('priceOrder', message)
  if (message.includes('PRICE_AFTER_LOCK')) return new AppError('priceAfterLock', message)
  if (message.includes('PRICE_TOO_OLD')) return new AppError('priceTooOld', message)
  if (message.includes('PRICE_USED')) return new AppError('priceUsed', message)
  if (message.includes('BRANCH_MISSING')) return new AppError('branchMissing', message)
  if (message.includes('NO_PRICE')) return new AppError('noPrice', message)
  if (message.includes('METER_REQUIRED')) return new AppError('meterRequired', message)
  if (message.includes('METER_NOT_INCREASED')) return new AppError('meterNotIncreased', message)
  if (message.includes('METER_ORDER')) return new AppError('meterOrder', message)
  if (message.includes('METER_HAS_LATER')) return new AppError('meterHasLater', message)
  // Kunlik sotuv: kuniga bir necha yozuv va eski sanalar (20270105120000_kunlik_qoshish.sql)
  if (message.includes('METER_OVERLAP_PREV')) return new AppError('meterOverlapPrev', message)
  if (message.includes('METER_OVERLAP_NEXT')) return new AppError('meterOverlapNext', message)
  if (message.includes('ENTRY_TIME_TAKEN')) return new AppError('entryTimeTaken', message)
  if (message.includes('ENTRY_TIME_DAY')) return new AppError('entryTimeDay', message)
  if (message.includes('PUMP_TANK_MISMATCH')) return new AppError('pumpTankMismatch', message)
  if (message.includes('PUMP_')) return new AppError('pumpUnavailable', message)
  if (message.includes('REASON_REQUIRED')) return new AppError('reasonRequired', message)
  if (message === 'NOT_FOUND') return new AppError('notFound', message)
  // Mijozlar (20261213120000_customers_branches.sql)
  if (message.includes('customer_vehicles_plate_key')) return new AppError('plateTaken', message)
  if (message.includes('TOO_MANY_PLATES')) return new AppError('tooManyPlates', message)
  if (message.includes('MULTI_LINE_SALE')) return new AppError('multiLineSale', message)
  // Mijozlar narxi (20261231120000_mijoz_narxi.sql): yoqilg'i turi o'chirilgan yoki boshqaniki
  if (message.includes('FUEL_BRANCH_MISMATCH')) return new AppError('notFound', message)
  // Shoxobchalar (20261216120000_shoxobchalar.sql)
  if (message.includes('BRANCH_FORBIDDEN')) return new AppError('branchForbidden', message)
  if (message.includes('BRANCH_NOT_FOUND')) return new AppError('notFound', message)
  // Zapravkalar (20261217120000_zapravkalar.sql)
  if (message.includes('stations_tax_id_key')) return new AppError('taxIdTaken', message)
  if (message.includes('STATION_TAX_ID_REQUIRED')) return new AppError('taxIdRequired', message)
  if (message.includes('STATION_TAX_ID_WRONG')) return new AppError('taxIdWrong', message)
  if (message.includes('STATION_NOT_ASSIGNED')) return new AppError('stationNotAssigned', message)
  if (message.includes('STATION_NOT_FOUND')) return new AppError('notFound', message)
  if (message.includes('BRANCH_OTHER_STATION') || message.includes('BRANCH_STATION_IMMUTABLE')) {
    return new AppError('stationMismatch', message)
  }
  // Rezervuarlar (20261218120000_rezervuar.sql)
  if (message.includes('TANK_NOT_FOUND') || message.includes('TANK_FUEL_MISMATCH')) {
    return new AppError('tankUnavailable', message)
  }
  if (message.includes('TANK_LEVEL_TOO_HIGH') || message.includes('TANK_OVER_CAPACITY')) {
    return new AppError('tankLevel', message)
  }
  if (message.includes('DELIVERY_LEVELS_INVALID')) return new AppError('deliveryLevels', message)
  if (message.includes('REFILL_NOT_PENDING')) return new AppError('refillDone', message)
  // Jamoa va moliya (20261219120000_jamoa_moliya.sql)
  if (message.includes('EMPLOYEE_NOT_FOUND')) return new AppError('employeeNotFound', message)
  if (message.includes('EMPLOYEE_NOT_LINKED')) return new AppError('employeeNotLinked', message)
  if (message.includes('SHIFT_ALREADY_OPEN')) return new AppError('shiftAlreadyOpen', message)
  if (message.includes('SHIFT_NOT_OPEN')) return new AppError('shiftNotOpen', message)
  if (message.includes('SHIFT_OVERLAP')) return new AppError('shiftOverlap', message)
  // Davomat (20261225120000_davomat.sql)
  if (message.includes('SHIFT_TIMES_LOCKED')) return new AppError('shiftTimesLocked', message)
  if (message.includes('TIMES_INVALID')) return new AppError('timesInvalid', message)
  if (message.includes('BREAK_INVALID')) return new AppError('breakInvalid', message)
  if (message.includes('BREAK_ALREADY') || message.includes('BREAK_NOT_STARTED')) {
    return new AppError('breakState', message)
  }
  if (message.includes('SHIFT_CANCELLED')) return new AppError('shiftCancelled', message)
  if (message.includes('SHIFT_NOT_FOUND')) return new AppError('notFound', message)
  if (message.includes('SHIFT_TEMPLATE_NOT_FOUND') || message.includes('CATEGORY_NOT_FOUND')) {
    return new AppError('notFound', message)
  }
  if (message.includes('SERVICE_NOT_FOUND')) return new AppError('serviceUnavailable', message)
  if (message.includes('DRAFT_DONE')) return new AppError('draftDone', message)
  // Ish tartibi, nasiya, nosozliklar (20261220120000_ish_tartibi.sql)
  if (message.includes('CREDIT_LIMIT')) return new AppError('creditLimit', message)
  if (message.includes('CREDIT_CLIENT_OFF')) return new AppError('creditClientOff', message)
  if (message.includes('TASK_PERSON_WRONG')) return new AppError('taskPerson', message)
  // Nazorat: bekor qilish, banklar (20261221120000_nazorat.sql)
  if (message.includes('CREDIT_LINKED')) return new AppError('creditLinked', message)
  if (message.includes('BANK_KIND')) return new AppError('bankKind', message)
  if (message.includes('HAS_HISTORY')) return new AppError('hasHistory', message)
  // Zapravka hujjatlari (20270106120000_hujjatlar_oylik.sql)
  if (message.includes('DOCUMENT_DATES')) return new AppError('documentDates', message)
  if (message.includes('DOCUMENT_FILE')) return new AppError('documentFile', message)
  if (message.includes('DOCUMENT_NOT_FOUND')) return new AppError('notFound', message)
  // Baza boshqa shoxobchaga yozishga yo'l qo'ymadi yoki shoxobcha umuman tanlanmagan
  if (
    message.includes('check option') ||
    message.includes('_only_branch') ||
    /null value in column "branch_id"/.test(message)
  ) {
    return new AppError('branchMissing', message)
  }
  // PostgREST: funksiya (PGRST202) yoki jadval (PGRST205) topilmadi — migratsiya ishga tushirilmagan
  if (code === 'PGRST202' || code === 'PGRST205') return new AppError('migrationMissing', message)
  // 23001 — PostgreSQL 18 dan boshlab "on delete restrict" shu kod bilan keladi
  if (code === '23503' || code === '23001') return new AppError('inUse', message)
  if (code === '23505') return new AppError('duplicate', message)
  if (code === 'weak_password') return new AppError('weakPassword', message)
  if (code === 'same_password') return new AppError('samePassword', message)
  if (code === 'reauthentication_needed' || code === 'session_not_found') {
    return new AppError('reauthenticate', message)
  }
  if (
    code === '42501' ||
    message.includes('row-level security') ||
    message.includes('ONLY_ADMIN') ||
    message.includes('permission denied')
  ) {
    return new AppError('forbidden', message)
  }
  // 22023: AI/terminal/kamera RPC'lari noto'g'ri qatorni shunday rad etadi (TRANSACTION_INVALID va h.k.)
  if (
    code === '23514' ||
    code === '23502' ||
    code === '22P02' ||
    code === '22001' ||
    code === '22023'
  ) {
    return new AppError('invalidInput', message)
  }
  if (
    name === 'AuthRetryableFetchError' ||
    status === '0' ||
    /failed to fetch|networkerror|fetch failed|load failed/i.test(message)
  ) {
    return new AppError('network', message)
  }
  return new AppError('unknown', message || String(error))
}

/** Qayta urinish foyda beradimi? Namuna rejimi yoki sozlanmagan ulanishda — yo'q. */
export function canRetry(error: AppError): boolean {
  return error.code !== 'demo' && error.code !== 'notConfigured'
}
