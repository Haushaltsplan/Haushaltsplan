/**
 * Institutional Head-to-Head Comparative Moat Analyst für Stock Duels (`Ticker A` vs. `Ticker B`).
 * Bewertet beide Rivalen gleichzeitig auf demselben Maßstab (Gemini Pro Paid API),
 * verhindert 10/10-Score-Inflation und sichert Duopol-Konsistenz (z. B. Visa vs. Mastercard).
 */
import 'server-only'

import { resolveCoachProviderFromMode, runCoachCompletion } from '@/lib/ki-coach-backend'
import { erfasseGeminiPipelineUsage, pipelineFastModelle } from '@/lib/youtube/gemini-pipeline-config'
import { parseLlmJsonRobust } from '@/lib/youtube/llm-json'
import { calibrateDuelMoatPillars } from '@/lib/youtube/duel/duel-math'
import type {
  DuelAnalysisDirectives,
  DuelCompanyData,
  DuelMoatPillar,
  DuelMoatPillarId,
  DuelPeerSimilarity,
} from '@/lib/youtube/duel/duel-types'

const PILLAR_ORDER: readonly DuelMoatPillarId[] = [
  'pricing_power',
  'barriers_to_replication',
  'switching_costs',
  'market_control',
]

const PILLAR_LABELS: Record<DuelMoatPillarId, string> = {
  pricing_power: 'Pricing Power',
  barriers_to_replication: 'Barriers to Replication',
  switching_costs: 'Switching Costs',
  market_control: 'Market Control / Network',
}

function fmtPctOpt(v: number | null | undefined, digits = 1): string {
  return v != null && Number.isFinite(v) ? `${v.toFixed(digits)}%` : 'N/A'
}

function fmtMoneyOpt(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return 'N/A'
  if (Math.abs(v) >= 1_000_000) return `$${(v / 1_000_000).toFixed(2)}T`
  if (Math.abs(v) >= 1_000) return `$${(v / 1_000).toFixed(1)}B`
  return `$${Math.round(v)}M`
}

function buildCompanyDossier(
  label: 'COMPANY A' | 'COMPANY B',
  c: DuelCompanyData,
  excludeGrossMargin: boolean,
  corpus?: string | null,
): string {
  const gp = c.growthProfitability
  const cb = c.capitalBalance
  const segs = c.businessModel.segments
    .map(
      (s) =>
        `${s.name} (${s.sharePct.toFixed(1)}% share${s.growthPct != null ? `, YoY ${s.growthPct > 0 ? '+' : ''}${s.growthPct.toFixed(1)}%` : ''}${s.operatingMarginPct != null ? `, OpM ${s.operatingMarginPct.toFixed(1)}%` : ''})`,
    )
    .join('; ')

  const metrics = [
    `5Y Rev CAGR: ${fmtPctOpt(gp.revCagr5yPct)}`,
    `10Y Rev CAGR: ${fmtPctOpt(gp.revCagr10yPct)}`,
    `5Y EPS CAGR: ${fmtPctOpt(gp.epsCagr5yPct)}`,
    !excludeGrossMargin ? `Gross Margin: ${fmtPctOpt(gp.grossMarginPct)}` : null,
    `Operating Margin: ${fmtPctOpt(gp.operatingMarginPct)}`,
    `Net Margin: ${fmtPctOpt(gp.netMarginPct)}`,
    `FCF Margin: ${fmtPctOpt(gp.fcfMarginPct)}`,
    `FCF Conversion: ${fmtPctOpt(gp.fcfConversionPct, 0)}`,
    `ROIC: ${fmtPctOpt(cb.roicPct)} (WACC ${fmtPctOpt(cb.waccPct)}, Spread ${cb.valueSpreadPp != null ? `${cb.valueSpreadPp > 0 ? '+' : ''}${cb.valueSpreadPp.toFixed(1)}pp` : 'N/A'})`,
    `Net Debt / EBITDA: ${cb.netDebtToEbitda != null ? `${cb.netDebtToEbitda.toFixed(1)}x` : cb.netDebtUsdM <= 0 ? 'Net Cash' : 'N/A'}`,
    `CapEx % Rev: ${fmtPctOpt(gp.capexPctOfRev)}`,
  ]
    .filter(Boolean)
    .join(' | ')

  return [
    `${label}: ${c.companyName} (${c.ticker})`,
    `Sector / Industry: ${c.sector} / ${c.industry} | Market Cap: ${fmtMoneyOpt(c.marketCapUsdM)} | Revenue Model: ${c.businessModel.revenueModelTag}`,
    `Business Summary: ${c.businessModel.summary}`,
    `Segments: ${segs || 'N/A'}`,
    `Financial Proof Points: ${metrics}`,
    `Filing Insight (${c.businessModel.filingInsight.sourceLabel}): ${c.businessModel.filingInsight.headline} — ${c.businessModel.filingInsight.detail}`,
    corpus?.trim()
      ? `Primary Filings / Call Excerpts:\n${corpus.trim().slice(0, 6000)}`
      : null,
  ]
    .filter(Boolean)
    .join('\n')
}

type RawPillarEntry = {
  id: DuelMoatPillarId
  score: number
  note: string
}

type ComparativeMoatResponse = {
  peerSimilarity: DuelPeerSimilarity
  calibrationNote: string
  pillarsA: RawPillarEntry[]
  pillarsB: RawPillarEntry[]
}

function normalizePillarList(
  raw: RawPillarEntry[] | undefined,
  companyName: string,
  fallback?: DuelMoatPillar[],
): DuelMoatPillar[] {
  const byId = new Map<DuelMoatPillarId, RawPillarEntry>()
  for (const item of raw ?? []) {
    if (item && PILLAR_ORDER.includes(item.id)) {
      byId.set(item.id, item)
    }
  }
  return PILLAR_ORDER.map((pid, idx) => {
    const hit = byId.get(pid)
    const fb = fallback?.find((p) => p.id === pid) ?? fallback?.[idx]
    const rawScore = hit?.score ?? fb?.score ?? 7
    const score = Number.isFinite(rawScore) ? Math.max(1, Math.min(10, Math.round(rawScore))) : 7
    const note = (hit?.note || fb?.note || `${companyName} structural competitive advantage.`)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 145)
    return {
      id: pid,
      label: PILLAR_LABELS[pid],
      score,
      note,
    }
  })
}

export async function evaluateComparativeDuelMoat(opts: {
  companyA: DuelCompanyData
  companyB: DuelCompanyData
  directives?: DuelAnalysisDirectives
  corpusA?: string | null
  corpusB?: string | null
}): Promise<{
  pillarsA: DuelMoatPillar[]
  pillarsB: DuelMoatPillar[]
  peerSimilarity: DuelPeerSimilarity
  calibrationNote: string
}> {
  const provider = resolveCoachProviderFromMode('gemini')
  if (!provider || provider.provider !== 'gemini') {
    throw new Error('GEMINI_API_KEY fehlt für die vergleichende Moat-Analyse.')
  }

  const excludeGrossMargin = Boolean(opts.directives?.excludeGrossMargin)
  const directiveLines: string[] = []
  if (opts.directives?.userNotes?.trim()) {
    directiveLines.push(
      `CREATOR DIRECTIVES (may be in German or English — MUST be followed strictly):\n${opts.directives.userNotes.trim()}`,
    )
  }
  if (excludeGrossMargin) {
    directiveLines.push(
      'STRICT METRIC EXCLUSION: Gross Margin is intentionally excluded for both companies. DO NOT use Gross Margin as a criterion for pricing power or moat score, and DO NOT mention Gross Margin anywhere in notes or calibrationNote.',
    )
  }

  const system = `You are a Senior Institutional Equity Analyst sitting on a Quality-Investing Moat Committee (Morningstar / CFA discipline).
Your job is to score BOTH rivals simultaneously on ONE identical, calibrated 1–10 scale across 4 structural moat pillars:
- pricing_power
- barriers_to_replication
- switching_costs
- market_control

STRICT ANTI-INFLATION CALIBRATION:
- 10/10: Ultra-rare near-absolute physical or structural monopoly (e.g., ASML EUV lithography, FICO score standard). NEVER give 10/10 on all 4 pillars — at most ONE pillar per company may be 10. A 10.0/10 average is never realistic.
- 9/10: Elite top-1% global wide moat (e.g., Visa / Mastercard 4-party global payment rails & merchant acceptance network, Microsoft enterprise lock-in, S&P / Moody's ratings duopoly).
- 8/10: Very strong wide moat with real, honest structural friction (antitrust/DOJ/EU scrutiny, interchange caps, merchant resistance, alternative A2A/real-time rails like Pix/UPI/FedNow, or fierce peer competition).
- 7/10: Solid moat with clear competitive, regulatory, or technological headwinds.
- 5–6/10: Narrow / contested moat.
- 1–4/10: Weak or no moat.

MANDATORY PEER & DUOPOLY CONSISTENCY:
1. First classify "peerSimilarity":
   - "near_identical_duopoly": Both firms operate essentially the same core economic engine & network moat (e.g. Visa vs Mastercard, S&P Global vs Moody's, Coca-Cola vs PepsiCo core concentrate).
   - "direct_peers": Same industry & competing head-to-head with distinct business mixes (e.g. MSFT vs GOOGL, NVDA vs AMD, HD vs LOW).
   - "adjacent_competitors": Partial overlap across different primary segments.
   - "different_models": Distinct sectors or moat structures.
2. When "peerSimilarity" is "near_identical_duopoly", anchor BOTH companies to the SAME structural industry baseline first, then differentiate pillars ONLY by small, evidence-backed nuances (typically 0 to 1 point per pillar — e.g. Visa's larger global volume & US scale vs. Mastercard's faster cross-border / VAS mix). NEVER score one duopoly twin 10/10 and its near-twin 6–7/10.
3. For EVERY company, honestly reflect real constraints on its weakest pillar (regulation, antitrust, alternative rails, customer pushback, or substitution risk). Credibility beats cheerleading.
4. Each pillar "note" MUST be strictly formatted as 2 ultra-concise English data bullets separated by " | " (max 36 characters per bullet, e.g. "57.6% Operating Margin | 40% VAS Revenue Mix" or "Global Cloud Footprint | $88.2B Annual CapEx"), NEVER long prose sentences, and NEVER duplicating metrics already present in the company's filing insight / evidence quote. Save narrative context for calibrationNote (1 crisp sentence <= 135 chars).`

  const prompt = [
    buildCompanyDossier('COMPANY A', opts.companyA, excludeGrossMargin, opts.corpusA),
    buildCompanyDossier('COMPANY B', opts.companyB, excludeGrossMargin, opts.corpusB),
    ...directiveLines,
    `Evaluate ${opts.companyA.ticker} and ${opts.companyB.ticker} side by side on the exact same institutional moat yardstick. Return JSON with peerSimilarity, a 1-sentence calibrationNote summarizing how both rivals compare structurally, and all 4 pillars for pillarsA and pillarsB.`,
  ].join('\n\n---\n\n')

  const pillarSchema = {
    type: 'array',
    items: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          enum: ['pricing_power', 'barriers_to_replication', 'switching_costs', 'market_control'],
        },
        score: { type: 'integer' },
        note: { type: 'string' },
      },
      required: ['id', 'score', 'note'],
    },
  }

  const schema = {
    type: 'object',
    properties: {
      peerSimilarity: {
        type: 'string',
        enum: ['near_identical_duopoly', 'direct_peers', 'adjacent_competitors', 'different_models'],
      },
      calibrationNote: { type: 'string' },
      pillarsA: pillarSchema,
      pillarsB: pillarSchema,
    },
    required: ['peerSimilarity', 'calibrationNote', 'pillarsA', 'pillarsB'],
  }

  const envModels = process.env.DUEL_GEMINI_MODELL?.split(/[,;\s]+/).filter(Boolean) ?? []
  const models = [...new Set([...envModels, ...pipelineFastModelle('LONGFORM_GEMINI_FORENSIC')])]

  let parsed: ComparativeMoatResponse | null = null
  let letzterFehler = 'Vergleichende Moat-Bewertung fehlgeschlagen.'
  for (let versuch = 1; versuch <= 2; versuch++) {
    const attemptPrompt =
      versuch === 1
        ? prompt
        : `${prompt}\n\nIMPORTANT: Return strictly valid, compact, complete JSON only.`
    try {
      const res = await runCoachCompletion(
        provider.provider,
        provider.apiKey,
        system,
        [{ role: 'user', content: attemptPrompt }],
        {
          temperature: 0.15,
          geminiModels: models,
          geminiForcePaidApiKey: true,
          geminiServiceTier: 'flex',
          jsonResponse: { schema },
          skipMessageTrim: true,
          thinkingLevel: 'low',
          timeoutMs: 110_000,
          maxOutputTokens: 8_192,
        },
      )

      if (!res.ok) {
        letzterFehler = res.hint || 'Vergleichende Moat-Bewertung fehlgeschlagen.'
        continue
      }
      if (res.usage) {
        erfasseGeminiPipelineUsage({
          schritt: 'Duel Moat-Kalibrierung',
          modell: res.model ?? models[0]!,
          rolle: 'fast',
          ...res.usage,
        })
      }
      if (!res.reply) {
        letzterFehler = 'Vergleichende Moat-Bewertung lieferte eine leere Antwort.'
        continue
      }
      parsed = parseLlmJsonRobust<ComparativeMoatResponse>(res.reply)
      break
    } catch (e) {
      letzterFehler = e instanceof Error ? e.message : String(e)
    }
  }

  if (!parsed) {
    throw new Error(letzterFehler)
  }
  const peerSimilarity: DuelPeerSimilarity =
    parsed.peerSimilarity === 'near_identical_duopoly' ||
    parsed.peerSimilarity === 'direct_peers' ||
    parsed.peerSimilarity === 'adjacent_competitors' ||
    parsed.peerSimilarity === 'different_models'
      ? parsed.peerSimilarity
      : 'direct_peers'

  const rawA = normalizePillarList(parsed.pillarsA, opts.companyA.companyName, opts.companyA.moat.pillars)
  const rawB = normalizePillarList(parsed.pillarsB, opts.companyB.companyName, opts.companyB.moat.pillars)
  const calibrated = calibrateDuelMoatPillars({
    pillarsA: rawA,
    pillarsB: rawB,
    peerSimilarity,
  })

  return {
    pillarsA: calibrated.pillarsA,
    pillarsB: calibrated.pillarsB,
    peerSimilarity,
    calibrationNote:
      (parsed.calibrationNote ?? '').replace(/\s+/g, ' ').trim() ||
      `Head-to-head institutional moat calibration (${peerSimilarity.replace(/_/g, ' ')}).`,
  }
}
