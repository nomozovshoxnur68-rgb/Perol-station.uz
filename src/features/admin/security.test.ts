import { describe, expect, it } from 'vitest'
import { describeAgent } from '@/lib/userAgent'
import { countRecentFailures, type LoginEvent } from './security'

describe('qurilma nomi', () => {
  it('brauzer va tizimni qisqa koʻrsatadi', () => {
    expect(
      describeAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      ),
    ).toBe('Chrome · Windows')
    expect(
      describeAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0',
      ),
    ).toBe('Edge · Windows')
    expect(
      describeAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',
      ),
    ).toBe('Safari · iOS')
    expect(
      describeAgent(
        'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36',
      ),
    ).toBe('Chrome · Android')
    expect(describeAgent('Chrome · Android')).toBe('Chrome · Android')
    expect(describeAgent(null)).toBe('—')
  })
})

describe('notoʻgʻri 2FA kodlari', () => {
  it('faqat soʻnggi 24 soatdagilarini sanaydi', () => {
    const now = new Date('2026-12-08T12:00:00Z')
    const event = (kind: LoginEvent['kind'], hoursAgo: number): LoginEvent => ({
      id: hoursAgo,
      userId: 'u',
      kind,
      ip: null,
      userAgent: null,
      createdAt: new Date(now.getTime() - hoursAgo * 3_600_000).toISOString(),
    })
    expect(
      countRecentFailures(
        [
          event('mfa_failed', 1),
          event('mfa_failed', 23),
          event('mfa_failed', 25),
          event('login', 2),
        ],
        now,
      ),
    ).toBe(2)
  })
})
