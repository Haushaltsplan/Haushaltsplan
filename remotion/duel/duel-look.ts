/**
 * Clean Dark High-End UI-Tokens (#0A0A0C) für „Head-to-Head Stock Duels“.
 * Konsistente Farbcodierung:
 *   - Ticker A: Cyan / Blau (#38BDF8)
 *   - Ticker B: Amber / Gold (#F59E0B)
 */
import type { DuelVideoPlan } from '../../lib/youtube/duel/duel-types'
import {
  badgeTextColor,
  buildColorPalette,
  resolveDuelBrandColors,
} from '../../lib/youtube/duel/duel-colors'
import {
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_LINIE,
  LONG_MONO,
  LONG_MUTED,
  LONG_ROT,
  LONG_SANS,
  LONG_SERIF,
  LONG_SERIF_KURSIV,
  LONG_TEXT,
  mitAlpha,
} from '../longform/long-look'

export const DUEL_BG = '#0A0A0C'
export const DUEL_CARD = '#121216'
export const DUEL_CARD_ELEVATED = '#17171D'
export const DUEL_BORDER = 'rgba(243, 241, 236, 0.09)'
export const DUEL_BORDER_STRONG = 'rgba(243, 241, 236, 0.17)'
export const DUEL_COLOR_A = '#38BDF8'
export const DUEL_COLOR_B = '#F59E0B'
export const DUEL_SPY = 'rgba(220, 224, 234, 0.55)'

export function duelColorsOf(plan: Pick<DuelVideoPlan, 'colorA' | 'colorB'>): {
  colorA: string
  colorB: string
} {
  return {
    colorA: plan.colorA || DUEL_COLOR_A,
    colorB: plan.colorB || DUEL_COLOR_B,
  }
}

export function fmtMoneyM(n: number | null | undefined, currency = 'USD'): string {
  if (n == null || !Number.isFinite(n)) return '—'
  const sym = currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : '$'
  const abs = Math.abs(n)
  const sign = n < 0 ? '-' : ''
  if (abs >= 1_000_000) return `${sign}${sym}${(abs / 1_000_000).toFixed(2)}T`
  if (abs >= 1_000) return `${sign}${sym}${(abs / 1_000).toFixed(1)}B`
  return `${sign}${sym}${Math.round(abs)}M`
}

export function fmtUsd(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return `$${Math.round(n).toLocaleString('en-US')}`
}

export function fmtPct(n: number | null | undefined, digits = 1, signed = false): string {
  if (n == null || !Number.isFinite(n)) return '—'
  const prefix = signed && n > 0 ? '+' : ''
  return `${prefix}${n.toFixed(digits)}%`
}

export function fmtMult(n: number | null | undefined, digits = 1): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return `${n.toFixed(digits)}x`
}

export {
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_LINIE,
  LONG_MONO,
  LONG_MUTED,
  LONG_ROT,
  LONG_SANS,
  LONG_SERIF,
  LONG_SERIF_KURSIV,
  LONG_TEXT,
  badgeTextColor,
  buildColorPalette,
  mitAlpha,
  resolveDuelBrandColors,
}
