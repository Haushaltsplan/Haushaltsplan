/**
 * YPP-Monetarisierungs-, Anti-Repetition- & Grounding-Validator für „Top 5 Buy Zone“.
 * Browser- & Node-sicher (kein `server-only`, kein `node:*`).
 */
import { klingtNachDeutsch } from '@/lib/youtube/longform/longform-en'
import { pruefeTop5TtsSanity } from '@/lib/youtube/top5/top5-tts'
import {
  TOP5_WORT_BUDGET,
  type Top5ChapterPlan,
  type Top5StockData,
  type Top5VideoPlan,
} from '@/lib/youtube/top5/top5-types'

export interface Top5ValidationResult {
  ok: boolean
  errors: string[]
  warnings: string[]
  totalWords: number
  estimatedMinutes: number
  yppScore: number // 0..100
}

/** Verbotene Clickbait-/Anlageberatungs-Floskeln (Ad-Friendly & YPP Compliance). */
const BANNED_ADVICE_OR_HYPE_RE = [
  /\bguaranteed\b/i,
  /\beasy\s+10x\b/i,
  /\bget\s+rich\b/i,
  /\bfree\s+money\b/i,
  /\bcan'?t\s+lose\b/i,
  /\byou\s+must\s+buy\b/i,
  /\bbuy\s+(?:this|it)\s+right\s+now\b/i,
  /\bsmash\s+(?:that|the)\s+like\b/i,
]

/** Robotische Listen-Übergänge, die nach „Mass-Produced Template“ klingen. */
const BANNED_LISTICLE_OPENERS_RE = [
  /^next\s+up\s+at\b/i,
  /^moving\s+on\s+to\b/i,
  /^coming\s+in\s+at\s+number\b/i,
  /^number\s+(?:five|four|three|two|one|5|4|3|2|1)\s+on\s+(?:our|my|the)\s+list\b/i,
  /^at\s+number\s+(?:five|four|three|two|one|5|4|3|2|1)\s+we\s+have\b/i,
]

/** Verbotene Nicht-USD-Währungen in Top-5-Skripten (alle Kurse & Beträge strikt in USD). */
const NON_USD_CURRENCY_RE = /\b(?:euros?|eur|gbp|pounds?\s+sterling|chf|swiss\s+francs?)\b|€|£/i

export function zaehleTop5Woerter(text: string): number {
  const clean = (text ?? '').trim()
  if (!clean) return 0
  return clean.split(/\s+/).filter(Boolean).length
}

function openingThreeWords(text: string): string {
  return (text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .join(' ')
}

export function pruefeTop5Kapitel(
  chapter: Top5ChapterPlan,
  stock?: Top5StockData,
): { errors: string[]; warnings: string[] } {
  const errors: string[] = []
  const warnings: string[] = []
  const txt = (chapter.scriptText ?? '').trim()
  const words = zaehleTop5Woerter(txt)

  if (!txt) {
    errors.push(`Kapitel ${chapter.nummer} (${chapter.titel}) ist noch leer.`)
    return { errors, warnings }
  }

  if (klingtNachDeutsch(txt)) {
    errors.push(`Kapitel ${chapter.nummer} enthält deutsche Begriffe — Skript muss 100 % Englisch sein.`)
  }

  const nonUsdMatch = NON_USD_CURRENCY_RE.exec(txt)
  if (nonUsdMatch) {
    errors.push(
      `Kapitel ${chapter.nummer} nennt eine Nicht-USD-Währung ("${nonUsdMatch[0]}") — alle Kurse & Beträge müssen strikt in US-Dollar ($) sein.`,
    )
  }

  for (const re of BANNED_ADVICE_OR_HYPE_RE) {
    const m = re.exec(txt)
    if (m) {
      errors.push(`Kapitel ${chapter.nummer} enthält YPP-/Compliance-Risikophrase: "${m[0]}".`)
    }
  }

  if (chapter.rank != null) {
    for (const re of BANNED_LISTICLE_OPENERS_RE) {
      if (re.test(txt)) {
        warnings.push(`Kapitel ${chapter.nummer} nutzt robotischen Listen-Einstieg — bitte abwechslungsreicher formulieren (YPP-Schutz).`)
      }
    }
  }

  const [minW, maxW] = chapter.targetWords
  if (words < Math.round(minW * 0.65)) {
    warnings.push(`Kapitel ${chapter.nummer} ist kurz (${words} Wörter, Ziel ${minW}–${maxW}).`)
  } else if (words > Math.round(maxW * 1.25)) {
    warnings.push(`Kapitel ${chapter.nummer} ist lang (${words} Wörter, Ziel ${minW}–${maxW}).`)
  }

  if (chapter.id === 'ch01_hook') {
    const rank1 = stock // optional
    if (rank1 && txt.toLowerCase().includes(rank1.companyName.toLowerCase())) {
      warnings.push(`Hook verrät bereits #1 (${rank1.companyName}) — besser als offenen Loop bis zum Ende halten.`)
    }
  }

  warnings.push(...pruefeTop5TtsSanity(txt))
  return { errors, warnings }
}

export function pruefeTop5VideoPlan(plan: Top5VideoPlan): Top5ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []
  let totalWords = 0

  const stockMap = new Map(plan.comparison.stocks.map((s) => [s.rank, s]))
  const rank1Stock = stockMap.get(1)
  const seenOpeners = new Map<string, number>()

  for (const ch of plan.chapters) {
    totalWords += zaehleTop5Woerter(ch.scriptText)
    const relevantStock = ch.id === 'ch01_hook' ? rank1Stock : ch.rank != null ? stockMap.get(ch.rank) : undefined
    const res = pruefeTop5Kapitel(ch, relevantStock)
    errors.push(...res.errors)
    warnings.push(...res.warnings)

    // Anti-Repetition-Check über die 5 Aktien-Kapitel
    if (ch.rank != null && ch.scriptText.trim().length > 0) {
      const opener = openingThreeWords(ch.scriptText)
      if (opener && opener.split(' ').length === 3) {
        const prev = seenOpeners.get(opener)
        if (prev != null) {
          errors.push(`YPP-Repetition: Kapitel ${prev} und Kapitel ${ch.nummer} starten identisch mit "${opener}…".`)
        } else {
          seenOpeners.set(opener, ch.nummer)
        }
      }
    }
  }

  // Prüfe, ob alle 5 Aktien unterschiedliche visuelle Varianten haben
  const uniqueVisuals = new Set(plan.comparison.stocks.map((s) => s.moatVisualVariant))
  if (uniqueVisuals.size < plan.comparison.stocks.length) {
    warnings.push('Nicht alle 5 Aktien nutzen unterschiedliche visuelle Moat-Layouts (YPP-Empfehlung).')
  }

  if (totalWords > 0 && totalWords < TOP5_WORT_BUDGET.gesamtMin * 0.8) {
    warnings.push(`Gesamtlänge aktuell ~${totalWords} Wörter (Ziel: ${TOP5_WORT_BUDGET.gesamtMin}–${TOP5_WORT_BUDGET.gesamtMax}).`)
  } else if (totalWords > TOP5_WORT_BUDGET.gesamtMax * 1.15) {
    warnings.push(`Gesamtlänge über Budget: ~${totalWords} Wörter (Ziel: ${TOP5_WORT_BUDGET.gesamtMin}–${TOP5_WORT_BUDGET.gesamtMax}).`)
  }

  const tempo = plan.wiedergabeTempo ?? 1.1
  const estimatedMinutes = Math.round(((totalWords / 145) / tempo) * 10) / 10
  const yppScore = Math.max(0, Math.min(100, 100 - errors.length * 18 - warnings.length * 4))

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    totalWords,
    estimatedMinutes,
    yppScore,
  }
}
