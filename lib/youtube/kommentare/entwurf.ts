/** System-Prompt und Nachbearbeitung der drei englischen Kommentar-Entwürfe. */

import { begrenzeSaetze } from '@/lib/youtube/kommentare/text'
import type { KommentarEntwurfKey, KommentarEntwuerfe } from '@/lib/youtube/kommentare/types'

export const KOMMENTAR_ENTWURF_KEYS: readonly KommentarEntwurfKey[] = [
  'moat_insight',
  'risk_counterpoint',
  'concise_takeaway',
]

export const KOMMENTAR_SCHEMA = {
  type: 'object',
  properties: {
    moat_insight: { type: 'string' },
    risk_counterpoint: { type: 'string' },
    concise_takeaway: { type: 'string' },
    recommended_key: {
      type: 'string',
      enum: ['moat_insight', 'risk_counterpoint', 'concise_takeaway'],
    },
    recommended_reason: { type: 'string' },
  },
  required: ['moat_insight', 'risk_counterpoint', 'concise_takeaway', 'recommended_key', 'recommended_reason'],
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
  'recommended_key: Pick the SINGLE draft (moat_insight, risk_counterpoint, or concise_takeaway) that adds the sharpest, most natural value to THIS specific video. If two fit equally well, avoid repeating the most recently used category.',
  'recommended_reason: Short 4 to 12 word rationale in German or English explaining why this draft fits best.',
  'Plain sentences. No bullets, no labels, no quotation marks wrapping the whole comment.',
].join('\n')

function feld(raw: unknown): string {
  return typeof raw === 'string' ? raw : ''
}

function istEntwurfKey(wert: unknown): wert is KommentarEntwurfKey {
  return typeof wert === 'string' && (KOMMENTAR_ENTWURF_KEYS as readonly string[]).includes(wert)
}

export function normalisiereEntwuerfe(raw: unknown): KommentarEntwuerfe | null {
  const o = rohObjekt(raw)
  if (!o) return null
  const moat = begrenzeSaetze(feld(o.moat_insight), 4)
  const risiko = begrenzeSaetze(feld(o.risk_counterpoint), 4)
  const kern = begrenzeSaetze(feld(o.concise_takeaway), 2)
  if (moat.length < 40 || risiko.length < 40 || kern.length < 20) return null
  const recommendedKey = istEntwurfKey(o.recommended_key) ? o.recommended_key : null
  const recommendedReason = feld(o.recommended_reason).replace(/\s+/g, ' ').trim().slice(0, 140) || null
  return {
    moat_insight: moat,
    risk_counterpoint: risiko,
    concise_takeaway: kern,
    ...(recommendedKey ? { recommended_key: recommendedKey } : {}),
    ...(recommendedReason ? { recommended_reason: recommendedReason } : {}),
  }
}

/**
 * Wählt den besten Vorschlag unter Berücksichtigung der Abwechslung:
 * Verhindert, dass dieselbe Kategorie 3x direkt hintereinander empfohlen wird.
 */
export function waehleEmpfohlenenEntwurf(
  entwuerfe: KommentarEntwuerfe,
  zuletztGenutzt: KommentarEntwurfKey[] = [],
): KommentarEntwurfKey {
  const rec = istEntwurfKey(entwuerfe.recommended_key) ? entwuerfe.recommended_key : null
  if (rec && !(zuletztGenutzt[0] === rec && zuletztGenutzt[1] === rec)) {
    return rec
  }
  const kandidat = KOMMENTAR_ENTWURF_KEYS.find((k) => k !== zuletztGenutzt[0] && k !== rec)
    ?? KOMMENTAR_ENTWURF_KEYS.find((k) => k !== zuletztGenutzt[0])
    ?? 'moat_insight'
  return kandidat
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
  zuletztGenutzt?: KommentarEntwurfKey[]
}): string {
  const herkunft = input.quelle === 'transkript' ? 'English transcript' : 'Title and description only (no captions yet)'
  const lines = [
    `Channel: ${input.kanal}`,
    `Title: ${input.titel}`,
    `Source: ${herkunft}`,
  ]
  if (input.zuletztGenutzt?.length) {
    lines.push(
      `Recent posted categories (newest first): ${input.zuletztGenutzt.join(', ')} — prefer variety when two drafts fit equally well.`,
    )
  }
  lines.push('', input.text)
  return lines.join('\n')
}
