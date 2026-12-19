import type {
  AiEngineInfo,
  AiAlert,
  AiQuestion,
  AiSnapshot,
  AiSummary,
  AskResult,
  CameraDevice,
  CameraInput,
  ChatResult,
  CameraVisit,
} from './types'

/**
 * Namuna rejimi (?demo=1) uchun AI nazorat ma'lumotlari. Faqat ishlab chiqishda yuklanadi.
 */

const minutesAgo = (now: Date, minutes: number) =>
  new Date(now.getTime() - minutes * 60_000).toISOString()

export function demoAlerts(now: Date): AiAlert[] {
  return [
    {
      id: 'demo-a1',
      kind: 'pressure_drop',
      severity: 'warn',
      params: {
        pump: '2-kolonka',
        pressure: 168,
        baseline: 196,
        drop_pct: 11.2,
        raw_drop_pct: 14.3,
        temperature: -4,
        baseline_temperature: 6,
      },
      firstSeenAt: minutesAgo(now, 42),
      lastSeenAt: minutesAgo(now, 3),
      resolvedAt: null,
      acknowledgedAt: null,
      explanation: {
        uz: '2-kolonkada bosim 196 bardan 168 barga tushdi. Havo sovigani (−4 °C) hisobga olinsa ham pasayish 11% — bu odatdagidan koʻp. Ulanish joylarida sizib chiqish yoki kompressor bosimini tekshiring.',
        ru: 'На колонке 2 давление упало с 196 до 168 бар. Даже с учётом похолодания (−4 °C) падение 11% — больше обычного. Проверьте соединения на утечку и давление компрессора.',
        model: 'claude-opus-5-5',
      },
    },
    {
      id: 'demo-a-stock',
      kind: 'stock_low',
      severity: 'warn',
      params: {
        fuel: 'Metan',
        fuel_ru: 'Метан',
        unit: 'm3',
        stock: 2140,
        per_day: 1180,
        days: 1.8,
      },
      firstSeenAt: minutesAgo(now, 130),
      lastSeenAt: minutesAgo(now, 4),
      resolvedAt: null,
      acknowledgedAt: null,
      explanation: null,
    },
    {
      id: 'demo-a2',
      kind: 'terminal_gap',
      severity: 'warn',
      params: {
        kind: 'uzcard',
        day: '2026-12-14',
        manual: 4_150_000,
        auto: 4_410_000,
        diff: 260_000,
      },
      firstSeenAt: minutesAgo(now, 300),
      lastSeenAt: minutesAgo(now, 3),
      resolvedAt: null,
      acknowledgedAt: null,
      explanation: null,
    },
    {
      id: 'demo-a-bank',
      kind: 'bank_short',
      severity: 'warn',
      params: {
        bank: 'Hamkorbank',
        kind: 'humo',
        day: '2026-12-09',
        expected: 2_985_000,
        arrived: 2_955_000,
        diff: -30_000,
        rate: 0.5,
      },
      firstSeenAt: minutesAgo(now, 240),
      lastSeenAt: minutesAgo(now, 6),
      resolvedAt: null,
      acknowledgedAt: null,
      explanation: null,
    },
    {
      id: 'demo-a-seal',
      kind: 'seal_direct',
      severity: 'warn',
      params: { count: 1 },
      firstSeenAt: minutesAgo(now, 90),
      lastSeenAt: minutesAgo(now, 2),
      resolvedAt: null,
      acknowledgedAt: null,
      explanation: null,
    },
    {
      id: 'demo-a3',
      kind: 'pressure_cold',
      severity: 'info',
      params: {
        pump: '1-kolonka',
        pressure: 182,
        baseline: 198,
        raw_drop_pct: 8.1,
        drop_pct: 1.2,
        temperature: -4,
        baseline_temperature: 12,
      },
      firstSeenAt: minutesAgo(now, 90),
      lastSeenAt: minutesAgo(now, 3),
      resolvedAt: null,
      acknowledgedAt: minutesAgo(now, 30),
      explanation: {
        uz: '1-kolonkada bosim pasaygani faqat havo sovuganidan: 15 °C ga keltirilgan qiymat deyarli oʻzgarmagan. Hech narsa qilish shart emas.',
        ru: 'Давление на колонке 1 снизилось только из-за похолодания: приведённое к 15 °C значение почти не изменилось. Действий не требуется.',
        model: 'claude-opus-5-5',
      },
    },
    {
      id: 'demo-a4',
      kind: 'pump_silent',
      severity: 'warn',
      params: { pump: '3-kolonka', minutes: 75 },
      firstSeenAt: minutesAgo(now, 400),
      lastSeenAt: minutesAgo(now, 330),
      resolvedAt: minutesAgo(now, 320),
      acknowledgedAt: null,
      explanation: null,
    },
  ]
}

export function demoSummary(now: Date): AiSummary {
  return {
    day: now.toISOString().slice(0, 10),
    model: 'claude-opus-5-5',
    createdAt: minutesAgo(now, 55),
    uz: {
      title: 'Kun foyda bilan ketmoqda: 3,1 mln soʻm, tushum oʻrtachadan 8% yuqori',
      summary:
        'Bugun 18,6 mln soʻm tushum boʻldi — oxirgi 7 kun oʻrtachasidan 8% koʻp. Yoqilgʻi tannarxi va xarajatlar ayirilgach taxminiy foyda 3,1 mln soʻm. Havo −4 °C gacha sovidi, shuning uchun bosim biroz pasaygan.',
      points: [
        '1-kolonka: bosim 198 → 182 bar, lekin 15 °C ga keltirilganda oʻzgarish 1% — sovuq sababli.',
        '2-kolonka: haroratni hisobga olganda ham 11% pasayish — ulanishlarni tekshiring.',
        'Uzcard: kecha kassir kiritgani bankdan kelganidan 260 000 soʻm kam — cheklarni solishtiring.',
        'Kameralar 214 ta mashinani koʻrdi, ulardan 131 tasi avval ham kelgan.',
      ],
    },
    ru: {
      title: 'День идёт с прибылью: 3,1 млн сум, выручка на 8% выше средней',
      summary:
        'Сегодня выручка 18,6 млн сум — на 8% больше среднего за 7 дней. После себестоимости топлива и расходов ориентировочная прибыль 3,1 млн сум. Похолодало до −4 °C, поэтому давление немного снизилось.',
      points: [
        'Колонка 1: давление 198 → 182 бар, но с приведением к 15 °C изменение 1% — из-за холода.',
        'Колонка 2: падение 11% даже с учётом температуры — проверьте соединения.',
        'Uzcard: вчера кассир внёс на 260 000 сум меньше, чем пришло из банка — сверьте чеки.',
        'Камеры зафиксировали 214 машин, из них 131 уже приезжали раньше.',
      ],
    },
  }
}

export function demoSnapshot(now: Date): AiSnapshot {
  return {
    day: now.toISOString().slice(0, 10),
    generatedAt: now.toISOString(),
    revenue: 18_640_000,
    vehicles: 214,
    profit: {
      revenue: 18_640_000,
      cost: 14_120_000,
      income: 250_000,
      expense: 1_670_000,
      profit: 3_100_000,
    },
    profitPrev: {
      revenue: 17_210_000,
      cost: 13_050_000,
      income: 0,
      expense: 1_480_000,
      profit: 2_680_000,
    },
    revenueAvg7: 17_260_000,
    pumps: [
      {
        name: '1-kolonka',
        fuelId: 'demo-methane',
        active: true,
        deviceConnected: true,
        deviceLastSeenAt: minutesAgo(now, 1),
        deviceVolume: 1_412.6,
        kassaQuantity: 1_405,
        pressure: {
          first: 198,
          last: 182,
          min: 180,
          max: 199,
          count: 96,
          firstAt15: 196.1,
          lastAt15: 193.8,
        },
      },
      {
        name: '2-kolonka',
        fuelId: 'demo-methane',
        active: true,
        deviceConnected: true,
        deviceLastSeenAt: minutesAgo(now, 2),
        deviceVolume: 1_268.3,
        kassaQuantity: 1_270,
        pressure: {
          first: 196,
          last: 168,
          min: 167,
          max: 197,
          count: 94,
          firstAt15: 194.2,
          lastAt15: 172.4,
        },
      },
      {
        name: '3-kolonka',
        fuelId: 'demo-propane',
        active: true,
        deviceConnected: false,
        deviceLastSeenAt: null,
        deviceVolume: null,
        kassaQuantity: 642,
        pressure: null,
      },
    ],
    weather: { min: -4.2, max: 6.8, last: -3.6, count: 52 },
    terminal: [
      {
        day: now.toISOString().slice(0, 10),
        kind: 'uzcard',
        manualIn: 4_820_000,
        autoIn: 4_820_000,
        autoCount: 37,
        zTotal: null,
      },
      {
        day: now.toISOString().slice(0, 10),
        kind: 'humo',
        manualIn: 2_140_000,
        autoIn: 2_190_000,
        autoCount: 18,
        zTotal: null,
      },
      {
        day: now.toISOString().slice(0, 10),
        kind: 'click',
        manualIn: 610_000,
        autoIn: 610_000,
        autoCount: 9,
        zTotal: null,
      },
    ],
    cameras: { carsSeen: 214, uniquePlates: 188, returningPlates: 131 },
  }
}

const PLATES = [
  '01A123BC',
  '10B555CA',
  '30X777XA',
  '75H001AA',
  '01K404MA',
  '40R220TA',
  '01A123BC',
  '25M909AA',
]

export function demoVisits(now: Date): CameraVisit[] {
  return PLATES.map((plate, index) => {
    const total = [7, 1, 3, 12, 1, 2, 7, 5][index] ?? 1
    return {
      id: `demo-v${index}`,
      at: minutesAgo(now, 6 + index * 23),
      cameraId: 'demo-cam-1',
      camera: index % 3 === 2 ? 'Kolonkalar' : 'Kirish',
      plate,
      confidence: [97, 92, 88, 99, 74, 95, 96, 91][index] ?? 90,
      vehicleType: index === 3 ? 'truck' : 'car',
      source: 'camera' as const,
      visitNo: index === 0 ? 7 : index === 6 ? 6 : total,
      visitsTotal: total,
      deviceVolume:
        index === 4 ? null : ([12.4, 18.1, 9.6, 41.2, null, 15.3, 11.8, 22.6][index] ?? null),
      deviceAmount: null,
      sale:
        index % 2 === 0
          ? {
              quantity: [12.4, 0, 9.6, 0, 0, 0, 11.8, 0][index] ?? 10,
              amount: 55_800,
              fuelId: 'demo-methane',
              soldAt: minutesAgo(now, 4 + index * 23),
            }
          : null,
    }
  })
}

/** Namuna: shu oynada qo'shilgan kameralar (sahifa yangilansa, yo'qoladi) */
const added: CameraDevice[] = []
/** Namuna kamera kalit berilgach shuncha vaqtda "ulanadi" */
const DEMO_LINK_MS = 9_000
const linkAt = new Map<string, number>()

export async function demoSaveCamera(id: string | null, input: CameraInput): Promise<string> {
  await new Promise((resolve) => window.setTimeout(resolve, 300))
  const known = added.find((camera) => camera.id === id)
  if (known) Object.assign(known, input)
  if (id) return id
  const camera: CameraDevice = {
    ...input,
    id: `demo-cam-new-${added.length + 1}`,
    hasKey: false,
    keyHint: null,
    lastSeenAt: null,
  }
  added.push(camera)
  return camera.id
}

export async function demoCameraKey(id: string): Promise<string> {
  await new Promise((resolve) => window.setTimeout(resolve, 300))
  linkAt.set(id, Date.now() + DEMO_LINK_MS)
  return `kz_${'0123456789abcdef'.repeat(4)}`
}

export function demoCameras(now: Date, admin: boolean): CameraDevice[] {
  const base = { pumpId: null, watchPost: null, watchEvery: 5, isActive: true }
  const list: CameraDevice[] = [
    {
      ...base,
      id: 'demo-cam-1',
      name: 'Kirish',
      place: 'entrance',
      link: 'ip',
      hasKey: true,
      keyHint: admin ? 'kz_…3f9a' : null,
      lastSeenAt: minutesAgo(now, 2),
    },
    {
      ...base,
      id: 'demo-cam-2',
      name: 'Kolonkalar',
      place: 'pumps',
      link: 'phone',
      hasKey: true,
      keyHint: admin ? 'kz_…0c12' : null,
      lastSeenAt: minutesAgo(now, 9),
    },
    {
      ...base,
      id: 'demo-cam-3',
      name: 'Chiqish',
      place: 'exit',
      link: 'phone',
      hasKey: false,
      keyHint: null,
      lastSeenAt: null,
    },
    ...added,
  ]
  return list.map((camera) => {
    const at = linkAt.get(camera.id)
    if (at === undefined) return camera
    return {
      ...camera,
      hasKey: true,
      keyHint: admin ? 'kz_…cdef' : null,
      lastSeenAt: now.getTime() >= at ? new Date(at).toISOString() : null,
    }
  })
}

export function demoQuestions(now: Date): AiQuestion[] {
  return [
    {
      id: 'demo-q1',
      userId: 'demo-user',
      question: 'Metan qachon tugaydi?',
      answer:
        'Hisob boʻyicha omborda 2 140 m³ metan bor. Oxirgi 7 kunda kuniga oʻrtacha 1 180 m³ sotilgan — shu surʼatda taxminan 1,8 kunga yetadi (ertaga kechgacha).\n\nTavsiya: bugun yetkazib beruvchiga buyurtma bering va kelganini “Yoqilgʻi → Kelgan yoqilgʻi” boʻlimiga kiriting.',
      lang: 'uz',
      model: 'claude-opus-5-5',
      createdAt: minutesAgo(now, 95),
    },
  ]
}

/** Namuna javob — server va Claude chaqirilmaydi */
export function demoChat(message: string, lang: 'uz' | 'ru'): Promise<ChatResult> {
  const reply =
    lang === 'ru'
      ? `Это пример ответа (демо-режим). На настоящем сайте Claude ответит на «${message}» и, если вы попросите, подготовит продажу, приход или расход — вы проверите и нажмёте «Выполнить».`
      : `Bu namuna javob (demo rejim). Haqiqiy saytda Claude “${message}” ga javob beradi va soʻrasangiz sotuv, kirim yoki xarajatni tayyorlab beradi — siz tekshirib, «Bajarish»ni bosasiz.`
  return new Promise((resolve) =>
    setTimeout(
      () =>
        resolve({
          ok: true,
          id: `demo-q-${Date.now()}`,
          reply,
          // Raqam aytilgan boʻlsa — namuna sotuv (metan, 4 500 soʻm), aks holda — sahifa
          actions: /\d/.test(message)
            ? [
                {
                  type: 'sale',
                  plate: null,
                  vehicleType: 'car',
                  fuelId: 'demo-fuel',
                  fuel: 'Metan',
                  unit: 'm3',
                  price: 4500,
                  quantity: Number(/\d+([.,]\d+)?/.exec(message)?.[0].replace(',', '.') ?? 1),
                  amount: Number(/\d+([.,]\d+)?/.exec(message)?.[0].replace(',', '.') ?? 1) * 4500,
                  method: 'cash',
                },
              ]
            : [{ type: 'open', page: 'sotuv' }],
          branch: null,
        }),
      600,
    ),
  )
}

export function demoAnswer(question: string, lang: 'uz' | 'ru'): Promise<AskResult> {
  const answer =
    lang === 'ru'
      ? `Это пример ответа (демо-режим). На настоящем сайте Claude ответит на вопрос «${question}» по цифрам этого филиала: продажи, расходы, прибыль, колонки, остатки топлива и предупреждения AI.`
      : `Bu namuna javob (demo rejim). Haqiqiy saytda Claude “${question}” savoliga shu shoxobchaning raqamlari asosida javob beradi: sotuv, xarajat, foyda, kolonkalar, yoqilgʻi qoldigʻi va AI ogohlantirishlari.`
  return new Promise((resolve) =>
    setTimeout(() => resolve({ ok: true, id: null, answer, ai: 'demo' }), 600),
  )
}

/** Namuna: ChatGPT asosiy, Claude zaxira (server chaqirilmaydi) */
export function demoEngines(test: boolean): Promise<AiEngineInfo[]> {
  return new Promise((resolve) =>
    setTimeout(
      () =>
        resolve([
          {
            provider: 'openai',
            model: 'gpt-6.1-terra',
            fast: 'gpt-6-luna',
            primary: true,
            ok: test ? true : null,
            error: null,
          },
          {
            provider: 'claude',
            model: 'claude-opus-5-5',
            fast: 'claude-haiku-5-5',
            primary: false,
            ok: test ? true : null,
            error: null,
          },
        ]),
      test ? 700 : 0,
    ),
  )
}
