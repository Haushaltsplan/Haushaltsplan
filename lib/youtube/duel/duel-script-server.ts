/**
 * 7-Kapitel-Skript-Generator für „Head-to-Head Stock Duels“ (`Ticker A` vs. `Ticker B`).
 * - Ziel-Länge: 13–15 Minuten (striktes Wort-Budget: 1.950–2.150 englische Wörter)
 * - Nutzt Gemini Billing-Key (`GEMINI_API_KEY`) mit `gemini-4-argon` (Fallback `gemini-3.1-pro-preview`, `gemini-2.5-pro`)
 * - Strict Grounding, So-What-Regel pro Zahl, Kontrast-Brücken, TTS-Normalisierung & Anti-Monotonie-Beats
 */
import 'server-only'

import { resolveDuelBrandColors } from '@/lib/youtube/duel/duel-colors'
import { parseLlmJsonRobust } from '@/lib/youtube/llm-json'
import { aktualisiereDuelBeschreibung, normalizeDuelDirectives } from '@/lib/youtube/duel/duel-math'
import {
  buildDuelPinnedComment,
  buildDuelTitleOptions,
  computeDuelRemotionYoutubeChapters,
} from '@/lib/youtube/duel/duel-packaging'
import { formatiereDuelFuerElevenLabs } from '@/lib/youtube/duel/duel-tts'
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
  YPP_ANTI_SCHABLONEN_REGELN,
  waehleEinstiegsPerspektive,
  waehleVariiertenDuelDisclaimerHinweis,
} from '@/lib/youtube/longform/longform-storytelling-regeln'
import { bereinigeAktienklassenImText, bereinigeDoppelteArtikel, bereinigeFirmenname } from '@/lib/youtube/longform/longform-sync'

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models'

function geminiModelle(): string[] {
  const env = process.env.DUEL_GEMINI_MODELL?.split(/[,;\s]+/).filter(Boolean)
    ?? process.env.LONGFORM_GEMINI_SCHREIBEN?.split(/[,;\s]+/).filter(Boolean)
    ?? []
  return [...new Set([...env, 'gemini-4-argon', 'gemini-3.1-pro-preview', 'gemini-2.5-pro'])]
}

async function rufeGeminiJson<T>(opts: {
  system: string
  prompt: string
  schema: Record<string, unknown>
  maxTokens?: number
}): Promise<T> {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || '').trim()
  if (!apiKey) throw new Error('GEMINI_API_KEY fehlt in .env.local.')

  let letzterFehler = 'Unbekannter Gemini-Fehler'
  for (const modell of geminiModelle()) {
    const url = `${GEMINI_BASE}/${encodeURIComponent(modell)}:generateContent?key=${encodeURIComponent(apiKey)}`
    try {
      const payload = {
        systemInstruction: { parts: [{ text: opts.system }] },
        contents: [{ role: 'user', parts: [{ text: opts.prompt }] }],
        generationConfig: {
          temperature: 0.42,
          maxOutputTokens: opts.maxTokens ?? 16_384,
          responseMimeType: 'application/json',
          responseSchema: opts.schema,
        },
        service_tier: 'flex',
      }
      let res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(150_000),
      })
      if (!res.ok && res.status === 400) {
        const txt400 = await res.text()
        if (/service_tier|flex/i.test(txt400)) {
          const { service_tier: _drop, ...standardPayload } = payload
          res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(standardPayload),
            signal: AbortSignal.timeout(150_000),
          })
        } else {
          letzterFehler = `${modell} HTTP 400: ${txt400.slice(0, 260)}`
          throw new Error(letzterFehler)
        }
      }
      if (!res.ok) {
        const txt = await res.text()
        letzterFehler = `${modell} HTTP ${res.status}: ${txt.slice(0, 260)}`
        if (res.status === 404 || res.status === 429 || res.status >= 500) continue
        throw new Error(letzterFehler)
      }
      const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
      const raw = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim()
      if (!raw) {
        letzterFehler = `${modell} lieferte leere Antwort.`
        continue
      }
      return parseLlmJsonRobust<T>(raw)
    } catch (e) {
      letzterFehler = e instanceof Error ? e.message : String(e)
    }
  }
  throw new Error(`Gemini Duel-Skript fehlgeschlagen: ${letzterFehler}`)
}

const DUEL_SYSTEM_PROMPT = `You are a calm, razor-sharp institutional equity analyst narrating a 13 to 15 minute (${DUEL_WORT_BUDGET.gesamtMin}–${DUEL_WORT_BUDGET.gesamtMax} words total) Head-to-Head Stock Duel in ENGLISH ONLY.

NON-NEGOTIABLE RULES:
1. ZERO MATH / STRICT GROUNDING: Every single number, CAGR, margin, ROIC, WACC, valuation multiple, implied 5Y return, and score MUST come verbatim from the provided VERIFIED DUEL FACT SHEET. Every qualitative filing nuance MUST be grounded in the provided evidence quotes.
2. THE "SO WHAT?" RULE PER METRIC: Never rattle off stats back-to-back. Immediately pair every key figure with one crisp consequence clause explaining why it matters to shareholders or separates the two rivals.
3. CONTRAST BRIDGES BETWEEN CHAPTERS: End Chapters 1 through 6 with ONE unique, curiosity-driven contrast bridge sentence pulling the viewer into the next chapter — WITHOUT introducing new numbers and WITHOUT generic transitions like "Now let's look at...".
4. NO BOILERPLATE / NO LIKE & SUBSCRIBE:
   - Never say "Imagine investing $10,000 into", "Welcome back", "In today's video", "Let's dive in", "Game changer", "No-brainer", "like", "subscribe", or "notification bell".
5. VISUAL PACING (ANTI-MONOTONY): Return chronological visual beats every ~24–34 words (8–12 seconds). Each beat's anchorPhrase MUST be an exact, verbatim 3–6 word substring from your scriptText. Never repeat the exact same visualType + focusTarget back-to-back.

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
  const header = `DUEL: ${nameA} (${a.ticker}) vs. ${nameB} (${b.ticker})
CHAPTER ${spec.nummer} OF 7: ${spec.titel} (${spec.zielZeit})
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
- RETENTION HOOK (FIRST 2 SENTENCES): Open immediately at 00:00 with the core tension contrast between ${nameA} and ${nameB} (e.g., how closely their earnings growth tracked versus how widely their ${cleanYears}-year returns diverged through multiple expansion), BEFORE resolving the exact $10,000 ending balances and S&P 500 benchmark.
- Explicitly separate how much of each stock's ${cleanYears}-year return came from fundamental earnings growth vs. multiple expansion (and dividends if applicable), plus each stock's worst drawdown as a reality check.
- Never write unnecessary ".0" decimals on whole years or whole numbers (write "10 years", never "10.0 years").
- Proofread every sentence for clean, typo-free spoken English flow — especially the closing question.
- End the chapter with EXACTLY ONE sharp open comparison question (ending with "?").
- Visual beats (6–8 chronological beats alternating "backtest_10y_overlay" and "return_attribution"; focusTargets: "overview", "ticker_a", "ticker_b", "spy_benchmark", "attribution", "drawdown", "open_loop"): ${p.visualFokusHinweis}`,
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
      return {
        allowedVisuals: ['segment_donuts_split', 'filing_insight_footer'],
        prompt: `${header}
OPEN LOOP TO KEEP ALIVE: ${openLoopQuestion}

BUSINESS MODELS & SEGMENTS:
- ${a.ticker} (${a.businessModel.revenueModelTag}): ${a.businessModel.summary}
  Segments: ${JSON.stringify(a.businessModel.segments)}
  Verified Filing Insight: ${a.businessModel.filingInsight.headline} — ${a.businessModel.filingInsight.detail} [Source: ${a.businessModel.filingInsight.sourceLabel} | Quote: "${a.businessModel.filingInsight.evidenceQuote}"]
- ${b.ticker} (${b.businessModel.revenueModelTag}): ${b.businessModel.summary}
  Segments: ${JSON.stringify(b.businessModel.segments)}
  Verified Filing Insight: ${b.businessModel.filingInsight.headline} — ${b.businessModel.filingInsight.detail} [Source: ${b.businessModel.filingInsight.sourceLabel} | Quote: "${b.businessModel.filingInsight.evidenceQuote}"]

FACT SHEET:
${factLines(cmp, ['a.seg.', 'b.seg.'])}

INSTRUCTIONS:
- Open with the shared business model mechanics connecting ${nameA} and ${nameB} (e.g., Recurring vs. Transactional/Hybrid economics) before walking cleanly through ${a.ticker}'s segments and Filing Insight, then contrasting ${b.ticker}'s segments and Filing Insight.
- Include verified segment YoY growth rates when present in the fact sheet, and write quarter references cleanly as "Q1 2026" (NEVER "Q1/2026").
- End with ONE crisp contrast bridge question into Competitive Moat.
- Visual beats (8–10 chronological beats alternating "segment_donuts_split" and "filing_insight_footer"; focusTargets: "shared_flow", "ticker_a_seg_0", "ticker_a_seg_1", "filing_a", "tradeoff_a", "ticker_b_seg_0", "ticker_b_seg_1", "filing_b", "bridge_question").`,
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
      return {
        allowedVisuals: ['moat_comparison_cards'],
        prompt: `${header}

MOAT DATA:
- Competitive Overlap vs. Differentiation: ${cmp.competitiveOverlapNote}
- ${a.ticker} (${a.moat.verdict} Moat, ${a.moat.averageScore}/10): ${JSON.stringify(a.moat.pillars)} | Edge: ${a.moat.edgeSummary} | Quote (${a.moat.sourceLabel}): "${a.moat.evidenceQuote}"
- ${b.ticker} (${b.moat.verdict} Moat, ${b.moat.averageScore}/10): ${JSON.stringify(b.moat.pillars)} | Edge: ${b.moat.edgeSummary} | Quote (${b.moat.sourceLabel}): "${b.moat.evidenceQuote}"

FACT SHEET:
${factLines(cmp, ['a.moat.', 'b.moat.'])}

INSTRUCTIONS:
- NO-SPOILER SUSPENSE ARC (MANDATORY):
  - Opening (00:00 – 00:30): DO NOT state the overall average moat scores (${a.moat.averageScore}/10 vs. ${b.moat.averageScore}/10) or declare the winner upfront. Instead, frame the competitive overlap and introduce the 4-pillar test (Pricing Power, Barriers to Replication, Switching Costs, Market Control), explicitly noting that the final score will only be tallied at the end.
  - Rounds 1 → 4: Walk chronologically through Pricing Power, Barriers to Replication, Switching Costs, and Market Control / Network Effects, revealing both rivals' pillar scores round by round alongside key nuance (regulatory scrutiny, antitrust, legislation, acquisitions, or substitution risk) in the spoken script.
  - Final Reveal (end of chapter): ONLY at the end, tally the four rounds to unveil the overall moat scores (${a.moat.averageScore}/10 vs. ${b.moat.averageScore}/10) and name the moat winner before closing with a contrast bridge into Growth & Profitability.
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
- ${
  directives.excludeGrossMargin
    ? 'Compare 5Y/10Y Revenue & EPS CAGR, Operating Margin, Net Margin, and Free Cash Flow Conversion side by side. DO NOT mention, compare, or reference Gross Margin.'
    : 'Compare 5Y/10Y Revenue & EPS CAGR, Gross/Operating Margin, and Free Cash Flow Conversion side by side.'
}
- Explicitly test earnings quality for one-off items, CapEx surges, and SBC dilution (applying the So-What rule).
- End with a contrast bridge into Capital Efficiency & Balance Sheet.
- Visual beats (9–11 chronological beats rotating across "growth_cagr_parallel", "margins_fcf_parallel", "forensic_quality_check"; focusTargets: "rev_eps_cagr", "margins", "fcf_conversion", "capex_sbc", "anomaly").`,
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
- Compare ROIC vs. WACC (Value Spread) directly, then evaluate balance sheet leverage (Net Debt / EBITDA & cash cushion) and capital allocation (buybacks vs. dividends vs. reinvestment).
- End with a contrast bridge into Valuation & 5-Year Returns.
- Visual beats (7–9 chronological beats alternating "roic_wacc_panels" and "balance_capital_split"; focusTargets: "roic_a", "roic_b", "value_spread", "leverage", "allocation").`,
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
- Compare Forward P/E and EV/EBITDA against each company's own 10-year historical median, then walk through the deterministically computed Implied 5Y CAGR ranges (Base vs. Bull exit assumptions) for both stocks.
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
- Choose ${a.ticker} if: ${a.guardrail.chooseIf} | Thesis Holds: ${a.guardrail.thesisHoldsIf} | Exit Trigger: ${a.guardrail.exitTriggerIf}
- Choose ${b.ticker} if: ${b.guardrail.chooseIf} | Thesis Holds: ${b.guardrail.thesisHoldsIf} | Exit Trigger: ${b.guardrail.exitTriggerIf}

OWNERSHIP & DISCLAIMER RULE:
${disc}

INSTRUCTIONS:
- Present the 100-point scorecard comparison across all 5 pillars without repeating raw tables mechanically, deliver a nuanced verdict ("Choose ${a.ticker} if... vs. Choose ${b.ticker} if..."), state one measurable Thesis Guardrail and Exit Trigger per stock, and close naturally with the ownership disclosure and research-only caveat.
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

  const built = buildDuelChapterPrompt(spec, cmp, openLoop)
  const extraParts: string[] = []
  const directivesBlock = buildCreatorDirectivesBlock(cmp, opts.customAngle)
  if (directivesBlock) {
    extraParts.push(directivesBlock)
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
    prompt: fullPrompt,
    schema: built.schema,
  })

  if (spec.id === 'ch01_reality_check' && resp.openLoopQuestion?.trim()) {
    openLoop = resp.openLoopQuestion.trim()
  }

  const scriptText = bereinigeDoppelteArtikel(bereinigeAktienklassenImText(resp.scriptText))
    .replace(/\s+/g, ' ')
    .trim()
  const ttsText = formatiereDuelFuerElevenLabs(scriptText)
  const beats = normalizeBeats(resp.beats ?? [], built.allowedVisuals, scriptText, spec.id)

  const chapter: DuelChapterPlan = {
    id: spec.id,
    nummer: spec.nummer,
    titel: spec.titel,
    targetWords: [spec.zielWoerterMin, spec.zielWoerterMax],
    wordCount: zaehleDuelWoerter(scriptText),
    scriptText,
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
}): Promise<DuelChapterPlan> {
  const spec = DUEL_KAPITEL_SPECS.find((s) => s.id === opts.chapter.id)
  if (!spec) throw new Error(`Unbekanntes Duel-Kapitel: ${opts.chapter.id}`)

  const cmp = opts.comparison
  const openLoop =
    opts.openLoopQuestion?.trim() ||
    `Which business actually converts its past dominance into higher 5-year forward returns from today's multiple?`
  const built = buildDuelChapterPrompt(spec, cmp, openLoop)
  const directivesBlock = buildCreatorDirectivesBlock(cmp)

  const chatPrompt = [
    built.prompt,
    directivesBlock,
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
    prompt: chatPrompt,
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

  const scriptText = bereinigeDoppelteArtikel(bereinigeAktienklassenImText(resp.scriptText))
    .replace(/\s+/g, ' ')
    .trim()
  const ttsText = formatiereDuelFuerElevenLabs(scriptText)
  const beats = normalizeBeats(resp.beats ?? [], built.allowedVisuals, scriptText, spec.id)

  const revised: DuelChapterPlan = {
    ...opts.chapter,
    wordCount: zaehleDuelWoerter(scriptText),
    scriptText,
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
    comparison: cmp,
    chapters,
    youtubeChapters: [],
    youtubeMeta: {
      title: `${cmp.companyA.companyName} (${cmp.companyA.ticker}) vs ${cmp.companyB.companyName} (${cmp.companyB.ticker}): Head-to-Head Stock Duel`,
      titleOptions: [],
      description: '',
      pinnedComment: '',
      tags: [
        `${cmp.companyA.ticker} vs ${cmp.companyB.ticker}`,
        `${cmp.companyA.companyName} vs ${cmp.companyB.companyName}`,
        `${cmp.companyA.ticker} stock analysis`,
        `${cmp.companyB.ticker} stock analysis`,
        'stock comparison',
        'fundamental investing',
      ],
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
