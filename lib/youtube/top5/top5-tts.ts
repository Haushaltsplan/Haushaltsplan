/**
 * ElevenLabs v4 Text-Aufbereitung & Sanity-Check für „Top 5 Buy Zone“.
 * Browser- & Remotion-sicher (kein `server-only`, kein `node:*`).
 */
import { formatiereFuerElevenLabs } from '@/lib/youtube/longform-v2/tts-sanitizer'
import type { Top5KapitelId } from '@/lib/youtube/top5/top5-types'

/**
 * Empfohlene ElevenLabs-v4-Stability je Kapitel:
 * - Hook & Abschluss-Vergleich etwas lebendiger (0.50)
 * - 5 Aktien-Analysen klar, ruhig & souverän (0.55)
 */
export function top5KapitelStabilityV4(chapterId: Top5KapitelId): number {
  if (chapterId === 'ch01_hook' || chapterId === 'ch07_comparison') {
    return 0.5
  }
  return 0.55
}

export function formatiereTop5FuerElevenLabs(raw: string): string {
  if (!raw?.trim()) return ''
  let s = formatiereFuerElevenLabs(raw)

  // Top-5-spezifische Formulierungen sauber sprechbar machen
  s = s
    .replace(/\bEV\/EBITDA\b/g, 'E V to EBITDA')
    .replace(/\bP\/E\b/g, 'P E')
    .replace(/\bFCF\b/g, 'free cash flow')
    .replace(/\bROIC\b/g, 'R O I C')
    .replace(/\bWACC\b/g, 'WACC')
    .replace(/\bCAGR\b/g, 'annualized return')
    .replace(/\bYoY\b/g, 'year over year')
    .replace(/\b52W\b/gi, '52-week')
    .replace(/\b52-week high\b/gi, '52-week high')
    .replace(/#([1-5])\b/g, 'number $1')
    .replace(/\$(\d+(?:\.\d+)?)\s*([BMK])\b/gi, (_m: string, num: string, unit: string) => {
      const u = unit.toUpperCase()
      const word = u === 'B' ? 'billion' : u === 'M' ? 'million' : 'thousand'
      return `${num} ${word} dollars`
    })
    .replace(/\$(\d+(?:\.\d+)?)\s*T\b/gi, '$1 trillion dollars')
    .replace(/(\d+(?:\.\d+)?)\s*x\b/g, '$1 times')
    .replace(/\s{2,}/g, ' ')
    .trim()

  return s
}

export function pruefeTop5TtsSanity(text: string): string[] {
  const warnings: string[] = []
  if (!text?.trim()) return warnings
  if (/\[[^\]]{2,30}\]/.test(text)) {
    warnings.push('Eckige Klammern im Skript — könnten als Regieanweisung vorgelesen werden.')
  }
  if (/\*\*|##|`/.test(text)) {
    warnings.push('Markdown-Formatierung im Skript entdeckt (** / ## / `).')
  }
  if (/\b(?:https?:\/\/|www\.)\S+/i.test(text)) {
    warnings.push('URL im Sprechtext entdeckt.')
  }
  return warnings
}
