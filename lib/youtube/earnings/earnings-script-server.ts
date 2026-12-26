/**
 * 5-Kapitel-Skript-Generator für den Quarterly-Earnings-Videomodus (`server-only`).
 * Ziel-Länge: max. 6 bis 8 Minuten (strikt 740–900 englische Wörter gesamt, für ruhige geklonte Stimme inkl. 1,1× Export-Tempo).
 * Wendet an: „So What?“-Regel pro Zahl, Kontrast-Brücken zwischen Kapiteln, Zero Math / Strict Grounding,
 * After-Hours-Erstminuten-Framing & Hypothesen, Forensik-Tiefe, kein separates Intro, organischer Mid-Roll Like & Subscribe Übergang am Ende von Kapitel 2,
 * und exakt synchronisierte Anti-Monotonie-Beats.
 */
import 'server-only'

import path from 'node:path'
import {
  aktualisiereEarningsBeschreibung,
  berechneEarningsYoutubeChapters,
  resolveEarningsBrandColor,
} from '@/lib/youtube/earnings/earnings-math'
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
import { buildEarningsPinnedComment, buildEarningsTitleOptions, computeRemotionYoutubeChapters } from '@/lib/youtube/earnings/earnings-packaging'
import {
  baueEarningsTtsUndDisplayText,
} from '@/lib/youtube/earnings/earnings-tts'
import {
  HOOK_VARIANT_META,
  leseVideoHistory,
  speichereVideoHistoryEintrag,
  waehleRotierendenHookTyp,
} from '@/lib/youtube/longform-v2/video-history'
import {
  EARNINGS_KAPITEL_SPECS,
  EARNINGS_STANDARD_TEMPO,
  EARNINGS_WORT_BUDGET,
  type EarningsChapterPlan,
  type EarningsExtraction,
  type EarningsKapitelId,
  type EarningsKapitelSpec,
  type EarningsVideoPlan,
  type EarningsVisualBeat,
  type EarningsVisualType,
} from '@/lib/youtube/earnings/earnings-types'
import { enthaeltEarningsKommentarHook, pruefeEarningsKapitel, zaehleEarningsWoerter } from '@/lib/youtube/earnings/earnings-validator'
import {
  ELEVENLABS_V4_PROSODY_REGELN,
  YPP_ANTI_SCHABLONEN_REGELN,
  enthaeltAboAufruf,
  formatiereBranchenFokusFuerPrompt,
  waehleBranchenFokus,
  waehleEinstiegsPerspektive,
  waehleMidrollAboUebergang,
  waehleVariiertenDisclaimerHinweis,
} from '@/lib/youtube/longform/longform-storytelling-regeln'
import { bereinigeAktienklassenImText, bereinigeDoppelteArtikel, bereinigeFirmenname } from '@/lib/youtube/longform/longform-sync'

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models'
const EARNINGS_VIDEO_HISTORY_PATH = path.join(process.cwd(), 'out', 'earnings', 'video_history.json')

function geminiModelle(): string[] {
  return [
    ...new Set([
      ...(process.env.EARNINGS_GEMINI_MODELL?.split(/[,;\s]+/).filter(Boolean) ?? []),
      ...pipelineDeepModelle('LONGFORM_GEMINI_SCHREIBEN'),
    ]),
  ]
}

function geminiFastModelle(): string[] {
  return pipelineFastModelle('EARNINGS_FAST_MODELL')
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
        console.warn(`[earnings-script] ${modell} Flex-Timeout/Netzwerkfehler — sofortiger Fallback auf Standard-Tier.`)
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
        console.warn(`[earnings-script] ${modell} Flex HTTP ${res.status} — sofortiger Fallback auf Standard-Tier.`)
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
        schritt: rolle === 'fast' ? 'Quarterly-Earnings Skript-Fix' : 'Quarterly-Earnings Haupt-Skript',
        modell,
        rolle,
        usageMetadata: data.usageMetadata,
        serviceTier: useFlex ? 'flex' : 'standard',
      })
      return parseLlmJsonRobust<T>(raw)
    } catch (e) {
      letzterFehler = e instanceof Error ? e.message : String(e)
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
                schritt: rolle === 'fast' ? 'Quarterly-Earnings Skript-Fix' : 'Quarterly-Earnings Haupt-Skript',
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
  throw new Error(`Gemini Earnings-Skript fehlgeschlagen: ${letzterFehler}`)
}

const EARNINGS_SYSTEM_PROMPT = `You are a seasoned, calm, razor-sharp institutional equity analyst, CPA, and financial storyteller explaining a Quarterly Earnings report to a smart friend across a table — strictly ${EARNINGS_WORT_BUDGET.gesamtMin}–${EARNINGS_WORT_BUDGET.gesamtMax} words total (~6 to 7.5 minutes for a calm, slower cloned voice with deliberate pauses) across 5 chapters in ENGLISH ONLY.

NON-NEGOTIABLE RULES:
1. ZERO MATH / STRICT FACT GROUNDING (ANTI-HALLUCINATION LOCK):
   - Every single number, percentage, basis point, dollar/euro figure, share count, quote, and guidance range MUST come verbatim from the provided VERIFIED FACT SHEET & EXTRACTION JSON.
   - NEVER compute your own percentages, sums, or ratios. NEVER invent analyst quotes, KPI values, or guidance numbers that are null or missing.
2. HARD HOOK RULE & MASTER QUESTION (FIRST 15 SECONDS):
   - Open at 00:00 with the central sector-specific earnings conflict/paradox behind the initial stock move (real inflection or trap?) — NEVER a flat news bulletin.
   - Plant ONE overarching Master Question in Chapter 1 that stays unresolved until Chapter 5's verdict and guardrails (never spoil Chapter 5's guidance punchline in Chapter 1).
3. AFTER-HOURS MARKET PSYCHOLOGY (WHAT INVESTORS CARE ABOUT MOST):
   - Transparently explain WHY the after-hours stock reaction likely happened by connecting verified print surprises, whisper/valuation expectations, and forward guidance — clearly framing market-reaction reasons as informed analyst hypotheses grounded in the reported figures (e.g., "Why did after-hours traders react this way? Two forces likely explain the move...").
4. CHART-VS.-VOICE RULE & "SO WHAT?" PRINCIPLE (FEWER NUMBERS, MORE MEANING):
   - Viewers ALREADY see the full tables, margins, and segments on screen. State AT MOST 1 to 2 anchor numbers per visual panel (the decisive inflection or sharpest outlier) — NEVER recite every minor sub-segment or table row sequentially.
   - Immediately pair EVERY spoken number with a crisp "What does this mean for the shareholder?" sentence (cause, consequence, and WHY the stock moved).
5. ANALYST-AT-THE-TABLE TONE & CROSS-CHAPTER NON-REDUNDANCY:
   - Direct, calm, matter-of-fact, zero hype, zero marketing fluff, zero filler sentences.
   - Explain any accounting quirk, CapEx spike, prepayment distortion, SBC dilution, or core risk ONCE cleanly in its main chapter; only reference it briefly in later chapters instead of repeating it.
   - SENTENCE RHYTHM: Deliberately alternate short, punchy 4–10 word sentences with crisp 14–22 word analytical sentences. NEVER stack 3+ long multi-clause sentences in a row.
   - BANNED DRY LECTURE SIGNPOSTS: NEVER use "First,... Second,... Third,..." enumeration or textbook transitions ("Stepping into...", "Moving to...", "Turning to...", "On capital allocation,...", "Looking ahead,...", "In summary...", "To summarize...", "Let's dive in", "Welcome back", "Game changer", "Buckle up", cliché "If you liked this video so far", "Smash that like", "Notification bell"). Include ONE seamless, earned, value-first mid-roll Like & Subscribe bridge (12–20 words) ONLY at the very end of Chapter 2 (pivoting into Chapter 3 Margins & Cash Flow); never mention like/subscribe in Chapters 1, 4, or 5.
6. INVESTOR PLAYBOOK & CONTRAST BRIDGES:
   - Translate jargon (bps, constant currency, working capital, GAAP vs. Non-GAAP, SBC offset, forward multiple) into plain-English intuition and weave 1–2 crisp transferable Investor Playbook moments across the full video (max 1 sentence each).
   - Stay strictly inside each chapter's word budget (1-for-1 displacement rule). End Chapters 1–4 with ONE curiosity-driven contrast bridge sentence (zero new numbers). In Chapter 5, place ONE short, polarizing either-or viewer comment question (1–2 short sentences) IMMEDIATELY before the closing ownership/not-financial-advice disclosure with zero pause or break between them.
7. VISUAL PACING (ANTI-MONOTONY & VOICE-TO-VISUAL SYNC):
   - Return chronological visual beats every ~18–26 words (6–9 seconds) so the screen never sits static. Each beat's anchorPhrase MUST be an exact, verbatim 3–6 word substring from your scriptText. Never repeat the same visualType + focusTarget consecutively.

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

function factBlock(ex: EarningsExtraction, prefix: string): string {
  const items = Object.values(ex.facts).filter((f) => f.id.startsWith(prefix))
  if (!items.length) return '(none)'
  return items.map((f) => `- ${f.id} | ${f.label}: ${f.text}`).join('\n')
}

function priorQuarterPromptBlock(ex: EarningsExtraction, chapterId: EarningsKapitelId): string {
  const pqc = ex.priorQuarterContext
  if (!pqc) return ''

  const priorFacts = factBlock(ex, 'prior.')
  const rules =
    'HISTORICAL CONTEXT RULE: Respect the 1-for-1 displacement rule so word count stays strictly inside budget. Whenever citing a prior-quarter number, explicitly name which prior quarter it came from (never confuse it with this quarter).'

  if (chapterId === 'ch02_growth_kpis') {
    return `\n\nPRIOR QUARTERS TRAJECTORY (${pqc.quartersIncluded.join(', ') || 'Prior Quarters'}):\nSequential Trend: ${pqc.sequentialTrendSummary}\nTrajectory: ${JSON.stringify(pqc.priorQuarterTrajectory)}\nPrior Facts:\n${priorFacts}\nWeave 1–2 crisp sentences showing whether core KPI growth is accelerating or cooling QoQ across these quarters. ${rules}`
  }
  if (chapterId === 'ch03_margins_cash') {
    return `\n\nPRIOR QUARTERS MARGIN & CASH TRAJECTORY (${pqc.quartersIncluded.join(', ') || 'Prior Quarters'}):\nSequential Trend: ${pqc.sequentialTrendSummary}\nTrajectory: ${JSON.stringify(pqc.priorQuarterTrajectory.map((t) => ({ q: t.quarterLabel, opMarginPct: t.operatingMarginPct, rev: t.revenueDisplay })))}\nPrior Facts:\n${priorFacts}\nContrast today's margins cleanly against the prior-quarter trend where it sharpens the operating-leverage verdict. ${rules}`
  }
  if (chapterId === 'ch04_call_decoder') {
    return `\n\nMANAGEMENT CREDIBILITY & TONE SHIFT VS. PRIOR QUARTERS (${pqc.quartersIncluded.join(', ') || 'Prior Quarters'}):\nTone Shift: ${pqc.toneShiftNote || 'No major tone shift flagged.'}\nPromise vs. Delivery:\n${JSON.stringify(pqc.promiseVsDelivery.map((p) => ({ q: p.priorQuarterLabel, promise: p.promise, status: p.deliveryStatus, outcome: p.outcomeDetail })))}\nUse 1–2 sharp sentences to hold management accountable: did they deliver on prior-quarter promises, and how did their call tone shift? ${rules}`
  }
  if (chapterId === 'ch05_guidance_thesis') {
    return `\n\nHISTORICAL GUIDANCE TRACK RECORD (${pqc.quartersIncluded.join(', ') || 'Prior Quarters'}):\n${pqc.guidanceTrackRecord || pqc.sequentialTrendSummary}\nPrior Facts:\n${priorFacts}\nNote briefly whether management historically sandbags or overpromises when framing today's guidance credibility. ${rules}`
  }
  return ''
}

/** Statischer Präfix-Block (identisch über alle 5 Kapitel) für Gemini Implicit Caching (-90% Cache-Read). */
function buildEarningsSharedPrefix(ex: EarningsExtraction, owned: boolean | null, customAngle?: string): string {
  const cleanName = bereinigeFirmenname(ex.companyName)
  const branchenFokus = waehleBranchenFokus({
    sektor: ex.sector,
    branche: ex.sector,
    beschreibung: `${ex.stockReactionSummary} ${ex.focusKpis.map((k) => k.name).join(' ')} ${(ex.segments ?? []).map((s) => s.name).join(' ')}`,
  })
  const combinedNotes = [customAngle?.trim(), ex.directives?.userNotes?.trim()].filter(Boolean).join('\n')
  const allFacts = Object.values(ex.facts)
    .map((f) => `- ${f.id} | ${f.label}: ${f.text}`)
    .join('\n')
  return [
    `SHARED COMPANY & QUARTER DOSSIER (STATIC CACHE PREFIX):`,
    `COMPANY: ${cleanName} (${ex.ticker}) | Quarter: ${ex.quarterLabel} | Sector: ${ex.sector || 'General'} | Currency: ${ex.currency} | Basis: ${ex.accountingBasisDefault}`,
    `OWNERSHIP STATUS: ${owned === true ? 'Creator holds shares' : owned === false ? 'Creator holds NO shares' : 'Neutral / undisclosed'}`,
    formatiereBranchenFokusFuerPrompt(branchenFokus),
    ex.stockReactionSummary
      ? `INITIAL MARKET REACTION: ${ex.stockReactionPct != null ? `${ex.stockReactionPct > 0 ? '+' : ''}${ex.stockReactionPct}% (${ex.stockReactionSession})` : 'N/A'} — ${ex.stockReactionSummary}`
      : '',
    ex.reactionAnalysis
      ? `AFTER-HOURS REACTION ANALYSIS:\n${JSON.stringify(ex.reactionAnalysis)}`
      : '',
    combinedNotes
      ? `CREATOR FOCUS, HINTS & ANALYST BRIEFING (follow strictly while outputting 100% ENGLISH scriptText):\n${combinedNotes}`
      : '',
    `COMPLETE VERIFIED FACT SHEET (${Object.keys(ex.facts).length} entries):\n${allFacts || '(none)'}`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

function buildEarningsChapterPrompt(
  spec: EarningsKapitelSpec,
  ex: EarningsExtraction,
  owned: boolean | null,
  previousChapterEnding?: string,
): { prompt: string; schema: Record<string, unknown>; allowedVisuals: EarningsVisualType[] } {
  const cleanName = bereinigeFirmenname(ex.companyName)
  const continuity = previousChapterEnding?.trim()
    ? `\nPREVIOUS CHAPTER ENDED WITH: "${previousChapterEnding.trim()}"\nOpen seamlessly from that thought without repeating it word-for-word.`
    : ''
  const branchenFokus = waehleBranchenFokus({
    sektor: ex.sector,
    branche: ex.sector,
    beschreibung: `${ex.stockReactionSummary} ${ex.focusKpis.map((k) => k.name).join(' ')} ${(ex.segments ?? []).map((s) => s.name).join(' ')}`,
  })
  const header = `CHAPTER ${spec.nummer} OF 5: ${spec.titel} (${spec.zielZeit})
TARGET WORD COUNT: Strictly ${spec.zielWoerterMin} to ${spec.zielWoerterMax} spoken English words.${continuity}`

  switch (spec.id) {
    case 'ch01_verdict': {
      const perspektive = waehleEinstiegsPerspektive('earnings', ex.ticker)
      const eq = ex.forensicQuality?.earningsQuality
      return {
        allowedVisuals: ['estimate_vs_actual'],
        prompt: `${header}

OPENING PERSPECTIVE FOR THIS QUARTER (${perspektive.titel}):
${perspektive.promptAnweisung}

VERIFIED INITIAL MARKET REACTION & HEADLINE CONSENSUS VS. ACTUAL:
Stock Reaction: ${ex.stockReactionPct != null ? `${ex.stockReactionPct > 0 ? '+' : ''}${ex.stockReactionPct}% (${ex.stockReactionSession} — initial market reaction)` : 'N/A'} — ${ex.stockReactionSummary}
${ex.stockReactionNote ? `Reaction Context: ${ex.stockReactionNote}` : ''}
${ex.reactionAnalysis ? `AFTER-HOURS REACTION HYPOTHESES (WHY THE STOCK LIKELY MOVED):
${JSON.stringify(ex.reactionAnalysis)}` : ''}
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

FORENSIC EARNINGS QUALITY CHECK (FX Constant Currency, Tax/One-offs, GAAP vs Non-GAAP):
${JSON.stringify(eq ?? { status: 'CLEAN', summary: 'No distortions flagged.' })}

INSTRUCTIONS:
- Start IMMEDIATELY at 00:00 (no intro title card exists) with a gripping 8–10 second Breaking-Earnings hook following the Opening Perspective above — contrast the initial ${ex.stockReactionSession} stock move directly against the single biggest headline paradox or catalyst in the print.
- Right after the opening hook, add 1–2 razor-sharp sentences proposing the most plausible institutional hypothesis for WHY after-hours traders reacted this way (connecting expectations, positioning, and the decisive print catalyst — framed honestly as an informed hypothesis, e.g. "Why did after-hours traders react this way? Two forces likely drove the move..."). Anchor this beat with focusTarget "reaction_drivers".
- Walk through EVERY headline metric (${ex.headlineMetrics.map((m) => m.label).join(', ')}) cleanly ONE-BY-ONE in dedicated sentences (never cram multiple headline metrics into one sentence) so each spoken metric switches the left chart and reveals the right scoreboard step-by-step in exact 1:1 sync! Cite Consensus vs. Actual, surprise, YoY growth, and a crisp "So What?" clause.
- Then run the 3-part Earnings Quality Check ("Looking Beneath the Headline Numbers") in THIS EXACT 1 -> 2 -> 3 STRICT SENTENCE ORDER LOCK (NEVER swap, merge, or cross-reference these three checks — the 3 visual cards illuminate 1:1 in this exact order on the exact spoken sentence):
  1. SENTENCE 1 ONLY — GAAP vs. Non-GAAP Bridge (Card 1 left): Discuss ONLY GAAP vs. Non-GAAP EPS and the top adjustment drivers (e.g., SBC, restructuring, pre-tax adjustments). Do NOT mention FX / constant currency or core ex-one-off EPS in Sentence 1.
  2. SENTENCE 2 ONLY — Reported vs. Constant Currency (Card 2 center): Discuss ONLY Reported YoY % vs. Constant Currency YoY % and FX distortion/neutrality. Do NOT mention GAAP vs. Non-GAAP or one-off core EPS in Sentence 2.
  3. SENTENCE 3 ONLY — Headline vs. Core EPS / One-Off Check (Card 3 right): Discuss ONLY the contrast between Headline GAAP EPS YoY % and Core EPS ex-one-off YoY %. Do NOT mention FX or SBC in Sentence 3.
- Express ALL amounts >= 1,000 million directly in billions with 2 decimal places (e.g. "$1.91 billion", "$1.14 billion" — NEVER "$1,907 million" or "$1,140 million"). Keep bullet statements crisp and complete (zero filler or unfinished phrases).
- Weave 1 crisp Investor Playbook insight tied to a verified figure here, and NEVER spoil Chapter 5's guidance punchline or Chapter 2's detailed KPI walkthrough.
- Close on ONE crisp, single-sentence Master Question ending with "?" pulling the viewer straight into Chapter 2 without boilerplate transitions. Stay tightly inside ${spec.zielWoerterMin}–${spec.zielWoerterMax} words by cutting all filler.
- Also return verdictHeadline (4–7 punchy words summarizing the print, e.g. "Bookings Shock Ignites 6.4% Rally").
- Visual beats (7 to 9 beats, chronological): visualType "estimate_vs_actual", ordering focusTarget strictly across "reaction_hero", "reaction_drivers", each metric id (${ex.headlineMetrics.map((m) => `"${m.id}"`).join(', ')}), "quality_gaap", "quality_fx", "quality_oneoff", and "verdict_summary" (set dimOthers: true when spotlighting a single metric card). ${perspektive.visualFokusHinweis}`,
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
    }

    case 'ch02_growth_kpis': {
      const hasPullForward = Boolean(ex.forensicQuality?.pullForward?.detected)
      const segments = ex.segments ?? []
      const aboUebergang = waehleMidrollAboUebergang({
        modus: 'earnings',
        seedKey: `${ex.ticker}-${ex.quarterLabel}`,
        companyName: ex.companyName,
      })
      return {
        allowedVisuals: ['key_kpi_spotlight', 'segment_mix_panel'],
        prompt: `${header}

AUTONOMOUSLY IDENTIFIED FOCUS KPIs (the 2–3 operational metrics actually moving ${ex.ticker}'s stock):
${JSON.stringify(
  ex.focusKpis.map((k) => ({
    id: k.id,
    name: k.name,
    actual: k.actualDisplay,
    yoy: k.yoyDisplay,
    status: k.status,
    surprisePct: k.surprisePct,
    whyItMovesStock: k.whyItMovesStock,
    filingNote: k.filingNote,
  })),
)}

REVENUE SEGMENTS / PRODUCT & GEOGRAPHY MIX (${segments.length} segments):
${JSON.stringify(
  segments.map((s) => ({
    id: s.id,
    name: s.name,
    actual: s.actualDisplay,
    sharePct: s.sharePct,
    yoy: s.yoyDisplay,
    note: s.note,
  })),
)}

PULL-FORWARD / DEMAND DURABILITY CHECK:
${JSON.stringify(ex.forensicQuality?.pullForward ?? { detected: false, summary: 'No pull-forward flagged.' })}

FACT SHEET (Ch 2):
${factBlock(ex, 'ch2.')}${priorQuarterPromptBlock(ex, 'ch02_growth_kpis')}${(() => {
  const b = formatSecKpiPromptBlockEn(ex.secKpiBaseline, { maxSegments: 4, maxKpis: 4, historicalBaselineOnly: true })
  return b ? `\n\n${b}` : ''
})()}

INSTRUCTIONS:
- Narrative Mission: Uncover the real operational engine moving the stock framed through ${branchenFokus.label} levers (${branchenFokus.kernHebel}).
- Part 1 (~85–100 words): Break down the ${ex.focusKpis.length} stock-moving Focus KPIs leading with the biggest surprise — state 1–2 anchor numbers per KPI plus an immediate "So What?" clause explaining why Wall Street cared.
- Part 2 (~55–70 words): Pivot via cause-and-effect contrast (NEVER say "Turning to...") to CHART-VS.-VOICE Segment Mix & Demand Durability — cite ONLY the 1–2 decisive segments (no dry enumeration of every sub-segment!) and run the Pull-Forward / Organic Demand check${hasPullForward ? ' (highlight the detected pull-forward clearly as a key analytical trade-off!)' : ''}. Include AT LEAST ONE explicit analytical trade-off ("On one hand... on the other hand...", "While..., the catch is...").
- ${aboUebergang.promptAnweisung}
- Visual beats (5 to 7 beats, chronological):
  - First 3–4 beats: visualType "key_kpi_spotlight" across ${ex.focusKpis.map((k) => `"${k.id}"`).join(', ')} (with dimOthers: true and punchy highlightBadge).
  - Next 2–3 beats: visualType "segment_mix_panel" across "segment_mix"${segments[0] ? `, "${segments[0].id}"` : ''}, and "pull_forward".`,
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

    case 'ch03_margins_cash': {
      const visibleMargins = ex.marginCashflow.margins.filter((m) => !(ex.excludeGrossMargin && m.id === 'gross_margin'))
      const gmDirective = ex.excludeGrossMargin
        ? 'CRITICAL DIRECTIVE: Gross Margin is intentionally EXCLUDED for this company/sector. Do NOT mention "gross margin" or "gross profit" anywhere in this chapter.'
        : 'Walk cleanly through Gross Margin, Operating Margin, Net Margin, and FCF Margin changes in basis points (bps).'
      return {
        allowedVisuals: ['margins_ladder_panel', 'cash_capital_panel'],
        prompt: `${header}

${gmDirective}

MARGINS & PROFITABILITY PROFILE:
${JSON.stringify(
  visibleMargins.map((m) => ({
    id: m.id,
    label: m.label,
    actualPct: m.actualPct,
    priorYearPct: m.priorYearPct,
    diffBpsDisplay: m.diffBpsDisplay,
    basis: m.accountingBasis,
  })),
)}
Accounting / One-Time Note: ${ex.marginCashflow.oneTimeOrAccountingNote || 'No material adjustments flagged.'}

CASH CONVERSION, CAPEX, CAPITAL ALLOCATION & BALANCE SHEET:
${JSON.stringify({
  capexActualM: ex.marginCashflow.capexActualM,
  capexYoYPct: ex.marginCashflow.capexYoYPct,
  fcfActualM: ex.marginCashflow.fcfActualM,
  fcfYoYPct: ex.marginCashflow.fcfYoYPct,
  cashConversion: ex.forensicQuality?.cashConversion ?? null,
  capitalAllocation: ex.forensicQuality?.capitalAllocation ?? null,
  balanceSheet: ex.balanceSheet ?? null,
})}

FACT SHEET (Ch 3):
${factBlock(ex, 'ch3.')}${priorQuarterPromptBlock(ex, 'ch03_margins_cash')}${(() => {
  const b = formatSecKpiPromptBlockEn(ex.secKpiBaseline, { maxSegments: 4, maxKpis: 4, historicalBaselineOnly: true })
  return b ? `\n\n${b}` : ''
})()}

INSTRUCTIONS:
- Narrative Mission: Perform the Forensic Stress Test — "Real cash machine or accounting illusion?" Never use "Stepping into...", "Moving to...", or "On capital allocation,...". Mix punchy 4–10 word contrast lines with crisp analytical sentences.
- Part 1 (~70–85 words): CHART-VS.-VOICE margin check — focus on the decisive margin driver in bps YoY (translate bps intuitively) rather than reciting every line sequentially, plus any GAAP vs. Non-GAAP bridge or one-time item.
- Part 2 (~75–90 words): Does profit actually arrive as real free cash flow? Cover FCF conversion / CapEx intensity (+ working capital effects), buybacks vs. SBC dilution, and a 1-sentence balance-sheet check if fortress-clean. Explain cash/SBC quirks ONCE cleanly here without repeating later!
- Weave 1 crisp Investor Playbook micro-lesson AND at least one explicit analytical trade-off ("While..., the catch is...", "On one hand... on the other hand...").
- End with ONE Contrast Bridge sentence pulling into Chapter 4 (Earnings Call Decoder) without new numbers or boilerplate.
- Visual beats (5 to 7 beats, chronological):
  - First 2–3 beats: visualType "margins_ladder_panel" across "margins_bps"${visibleMargins[0] ? `, "${visibleMargins[0].id}"` : ''}, and "accounting_note".
  - Next 3–4 beats: visualType "cash_capital_panel" across "cash_conversion", "capital_allocation", and "balance_sheet".`,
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

    case 'ch04_call_decoder': {
      const noTranscript = ex.hasTranscript === false
      const callNote = noTranscript
        ? 'NOTE: No full Earnings Call Transcript was uploaded. Do NOT claim "on the Q&A call" or invent analyst questions — frame these accurately as key management & strategic filing takeaways from the earnings release/deck!'
        : 'Decode all 3 verified insights from management prepared remarks and the toughest analyst Q&A exchanges.'
      return {
        allowedVisuals: ['call_decoder'],
        prompt: `${header}

TRANSCRIPT AVAILABLE: ${noTranscript ? 'NO (use Release/Deck strategic takeaways accurately)' : 'YES (Prepared Remarks + Analyst Q&A)'}
VERIFIED INSIGHTS TO DECODE:
${JSON.stringify(
  ex.callInsights.map((c) => ({
    id: c.id,
    speakerRole: c.speakerRole,
    topic: c.topic,
    takeaway: c.takeaway,
    verbatimQuote: c.verbatimQuote,
  })),
)}${priorQuarterPromptBlock(ex, 'ch04_call_decoder')}

INSTRUCTIONS:
- Narrative Mission: "Inside the Room: What Management Celebrated vs. What Wall Street Grilled Them On." Zero repetition of Chapter 2/3 numbers.
- ${callNote}
- FORBIDDEN ENUMERATION: NEVER use "First,... Second,... Third,..." list signposting. Build a crisp escalation arc (${spec.zielWoerterMin}–${spec.zielWoerterMax} words): management's boldest claim -> structural/macro friction -> the toughest analyst pushback.
- Quote or closely paraphrase each verified insight with its immediate "So What?" implication and at least one explicit trade-off contrasting management optimism against execution/margin/macro risk. Briefly note which remark or Q&A exchange likely shifted or reinforced the after-hours sentiment most.
- End with ONE Contrast Bridge sentence pulling into Chapter 5 (Guidance, Valuation & What To Watch Next) without new numbers or boilerplate.
- Visual beats (5 to 6 beats, chronological): visualType "call_decoder", moving across "overview", ${ex.callInsights.map((c) => `"${c.id}"`).join(', ')} (in the narrative order you chose, with dimOthers: true on single-card spotlights), and "qa_summary".`,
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

    case 'ch05_guidance_thesis': {
      const disclosureCue = waehleVariiertenDisclaimerHinweis(cleanName, owned, ex.ticker)
      const g = ex.guidance
      const verdict = g.guidanceVerdict ?? g.direction
      const leadWarning = verdict === 'BEAT & LOWER' || verdict === 'MISS' || g.direction === 'LOWERED'
      const guardrailOrder = leadWarning
        ? 'Lead with WARNING SIGN IF first given the cautious/lowered guidance tone, then contrast against THESIS INTACT IF with a clear analytical trade-off.'
        : 'Contrast THESIS INTACT IF against WARNING SIGN IF as a sharp two-sided decision framework rather than reading a mechanical list.'
      const guidancePromptDetail =
        g.guidanceStatus === 'NUMERIC_RANGE' || g.guidanceLow != null || g.guidanceHigh != null
          ? `Compare Next-Quarter guidance (${g.periodLabel} ${g.metricLabel}: ${g.guidanceDisplay} vs consensus ${g.consensusDisplay}, delta: ${g.deltaDisplay ?? 'in-line'})${g.fullYearDisplay ? ` AND Full-Year outlook (${g.fullYearPeriodLabel ?? 'Full Year'}: ${g.fullYearDisplay} vs consensus ${g.fullYearConsensusDisplay ?? 'N/A'}, delta: ${g.fullYearDeltaDisplay ?? 'in-line'})` : ''}.`
          : `Guidance Status is ${g.guidanceStatus ?? 'QUALITATIVE_ONLY'} (no numeric range provided). Do NOT invent numeric guidance targets; accurately summarize management's qualitative outlook: "${g.summaryNote}".`

      const reactionConflict =
        ex.stockReactionPct != null
          ? `this ${ex.stockReactionPct > 0 ? '+' : ''}${ex.stockReactionPct.toFixed(1)}% ${ex.stockReactionSession.toLowerCase()} move`
          : 'this post-earnings move'
      const primaryRiskHint =
        ex.guidance.warningSignIf[0] ||
        (ex.marginCashflow.fcfActualM != null && ex.marginCashflow.fcfActualM < 0
          ? 'the negative free cash flow burn'
          : 'the margin and execution risk')

      return {
        allowedVisuals: ['guidance_corridor', 'thesis_guardrails'],
        prompt: `${header}

VERIFIED GUIDANCE, VALUATION & THESIS GUARDRAILS:
${JSON.stringify(g)}
${ex.reactionAnalysis?.overreactionCheck ? `\nAFTER-HOURS OVERREACTION CHECK:\n${ex.reactionAnalysis.overreactionCheck}` : ''}

FACT SHEET (Ch 5):
${factBlock(ex, 'ch5.')}${priorQuarterPromptBlock(ex, 'ch05_guidance_thesis')}

MANDATORY VIEWER COMMENT HOOK (DIRECTLY BEFORE CLOSING DISCLOSURE):
- Directly BEFORE the closing ownership/not-financial-advice disclosure sentence (with ZERO pause and NO <break> tag between them), insert 1–2 short, polarizing either-or sentences asking viewers to take a side on this quarter's central conflict (${reactionConflict} vs. ${primaryRiskHint}).
- Example pattern (adapt naturally to ${cleanName}'s verified numbers): "Are you buying ${reactionConflict}, or is ${primaryRiskHint} a dealbreaker for you? Let me know below."
- Stay strictly inside ${spec.zielWoerterMin}–${spec.zielWoerterMax} words using 1-for-1 displacement in Part 2.

CLOSING OWNERSHIP & RESEARCH DISCLOSURE (vary naturally — zero boilerplate):
${disclosureCue}

INSTRUCTIONS:
- Narrative Mission: "The Payoff: Tomorrow's Price Tag & Your Investor Checklist." Pay off Chapter 1's Master Question directly here! Never use "Looking ahead,..." or "In summary...".
- Part 1 (~65–75 words): State the classified Guidance Verdict (${verdict}) concisely! ${guidancePromptDetail} Anchor the valuation (${g.forwardMultipleLabel ?? 'Forward Multiple'}: ${g.forwardMultipleValue != null ? `${g.forwardMultipleValue}x` : 'N/A'} — ${g.forwardMultipleNote || 'what expectations are priced in now'}) by answering clearly: **What must happen operationally for today's price to work?** Close Part 1 with ONE sharp sentence judging whether the after-hours move looks justified or an overreaction.
- Part 2 (~70–85 words): ${guardrailOrder} Frame THESIS INTACT IF (${g.thesisIntactIf.join(' & ')}) vs WARNING SIGN IF (${g.warningSignIf.join(' & ')}) concisely (briefly referencing earlier risks instead of re-explaining them), then deliver the mandatory 1–2 sentence polarizing viewer comment hook immediately followed (no pause, no <break>) by a natural varied disclosure following the instruction above (NO like/subscribe, NO copy-paste disclaimer line).
- Visual beats (4 to 6 beats, chronological):
  - First 2–3 beats: visualType "guidance_corridor" across "guidance_nq"${g.fullYearDisplay ? ', "guidance_fy"' : ''}, and "forward_multiple".
  - Next 2–3 beats: visualType "thesis_guardrails" across ${leadWarning ? '"warning_sign", "thesis_intact"' : '"thesis_intact", "warning_sign"'}, and "final_disclosure".`,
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

export async function generiereEarningsEinzelKapitel(opts: {
  extraction: EarningsExtraction
  chapterId: EarningsKapitelId
  owned?: boolean | null
  customAngle?: string
  previousChapterEnding?: string
}): Promise<{ chapter: EarningsChapterPlan; verdictHeadline?: string }> {
  const spec = EARNINGS_KAPITEL_SPECS.find((s) => s.id === opts.chapterId)
  if (!spec) throw new Error(`Unbekanntes Earnings-Kapitel: ${opts.chapterId}`)

  const ex = structuredClone(opts.extraction)
  ex.companyName = bereinigeFirmenname(ex.companyName)
  const owned = opts.owned ?? null
  const sharedContextPrefix = buildEarningsSharedPrefix(ex, owned, opts.customAngle)
  const { prompt: basePrompt, schema, allowedVisuals } = buildEarningsChapterPrompt(
    spec,
    ex,
    owned,
    opts.previousChapterEnding,
  )
  let hookVariant: 'A' | 'B' | 'C' | undefined
  let hookDirective = ''
  if (spec.id === 'ch01_verdict') {
    try {
      const history = await leseVideoHistory(EARNINGS_VIDEO_HISTORY_PATH)
      hookVariant = waehleRotierendenHookTyp(history, `${ex.ticker}-${ex.quarterLabel}`)
      const meta = HOOK_VARIANT_META[hookVariant]
      hookDirective = `\n\nROTATING HOOK TYPE (${meta.id} — ${meta.name}): Frame the opening 10–12 seconds using this angle adapted to quarterly earnings (${meta.scriptInstruction})`
    } catch {
      /* Read-only FS / History optional */
    }
  }
  const prompt = `${basePrompt}${hookDirective}`

  type Resp = {
    scriptText: string
    verdictHeadline?: string
    faktIds: string[]
    beats: EarningsVisualBeat[]
  }

  let resp = await rufeGeminiJson<Resp>({
    system: EARNINGS_SYSTEM_PROMPT,
    sharedContextPrefix,
    prompt,
    rolle: 'deep',
    schema,
  })
  const wc = zaehleEarningsWoerter(resp.scriptText)
  const needsLengthFix = wc < spec.zielWoerterMin * 0.85 || wc > spec.zielWoerterMax * 1.1
  const needsAboFix = spec.id === 'ch02_growth_kpis' && !enthaeltAboAufruf(resp.scriptText)
  const needsCommentHookFix =
    spec.id === 'ch05_guidance_thesis' && !enthaeltEarningsKommentarHook(resp.scriptText)
  if (needsLengthFix || needsAboFix || needsCommentHookFix) {
    const dir = needsLengthFix
      ? wc < spec.zielWoerterMin
        ? `EXPAND smoothly to ${spec.zielWoerterMin}–${spec.zielWoerterMax} words`
        : `TIGHTEN concisely to ${spec.zielWoerterMin}–${spec.zielWoerterMax} words`
      : `KEEP word count strictly inside ${spec.zielWoerterMin}–${spec.zielWoerterMax} words`
    const aboFixNote = needsAboFix
      ? ' ALSO REQUIRED: End this chapter with ONE short (12–20 word), natural, value-first transition sentence containing "like and subscribe" pivoting into Chapter 3 Margins & Cash Flow.'
      : ''
    const commentHookFixNote = needsCommentHookFix
      ? ' ALSO REQUIRED: Directly BEFORE the closing ownership/not-financial-advice disclosure (zero pause, NO <break> tag between them), insert 1–2 short polarizing either-or sentences asking viewers whether they are buying the move or see the main risk as a dealbreaker (e.g. "Are you buying this move, or is [biggest risk] a dealbreaker for you? Let me know below.").'
      : ''
    // Chirurgischer Nachschliff auf MODEL_FAST statt komplettes Neu-Generieren auf MODEL_DEEP
    resp = await rufeGeminiJson<Resp>({
      system: EARNINGS_SYSTEM_PROMPT,
      sharedContextPrefix,
      prompt: `${prompt}\n\nPREVIOUS DRAFT (${wc} WORDS — preserve its prose quality and verified facts):\n${resp.scriptText}\n\nSURGICAL FIX: ${dir}${aboFixNote}${commentHookFixNote} while keeping every number strictly grounded and all beat anchorPhrases exact.`,
      rolle: 'fast',
      schema,
    })
  }

  const verdictHeadline =
    spec.id === 'ch01_verdict' && resp.verdictHeadline?.trim()
      ? bereinigeAktienklassenImText(resp.verdictHeadline.trim())
      : undefined

  const tickerMap: Record<string, string> = {
    [ex.ticker]: bereinigeFirmenname(ex.companyName),
  }
  const { displayText, ttsText } = baueEarningsTtsUndDisplayText(resp.scriptText, { tickerMap })
  const scriptText = displayText
  const beats = normalisiereBeats(resp.beats ?? [], allowedVisuals, scriptText, spec.id)

  if (spec.id === 'ch01_verdict' && hookVariant) {
    try {
      await speichereVideoHistoryEintrag(
        {
          ticker: ex.ticker,
          companyName: ex.companyName,
          hookType: hookVariant,
          accentColor: resolveEarningsBrandColor(ex.ticker),
          generatedAt: new Date().toISOString(),
        },
        EARNINGS_VIDEO_HISTORY_PATH,
      )
    } catch {
      /* Vercel read-only FS */
    }
  }

  const chapter: EarningsChapterPlan = {
    id: spec.id,
    nummer: spec.nummer,
    titel: spec.titel,
    targetWords: [spec.zielWoerterMin, spec.zielWoerterMax],
    wordCount: zaehleEarningsWoerter(scriptText),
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
  const check = pruefeEarningsKapitel(chapter, ex.facts, ex.excludeGrossMargin)
  chapter.warnings = [...check.errors.map((e) => `[ERR] ${e}`), ...check.warnings]
  return { chapter, verdictHeadline }
}

export async function schreibeEarningsKapitelUm(opts: {
  extraction: EarningsExtraction
  chapter: EarningsChapterPlan
  instruction: string
  owned?: boolean | null
  customAngle?: string
  modelRolle?: 'deep' | 'fast'
}): Promise<EarningsChapterPlan> {
  const spec = EARNINGS_KAPITEL_SPECS.find((s) => s.id === opts.chapter.id)
  if (!spec) throw new Error(`Unbekanntes Earnings-Kapitel: ${opts.chapter.id}`)

  const ex = structuredClone(opts.extraction)
  ex.companyName = bereinigeFirmenname(ex.companyName)
  const sharedContextPrefix = buildEarningsSharedPrefix(ex, opts.owned ?? null, opts.customAngle)
  const { prompt, allowedVisuals } = buildEarningsChapterPrompt(spec, ex, opts.owned ?? null)

  const ch01RewriteLock =
    spec.id === 'ch01_verdict'
      ? 'CRITICAL CH01 REWRITE LOCK: Keep the 3-part Earnings Quality Check in EXACT sentence order 1. GAAP vs. Non-GAAP Bridge ONLY -> 2. Reported vs. Constant Currency ONLY -> 3. Headline vs. Core EPS / One-Off ONLY, and express every amount >= 1,000 million in billions with 2 decimal places (e.g. "$1.91 billion").'
      : ''
  const ch05RewriteLock =
    spec.id === 'ch05_guidance_thesis'
      ? 'CRITICAL CH05 REWRITE LOCK: Preserve (or add) the short 1–2 sentence polarizing either-or viewer comment question DIRECTLY BEFORE the closing ownership/not-financial-advice disclosure with zero pause and no <break> tag between them.'
      : ''

  const blocks = [
    prompt,
    `CURRENT CHAPTER SCRIPT TO REVISE:\n${opts.chapter.scriptText}`,
    `REVISION INSTRUCTION (may be in German or English — output 100% ENGLISH scriptText):\n${opts.instruction.trim()}`,
    ch01RewriteLock,
    ch05RewriteLock,
    `Rewrite this single chapter cleanly applying the revision instruction while keeping strict fact grounding, target word count (${spec.zielWoerterMin}–${spec.zielWoerterMax} words), punchy alternating sentence rhythm (mix short 4–10 word lines with clear explanations), plain-English investor clarity, zero dry transitions ("First/Second/Third", "Moving to", "Turning to"), and exact chronological VisualBeats.`,
  ]
    .filter(Boolean)
    .join('\n\n')

  const resp = await rufeGeminiJson<{
    scriptText: string
    faktIds?: string[]
    beats?: EarningsVisualBeat[]
  }>({
    system: EARNINGS_SYSTEM_PROMPT,
    sharedContextPrefix,
    prompt: blocks,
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
    [ex.ticker]: bereinigeFirmenname(ex.companyName),
  }
  const { displayText, ttsText } = baueEarningsTtsUndDisplayText(resp.scriptText, { tickerMap })
  const scriptText = displayText
  const beats = normalisiereBeats(resp.beats ?? [], allowedVisuals, scriptText, spec.id)

  const kapitel: EarningsChapterPlan = {
    ...opts.chapter,
    wordCount: zaehleEarningsWoerter(scriptText),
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
  const check = pruefeEarningsKapitel(kapitel, ex.facts, ex.excludeGrossMargin)
  kapitel.warnings = [...check.errors.map((e) => `[ERR] ${e}`), ...check.warnings]
  return kapitel
}

export async function generiereEarningsVideoPlan(opts: {
  projectId: string
  extraction: EarningsExtraction
  owned?: boolean | null
  logoUrl?: string | null
  kanalName?: string
  kanalLogoUrl?: string | null
  backgroundMusicSrc?: string | null
  customAngle?: string
}): Promise<EarningsVideoPlan> {
  const ex = structuredClone(opts.extraction)
  ex.companyName = bereinigeFirmenname(ex.companyName)
  const owned = opts.owned ?? null
  const chapters: EarningsChapterPlan[] = []
  let verdictHeadline = `${ex.ticker} ${ex.quarterLabel}: Verdict & Key Drivers`

  for (const spec of EARNINGS_KAPITEL_SPECS) {
    const prevText = chapters[chapters.length - 1]?.scriptText
    const prevEnding = prevText ? prevText.split(/(?<=[.!?])\s+/).slice(-1)[0] : undefined
    const res = await generiereEarningsEinzelKapitel({
      extraction: ex,
      chapterId: spec.id,
      owned,
      customAngle: opts.customAngle,
      previousChapterEnding: prevEnding,
    })
    if (res.verdictHeadline) verdictHeadline = res.verdictHeadline
    chapters.push(res.chapter)
  }

  const now = new Date().toISOString()
  const accentColor = resolveEarningsBrandColor(ex.ticker, ex.sector)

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
    accentColor,
    generatedAt: now,
    updatedAt: now,
    owned,
    verdictHeadline,
    wiedergabeTempo: EARNINGS_STANDARD_TEMPO,
    activeChapterId: 'ch01_verdict',
    approvedChapters: [],
    customAngle: opts.customAngle?.trim() || ex.directives?.userNotes || undefined,
    musicEnabled: false,
    musicVolume: 0,
    backgroundMusicSrc: null,
    extraction: ex,
    chapters,
    youtubeChapters: [],
    youtubeMeta: {
      title: `${ex.companyName} (${ex.ticker}) ${ex.quarterLabel} Earnings Analysis: ${verdictHeadline}`,
      titleOptions: [],
      description: '',
      pinnedComment: '',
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
  plan.youtubeChapters =
    chapters.every((c) => c.durationMs && c.durationMs > 500)
      ? computeRemotionYoutubeChapters(plan)
      : berechneEarningsYoutubeChapters(chapters, plan.wiedergabeTempo)
  const titleOptions = buildEarningsTitleOptions(plan)
  plan.youtubeMeta.titleOptions = titleOptions
  plan.youtubeMeta.title = titleOptions[0]
  plan.youtubeMeta.pinnedComment = buildEarningsPinnedComment(plan)
  plan.youtubeMeta.description = aktualisiereEarningsBeschreibung(plan)
  return plan
}
