/**
 * Top 5 Buy Zone — Deterministischer Pre-Voice-Critic (Agent 3, ohne `server-only`).
 *
 * Prüft vor der teuren ElevenLabs-Vertonung (~$2+) kostenlos:
 *  - YPP-Validator-Fehler als harte Blocker
 *  - `#1`-Spoiler im Hook (Blocker)
 *  - Fehlende Unternehmens-/Ticker-Nennung im jeweiligen Aktien-Kapitel
 *  - Fehlende `anchorPhrase`-Übereinstimmung (verhindert Remotion Visual-Desync)
 */

import type { Top5KapitelId, Top5VideoPlan } from '@/lib/youtube/top5/top5-types'
import { pruefeTop5VideoPlan } from '@/lib/youtube/top5/top5-validator'

export type Top5CriticSeverity = 'blocker' | 'warn' | 'tip'
export type Top5CriticCategory = 'factual' | 'ypp' | 'moat_depth' | 'voice_sync'

export type Top5CriticFinding = {
  chapterId: Top5KapitelId
  severity: Top5CriticSeverity
  category: Top5CriticCategory
  issue: string
  fixInstruction: string
}

export type Top5CriticReport = {
  checkedAt: string
  model: string | null
  overallScore: number
  readyForVoice: boolean
  summary: string
  findings: Top5CriticFinding[]
}

function normText(s: string): string {
  return s
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9'\s-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function pruefeTop5PreVoiceDeterministisch(plan: Top5VideoPlan): Top5CriticFinding[] {
  const findings: Top5CriticFinding[] = []

  // 1. YPP-Validator-Blocker übernehmen
  const val = pruefeTop5VideoPlan(plan)
  for (const err of val.errors) {
    const chMatch = err.match(/ch0[1-7]_[a-z0-9]+/i)
    const chapterId = (chMatch?.[0] as Top5KapitelId | undefined) ?? 'ch01_hook'
    findings.push({
      chapterId,
      severity: 'blocker',
      category: /advice|clickbait|spoiler|opener|duplicate|german/i.test(err) ? 'ypp' : 'factual',
      issue: err,
      fixInstruction: `Fix this YPP/validation issue cleanly without changing any financial figures: ${err}`,
    })
  }

  // 2. #1 Spoiler-Check im Hook (streng)
  const stock1 = plan.comparison.stocks.find((s) => s.rank === 1)
  const hook = plan.chapters.find((c) => c.id === 'ch01_hook')
  if (stock1 && hook?.scriptText?.trim()) {
    const hookNorm = normText(hook.scriptText)
    const nameToken = normText(stock1.companyName.split(/\s+/)[0] ?? stock1.companyName)
    const tickerRe = new RegExp(`\\b${stock1.ticker.toLowerCase().replace(/[^a-z0-9]/g, '')}\\b`, 'i')
    const leakedName = nameToken.length >= 4 && hookNorm.includes(nameToken)
    const leakedTicker = stock1.ticker.length >= 2 && tickerRe.test(hook.scriptText)
    if (leakedName || leakedTicker) {
      findings.push({
        chapterId: 'ch01_hook',
        severity: 'blocker',
        category: 'ypp',
        issue: `Hook verrät Platz #1 (${stock1.companyName} / ${stock1.ticker}) vorzeitig.`,
        fixInstruction: `Remove every mention of "${stock1.companyName}" and "${stock1.ticker}" from the hook and tease #1 anonymously instead.`,
      })
    }
  }

  // 3. Aktien-Kapitel muss Unternehmen oder Ticker nennen
  for (const ch of plan.chapters) {
    if (ch.rank == null) continue
    const stock = plan.comparison.stocks.find((s) => s.rank === ch.rank)
    if (!stock || !ch.scriptText?.trim()) continue
    const textNorm = normText(ch.scriptText)
    const firstWord = normText(stock.companyName.split(/\s+/)[0] ?? stock.companyName)
    const hasName = firstWord.length >= 3 && textNorm.includes(firstWord)
    const hasTicker = new RegExp(`\\b${stock.ticker.toLowerCase()}\\b`, 'i').test(ch.scriptText)
    if (!hasName && !hasTicker) {
      findings.push({
        chapterId: ch.id,
        severity: 'warn',
        category: 'factual',
        issue: `Kapitel ${ch.titel} erwähnt weder "${stock.companyName}" noch "${stock.ticker}".`,
        fixInstruction: `Explicitly name ${stock.companyName} (${stock.ticker}) naturally in the opening and verdict.`,
      })
    }
  }

  // 4. Visual-Beat anchorPhrase gegen scriptText prüfen (verhindert Remotion-Desync)
  for (const ch of plan.chapters) {
    if (!ch.scriptText?.trim() || !ch.beats?.length) continue
    const scriptLower = normText(ch.scriptText)
    for (const beat of ch.beats) {
      const phrase = beat.anchorPhrase?.trim()
      if (!phrase || phrase.length < 4) continue
      if (!scriptLower.includes(normText(phrase))) {
        findings.push({
          chapterId: ch.id,
          severity: 'warn',
          category: 'voice_sync',
          issue: `Beat "${beat.visualType}": anchorPhrase "${phrase.slice(0, 48)}" kommt nicht wörtlich im Kapiteltext vor.`,
          fixInstruction: `Rewrite smoothly so each beat anchorPhrase appears verbatim inside scriptText.`,
        })
      }
    }
  }

  return findings
}

export function berechneTop5CriticScore(findings: Top5CriticFinding[]): {
  overallScore: number
  readyForVoice: boolean
} {
  let score = 100
  for (const f of findings) {
    if (f.severity === 'blocker') score -= 22
    else if (f.severity === 'warn') score -= 6
    else score -= 2
  }
  const overallScore = Math.max(0, Math.min(100, Math.round(score)))
  const hasBlocker = findings.some((f) => f.severity === 'blocker')
  return {
    overallScore,
    readyForVoice: !hasBlocker && overallScore >= 70,
  }
}
