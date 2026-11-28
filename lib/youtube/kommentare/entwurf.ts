/** System-Prompt und Nachbearbeitung der drei englischen Kommentar-Entwürfe. */

import { begrenzeSaetze } from '@/lib/youtube/kommentare/text'
import type { KommentarEntwuerfe } from '@/lib/youtube/kommentare/types'

export const KOMMENTAR_SCHEMA = {
  type: 'object',
  properties: {
    moat_insight: { type: 'string' },
    risk_counterpoint: { type: 'string' },
    concise_takeaway: { type: 'string' },
  },
  required: ['moat_insight', 'risk_counterpoint', 'concise_takeaway'],
}

export const KOMMENTAR_SYSTEM = [
  'You write YouTube comments as a quality-compounder analyst.',
  'Return only the JSON object.',
  'English only.',
  'No greeting, no "Great video", no praise, no emojis, no hashtags, no self-promotion, no marketing fluff, no calls to action, no links.',
  'Analytical added value only. Do not invent figures, growth rates, margins, or multiples that are not in the source. If a number is absent, stay qualitative.',
  'moat_insight: 3 or 4 sentences. A concrete addition on competitive advantage, ROIC, capital allocation, or industry structure.',
  'risk_counterpoint: 3 or 4 sentences. A sober blind spot, valuation risk, or counterargument that the video does not address.',
  'concise_takeaway: exactly 2 sentences. A sharp placement of the core thesis.',
  'Plain sentences. No bullets, no labels, no quotation marks wrapping the whole comment.',
].join('\n')

function feld(raw: unknown): string {
  return typeof raw === 'string' ? raw : ''
}

export function normalisiereEntwuerfe(raw: unknown): KommentarEntwuerfe | null {
  const o = rohObjekt(raw)
  if (!o) return null
  const moat = begrenzeSaetze(feld(o.moat_insight), 4)
  const risiko = begrenzeSaetze(feld(o.risk_counterpoint), 4)
  const kern = begrenzeSaetze(feld(o.concise_takeaway), 2)
  if (moat.length < 40 || risiko.length < 40 || kern.length < 20) return null
  return { moat_insight: moat, risk_counterpoint: risiko, concise_takeaway: kern }
}

function rohObjekt(raw: unknown): Record<string, unknown> | null {
  if (raw && typeof raw === 'object') return raw as Record<string, unknown>
  if (typeof raw !== 'string') return null
  const text = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  try {
    const o = JSON.parse(text) as unknown
    return o && typeof o === 'object' ? (o as Record<string, unknown>) : null
  } catch {
    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    if (start < 0 || end <= start) return null
    try {
      const o = JSON.parse(text.slice(start, end + 1)) as unknown
      return o && typeof o === 'object' ? (o as Record<string, unknown>) : null
    } catch {
      return null
    }
  }
}

export function userPrompt(input: {
  kanal: string
  titel: string
  quelle: 'transkript' | 'rss'
  text: string
}): string {
  const herkunft = input.quelle === 'transkript' ? 'English transcript' : 'Title and description only (no captions yet)'
  return [
    `Channel: ${input.kanal}`,
    `Title: ${input.titel}`,
    `Source: ${herkunft}`,
    '',
    input.text,
  ].join('\n')
}
