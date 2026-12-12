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

const CLEAN_DOLLAR_STEPS = [
  2_000, 5_000, 10_000, 20_000, 25_000, 30_000, 50_000, 100_000, 200_000, 250_000, 500_000, 1_000_000,
] as const

export function fmtUsdAxis(v: number): string {
  const abs = Math.abs(v)
  const sign = v < 0 ? '-' : ''
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000
    return `${sign}$${Number.isInteger(m) ? m : m.toFixed(1).replace(/\.0$/, '')}M`
  }
  if (abs >= 1_000) {
    const k = abs / 1_000
    return `${sign}$${Number.isInteger(k) ? k : k.toFixed(1).replace(/\.0$/, '')}k`
  }
  return `${sign}$${Math.round(abs)}`
}

export function computeCleanDollarScale(
  minVal: number,
  maxVal: number,
): { yMin: number; yMax: number; ticks: number[] } {
  const lo = Number.isFinite(minVal) ? Math.max(0, minVal) : 0
  const hi = Number.isFinite(maxVal) ? Math.max(lo + 10_000, maxVal) : 70_000
  const anchorTenK = lo >= 6_500 && lo <= 11_500

  for (const maxTicks of [5, 6]) {
    for (const step of CLEAN_DOLLAR_STEPS) {
      const firstTick = anchorTenK && step <= 30_000 ? 10_000 : Math.max(0, Math.floor(lo / step) * step)
      const stepsNeeded = Math.max(3, Math.ceil((hi - firstTick) / step))
      const count = stepsNeeded + 1
      if (count >= 4 && count <= maxTicks) {
        const ticks: number[] = []
        for (let i = 0; i < count; i++) ticks.push(firstTick + i * step)
        return {
          yMin: lo >= ticks[0]! ? ticks[0]! : Math.min(ticks[0]!, Math.max(0, lo * 0.95)),
          yMax: Math.max(ticks[ticks.length - 1]!, hi * 1.04),
          ticks,
        }
      }
    }
  }

  return { yMin: lo, yMax: hi, ticks: [10_000, 30_000, 50_000, 70_000] }
}

function parseDateMs(d: string): number {
  const s = (d || '').trim()
  if (/^\d{4}$/.test(s)) return Date.UTC(Number(s), 0, 1)
  if (/^\d{4}-\d{2}$/.test(s)) {
    const [yr, mo] = s.split('-').map(Number)
    return Date.UTC(yr!, (mo || 1) - 1, 1)
  }
  const t = Date.parse(s)
  return Number.isFinite(t) ? t : Number.NaN
}

/** Zeitproportionale X-Skala über Kalenderdaten (mit Index-Fallback bei fehlenden Daten). */
export function createTimeXScale(dates: string[], x0: number, x1: number): (idxFloat: number) => number {
  const n = dates.length
  if (n < 2) return () => x0
  const ts = dates.map(parseDateMs)
  const t0 = ts[0]!
  const t1 = ts[n - 1]!
  const span = t1 - t0
  const valid = Number.isFinite(t0) && Number.isFinite(t1) && span > 0 && ts.every((t) => Number.isFinite(t))
  if (!valid) {
    return (idxFloat: number) => {
      const clamped = Math.max(0, Math.min(n - 1, idxFloat))
      return x0 + ((x1 - x0) * clamped) / Math.max(1, n - 1)
    }
  }
  return (idxFloat: number) => {
    const clamped = Math.max(0, Math.min(n - 1, idxFloat))
    const lo = Math.floor(clamped)
    const hi = Math.min(n - 1, Math.ceil(clamped))
    const frac = clamped - lo
    const t = ts[lo]! + (ts[hi]! - ts[lo]!) * frac
    const norm = Math.max(0, Math.min(1, (t - t0) / span))
    return x0 + (x1 - x0) * norm
  }
}

export function extractCleanYearTicks(
  dates: string[],
  xOfIndex: (idx: number) => number,
  minPixelGap = 95,
): { x: number; year: string }[] {
  if (dates.length < 2) return []
  const startYear = Number(dates[0]?.slice(0, 4))
  const endYear = Number(dates[dates.length - 1]?.slice(0, 4))
  const x0 = xOfIndex(0)
  const x1 = xOfIndex(dates.length - 1)
  if (!Number.isFinite(startYear) || !Number.isFinite(endYear)) return []
  if (endYear <= startYear) return [{ x: x0, year: String(startYear) }]

  const span = endYear - startYear
  const width = Math.max(1, x1 - x0)

  let step: number
  if (span >= 8 && span % 2 === 0 && width / (span / 2) >= minPixelGap) {
    step = 2
  } else if (span >= 9 && span % 3 === 0 && width / (span / 3) >= minPixelGap) {
    step = 3
  } else if (width / span >= minPixelGap) {
    step = 1
  } else {
    const maxSlots = Math.max(2, Math.floor(width / minPixelGap))
    step = Math.max(2, Math.ceil(span / maxSlots))
  }

  const out: { x: number; year: string }[] = []
  for (let yr = startYear; yr <= endYear; yr += step) {
    out.push({
      x: x0 + (width * (yr - startYear)) / span,
      year: String(yr),
    })
  }
  return out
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
