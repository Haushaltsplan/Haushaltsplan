/**
 * Clean Dark High-End UI-Tokens (#0A0A0C) für den Quarterly-Earnings-Modus.
 * Einheitliche Typografie & Farben passend zum bestehenden Remotion-Designsystem.
 */
import {
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_MONO,
  LONG_MUTED,
  LONG_ROT,
  LONG_SANS,
  LONG_SERIF,
  LONG_SERIF_KURSIV,
  LONG_TEXT,
  mitAlpha,
} from '../longform/long-look'

export const EARNINGS_BG = '#0A0A0C'
export const EARNINGS_CARD = '#121216'
export const EARNINGS_CARD_ELEVATED = '#17171D'
export const EARNINGS_GLASS = 'rgba(20, 20, 25, 0.88)'
export const EARNINGS_BORDER = 'rgba(243, 241, 236, 0.09)'
export const EARNINGS_BORDER_STRONG = 'rgba(243, 241, 236, 0.16)'
export const EARNINGS_SILVER = 'rgba(220, 224, 234, 0.72)'

/** Mobile-/TV-Mindestschriftgröße (~43 % Smartphone, ~41 % TV) für alle Labels, Badges & Sekundärtexte. */
export const EARNINGS_MIN_FONT_SIZE = 16
export const EARNINGS_TYPE = {
  minLabel: 16,
  eyebrow: 17,
  bodyCompact: 19,
  body: 21,
  cardTitle: 26,
  sectionTitle: 48,
} as const

/** Markenunabhängige semantische Farben (schützen vor roten Markenfarben wie ORCL #F80000). */
export const EARNINGS_AMBER = '#F59E0B'
export const EARNINGS_BLUE = '#38BDF8'
export const EARNINGS_DONUT_PALETTE = ['#38BDF8', '#A78BFA', '#F59E0B', '#2DD4BF', '#94A3B8'] as const

export function resolveSemanticToneColor(tone: 'green' | 'red' | 'amber' | 'neutral'): string {
  if (tone === 'green') return LONG_GRUEN
  if (tone === 'red') return LONG_ROT
  if (tone === 'amber') return EARNINGS_AMBER
  return EARNINGS_SILVER
}

export function resolveMarginDeltaColor(diffBps: number | null | undefined): string {
  if (diffBps == null || Math.abs(diffBps) <= 15) return EARNINGS_SILVER
  return diffBps > 15 ? LONG_GRUEN : LONG_ROT
}

export function resolveYoYGrowthColor(yoyPct: number | null | undefined): string {
  if (yoyPct == null || Math.abs(yoyPct) < 0.1) return EARNINGS_SILVER
  return yoyPct > 0 ? LONG_GRUEN : LONG_ROT
}

const COST_OR_OUTFLOW_KPI_RE =
  /\b(?:capex|capital\s+expenditures?|cash\s+outlays?|debt|leverage|sbc|stock[-\s]?based|dilution|expenses?|opex|costs?|churn|attrition|loss(?:es)?|burn|defaults?|charge[-\s]?offs?|write[-\s]?downs?|impairments?)\b/i

const SEVERE_COST_KPI_RE =
  /\b(?:debt|leverage|sbc|stock[-\s]?based|dilution|churn|attrition|loss(?:es)?|burn|defaults?|charge[-\s]?offs?|write[-\s]?downs?|impairments?)\b/i

export function isCostOrOutflowKpiName(name: string): boolean {
  return COST_OR_OUTFLOW_KPI_RE.test(name)
}

export function resolveKpiSemanticColor(kpi: {
  name: string
  yoyPct?: number | null
  status?: string | null
  actualValue?: number | null
}): string {
  if (kpi.status === 'MISS') return LONG_ROT
  if (isCostOrOutflowKpiName(kpi.name)) {
    if (kpi.actualValue != null && kpi.actualValue < 0) {
      return SEVERE_COST_KPI_RE.test(kpi.name) ? LONG_ROT : EARNINGS_AMBER
    }
    if (kpi.yoyPct != null && kpi.yoyPct > 15) {
      return SEVERE_COST_KPI_RE.test(kpi.name) ? LONG_ROT : EARNINGS_AMBER
    }
    if (kpi.yoyPct != null && kpi.yoyPct < -0.5) return LONG_GRUEN
    return EARNINGS_AMBER
  }
  if (kpi.yoyPct != null) {
    if (kpi.yoyPct > 0.1) return LONG_GRUEN
    if (kpi.yoyPct < -0.1) return LONG_ROT
    return EARNINGS_SILVER
  }
  return kpi.status === 'BEAT' ? LONG_GRUEN : EARNINGS_BLUE
}

export function resolveGuidanceDirectionColor(direction: string | null | undefined): string {
  const d = (direction || '').toUpperCase()
  if (d === 'RAISED') return LONG_GRUEN
  if (d === 'LOWERED') return LONG_ROT
  if (d === 'REAFFIRMED') return EARNINGS_AMBER
  return EARNINGS_SILVER
}

export {
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_MONO,
  LONG_MUTED,
  LONG_ROT,
  LONG_SANS,
  LONG_SERIF,
  LONG_SERIF_KURSIV,
  LONG_TEXT,
  mitAlpha,
}
