/**
 * 7-Kapitel-Skript-Generator für die High-End 15-Minuten-Aktienanalyse (GEMINI.md).
 *
 * - Nutzt Gemini Billing-Key (`GEMINI_API_KEY`) direkt per REST (kein `server-only`, CLI- & Server-kompatibel).
 * - Modell: zentral über `MODEL_DEEP` (`gemini-4-carbon`, konfigurierbar via `LONGFORM_GEMINI_SCHREIBEN`).
 * - Das LLM rechnet NIEMALS selbst: Alle Kennzahlen kommen hart berechnet aus `FundamentalsPayload`.
 * - Erzeugt pro Kapitel: Skripttext, synchronisierte Visual-Beats (alle 8–12 s), strukturierte Grafik-Daten
 *   (Value-Flow in Kap. 2, Moat-Begründungen in Kap. 3, Bull/Bear-Punkte in Kap. 7) und den TTS-bereinigten Text.
 */
import {
  baueGeminiThinkingConfig,
  erfasseGeminiPipelineUsage,
  leseGeminiFlexConfig,
  modellUnterstuetztFlex,
  pipelineDeepModelle,
  type GeminiUsageMetadataLike,
} from '@/lib/youtube/gemini-pipeline-config'
import { parseLlmJsonRobust } from '@/lib/youtube/llm-json'
import { baueDeterministischesDeepResearch } from '@/lib/youtube/longform-v2/deep-research'
import { formatSecKpiPromptBlockEn } from '@/lib/portfolio-analyse/sec-company-kpis-summary'
import { baueTtsUndDisplayText, bereinigeDisplayText } from '@/lib/youtube/longform-v2/tts-sanitizer'
import { HOOK_VARIANT_META, loeseMarkenAkzentFarbe } from '@/lib/youtube/longform-v2/video-history'
import { bereinigeAktienklassenImText, bereinigeDoppelteArtikel, bereinigeFirmenname } from '@/lib/youtube/longform/longform-sync'
import {
  CURRENT_TEMPLATE_VERSIONS,
  LONGFORM_STORYTELLING_REGELN,
  formatiereBranchenFokusFuerPrompt,
  waehleBranchenFokus,
  waehleMidrollAboUebergang,
  waehleVariiertenDisclaimerHinweis,
} from '@/lib/youtube/longform/longform-storytelling-regeln'
import {
  KAPITEL_SPECS,
  type BullBearItem,
  type DeepResearchBrief,
  type FundamentalsPayload,
  type HookVariant,
  type KapitelId,
  type KapitelPlan,
  type KapitelSpec,
  type MoatPillarId,
  type ValueFlowStep,
  type VideoPlan,
  type VisualBeat,
  type VisualType,
} from '@/lib/youtube/longform-v2/types'
import { pruefeKapitel, zaehleWoerter } from '@/lib/youtube/longform-v2/validator'

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models'

function geminiModelle(): string[] {
  return pipelineDeepModelle('LONGFORM_GEMINI_SCHREIBEN')
}

async function rufeGeminiJson<T>(opts: {
  system: string
  prompt: string
  schema: Record<string, unknown>
  maxTokens?: number
}): Promise<T> {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || '').trim()
  if (!apiKey) throw new Error('GEMINI_API_KEY fehlt in .env.local (Long-Form benötigt den Billing-Key).')

  const modelle = geminiModelle()
  const flexCfg = leseGeminiFlexConfig()
  const standardTimeoutMs = 80_000
  let letzterFehler = 'Unbekannter Gemini-Fehler'

  for (const modell of modelle) {
    const url = `${GEMINI_BASE}/${encodeURIComponent(modell)}:generateContent?key=${encodeURIComponent(apiKey)}`
    const baseGenConfig: Record<string, unknown> = {
      maxOutputTokens: opts.maxTokens ?? 12_000,
      thinkingConfig: baueGeminiThinkingConfig(modell, 'low'),
      responseMimeType: 'application/json',
      responseSchema: opts.schema,
    }
    const send = (useFlex: boolean, includeThinking: boolean, timeoutMs: number) =>
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: opts.system }] },
          contents: [{ role: 'user', parts: [{ text: opts.prompt }] }],
          generationConfig: includeThinking
            ? baseGenConfig
            : Object.fromEntries(Object.entries(baseGenConfig).filter(([k]) => k !== 'thinkingConfig')),
          ...(useFlex ? { service_tier: 'flex' } : {}),
        }),
        signal: AbortSignal.timeout(timeoutMs),
      })
    try {
      let useFlex = !flexCfg.flexDeaktiviert && modellUnterstuetztFlex(modell)
      let includeThinking = true
      let res: Response
      try {
        res = await send(useFlex, includeThinking, useFlex ? flexCfg.flexTimeoutMs : standardTimeoutMs)
      } catch (e) {
        if (!useFlex) throw e
        useFlex = false
        res = await send(false, includeThinking, standardTimeoutMs)
      }
      if (!res.ok && res.status === 400) {
        const txt400 = await res.text()
        if (/thinking/i.test(txt400)) {
          includeThinking = false
          res = await send(useFlex, false, useFlex ? flexCfg.flexTimeoutMs : standardTimeoutMs)
        } else if (useFlex && /service_tier|flex/i.test(txt400)) {
          useFlex = false
          res = await send(false, includeThinking, standardTimeoutMs)
        } else {
          letzterFehler = `${modell} HTTP 400: ${txt400.slice(0, 260)}`
          throw new Error(letzterFehler)
        }
      }
      if (!res.ok && useFlex && (res.status === 429 || res.status === 503 || res.status === 504)) {
        useFlex = false
        res = await send(false, includeThinking, standardTimeoutMs)
      }
      if (!res.ok) {
        const txt = await res.text()
        letzterFehler = `${modell} HTTP ${res.status}: ${txt.slice(0, 260)}`
        if (res.status === 404 || res.status === 429 || res.status >= 500) continue
        throw new Error(letzterFehler)
      }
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
        schritt: 'V2 Haupt-Skript',
        modell,
        rolle: 'deep',
        usageMetadata: data.usageMetadata,
        serviceTier: useFlex ? 'flex' : 'standard',
      })
      return parseLlmJsonRobust<T>(raw)
    } catch (e) {
      letzterFehler = e instanceof Error ? e.message : String(e)
    }
  }
  throw new Error(`Gemini Skript-Aufruf fehlgeschlagen: ${letzterFehler}`)
}

const SYSTEM_PROMPT = `You are a seasoned, calm, institutional-grade equity analyst explaining a Quality-Compounder stock to a smart friend across a table — writing a tight 10 to 12 minute (1,340–1,560 words) YouTube deep-dive in ENGLISH ONLY.

NON-NEGOTIABLE RULES:
1. ZERO MATH / ZERO HALLUCINATION / STRICT SOURCE GROUNDING: Every single number, percentage, multiple, dollar figure, date, product name, legal event, quote, and score MUST come verbatim from the provided FACT SHEET JSON or DEEP-RESEARCH BRIEF. Never invent a CEO quote, never paraphrase management statements inside quotation marks, never compute new ratios, and never cite external news not in the JSON. If a specific detail lacks a source proof, omit it or state your own analytical observation directly (e.g., "Looking at the margin trend...").
2. VOICE & TONE ("SO WHAT?" OVER TABLE-READING): Direct, calm, matter-of-fact, zero hype, zero marketing fluff, zero filler sentences. State AT MOST 1–2 anchor numbers per chart and immediately explain what each number means for shareholder risk and return. Never explain the same core risk twice across chapters.
3. NO INTRO / NO DOUBLE CONCLUSION / NO BOILERPLATE / ONE EARNED MID-ROLL CTA:
   - Never write "Welcome back", "In today's video", "Let's dive in", "Without further ado", "Game changer", "No-brainer", "Buckle up", "At the end of the day", "Delve", "Testament to", "Imagine investing $10,000", "A $10,000 stake in", "Now let's look at the moat", "Headline cash generation looks impressive on paper", or repeated "So what does this mean for investors?".
   - Include ONE seamless, earned, non-cliché mid-roll Like & Subscribe bridge ONLY at the very end of Chapter 3 (Economic Moat) pivoting into Chapter 4 (The Cash Machine). NEVER mention "like", "subscribe", "comment below", or "notification bell" in any other chapter, and NEVER use clichés like "if you liked this video so far", "please like and subscribe", or "smash that like button".
4. VISUAL PACING & BEAT-DIRECTOR JSON (ANTI-DEAD-AIR 4–6 SECONDS):
   - Structure each chapter's beats spaced roughly every 12–18 spoken words (4 to 6 seconds) so NO chart ever stays static longer than 4–6 seconds.
   - Each beat MUST include:
     * display_text: exact clean slice of scriptText (ZERO [...] audio tags or phonetic helpers)
     * visual_type: matching visual module for this chapter
     * trigger_word: exact verbatim word or short 2–5 word phrase inside display_text where the visual/animation triggers
     * highlight_value (optional): crisp figure/badge (e.g., "-32.4%", "42.5% ROIC")
     * source (optional): filing/call attribution (e.g., "FY25 10-K", "Q3 Earnings Call")
   - SAFE-ZONE TEXT CAPS: Keep any QuoteCard text <= 22 words and any MetricSpotlight label concise (3–5 words + 1 hero number).
   - Never repeat the same visual_type + focusTarget consecutively.

${LONGFORM_STORYTELLING_REGELN}`

const BEAT_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    display_text: { type: 'string' },
    anchorPhrase: { type: 'string' },
    trigger_word: { type: 'string' },
    visual_type: { type: 'string' },
    visualType: { type: 'string' },
    focusTarget: { type: 'string' },
    highlight_value: { type: 'string' },
    highlightBadge: { type: 'string' },
    source: { type: 'string' },
    sourceLabel: { type: 'string' },
    sfx: { type: 'string', enum: ['soft-pop', 'whoosh', 'subtle-tick', 'none'] },
    dimOthers: { type: 'boolean' },
  },
  required: ['id', 'focusTarget'],
}

function factBlock(data: FundamentalsPayload, prefix: string): string {
  const items = Object.values(data.facts).filter((f) => f.id.startsWith(prefix))
  if (!items.length) return '(no facts for this prefix)'
  return items.map((f) => `- ${f.id} | ${f.label}: ${f.text}`).join('\n')
}

function currencySymbol(ccy: string | undefined): string {
  const map: Record<string, string> = {
    USD: '$',
    EUR: '€',
    GBP: '£',
    JPY: '¥',
    CHF: 'CHF ',
    CAD: 'C$',
    AUD: 'A$',
    HKD: 'HK$',
    DKK: 'DKK ',
    SEK: 'SEK ',
    NOK: 'NOK ',
  }
  const code = (ccy || 'USD').toUpperCase()
  return map[code] ?? `${code} `
}

function buildChapterPrompt(
  spec: KapitelSpec,
  data: FundamentalsPayload,
  openLoopQuestion: string,
  owned: boolean | null,
  hookVariant: HookVariant,
  deepResearch: DeepResearchBrief,
): { prompt: string; schema: Record<string, unknown>; allowedVisuals: VisualType[] } {
  const sym = currencySymbol(data.currency)
  const cleanName = bereinigeFirmenname(data.companyName)
  const branchenFokus = waehleBranchenFokus({
    sektor: data.sector,
    branche: data.industry,
    beschreibung: data.businessSummary,
  })
  const header = `COMPANY: ${cleanName} (${data.ticker}) | Currency: ${data.currency || 'USD'} | Sector: ${data.sector || 'N/A'} | Industry: ${data.industry || 'N/A'}
CHAPTER ${spec.nummer} OF 7: ${spec.titel} (${spec.zielZeit})
TARGET WORD COUNT: Strictly ${spec.zielWoerterMin} to ${spec.zielWoerterMax} spoken words.

${formatiereBranchenFokusFuerPrompt(branchenFokus)}`

  switch (spec.id) {
    case 'ch01_reality_check': {
      const yrs = data.chapter1.years
      const hookMeta = HOOK_VARIANT_META[hookVariant]
      return {
        allowedVisuals: ['split_race_10y', 'drawdown_pause', 'metric_spotlight'],
        prompt: `${header}

FACT SHEET (Chapter 1 — all portfolio figures converted to USD for apples-to-apples comparison with the S&P 500):
${factBlock(data, 'ch1.')}
Holding period: ${data.chapter1.startDate} to ${data.chapter1.endDate} (${yrs.toFixed(1)} years).
Drawdown dates: peak ${data.chapter1.maxDrawdown?.peakDate ?? 'N/A'} to trough ${data.chapter1.maxDrawdown?.troughDate ?? 'N/A'}.

ROTATING HOOK TYPE ${hookMeta.id} — ${hookMeta.name} (DIFFERENT FROM PREVIOUS VIDEO):
${hookMeta.scriptInstruction}

INSTRUCTIONS:
- 3-BEAT COLD OPEN (00:00–00:35, ${spec.zielWoerterMin}–${spec.zielWoerterMax} words total, ZERO separate intro):
  * Beat A (0–12s): Confront the current catalyst and sector-specific investment conflict (${branchenFokus.hookKonfliktBeispiel} — real opportunity or value trap?) with ONE hard deterministic metric. Strictly NEVER use "Imagine investing $10,000", "A $10,000 stake in...", or "Welcome back".
  * Beat B (12–24s): Compress the ${yrs.toFixed(1)}-year $10,000 lookback to 1 punchy sentence citing AT MOST 1–2 anchor numbers per beat (ch1.stock_end / ch1.stock_cagr, ch1.spy_end if contrasting vs. S&P 500, and ch1.drawdown_pct if relevant).
  * Beat C (24–35s): End with ONE sharp open valuation question teasing the Fair-Value Corridor & Buy Zone check in Chapters 6–7.
- PEAK-BEFORE-TROUGH RULE: Whenever stating the trough portfolio dollar value (ch1.drawdown_usd), ALWAYS state the reached peak value (ch1.drawdown_peak_usd) FIRST before describing the drop.
- Insert ONE subtle [pause] right before the closing open valuation question (and make sure the very last sentence of scriptText IS that question ending with "?").
- Visual beats (3 to 4 tight beats across "metric_spotlight", "drawdown_pause", and "split_race_10y" using focusTargets from: "start", "growth", "max_drawdown", "spy_compare", "cagr_badge", "open_loop"):
  ${hookMeta.remotionBehavior}`,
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
      const enr = data.enrichment
      const moatBiz = enr?.moatKiNotes?.businessModel ? `\nAPP MOAT BUSINESS MODEL NOTE (translate meaning into crisp English):\n${enr.moatKiNotes.businessModel}` : ''
      const ecText = enr?.earningsCallHighlights?.length
        ? `\nRECENT EARNINGS CALL GROWTH CONTEXT (translate meaning, never quote German, never invent extra numbers):\n${enr.earningsCallHighlights.map((e) => `- ${e.quarter}: ${e.summary}`).join('\n')}`
        : ''
      const secKpiTxt = formatSecKpiPromptBlockEn(enr?.secCompanyKpis, { maxSegments: 5, maxKpis: 4 })
      const secKpiBlock = secKpiTxt ? `\n\n${secKpiTxt}` : ''
      return {
        allowedVisuals: ['value_flow_diagram', 'stacked_segments_geo'],
        prompt: `${header}
OPEN LOOP TO KEEP ALIVE (do not answer yet): ${openLoopQuestion}

BUSINESS DESCRIPTION:
${data.businessSummary || '(Use sector/industry and segment data only)'}${moatBiz}${ecText}${secKpiBlock}

SEGMENTS DATA:
${JSON.stringify(data.chapter2.segments)}
GEOGRAPHIES DATA:
${JSON.stringify(data.chapter2.geographies)}
MARGINS: Gross ${data.chapter2.grossMarginPct ?? 'N/A'}%, Operating ${data.chapter2.operatingMarginPct ?? 'N/A'}%, Net ${data.chapter2.netMarginPct ?? 'N/A'}%.

FACT SHEET (Chapter 2):
${factBlock(data, 'ch2.')}
${factBlock(data, 'ch4.op_margin_ttm')}
${factBlock(data, 'ch4.net_margin_ttm')}

INSTRUCTIONS:
- Explain vividly, in plain everyday English (zero corporate buzzwords, zero dry segment or country checklists), the VALUE-CREATION ENGINE tailored to ${branchenFokus.label}: (1) which segment drives traffic/stability, (2) which segment creates the real margin, and (3) this sector's decisive growth engine (${branchenFokus.kernHebel}). Never attach share-class suffixes like 'C' or 'B' to ${cleanName}.
- GEOGRAPHY RULE: Geography is shown silently as a compact corner badge on screen. Mention geography in AT MOST 1 crisp sentence — ONLY if there is a major concentration risk or standout opportunity. NEVER read out a list of regions/countries.
- CHART-VS.-VOICE RULE: Cite AT MOST 1 to 2 anchor share percentages, immediately paired with a crisp shareholder implication sentence.
- Also return valueFlow: exactly 3 crisp nodes for an animated value-creation flow diagram:
  - stage "customer" (short 2–4 word title e.g. "Customer Demand" + concise trigger subtitle, zero repeated phrase)
  - stage "engine" (title: "${cleanName}", subtitle: core value engine)
  - stage "profit" (the margin/cash output, e.g. operating/net margin from facts)
- Visual beats (6 to 8 beats, chronological, alternating focus):
  - Start with "value_flow_diagram" focusing sequentially on "customer", "engine", "profit".
  - Transition to "stacked_segments_geo" focusing on "segments_core" and "segments_growth" (with dimOthers: true when highlighting a specific slice).`,
        schema: {
          type: 'object',
          properties: {
            scriptText: { type: 'string' },
            valueFlow: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  stage: { type: 'string', enum: ['customer', 'engine', 'profit'] },
                  title: { type: 'string' },
                  subtitle: { type: 'string' },
                  metric: { type: 'string' },
                },
                required: ['stage', 'title', 'subtitle'],
              },
            },
            faktIds: { type: 'array', items: { type: 'string' } },
            beats: { type: 'array', items: BEAT_SCHEMA },
          },
          required: ['scriptText', 'valueFlow', 'faktIds', 'beats'],
        },
      }
    }

    case 'ch03_economic_moat': {
      const enr = data.enrichment
      const moatHints = enr?.moatKiNotes?.pillarReasons
        ? `\nAPP MOAT-CHECK QUALITATIVE NOTES (translate into sharp English, keep hard-computed scores below):\n${JSON.stringify(enr.moatKiNotes.pillarReasons)}`
        : ''
      const peerHints = enr?.peers?.length
        ? `\nKEY COMPETITORS / PEERS:\n${enr.peers.map((p) => `- ${p.name} (${p.ticker})`).join('\n')}`
        : ''
      const secHints = enr?.secRiskHighlights?.length
        ? `\nREAL 10-K / SEC FILING CONSTRAINTS:\n${enr.secRiskHighlights.map((s) => `- ${s.filing}: ${s.summary}`).join('\n')}`
        : ''
      const moatSecKpi = formatSecKpiPromptBlockEn(enr?.secCompanyKpis, { maxSegments: 4, maxKpis: 5 })
      const moatSecKpiBlock = moatSecKpi ? `\n${moatSecKpi}\n` : ''
      const hasVerifiedQuote = Boolean(deepResearch.verifiedQuote?.quote?.trim() && deepResearch.verifiedQuote?.source?.trim())
      const allowedMoatVisuals: VisualType[] = hasVerifiedQuote
        ? ['moat_radar_pillars', 'quote_card', 'bear_vs_bull_split']
        : ['moat_radar_pillars', 'bear_vs_bull_split']
      const interruptInstruction = hasVerifiedQuote
        ? `REQUIRED PATTERN INTERRUPT #1: Include ONE "quote_card" beat referencing ONLY this exact verified quote (Source: ${deepResearch.verifiedQuote!.source}): "${deepResearch.verifiedQuote!.quote}".`
        : `REQUIRED PATTERN INTERRUPT #1: No verbatim quote is available in sources — DO NOT fabricate a quote! Instead, include ONE "bear_vs_bull_split" beat contrasting the strongest defense line against the biggest attack point.`
      const aboUebergang = waehleMidrollAboUebergang({
        modus: 'longform',
        seedKey: data.ticker,
        companyName: cleanName,
        moatVerdict: data.chapter3.verdict,
      })
      return {
        allowedVisuals: allowedMoatVisuals,
        prompt: `${header}
OPEN LOOP: ${openLoopQuestion}

HARD-COMPUTED 4-PILLAR MOAT SCORES (use these exact scores, DO NOT alter them):
${JSON.stringify(data.chapter3)}

VERIFIED DEEP-RESEARCH BRIEF (SOURCE-GROUNDED — ZERO FABRICATION):
- Strongest real-world moat mechanism: ${deepResearch.realWorldMoat.mechanism} [Source: ${deepResearch.realWorldMoat.source}]
- Sharpest vulnerability: ${deepResearch.realWorldMoat.vulnerability} [Source: ${deepResearch.realWorldMoat.source}]

BUSINESS SUMMARY:
${data.businessSummary.slice(0, 1400)}${moatHints}${peerHints}${secHints}${moatSecKpiBlock}

FACT SHEET (Chapter 3):
${factBlock(data, 'ch3.')}

INSTRUCTIONS:
- DO NOT spend equal time checking off all 4 scorecard pillars! Put the spotlight on (a) the SINGLE strongest real-world defense mechanism (concrete operational lock-in, contract/licensing structure, or why switching genuinely hurts) and (b) the SINGLE most vulnerable attack point (${data.chapter3.weakestPillarId} — regulation, AI/tech disruption, competition, patent cliff, or cycle).
- ${interruptInstruction}
- End with a direct Moat Verdict: "${data.chapter3.verdict} Moat" (${data.chapter3.averageScore}/10).
- ${aboUebergang.promptAnweisung}
- Return pillarDetails: for each of the 4 pillar IDs, a concise 1-line on-screen reason (<= 75 chars) and for the weakest pillar a weaknessNote (<= 75 chars).
- Visual beats (7 to 9 beats): mix "moat_radar_pillars" (focusTargets: "overview", "pricing_power", "barriers_to_replication", "switching_costs", "market_control", "weakest_callout", "verdict") with the required pattern-interrupt beat (${hasVerifiedQuote ? '"quote_card"' : '"bear_vs_bull_split"'}) including sourceLabel.`,
        schema: {
          type: 'object',
          properties: {
            scriptText: { type: 'string' },
            pillarDetails: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string', enum: ['pricing_power', 'barriers_to_replication', 'switching_costs', 'market_control'] },
                  reason: { type: 'string' },
                  weaknessNote: { type: 'string' },
                },
                required: ['id', 'reason'],
              },
            },
            faktIds: { type: 'array', items: { type: 'string' } },
            beats: { type: 'array', items: BEAT_SCHEMA },
          },
          required: ['scriptText', 'pillarDetails', 'faktIds', 'beats'],
        },
      }
    }

    case 'ch04_cash_machine': {
      const heavyCapex = (data.chapter4.capexPctOfRevenue ?? 0) >= 10
      const fcfGap = data.chapter4.fcfConversionNetIncomePct != null && data.chapter4.fcfConversionNetIncomePct < 85
      const editorialCue = heavyCapex || fcfGap
        ? `DYNAMIC EDITORIAL FOCUS: Capital intensity (${data.chapter4.capexPctOfRevenue ?? 'N/A'}% of revenue) or FCF conversion (${data.chapter4.fcfConversionNetIncomePct ?? 'N/A'}%) is a central debate for ${cleanName} — keep routine revenue summary tight and spend deeper analytical trade-off words on cash conversion vs. CapEx demands.`
        : `DYNAMIC EDITORIAL FOCUS: Cash conversion is healthy — keep routine margin/top-line recital concise and focus deeper on sustainability of value spread (ROIC vs. WACC) and margin durability.`
      const spot = deepResearch.metricSpotlight
      const ch4SecKpi = formatSecKpiPromptBlockEn(data.enrichment?.secCompanyKpis, { maxSegments: 5, maxKpis: 4 })
      const ch4SecKpiBlock = ch4SecKpi ? `\n${ch4SecKpi}\n` : ''
      return {
        allowedVisuals: ['combo_rev_fcf', 'dual_margin_lines', 'roic_wacc_spread', 'metric_spotlight'],
        prompt: `${header}
OPEN LOOP: ${openLoopQuestion}

${editorialCue}${ch4SecKpiBlock}

KEY METRIC SPOTLIGHT FOR THIS CHAPTER (5–8s fullscreen interrupt):
${spot ? `- ${spot.label}: ${spot.primaryValue} (${spot.secondaryValue ?? ''}) — ${spot.caption} [Source: ${spot.source ?? 'SEC EDGAR 10-K / TTM'}]` : '- Focus on real owner cash flow vs. reported earnings.'}

FUNDAMENTAL QUALITY DATA:
${JSON.stringify({
  revenueTtmUsdM: data.chapter4.revenueTtmUsdM,
  revenueCagr10yPct: data.chapter4.revenueCagr10yPct,
  fcfTtmUsdM: data.chapter4.fcfTtmUsdM,
  fcfCagr10yPct: data.chapter4.fcfCagr10yPct,
  fcfConversionNetIncomePct: data.chapter4.fcfConversionNetIncomePct,
  fcfMarginTtmPct: data.chapter4.fcfMarginTtmPct,
  operatingMarginTtmPct: data.chapter4.operatingMarginTtmPct,
  netMarginTtmPct: data.chapter4.netMarginTtmPct,
  roicTtmPct: data.chapter4.roicTtmPct,
  waccPct: data.chapter4.waccPct,
  valueSpreadPp: data.chapter4.valueSpreadPp,
  capexTtmUsdM: data.chapter4.capexTtmUsdM,
  capexPctOfRevenue: data.chapter4.capexPctOfRevenue,
  estimates: data.chapter4.seriesRevFcf.filter((p) => p.isEstimate),
})}

FACT SHEET (Chapter 4):
${factBlock(data, 'ch4.')}

INSTRUCTIONS:
- CHART-VS.-VOICE RULE: DO NOT read out individual year-by-year numbers or every line on the chart! State AT MOST 1 to 2 anchor numbers per chart and immediately explain whether accounting earnings arrive as real free cash flow for shareholders across 3 crisp blocks:
  - Growth & Cash Conversion: key revenue/FCF anchor trend + FCF conversion (is profit turning into cash?). VisualType: "combo_rev_fcf" (focusTargets: "revenue_bars", "fcf_line", "conversion_badge", "estimates_dashed").
  - Profitability: anchor operating/net margin direction vs. industry reality. VisualType: "dual_margin_lines" (focusTargets: "operating_margin", "net_margin", "margin_spread").
  - Capital Efficiency: ROIC vs. WACC Value Spread combined with CapEx intensity (% of revenue). VisualType: "roic_wacc_spread" (focusTargets: "wacc_baseline", "roic_spread_area", "capex_intensity").
- ANALYTICAL TRADE-OFF & NON-REDUNDANCY: Include at least one explicit trade-off ("On one hand... on the other hand...", "While..., the catch is...", or "comes at the expense of..."). Explain any major cash-flow quirk ONCE cleanly here without repeating it in later chapters.
- ANTI-MONOTONY: Produce 7 to 9 tight beats across "combo_rev_fcf", "dual_margin_lines", "roic_wacc_spread", AND include EXACTLY ONE "metric_spotlight" beat (5–8s isolated fullscreen truth highlighting the single biggest cash lever/drain above, e.g. SBC vs. FCF or CapEx % of Revenue) with sourceLabel.`,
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

    case 'ch05_capital_allocation': {
      const capNotes = data.enrichment?.capitalAllocationNotes
        ? `\nADDITIONAL CAPITAL ALLOCATION CONTEXT (translate meaning to English):\n${data.enrichment.capitalAllocationNotes}`
        : ''
      const cleanDebt =
        data.chapter5.netDebtStatus === 'green' ||
        (data.chapter5.netDebtUsdM != null && data.chapter5.netDebtUsdM <= 0) ||
        (data.chapter5.netDebtToEbitda != null && data.chapter5.netDebtToEbitda < 1)
      const debtWeightCue = cleanDebt
        ? `DYNAMIC EDITORIAL WEIGHTING: ${cleanName}'s balance sheet is unremarkable/fortress-clean (Net Debt/EBITDA ${data.chapter5.netDebtToEbitda ?? 'N/A'}). Keep the debt check crisp (1–2 sentences) and reinvest words into the real capital allocation trade-off: buybacks vs. stock-based compensation dilution (${data.chapter5.buybacksTtmUsdM ?? 'N/A'} vs. ${data.chapter5.sbcTtmUsdM ?? 'N/A'}).`
        : `DYNAMIC EDITORIAL WEIGHTING: Leverage matters for ${cleanName} (Net Debt/EBITDA ${data.chapter5.netDebtToEbitda ?? 'N/A'}). Weigh debt flexibility and interest coverage against share buybacks or dividends carefully.`
      return {
        allowedVisuals: ['share_count_area', 'balance_sheet_pill', 'ownership_split'],
        prompt: `${header}
OPEN LOOP: ${openLoopQuestion}

${debtWeightCue}

CAPITAL ALLOCATION, BALANCE SHEET & OWNERSHIP DATA:
${JSON.stringify({
  shareCountCagrPct: data.chapter5.shareCountCagrPct,
  buybacksTtmUsdM: data.chapter5.buybacksTtmUsdM,
  sbcTtmUsdM: data.chapter5.sbcTtmUsdM,
  dividendsPaidTtmUsdM: data.chapter5.dividendsPaidTtmUsdM,
  totalDebtUsdM: data.chapter5.totalDebtUsdM,
  cashUsdM: data.chapter5.cashUsdM,
  netDebtUsdM: data.chapter5.netDebtUsdM,
  netDebtToEbitda: data.chapter5.netDebtToEbitda,
  netDebtStatus: data.chapter5.netDebtStatus,
  interestCoverage: data.chapter5.interestCoverage,
  ownership: data.chapter5.ownership,
})}${capNotes}

FACT SHEET (Chapter 5):
${factBlock(data, 'ch5.')}

INSTRUCTIONS:
- Answer cleanly JUST TWO questions in ${spec.zielWoerterMin}–${spec.zielWoerterMax} words with ZERO repetition of Chapter 4 Cash Machine arguments:
  1. Is management disciplined with capital? Ground in this proof: ${deepResearch.capitalAllocationProof.summary} [Verdict: ${deepResearch.capitalAllocationProof.disciplineVerdict} | Source: ${deepResearch.capitalAllocationProof.source}]. Cover buybacks vs. SBC dilution (ch5.share_cagr, ch5.buybacks_ttm vs. ch5.sbc_ttm) and keep unremarkable clean debt brief (1 crisp sentence; weigh ch5.net_debt_ebitda / ch5.interest_cov only if leverage matters). VisualTypes: "share_count_area" and "balance_sheet_pill".
  2. Is management aligned with shareholders ("skin in the game")? Cover institutional vs. insider ownership (ch5.inst_pct / ch5.insider_pct) and note briefly that routine executive sales at large caps are typically pre-scheduled Rule 10b5-1 plans tied to SBC rather than panic. VisualType: "ownership_split".
- Include one sharp analytical trade-off and end with a fresh contrast bridge into valuation (NO boilerplate "Now let's look at valuation").
- Produce 5 to 7 tight beats with sourceLabel where relevant.`,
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
      const mIds = data.chapter6.metrics.map((m) => m.id)
      const enr = data.enrichment
      const peerVal = enr?.peers?.length
        ? `\nPEER VALUATION CONTEXT (optional reference; primary focus remains ${data.companyName}'s own 10Y corridor):\n${JSON.stringify(enr.peers)}`
        : ''
      const beatMiss = enr?.beatMissSummary ? `\nEARNINGS EXECUTION: ${enr.beatMissSummary}` : ''
      return {
        allowedVisuals: ['valuation_corridor'],
        prompt: `${header}
OPEN LOOP: ${openLoopQuestion}

VALUATION MULTIPLES VS 10-YEAR OWN AVERAGE:
${JSON.stringify(
  data.chapter6.metrics.map((m) => ({
    id: m.id,
    label: m.label,
    current: m.current,
    tenYearAvg: m.tenYearAvg,
    deltaVsAvgPct: m.deltaVsAvgPct,
    isCheaperThanAvg: m.isCheaperThanAvg,
  })),
)}${peerVal}${beatMiss}

FACT SHEET (Chapter 6):
${factBlock(data, 'ch6.')}

INSTRUCTIONS:
- Focus on the 2 to 3 most meaningful multiples for ${branchenFokus.label} (${branchenFokus.bewertungsMultiples}) from the list (${data.chapter6.metrics.map((m) => m.label).join(', ')}).
- CHART-VS.-VOICE RULE: State AT MOST 1 to 2 anchor numbers per chart (current vs. own 10Y average) — NEVER recite every historical multiple mechanically. Immediately interrogate EVERY multiple: was the 10-year average distorted by a boom/low-rate era, or has fundamental growth genuinely cooled?
- Core valuation question to answer directly: **What must happen operationally for today's share price to work?**
- Explain Free Cash Flow Yield in plain English (cash yield per dollar of market value vs. risk-free alternatives/own history) and include one explicit analytical trade-off weighing multiple level against growth or CapEx quality.
- Visual beats (9 to 11 beats): use visualType "valuation_corridor", varying the beat emphasis and highlightBadge labels across "${mIds[0]}_avg", "${mIds[0]}_pulse", "${mIds[1]}_avg", "${mIds[1]}_pulse", "${mIds[2]}_avg", "${mIds[2]}_pulse", and "corridor_summary".`,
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

    case 'ch07_risks_scorecard_action': {
      const enr = data.enrichment
      const realEvidence = [
        enr?.moatKiNotes?.destructionScenarios?.length
          ? `MOAT DESTRUCTION SCENARIOS:\n${enr.moatKiNotes.destructionScenarios.map((x) => `- ${x}`).join('\n')}`
          : '',
        enr?.secRiskHighlights?.length
          ? `SEC 10-K / 10-Q FILING HIGHLIGHTS (translate into crisp English):\n${enr.secRiskHighlights.map((s) => `- ${s.filing}: ${s.summary}`).join('\n')}`
          : '',
        enr?.earningsCallHighlights?.length
          ? `EARNINGS CALL CATALYSTS & GUIDANCE (translate into crisp English):\n${enr.earningsCallHighlights.map((e) => `- ${e.quarter}: ${e.summary}`).join('\n')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n\n')
      const disclosureHint = waehleVariiertenDisclaimerHinweis(cleanName, owned, data.ticker)
      const leadBearFirst = data.chapter7.actionZone.verdict !== 'BUY'
      const splitOrderCue = leadBearFirst
        ? `Because the verdict is "${data.chapter7.actionZone.verdict}", lead first with the 3 biggest Bear risks ("bear_points") before contrasting the 3 strongest Bull arguments ("bull_points") and weighing the trade-off ("bull_vs_bear_balance").`
        : `Because the verdict is "${data.chapter7.actionZone.verdict}", lead first with the 3 strongest Bull arguments ("bull_points") before testing them against the 3 biggest Bear risks ("bear_points") and weighing the trade-off ("bull_vs_bear_balance").`
      return {
        allowedVisuals: ['bull_bear_split', 'scorecard_action_zone', 'thesis_breaker_card'],
        prompt: `${header}
OPEN LOOP TO FINALLY ANSWER HERE: ${openLoopQuestion}

STEELMAN BEAR CASE (GROUNDED — INCLUDE EXPLICITLY):
- ${deepResearch.steelmanBearCase.keyRisk}: ${deepResearch.steelmanBearCase.thesis} [Source: ${deepResearch.steelmanBearCase.source}]

SUGGESTED MEASURABLE THESIS BREAKERS ("What breaks the thesis"):
${deepResearch.thesisBreakers.map((b, idx) => `- ${idx + 1}. ${b}`).join('\n')}

QUALITY SCORECARD (XX/40 — use exact numbers, mention ONCE, no repetition):
${JSON.stringify(data.chapter7.scorecard)}

ACTION ZONE & VERDICT (use exact numbers & exact verdict):
${JSON.stringify(data.chapter7.actionZone)}
${realEvidence ? `\nCOMPANY-SPECIFIC FILING & EARNINGS EVIDENCE (ground your 3 Bull & 3 Bear arguments here!):\n${realEvidence}` : ''}

CLOSING OWNERSHIP & RESEARCH DISCLOSURE (vary naturally — zero boilerplate):
${disclosureHint}

FACT SHEET (Chapter 7):
${factBlock(data, 'ch7.')}

INSTRUCTIONS:
- Structure cleanly in 4 tight beats (NO double conclusion, NO spoken like/subscribe, NO boilerplate outro, ZERO cross-chapter repetition — briefly reference risks already explained in earlier chapters instead of re-explaining them):
  1. ${splitOrderCue} Ground every argument in the business summary, moat, balance sheet & valuation with one explicit analytical trade-off. VisualType: "bull_bear_split" (focusTargets: ${leadBearFirst ? '"bear_points", "bull_points"' : '"bull_points", "bear_points"'}, "bull_vs_bear_balance").
  2. Present the Quality Scorecard ONCE: Dividend Yield, Dividend Growth, Earnings Growth, Competitive Moat -> Total ${data.chapter7.scorecard.total}/40. VisualType: "scorecard_action_zone" (focusTarget: "scorecard_reveal").
  3. Concrete Buy-Zone logic based on historical multiples: explain at what multiple (${data.chapter7.actionZone.targetMultipleLow}x to ${data.chapter7.actionZone.targetMultipleHigh}x ${data.chapter7.actionZone.anchorMetricLabel}) and price zone (${sym}${data.chapter7.actionZone.targetZoneLow} to ${sym}${data.chapter7.actionZone.targetZoneHigh} vs current ${sym}${data.chapter7.actionZone.currentPrice}) the risk-reward becomes compelling. VisualType: "scorecard_action_zone" (focusTarget: "action_slider").
  4. HONEST, CONTRADICTION-FREE VERDICT + THESIS BREAKERS: Directly resolve the open loop question with ONE clear verdict ("${data.chapter7.actionZone.verdict}"). If conservative modeling leaves little margin of safety, say so openly (e.g., "First-class business, yet today's price leaves little cushion — compelling around ${sym}${data.chapter7.actionZone.targetZoneHigh}"). Explicitly name 1–2 measurable "Thesis Breakers" (what concrete numbers in the next few quarters would break the thesis) paired with visualType "thesis_breaker_card". Close on a company-specific final thought + natural varied disclosure matching the disclosure instruction above.
- Also return structured bullPoints (exact 3 items), bearPoints (exact 3 items) for the Split-Screen Card (crisp title <= 38 chars, detail <= 80 chars), AND thesisBreakers (1 to 2 crisp measurable sentences).
- Produce 8 to 10 beats spaced every 25–35 words across "bull_bear_split", "scorecard_action_zone", and "thesis_breaker_card", using custom company-specific highlightBadge wording.`,
        schema: {
          type: 'object',
          properties: {
            scriptText: { type: 'string' },
            bullPoints: {
              type: 'array',
              items: {
                type: 'object',
                properties: { title: { type: 'string' }, detail: { type: 'string' } },
                required: ['title', 'detail'],
              },
            },
            bearPoints: {
              type: 'array',
              items: {
                type: 'object',
                properties: { title: { type: 'string' }, detail: { type: 'string' } },
                required: ['title', 'detail'],
              },
            },
            thesisBreakers: { type: 'array', items: { type: 'string' } },
            faktIds: { type: 'array', items: { type: 'string' } },
            beats: { type: 'array', items: BEAT_SCHEMA },
          },
          required: ['scriptText', 'bullPoints', 'bearPoints', 'thesisBreakers', 'faktIds', 'beats'],
        },
      }
    }
  }
}

export function normalisiereBeats(
  rawBeats: VisualBeat[],
  allowed: VisualType[],
  scriptText: string,
  chId: KapitelId,
  ttsOpts?: { ticker?: string; companyName?: string },
): VisualBeat[] {
  const out: VisualBeat[] = []
  const cleanScript = bereinigeDisplayText(scriptText)
  const sentences = cleanScript.split(/(?<=[.!?])\s+/).filter(Boolean)

  for (let i = 0; i < rawBeats.length; i++) {
    const b = rawBeats[i]!
    const rawVt = (b.visual_type ?? b.visualType) as VisualType
    const vt = allowed.includes(rawVt) ? rawVt : allowed[i % allowed.length]!
    const fallbackSentence =
      sentences[Math.min(sentences.length - 1, Math.floor((i / Math.max(1, rawBeats.length)) * sentences.length))] ?? cleanScript

    // Sauberes display_text ohne Inline-Tags
    const rawDisplay = b.display_text?.trim() || fallbackSentence
    const { display_text: beatDisplay, tts_text: beatTts } = baueTtsUndDisplayText(rawDisplay, ttsOpts)

    // Exaktes trigger_word verifizieren (muss im display_text oder Gesamt-Kapiteltext vorkommen)
    let trigger = bereinigeDisplayText(b.trigger_word ?? b.anchorPhrase ?? '')
    const lowBeat = beatDisplay.toLowerCase()
    const lowScript = cleanScript.toLowerCase()
    if (!trigger || (!lowBeat.includes(trigger.toLowerCase()) && !lowScript.includes(trigger.toLowerCase()))) {
      trigger = bereinigeDisplayText(beatDisplay.split(/\s+/).slice(0, 4).join(' '))
      if (!trigger || !lowScript.includes(trigger.toLowerCase())) {
        trigger = bereinigeDisplayText(fallbackSentence.split(/\s+/).slice(0, 4).join(' '))
      }
    }

    const focus = b.focusTarget?.trim() || `beat_${i + 1}`
    const prev = out[out.length - 1]
    const safeFocus = prev && prev.visualType === vt && prev.focusTarget === focus ? `${focus}_zoom` : focus
    const highlight = (b.highlight_value ?? b.highlightBadge)?.trim() || null
    const source = (b.source ?? b.sourceLabel)?.trim() || null

    out.push({
      id: b.id?.trim() || `${chId}_b${i + 1}`,
      anchorPhrase: trigger,
      visualType: vt,
      focusTarget: safeFocus,
      highlightBadge: highlight,
      sourceLabel: source,
      dimOthers: Boolean(b.dimOthers),
      display_text: beatDisplay,
      tts_text: beatTts,
      visual_type: vt,
      trigger_word: trigger,
      highlight_value: highlight,
      source,
      sfx: b.sfx ?? null,
    })
  }

  // Anti-Dead-Air: Sicherstellen, dass ca. alle ~20 Wörter (~4–6s) mindestens ein Beat existiert
  const minCount = Math.max(4, Math.floor(zaehleWoerter(cleanScript) / 20))
  if (out.length < minCount && sentences.length >= 2) {
    const step = Math.max(1, Math.floor(sentences.length / minCount))
    const rebuilt: VisualBeat[] = []
    for (let sIdx = 0; sIdx < sentences.length && rebuilt.length < minCount; sIdx += step) {
      const existing = out[rebuilt.length]
      const vt = existing?.visualType ?? allowed[rebuilt.length % allowed.length]!
      const prev = rebuilt[rebuilt.length - 1]
      const baseFocus = existing?.focusTarget ?? `step_${rebuilt.length + 1}`
      const focus = prev && prev.visualType === vt && prev.focusTarget === baseFocus ? `${baseFocus}_${rebuilt.length + 1}` : baseFocus
      const rawSeg = sentences[sIdx]!
      const { display_text: beatDisplay, tts_text: beatTts } = baueTtsUndDisplayText(rawSeg, ttsOpts)
      const trigger = bereinigeDisplayText(beatDisplay.split(/\s+/).slice(0, 4).join(' '))
      rebuilt.push({
        id: `${chId}_b${rebuilt.length + 1}`,
        anchorPhrase: trigger,
        visualType: vt,
        focusTarget: focus,
        highlightBadge: existing?.highlightBadge ?? null,
        sourceLabel: existing?.sourceLabel ?? null,
        dimOthers: existing?.dimOthers ?? rebuilt.length % 2 === 1,
        display_text: beatDisplay,
        tts_text: beatTts,
        visual_type: vt,
        trigger_word: trigger,
        highlight_value: existing?.highlight_value ?? existing?.highlightBadge ?? null,
        source: existing?.source ?? existing?.sourceLabel ?? null,
        sfx: existing?.sfx ?? null,
      })
    }
    return rebuilt
  }

  return out
}

export async function generiereVideoPlan(opts: {
  data: FundamentalsPayload
  fundamentalsPath: string
  logoUrl: string | null
  owned: boolean | null
  kanalName?: string
  kanalLogoUrl?: string | null
  backgroundMusicSrc?: string | null
  hookVariant?: HookVariant
  deepResearch?: DeepResearchBrief | null
  accentColor?: string
}): Promise<VideoPlan> {
  const data: FundamentalsPayload = structuredClone(opts.data)
  data.companyName = bereinigeFirmenname(data.companyName)
  const hookVariant: HookVariant = opts.hookVariant ?? 'C'
  const deepResearch: DeepResearchBrief = opts.deepResearch ?? baueDeterministischesDeepResearch(data)
  const accentColor =
    opts.accentColor ??
    loeseMarkenAkzentFarbe({
      ticker: data.ticker,
      sector: data.sector,
      industry: data.industry,
      businessSummary: data.businessSummary,
    })
  let thesisBreakers = [...deepResearch.thesisBreakers]
  const chapters: KapitelPlan[] = []
  let openLoopQuestion = `Is ${data.companyName} still priced for strong returns from here, or is the market already paying for perfection?`

  for (const spec of KAPITEL_SPECS) {
    process.stdout.write(`  [Gemini] Kapitel ${spec.nummer}/7: ${spec.titel} (Ziel ${spec.zielWoerterMin}–${spec.zielWoerterMax} Wörter)...\n`)
    const { prompt, schema, allowedVisuals } = buildChapterPrompt(spec, data, openLoopQuestion, opts.owned, hookVariant, deepResearch)

    type ChapterResp = {
      scriptText: string
      openLoopQuestion?: string
      valueFlow?: ValueFlowStep[]
      pillarDetails?: { id: MoatPillarId; reason: string; weaknessNote?: string }[]
      bullPoints?: BullBearItem[]
      bearPoints?: BullBearItem[]
      thesisBreakers?: string[]
      faktIds: string[]
      beats: VisualBeat[]
    }

    let resp = await rufeGeminiJson<ChapterResp>({ system: SYSTEM_PROMPT, prompt, schema })

    // Automatische 1x Längenkorrektur, falls stark außerhalb des Zielkorridors
    const wc = zaehleWoerter(bereinigeDisplayText(resp.scriptText))
    if (wc < spec.zielWoerterMin * 0.78 || wc > spec.zielWoerterMax * 1.25) {
      const direction = wc < spec.zielWoerterMin ? `EXPAND smoothly to ${spec.zielWoerterMin}–${spec.zielWoerterMax} words` : `TIGHTEN concisely to ${spec.zielWoerterMin}–${spec.zielWoerterMax} words`
      process.stdout.write(`           -> Wortzahl ${wc}, korrigiere (${direction})...\n`)
      resp = await rufeGeminiJson<ChapterResp>({
        system: SYSTEM_PROMPT,
        prompt: `${prompt}\n\nPREVIOUS DRAFT HAD ${wc} WORDS. ${direction} while keeping every fact accurate and all beat anchorPhrases exact.`,
        schema,
      })
    }

    resp.scriptText = bereinigeDoppelteArtikel(bereinigeAktienklassenImText(resp.scriptText))

    // Kapitel-spezifische Grafik-Strukturen zurück in data schreiben
    if (spec.id === 'ch01_reality_check' && resp.openLoopQuestion?.trim()) {
      openLoopQuestion = bereinigeAktienklassenImText(resp.openLoopQuestion.trim())
    }
    if (spec.id === 'ch02_business_model' && resp.valueFlow?.length) {
      data.chapter2.valueFlow = resp.valueFlow.slice(0, 3).map((step) =>
        step.stage === 'engine' ? { ...step, title: bereinigeFirmenname(step.title) || data.companyName } : step,
      )
    }
    if (spec.id === 'ch03_economic_moat' && resp.pillarDetails?.length) {
      for (const p of data.chapter3.pillars) {
        const d = resp.pillarDetails.find((x) => x.id === p.id)
        if (d) {
          p.reason = d.reason
          p.weaknessNote = d.weaknessNote?.trim() || null
        }
      }
    }
    if (spec.id === 'ch07_risks_scorecard_action') {
      if (resp.bullPoints?.length) data.chapter7.bullPoints = resp.bullPoints.slice(0, 3)
      if (resp.bearPoints?.length) data.chapter7.bearPoints = resp.bearPoints.slice(0, 3)
      if (resp.thesisBreakers?.length) {
        const cleanTb = resp.thesisBreakers.map((x) => x.trim()).filter((x) => x.length >= 12).slice(0, 2)
        if (cleanTb.length) thesisBreakers = cleanTb
      }
    }

    const { display_text: scriptText, tts_text: ttsText } = baueTtsUndDisplayText(resp.scriptText, {
      ticker: data.ticker,
      companyName: data.companyName,
    })
    const beats = normalisiereBeats(resp.beats ?? [], allowedVisuals, scriptText, spec.id, {
      ticker: data.ticker,
      companyName: data.companyName,
    })

    const kapitel: KapitelPlan = {
      id: spec.id,
      nummer: spec.nummer,
      titel: spec.titel,
      targetWords: [spec.zielWoerterMin, spec.zielWoerterMax],
      wordCount: zaehleWoerter(scriptText),
      scriptText,
      displayText: scriptText,
      ttsText,
      textHash: null,
      audioPath: null,
      durationMs: null,
      wordTimings: [],
      beats,
      faktIds: [...new Set(resp.faktIds ?? [])],
    }

    const check = pruefeKapitel(kapitel, data.facts)
    kapitel.warnings = [...check.errors.map((e) => `[ERR] ${e}`), ...check.warnings]
    chapters.push(kapitel)
    process.stdout.write(`           -> ${kapitel.wordCount} Wörter, ${kapitel.beats.length} Visual-Beats${kapitel.warnings.length ? ` (${kapitel.warnings.length} Hinweise)` : ''}\n`)
  }

  const now = new Date().toISOString()
  const verdictShort = data.chapter7.actionZone.verdict === 'BUY' ? 'Buy?' : 'Buy or Wait?'

  return {
    schemaVersion: 2,
    ticker: data.ticker,
    companyName: data.companyName,
    logoUrl: opts.logoUrl,
    kanalName: opts.kanalName ?? 'DailyMoat',
    kanalLogoUrl: opts.kanalLogoUrl ?? 'youtube-longform/dailymoat.jpg',
    accentColor,
    generatedAt: now,
    updatedAt: now,
    owned: opts.owned,
    openLoopQuestion,
    fundamentalsPath: opts.fundamentalsPath,
    backgroundMusicSrc: opts.backgroundMusicSrc ?? null,
    hookVariant,
    deepResearch,
    verifiedQuote: deepResearch.verifiedQuote,
    metricSpotlight: deepResearch.metricSpotlight,
    thesisBreakers,
    uiSfxEnabled: true,
    uiSfxGainDb: -23,
    templateVersion: CURRENT_TEMPLATE_VERSIONS.deep_dive,
    hasMidrollCta: true,
    data,
    chapters,
    youtubeChapters: KAPITEL_SPECS.map((s) => ({ timestamp: s.zielZeit.split('–')[0]!.trim(), title: s.titel })),
    youtubeMeta: {
      title: `${data.companyName} Stock: ${verdictShort === 'Buy?' ? 'Is It Finally a Buy?' : 'Real Opportunity or Trap?'}`,
      description: `${data.companyName} (${data.ticker}) 10-year fundamental analysis.\n\n${openLoopQuestion}`,
      tags: [
        `${data.companyName} stock`,
        `${data.ticker} stock`,
        `${data.companyName} analysis`,
        'fundamental analysis',
        'economic moat',
        'long term investing',
        'value investing',
      ],
      privacy: 'private',
    },
  }
}
