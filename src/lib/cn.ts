import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

/**
 * Tailwind class'larini birlashtiradi va to'qnashuvlarni hal qiladi.
 * Misol: cn('px-2 py-1', isActive && 'bg-brand', 'px-4') -> 'py-1 bg-brand px-4'
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}
