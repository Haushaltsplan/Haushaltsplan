/**
 * 7-Kapitel-Skript-Generator für „Head-to-Head Stock Duels“ (`Ticker A` vs. `Ticker B`).
 * - Ziel-Länge: 12–13 Minuten (striktes Wort-Budget: 1.550–1.750 englische Wörter)
 * - Nutzt Gemini Billing-Key (`GEMINI_API_KEY`) zentral über `MODEL_DEEP` (`gemini-4-carbon`)
 * - Strict Grounding, So-What-Regel pro Zahl, Kontrast-Brücken, TTS-Normalisierung & Anti-Monotonie-Beats
 */
import 'server-only'

import path from 'node:path'
import { resolveDuelBrandColors } from '@/lib/youtube/duel/duel-colors'
import {
  baueGeminiThinkingConfig,
  erfasseGeminiPipelineUsage,
  leseGeminiFlexConfig,
  modellUnterstuetztFlex,
  pipelineDeepModelle,
  pipelineFastModelle,
  type GeminiUsageMetadataLike,
} from '@/lib/youtube/gemini-pipeline-config'
import { parseLlmJsonRobust } from '@/lib/youtube/llm-json'
import { formatSecKpiPromptBlockEn } from '@/lib/portfolio-analyse/sec-company-kpis-summary'
import { aktualisiereDuelBeschreibung, normalizeDuelDirectives } from '@/lib/youtube/duel/duel-math'
import { sanitiereYoutubeTags } from '@/lib/youtube/youtube-tags'
import {
  buildDuelPinnedComment,
  buildDuelTitleOptions,
  computeDuelRemotionYoutubeChapters,
} from '@/lib/youtube/duel/duel-packaging'
import { baueDuelTtsUndDisplayText } from '@/lib/youtube/duel/duel-tts'
import {
  HOOK_VARIANT_META,
  leseVideoHistory,
  speichereVideoHistoryEintrag,
  waehleRotierendenHookTyp,
} from '@/lib/youtube/longform-v2/video-history'
import {
  DUEL_COLOR_A,
  DUEL_COLOR_B,
  DUEL_KAPITEL_SPECS,
  DUEL_STANDARD_TEMPO,
  DUEL_WORT_BUDGET,
  type DuelChapterPlan,
  type DuelComparisonData,
  type DuelKapitelId,
  type DuelKapitelSpec,
  type DuelVideoPlan,
  type DuelVisualBeat,
  type DuelVisualType,
} from '@/lib/youtube/duel/duel-types'
import { pruefeDuelKapitel, zaehleDuelWoerter } from '@/lib/youtube/duel/duel-validator'
import {
  CURRENT_TEMPLATE_VERSIONS,
  ELEVENLABS_V4_PROSODY_REGELN,
  INSTITUTIONAL_PLAIN_ENGLISH_DEPTH_REGELN,
  YPP_ANTI_SCHABLONEN_REGELN,
  formatiereBranchenFokusFuerPrompt,
  waehleBranchenFokus,
  waehleEinstiegsPerspektive,
  waehleMidrollAboUebergang,
  waehleVariiertenDuelDisclaimerHinweis,
} from '@/lib/youtube/longform/longform-storytelling-regeln'
import { bereinigeAktienklassenImText, bereinigeDoppelteArtikel, bereinigeFirmenname } from '@/lib/youtube/longform/longform-sync'

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models'
const DUEL_VIDEO_HISTORY_PATH = path.join(process.cwd(), 'out', 'duel', 'video_history.json')

function geminiModelle(): string[] {
  return [
    ...new Set([
      ...(process.env.DUEL_GEMINI_MODELL?.split(/[,;\s]+/).filter(Boolean) ?? []),
      ...pipelineDeepModelle('LONGFORM_GEMINI_SCHREIBEN'),
    ]),
  ]
}

function geminiFastModelle(): string[] {
  return pipelineFastModelle('DUEL_FAST_MODELL')
}

async function rufeGeminiJson<T>(opts: {
  system: string
  prompt: string
  sharedContextPrefix?: string
  rolle?: 'deep' | 'fast'
  schema: Record<string, unknown>
  maxTokens?: number
}): Promise<T> {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || '').trim()
  if (!apiKey) throw new Error('GEMINI_API_KEY fehlt in .env.local.')

  const rolle = opts.rolle ?? 'deep'
  const modelle = rolle === 'fast' ? geminiFastModelle() : geminiModelle()
  const flexCfg = leseGeminiFlexConfig()
  const standardTimeoutMs = 75_000
  let letzterFehler = 'Unbekannter Gemini-Fehler'

  const userParts = opts.sharedContextPrefix?.trim()
    ? [{ text: opts.sharedContextPrefix }, { text: opts.prompt }]
    : [{ text: opts.prompt }]

  for (const modell of modelle) {
    const url = `${GEMINI_BASE}/${encodeURIComponent(modell)}:generateContent?key=${encodeURIComponent(apiKey)}`
    const baseGenConfig: Record<string, unknown> = {
      maxOutputTokens: opts.maxTokens ?? 16_384,
      thinkingConfig: baueGeminiThinkingConfig(modell, 'low'),
      responseMimeType: 'application/json',
      responseSchema: opts.schema,
    }
    const buildPayload = (useFlex: boolean, includeThinking: boolean): Record<string, unknown> => {
      const genConfig = includeThinking
        ? baseGenConfig
        : Object.fromEntries(Object.entries(baseGenConfig).filter(([k]) => k !== 'thinkingConfig'))
      const p: Record<string, unknown> = {
        systemInstruction: { parts: [{ text: opts.system }] },
        contents: [{ role: 'user', parts: userParts }],
        generationConfig: genConfig,
        ...(useFlex ? { service_tier: 'flex' } : {}),
      }
      return p
    }
    const runAttempt = async (useFlex: boolean, includeThinking: boolean, timeoutMs: number) =>
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload(useFlex, includeThinking)),
        signal: AbortSignal.timeout(timeoutMs),
      })

    let useFlex = !flexCfg.flexDeaktiviert && modellUnterstuetztFlex(modell)
    let includeThinking = true
    let res: Response | null = null

    try {
      res = await runAttempt(useFlex, includeThinking, useFlex ? flexCfg.flexTimeoutMs : standardTimeoutMs)
    } catch (e) {
      if (useFlex) {
        console.warn(`[duel-script] ${modell} Flex-Timeout/Netzwerkfehler — sofortiger Fallback auf Standard-Tier.`)
        useFlex = false
        try {
          res = await runAttempt(false, includeThinking, standardTimeoutMs)
        } catch (e2) {
          letzterFehler = e2 instanceof Error ? e2.message : String(e2)
          continue
        }
      } else {
        letzterFehler = e instanceof Error ? e.message : String(e)
        continue
      }
    }

    // Flex-Überlastung / 400 flex / 429 / 5xx -> sofortiger Fallback auf Standard-Tier beim selben Modell
    if (res && !res.ok) {
      let errText = await res.text()
      if (res.status === 400 && includeThinking && /thinking/i.test(errText)) {
        includeThinking = false
        try {
          res = await runAttempt(useFlex, false, useFlex ? flexCfg.flexTimeoutMs : standardTimeoutMs)
          if (!res.ok) errText = await res.text()
        } catch (e2) {
          letzterFehler = e2 instanceof Error ? e2.message : String(e2)
          continue
        }
      }
      if (
        res &&
        !res.ok &&
        useFlex &&
        ((res.status === 400 && /service_tier|flex/i.test(errText)) ||
          res.status === 429 ||
          res.status === 503 ||
          res.status === 504)
      ) {
        console.warn(`[duel-script] ${modell} Flex HTTP ${res.status} — sofortiger Fallback auf Standard-Tier.`)
        useFlex = false
        try {
          res = await runAttempt(false, includeThinking, standardTimeoutMs)
          if (!res.ok) errText = await res.text()
        } catch (e2) {
          letzterFehler = e2 instanceof Error ? e2.message : String(e2)
          continue
        }
      }
      if (res && !res.ok) {
        letzterFehler = `${modell} HTTP ${res.status}: ${errText.slice(0, 260)}`
        if (res.status === 404 || res.status === 429 || res.status >= 500) continue
        throw new Error(letzterFehler)
      }
    }

    if (!res) continue
    try {
      const data = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[]
        usageMetadata?: GeminiUsageMetadataLike
      }
      const raw = data.candidates?.[0]?.content?.parts
        ?.filter((p) => !p.thought)
        .map((p) => p.text ?? '')
        .join('')
        .trim()
      if (!raw) {
        letzterFehler = `${modell} lieferte leere Antwort.`
        continue
      }
      erfasseGeminiPipelineUsage({
        schritt: rolle === 'fast' ? 'Stock-Duel Skript-Fix' : 'Stock-Duel Haupt-Skript',
        modell,
        rolle,
        usageMetadata: data.usageMetadata,
        serviceTier: useFlex ? 'flex' : 'standard',
      })
      return parseLlmJsonRobust<T>(raw)
    } catch (e) {
      letzterFehler = e instanceof Error ? e.message : String(e)
      // Einmaliger Retry im Standard-Tier bei abgeschnittenem/defektem JSON
      if (useFlex) {
        try {
          const retryRes = await runAttempt(false, includeThinking, standardTimeoutMs)
          if (retryRes.ok) {
            const retryData = (await retryRes.json()) as {
              candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[]
              usageMetadata?: GeminiUsageMetadataLike
            }
            const retryRaw = retryData.candidates?.[0]?.content?.parts
              ?.filter((p) => !p.thought)
              .map((p) => p.text ?? '')
              .join('')
              .trim()
            if (retryRaw) {
              erfasseGeminiPipelineUsage({
                schritt: rolle === 'fast' ? 'Stock-Duel Skript-Fix' : 'Stock-Duel Haupt-Skript',
                modell,
                rolle,
                usageMetadata: retryData.usageMetadata,
                serviceTier: 'standard',
              })
              return parseLlmJsonRobust<T>(retryRaw)
            }
          }
        } catch (e2) {
          letzterFehler = e2 instanceof Error ? e2.message : String(e2)
        }
      }
    }
  }
  throw new Error(`Gemini Duel-Skript fehlgeschlagen: ${letzterFehler}`)
}

const DUEL_SYSTEM_PROMPT = `You are a seasoned, calm, razor-sharp institutional equity analyst explaining a Head-to-Head Stock Duel to a smart friend across a table — writing a tight ${DUEL_WORT_BUDGET.zielMinutenMin} to ${DUEL_WORT_BUDGET.zielMinutenMax} minute (${DUEL_WORT_BUDGET.gesamtMin}–${DUEL_WORT_BUDGET.gesamtMax} words total, calibrated for a calm cloned voice with deliberate pauses) breakdown in ENGLISH ONLY.

NON-NEGOTIABLE RULES:
1. ZERO MATH / STRICT GROUNDING: Every single number, CAGR, margin, ROIC, WACC, valuation multiple, implied 5Y return, and score MUST come verbatim from the provided VERIFIED DUEL FACT SHEET. Every qualitative filing nuance MUST be grounded in the provided evidence quotes.
2. THE "SO WHAT?" RULE PER METRIC: Never rattle off stats back-to-back. Immediately pair every spoken figure with one crisp consequence sentence explaining what it means for shareholder risk, return, or why the two rivals diverge.
3. CHART-VS.-VOICE RULE (FEWER NUMBERS, MORE MEANING): Viewers ALREADY see the numbers in the animated charts. State AT MOST 1 to 2 anchor numbers per chart per company (key trend or sharpest outlier). NEVER read out all sub-segments, individual years, or every historical multiple sequentially. When comparing a multiple to its 10Y median, immediately interrogate whether the median was distorted by a boom/low-rate era or reflects real deceleration.
4. HARD 3-BEAT SPLIT-SCREEN HOOK (00:00–00:35): Never introduce Company A then Company B sequentially! Confront the direct head-to-head investment conflict and current catalyst in the FIRST 12 SECONDS, compress the 10-year lookback to 1 punchy sentence, and end with an open-loop teaser promising the Valuation & 5-Year Return Corridor verdict.
5. ANALYST-AT-THE-TABLE TONE & CROSS-CHAPTER NON-REDUNDANCY: Direct, calm, matter-of-fact — zero marketing fluff or filler words. Explain each core risk or quirk (SBC dilution, CapEx spike, debt, antitrust) ONCE cleanly in its primary chapter; only reference it briefly in later chapters.
6. CONTRAST BRIDGES BETWEEN CHAPTERS: End Chapters 1 through 6 with ONE unique, curiosity-driven contrast bridge sentence pulling the viewer into the next chapter — WITHOUT introducing new numbers and WITHOUT generic transitions like "Now let's look at...".
7. NO BOILERPLATE / ONE EARNED MID-ROLL CTA ONLY:
   - Never say "Imagine investing $10,000 into", "Welcome back", "In today's video", "Let's dive in", "Game changer", "No-brainer", "smash that like", "if you liked this video so far", or "notification bell".
   - Include ONE seamless, earned, value-first Like & Subscribe bridge ONLY at the very end of Chapter 3 (Head-to-Head Moat reveal) pivoting into Chapter 4 (Growth, Margins & Cash Machine). NEVER mention "like" or "subscribe" in any other chapter.
8. VISUAL PACING (ANTI-STATIC-FRAME 6–9s): Return chronological visual beats every ~18–24 words (6–9 seconds). Each beat's anchorPhrase MUST be an exact, verbatim 3–6 word substring from your scriptText. Never repeat the exact same visualType + focusTarget back-to-back.

${INSTITUTIONAL_PLAIN_ENGLISH_DEPTH_REGELN}

${ELEVENLABS_V4_PROSODY_REGELN}

${YPP_ANTI_SCHABLONEN_REGELN}`

const BEAT_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    anchorPhrase: { type: 'string' },
    visualType: { type: 'string' },
    focusTarget: { type: 'string' },
    highlightBadge: { type: 'string' },
    dimOthers: { type: 'boolean' },
  },
  required: ['id', 'anchorPhrase', 'visualType', 'focusTarget'],
}

function factLines(cmp: DuelComparisonData, prefixes: string[]): string {
  const items = Object.values(cmp.facts).filter((f) => prefixes.some((p) => f.id.startsWith(p)))
  return items.map((f) => `- ${f.id} | ${f.label}: ${f.text}`).join('\n')
}

function buildCreatorDirectivesBlock(cmp: DuelComparisonData, customAngle?: string): string {
  const directives = normalizeDuelDirectives(cmp.directives)
  const noteParts: string[] = []
  const dirNote = directives.userNotes?.trim()
  const angleNote = customAngle?.trim()
  if (dirNote) noteParts.push(dirNote)
  if (angleNote && angleNote !== dirNote) noteParts.push(angleNote)

  const blocks: string[] = []
  if (noteParts.length) {
    blocks.push(
      `CREATOR PRE-GENERATION DIRECTIVES (may be in German or English — follow strictly while outputting 100% ENGLISH scriptText):\n${noteParts.join('\n')}`,
    )
  }
  if (directives.excludeGrossMargin) {
    blocks.push(
      `STRICT METRIC EXCLUSION: Gross Margin is intentionally excluded for this duel. DO NOT mention, cite, compare, or evaluate Gross Margin anywhere in your scriptText.`,
    )
  }
  return blocks.join('\n\n')
}

/** Statischer Präfix-Block (identisch über alle 7 Kapitel) für Gemini Implicit Caching (-90% Cache-Read). */
function buildDuelSharedPrefix(cmp: DuelComparisonData, customAngle?: string): string {
  const a = cmp.companyA
  const b = cmp.companyB
  const nameA = bereinigeFirmenname(a.companyName)
  const nameB = bereinigeFirmenname(b.companyName)
  const fokusA = waehleBranchenFokus({
    sektor: a.sector || b.sector,
    branche: a.industry || b.industry,
    beschreibung: `${a.businessModel.summary} ${a.businessModel.segments.map((s) => s.name).join(' ')}`,
  })
  const fokusB = waehleBranchenFokus({
    sektor: b.sector || a.sector,
    branche: b.industry || a.industry,
    beschreibung: `${b.businessModel.summary} ${b.businessModel.segments.map((s) => s.name).join(' ')}`,
  })
  const sectorBlock =
    fokusA.id === fokusB.id
      ? formatiereBranchenFokusFuerPrompt(fokusA)
      : `${formatiereBranchenFokusFuerPrompt(fokusA)}\n${formatiereBranchenFokusFuerPrompt(fokusB)}`
  const directivesBlock = buildCreatorDirectivesBlock(cmp, customAngle)
  const allFacts = Object.values(cmp.facts)
    .map((f) => `- ${f.id} | ${f.label}: ${f.text}`)
    .join('\n')
  return [
    `SHARED HEAD-TO-HEAD DUEL DOSSIER (STATIC CACHE PREFIX):`,
    `DUEL: ${nameA} (${a.ticker}) vs. ${nameB} (${b.ticker})`,
    sectorBlock,
    directivesBlock,
    `COMPLETE VERIFIED DUEL FACT SHEET (${Object.keys(cmp.facts).length} entries):\n${allFacts || '(none)'}`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

function buildDuelChapterPrompt(
  spec: DuelKapitelSpec,
  cmp: DuelComparisonData,
  openLoopQuestion: string,
): { prompt: string; schema: Record<string, unknown>; allowedVisuals: DuelVisualType[] } {
  const directives = normalizeDuelDirectives(cmp.directives)
  const a = cmp.companyA
  const b = cmp.companyB
  const nameA = bereinigeFirmenname(a.companyName)
  const nameB = bereinigeFirmenname(b.companyName)
  const fokusA = waehleBranchenFokus({
    sektor: a.sector || b.sector,
    branche: a.industry || b.industry,
    beschreibung: `${a.businessModel.summary} ${a.businessModel.segments.map((s) => s.name).join(' ')}`,
  })
  const header = `CHAPTER ${spec.nummer} OF 7: ${spec.titel} (${spec.zielZeit})
TARGET WORD COUNT: Strictly ${spec.zielWoerterMin} to ${spec.zielWoerterMax} spoken English words.`

  switch (spec.id) {
    case 'ch01_reality_check': {
      const p = waehleEinstiegsPerspektive('duel', `${a.ticker}-${b.ticker}`)
      const cleanYears = Number.isInteger(cmp.years) ? String(cmp.years) : cmp.years.toFixed(1).replace(/\.0$/, '')
      return {
        allowedVisuals: ['backtest_10y_overlay', 'return_attribution'],
        prompt: `${header}

OPENING PERSPECTIVE (${p.titel}):
${p.promptAnweisung}

VERIFIED BACKTEST & ATTRIBUTION FACTS:
${factLines(cmp, ['a.years', 'a.end_usd', 'a.total_return', 'a.cagr_10y', 'a.attr_', 'a.max_dd', 'b.end_usd', 'b.total_return', 'b.cagr_10y', 'b.attr_', 'b.max_dd', 'cmp.'])}

INSTRUCTIONS:
- 3-BEAT SPLIT-SCREEN COLD OPEN (00:00–00:35, strictly ${spec.zielWoerterMin}–${spec.zielWoerterMax} words total, ZERO sequential intro of Company A then Company B):
  * Beat A (0–12s): Hit the direct head-to-head conflict and current catalyst (${fokusA.hookKonfliktBeispiel}) with ONE decisive side-by-side metric clash. Never say "Imagine investing $10,000 into..." or introduce the two companies one by one.
  * Beat B (12–24s): Compress the ${cleanYears}-year $10,000 clash, earnings-vs-multiple attribution, and worst drawdowns to 1 punchy sentence citing AT MOST 1–2 anchor numbers per visual beat.
  * Beat C (24–35s): End with EXACTLY ONE sharp open comparison question teasing the Valuation & 5-Year Return Corridor verdict in Chapters 6–7 (ending with "?").
- Never write unnecessary ".0" decimals on whole years or whole numbers (write "10 years", never "10.0 years").
- Proofread every sentence for clean, typo-free spoken English flow — especially the closing question.
- Visual beats (4–5 tight chronological beats alternating "backtest_10y_overlay" and "return_attribution"; focusTargets: "overview", "ticker_a", "ticker_b", "spy_benchmark", "attribution", "drawdown", "open_loop"): ${p.visualFokusHinweis}`,
        schema: {
          type: 'object',
          properties: {
            scriptText: { type: 'string' },
            openLoopQuestion: { type: 'string' },
            faktIds: { type: 'array', items: { type: 'string' } },
            beats: { type: 'array', items: BEAT_SCHEMA },
          },
          required: ['scriptText', 'openLoopQuestion', 'faktIds', 'beats'],
        },
      }
    }

    case 'ch02_business_model': {
      const kpiA = formatSecKpiPromptBlockEn(a.verifiedSecKpis, { maxSegments: 4, maxKpis: 4 })
      const kpiB = formatSecKpiPromptBlockEn(b.verifiedSecKpis, { maxSegments: 4, maxKpis: 4 })
      const secKpiSection = kpiA || kpiB
        ? `\n\n${kpiA ? `[${a.ticker}] ${kpiA}` : ''}${kpiA && kpiB ? '\n\n' : ''}${kpiB ? `[${b.ticker}] ${kpiB}` : ''}`
        : ''
      return {
        allowedVisuals: ['segment_donuts_split', 'filing_insight_footer'],
        prompt: `${header}
OPEN LOOP TO KEEP ALIVE: ${openLoopQuestion}

BUSINESS MODELS & SEGMENTS:
- ${a.ticker} (${a.businessModel.revenueModelTag}): ${a.businessModel.summary}
  Segments: ${JSON.stringify(a.businessModel.segments)}
  Verified Filing Insight: ${a.businessModel.filingInsight.headline} — ${a.businessModel.filingInsight.detail} [Source: ${a.businessModel.filingInsight.sourceLabel} | Quote: "${a.businessModel.filingInsight.evidenceQuote}"]${a.currentCatalyst ? `\n  What Is Happening Right Now (${a.currentCatalyst.sourceLabel}): ${a.currentCatalyst.headline} | Positive upside: ${a.currentCatalyst.positiveImpact} | Negative downside: ${a.currentCatalyst.negativeImpact}` : ''}
- ${b.ticker} (${b.businessModel.revenueModelTag}): ${b.businessModel.summary}
  Segments: ${JSON.stringify(b.businessModel.segments)}
  Verified Filing Insight: ${b.businessModel.filingInsight.headline} — ${b.businessModel.filingInsight.detail} [Source: ${b.businessModel.filingInsight.sourceLabel} | Quote: "${b.businessModel.filingInsight.evidenceQuote}"]${b.currentCatalyst ? `\n  What Is Happening Right Now (${b.currentCatalyst.sourceLabel}): ${b.currentCatalyst.headline} | Positive upside: ${b.currentCatalyst.positiveImpact} | Negative downside: ${b.currentCatalyst.negativeImpact}` : ''}${secKpiSection}

FACT SHEET:
${factLines(cmp, ['a.seg.', 'b.seg.'])}

INSTRUCTIONS:
- CHART-VS.-VOICE RULE (NO dry segment/country checklists!): Focus strictly on 3 things for each rival tailored to ${fokusA.label}: (1) where the money comes from, (2) how predictable/resilient it is, and (3) the decisive sector growth engine (${fokusA.kernHebel}).
- Pick AT MOST 1–2 anchor segment figures per company (the chart shows all slices on screen), immediately paired with their shareholder "So What?" and verified Filing Insight. Write quarter references cleanly as "Q1 2026" (NEVER "Q1/2026").
- End with ONE crisp contrast bridge question into Competitive Moat.
- Visual beats (6–8 chronological beats alternating "segment_donuts_split" and "filing_insight_footer"; focusTargets: "shared_flow", "ticker_a_seg_0", "ticker_a_seg_1", "filing_a", "tradeoff_a", "ticker_b_seg_0", "ticker_b_seg_1", "filing_b", "bridge_question").`,
        schema: {
          type: 'object',
          properties: {
            scriptText: { type: 'string' },
            faktIds: { type: 'array', items: { type: 'string' } },
            beats: { type: 'array', items: BEAT_SCHEMA },
          },
          required: ['scriptText', 'faktIds', 'beats'],
        },
      }
    }

    case 'ch03_moat_edge': {
      const aboUebergang = waehleMidrollAboUebergang({
        modus: 'duel',
        seedKey: `${a.ticker}-${b.ticker}`,
        companyName: a.companyName,
        rivalName: b.companyName,
      })
      const moatKpiA = formatSecKpiPromptBlockEn(a.verifiedSecKpis, { maxSegments: 3, maxKpis: 4 })
      const moatKpiB = formatSecKpiPromptBlockEn(b.verifiedSecKpis, { maxSegments: 3, maxKpis: 4 })
      const moatKpiSection = moatKpiA || moatKpiB
        ? `\n\n${moatKpiA ? `[${a.ticker}] ${moatKpiA}` : ''}${moatKpiA && moatKpiB ? '\n\n' : ''}${moatKpiB ? `[${b.ticker}] ${moatKpiB}` : ''}`
        : ''
      return {
        allowedVisuals: ['moat_comparison_cards'],
        prompt: `${header}

MOAT DATA:
- Competitive Overlap vs. Differentiation: ${cmp.competitiveOverlapNote}
- ${a.ticker} (${a.moat.verdict} Moat, ${a.moat.averageScore}/10): ${JSON.stringify(a.moat.pillars)} | Edge: ${a.moat.edgeSummary} | Quote (${a.moat.sourceLabel}): "${a.moat.evidenceQuote}"
- ${b.ticker} (${b.moat.verdict} Moat, ${b.moat.averageScore}/10): ${JSON.stringify(b.moat.pillars)} | Edge: ${b.moat.edgeSummary} | Quote (${b.moat.sourceLabel}): "${b.moat.evidenceQuote}"${moatKpiSection}

FACT SHEET:
${factLines(cmp, ['a.moat.', 'b.moat.'])}

INSTRUCTIONS:
- NO-SPOILER SUSPENSE ARC (MANDATORY):
  - Opening: DO NOT state the overall average moat scores (${a.moat.averageScore}/10 vs. ${b.moat.averageScore}/10) or declare the winner upfront. Frame the competitive overlap and 4-pillar test, noting the final tally comes at the end.
  - Rounds 1 → 4: Walk through Pricing Power, Barriers to Replication, Switching Costs, and Market Control, grounding depth in ${fokusA.label} realities (${fokusA.kernHebel}). EDITORIAL WEIGHTING: Invest the most words in each rival's SINGLE strongest defense line and SINGLE most vulnerable chink (regulatory scrutiny, antitrust, cyclicality, patent cliff, or substitution risk); keep unremarkable rounds crisp (1–2 sentences). Do NOT repeat Chapter 2 business mechanics.
  - Final Reveal (end of chapter): ONLY at the end, unveil the overall moat scores (${a.moat.averageScore}/10 vs. ${b.moat.averageScore}/10) and moat winner, then close seamlessly with the mid-roll bridge below.
- ${aboUebergang.promptAnweisung}
${directives.excludeGrossMargin ? '- Gross Margin is intentionally excluded from the Moat evaluation and Scorecard — do NOT mention Gross Margin.\n' : ''}- Visual beats (7–9 chronological beats using "moat_comparison_cards" with distinct focusTargets: "intro", "pricing_power", "barriers_to_replication", "switching_costs", "market_control", "overlap", "quotes", "final_score").`,
        schema: {
          type: 'object',
          properties: {
            scriptText: { type: 'string' },
            faktIds: { type: 'array', items: { type: 'string' } },
            beats: { type: 'array', items: BEAT_SCHEMA },
          },
          required: ['scriptText', 'faktIds', 'beats'],
        },
      }
    }

    case 'ch04_growth_profitability': {
      return {
        allowedVisuals: ['growth_cagr_parallel', 'margins_fcf_parallel', 'forensic_quality_check'],
        prompt: `${header}

GROWTH, MARGINS & FORENSIC QUALITY FACTS:
${factLines(
  cmp,
  directives.excludeGrossMargin
    ? [
        'a.rev_cagr',
        'a.eps_cagr',
        'a.consensus_growth',
        'a.op_margin',
        'a.net_margin',
        'a.fcf_',
        'a.capex_',
        'a.sbc_',
        'a.share_cagr',
        'b.rev_cagr',
        'b.eps_cagr',
        'b.consensus_growth',
        'b.op_margin',
        'b.net_margin',
        'b.fcf_',
        'b.capex_',
        'b.sbc_',
        'b.share_cagr',
      ]
    : [
        'a.rev_cagr',
        'a.eps_cagr',
        'a.consensus_growth',
        'a.gross_margin',
        'a.op_margin',
        'a.net_margin',
        'a.fcf_',
        'a.capex_',
        'a.sbc_',
        'a.share_cagr',
        'b.rev_cagr',
        'b.eps_cagr',
        'b.consensus_growth',
        'b.gross_margin',
        'b.op_margin',
        'b.net_margin',
        'b.fcf_',
        'b.capex_',
        'b.sbc_',
        'b.share_cagr',
      ],
)}

ANOMALY CONTEXT:
- ${a.ticker}: ${a.growthProfitability.oneTimeAnomalyNote ?? 'Check CapEx intensity and SBC vs share count trends.'} ${a.growthProfitability.anomalyEvidenceQuote ? `Quote: "${a.growthProfitability.anomalyEvidenceQuote}"` : ''}
- ${b.ticker}: ${b.growthProfitability.oneTimeAnomalyNote ?? 'Check CapEx intensity and SBC vs share count trends.'} ${b.growthProfitability.anomalyEvidenceQuote ? `Quote: "${b.growthProfitability.anomalyEvidenceQuote}"` : ''}

INSTRUCTIONS:
- CHART-VS.-VOICE RULE: NEVER read every margin and CAGR line sequentially! State AT MOST 1–2 anchor numbers per chart per company and immediately explain whether accounting earnings arrive as real free cash flow for shareholders (CapEx surge, FCF conversion, real SBC dilution).
- ${
  directives.excludeGrossMargin
    ? 'Focus on the decisive Revenue/EPS growth gap, Operating/Net Margin contrast, and Free Cash Flow Conversion. DO NOT mention, compare, or reference Gross Margin.'
    : 'Focus on the decisive Revenue/EPS growth gap, Operating Margin contrast, and Free Cash Flow Conversion.'
}
- Explain any major cash-flow quirk or CapEx/SBC trade-off ONCE cleanly here so Chapter 5 never repeats it.
- End with a contrast bridge into Capital Efficiency & Balance Sheet.
- Visual beats (6–8 chronological beats rotating across "growth_cagr_parallel", "margins_fcf_parallel", "forensic_quality_check"; focusTargets: "rev_eps_cagr", "margins", "fcf_conversion", "capex_sbc", "anomaly").`,
        schema: {
          type: 'object',
          properties: {
            scriptText: { type: 'string' },
            faktIds: { type: 'array', items: { type: 'string' } },
            beats: { type: 'array', items: BEAT_SCHEMA },
          },
          required: ['scriptText', 'faktIds', 'beats'],
        },
      }
    }

    case 'ch05_capital_balance': {
      return {
        allowedVisuals: ['roic_wacc_panels', 'balance_capital_split'],
        prompt: `${header}

CAPITAL EFFICIENCY & BALANCE SHEET FACTS:
${factLines(cmp, [
  'a.roic',
  'a.wacc',
  'a.value_spread',
  'a.total_debt',
  'a.cash',
  'a.net_debt',
  'a.interest_coverage',
  'a.buybacks',
  'a.dividends_paid',
  'a.div_yield',
  'a.capex_ttm',
  'a.share_cagr',
  'b.roic',
  'b.wacc',
  'b.value_spread',
  'b.total_debt',
  'b.cash',
  'b.net_debt',
  'b.interest_coverage',
  'b.buybacks',
  'b.dividends_paid',
  'b.div_yield',
  'b.capex_ttm',
  'b.share_cagr',
])}
- ${a.ticker} Allocation Note: ${a.capitalBalance.capitalAllocationSummary}
- ${b.ticker} Allocation Note: ${b.capitalBalance.capitalAllocationSummary}

INSTRUCTIONS:
- Keep this chapter tight (${spec.zielWoerterMin}–${spec.zielWoerterMax} words) with ZERO repetition of Chapter 4 Cash Machine arguments.
- Focus on ROIC vs. WACC (Value Spread) with 1–2 anchor numbers per company + immediate "So What?". Keep benign/fortress balance sheets to 1–2 crisp sentences; spend real analytical weight on whether buybacks/dividends genuinely reward owners vs. merely offsetting SBC dilution.
- End with a contrast bridge into Valuation & 5-Year Returns.
- Visual beats (5–7 chronological beats alternating "roic_wacc_panels" and "balance_capital_split"; focusTargets: "roic_a", "roic_b", "value_spread", "leverage", "allocation").`,
        schema: {
          type: 'object',
          properties: {
            scriptText: { type: 'string' },
            faktIds: { type: 'array', items: { type: 'string' } },
            beats: { type: 'array', items: BEAT_SCHEMA },
          },
          required: ['scriptText', 'faktIds', 'beats'],
        },
      }
    }

    case 'ch06_valuation_corridor': {
      return {
        allowedVisuals: ['valuation_corridor_stacked', 'implied_cagr_5y'],
        prompt: `${header}

VALUATION & IMPLIED 5Y CAGR FACTS:
${factLines(cmp, [
  'a.fwd_pe',
  'a.ev_ebitda',
  'a.implied_',
  'b.fwd_pe',
  'b.ev_ebitda',
  'b.implied_',
])}

INSTRUCTIONS:
- Focus on the 2–3 most meaningful multiples for ${fokusA.label} (${fokusA.bewertungsMultiples}).
- CHART-VS.-VOICE RULE: State AT MOST 1–2 anchor numbers per chart per company (current vs. own 10Y median) — NEVER recite every historical multiple mechanically. Immediately interrogate whether each rival's 10Y median was distorted by a boom/low-rate era or reflects genuine growth deceleration.
- Core question to answer explicitly for BOTH rivals: **What must happen operationally for each rival's current share price to work?** Then walk through the deterministic Implied 5Y CAGR ranges (Base vs. Bull exit assumptions).
- End with a sharp contrast bridge into the Dual Scorecard & Final Verdict.
- Visual beats (7–9 chronological beats alternating "valuation_corridor_stacked" and "implied_cagr_5y"; focusTargets: "forward_pe", "ev_ebitda", "implied_a", "implied_b", "spread").`,
        schema: {
          type: 'object',
          properties: {
            scriptText: { type: 'string' },
            faktIds: { type: 'array', items: { type: 'string' } },
            beats: { type: 'array', items: BEAT_SCHEMA },
          },
          required: ['scriptText', 'faktIds', 'beats'],
        },
      }
    }

    case 'ch07_scorecard_verdict': {
      const disc = waehleVariiertenDuelDisclaimerHinweis(nameA, a.ticker, a.owned, nameB, b.ticker, b.owned)
      return {
        allowedVisuals: ['dual_scorecard_table', 'investor_fit_guardrails'],
        prompt: `${header}

100-POINT SCORECARD & VERDICT FACTS:
${factLines(cmp, ['a.scorecard.', 'b.scorecard.', 'cmp.scorecard_delta'])}
WINNER BY POINTS: ${cmp.winnerTicker}

INVESTOR FIT & GUARDRAILS:
- Choose ${a.ticker} if: ${a.guardrail.chooseIf} | Thesis Holds: ${a.guardrail.thesisHoldsIf} | Exit Trigger: ${a.guardrail.exitTriggerIf}${a.currentCatalyst ? ` | Current Risk/Catalyst: ${a.currentCatalyst.headline} (Upside: ${a.currentCatalyst.positiveImpact} / Downside: ${a.currentCatalyst.negativeImpact})` : ''}
- Choose ${b.ticker} if: ${b.guardrail.chooseIf} | Thesis Holds: ${b.guardrail.thesisHoldsIf} | Exit Trigger: ${b.guardrail.exitTriggerIf}${b.currentCatalyst ? ` | Current Risk/Catalyst: ${b.currentCatalyst.headline} (Upside: ${b.currentCatalyst.positiveImpact} / Downside: ${b.currentCatalyst.negativeImpact})` : ''}

OWNERSHIP & DISCLAIMER RULE:
${disc}

INSTRUCTIONS:
- Present the 100-point scorecard comparison concisely (NO mechanical row-by-row table reading — spotlight where the duel is actually won or lost!).
- Unpack each rival's #1 risk in plain everyday English: cause -> positive upside if managed vs. negative downside if it hits shareholders.
- ZERO cross-chapter repetition: briefly reference core risks already unpacked earlier instead of re-explaining them from scratch.
- Deliver an honest, contradiction-free verdict ("Choose ${a.ticker} if... vs. Choose ${b.ticker} if..."): if conservative modeling leaves little margin of safety for either stock, state that openly! Give one measurable Thesis Guardrail and Exit Trigger per stock, and close naturally with the varied ownership disclosure.
${directives.excludeGrossMargin ? '- Gross Margin is intentionally excluded from the Moat evaluation and Scorecard — do NOT mention Gross Margin.\n' : ''}- Visual beats (7–9 chronological beats transitioning from "dual_scorecard_table" to "investor_fit_guardrails"; focusTargets: "categories", "total_score", "choose_a", "choose_b", "guardrails").`,
        schema: {
          type: 'object',
          properties: {
            scriptText: { type: 'string' },
            faktIds: { type: 'array', items: { type: 'string' } },
            beats: { type: 'array', items: BEAT_SCHEMA },
          },
          required: ['scriptText', 'faktIds', 'beats'],
        },
      }
    }
  }
}

function normalizeBeats(
  rawBeats: DuelVisualBeat[],
  allowed: DuelVisualType[],
  scriptText: string,
  chapterId: DuelKapitelId,
): DuelVisualBeat[] {
  const low = scriptText.toLowerCase()
  const out: DuelVisualBeat[] = []
  for (let i = 0; i < rawBeats.length; i++) {
    const b = rawBeats[i]!
    const visualType = allowed.includes(b.visualType) ? b.visualType : allowed[i % allowed.length]!
    let focusTarget = b.focusTarget ?? 'overview'
    const prev = out[out.length - 1]
    if (prev && prev.visualType === visualType && (prev.focusTarget ?? '') === focusTarget) {
      focusTarget = `${focusTarget}_${i + 1}`
    }
    const phrase = b.anchorPhrase?.trim() ?? ''
    if (!phrase || !low.includes(phrase.toLowerCase())) continue
    out.push({
      id: b.id || `${chapterId}_b${out.length + 1}`,
      anchorPhrase: phrase,
      visualType,
      focusTarget,
      highlightBadge: b.highlightBadge ?? null,
      dimOthers: Boolean(b.dimOthers),
    })
  }
  if (!out.length) {
    const firstWords = scriptText.split(/\s+/).slice(0, 4).join(' ')
    out.push({
      id: `${chapterId}_b1`,
      anchorPhrase: firstWords || 'Overview',
      visualType: allowed[0]!,
      focusTarget: 'overview',
    })
  }
  return out
}

export async function generiereDuelEinzelKapitel(opts: {
  comparison: DuelComparisonData
  chapterId: DuelKapitelId
  openLoopQuestion?: string
  customAngle?: string
  previousChapterEnding?: string
}): Promise<{ chapter: DuelChapterPlan; openLoopQuestion?: string }> {
  const spec = DUEL_KAPITEL_SPECS.find((s) => s.id === opts.chapterId)
  if (!spec) throw new Error(`Unbekanntes Duel-Kapitel: ${opts.chapterId}`)

  const cmp = opts.comparison
  let openLoop =
    opts.openLoopQuestion?.trim() ||
    `Which business actually converts its past dominance into higher 5-year forward returns from today's multiple?`

  const sharedContextPrefix = buildDuelSharedPrefix(cmp, opts.customAngle)
  const built = buildDuelChapterPrompt(spec, cmp, openLoop)
  const extraParts: string[] = []
  let hookVariant: 'A' | 'B' | 'C' | undefined
  if (spec.id === 'ch01_reality_check') {
    try {
      const history = await leseVideoHistory(DUEL_VIDEO_HISTORY_PATH)
      hookVariant = waehleRotierendenHookTyp(history, `${cmp.companyA.ticker}-${cmp.companyB.ticker}`)
      const meta = HOOK_VARIANT_META[hookVariant]
      extraParts.push(`ROTATING HOOK TYPE (${meta.id} — ${meta.name}): ${meta.scriptInstruction}`)
    } catch {
      /* Read-only FS / History optional */
    }
  }
  if (opts.previousChapterEnding?.trim()) {
    extraParts.push(
      `PREVIOUS CHAPTER CLOSING LINE (pick up its contrast bridge smoothly without repeating numbers):\n"${opts.previousChapterEnding.trim()}"`,
    )
  }
  const fullPrompt = extraParts.length ? `${built.prompt}\n\n${extraParts.join('\n\n')}` : built.prompt

  const resp = await rufeGeminiJson<{
    scriptText: string
    openLoopQuestion?: string
    faktIds?: string[]
    beats?: DuelVisualBeat[]
  }>({
    system: DUEL_SYSTEM_PROMPT,
    sharedContextPrefix,
    prompt: fullPrompt,
    rolle: 'deep',
    schema: built.schema,
  })

  if (spec.id === 'ch01_reality_check' && resp.openLoopQuestion?.trim()) {
    openLoop = resp.openLoopQuestion.trim()
  }

  const tickerMap: Record<string, string> = {
    [cmp.companyA.ticker]: bereinigeFirmenname(cmp.companyA.companyName),
    [cmp.companyB.ticker]: bereinigeFirmenname(cmp.companyB.companyName),
  }
  const { displayText, ttsText } = baueDuelTtsUndDisplayText(resp.scriptText, { tickerMap })
  const scriptText = displayText
  const beats = normalizeBeats(resp.beats ?? [], built.allowedVisuals, scriptText, spec.id)

  if (spec.id === 'ch01_reality_check' && hookVariant) {
    try {
      await speichereVideoHistoryEintrag(
        {
          ticker: `${cmp.companyA.ticker}-VS-${cmp.companyB.ticker}`,
          companyName: `${cmp.companyA.companyName} vs ${cmp.companyB.companyName}`,
          hookType: hookVariant,
          accentColor: cmp.companyA.brandColor ?? DUEL_COLOR_A,
          generatedAt: new Date().toISOString(),
        },
        DUEL_VIDEO_HISTORY_PATH,
      )
    } catch {
      /* Vercel read-only FS */
    }
  }

  const chapter: DuelChapterPlan = {
    id: spec.id,
    nummer: spec.nummer,
    titel: spec.titel,
    targetWords: [spec.zielWoerterMin, spec.zielWoerterMax],
    wordCount: zaehleDuelWoerter(scriptText),
    scriptText,
    displayText,
    ttsText,
    textHash: null,
    audioPath: null,
    durationMs: null,
    wordTimings: [],
    beats,
    faktIds: [...new Set(resp.faktIds ?? [])],
  }

  const check = pruefeDuelKapitel(chapter, cmp.facts, cmp.directives)
  chapter.warnings = [...check.errors.map((e) => `[ERR] ${e}`), ...check.warnings]
  return {
    chapter,
    openLoopQuestion: spec.id === 'ch01_reality_check' ? openLoop : undefined,
  }
}

export async function schreibeDuelKapitelPerChatUm(opts: {
  comparison: DuelComparisonData
  chapter: DuelChapterPlan
  instruction: string
  openLoopQuestion?: string
  modelRolle?: 'deep' | 'fast'
}): Promise<DuelChapterPlan> {
  const spec = DUEL_KAPITEL_SPECS.find((s) => s.id === opts.chapter.id)
  if (!spec) throw new Error(`Unbekanntes Duel-Kapitel: ${opts.chapter.id}`)

  const cmp = opts.comparison
  const openLoop =
    opts.openLoopQuestion?.trim() ||
    `Which business actually converts its past dominance into higher 5-year forward returns from today's multiple?`
  const sharedContextPrefix = buildDuelSharedPrefix(cmp)
  const built = buildDuelChapterPrompt(spec, cmp, openLoop)

  const chatPrompt = [
    built.prompt,
    `CURRENT CHAPTER SCRIPT TO REVISE:\n${opts.chapter.scriptText}`,
    `CREATOR REVISION INSTRUCTION (may be in German or English — always output ENGLISH scriptText):\n${opts.instruction.trim()}`,
    `Rewrite this single chapter cleanly to apply the creator's instruction while preserving strict fact grounding, the target word count (${spec.zielWoerterMin}–${spec.zielWoerterMax} words), and chronological VisualBeats matching your revised scriptText.`,
  ]
    .filter(Boolean)
    .join('\n\n')

  const resp = await rufeGeminiJson<{
    scriptText: string
    faktIds?: string[]
    beats?: DuelVisualBeat[]
  }>({
    system: DUEL_SYSTEM_PROMPT,
    sharedContextPrefix,
    prompt: chatPrompt,
    rolle: opts.modelRolle ?? 'deep',
    schema: {
      type: 'object',
      properties: {
        scriptText: { type: 'string' },
        faktIds: { type: 'array', items: { type: 'string' } },
        beats: { type: 'array', items: BEAT_SCHEMA },
      },
      required: ['scriptText', 'faktIds', 'beats'],
    },
  })

  const tickerMap: Record<string, string> = {
    [cmp.companyA.ticker]: bereinigeFirmenname(cmp.companyA.companyName),
    [cmp.companyB.ticker]: bereinigeFirmenname(cmp.companyB.companyName),
  }
  const { displayText, ttsText } = baueDuelTtsUndDisplayText(resp.scriptText, { tickerMap })
  const scriptText = displayText
  const beats = normalizeBeats(resp.beats ?? [], built.allowedVisuals, scriptText, spec.id)

  const revised: DuelChapterPlan = {
    ...opts.chapter,
    wordCount: zaehleDuelWoerter(scriptText),
    scriptText,
    displayText,
    ttsText,
    textHash: null,
    audioPath: null,
    durationMs: null,
    wordTimings: [],
    beats,
    faktIds: [...new Set(resp.faktIds ?? opts.chapter.faktIds)],
  }

  const check = pruefeDuelKapitel(revised, cmp.facts, cmp.directives)
  revised.warnings = [...check.errors.map((e) => `[ERR] ${e}`), ...check.warnings]
  return revised
}

export async function generiereDuelVideoPlan(opts: {
  projectId: string
  comparison: DuelComparisonData
  customAngle?: string
  kanalName?: string
  kanalLogoUrl?: string | null
  backgroundMusicSrc?: string | null
}): Promise<DuelVideoPlan> {
  const cmp = opts.comparison
  const chapters: DuelChapterPlan[] = []
  let openLoopQuestion = `Which business actually converts its past dominance into higher 5-year forward returns from today's multiple?`

  for (const spec of DUEL_KAPITEL_SPECS) {
    const prevText = chapters[chapters.length - 1]?.scriptText
    const prevEnding = prevText ? prevText.split(/(?<=[.!?])\s+/).slice(-1)[0] : undefined
    const res = await generiereDuelEinzelKapitel({
      comparison: cmp,
      chapterId: spec.id,
      openLoopQuestion,
      customAngle: opts.customAngle,
      previousChapterEnding: prevEnding,
    })
    if (res.openLoopQuestion) openLoopQuestion = res.openLoopQuestion
    chapters.push(res.chapter)
  }

  const now = new Date().toISOString()
  const { colorA, colorB } = resolveDuelBrandColors({
    tickerA: cmp.companyA.ticker,
    tickerB: cmp.companyB.ticker,
    companyNameA: cmp.companyA.companyName,
    companyNameB: cmp.companyB.companyName,
    sectorA: cmp.companyA.sector,
    sectorB: cmp.companyB.sector,
    suggestedA: cmp.companyA.brandColor,
    suggestedB: cmp.companyB.brandColor,
  })
  const plan: DuelVideoPlan = {
    schemaVersion: 1,
    mode: 'stock_duel',
    projectId: opts.projectId,
    tickerA: cmp.companyA.ticker,
    tickerB: cmp.companyB.ticker,
    companyAName: cmp.companyA.companyName,
    companyBName: cmp.companyB.companyName,
    colorA: colorA || DUEL_COLOR_A,
    colorB: colorB || DUEL_COLOR_B,
    kanalName: opts.kanalName ?? 'DailyMoat',
    kanalLogoUrl: opts.kanalLogoUrl ?? 'youtube-longform/dailymoat.jpg',
    generatedAt: now,
    updatedAt: now,
    musicEnabled: false,
    musicVolume: 0,
    backgroundMusicSrc: null,
    customAngle: opts.customAngle ?? cmp.directives?.userNotes,
    wiedergabeTempo: DUEL_STANDARD_TEMPO,
    templateVersion: CURRENT_TEMPLATE_VERSIONS.duel,
    hasMidrollCta: true,
    comparison: cmp,
    chapters,
    youtubeChapters: [],
    youtubeMeta: {
      title: `${cmp.companyA.companyName} vs ${cmp.companyB.companyName} Stock: Which One Wins?`,
      titleOptions: [],
      description: '',
      pinnedComment: '',
      tags: sanitiereYoutubeTags([
        `${cmp.companyA.ticker} vs ${cmp.companyB.ticker}`,
        `${bereinigeFirmenname(cmp.companyA.companyName) || cmp.companyA.ticker} vs ${bereinigeFirmenname(cmp.companyB.companyName) || cmp.companyB.ticker}`,
        `${cmp.companyA.ticker} stock`,
        `${cmp.companyB.ticker} stock`,
        'stock comparison',
        'fundamental investing',
      ]),
      privacy: 'private',
    },
  }

  plan.youtubeChapters = computeDuelRemotionYoutubeChapters(plan)
  const titleOptions = buildDuelTitleOptions(plan)
  plan.youtubeMeta.titleOptions = titleOptions
  plan.youtubeMeta.title = titleOptions[0]
  plan.youtubeMeta.pinnedComment = buildDuelPinnedComment(plan)
  plan.youtubeMeta.description = aktualisiereDuelBeschreibung(plan)
  return plan
}
