import { requireClient } from './api-client'
import { AppError, toAppError } from './errors'

/** Server (api/ai.ts) qaytaradigan xatolar — matni tarjimada: aiTask.<kod> */
export const AI_TASK_ERRORS = [
  'AI_NOT_CONFIGURED',
  'AI_KEY_INVALID',
  'AI_NO_CREDIT',
  'AI_MODEL_INVALID',
  'AI_TASK_LIMIT',
  'AI_BUSY',
  'AI_REFUSED',
  'SHIFT_NOT_OPEN',
  'IMAGE_INVALID',
  'AI_FAILED',
] as const
export type AiTaskError = (typeof AI_TASK_ERRORS)[number]

export type AiTaskResult<T> = { ok: true; data: T } | { ok: false; error: AiTaskError }

/** AI (ChatGPT yoki Claude) ishlatadigan server vazifasi (/api/ai?task=…) — odamning o'z tokeni bilan */
export async function runAiTask<T>(
  task: 'shift' | 'receipt' | 'slip' | 'payroll' | 'status',
  body: Record<string, unknown>,
): Promise<AiTaskResult<T>> {
  const { data } = await requireClient().auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new AppError('reauthenticate')
  let response: Response
  try {
    response = await fetch(`/api/ai?task=${task}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch (error) {
    throw toAppError(error)
  }
  if (response.status === 404) throw new AppError('serverMissing')
  if (response.status === 401) throw new AppError('reauthenticate')
  if (response.status === 403) throw new AppError('forbidden')
  const result = (await response.json().catch(() => null)) as Record<string, unknown> | null
  if (response.ok && result?.ok === true) return { ok: true, data: result as T }
  if (result && typeof result.error === 'string') {
    return {
      ok: false,
      error: AI_TASK_ERRORS.find((code) => code === result.error) ?? 'AI_FAILED',
    }
  }
  throw new AppError(response.status >= 500 ? 'serverMissing' : 'unknown')
}
