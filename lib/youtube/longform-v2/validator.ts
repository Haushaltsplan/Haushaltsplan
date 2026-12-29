/**
 * Deterministische Prüfungen (ohne KI) für das 12–13-Minuten High-End Format:
 * - Wortbudget (1.550–1.750 Wörter gesamt, pro Kapitel im Zielkorridor)
 * - Zahlen-Disziplin (jede Zahl kommt aus fundamentals.json)
 * - Anti-Monotonie-Regel (keine identischen Chart-Typen hintereinander, Fokus-Wechsel alle ~8–12 s)
 * - Flow-Schutz (kein gesprochenes Like & Subscribe, Kapitel 1 Einstieg & Open Loop, kein Deutsch)
 */
import { klingtNachDeutsch } from '@/lib/youtube/longform/longform-en'
import { zahlenImText } from '@/lib/youtube/longform/longform-format'
import { bereinigeDisplayText, pruefeTtsSanity } from '@/lib/youtube/longform-v2/tts-sanitizer'
import type { FactEntry, KapitelPlan, VideoPlan, VisualBeat } from '@/lib/youtube/longform-v2/types'
import {
  LONGFORM_WORT_BUDGET,
  MIDROLL_ABO_KAPITEL,
  PLUMPE_ABO_FLOSKELN,
  enthaeltAboAufruf,
  pruefeYppAntiSchablonen,
} from '@/lib/youtube/longform/longform-storytelling-regeln'

const VERBOTENE_PHRASEN: RegExp[] = [
  ...PLUMPE_ABO_FLOSKELN,
  /\blet'?s\s+dive\s+(?:in|into)\b/i,
  /\bin\s+today'?s\s+video\b/i,
  /\bwithout\s+further\s+ado\b/i,
  /\bgame[-\s]?changer\b/i,
  /\bbuckle\s+up\b/i,
  /\bno[- ]brainer\b/i,
]

const EIGENNAMEN_ZAHLEN = [/S&P\s*500/gi, /Nasdaq[-\s]*100/gi, /Fortune\s*500/gi, /\b(?:19|20)\d{2}\b/g, /\b10[- ]year\b/gi, /\b2[- ]year\b/gi, /\b4[- ]pillar\b/gi]

/** Kleine narrative Zahlen (z. B. "3 risks", "4 pillars", "out of 10", "out of 40"), die keine Halluzination sind. */
const NARRATIVE_KLEINZAHLEN = new Set([1, 2, 3, 4, 5, 10, 40, 100])

export function zaehleWoerter(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length
}

function istNahe(a: number, b: number): boolean {
  const x = Math.abs(a)
  const y = Math.abs(b)
  if (x === y) return true
  if (y === 0) return x < 0.05
  const rel = Math.abs(x - y) / y
  return rel <= 0.03 || Math.abs(x - y) <= 0.6
}

function erlaubteWerte(f: FactEntry): number[] {
  const out: number[] = []
  if (f.value != null && Number.isFinite(f.value)) out.push(f.value)
  for (const z of zahlenImText(f.text)) out.push(z.wert)
  return out
}

export type ValidationReport = {
  ok: boolean
  totalWords: number
  estimatedMinutes: number
  errors: string[]
  warnings: string[]
}

/**
 * Anti-Monotonie-Prüfung für ein Kapitel:
 * 1. Keine zwei aufeinanderfolgenden Beats mit identischem visualType UND identischem focusTarget.
 * 2. Mindestens ein Beat pro ~35 Wörter (~8–12 Sek. bei 155 WPM).
 * 3. Jeder anchorPhrase muss im Kapiteltext vorkommen (damit Word-Timestamps ihn treffen).
 */
export function pruefeAntiMonotonie(beats: VisualBeat[], scriptText: string): string[] {
  const issues: string[] = []
  const words = zaehleWoerter(scriptText)
  // Anti-Dead-Air: ~4–6 Sekunden pro Beat (bei ~145–155 WPM ca. alle 12–22 Wörter)
  const minBeats = Math.max(2, Math.floor(words / 22))
  if (beats.length < minBeats) {
    issues.push(`Zu wenige visuelle Beats (${beats.length}, empfohlen >= ${minBeats} für 4–6s Anti-Dead-Air-Pacing bei ${words} Wörtern).`)
  }

  const lowScript = scriptText.toLowerCase()
  for (let i = 0; i < beats.length; i++) {
    const b = beats[i]!
    const anchor = (b.trigger_word || b.anchorPhrase || '').trim().toLowerCase()
    if (!anchor || !lowScript.includes(anchor)) {
      issues.push(`Beat "${b.id}": trigger_word/anchorPhrase "${b.trigger_word || b.anchorPhrase}" wurde im Kapiteltext nicht exakt gefunden.`)
    }
    if (i > 0) {
      const prev = beats[i - 1]!
      const prevVt = prev.visual_type ?? prev.visualType
      const curVt = b.visual_type ?? b.visualType
      if (prevVt === curVt && (prev.focusTarget ?? '') === (b.focusTarget ?? '')) {
        issues.push(`Anti-Monotonie: Beat "${prev.id}" und "${b.id}" nutzen identischen visualType (${curVt}) ohne Fokus-Wechsel.`)
      }
    }
  }
  return issues
}

export function pruefeKapitel(ch: KapitelPlan, facts: Record<string, FactEntry>): { errors: string[]; warnings: string[] } {
  const errors: string[] = []
  const warnings: string[] = []
  const prefix = `Kapitel ${ch.nummer} (${ch.id})`

  const cleanScript = bereinigeDisplayText(ch.displayText ?? ch.scriptText)
  const words = zaehleWoerter(cleanScript)
  if (words < ch.targetWords[0] * 0.8) {
    warnings.push(`${prefix}: zu kurz (${words} Wörter, Ziel ${ch.targetWords[0]}–${ch.targetWords[1]}).`)
  } else if (words > ch.targetWords[1] * 1.2) {
    warnings.push(`${prefix}: zu lang (${words} Wörter, Ziel ${ch.targetWords[0]}–${ch.targetWords[1]}).`)
  }

  if (ch.nummer === 1) {
    if (!cleanScript.trim().endsWith('?')) {
      warnings.push(`${prefix}: Kapitel 1 sollte mit einer offenen Bewertungsfrage (?) enden.`)
    }
    if (words > 110) {
      warnings.push(`${prefix}: Hook zu lang (${words} Wörter, max. 110 für ~35s Cold Open).`)
    }
    if (/^(?:imagine investing|welcome|hello|hey guys|in today'?s video|let'?s dive)/i.test(cleanScript.trim())) {
      errors.push(`${prefix}: Kapitel 1 startet mit einer generischen Begrüßung/Floskel statt direktem Konflikt.`)
    }
  }

  for (const re of VERBOTENE_PHRASEN) {
    const m = cleanScript.match(re)
    if (m) errors.push(`${prefix}: Verbotene Phrase "${m[0]}" gefunden (Flow/Like-Verbot).`)
  }
  if (ch.id !== MIDROLL_ABO_KAPITEL.longform_v2 && enthaeltAboAufruf(cleanScript)) {
    errors.push(
      `${prefix}: Like & Subscribe ist nur als organischer Mid-Roll-Übergang am Ende von ${MIDROLL_ABO_KAPITEL.longform_v2} erlaubt.`,
    )
  }

  if (klingtNachDeutsch(cleanScript)) {
    errors.push(`${prefix}: Text enthält deutsche Wörter (Skript muss 100 % Englisch sein).`)
  }

  // Zahlen-Disziplin prüfen
  let cleaned = cleanScript
  for (const re of EIGENNAMEN_ZAHLEN) cleaned = cleaned.replace(re, ' ')
  const allFacts = Object.values(facts)
  for (const z of zahlenImText(cleaned)) {
    if (z.einheit === 'zahl' && NARRATIVE_KLEINZAHLEN.has(z.wert)) continue
    const matched = allFacts.some((f) => erlaubteWerte(f).some((v) => istNahe(z.wert, v)))
    if (!matched) {
      warnings.push(`${prefix}: Zahl "${z.roh}" nicht direkt in fundamentals.json gefunden — bitte in video-plan.json prüfen.`)
    }
  }

  // Anti-Monotonie prüfen
  for (const issue of pruefeAntiMonotonie(ch.beats, cleanScript)) {
    warnings.push(`${prefix}: ${issue}`)
  }

  // ElevenLabs TTS Sanity-Check
  for (const issue of pruefeTtsSanity(ch.ttsText)) {
    warnings.push(`${prefix} [TTS]: ${issue.reason} ("${issue.token}")`)
  }

  return { errors, warnings }
}

export function pruefeVideoPlan(plan: VideoPlan): ValidationReport {
  const errors: string[] = []
  const warnings: string[] = []

  if (plan.chapters.length !== 7) {
    errors.push(`Erwartet exakt 7 Kapitel, gefunden: ${plan.chapters.length}.`)
  }

  let totalWords = 0
  for (const ch of plan.chapters) {
    totalWords += zaehleWoerter(ch.scriptText)
    const r = pruefeKapitel(ch, plan.data.facts)
    errors.push(...r.errors)
    warnings.push(...r.warnings)
  }

  if (totalWords < LONGFORM_WORT_BUDGET.gesamtMin || totalWords > LONGFORM_WORT_BUDGET.gesamtMax) {
    warnings.push(
      `Gesamtwortzahl ${totalWords} liegt außerhalb des ${LONGFORM_WORT_BUDGET.zielMinutenMin}–${LONGFORM_WORT_BUDGET.zielMinutenMax}-Minuten-Zielbereichs (${LONGFORM_WORT_BUDGET.gesamtMin}–${LONGFORM_WORT_BUDGET.gesamtMax} Wörter).`,
    )
  }

  const ypp = pruefeYppAntiSchablonen(plan.chapters.map((c) => c.scriptText).join(' '))
  warnings.push(...ypp.warnings)

  const distinctVisuals = new Set<string>()
  for (const ch of plan.chapters) {
    for (const b of ch.beats) distinctVisuals.add(b.visualType)
  }
  if (distinctVisuals.size < 3) {
    warnings.push(
      `Visuelle Varianz niedrig: nur ${distinctVisuals.size} verschiedene visualType-Werte (empfohlen >= 3 inkl. Musterunterbrechungen).`,
    )
  }

  // Safe-Zone Text-Längen prüfen (QuoteCard <= 22 Wörter, MetricSpotlight Label <= 5 Wörter)
  if (plan.verifiedQuote?.quote) {
    const qWords = zaehleWoerter(plan.verifiedQuote.quote)
    if (qWords > 22) {
      warnings.push(`QuoteCard-Text hat ${qWords} Wörter (empfohlen <= 22 Wörter — wird in Remotion sicher gekürzt).`)
    }
  }
  if (plan.metricSpotlight?.label) {
    const lWords = zaehleWoerter(plan.metricSpotlight.label)
    if (lWords > 5) {
      warnings.push(`MetricSpotlight-Label hat ${lWords} Wörter (empfohlen 3–5 Wörter — wird in Remotion sicher gekürzt).`)
    }
  }

  const estimatedMinutes = Math.round((totalWords / 132) * 10) / 10
  return {
    ok: errors.length === 0,
    totalWords,
    estimatedMinutes,
    errors,
    warnings,
  }
}
