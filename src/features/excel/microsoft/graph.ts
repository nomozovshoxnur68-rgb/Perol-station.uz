import { MicrosoftError, microsoftToken } from './msal'

/**
 * OneDrive (Microsoft Graph): "Zapravka" papkasidagi Excel fayllar.
 * Fayl saytdan to'g'ridan-to'g'ri foydalanuvchining OneDrive'iga yoziladi, Excel Online'da
 * ochiladi va tahrirlanadi; saytning o'ziga ko'rish oynasi (embed) sifatida qo'yiladi.
 * Docs: https://learn.microsoft.com/en-us/graph/api/resources/driveitem
 */

const GRAPH = 'https://graph.microsoft.com/v1.0'
export const ONEDRIVE_FOLDER = 'Zapravka'
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

export class GraphError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message?: string) {
    super(message ?? `${status} ${code}`)
    this.name = 'GraphError'
    this.status = status
    this.code = code
  }
}

export interface DriveFile {
  id: string
  name: string
  size: number
  modifiedAt: string
  /** Excel Online'da ochish havolasi */
  webUrl: string
}

type Raw = Record<string, unknown>

async function graph(
  path: string,
  init: RequestInit = {},
  { interactive = false }: { interactive?: boolean } = {},
): Promise<Response> {
  const token = await microsoftToken(interactive)
  const response = await fetch(`${GRAPH}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...init.headers },
  })
  if (response.ok) return response
  let code = ''
  try {
    const body = (await response.json()) as { error?: { code?: string } }
    code = body.error?.code ?? ''
  } catch {
    code = ''
  }
  if (response.status === 401) throw new MicrosoftError('signedOut', code)
  throw new GraphError(response.status, code)
}

const json = async <T>(response: Response) => (await response.json()) as T

function mapFile(row: Raw): DriveFile {
  return {
    id: String(row.id ?? ''),
    name: String(row.name ?? ''),
    size: typeof row.size === 'number' ? row.size : 0,
    modifiedAt: String(row.lastModifiedDateTime ?? ''),
    webUrl: String(row.webUrl ?? ''),
  }
}

/** Kirgan odamning ismi va emaili */
export async function fetchMicrosoftMe(): Promise<{ name: string; email: string }> {
  const me = await json<Raw>(await graph('/me?$select=displayName,mail,userPrincipalName'))
  return {
    name: String(me.displayName ?? ''),
    email: String(me.mail ?? me.userPrincipalName ?? ''),
  }
}

/** "Zapravka" papkasidagi Excel fayllar (eng yangisi birinchi). Papka yo'q bo'lsa — bo'sh */
export async function listExcelFiles(): Promise<DriveFile[]> {
  try {
    const page = await json<{ value?: Raw[] }>(
      await graph(
        `/me/drive/root:/${ONEDRIVE_FOLDER}:/children?$select=id,name,size,lastModifiedDateTime,webUrl,file&$top=200`,
      ),
    )
    return (page.value ?? [])
      .filter((row) => typeof row.file === 'object' && /\.xlsx$/i.test(String(row.name ?? '')))
      .map(mapFile)
      .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt))
  } catch (error) {
    if (error instanceof GraphError && error.status === 404) return []
    throw error
  }
}

async function ensureFolder(): Promise<void> {
  try {
    await graph(`/me/drive/root:/${ONEDRIVE_FOLDER}?$select=id`)
  } catch (error) {
    if (!(error instanceof GraphError) || error.status !== 404) throw error
    try {
      await graph('/me/drive/root/children', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: ONEDRIVE_FOLDER,
          folder: {},
          '@microsoft.graph.conflictBehavior': 'fail',
        }),
      })
    } catch (createError) {
      // Bir vaqtda boshqa oynada yaratilgan bo'lsa — mayli
      if (!(createError instanceof GraphError) || createError.status !== 409) throw createError
    }
  }
}

/** Faylni papkaga yozadi (shu nomli fayl bo'lsa — yangi nom bilan, eskisi o'chmaydi) */
export async function uploadExcel(name: string, blob: Blob): Promise<DriveFile> {
  await ensureFolder()
  const safe = name.replace(/[\\/:*?"<>|#%]/g, '_').slice(0, 120)
  const response = await graph(
    `/me/drive/root:/${ONEDRIVE_FOLDER}/${encodeURIComponent(safe)}:/content?@microsoft.graph.conflictBehavior=rename`,
    { method: 'PUT', headers: { 'Content-Type': XLSX_TYPE }, body: blob },
    { interactive: true },
  )
  return mapFile(await json<Raw>(response))
}

/**
 * Saytga qo'yiladigan ko'rish oynasi manzili (vaqtinchalik, faqat shu odamga).
 * Bu akkaunt turida ishlamasa — null: unda faqat "Excel'da ochish" qoladi.
 * Xavfsizlik: "embed" (havolasi bor har kimga ochiq) havola ATAYIN yaratilmaydi —
 * pul hisobotlari begona qo'lga tushmasin.
 */
export async function excelViewerUrl(id: string): Promise<string | null> {
  try {
    const preview = await json<{ getUrl?: string }>(
      await graph(`/me/drive/items/${encodeURIComponent(id)}/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      }),
    )
    return preview.getUrl?.startsWith('https://') ? preview.getUrl : null
  } catch (error) {
    if (error instanceof MicrosoftError) throw error
    if (error instanceof GraphError && error.status < 500 && error.status !== 429) return null
    throw error
  }
}

/** Faylning o'zini yuklab oladi (saytdagi jadvalga ochish uchun) */
export async function downloadExcel(id: string): Promise<Blob> {
  const item = await json<Raw>(
    await graph(
      `/me/drive/items/${encodeURIComponent(id)}?$select=id,@microsoft.graph.downloadUrl`,
    ),
  )
  const url = item['@microsoft.graph.downloadUrl']
  if (typeof url !== 'string' || !url.startsWith('https://')) {
    throw new GraphError(500, 'noDownloadUrl')
  }
  // Bu manzil vaqtinchalik va o'zi ruxsatli — kalit (token) yuborilmaydi
  const response = await fetch(url)
  if (!response.ok) throw new GraphError(response.status, 'downloadFailed')
  return response.blob()
}
