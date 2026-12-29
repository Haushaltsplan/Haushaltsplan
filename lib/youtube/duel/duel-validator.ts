/**
 * Deterministische Prüfungen für den „Head-to-Head Stock Duels“-Videomodus (12–13 Min / 1.550–1.750 Wörter).
 * Browser- & Remotion-sicher (kein `server-only`).
 */
import { klingtNachDeutsch } from '@/lib/youtube/longform/longform-en'
import { zahlenImText } from '@/lib/youtube/longform/longform-format'
import {
  MIDROLL_ABO_KAPITEL,
  PLUMPE_ABO_FLOSKELN,
  enthaeltAboAufruf,
  pruefeYppAntiSchablonen,
} from '@/lib/youtube/longform/longform-storytelling-regeln'
import { bereinigeDisplayText } from '@/lib/youtube/longform-v2/display-text'
import { pruefeDuelTtsSanity } from '@/lib/youtube/duel/duel-tts'
import {
  DUEL_WORT_BUDGET,
  type DuelAnalysisDirectives,
  type DuelChapterPlan,
  type DuelFact,
  type DuelVideoPlan,
  type DuelVisualBeat,
} from '@/lib/youtube/duel/duel-types'

const VERBOTENE_PHRASEN: RegExp[] = [
  ...PLUMPE_ABO_FLOSKELN,
  /\blet'?s\s+dive\s+(?:in|into)\b/i,
  /\bin\s+today'?s\s+video\b/i,
  /\bwithout\s+further\s+ado\b/i,
  /\bgame[-\s]?changer\b/i,
  /\bbuckle\s+up\b/i,
  /\bno[- ]brainer\b/i,
]

const EIGENNAMEN_ZAHLEN = [
  /S&P\s*500/gi,
  /Nasdaq[-\s]*100/gi,
  /Fortune\s*500/gi,
  /Office\s*365/gi,
  /Microsoft\s*365/gi,
  /\b(?:19|20)\d{2}\b/g,
  /\bQ[1-4]\b/g,
  /\b10[- ]year\b/gi,
  /\b5[- ]year\b/gi,
  /\b2[- ]year\b/gi,
  /\b4[- ]pillar\b/gi,
]

const NARRATIVE_KLEINZAHLEN = new Set([1, 2, 3, 4, 5, 10, 20, 40, 100])

export function zaehleDuelWoerter(text: string): number {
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

function erlaubteWerte(f: DuelFact): number[] {
  const out: number[] = []
  if (f.value != null && Number.isFinite(f.value)) out.push(f.value)
  for (const z of zahlenImText(f.text)) out.push(z.wert)
  return out
}

export type DuelValidationReport = {
  ok: boolean
  totalWords: number
  estimatedMinutes: number
  errors: string[]
  warnings: string[]
}

export function pruefeDuelAntiMonotonie(beats: DuelVisualBeat[], scriptText: string): string[] {
  const issues: string[] = []
  const words = zaehleDuelWoerter(scriptText)
  const minBeats = Math.max(2, Math.floor(words / 24))
  if (beats.length < minBeats) {
    issues.push(`Zu wenige visuelle Beats (${beats.length}, empfohlen >= ${minBeats} für 6–9s Anti-Static-Frame-Pacing bei ${words} Wörtern).`)
  }

  const lowScript = scriptText.toLowerCase()
  for (let i = 0; i < beats.length; i++) {
    const b = beats[i]!
    const anchor = b.anchorPhrase.trim().toLowerCase()
    if (!anchor || !lowScript.includes(anchor)) {
      issues.push(`Beat "${b.id}": anchorPhrase "${b.anchorPhrase}" wurde im Kapiteltext nicht exakt gefunden.`)
    }
    if (i > 0) {
      const prev = beats[i - 1]!
      if (prev.visualType === b.visualType && (prev.focusTarget ?? '') === (b.focusTarget ?? '')) {
        issues.push(`Anti-Monotonie: Beat "${prev.id}" und "${b.id}" nutzen identischen visualType (${b.visualType}) ohne Fokus-Wechsel.`)
      }
    }
  }
  return issues
}

export function pruefeDuelKapitel(
  ch: DuelChapterPlan,
  facts: Record<string, DuelFact>,
  directives?: DuelAnalysisDirectives,
): { errors: string[]; warnings: string[] } {
  const errors: string[] = []
  const warnings: string[] = []
  const prefix = `Kapitel ${ch.nummer} (${ch.id})`

  const cleanScript = bereinigeDisplayText(ch.displayText ?? ch.scriptText)
  const words = zaehleDuelWoerter(cleanScript)
  if (words === 0) {
    errors.push(`${prefix}: Kapiteltext ist leer.`)
  } else if (words < ch.targetWords[0] * 0.8) {
    warnings.push(`${prefix}: zu kurz (${words} Wörter, Ziel ${ch.targetWords[0]}–${ch.targetWords[1]}).`)
  } else if (words > ch.targetWords[1] * 1.2) {
    warnings.push(`${prefix}: zu lang (${words} Wörter, Ziel ${ch.targetWords[0]}–${ch.targetWords[1]}).`)
  }

  if (ch.nummer === 1 && words > 0) {
    if (!cleanScript.trim().endsWith('?')) {
      warnings.push(`${prefix}: Kapitel 1 sollte mit einer offenen Vergleichsfrage (?) enden.`)
    }
    if (words > 110) {
      warnings.push(`${prefix}: Hook zu lang (${words} Wörter, max. 110 für ~35s Split-Screen Cold Open).`)
    }
    if (/^(?:imagine investing|welcome|hello|hey guys|in today'?s video|let'?s dive)/i.test(cleanScript.trim())) {
      errors.push(`${prefix}: Kapitel 1 startet mit einer generischen Begrüßung/Floskel statt direktem Duel-Konflikt.`)
    }
  }

  for (const re of VERBOTENE_PHRASEN) {
    const m = cleanScript.match(re)
    if (m) errors.push(`${prefix}: Verbotene Phrase "${m[0]}" gefunden.`)
  }
  if (ch.id !== MIDROLL_ABO_KAPITEL.duel && enthaeltAboAufruf(cleanScript)) {
    errors.push(
      `${prefix}: Like & Subscribe ist nur als organischer Mid-Roll-Übergang am Ende von ${MIDROLL_ABO_KAPITEL.duel} erlaubt.`,
    )
  }

  if (klingtNachDeutsch(cleanScript)) {
    errors.push(`${prefix}: Text enthält deutsche Wörter (Skript muss 100 % Englisch sein).`)
  }

  let cleaned = cleanScript
  for (const re of EIGENNAMEN_ZAHLEN) cleaned = cleaned.replace(re, ' ')
  const allFacts = Object.values(facts)
  for (const z of zahlenImText(cleaned)) {
    if (z.einheit === 'zahl' && NARRATIVE_KLEINZAHLEN.has(z.wert)) continue
    const matched = allFacts.some((f) => erlaubteWerte(f).some((v) => istNahe(z.wert, v)))
    if (!matched) {
      warnings.push(`${prefix}: Zahl "${z.roh}" nicht direkt in den Duel-Fakten gefunden — bitte prüfen.`)
    }
  }

  for (const issue of pruefeDuelAntiMonotonie(ch.beats, cleanScript)) {
    warnings.push(`${prefix}: ${issue}`)
  }

  for (const issue of pruefeDuelTtsSanity(ch.ttsText)) {
    warnings.push(`${prefix} [TTS]: ${issue.reason} ("${issue.token}")`)
  }

  if (directives?.excludeGrossMargin && /\bgross\s+margins?\b/i.test(ch.scriptText)) {
    warnings.push(`${prefix}: Gross Margin wurde im Skript erwähnt, obwohl „Bruttomarge weglassen“ aktiv ist.`)
  }

  return { errors, warnings }
}

export function pruefeDuelVideoPlan(plan: DuelVideoPlan): DuelValidationReport {
  const errors: string[] = []
  const warnings: string[] = []

  if (plan.chapters.length !== 7) {
    errors.push(`Erwartet exakt 7 Kapitel für Stock Duels, gefunden: ${plan.chapters.length}.`)
  }

  let totalWords = 0
  const extraAllowed = new Set<number>()
  for (const co of [plan.comparison.companyA, plan.comparison.companyB]) {
    for (const q of [
      co.businessModel.filingInsight.evidenceQuote,
      co.moat.evidenceQuote,
      co.growthProfitability.anomalyEvidenceQuote ?? '',
      co.guardrail.evidenceQuote,
      co.guardrail.thesisHoldsIf,
      co.guardrail.exitTriggerIf,
    ]) {
      for (const z of zahlenImText(q)) extraAllowed.add(z.wert)
    }
  }
  const enrichedFacts: Record<string, DuelFact> = { ...plan.comparison.facts }
  let extraIdx = 0
  for (const v of extraAllowed) {
    enrichedFacts[`_quote_${extraIdx++}`] = { id: `_quote_${extraIdx}`, label: 'Grounded Quote', value: v, text: String(v), unit: 'quote' }
  }

  for (const ch of plan.chapters) {
    totalWords += zaehleDuelWoerter(ch.scriptText)
    const r = pruefeDuelKapitel(ch, enrichedFacts, plan.comparison.directives)
    errors.push(...r.errors)
    warnings.push(...r.warnings)
  }

  if (totalWords < DUEL_WORT_BUDGET.gesamtMin || totalWords > DUEL_WORT_BUDGET.gesamtMax) {
    warnings.push(
      `Gesamtwortzahl ${totalWords} liegt außerhalb des strikten Budgets (${DUEL_WORT_BUDGET.gesamtMin}–${DUEL_WORT_BUDGET.gesamtMax} Wörter / ${DUEL_WORT_BUDGET.zielMinutenMin}–${DUEL_WORT_BUDGET.zielMinutenMax} Min.).`,
    )
  }

  const ypp = pruefeYppAntiSchablonen(plan.chapters.map((c) => c.scriptText).join(' '))
  warnings.push(...ypp.warnings)

  for (const co of [plan.comparison.companyA, plan.comparison.companyB]) {
    if (co.businessModel.filingInsight.groundingStatus === 'unverified') {
      warnings.push(`${co.ticker}: Kap. 2 Filing Insight ist noch unverified.`)
    }
    if (co.moat.groundingStatus === 'unverified') {
      warnings.push(`${co.ticker}: Kap. 3 Moat Evidence Quote ist noch unverified.`)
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
