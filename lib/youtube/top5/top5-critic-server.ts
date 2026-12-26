/**
 * Top 5 Buy Zone — Pre-Voice-Critic (Agent 3, `server-only`, vor ElevenLabs-Vertonung).
 *
 * Läuft auf `gemini-3.8-flash` (Flex, Billing-Key, < $0.01/Video), um teure Fehlvertonungen (~$2+)
 * zu vermeiden. Prüft Faktentreue, subtile YPP-Wiederholungen, Moat-Tiefe & Sprechtauglichkeit.
 * Fail-open: Liefert bei API-Fehler den deterministischen Prüfbericht zurück.
 */

import 'server-only'

import { resolveCoachProviderFromMode, runCoachCompletion } from '@/lib/ki-coach-backend'
import { erfasseGeminiPipelineUsage, pipelineFastModelle } from '@/lib/youtube/gemini-pipeline-config'
import { parseLlmJsonRobust } from '@/lib/youtube/llm-json'
import {
  berechneTop5CriticScore,
  pruefeTop5PreVoiceDeterministisch,
  type Top5CriticCategory,
  type Top5CriticFinding,
  type Top5CriticReport,
  type Top5CriticSeverity,
} from '@/lib/youtube/top5/top5-critic-logik'
import { TOP5_KAPITEL_IDS, type Top5KapitelId, type Top5VideoPlan } from '@/lib/youtube/top5/top5-types'

const CRITIC_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          chapterId: { type: 'string', enum: [...TOP5_KAPITEL_IDS] },
          severity: { type: 'string', enum: ['blocker', 'warn', 'tip'] },
          category: { type: 'string', enum: ['factual', 'ypp', 'moat_depth', 'voice_sync'] },
          issue: { type: 'string' },
          fixInstruction: { type: 'string' },
        },
        required: ['chapterId', 'severity', 'category', 'issue', 'fixInstruction'],
      },
    },
  },
  required: ['summary', 'findings'],
}

const VALID_IDS = new Set<string>(TOP5_KAPITEL_IDS)

export async function kritisiereTop5Skript(plan: Top5VideoPlan): Promise<Top5CriticReport> {
  const checkedAt = new Date().toISOString()
  const detFindings = pruefeTop5PreVoiceDeterministisch(plan)

  const buildReport = (findings: Top5CriticFinding[], model: string | null, summary?: string): Top5CriticReport => {
    const { overallScore, readyForVoice } = berechneTop5CriticScore(findings)
    return {
      checkedAt,
      model,
      overallScore,
      readyForVoice,
      summary:
        summary?.trim() ||
        (readyForVoice
          ? `Skript bereit für ElevenLabs-Vertonung (${overallScore}/100, keine Blocker).`
          : `Vor der Vertonung nachbessern (${overallScore}/100, ${findings.filter((f) => f.severity === 'blocker').length} Blocker).`),
      findings,
    }
  }

  const provider = resolveCoachProviderFromMode('gemini')
  if (!provider || provider.provider !== 'gemini') {
    return buildReport(detFindings, null)
  }

  try {
    const factDigest = plan.comparison.stocks
      .map((s) => ({
        rank: s.rank,
        ticker: s.ticker,
        name: s.companyName,
        price: s.currentPrice,
        high52w: s.high52w,
        drawdownPct: s.drawdownPct,
        roicPct: s.roicPct,
        opMarginPct: s.operatingMarginPct,
        fcfMarginPct: s.fcfMarginPct,
        valuation: {
          metric: s.valuation.metricLabel,
          current: s.valuation.current,
          median10y: s.valuation.tenYearMedian,
          buyZone: s.valuation.buyZoneStatus,
        },
      }))

    const scriptDigest = plan.chapters.map((c) => ({
      id: c.id,
      rank: c.rank,
      scriptText: c.scriptText,
    }))

    const system = `You are a strict Pre-Voice QA Critic for an English YouTube equity research channel ("Daily Moat") BEFORE paying for ElevenLabs TTS voiceover.
Inspect all 7 chapters against the verified JSON facts for:
1. factual: Any number that contradicts or is absent from the verified facts JSON.
2. ypp: Subtle template repetition across the 5 stocks, robotic listicle phrasing, hype, or financial-advice language.
3. moat_depth: Generic fluff ("strong brand", "great management") instead of specific competitive moat mechanisms.
4. voice_sync: Awkward TTS phrasing (brackets, markdown, raw slashes, run-on sentences > 38 words).
Return ONLY genuine issues (max 8 findings). Set \`issue\` in crisp German for the creator, and \`fixInstruction\` in crisp English so a rewrite LLM can fix it immediately.`

    const user = [
      `VERIFIED FACTS:\n${JSON.stringify(factDigest)}`,
      `SCRIPT CHAPTERS:\n${JSON.stringify(scriptDigest)}`,
      `ALREADY FOUND DETERMINISTICALLY (do not duplicate):\n${JSON.stringify(detFindings.map((f) => ({ chapterId: f.chapterId, issue: f.issue })))}`,
    ].join('\n\n')

    const fastModels = pipelineFastModelle('TOP5_CRITIC_MODELL')
    const res = await runCoachCompletion(
      provider.provider,
      provider.apiKey,
      system,
      [{ role: 'user', content: user }],
      {
        geminiModels: fastModels,
        geminiForcePaidApiKey: true,
        geminiServiceTier: 'flex',
        thinkingLevel: 'low',
        jsonResponse: { schema: CRITIC_SCHEMA },
        skipMessageTrim: true,
        temperature: 0.15,
        maxOutputTokens: 3_072,
        timeoutMs: 45_000,
        geminiTotalBudgetMs: 60_000,
      },
    )

    if (!res.ok || !res.reply?.trim()) {
      return buildReport(detFindings, null)
    }

    if (res.usage) {
      erfasseGeminiPipelineUsage({
        schritt: 'Top5 Pre-Voice-Critic',
        modell: res.model ?? fastModels[0]!,
        rolle: 'fast',
        ...res.usage,
      })
    }

    const parsed = parseLlmJsonRobust<{
      summary?: string
      findings?: Array<{
        chapterId?: string
        severity?: Top5CriticSeverity
        category?: Top5CriticCategory
        issue?: string
        fixInstruction?: string
      }>
    }>(res.reply)

    const aiFindings: Top5CriticFinding[] = (parsed.findings ?? [])
      .filter((f) => f.chapterId && VALID_IDS.has(f.chapterId) && f.issue?.trim() && f.fixInstruction?.trim())
      .slice(0, 8)
      .map((f) => ({
        chapterId: f.chapterId as Top5KapitelId,
        severity: f.severity === 'blocker' || f.severity === 'warn' ? f.severity : 'tip',
        category:
          f.category === 'factual' || f.category === 'ypp' || f.category === 'moat_depth' || f.category === 'voice_sync'
            ? f.category
            : 'ypp',
        issue: f.issue!.trim().slice(0, 260),
        fixInstruction: f.fixInstruction!.trim().slice(0, 260),
      }))

    return buildReport([...detFindings, ...aiFindings], res.model ?? fastModels[0]!, parsed.summary)
  } catch {
    return buildReport(detFindings, null)
  }
}
