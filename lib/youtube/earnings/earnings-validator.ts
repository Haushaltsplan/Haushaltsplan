/**
 * Deterministische Validierung für den Quarterly-Earnings-Videomodus (6–8 Min / 740–900 Wörter).
 * Kein `server-only` — nutzbar in API-Routen, UI-Studio und Unit-Tests.
 */
import { klingtNachDeutsch } from '@/lib/youtube/longform/longform-en'
import { zahlenImText } from '@/lib/youtube/longform/longform-format'
import { bereinigeDisplayText } from '@/lib/youtube/longform-v2/display-text'
import { pruefeEarningsTtsSanity } from '@/lib/youtube/earnings/earnings-tts'
import {
  MIDROLL_ABO_KAPITEL,
  PLUMPE_ABO_FLOSKELN,
  enthaeltAboAufruf,
  pruefeYppAntiSchablonen,
} from '@/lib/youtube/longform/longform-storytelling-regeln'
import {
  EARNINGS_KAPITEL_SPECS,
  EARNINGS_WORT_BUDGET,
  resolveEarningsTempo,
  type EarningsChapterPlan,
  type EarningsFact,
  type EarningsVideoPlan,
  type EarningsVisualBeat,
} from '@/lib/youtube/earnings/earnings-types'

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
  /\b(?:19|20)\d{2}\b/g,
  /\bQ[1-4]\b/g,
  /\b(?:1|2|3|4)[-\s]?quarter\b/gi,
]

const NARRATIVE_KLEINZAHLEN = new Set([1, 2, 3, 4, 5, 10, 100])

export function zaehleEarningsWoerter(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length
}

const EARNINGS_DISCLOSURE_RE =
  /\b(?:not\s+financial\s+advice|financial\s+advice|personal\s+advice|own\s+shares|hold\s+(?:no\s+)?shares|independent\s+research|disclosure)\b/i

const EARNINGS_COMMENT_HOOK_RE =
  /\b(?:are\s+you|would\s+you|do\s+you|buying|holding|passing|sitting\s+out|dealbreaker|worth\s+the\s+risk|let\s+me\s+know|in\s+the\s+comments?|below)\b/i

/**
 * Prüft, ob Kapitel 5 direkt vor dem abschließenden Disclaimer eine kurze, polarisierende
 * Entweder-oder-Kommentarfrage an die Zuschauer enthält (unterstützt getrennte Sätze
 * sowie fließende Em-Dash-Übergänge ohne Pause).
 */
export function enthaeltEarningsKommentarHook(text: string): boolean {
  const clean = bereinigeDisplayText(text).trim()
  if (!clean || !clean.includes('?')) return false

  const saetze = clean
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
  if (!saetze.length) return false

  let discIdx = -1
  for (let i = saetze.length - 1; i >= 0; i--) {
    if (EARNINGS_DISCLOSURE_RE.test(saetze[i]!)) {
      discIdx = i
      break
    }
  }

  const endSearch = discIdx >= 0 ? discIdx : saetze.length - 1
  const startSearch = Math.max(0, endSearch - 3)
  const discMatch = EARNINGS_DISCLOSURE_RE.exec(clean)
  const discPos = discMatch ? clean.lastIndexOf(discMatch[0]) : -1

  for (let i = startSearch; i <= endSearch; i++) {
    const s = saetze[i]!
    const qPosInSentence = s.indexOf('?')
    if (qPosInSentence < 0) continue

    const isLastDisclosureSentence = i === discIdx
    const beforeQ = s.slice(0, qPosInSentence + 1)
    if (isLastDisclosureSentence && EARNINGS_DISCLOSURE_RE.test(beforeQ)) {
      // Frage steht erst NACH dem Disclaimer-Satzteil -> ungültig
      continue
    }

    const qMatch = EARNINGS_COMMENT_HOOK_RE.test(beforeQ) || /\bor\b[^.?]{2,90}\?/i.test(beforeQ)
    if (!qMatch) continue

    if (discPos >= 0) {
      const sentenceStartPos = clean.lastIndexOf(s)
      const qGlobalPos = sentenceStartPos >= 0 ? sentenceStartPos + qPosInSentence : -1
      if (qGlobalPos >= 0 && qGlobalPos > discPos) continue
    }
    return true
  }

  return false
}

function istNahe(a: number, b: number): boolean {
  const x = Math.abs(a)
  const y = Math.abs(b)
  if (x === y) return true
  if (y === 0) return x < 0.05
  const rel = Math.abs(x - y) / y
  return rel <= 0.03 || Math.abs(x - y) <= 0.6
}

function erlaubteWerte(f: EarningsFact): number[] {
  const out: number[] = []
  if (f.value != null && Number.isFinite(f.value)) out.push(f.value)
  for (const z of zahlenImText(f.text)) out.push(z.wert)
  return out
}

export type EarningsValidationReport = {
  ok: boolean
  totalWords: number
  estimatedMinutes: number
  errors: string[]
  warnings: string[]
}

export function pruefeEarningsAntiMonotonie(beats: EarningsVisualBeat[], scriptText: string): string[] {
  const issues: string[] = []
  const words = zaehleEarningsWoerter(scriptText)
  const minBeats = Math.max(3, Math.floor(words / 36))
  if (beats.length < minBeats) {
    issues.push(`Zu wenige visuelle Beats (${beats.length}, empfohlen >= ${minBeats} bei ${words} Wörtern).`)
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

const TROCKENE_UEBERGANG_MUSTER =
  /\b(?:stepping\s+into|moving\s+(?:on\s+)?to|turning\s+to|in\s+summary|to\s+summarize)\b/i

export function pruefeEarningsKapitel(
  ch: EarningsChapterPlan,
  facts: Record<string, EarningsFact>,
  excludeGrossMargin = false,
): { errors: string[]; warnings: string[] } {
  const errors: string[] = []
  const warnings: string[] = []
  const prefix = `Kapitel ${ch.nummer} (${ch.id})`

  const cleanScript = bereinigeDisplayText(ch.displayText ?? ch.scriptText)
  const words = zaehleEarningsWoerter(cleanScript)
  if (words === 0) {
    errors.push(`${prefix}: Kapiteltext ist leer.`)
  } else if (words < ch.targetWords[0] * 0.8) {
    warnings.push(`${prefix}: zu kurz (${words} Wörter, Ziel ${ch.targetWords[0]}–${ch.targetWords[1]}).`)
  } else if (words > ch.targetWords[1] * 1.2) {
    warnings.push(`${prefix}: zu lang (${words} Wörter, Ziel ${ch.targetWords[0]}–${ch.targetWords[1]}).`)
  }

  for (const re of VERBOTENE_PHRASEN) {
    const m = cleanScript.match(re)
    if (m) errors.push(`${prefix}: Verbotene Phrase "${m[0]}" gefunden.`)
  }
  if (ch.id !== MIDROLL_ABO_KAPITEL.earnings && ch.id !== 'ch03_margins_cash' && enthaeltAboAufruf(cleanScript)) {
    errors.push(
      `${prefix}: Like & Subscribe ist nur als organischer Mid-Roll-Übergang in ${MIDROLL_ABO_KAPITEL.earnings} (oder ch03_margins_cash) erlaubt.`,
    )
  }
  if (ch.id === 'ch02_growth_kpis' && words > 0 && !enthaeltAboAufruf(cleanScript)) {
    warnings.push(
      `${prefix}: Kurzer Mid-Roll Like-&-Subscribe-Übergang fehlt — bitte am Kapitelende einfügen.`,
    )
  }
  if (ch.id === 'ch05_guidance_thesis' && words > 0 && !enthaeltEarningsKommentarHook(cleanScript)) {
    warnings.push(
      `${prefix}: Polarisierende Kommentar-Frage (Entweder-oder-Hook) direkt vor dem Disclaimer fehlt — bitte als 1–2 kurze Sätze ohne Pause vor dem Schluss-Disclaimer einfügen.`,
    )
  }

  if (klingtNachDeutsch(cleanScript)) {
    errors.push(`${prefix}: Text enthält deutsche Wörter (Skript muss 100 % Englisch sein).`)
  }

  if (excludeGrossMargin && /\b(?:gross\s+margin|gross\s+profit)\b/i.test(cleanScript)) {
    errors.push(`${prefix}: „Gross Margin“ erwähnt, obwohl Bruttomarge per Direktive/Sektor ausgeschlossen ist.`)
  }

  let cleaned = cleanScript
  for (const re of EIGENNAMEN_ZAHLEN) cleaned = cleaned.replace(re, ' ')
  const allFacts = Object.values(facts)
  for (const z of zahlenImText(cleaned)) {
    if (z.einheit === 'zahl' && NARRATIVE_KLEINZAHLEN.has(z.wert)) continue
    const matched = allFacts.some((f) => erlaubteWerte(f).some((v) => istNahe(z.wert, v)))
    if (!matched) {
      warnings.push(`${prefix}: Zahl "${z.roh}" nicht direkt in den extrahierten Fakten gefunden — im Zweifel prüfen.`)
    }
  }

  for (const issue of pruefeEarningsAntiMonotonie(ch.beats, cleanScript)) {
    warnings.push(`${prefix}: ${issue}`)
  }

  const dryTransitionMatch = cleanScript.match(TROCKENE_UEBERGANG_MUSTER)
  if (dryTransitionMatch) {
    warnings.push(
      `${prefix}: Fließband-Übergang "${dryTransitionMatch[0]}" — besser über inhaltliche Kontrast-Brücke einsteigen.`,
    )
  }

  if (/\bfirst,/i.test(cleanScript) && /\bsecond,/i.test(cleanScript) && /\bthird,/i.test(cleanScript)) {
    warnings.push(
      `${prefix}: Mechanische Vorlesungs-Aufzählung ("First / Second / Third") — besser dramaturgisch steigern statt abhaken.`,
    )
  }

  const saetze = cleanScript
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
  if (saetze.length >= 4) {
    const avgWordsPerSentence = words / saetze.length
    if (avgWordsPerSentence > 28) {
      warnings.push(
        `${prefix}: Monotoner Rhythmus (${avgWordsPerSentence.toFixed(1)} Wörter/Satz) — kurze 5–10-Wort-Kontrastsätze einstreuen.`,
      )
    }
  }

  for (const issue of pruefeEarningsTtsSanity(ch.ttsText)) {
    warnings.push(`${prefix} [TTS]: ${issue.reason} ("${issue.token}")`)
  }

  return { errors, warnings }
}

export function pruefeEarningsVideoPlan(plan: EarningsVideoPlan): EarningsValidationReport {
  const errors: string[] = []
  const warnings: string[] = []
  const expectedChapters = EARNINGS_KAPITEL_SPECS.length

  if (plan.chapters.length !== expectedChapters) {
    errors.push(`Erwartet exakt ${expectedChapters} Kapitel für Quarterly Earnings, gefunden: ${plan.chapters.length}.`)
  }

  const excludeGm = Boolean(
    plan.extraction.excludeGrossMargin || plan.extraction.directives?.excludeGrossMargin,
  )
  let totalWords = 0
  for (const ch of plan.chapters) {
    totalWords += zaehleEarningsWoerter(ch.scriptText)
    const r = pruefeEarningsKapitel(ch, plan.extraction.facts, excludeGm)
    errors.push(...r.errors)
    warnings.push(...r.warnings)
  }

  if (totalWords < EARNINGS_WORT_BUDGET.gesamtMin || totalWords > EARNINGS_WORT_BUDGET.gesamtMax) {
    warnings.push(
      `Gesamtwortzahl ${totalWords} liegt außerhalb des 6–8-Minuten-Zielbereichs (${EARNINGS_WORT_BUDGET.gesamtMin}–${EARNINGS_WORT_BUDGET.gesamtMax} Wörter).`,
    )
  }

  const ypp = pruefeYppAntiSchablonen(plan.chapters.map((c) => c.scriptText).join(' '))
  warnings.push(...ypp.warnings)

  const tempo = resolveEarningsTempo(plan.wiedergabeTempo)
  const audioMsSum = plan.chapters.reduce((s, c) => s + (c.durationMs ?? 0), 0)
  const estimatedMinutes =
    audioMsSum > 5000
      ? Math.round(((audioMsSum / tempo / 1000 + 4 * 1.5 + 3) / 60) * 10) / 10
      : Math.round(((totalWords / 124 / tempo + (4 * 1.5 + 3) / 60)) * 10) / 10

  if (estimatedMinutes > 8.0) {
    warnings.push(
      `Geschätzte Laufzeit ${estimatedMinutes} Min. überschreitet das 8-Minuten-Limit für ruhige Stimme — bitte Skript straffen.`,
    )
  }

  return {
    ok: errors.length === 0,
    totalWords,
    estimatedMinutes,
    errors,
    warnings,
  }
}
