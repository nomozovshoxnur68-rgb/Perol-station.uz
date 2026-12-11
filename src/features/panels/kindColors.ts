import type { TerminalKind } from './types'

/** Har bir karta turining rangi — terminal.css dagi --kc-* (yorug' va qorong'i mavzu uchun) */
export const KIND_COLOR: Record<TerminalKind, string> = {
  uzcard: 'var(--kc-uzcard)',
  humo: 'var(--kc-humo)',
  visa: 'var(--kc-visa)',
  mastercard: 'var(--kc-mastercard)',
  unionpay: 'var(--kc-unionpay)',
  click: 'var(--kc-click)',
  payme: 'var(--kc-payme)',
  uzum: 'var(--kc-uzum)',
  other: 'var(--kc-other)',
}
