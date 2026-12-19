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
  erfasseGeminiPipelineUsage,
  pipelineDeepModelle,
  type GeminiUsageMetadataLike,
} from '@/lib/youtube/gemini-pipeline-config'
import { parseLlmJsonRobust } from '@/lib/youtube/llm-json'
import { baueTtsUndDisplayText, bereinigeDisplayText } from '@/lib/youtube/longform-v2/tts-sanitizer'
import { bereinigeAktienklassenImText, bereinigeDoppelteArtikel, bereinigeFirmenname } from '@/lib/youtube/longform/longform-sync'
import {
  LONGFORM_STORYTELLING_REGELN,
  formatiereBranchenFokusFuerPrompt,
  waehleBranchenFokus,
  waehleEinstiegsPerspektive,
  waehleVariiertenDisclaimerHinweis,
} from '@/lib/youtube/longform/longform-storytelling-regeln'
import {
  KAPITEL_SPECS,
  type BullBearItem,
  type FundamentalsPayload,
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
  let letzterFehler = 'Unbekannter Gemini-Fehler'

  for (const modell of modelle) {
    const url = `${GEMINI_BASE}/${encodeURIComponent(modell)}:generateContent?key=${encodeURIComponent(apiKey)}`
    const body = {
      systemInstruction: { parts: [{ text: opts.system }] },
      contents: [{ role: 'user', parts: [{ text: opts.prompt }] }],
      generationConfig: {
        temperature: 0.45,
        maxOutputTokens: opts.maxTokens ?? 12_000,
        responseMimeType: 'application/json',
        responseSchema: opts.schema,
      },
    }
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(150_000),
      })
      if (!res.ok) {
        const txt = await res.text()
        letzterFehler = `${modell} HTTP ${res.status}: ${txt.slice(0, 260)}`
        if (res.status === 404 || res.status === 429 || res.status >= 500) continue
        throw new Error(letzterFehler)
      }
      const data = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[]
        usageMetadata?: GeminiUsageMetadataLike
      }
      const raw = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim()
      if (!raw) {
        letzterFehler = `${modell} lieferte leere Antwort.`
        continue
      }
      erfasseGeminiPipelineUsage({
        schritt: 'V2 Haupt-Skript',
        modell,
        rolle: 'deep',
        usageMetadata: data.usageMetadata,
      })
      return parseLlmJsonRobust<T>(raw)
    } catch (e) {
      letzterFehler = e instanceof Error ? e.message : String(e)
    }
  }
  throw new Error(`Gemini Skript-Aufruf fehlgeschlagen: ${letzterFehler}`)
}

const SYSTEM_PROMPT = `You are a seasoned, calm, institutional-grade equity analyst explaining a Quality-Compounder stock to a smart friend across a table — writing a tight 12 to 13 minute (1,550–1,750 words) YouTube deep-dive in ENGLISH ONLY.

NON-NEGOTIABLE RULES:
1. ZERO MATH / ZERO HALLUCINATION: Every single number, percentage, multiple, dollar figure, date, and score MUST come verbatim from the provided FACT SHEET JSON. Never compute new ratios, never invent estimates, never cite external news not in the JSON.
2. VOICE & TONE ("SO WHAT?" OVER TABLE-READING): Direct, calm, matter-of-fact, zero hype, zero marketing fluff, zero filler sentences. State AT MOST 1–2 anchor numbers per chart and immediately explain what each number means for shareholder risk and return. Never explain the same core risk twice across chapters.
3. NO INTRO / NO LIKE & SUBSCRIBE / NO DOUBLE CONCLUSION:
   - Never write "Welcome back", "In today's video", "Let's dive in", "Without further ado", "Game changer", "No-brainer", "Buckle up", "At the end of the day", "Delve", "Testament to".
   - NEVER mention "like", "subscribe", "comment below", or "notification bell" anywhere in the spoken script.
4. VISUAL PACING (ANTI-MONOTONY & STORY-DRIVEN VARIATION): Return structured visual beats spaced roughly every 22–32 words (8–12 seconds). Each beat's anchorPhrase MUST be an exact, verbatim 3–6 word substring copied from your scriptText in chronological order. Never repeat the same visualType + focusTarget consecutively, and tailor highlightBadge wording and beat emphasis order to THIS company's central tension rather than reusing identical boilerplate labels across consecutive videos.

${LONGFORM_STORYTELLING_REGELN}`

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
      const perspektive = waehleEinstiegsPerspektive('deepdive', data.ticker)
      return {
        allowedVisuals: ['split_race_10y', 'drawdown_pause'],
        prompt: `${header}

FACT SHEET (Chapter 1 — all portfolio figures converted to USD for apples-to-apples comparison with the S&P 500):
${factBlock(data, 'ch1.')}
Holding period: ${data.chapter1.startDate} to ${data.chapter1.endDate} (${yrs.toFixed(1)} years).
Drawdown dates: peak ${data.chapter1.maxDrawdown?.peakDate ?? 'N/A'} to trough ${data.chapter1.maxDrawdown?.troughDate ?? 'N/A'}.

OPENING PERSPECTIVE FOR THIS COMPANY (${perspektive.titel}):
${perspektive.promptAnweisung}

INSTRUCTIONS:
- HARD HOOK RULE (00:00–00:35, 75–90 words total, ZERO separate intro): In the FIRST 15 SECONDS state the central sector-specific investment conflict (${branchenFokus.hookKonfliktBeispiel} — real opportunity or value trap?). Never start with "Imagine investing $10,000 into..." or "Welcome back".
- Compress the ${yrs.toFixed(1)}-year $10,000 lookback to 1–2 punchy sentences citing AT MOST 1–2 anchor numbers per beat (ch1.stock_end / ch1.stock_cagr, ch1.spy_end if contrasting vs. S&P 500, and ch1.drawdown_pct if relevant).
- PEAK-BEFORE-TROUGH RULE: Whenever stating the trough portfolio dollar value (ch1.drawdown_usd), ALWAYS state the reached peak value (ch1.drawdown_peak_usd) FIRST before describing the drop (never say "your original $10,000 position compressed down to $XX,XXX" when the trough exceeds $10,000).
- End the chapter with EXACTLY ONE sharp open valuation question (openLoopQuestion) tailored to this company (and make sure the very last sentence of scriptText IS that question ending with "?").
- Visual beats (3 to 4 tight beats, chronological across "split_race_10y" and "drawdown_pause" using focusTargets from: "start", "growth", "max_drawdown", "spy_compare", "cagr_badge", "open_loop"):
  ${perspektive.visualFokusHinweis}`,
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
      return {
        allowedVisuals: ['value_flow_diagram', 'stacked_segments_geo'],
        prompt: `${header}
OPEN LOOP TO KEEP ALIVE (do not answer yet): ${openLoopQuestion}

BUSINESS DESCRIPTION:
${data.businessSummary || '(Use sector/industry and segment data only)'}${moatBiz}${ecText}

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
- Explain vividly, in plain everyday English (zero corporate buzzwords, zero dry segment or country checklists), strictly 3 things tailored to ${branchenFokus.label}: (1) where the money comes from, (2) how predictable/resilient it is, and (3) this sector's decisive growth engine (${branchenFokus.kernHebel}). Never attach share-class suffixes like 'C' or 'B' to ${cleanName}.
- CHART-VS.-VOICE RULE: Viewers see every segment and country slice on screen. Cite AT MOST 1 to 2 anchor share percentages that truly drive the thesis, immediately paired with a crisp "So What?" shareholder sentence. Do NOT recite every minor segment or country sequentially, and never mix product segment shares and geographic shares in the same sentence.
- Also return valueFlow: exactly 3 crisp nodes for an animated value-creation flow diagram:
  - stage "customer" (short 2–4 word title e.g. "Customer Demand" + concise trigger subtitle, zero repeated phrase)
  - stage "engine" (title: "${cleanName}", subtitle: core value engine)
  - stage "profit" (the margin/cash output, e.g. operating/net margin from facts)
- Visual beats (6 to 8 beats, chronological, alternating focus):
  - Start with "value_flow_diagram" focusing sequentially on "customer", "engine", "profit".
  - Transition to "stacked_segments_geo" focusing on "segments_core", "segments_growth", and finally "geo_split" once you mention geographic resilience (with dimOthers: true when highlighting a specific slice).`,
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
      return {
        allowedVisuals: ['moat_radar_pillars'],
        prompt: `${header}
OPEN LOOP: ${openLoopQuestion}

HARD-COMPUTED 4-PILLAR MOAT SCORES (use these exact scores, DO NOT alter them):
${JSON.stringify(data.chapter3)}

BUSINESS SUMMARY:
${data.businessSummary.slice(0, 1400)}${moatHints}${peerHints}${secHints}

FACT SHEET (Chapter 3):
${factBlock(data, 'ch3.')}

INSTRUCTIONS:
- Evaluate all 4 pillars from 1 to 10 grounded in ${branchenFokus.label} realities (${branchenFokus.kernHebel}):
  1. Pricing Power (${data.chapter3.pillars[0]?.score}/10)
  2. Barriers to Replication (${data.chapter3.pillars[1]?.score}/10)
  3. Switching Costs (${data.chapter3.pillars[2]?.score}/10)
  4. Market Control / Network Effects (${data.chapter3.pillars[3]?.score}/10)
- EDITORIAL FOCUS & CREDIBILITY: Never inflate scores. Invest the deepest analytical weight in (a) the SINGLE strongest defense line and (b) the SINGLE most vulnerable chink in the armor (${data.chapter3.weakestPillarId} — regulation, competition, cycle, patent cliff, or tech shift); keep unremarkable pillars crisp (1–2 sentences). Do NOT repeat Chapter 2 business mechanics.
- End with a direct Moat Verdict: "${data.chapter3.verdict} Moat" (${data.chapter3.averageScore}/10).
- Return pillarDetails: for each of the 4 pillar IDs, a concise 1-line on-screen reason (<= 75 chars) and for the weakest pillar a weaknessNote (<= 75 chars).
- Visual beats (7 to 9 beats): use visualType "moat_radar_pillars" progressing through focusTarget: "overview" -> "pricing_power" -> "barriers_to_replication" -> "switching_costs" -> "market_control" -> "weakest_callout" -> "verdict" (set dimOthers: true on individual pillar focuses).`,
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
      return {
        allowedVisuals: ['combo_rev_fcf', 'dual_margin_lines', 'roic_wacc_spread'],
        prompt: `${header}
OPEN LOOP: ${openLoopQuestion}

${editorialCue}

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
- ANTI-MONOTONY: Produce 7 to 9 tight beats across the 3 distinct chart types.`,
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
- Keep this chapter tight (${spec.zielWoerterMin}–${spec.zielWoerterMax} words) with ZERO repetition of Chapter 4 Cash Machine arguments. At most 1–2 anchor numbers per chart, each followed by its shareholder "So What?":
- Capital Allocation: do buybacks genuinely shrink share count (ch5.share_cagr) or merely mask stock-based compensation dilution (ch5.buybacks_ttm vs. ch5.sbc_ttm)? VisualType: "share_count_area" (focusTargets: "share_trend", "buyback_badge", "sbc_vs_buyback").
- Balance Sheet Check: keep unremarkable/clean debt to 1 crisp sentence; weigh Net Debt / EBITDA (ch5.net_debt_ebitda) and Interest Coverage (ch5.interest_cov) if leverage matters. VisualType: "balance_sheet_pill" (focusTargets: "debt_vs_cash", "net_debt_ebitda", "interest_coverage").
- Ownership Reality Check (2 crisp sentences): institutional vs. insider ownership (ch5.inst_pct / ch5.insider_pct). When mentioning insider sales at large-cap or Big Tech firms, clarify briefly that routine executive sales are typically pre-scheduled Rule 10b5-1 plans tied to SBC rather than panic. VisualType: "ownership_split" (focusTargets: "inst_vs_insider", "top_holders").
- Include one sharp analytical trade-off and end with a unique contrast bridge into valuation (NO boilerplate "Now let's look at valuation").
- Produce 4 to 6 tight beats.`,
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
        allowedVisuals: ['bull_bear_split', 'scorecard_action_zone'],
        prompt: `${header}
OPEN LOOP TO FINALLY ANSWER HERE: ${openLoopQuestion}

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
  4. HONEST, CONTRADICTION-FREE VERDICT: Directly resolve the open loop question with ONE clear verdict ("${data.chapter7.actionZone.verdict}"). If conservative modeling leaves little margin of safety, say so openly (e.g., "First-class business, yet today's price leaves little cushion — compelling around ${sym}${data.chapter7.actionZone.targetZoneHigh}"). Close on a company-specific final thought + natural varied disclosure matching the disclosure instruction above. VisualType: "scorecard_action_zone" (focusTarget: "final_verdict").
- Also return structured bullPoints (exact 3 items) and bearPoints (exact 3 items) for the Split-Screen Card (crisp title <= 38 chars, detail <= 80 chars).
- Produce 8 to 10 beats spaced every 25–35 words, using custom company-specific highlightBadge wording.`,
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
            faktIds: { type: 'array', items: { type: 'string' } },
            beats: { type: 'array', items: BEAT_SCHEMA },
          },
          required: ['scriptText', 'bullPoints', 'bearPoints', 'faktIds', 'beats'],
        },
      }
    }
  }
}

function normalisiereBeats(rawBeats: VisualBeat[], allowed: VisualType[], scriptText: string, chId: KapitelId): VisualBeat[] {
  const out: VisualBeat[] = []
  const sentences = scriptText.split(/(?<=[.!?])\s+/).filter(Boolean)

  for (let i = 0; i < rawBeats.length; i++) {
    const b = rawBeats[i]!
    const vt = allowed.includes(b.visualType as VisualType) ? (b.visualType as VisualType) : allowed[i % allowed.length]!
    let anchor = bereinigeDisplayText(b.anchorPhrase ?? '')
    if (!anchor || !scriptText.toLowerCase().includes(anchor.toLowerCase())) {
      const s = sentences[Math.min(sentences.length - 1, Math.floor((i / Math.max(1, rawBeats.length)) * sentences.length))] ?? scriptText
      anchor = bereinigeDisplayText(s.split(/\s+/).slice(0, 5).join(' '))
    }
    const focus = b.focusTarget?.trim() || `beat_${i + 1}`
    const prev = out[out.length - 1]
    const safeFocus = prev && prev.visualType === vt && prev.focusTarget === focus ? `${focus}_zoom` : focus
    out.push({
      id: b.id?.trim() || `${chId}_b${i + 1}`,
      anchorPhrase: anchor,
      visualType: vt,
      focusTarget: safeFocus,
      highlightBadge: b.highlightBadge?.trim() || null,
      dimOthers: Boolean(b.dimOthers),
    })
  }

  // Sicherstellen, dass alle ~35 Wörter mindestens ein Beat existiert
  const minCount = Math.max(3, Math.floor(zaehleWoerter(scriptText) / 36))
  if (out.length < minCount && sentences.length >= 2) {
    const step = Math.max(1, Math.floor(sentences.length / minCount))
    const rebuilt: VisualBeat[] = []
    for (let sIdx = 0; sIdx < sentences.length && rebuilt.length < minCount; sIdx += step) {
      const existing = out[rebuilt.length]
      const vt = existing?.visualType ?? allowed[rebuilt.length % allowed.length]!
      const focus = existing?.focusTarget ?? `step_${rebuilt.length + 1}`
      const anchor = sentences[sIdx]!.split(/\s+/).slice(0, 5).join(' ')
      rebuilt.push({
        id: `${chId}_b${rebuilt.length + 1}`,
        anchorPhrase: anchor,
        visualType: vt,
        focusTarget: focus,
        highlightBadge: existing?.highlightBadge ?? null,
        dimOthers: existing?.dimOthers ?? rebuilt.length % 2 === 1,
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
}): Promise<VideoPlan> {
  const data: FundamentalsPayload = structuredClone(opts.data)
  data.companyName = bereinigeFirmenname(data.companyName)
  const chapters: KapitelPlan[] = []
  let openLoopQuestion = `Is ${data.companyName} still priced for strong returns from here, or is the market already paying for perfection?`

  for (const spec of KAPITEL_SPECS) {
    process.stdout.write(`  [Gemini] Kapitel ${spec.nummer}/7: ${spec.titel} (Ziel ${spec.zielWoerterMin}–${spec.zielWoerterMax} Wörter)...\n`)
    const { prompt, schema, allowedVisuals } = buildChapterPrompt(spec, data, openLoopQuestion, opts.owned)

    type ChapterResp = {
      scriptText: string
      openLoopQuestion?: string
      valueFlow?: ValueFlowStep[]
      pillarDetails?: { id: MoatPillarId; reason: string; weaknessNote?: string }[]
      bullPoints?: BullBearItem[]
      bearPoints?: BullBearItem[]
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
    }

    const { display_text: scriptText, tts_text: ttsText } = baueTtsUndDisplayText(resp.scriptText, {
      ticker: data.ticker,
      companyName: data.companyName,
    })
    const beats = normalisiereBeats(resp.beats ?? [], allowedVisuals, scriptText, spec.id)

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
    accentColor: '#E9B44C',
    generatedAt: now,
    updatedAt: now,
    owned: opts.owned,
    openLoopQuestion,
    fundamentalsPath: opts.fundamentalsPath,
    backgroundMusicSrc: opts.backgroundMusicSrc ?? null,
    data,
    chapters,
    youtubeChapters: KAPITEL_SPECS.map((s) => ({ timestamp: s.zielZeit.split('–')[0]!.trim(), title: s.titel })),
    youtubeMeta: {
      title: `${data.companyName} (${data.ticker}) Stock Analysis: ${verdictShort} [10-Year Deep Dive]`,
      description: `${data.companyName} (${data.ticker}) 10-year fundamental analysis.\n\n${openLoopQuestion}`,
      tags: [
        `${data.companyName} stock`,
        `${data.ticker} stock analysis`,
        `${data.companyName} stock analysis`,
        'fundamental analysis',
        'economic moat',
        'long term investing',
        'value investing',
      ],
      privacy: 'private',
    },
  }
}
