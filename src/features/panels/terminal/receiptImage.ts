import type { ReceiptRow } from './receiptDoc'

/** Chekni rasm (PNG) qilib chizadi — yuklab olish va chop etish uchun. 80 mm qog'oz nisbatida. */

const WIDTH = 576
const PAD = 40
const FONT = "'Consolas', 'SF Mono', 'Roboto Mono', 'Courier New', monospace"
const INK = '#1b1b1b'
const SOFT = '#555'
/** Pastki va yuqori "yirtilgan" chet tishlari */
const TOOTH = 16

/** Matnni berilgan kenglikka sig'adigan qatorlarga bo'ladi (bo'shliqdan, bo'lmasa — harfdan) */
export function wrapText(
  text: string,
  width: number,
  measure: (value: string) => number,
): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (measure(next) <= width) {
      line = next
      continue
    }
    if (line) lines.push(line)
    line = word
    while (measure(line) > width && line.length > 1) {
      let cut = line.length - 1
      while (cut > 1 && measure(line.slice(0, cut)) > width) cut -= 1
      lines.push(line.slice(0, cut))
      line = line.slice(cut)
    }
  }
  if (line) lines.push(line)
  return lines
}

export function drawReceipt(rows: readonly ReceiptRow[], scale = 2): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas')
  const inner = WIDTH - PAD * 2
  const font = (size: number, weight = 400) => `${weight} ${size}px ${FONT}`
  const measure = (size: number, weight?: number) => (value: string) => {
    context.font = font(size, weight)
    return context.measureText(value).width
  }

  /** draw = false — faqat balandlikni hisoblaydi */
  const paint = (draw: boolean): number => {
    let y = TOOTH + 34
    const write = (text: string, x: number, size: number, weight: number, color: string) => {
      if (!draw) return
      context.font = font(size, weight)
      context.fillStyle = color
      context.fillText(text, x, y)
    }
    const centered = (text: string, size: number, weight: number, color: string, gap: number) => {
      for (const line of wrapText(text, inner, measure(size, weight))) {
        y += size
        context.textAlign = 'center'
        write(line, WIDTH / 2, size, weight, color)
        y += gap
      }
    }
    for (const row of rows) {
      if (row.type === 'title') centered(row.text.toUpperCase(), 30, 700, INK, 8)
      else if (row.type === 'center')
        centered(row.text, row.small ? 19 : 23, row.small ? 400 : 700, row.small ? SOFT : INK, 7)
      else if (row.type === 'rule') {
        y += 14
        if (draw) {
          context.strokeStyle = '#9a9a9a'
          context.lineWidth = 2
          context.setLineDash([8, 7])
          context.beginPath()
          context.moveTo(PAD, y)
          context.lineTo(WIDTH - PAD, y)
          context.stroke()
          context.setLineDash([])
        }
        y += 12
      } else if (row.type === 'pair') {
        const size = 22
        const labelWidth = measure(size)(row.label)
        const lines = wrapText(row.value, inner - labelWidth - 24, measure(size, 600))
        lines.forEach((line, index) => {
          y += size
          if (index === 0) {
            context.textAlign = 'left'
            write(row.label, PAD, size, 400, SOFT)
          }
          context.textAlign = 'right'
          write(line, WIDTH - PAD, size, 600, INK)
          y += 10
        })
      } else if (row.type === 'total') {
        y += 30
        context.textAlign = 'left'
        write(row.label, PAD, 24, 700, INK)
        // Katta summa ham bitta qatorga sig'adi
        let size = 40
        while (size > 24 && measure(size, 700)(row.value) > inner - 130) size -= 2
        context.textAlign = 'right'
        write(row.value, WIDTH - PAD, size, 700, INK)
        y += 16
      } else {
        y += 12
        const size = 22
        const width = measure(size, 700)(row.text) + 44
        if (draw) {
          context.strokeStyle = row.refund ? '#b42121' : '#166534'
          context.lineWidth = 3
          context.strokeRect((WIDTH - width) / 2, y, width, 42)
        }
        y += 29
        context.textAlign = 'center'
        write(row.text, WIDTH / 2, size, 700, row.refund ? '#b42121' : '#166534')
        y += 25
      }
    }
    return y + 26 + TOOTH
  }

  const height = Math.ceil(paint(false))
  canvas.width = WIDTH * scale
  canvas.height = height * scale
  context.scale(scale, scale)
  // Qog'oz: tepasi va pasti tishli
  context.fillStyle = '#fff'
  context.beginPath()
  context.moveTo(0, TOOTH)
  for (let x = 0; x < WIDTH; x += TOOTH) {
    context.lineTo(x + TOOTH / 2, 0)
    context.lineTo(x + TOOTH, TOOTH)
  }
  context.lineTo(WIDTH, height - TOOTH)
  for (let x = WIDTH; x > 0; x -= TOOTH) {
    context.lineTo(x - TOOTH / 2, height)
    context.lineTo(x - TOOTH, height - TOOTH)
  }
  context.closePath()
  context.fill()
  paint(true)
  return canvas
}

export function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('canvas'))), 'image/png')
  })
}

/** "data:image/jpeg;base64,…" → fayl (yuklab olish uchun) */
export function dataUrlBlob(url: string): Blob {
  const [head = '', body = ''] = url.split(',')
  const bytes = Uint8Array.from(atob(body), (char) => char.charCodeAt(0))
  return new Blob([bytes], { type: /^data:([^;]+)/.exec(head)?.[1] ?? 'image/jpeg' })
}

/** Faqat chekni chop etadi (sahifaning qolgan qismi chiqmaydi) */
export function printReceipt(image: string): void {
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  frame.srcdoc = `<!doctype html><style>@page{margin:6mm}body{margin:0}img{width:76mm;display:block;margin:0 auto}</style><img src="${image}">`
  frame.onload = () => {
    const view = frame.contentWindow
    if (!view) return
    view.onafterprint = () => frame.remove()
    view.focus()
    view.print()
    // Ba'zi telefonlarda "afterprint" kelmaydi
    window.setTimeout(() => frame.remove(), 120_000)
  }
  document.body.append(frame)
}
