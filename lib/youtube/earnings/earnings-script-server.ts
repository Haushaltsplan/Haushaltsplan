/**
 * 4-Kapitel-Skript-Generator für den Quarterly-Earnings-Videomodus (`server-only`).
 * Ziel-Länge: 6 bis 8 Minuten (strikt 900–1.150 englische Wörter gesamt).
 * Wendet an: „So What?“-Regel pro Zahl, Kontrast-Brücken zwischen Kapiteln, Zero Math / Strict Grounding,
 * kein separates Intro, kein gesprochenes Like & Subscribe, und synchronisierte Anti-Monotonie-Beats.
 */
import 'server-only'

import { aktualisiereEarningsBeschreibung, berechneEarningsYoutubeChapters } from '@/lib/youtube/earnings/earnings-math'
import { formatiereEarningsFuerElevenLabs } from '@/lib/youtube/earnings/earnings-tts'
import {
  EARNINGS_KAPITEL_SPECS,
  EARNINGS_WORT_BUDGET,
  type EarningsChapterPlan,
  type EarningsExtraction,
  type EarningsKapitelId,
  type EarningsKapitelSpec,
  type EarningsVideoPlan,
  type EarningsVisualBeat,
  type EarningsVisualType,
} from '@/lib/youtube/earnings/earnings-types'
import { pruefeEarningsKapitel, zaehleEarningsWoerter } from '@/lib/youtube/earnings/earnings-validator'
import { bereinigeAktienklassenImText, bereinigeDoppelteArtikel, bereinigeFirmenname } from '@/lib/youtube/longform/longform-sync'

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models'

function geminiModelle(): string[] {
  const env = process.env.EARNINGS_GEMINI_MODELL?.split(/[,;\s]+/).filter(Boolean)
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
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: opts.system }] },
          contents: [{ role: 'user', parts: [{ text: opts.prompt }] }],
          generationConfig: {
            temperature: 0.42,
            maxOutputTokens: opts.maxTokens ?? 8_000,
            responseMimeType: 'application/json',
            responseSchema: opts.schema,
          },
        }),
        signal: AbortSignal.timeout(140_000),
      })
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
      return JSON.parse(raw) as T
    } catch (e) {
      letzterFehler = e instanceof Error ? e.message : String(e)
    }
  }
  throw new Error(`Gemini Earnings-Skript fehlgeschlagen: ${letzterFehler}`)
}

const EARNINGS_SYSTEM_PROMPT = `You are a calm, razor-sharp, institutional-grade equity analyst narrating a fast, high-signal 6 to 8 minute (${EARNINGS_WORT_BUDGET.gesamtMin}–${EARNINGS_WORT_BUDGET.gesamtMax} words total) YouTube Quarterly Earnings Breakdown in ENGLISH ONLY.

NON-NEGOTIABLE RULES:
1. ZERO MATH / STRICT FACT GROUNDING: Every single number, %, bps, dollar figure, quote, and guidance range MUST come verbatim from the provided VERIFIED FACT SHEET & EXTRACTION JSON. Never calculate ratios or invent numbers.
2. THE "SO WHAT?" RULE PER METRIC: Never rattle off numbers back-to-back like a spreadsheet readout. Immediately pair every key number with one crisp consequence clause explaining why it matters to shareholders or why the market moved.
3. CONTRAST BRIDGES BETWEEN CHAPTERS: End Chapters 1, 2, and 3 with ONE sharp, curiosity-driven contrast bridge sentence pulling the viewer into the next chapter — WITHOUT introducing any new numbers.
4. STRICT WORD BUDGET (${EARNINGS_WORT_BUDGET.gesamtMin}–${EARNINGS_WORT_BUDGET.gesamtMax} WORDS TOTAL): Stay tightly inside each chapter's word target. Zero throat-clearing, zero "Welcome back", zero "Let's dive in", zero "Game changer", zero spoken "Like and subscribe".
5. VISUAL PACING (ANTI-MONOTONY): Return chronological visual beats every ~22–32 words (8–12 seconds). Each beat's anchorPhrase MUST be an exact, verbatim 3–6 word substring from your scriptText. Never repeat the same visualType + focusTarget consecutively.`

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

function factBlock(ex: EarningsExtraction, prefix: string): string {
  const items = Object.values(ex.facts).filter((f) => f.id.startsWith(prefix))
  if (!items.length) return '(none)'
  return items.map((f) => `- ${f.id} | ${f.label}: ${f.text}`).join('\n')
}

function buildEarningsChapterPrompt(
  spec: EarningsKapitelSpec,
  ex: EarningsExtraction,
  owned: boolean | null,
): { prompt: string; schema: Record<string, unknown>; allowedVisuals: EarningsVisualType[] } {
  const cleanName = bereinigeFirmenname(ex.companyName)
  const header = `COMPANY: ${cleanName} (${ex.ticker}) | Quarter: ${ex.quarterLabel} | Currency: ${ex.currency} | Basis: ${ex.accountingBasisDefault}
CHAPTER ${spec.nummer} OF 4: ${spec.titel} (${spec.zielZeit})
TARGET WORD COUNT: Strictly ${spec.zielWoerterMin} to ${spec.zielWoerterMax} spoken English words.`

  switch (spec.id) {
    case 'ch01_verdict':
      return {
        allowedVisuals: ['estimate_vs_actual'],
        prompt: `${header}

VERIFIED HEADLINE DATA:
Stock Reaction: ${ex.stockReactionPct != null ? `${ex.stockReactionPct > 0 ? '+' : ''}${ex.stockReactionPct}% (${ex.stockReactionSession})` : 'N/A'} — ${ex.stockReactionSummary}
Headline Consensus vs Actual:
${JSON.stringify(
  ex.headlineMetrics.map((m) => ({
    id: m.id,
    label: m.label,
    basis: m.accountingBasis,
    consensus: m.consensusDisplay,
    actual: m.actualDisplay,
    delta: m.deltaDisplay,
    status: m.status,
    yoy: m.yoyDisplay,
  })),
)}

FACT SHEET (Ch 1):
${factBlock(ex, 'ch1.')}

INSTRUCTIONS:
- Start IMMEDIATELY at 00:00 with the market reaction & verdict (no "Welcome back" or generic intro).
- Walk cleanly through the headline Consensus vs Actual comparisons (Revenue, EPS, Free Cash Flow) with exact deltas and BEAT/MISS/IN-LINE status.
- Apply the "So What?" rule: immediately explain WHY the market reacted this way (headline beat vs underlying quality, guidance hint, or expectations bar).
- End with a sharp Contrast Bridge sentence pulling the viewer into Chapter 2 (Behind the Numbers & Key KPIs) without adding new numbers.
- Also return verdictHeadline (short 4–8 word punchy screen headline summarizing the quarter).
- Visual beats (5 to 7 beats, chronological): visualType "estimate_vs_actual", cycling focusTarget across "reaction_hero", each metric id (${ex.headlineMetrics.map((m) => `"${m.id}"`).join(', ')}), and "verdict_summary" (set dimOthers: true when focusing on a specific metric).`,
        schema: {
          type: 'object',
          properties: {
            scriptText: { type: 'string' },
            verdictHeadline: { type: 'string' },
            faktIds: { type: 'array', items: { type: 'string' } },
            beats: { type: 'array', items: BEAT_SCHEMA },
          },
          required: ['scriptText', 'verdictHeadline', 'faktIds', 'beats'],
        },
      }

    case 'ch02_kpis_margins':
      return {
        allowedVisuals: ['key_kpi_spotlight', 'margins_cashflow_panel'],
        prompt: `${header}

AUTONOMOUSLY IDENTIFIED FOCUS KPIs (the 2–3 metrics moving ${ex.ticker}'s stock):
${JSON.stringify(
  ex.focusKpis.map((k) => ({
    id: k.id,
    name: k.name,
    actual: k.actualDisplay,
    yoy: k.yoyDisplay,
    status: k.status,
    whyItMovesStock: k.whyItMovesStock,
    filingNote: k.filingNote,
  })),
)}

MARGINS & CASHFLOW CHECK:
${JSON.stringify({
  margins: ex.marginCashflow.margins.map((m) => ({
    id: m.id,
    label: m.label,
    actualPct: m.actualPct,
    priorYearPct: m.priorYearPct,
    diffBpsDisplay: m.diffBpsDisplay,
    basis: m.accountingBasis,
  })),
  capexActualM: ex.marginCashflow.capexActualM,
  capexYoYPct: ex.marginCashflow.capexYoYPct,
  fcfActualM: ex.marginCashflow.fcfActualM,
  fcfYoYPct: ex.marginCashflow.fcfYoYPct,
  oneTimeOrAccountingNote: ex.marginCashflow.oneTimeOrAccountingNote,
})}

FACT SHEET (Ch 2):
${factBlock(ex, 'ch2.')}

INSTRUCTIONS:
- Part 1 (~180 words): Break down the ${ex.focusKpis.length} Focus KPIs sequentially, explaining why each KPI actually drives the stock and what changed YoY (plus any filing note).
- Part 2 (~130 words): Margin & Cashflow Check — Gross/Operating/Net margin moves in basis points (bps), CapEx trajectory, Free Cash Flow conversion, and any one-time effects or GAAP vs Non-GAAP gap.
- End with a sharp Contrast Bridge sentence leading into Chapter 3 (Earnings Call Decoder) without new numbers.
- Visual beats (8 to 10 beats, chronological): start with "key_kpi_spotlight" cycling across ${ex.focusKpis.map((k) => `"${k.id}"`).join(', ')}, then switch to "margins_cashflow_panel" with focusTarget "margins_bps", "capex_fcf", and "accounting_note".`,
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

    case 'ch03_call_decoder':
      return {
        allowedVisuals: ['call_decoder'],
        prompt: `${header}

VERIFIED EARNINGS CALL DECODER INSIGHTS (Prepared Remarks + Analyst Q&A):
${JSON.stringify(
  ex.callInsights.map((c) => ({
    id: c.id,
    speakerRole: c.speakerRole,
    topic: c.topic,
    takeaway: c.takeaway,
    verbatimQuote: c.verbatimQuote,
  })),
)}

INSTRUCTIONS:
- Decode all 3 verified insights from management remarks and the toughest analyst Q&A questions (demand trends, pricing power, competition, CapEx/margin risks).
- Quote or closely paraphrase the verified management/Q&A insight accurately, immediately pairing it with the "So What?" investor consequence.
- End with a sharp Contrast Bridge sentence leading into Chapter 4 (Guidance & Thesis Check) without new numbers.
- Visual beats (7 to 9 beats, chronological): use visualType "call_decoder", progressing cleanly across "overview", ${ex.callInsights.map((c) => `"${c.id}"`).join(', ')}, and "qa_summary" (set dimOthers: true on individual insight focuses).`,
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

    case 'ch04_guidance_thesis': {
      const disclosure =
        owned === true
          ? `Disclosure: I currently own shares of ${cleanName}.`
          : owned === false
            ? `Disclosure: I do not currently own shares of ${cleanName}.`
            : `Disclosure: This breakdown is for educational purposes only and is not financial advice.`
      return {
        allowedVisuals: ['guidance_thesis_guardrails'],
        prompt: `${header}

VERIFIED GUIDANCE, VALUATION & THESIS GUARDRAILS:
${JSON.stringify(ex.guidance)}

FACT SHEET (Ch 4):
${factBlock(ex, 'ch4.')}

DISCLOSURE LINE (briefly at the very end):
${disclosure}

INSTRUCTIONS:
- Part 1 (~95 words): Next-quarter / full-year guidance (${ex.guidance.periodLabel} ${ex.guidance.metricLabel}: ${ex.guidance.guidanceDisplay} vs consensus ${ex.guidance.consensusDisplay}, direction: ${ex.guidance.direction}, delta: ${ex.guidance.deltaDisplay ?? 'in-line'}) + updated forward multiple (${ex.guidance.forwardMultipleLabel ?? 'Forward Multiple'} ${ex.guidance.forwardMultipleValue ? `${ex.guidance.forwardMultipleValue}x` : 'N/A'}) and what is priced in now.
- Part 2 (~95 words): Two crisp Thesis Guardrails — THESIS INTACT IF (${ex.guidance.thesisIntactIf.join(' & ')}) vs WARNING SIGN IF (${ex.guidance.warningSignIf.join(' & ')}), then end cleanly with the one-sentence disclosure (NO like/subscribe).
- Visual beats (5 to 7 beats, chronological): visualType "guidance_thesis_guardrails" cycling through "guidance_box", "forward_multiple", "thesis_intact", "warning_sign", and "final_disclosure".`,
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

function normalisiereBeats(
  rawBeats: EarningsVisualBeat[],
  allowed: EarningsVisualType[],
  scriptText: string,
  chId: EarningsKapitelId,
): EarningsVisualBeat[] {
  const out: EarningsVisualBeat[] = []
  const sentences = scriptText.split(/(?<=[.!?])\s+/).filter(Boolean)

  for (let i = 0; i < rawBeats.length; i++) {
    const b = rawBeats[i]!
    const vt = allowed.includes(b.visualType as EarningsVisualType)
      ? (b.visualType as EarningsVisualType)
      : allowed[i % allowed.length]!
    let anchor = (b.anchorPhrase ?? '').trim()
    if (!anchor || !scriptText.toLowerCase().includes(anchor.toLowerCase())) {
      const s =
        sentences[Math.min(sentences.length - 1, Math.floor((i / Math.max(1, rawBeats.length)) * sentences.length))] ??
        scriptText
      anchor = s.split(/\s+/).slice(0, 5).join(' ')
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

  const minCount = Math.max(3, Math.floor(zaehleEarningsWoerter(scriptText) / 38))
  if (out.length < minCount && sentences.length >= 2) {
    const step = Math.max(1, Math.floor(sentences.length / minCount))
    const rebuilt: EarningsVisualBeat[] = []
    for (let sIdx = 0; sIdx < sentences.length && rebuilt.length < minCount; sIdx += step) {
      const existing = out[rebuilt.length]
      rebuilt.push({
        id: `${chId}_b${rebuilt.length + 1}`,
        anchorPhrase: sentences[sIdx]!.split(/\s+/).slice(0, 5).join(' '),
        visualType: existing?.visualType ?? allowed[rebuilt.length % allowed.length]!,
        focusTarget: existing?.focusTarget ?? `step_${rebuilt.length + 1}`,
        highlightBadge: existing?.highlightBadge ?? null,
        dimOthers: existing?.dimOthers ?? rebuilt.length % 2 === 1,
      })
    }
    return rebuilt
  }

  return out
}

export async function generiereEarningsVideoPlan(opts: {
  projectId: string
  extraction: EarningsExtraction
  owned?: boolean | null
  logoUrl?: string | null
  kanalName?: string
  kanalLogoUrl?: string | null
  backgroundMusicSrc?: string | null
}): Promise<EarningsVideoPlan> {
  const ex = structuredClone(opts.extraction)
  ex.companyName = bereinigeFirmenname(ex.companyName)
  const owned = opts.owned ?? null
  const chapters: EarningsChapterPlan[] = []
  let verdictHeadline = `${ex.ticker} ${ex.quarterLabel}: Verdict & Key Drivers`

  for (const spec of EARNINGS_KAPITEL_SPECS) {
    const { prompt, schema, allowedVisuals } = buildEarningsChapterPrompt(spec, ex, owned)
    type Resp = {
      scriptText: string
      verdictHeadline?: string
      faktIds: string[]
      beats: EarningsVisualBeat[]
    }

    let resp = await rufeGeminiJson<Resp>({ system: EARNINGS_SYSTEM_PROMPT, prompt, schema })
    const wc = zaehleEarningsWoerter(resp.scriptText)
    if (wc < spec.zielWoerterMin * 0.82 || wc > spec.zielWoerterMax * 1.18) {
      const dir =
        wc < spec.zielWoerterMin
          ? `EXPAND smoothly to ${spec.zielWoerterMin}–${spec.zielWoerterMax} words`
          : `TIGHTEN concisely to ${spec.zielWoerterMin}–${spec.zielWoerterMax} words`
      resp = await rufeGeminiJson<Resp>({
        system: EARNINGS_SYSTEM_PROMPT,
        prompt: `${prompt}\n\nPREVIOUS DRAFT HAD ${wc} WORDS. ${dir} while keeping every number strictly grounded and all beat anchorPhrases exact.`,
        schema,
      })
    }

    if (spec.id === 'ch01_verdict' && resp.verdictHeadline?.trim()) {
      verdictHeadline = bereinigeAktienklassenImText(resp.verdictHeadline.trim())
    }

    const scriptText = bereinigeDoppelteArtikel(bereinigeAktienklassenImText(resp.scriptText))
      .replace(/\s+/g, ' ')
      .trim()
    const ttsText = formatiereEarningsFuerElevenLabs(scriptText)
    const beats = normalisiereBeats(resp.beats ?? [], allowedVisuals, scriptText, spec.id)

    const kapitel: EarningsChapterPlan = {
      id: spec.id,
      nummer: spec.nummer,
      titel: spec.titel,
      targetWords: [spec.zielWoerterMin, spec.zielWoerterMax],
      wordCount: zaehleEarningsWoerter(scriptText),
      scriptText,
      ttsText,
      textHash: null,
      audioPath: null,
      durationMs: null,
      wordTimings: [],
      beats,
      faktIds: [...new Set(resp.faktIds ?? [])],
    }

    const check = pruefeEarningsKapitel(kapitel, ex.facts)
    kapitel.warnings = [...check.errors.map((e) => `[ERR] ${e}`), ...check.warnings]
    chapters.push(kapitel)
  }

  const now = new Date().toISOString()
  const youtubeChapters = berechneEarningsYoutubeChapters(chapters)

  const plan: EarningsVideoPlan = {
    schemaVersion: 1,
    mode: 'quarterly_earnings',
    projectId: opts.projectId,
    ticker: ex.ticker,
    companyName: ex.companyName,
    quarterLabel: ex.quarterLabel,
    logoUrl: opts.logoUrl ?? null,
    kanalName: opts.kanalName ?? 'DailyMoat',
    kanalLogoUrl: opts.kanalLogoUrl ?? 'youtube-longform/dailymoat.jpg',
    accentColor: '#E9B44C',
    generatedAt: now,
    updatedAt: now,
    owned,
    verdictHeadline,
    backgroundMusicSrc: opts.backgroundMusicSrc ?? 'youtube-music/brain-trust.mp3',
    extraction: ex,
    chapters,
    youtubeChapters,
    youtubeMeta: {
      title: `${ex.companyName} (${ex.ticker}) ${ex.quarterLabel} Earnings Analysis: ${verdictHeadline}`,
      description: '',
      tags: [
        `${ex.companyName} earnings`,
        `${ex.ticker} ${ex.quarterLabel}`,
        `${ex.ticker} stock analysis`,
        `${ex.companyName} stock`,
        'quarterly earnings',
        'earnings call breakdown',
        'fundamental investing',
      ],
      privacy: 'private',
    },
  }
  plan.youtubeMeta.description = aktualisiereEarningsBeschreibung(plan)
  return plan
}
