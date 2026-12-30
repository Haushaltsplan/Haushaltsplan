/**
 * YPP-sicherer Skript-Generator für „Top 5 Wide-Moat Stocks in the Buy Zone“ (`server-only`).
 * - Nutzt `GEMINI_API_KEY` (Billing, `geminiForcePaidApiKey: true`).
 * - Erzwingt 5 verschiedene Eröffnungswinkel (`openingAngle`) & fließende Übergänge gegen „Repetitious Content“.
 * - Bindet den persönlichen Kommentar (`userNote`) des Creators organisch ein.
 */
import 'server-only'

import { resolveCoachProviderFromMode, runCoachCompletion } from '@/lib/ki-coach-backend'
import {
  erfasseGeminiPipelineUsage,
  pipelineDeepModelle,
  pipelineFastModelle,
} from '@/lib/youtube/gemini-pipeline-config'
import { parseLlmJsonRobust } from '@/lib/youtube/llm-json'
import { bereinigeDisplayText } from '@/lib/youtube/longform-v2/display-text'
import { aktualisiereTop5Beschreibung } from '@/lib/youtube/top5/top5-math'
import { buildTop5PinnedComment, buildTop5TitleOptions } from '@/lib/youtube/top5/top5-packaging'
import { formatiereTop5FuerElevenLabs } from '@/lib/youtube/top5/top5-tts'
import { zaehleTop5Woerter } from '@/lib/youtube/top5/top5-validator'
import {
  TOP5_KAPITEL_SPECS,
  type Top5ChapterPlan,
  type Top5KapitelId,
  type Top5VideoPlan,
  type Top5VisualBeat,
} from '@/lib/youtube/top5/top5-types'

const SCRIPT_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    chapters: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          scriptText: { type: 'string' },
          beatAnchors: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                visualType: { type: 'string' },
                anchorPhrase: { type: 'string' },
                highlightBadge: { type: 'string' },
              },
              required: ['visualType', 'anchorPhrase'],
            },
          },
        },
        required: ['id', 'scriptText', 'beatAnchors'],
      },
    },
  },
  required: ['chapters'],
}

const SINGLE_CHAPTER_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    scriptText: { type: 'string' },
    beatAnchors: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          visualType: { type: 'string' },
          anchorPhrase: { type: 'string' },
          highlightBadge: { type: 'string' },
        },
        required: ['visualType', 'anchorPhrase'],
      },
    },
  },
  required: ['scriptText', 'beatAnchors'],
}

const SYSTEM_PROMPT = `You are the lead institutional equity research writer for the English YouTube channel "Daily Moat".
You are writing a ~12-minute countdown video: "5 Wide-Moat Stocks in the Buy Zone" (#5 down to #1).

STRICT YPP MONETIZATION & QUALITY RULES:
1. 100% natural, fluent, institutional ENGLISH. Educational & analytical tone only — NEVER give financial advice ("you must buy", "guaranteed", "easy 10x", "buy right now", "can't lose").
2. ZERO template repetition! Each of the 5 stock chapters MUST start with a completely DIFFERENT opening phrase and follow its assigned \`openingAngle\`. NEVER use robotic listicle openers like "Next up at", "Moving on to", "Coming in at number", or "At number four we have".
3. NEVER invent or alter numbers. Every single price, drawdown, ROIC, margin, multiple, and CAGR MUST match the provided JSON facts exactly.
4. For each stock (~240-290 words), weave seamlessly through 4 beats:
   - \`drawdown_bear_case\` (~50 words): Current price, 52W high, drawdown %, and the honest bear case (why the market is cautious).
   - \`moat_deep_dive\` (~115 words — THE CORE VALUE!): 2-3 specific long-term competitive moat arguments tied to the company's actual business model and verified metrics. Include the creator's \`userNote\` organically if provided. Mention 1 honest key risk.
   - \`valuation_buy_zone\` (~65 words): Current multiple vs. 10Y median, FCF yield / implied 5Y CAGR, and why it sits in its buy zone status.
   - \`verdict_bridge\` (~25 words): Calm verdict + natural 1-sentence transition to the next stock (except #1 transitions into the comparison matrix).
5. \`ch01_hook\` (75-105 words): Punchy, works even in muted autoplay. Tease the range of drawdowns and reveal up to 4 names — DO NOT reveal #1 by name in the hook!
6. \`ch07_comparison\` (110-150 words): Briefly summarize the side-by-side 5-stock matrix (highlighting #1), state honest portfolio disclosure, remind viewers it is educational analysis (not financial advice), and ask a thoughtful watchlist question for comments.
7. NO stage directions, NO markdown, NO brackets like [pause], NO URLs. Plain spoken prose only.
8. STRICT USD ONLY: State ALL share prices, 52-week highs, revenues, and monetary figures strictly in US Dollars ($ / USD). NEVER use euros, EUR, €, pounds, GBP, £, or CHF — even for European companies like ASML or SAP.`

function buildStockContext(plan: Top5VideoPlan): string {
  return plan.comparison.stocks
    .sort((a, b) => b.rank - a.rank)
    .map((s) =>
      JSON.stringify({
        rank: s.rank,
        chapterId: TOP5_KAPITEL_SPECS.find((k) => k.rank === s.rank)?.id,
        ticker: s.ticker,
        companyName: s.companyName,
        sector: s.sector,
        openingAngle: s.openingAngle,
        moatVisualVariant: s.moatVisualVariant,
        currentPrice: s.currentPrice,
        high52w: s.high52w,
        drawdownPct: s.drawdownPct,
        currency: 'USD',
        bearCaseSummary: s.bearCaseSummary,
        moatScore: s.moatScore,
        moatVerdict: s.moatVerdict,
        moatArguments: s.moatArguments,
        keyRisk: s.keyRisk,
        roicPct: s.roicPct,
        waccPct: s.waccPct,
        grossMarginPct: s.grossMarginPct,
        operatingMarginPct: s.operatingMarginPct,
        fcfMarginPct: s.fcfMarginPct,
        revCagr5yPct: s.revCagr5yPct,
        valuation: {
          metricLabel: s.valuation.metricLabel,
          current: s.valuation.current,
          tenYearMedian: s.valuation.tenYearMedian,
          deltaVsMedianPct: s.valuation.deltaVsMedianPct,
          fcfYieldPct: s.valuation.fcfYieldPct,
          implied5yBaseCagrPct: s.valuation.implied5yBaseCagrPct,
          buyZoneStatus: s.valuation.buyZoneStatus,
        },
        owned: s.owned,
        creatorUserNote: s.userNote || null,
        verifiedSecSegmentMargins: s.verifiedSecKpis?.segments.slice(0, 4).map((seg) => ({
          name: seg.name,
          sharePct: seg.sharePct,
          operatingMarginPct: seg.operatingMarginPct,
          marginDeltaPp: seg.marginDeltaPp,
          yoyGrowthPct: seg.yoyGrowthPct,
        })) ?? [],
        verifiedSecOperationalKpis: s.verifiedSecKpis?.operationalKpis.slice(0, 3).map((kpi) => ({
          name: kpi.name,
          value: kpi.latestValueText,
          period: kpi.latestPeriod,
          yoyPct: kpi.yoyPct,
        })) ?? [],
      }),
    )
    .join('\n')
}

function top5DeepModelle(): string[] {
  return [
    ...new Set([
      ...(process.env.TOP5_GEMINI_MODELL?.split(/[,;\s]+/).filter(Boolean) ?? []),
      ...pipelineDeepModelle('LONGFORM_GEMINI_SCHREIBEN'),
    ]),
  ]
}

function mapBeatAnchors(
  chapterId: Top5KapitelId,
  existingBeats: Top5VisualBeat[],
  rawAnchors: Array<{ visualType: string; anchorPhrase: string; highlightBadge?: string }> | undefined,
): Top5VisualBeat[] {
  if (!rawAnchors?.length) return existingBeats
  return existingBeats.map((b, idx) => {
    const match =
      rawAnchors.find((a) => a.visualType === b.visualType) ??
      rawAnchors[idx]
    return {
      ...b,
      anchorPhrase: match?.anchorPhrase?.trim() || b.anchorPhrase,
      highlightBadge: match?.highlightBadge?.trim() || b.highlightBadge || null,
    }
  })
}

export async function generiereTop5Skript(
  plan: Top5VideoPlan,
  opts?: { customAngle?: string },
): Promise<Top5VideoPlan> {
  const provider = resolveCoachProviderFromMode(process.env.FINANCE_COACH_PROVIDER)
  if (!provider) {
    throw new Error('Kein KI-Anbieter konfiguriert (GEMINI_API_KEY fehlt).')
  }

  const userPrompt = `Generate ALL 7 chapters in strict JSON order (${TOP5_KAPITEL_SPECS.map((s) => s.id).join(', ')}).
${opts?.customAngle?.trim() ? `Video editorial theme/angle: ${opts.customAngle.trim()}\n` : ''}
Target word counts:
${TOP5_KAPITEL_SPECS.map((s) => `- ${s.id}: ${s.zielWoerterMin}–${s.zielWoerterMax} words`).join('\n')}

Verified Stock Data (#5 down to #1):
${buildStockContext(plan)}

For each stock chapter (\`ch02_stock5\`..\`ch06_stock1\`), return 4 verbatim \`beatAnchors\` taken EXACTLY from that chapter's \`scriptText\`:
1. \`drawdown_bear_case\` (first phrase)
2. \`moat_deep_dive\` (exact start phrase of moat analysis)
3. \`valuation_buy_zone\` (exact start phrase of valuation section)
4. \`verdict_bridge\` (exact start phrase of closing verdict / bridge)`

  const deepModels = top5DeepModelle()
  const res = await runCoachCompletion(
    provider.provider,
    provider.apiKey,
    SYSTEM_PROMPT,
    [{ role: 'user', content: userPrompt }],
    {
      jsonResponse: { schema: SCRIPT_SCHEMA },
      geminiModels: deepModels,
      geminiForcePaidApiKey: true,
      geminiServiceTier: 'flex',
      thinkingLevel: 'low',
      temperature: 0.35,
      maxOutputTokens: 16_384,
      timeoutMs: 120_000,
      geminiTotalBudgetMs: 240_000,
      skipMessageTrim: true,
    },
  )

  if (!res.ok) {
    throw new Error(`Skript-Generierung fehlgeschlagen (${res.status}): ${res.hint}`)
  }
  if (res.usage) {
    erfasseGeminiPipelineUsage({
      schritt: 'Top5 Haupt-Skript',
      modell: res.model ?? deepModels[0]!,
      rolle: 'deep',
      ...res.usage,
    })
  }

  const parsed = parseLlmJsonRobust<{
    chapters?: Array<{
      id: string
      scriptText: string
      beatAnchors?: Array<{ visualType: string; anchorPhrase: string; highlightBadge?: string }>
    }>
  }>(res.reply)

  const byId = new Map((parsed.chapters ?? []).map((c) => [c.id, c]))
  const updatedChapters: Top5ChapterPlan[] = plan.chapters.map((ch) => {
    const gen = byId.get(ch.id)
    if (!gen?.scriptText?.trim()) return ch
    const scriptText = gen.scriptText.trim()
    return {
      ...ch,
      scriptText,
      displayText: bereinigeDisplayText(scriptText),
      ttsText: formatiereTop5FuerElevenLabs(scriptText),
      wordCount: zaehleTop5Woerter(scriptText),
      beats: mapBeatAnchors(ch.id, ch.beats, gen.beatAnchors),
      // Audio-Cache bei geändertem Text zurücksetzen
      textHash: null,
      audioPath: null,
      durationMs: null,
      wordTimings: [],
    }
  })

  const next: Top5VideoPlan = {
    ...plan,
    customAngle: opts?.customAngle?.trim() ?? plan.customAngle,
    updatedAt: new Date().toISOString(),
    chapters: updatedChapters,
    youtubeMeta: {
      ...plan.youtubeMeta,
      titleOptions: buildTop5TitleOptions(plan),
      pinnedComment: buildTop5PinnedComment(plan),
    },
  }
  next.youtubeMeta.description = aktualisiereTop5Beschreibung(next)
  return next
}

export async function schreibeTop5KapitelUm(
  plan: Top5VideoPlan,
  chapterId: Top5KapitelId,
  anweisung: string,
): Promise<Top5ChapterPlan> {
  const chapter = plan.chapters.find((c) => c.id === chapterId)
  if (!chapter) throw new Error(`Kapitel ${chapterId} nicht gefunden.`)
  const provider = resolveCoachProviderFromMode(process.env.FINANCE_COACH_PROVIDER)
  if (!provider) throw new Error('Kein KI-Anbieter konfiguriert (GEMINI_API_KEY fehlt).')

  const stock = chapter.rank != null ? plan.comparison.stocks.find((s) => s.rank === chapter.rank) : null
  const prompt = `Rewrite ONLY chapter \`${chapter.id}\` (${chapter.titel}) following this instruction:
"${anweisung.trim()}"

Target length: ${chapter.targetWords[0]}–${chapter.targetWords[1]} words.
${stock ? `Verified stock data:\n${JSON.stringify({ ...stock, priceSeries1y: undefined, annualSeries: undefined })}` : ''}
Current script:
"""
${chapter.scriptText}
"""
Return JSON with \`scriptText\` (100% English plain spoken prose, zero advice/clickbait, zero invented numbers) and verbatim \`beatAnchors\`.`

  const fastModels = pipelineFastModelle('TOP5_FAST_MODELL')
  const res = await runCoachCompletion(
    provider.provider,
    provider.apiKey,
    SYSTEM_PROMPT,
    [{ role: 'user', content: prompt }],
    {
      jsonResponse: { schema: SINGLE_CHAPTER_SCHEMA },
      geminiModels: fastModels,
      geminiForcePaidApiKey: true,
      geminiServiceTier: 'flex',
      thinkingLevel: 'low',
      temperature: 0.3,
      maxOutputTokens: 4_096,
      timeoutMs: 75_000,
      geminiTotalBudgetMs: 120_000,
      skipMessageTrim: true,
    },
  )

  if (!res.ok) {
    throw new Error(`Kapitel-Revision fehlgeschlagen (${res.status}): ${res.hint}`)
  }
  if (res.usage) {
    erfasseGeminiPipelineUsage({
      schritt: 'Top5 Kapitel-Rewrite',
      modell: res.model ?? fastModels[0]!,
      rolle: 'fast',
      ...res.usage,
    })
  }
  const parsed = parseLlmJsonRobust<{
    scriptText?: string
    beatAnchors?: Array<{ visualType: string; anchorPhrase: string; highlightBadge?: string }>
  }>(res.reply)
  const scriptText = (parsed.scriptText ?? '').trim()
  if (!scriptText) throw new Error('KI lieferte keinen überarbeiteten Text.')

  return {
    ...chapter,
    scriptText,
    displayText: bereinigeDisplayText(scriptText),
    ttsText: formatiereTop5FuerElevenLabs(scriptText),
    wordCount: zaehleTop5Woerter(scriptText),
    beats: mapBeatAnchors(chapter.id, chapter.beats, parsed.beatAnchors),
    textHash: null,
    audioPath: null,
    durationMs: null,
    wordTimings: [],
  }
}
