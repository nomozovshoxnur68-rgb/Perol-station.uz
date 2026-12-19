// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CameraResult } from './cameraClient'
import { usePhoneCamera, wasRunning } from './usePhoneCamera'

const api = vi.hoisted(() => ({ ping: vi.fn(), send: vi.fn() }))
vi.mock('./cameraClient', async (original) => ({
  ...(await original<typeof import('./cameraClient')>()),
  pingCamera: api.ping,
  sendPhoto: api.send,
}))

const KEY = `kz_${'0'.repeat(64)}`
const ready: CameraResult = {
  ok: true,
  camera: 'Kirish',
  plates: true,
  watchEvery: null,
  plate: null,
  confidence: null,
}
const track = { stop: vi.fn(), addEventListener: vi.fn() }
const getUserMedia = vi.fn()

const open = () => renderHook(() => usePhoneCamera(KEY, { current: null }))

describe('Telefon-kamera', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    api.ping.mockResolvedValue(ready)
    getUserMedia.mockResolvedValue({ getTracks: () => [track], getVideoTracks: () => [track] })
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    })
  })
  afterEach(() => vi.useRealTimers())

  it('yoqiladi, nomini serverdan oladi va toʻxtatilsa kamera yopiladi', async () => {
    const { result } = open()
    act(() => result.current.start())
    await waitFor(() => expect(result.current.state).toBe('running'))
    expect(result.current.name).toBe('Kirish')
    expect(wasRunning()).toBe(true)

    act(() => result.current.stop())
    expect(result.current.state).toBe('idle')
    expect(track.stop).toHaveBeenCalled()
    // Oʻzi toʻxtatgan boʻlsa, sahifa qayta ochilganda oʻz-oʻzidan yonmaydi
    expect(wasRunning()).toBe(false)
  })

  it('internet yoʻq boʻlsa ham kamera ochiladi, aloqa tiklangach ogohlantirish yoʻqoladi', async () => {
    api.ping.mockResolvedValue({ ok: false, error: 'NETWORK' })
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { result } = open()
    act(() => result.current.start())
    await waitFor(() => expect(result.current.state).toBe('running'))
    expect(result.current.problem).toBe('NETWORK')

    api.ping.mockResolvedValue(ready)
    await act(() => vi.advanceTimersByTimeAsync(31_000))
    expect(result.current.problem).toBeNull()
    expect(result.current.name).toBe('Kirish')
  })

  it('kalit almashtirilgan boʻlsa, kamera ochilmaydi va qayta urinmaydi', async () => {
    api.ping.mockResolvedValue({ ok: false, error: 'CAMERA_KEY_INVALID' })
    const { result } = open()
    act(() => result.current.start())
    await waitFor(() => expect(result.current.problem).toBe('CAMERA_KEY_INVALID'))
    expect(result.current.state).toBe('idle')
    expect(getUserMedia).not.toHaveBeenCalled()
    expect(wasRunning()).toBe(false)
  })

  it('ruxsat berilmasa — sababi aytiladi', async () => {
    getUserMedia.mockRejectedValue(new DOMException('no', 'NotAllowedError'))
    const { result } = open()
    act(() => result.current.start())
    await waitFor(() => expect(result.current.problem).toBe('denied'))
    expect(result.current.state).toBe('idle')
  })

  it('kamera ochilguncha sahifa yopilsa, kamera yoniq qolmaydi', async () => {
    let give: (media: unknown) => void = () => undefined
    getUserMedia.mockReturnValue(new Promise((resolve) => (give = resolve)))
    const { result, unmount } = open()
    act(() => result.current.start())
    await waitFor(() => expect(getUserMedia).toHaveBeenCalled())
    unmount()
    await act(async () => give({ getTracks: () => [track], getVideoTracks: () => [track] }))
    expect(track.stop).toHaveBeenCalled()
  })
})
