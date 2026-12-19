import { AppError } from './errors'

/**
 * Telefon yoki kompyuterdan tanlangan rasmni brauzerning o'zida kichraytiradi:
 * serverga 5 MB lik surat emas, kerakli o'lchamdagisi boradi.
 */

async function loadBitmap(file: Blob): Promise<ImageBitmap> {
  try {
    // "from-image" — telefon yonboshlab olgan surat to'g'ri turadi
    return await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new AppError('imageInvalid')
  }
}

function draw(
  bitmap: ImageBitmap,
  source: { x: number; y: number; width: number; height: number },
  width: number,
  height: number,
  quality: number,
): string {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new AppError('imageInvalid')
  // Shaffof PNG qora bo'lib qolmasin
  context.fillStyle = '#fff'
  context.fillRect(0, 0, width, height)
  context.drawImage(bitmap, source.x, source.y, source.width, source.height, 0, 0, width, height)
  return canvas.toDataURL('image/jpeg', quality)
}

/** Xodim rasmi: o'rtasidan kvadrat qirqiladi (320×320, ~30 KB) */
export async function toPhoto(file: Blob, size = 320): Promise<string> {
  const bitmap = await loadBitmap(file)
  try {
    const side = Math.min(bitmap.width, bitmap.height)
    const source = {
      x: (bitmap.width - side) / 2,
      // Portretda yuz odatda yuqoriroqda bo'ladi
      y: bitmap.height > bitmap.width ? (bitmap.height - side) / 3 : 0,
      width: side,
      height: side,
    }
    for (const quality of [0.85, 0.7, 0.5]) {
      const image = draw(bitmap, source, size, size, quality)
      // Bazadagi chegara: 150 000 belgi
      if (image.length <= 140_000) return image
    }
    throw new AppError('imageInvalid')
  } finally {
    bitmap.close()
  }
}

/** Chek surati: matni o'qiladigan o'lchamda (uzun tomoni 1600 px gacha) */
export async function toDocumentImage(file: Blob, longest = 1600): Promise<string> {
  const bitmap = await loadBitmap(file)
  try {
    const scale = Math.min(1, longest / Math.max(bitmap.width, bitmap.height))
    return draw(
      bitmap,
      { x: 0, y: 0, width: bitmap.width, height: bitmap.height },
      Math.max(1, Math.round(bitmap.width * scale)),
      Math.max(1, Math.round(bitmap.height * scale)),
      0.85,
    )
  } finally {
    bitmap.close()
  }
}

/**
 * Xarajat cheki yoki o'tkazma skrinshoti — saqlash uchun: matni o'qiladi, hajmi bazadagi
 * chegaradan (400 000 belgi) kichik. Avval o'lcham, keyin sifat kamaytiriladi.
 */
export async function toReceiptImage(file: Blob): Promise<string> {
  const bitmap = await loadBitmap(file)
  try {
    for (const longest of [1400, 1100, 900]) {
      const scale = Math.min(1, longest / Math.max(bitmap.width, bitmap.height))
      const width = Math.max(1, Math.round(bitmap.width * scale))
      const height = Math.max(1, Math.round(bitmap.height * scale))
      for (const quality of [0.8, 0.65, 0.5]) {
        const image = draw(
          bitmap,
          { x: 0, y: 0, width: bitmap.width, height: bitmap.height },
          width,
          height,
          quality,
        )
        if (image.length <= 380_000) return image
      }
    }
    throw new AppError('imageInvalid')
  } finally {
    bitmap.close()
  }
}

/** "data:image/jpeg;base64,…" → fayl (tarmoqqa rasmning o'zi yuboriladi) */
export function dataUrlToBlob(url: string): Blob {
  const [head = '', data = ''] = url.split(',', 2)
  const raw = atob(data)
  const bytes = new Uint8Array(raw.length)
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index)
  return new Blob([bytes], { type: /^data:([^;,]+)/.exec(head)?.[1] ?? 'image/jpeg' })
}
