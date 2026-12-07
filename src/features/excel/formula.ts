/**
 * Jadval formulalari: =SUM(B2:B8), =C2-D2, =AVERAGE(B2:B31)*2 ...
 *
 * Qo'llab-quvvatlanadi:
 *   - sonlar, katak manzillari (A1, AB12), oraliqlar (A1:C5)
 *   - + - * / ^ amallari, qavslar, manfiy son (-A1)
 *   - SUM, AVERAGE, MIN, MAX, COUNT funksiyalari (ROUND, ABS qo'shimcha)
 * Xatolar Excel'dagidek ko'rsatiladi: #DIV/0!, #VALUE!, #NAME?, #REF!, #CYCLE!, #ERROR!
 */

export type FormulaErrorCode = '#DIV/0!' | '#VALUE!' | '#NAME?' | '#REF!' | '#CYCLE!' | '#ERROR!'

export type CellResult = number | string | null

const ERROR_CODES = new Set<string>(['#DIV/0!', '#VALUE!', '#NAME?', '#REF!', '#CYCLE!', '#ERROR!'])

export function isErrorValue(value: unknown): value is FormulaErrorCode {
  return typeof value === 'string' && ERROR_CODES.has(value)
}

class FormulaError extends Error {
  readonly code: FormulaErrorCode

  constructor(code: FormulaErrorCode) {
    super(code)
    this.code = code
  }
}

/** Ustun harfi: 0 → "A", 25 → "Z", 26 → "AA" */
export function columnName(index: number): string {
  let name = ''
  let rest = index + 1
  while (rest > 0) {
    const remainder = (rest - 1) % 26
    name = String.fromCharCode(65 + remainder) + name
    rest = Math.floor((rest - 1) / 26)
  }
  return name
}

/** "A" → 0, "AA" → 26 */
export function columnIndex(name: string): number {
  let index = 0
  for (const char of name.toUpperCase()) index = index * 26 + (char.charCodeAt(0) - 64)
  return index - 1
}

/** "C5" → { row: 4, col: 2 } */
export function parseCellRef(ref: string): { row: number; col: number } | null {
  const match = /^([A-Za-z]{1,3})(\d{1,6})$/.exec(ref.trim())
  if (!match) return null
  const row = Number(match[2]) - 1
  if (row < 0) return null
  return { row, col: columnIndex(match[1]) }
}

export function cellRef(row: number, col: number): string {
  return `${columnName(col)}${row + 1}`
}

/**
 * Katakdagi matnni songa aylantiradi: "1 250 000" → 1250000, "12,5" → 12.5.
 * Son bo'lmasa — null.
 */
export function parseNumber(raw: string): number | null {
  const text = raw.replace(/[\s  ]/g, '').replace(',', '.')
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(text)) return null
  const value = Number(text)
  return Number.isFinite(value) ? value : null
}

// ---------- Tokenlar ----------

type Token =
  | { type: 'number'; value: number }
  | { type: 'ref'; value: string }
  | { type: 'name'; value: string }
  | { type: 'op'; value: '+' | '-' | '*' | '/' | '^' }
  | { type: 'paren'; value: '(' | ')' }
  | { type: 'colon' }
  | { type: 'comma' }

function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  let index = 0
  while (index < source.length) {
    const char = source[index]
    if (/\s/.test(char)) {
      index += 1
      continue
    }
    if (/[0-9.]/.test(char)) {
      const match = /^\d*\.?\d+(?:[eE][-+]?\d+)?|^\d+\.?/.exec(source.slice(index))
      if (!match) throw new FormulaError('#ERROR!')
      tokens.push({ type: 'number', value: Number(match[0]) })
      index += match[0].length
      continue
    }
    if (/[A-Za-z_$]/.test(char)) {
      const match = /^\$?[A-Za-z_]+\$?\d*/.exec(source.slice(index))
      if (!match) throw new FormulaError('#ERROR!')
      const word = match[0].replace(/\$/g, '')
      tokens.push(
        /^[A-Za-z]{1,3}\d+$/.test(word)
          ? { type: 'ref', value: word.toUpperCase() }
          : { type: 'name', value: word.toUpperCase() },
      )
      index += match[0].length
      continue
    }
    if ('+-*/^'.includes(char))
      tokens.push({ type: 'op', value: char as '+' | '-' | '*' | '/' | '^' })
    else if (char === '(' || char === ')') tokens.push({ type: 'paren', value: char })
    else if (char === ':') tokens.push({ type: 'colon' })
    else if (char === ',' || char === ';') tokens.push({ type: 'comma' })
    else throw new FormulaError('#ERROR!')
    index += 1
  }
  return tokens
}

// ---------- Hisoblash ----------

/** Funksiya argumenti: bitta qiymat yoki oraliqdagi qiymatlar ro'yxati */
type Operand = number | CellResult[]

const FUNCTIONS: Record<string, (args: Operand[]) => number> = {
  SUM: (args) => numbersOf(args).reduce((sum, value) => sum + value, 0),
  AVERAGE: (args) => {
    const values = numbersOf(args)
    if (values.length === 0) throw new FormulaError('#DIV/0!')
    return values.reduce((sum, value) => sum + value, 0) / values.length
  },
  MIN: (args) => {
    const values = numbersOf(args)
    return values.length === 0 ? 0 : Math.min(...values)
  },
  MAX: (args) => {
    const values = numbersOf(args)
    return values.length === 0 ? 0 : Math.max(...values)
  },
  COUNT: (args) => numbersOf(args).length,
  ABS: (args) => Math.abs(single(args, 0)),
  ROUND: (args) => {
    const digits = args.length > 1 ? single(args, 1) : 0
    const factor = 10 ** Math.trunc(digits)
    return Math.round(single(args, 0) * factor) / factor
  },
}

/** Funksiyalar ro'yxatidagi sonlar (matn va bo'sh kataklar e'tiborga olinmaydi, Excel'dagidek) */
function numbersOf(args: Operand[]): number[] {
  const values: number[] = []
  for (const arg of args) {
    if (typeof arg === 'number') {
      values.push(arg)
      continue
    }
    for (const value of arg) {
      if (isErrorValue(value)) throw new FormulaError(value)
      if (typeof value === 'number') values.push(value)
    }
  }
  return values
}

function single(args: Operand[], index: number): number {
  const arg = args[index]
  if (typeof arg === 'number') return arg
  if (Array.isArray(arg) && arg.length === 1) return toNumber(arg[0])
  throw new FormulaError('#VALUE!')
}

function toNumber(value: CellResult): number {
  if (value === null || value === '') return 0
  if (typeof value === 'number') return value
  if (isErrorValue(value)) throw new FormulaError(value)
  const parsed = parseNumber(value)
  if (parsed === null) throw new FormulaError('#VALUE!')
  return parsed
}

/** Kasr xatoliklarini yashiradi: 0.1 + 0.2 → 0.3 */
function tidy(value: number): number {
  if (!Number.isFinite(value)) throw new FormulaError('#DIV/0!')
  return Math.round(value * 1e10) / 1e10
}

class Parser {
  private position = 0
  private readonly tokens: Token[]
  private readonly read: (row: number, col: number) => CellResult

  constructor(tokens: Token[], read: (row: number, col: number) => CellResult) {
    this.tokens = tokens
    this.read = read
  }

  parse(): number {
    const value = this.expression()
    if (this.position < this.tokens.length) throw new FormulaError('#ERROR!')
    return tidy(value)
  }

  private peek(): Token | undefined {
    return this.tokens[this.position]
  }

  private next(): Token {
    const token = this.tokens[this.position]
    if (!token) throw new FormulaError('#ERROR!')
    this.position += 1
    return token
  }

  private expression(): number {
    let value = this.term()
    for (
      let token = this.peek();
      token?.type === 'op' && (token.value === '+' || token.value === '-');
      token = this.peek()
    ) {
      this.position += 1
      const right = this.term()
      value = token.value === '+' ? value + right : value - right
    }
    return value
  }

  private term(): number {
    let value = this.power()
    for (
      let token = this.peek();
      token?.type === 'op' && (token.value === '*' || token.value === '/');
      token = this.peek()
    ) {
      this.position += 1
      const right = this.power()
      if (token.value === '/') {
        if (right === 0) throw new FormulaError('#DIV/0!')
        value /= right
      } else {
        value *= right
      }
    }
    return value
  }

  /** Daraja Excel'dagidek chapdan o'ngga: =2^3^2 → 64 */
  private power(): number {
    let value = this.unary()
    for (
      let token = this.peek();
      token?.type === 'op' && token.value === '^';
      token = this.peek()
    ) {
      this.position += 1
      value = value ** this.unary()
    }
    return value
  }

  private unary(): number {
    const token = this.peek()
    if (token?.type === 'op' && (token.value === '-' || token.value === '+')) {
      this.position += 1
      const value = this.unary()
      return token.value === '-' ? -value : value
    }
    const operand = this.primary()
    if (typeof operand === 'number') return operand
    // Oraliq (A1:B2) faqat funksiya ichida bo'lishi mumkin
    if (operand.length === 1) return toNumber(operand[0])
    throw new FormulaError('#VALUE!')
  }

  private primary(): Operand {
    const token = this.next()
    if (token.type === 'number') return token.value
    if (token.type === 'paren' && token.value === '(') {
      const value = this.expression()
      this.expect(')')
      return value
    }
    if (token.type === 'ref') {
      const start = parseCellRef(token.value)
      if (!start) throw new FormulaError('#REF!')
      if (this.peek()?.type === 'colon') {
        this.position += 1
        const endToken = this.next()
        const end = endToken.type === 'ref' ? parseCellRef(endToken.value) : null
        if (!end) throw new FormulaError('#REF!')
        return this.range(start, end)
      }
      return [this.read(start.row, start.col)]
    }
    if (token.type === 'name') {
      const fn = FUNCTIONS[token.value]
      if (!fn) throw new FormulaError('#NAME?')
      this.expect('(')
      const args: Operand[] = []
      if (!(this.peek()?.type === 'paren' && (this.peek() as { value: string }).value === ')')) {
        for (;;) {
          args.push(this.argument())
          if (this.peek()?.type === 'comma') {
            this.position += 1
            continue
          }
          break
        }
      }
      this.expect(')')
      return fn(args)
    }
    throw new FormulaError('#ERROR!')
  }

  /** Funksiya argumenti: oraliq yoki ifoda */
  private argument(): Operand {
    const token = this.peek()
    const after = this.tokens[this.position + 1]
    if (token?.type === 'ref' && after?.type === 'colon') return this.primary()
    return this.expression()
  }

  private range(
    start: { row: number; col: number },
    end: { row: number; col: number },
  ): CellResult[] {
    const values: CellResult[] = []
    const [top, bottom] = [Math.min(start.row, end.row), Math.max(start.row, end.row)]
    const [left, right] = [Math.min(start.col, end.col), Math.max(start.col, end.col)]
    if ((bottom - top + 1) * (right - left + 1) > 100_000) throw new FormulaError('#REF!')
    for (let row = top; row <= bottom; row += 1) {
      for (let col = left; col <= right; col += 1) values.push(this.read(row, col))
    }
    return values
  }

  private expect(paren: '(' | ')') {
    const token = this.next()
    if (token.type !== 'paren' || token.value !== paren) throw new FormulaError('#ERROR!')
  }
}

/**
 * Butun varaqni hisoblaydi. raw — foydalanuvchi yozgan matnlar ("=SUM(B2:B5)", "1250", "Jami").
 * Natija: son, matn, xato kodi yoki null (bo'sh katak).
 */
export function createEvaluator(raw: readonly (readonly string[])[]) {
  const cache = new Map<string, CellResult>()
  const visiting = new Set<string>()

  function valueAt(row: number, col: number): CellResult {
    const key = `${row}:${col}`
    const cached = cache.get(key)
    if (cached !== undefined) return cached
    const source = raw[row]?.[col] ?? ''

    let result: CellResult
    if (source.trim() === '') result = null
    else if (!source.startsWith('=')) result = parseNumber(source) ?? source
    else if (visiting.has(key)) return '#CYCLE!'
    else {
      visiting.add(key)
      try {
        result = new Parser(tokenize(source.slice(1)), valueAt).parse()
      } catch (error) {
        result = error instanceof FormulaError ? error.code : '#ERROR!'
      } finally {
        visiting.delete(key)
      }
    }
    cache.set(key, result)
    return result
  }

  return valueAt
}

/** Bitta formulani hisoblash (testlar va tezkor tekshiruv uchun) */
export function evaluateFormula(
  formula: string,
  raw: readonly (readonly string[])[] = [],
): CellResult {
  const sheet = [...raw, [formula.startsWith('=') ? formula : `=${formula}`]]
  return createEvaluator(sheet)(sheet.length - 1, 0)
}
