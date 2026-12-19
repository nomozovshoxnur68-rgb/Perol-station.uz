import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  type AiEngine,
  cleanSlip,
  enginesFrom,
  makeWriter,
  OPENAI_FAST_MODEL,
  OPENAI_MODEL,
  OpenAiError,
  openAiFailure,
  openaiEngine,
  payrollReport,
  strictSchema,
} from '../../api/ai.ts'

/**
 * ChatGPT (OpenAI) ulanishi — haqiqiy kalitsiz, soxta javoblar bilan:
 *   - soʻrov toʻgʻri tuziladi (model, qatʼiy JSON sxema, rasm, store: false);
 *   - xatolar sahifa tushunadigan kodga aylanadi (pul tugagan, kalit xato, model yoʻq);
 *   - biri ishlamasa, ikkinchi AI javob beradi;
 *   - oylik xulosasida begona kod va ortiqcha uzunlik qolmaydi.
 */

type Sent = { url: string; body: Record<string, unknown>; auth: string }

function fakeOpenAi(reply: (body: Record<string, unknown>) => Response) {
  const sent: Sent[] = []
  const doFetch = async (url: string, init: RequestInit): Promise<Response> => {
    const body = JSON.parse(String(init.body)) as Record<string, unknown>
    sent.push({ url, body, auth: (init.headers as Record<string, string>).Authorization ?? '' })
    return reply(body)
  }
  return { sent, doFetch }
}
const message = (text: string) =>
  new Response(
    JSON.stringify({
      status: 'completed',
      output: [
        { type: 'reasoning', summary: [] },
        { type: 'message', content: [{ type: 'output_text', text }] },
      ],
    }),
  )
const failure = (status: number, code: string) =>
  new Response(JSON.stringify({ error: { code, type: code, message: 'x' } }), { status })

describe('strictSchema', () => {
  it('har bir obyektda hamma maydon majburiy, ortiqchasi yoʻq', () => {
    const schema = strictSchema(
      z.object({
        a: z.string(),
        b: z.number().nullable(),
        list: z.array(z.object({ x: z.enum(['p', 'q']) })),
      }),
    )
    expect(schema.$schema).toBeUndefined()
    expect(schema.additionalProperties).toBe(false)
    expect(schema.required).toEqual(['a', 'b', 'list'])
    const item = (schema.properties as { list: { items: Record<string, unknown> } }).list.items
    expect(item.additionalProperties).toBe(false)
    expect(item.required).toEqual(['x'])
  })
})

describe('openAiFailure', () => {
  it('xato kodlari', () => {
    expect(openAiFailure(429, '{"error":{"code":"insufficient_quota"}}').code).toBe('AI_NO_CREDIT')
    expect(openAiFailure(429, '{"error":{"code":"rate_limit_exceeded"}}').code).toBe(
      'AI_RATE_LIMIT',
    )
    expect(openAiFailure(401, '{"error":{"code":"invalid_api_key"}}').code).toBe('AI_KEY_INVALID')
    expect(openAiFailure(404, '{"error":{"code":"model_not_found"}}').code).toBe('AI_MODEL_INVALID')
    expect(openAiFailure(503, 'not json').code).toBe('AI_BUSY')
    expect(openAiFailure(400, '{}').code).toBe('AI_ERROR')
  })
})

describe('openaiEngine', () => {
  it('soʻrov: model, sxema, rasm; javob tekshiriladi', async () => {
    const { sent, doFetch } = fakeOpenAi(() =>
      message(
        JSON.stringify({
          amount: 125000,
          date: '2026-12-01',
          method: 'card',
          category_id: null,
          description: 'Benzin',
          recipient: 'MCHJ Neft · 8600 1234 5678 9012',
          time: '14:05',
          confidence: 90,
        }),
      ),
    )
    const writer = makeWriter([
      openaiEngine('sk-test-key', { main: OPENAI_MODEL, fast: OPENAI_FAST_MODEL }, doFetch),
    ])
    const receipt = await writer.receipt({ mediaType: 'image/jpeg', data: 'AAAA' }, 'expense', {
      today: '2026-12-13',
      categories: [],
    })
    expect(receipt.amount).toBe(125000)
    expect(receipt).toMatchObject({ recipient: 'MCHJ Neft · 8600 1234 5678 9012', time: '14:05' })
    expect(writer.model).toBe(OPENAI_FAST_MODEL)
    const [request] = sent
    expect(request?.url).toBe('https://api.openai.com/v1/responses')
    expect(request?.auth).toBe('Bearer sk-test-key')
    expect(request?.body).toMatchObject({
      model: OPENAI_FAST_MODEL,
      store: false,
      text: { format: { type: 'json_schema', name: 'receipt', strict: true } },
    })
    const input = JSON.stringify(request?.body.input)
    expect(input).toContain('data:image/jpeg;base64,AAAA')
    expect(input).toContain('input_image')
  })

  it('terminal cheki: rasm va banklar yuboriladi, javob tozalanadi', async () => {
    const { sent, doFetch } = fakeOpenAi(() =>
      message(
        JSON.stringify({
          document: 'payment',
          kind: 'uzcard',
          amount: 250000,
          is_refund: false,
          approved: true,
          date: '2026-12-18',
          time: '14:22:09',
          receipt_no: ' 00123 ',
          rrn: '2612 1809 4455',
          auth_code: 'A12B',
          card_last4: '8600123456789012',
          terminal_no: 'T-1',
          merchant: 'ZAPRAVKA  8600 1234 5678 9012',
          bank_id: 'b2',
          confidence: 96.4,
        }),
      ),
    )
    const writer = makeWriter([
      openaiEngine('k', { main: OPENAI_MODEL, fast: OPENAI_FAST_MODEL }, doFetch),
    ])
    const context = {
      today: '2026-12-19',
      kinds: ['uzcard', 'humo', 'visa'],
      banks: [
        { id: 'b1', name: 'Kapitalbank', short_name: 'KB', kinds: ['uzcard'] },
        { id: 'b2', name: 'Xalqaro bank', short_name: null, kinds: ['visa'] },
      ],
    }
    const answer = await writer.slip({ mediaType: 'image/jpeg', data: 'AAAA' }, context)
    expect(writer.model).toBe(OPENAI_FAST_MODEL)
    expect(sent[0]?.body).toMatchObject({
      store: false,
      text: { format: { type: 'json_schema', name: 'slip', strict: true } },
    })
    expect(JSON.stringify(sent[0]?.body.input)).toContain('Kapitalbank')
    expect(cleanSlip(answer, context)).toEqual({
      document: 'payment',
      kind: 'uzcard',
      amount: 250000,
      is_refund: false,
      approved: true,
      date: '2026-12-18',
      time: '14:22',
      receipt_no: '00123',
      rrn: '261218094455',
      auth_code: 'A12B',
      // Karta raqami hech qayerda toʻliq oʻtmaydi
      card_last4: '9012',
      terminal_no: 'T-1',
      merchant: 'ZAPRAVKA •••• 9012',
      // Bu bank uzcardni qabul qilmaydi — odam tanlaydi
      bank_id: null,
      confidence: 96,
    })
    // Shu terminalning banki avval tanlangan bo'lsa — o'shanisi qo'yiladi
    expect(cleanSlip(answer, { ...context, terminals: { 'T-1': 'b1' } }).bank_id).toBe('b1')
    // Kelajakdagi sana, begona tur, manfiy summa — boʻsh
    expect(
      cleanSlip(
        {
          ...answer,
          kind: 'payme',
          amount: -5,
          date: '2026-12-20',
          time: '25:00',
          rrn: '12',
          bank_id: 'b1',
        },
        context,
      ),
    ).toMatchObject({ kind: null, amount: null, date: null, time: null, rrn: null, bank_id: 'b1' })
  })

  it('matnli javob va suhbat tarixi', async () => {
    const { sent, doFetch } = fakeOpenAi(() => message('  Bugun 3 smena.  '))
    const writer = makeWriter([openaiEngine('k', { main: 'm1', fast: 'm2' }, doFetch)])
    expect(await writer.answer('Nechta smena?', 'uz', { history: [] })).toBe('Bugun 3 smena.')
    expect(writer.model).toBe('m1')
    expect(sent[0]?.body.text).toBeUndefined()
  })

  it('rad etsa yoki sxemaga mos kelmasa — xato', async () => {
    const refused = fakeOpenAi(
      () =>
        new Response(
          JSON.stringify({
            output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'no' }] }],
          }),
        ),
    )
    await expect(
      makeWriter([openaiEngine('k', { main: 'm', fast: 'f' }, refused.doFetch)]).payroll({}),
    ).rejects.toThrow('AI_REFUSED')
    const broken = fakeOpenAi(() => message('{"status":"nope"}'))
    await expect(
      makeWriter([openaiEngine('k', { main: 'm', fast: 'f' }, broken.doFetch)]).payroll({}),
    ).rejects.toThrow('AI_EMPTY')
  })

  it('pul tugagan — AI_NO_CREDIT', async () => {
    const { doFetch } = fakeOpenAi(() => failure(429, 'insufficient_quota'))
    const engine = openaiEngine('k', { main: 'm', fast: 'f' }, doFetch)
    const error = await engine.ping().catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(OpenAiError)
    expect((error as OpenAiError).code).toBe('AI_NO_CREDIT')
  })
})

describe('Ikki AI', () => {
  const payroll = {
    status: 'warn',
    title: { uz: 'Tekshirish kerak', ru: 'Нужно проверить' },
    summary: { uz: 'Jami 120 soat.', ru: 'Всего 120 часов.' },
    people: [
      { code: 'X1', status: 'warn', text: { uz: 'Smena yopilmagan', ru: 'Смена не закрыта' } },
      { code: 'X9', status: 'info', text: { uz: 'Begona', ru: 'Чужой' } },
    ],
    actions: [{ uz: 'Smenani yoping', ru: 'Закройте смену' }],
  } as const
  const fake = (provider: 'openai' | 'claude', run: () => Promise<unknown>): AiEngine => ({
    provider,
    main: `${provider}-main`,
    fast: `${provider}-fast`,
    run: run as AiEngine['run'],
    ping: async () => {},
  })

  it('birinchisi xato bersa — ikkinchisi javob beradi, model ham shuniki', async () => {
    const writer = makeWriter([
      fake('openai', () => Promise.reject(new OpenAiError(429, 'AI_NO_CREDIT'))),
      fake('claude', async () => payroll),
    ])
    expect((await writer.payroll({})).status).toBe('warn')
    expect(writer.model).toBe('claude-main')
  })

  it('ikkalasi ham xato bersa — oxirgi xato', async () => {
    const writer = makeWriter([
      fake('openai', () => Promise.reject(new OpenAiError(401, 'AI_KEY_INVALID'))),
      fake('claude', () => Promise.reject(new Error('AI_REFUSED'))),
    ])
    await expect(writer.payroll({})).rejects.toThrow('AI_REFUSED')
  })

  it('qaysi AI birinchi: kalitlar va AI_PROVIDER', () => {
    const doFetch = async () => new Response('')
    expect(enginesFrom({}, doFetch)).toEqual([])
    expect(
      enginesFrom({ OPENAI_API_KEY: 'sk', ANTHROPIC_API_KEY: 'sk-ant' }, doFetch).map(
        (engine) => engine.provider,
      ),
    ).toEqual(['openai', 'claude'])
    expect(
      enginesFrom(
        { OPENAI_API_KEY: 'sk', ANTHROPIC_API_KEY: 'sk-ant', AI_PROVIDER: 'Claude' },
        doFetch,
      ).map((engine) => engine.provider),
    ).toEqual(['claude', 'openai'])
    const [open] = enginesFrom(
      { OPENAI_API_KEY: ' sk ', OPENAI_MODEL: 'gpt-x', OPENAI_FAST_MODEL: '' },
      doFetch,
    )
    expect(open).toMatchObject({ provider: 'openai', main: 'gpt-x', fast: OPENAI_FAST_MODEL })
  })

  it('oylik xulosasi: faqat maʼlum kodlar', () => {
    const report = payrollReport(payroll as never, new Set(['X1', 'X2']))
    expect(report.status).toBe('warn')
    expect(report.uz.people).toEqual([{ code: 'X1', status: 'warn', text: 'Smena yopilmagan' }])
    expect(report.ru.actions).toEqual(['Закройте смену'])
  })
})

describe('/api/kamera: ChatGPT', () => {
  it('raqamni ChatGPT oʻqiydi; xato bersa Claude navbati', async () => {
    const {
      openaiPlateReader,
      firstOf,
      readersFrom,
      OPENAI_FAST_MODEL: FAST,
    } = await import('../../api/kamera.ts')
    const { sent, doFetch } = fakeOpenAi(() =>
      message(JSON.stringify({ plate: '01 a 123 bc', confidence: 96.4, vehicle_type: 'car' })),
    )
    const read = openaiPlateReader('sk-test', FAST, doFetch)
    expect(await read({ data: 'AAAA', mediaType: 'image/png' })).toEqual({
      plate: '01A123BC',
      confidence: 96,
      vehicleType: 'car',
      model: FAST,
    })
    expect(sent[0]?.body).toMatchObject({
      model: FAST,
      store: false,
      text: { format: { type: 'json_schema', name: 'plate', strict: true } },
    })
    const chain = firstOf([
      async () => Promise.reject(new Error('OPENAI_429')),
      async () => 'claude',
    ])
    expect(await chain?.()).toBe('claude')
    expect(firstOf([])).toBeNull()
    expect(readersFrom({}, doFetch)).toEqual({ readPlate: null, readWork: null })
    expect(readersFrom({ OPENAI_API_KEY: 'sk' }, doFetch).readPlate).toBeTypeOf('function')
  })
})
