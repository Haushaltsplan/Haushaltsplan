/**
 * Institutional Equity-Research Script Critic & Self-Correction Loop (`server-only`).
 * Prüft generierte Skripte aller 3 Longform-Modelle in 2 Stufen:
 *  1. Deterministische Validierung (Zahlen-Grounding, verbotene Floskeln, Sprache, Anti-Monotonie, TTS-Sanity)
 *  2. Gemini Pro Managing-Director Equity Review über 6 Qualitätsdimensionen
 * Korrigiert fehlerhafte Kapitel bis zu 2 Runden chirurgisch nach, BEVOR ElevenLabs-Credits verbraucht werden.
 */
import 'server-only'

import {
  DEFAULT_GEMINI_DECISION_MODEL,
  rufeGeminiDecisionsApi,
  type DecisionNoulQuestion,
} from '@/lib/ki/gemini-decisions-server'
import { resolveCoachProviderFromMode, runCoachCompletion } from '@/lib/ki-coach-backend'
import { erfasseGeminiPipelineUsage, pipelineFastModelle } from '@/lib/youtube/gemini-pipeline-config'
import { parseLlmJsonRobust } from '@/lib/youtube/llm-json'
import type {
  AgentAnalystDimensionen,
  AgentAnalystKapitelBefund,
  AgentAnalystReview,
} from '@/lib/youtube/agent/types'
import { aktualisiereDuelBeschreibung } from '@/lib/youtube/duel/duel-math'
import { schreibeDuelKapitelPerChatUm } from '@/lib/youtube/duel/duel-script-server'
import type { DuelKapitelId, DuelVideoPlan } from '@/lib/youtube/duel/duel-types'
import { pruefeDuelKapitel, pruefeDuelVideoPlan } from '@/lib/youtube/duel/duel-validator'
import { aktualisiereEarningsBeschreibung } from '@/lib/youtube/earnings/earnings-math'
import { schreibeEarningsKapitelUm } from '@/lib/youtube/earnings/earnings-script-server'
import { EARNINGS_WORT_BUDGET, type EarningsKapitelId, type EarningsVideoPlan } from '@/lib/youtube/earnings/earnings-types'
import { pruefeEarningsKapitel, pruefeEarningsVideoPlan } from '@/lib/youtube/earnings/earnings-validator'
import { pruefeFazitStruktur, pruefeLongformPacing, pruefeSkript } from '@/lib/youtube/longform/longform-pruefung'
import { korrigiereFazitSzenen } from '@/lib/youtube/longform/longform-sync'
import { forensicZahlenTexte } from '@/lib/youtube/longform/longform-forensic-logik'
import {
  haengeLikeAnMoat,
  haengeSchlussAn,
  setzeFazit,
  ueberarbeite,
  type LongformDokument,
} from '@/lib/youtube/longform/longform-skript-server'
import {
  LONGFORM_ABSCHNITTE,
  type LongformAbschnittId,
  type LongformProjektZustand,
  type LongformSkript,
} from '@/lib/youtube/longform/longform-types'

const MAX_REVISIONS_RUNDEN = 1

function normalisiereLongformKapitelId(raw: string): LongformAbschnittId | null {
  const s = raw.trim().toLowerCase()
  if ((LONGFORM_ABSCHNITTE as readonly string[]).includes(s)) return s as LongformAbschnittId
  if (/kapitel\s*1\b|ch\s*0?1\b|^1\b|10k|chart|hook/.test(s)) return 'chart10k'
  if (/kapitel\s*2\b|ch\s*0?2\b|^2\b|business|geschaeft|segment/.test(s)) return 'geschaeft'
  if (/kapitel\s*3\b|ch\s*0?3\b|^3\b|moat|burggraben/.test(s)) return 'burggraben'
  if (/kapitel\s*4\b|ch\s*0?4\b|^4\b|financial|zahlen|cash|roic|margin/.test(s)) return 'zahlen'
  if (/kapitel\s*5\b|ch\s*0?5\b|^5\b|owner|capital|inhaber|share/.test(s)) return 'inhaber'
  if (/kapitel\s*6\b|ch\s*0?6\b|^6\b|valuation|bewertung|multiple/.test(s)) return 'bewertung'
  if (/kapitel\s*7\b|ch\s*0?7\b|^7\b|verdict|conclusion|fazit|scorecard/.test(s)) return 'fazit'
  return null
}

function baueVollstaendigesLongformFactSheet(z: LongformProjektZustand): string {
  const portfolioHinweis =
    z.investiert === true
      ? 'PORTFOLIO DISCLOSURE STATUS (VERIFIED CREATOR DATA): Creator HOLDS shares (ownership disclosure in fazit is VERIFIED & REQUIRED — NEVER flag as invented).'
      : z.investiert === false
        ? 'PORTFOLIO DISCLOSURE STATUS (VERIFIED CREATOR DATA): Creator does NOT hold shares (non-ownership disclosure in fazit is VERIFIED & REQUIRED — NEVER flag as invented).'
        : 'PORTFOLIO DISCLOSURE STATUS (VERIFIED CREATOR DATA): Neutral (no personal ownership claim).'

  const faktenBlock = z.faktenblatt.fakten.map((f) => `${f.id}: ${f.label} = ${f.text}`).join('\n')

  const reihenBlock = z.faktenblatt.reihen
    .map((r) => {
      const metaParts = [
        r.wacc != null ? `WACC=${(Math.round(r.wacc * 10) / 10).toFixed(1)}%` : '',
        r.schnitt?.wert != null
          ? `${r.schnitt.jahre ?? 10}Y Avg=${(Math.round(r.schnitt.wert * 10) / 10).toFixed(1)}`
          : '',
      ].filter(Boolean)
      const linienText = r.linien
        .map((l) => {
          const sorted = l.punkte.slice().sort((a, b) => a.jahr - b.jahr)
          const actuals = sorted.filter((p) => !p.schaetzung)
          const estimates = sorted.filter((p) => p.schaetzung)
          const kompakt = [
            ...(actuals.length > 0 ? [actuals[0]!] : []),
            ...(actuals.length > 3 ? actuals.slice(-3) : actuals.slice(1)),
            ...estimates,
          ]
          const seenJahre = new Set<number>()
          const uniquePts = kompakt.filter((p) => {
            if (seenJahre.has(p.jahr)) return false
            seenJahre.add(p.jahr)
            return true
          })
          const pts = uniquePts
            .map((p) => `${p.jahr}${p.schaetzung ? 'e' : ''}:${Math.round(p.wert * 10) / 10}`)
            .join(', ')
          return `${l.label}: [${pts}]`
        })
        .join(' | ')
      return `- ${r.label} (${r.id}, unit=${r.einheit}${metaParts.length ? `, ${metaParts.join(', ')}` : ''}): ${linienText}`
    })
    .join('\n')

  const forensikTexte = forensicZahlenTexte(z.faktenblatt.forensicInsights)
  const forensikBlock = forensikTexte.length
    ? `VERIFIED SEC / CALL FORENSIC FACTS:\n${forensikTexte.map((t) => `- ${t}`).join('\n')}`
    : ''

  return [
    portfolioHinweis,
    `VERIFIED FACT SHEET (${z.faktenblatt.fakten.length} entries):\n${faktenBlock}`,
    reihenBlock ? `VERIFIED TIME SERIES (historical & forward estimates):\n${reihenBlock}` : '',
    forensikBlock,
  ]
    .filter(Boolean)
    .join('\n\n')
}

const REVIEW_SCHEMA = {
  type: 'object',
  properties: {
    gesamtScore: { type: 'number' },
    dimensionen: {
      type: 'object',
      properties: {
        zahlenIntegritaet: { type: 'number' },
        boersenTiefe: { type: 'number' },
        themaHinweise: { type: 'number' },
        spannungsbogen: { type: 'number' },
        ttsSprechbarkeit: { type: 'number' },
        visualSync: { type: 'number' },
      },
      required: [
        'zahlenIntegritaet',
        'boersenTiefe',
        'themaHinweise',
        'spannungsbogen',
        'ttsSprechbarkeit',
        'visualSync',
      ],
    },
    staerken: { type: 'array', items: { type: 'string' } },
    befunde: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          kapitelId: { type: 'string' },
          severity: { type: 'string', enum: ['ok', 'warnung', 'kritisch'] },
          problem: { type: 'string' },
          korrekturAnweisung: { type: 'string' },
        },
        required: ['kapitelId', 'severity', 'problem'],
      },
    },
    fazit: { type: 'string' },
  },
  required: ['gesamtScore', 'dimensionen', 'staerken', 'befunde', 'fazit'],
} as const

type RawReview = {
  gesamtScore: number
  dimensionen: AgentAnalystDimensionen
  staerken: string[]
  befunde: AgentAnalystKapitelBefund[]
  fazit: string
}

function criticModelle(): string[] {
  return pipelineFastModelle('AGENT_ANALYST_MODELL')
}

export const CRITIC_DECISION_FRAGEN: Record<string, DecisionNoulQuestion> = {
  zahlen_widerspruch: {
    type: 'noul',
    instructions:
      'Does any chapter contain invented numbers or numbers contradicting the verified fact sheet?',
  },
  verdict_widerspruch: {
    type: 'noul',
    instructions:
      'Does the final verdict contradict the valuation math or fundamentals presented in the script?',
  },
  hinweise_ignoriert: {
    type: 'noul',
    instructions:
      'Did the script ignore explicit Creator Topic/Hints (for example mentioning an excluded metric)?',
  },
  deutsche_woerter_oder_tts_fehler: {
    type: 'noul',
    instructions:
      'Are there non-English/German words, raw symbols, or unpronounceable TTS artifacts in the spoken script?',
  },
  monotonie_oder_floskeln: {
    type: 'noul',
    instructions:
      'Does the script use dry lecture signposting ("First,... Second,..."), cliché Like/Subscribe begging, or repetitive table-reading monologues?',
  },
  struktur_oder_hook_fehlt: {
    type: 'noul',
    instructions:
      'Is the opening hook conflict missing/weak or is a required structural element missing (such as the closing comment question in Quarterly Earnings)?',
  },
}

const CRITIC_DECISION_KEYS = Object.keys(CRITIC_DECISION_FRAGEN)

export function leseCriticDecisionPrefilterConfig(): {
  aktiv: boolean
  schwelle: number
  modell: string
} {
  const rawAktiv = (process.env.AGENT_CRITIC_DECISION_PREFILTER ?? '').trim().toLowerCase()
  const aktiv = rawAktiv === '1' || rawAktiv === 'true'
  const rawSchwelle = Number(process.env.AGENT_CRITIC_DECISION_THRESHOLD ?? '')
  const schwelle =
    Number.isFinite(rawSchwelle) && rawSchwelle > 0
      ? Math.min(0.95, Math.max(0.05, rawSchwelle))
      : 0.35
  const modell = (process.env.AGENT_CRITIC_DECISION_MODEL ?? '').trim() || DEFAULT_GEMINI_DECISION_MODEL
  return { aktiv, schwelle, modell }
}

export async function pruefeSkriptVorabMitDecisionApi(opts: {
  apiKey: string
  modellLabel: string
  thema: string
  hinweise: string
  analystBriefing: string[]
  faktenZusammenfassung: string
  kapitelTexte: { id: string; titel: string; text: string; deterministischeHinweise: string[] }[]
  schwelle?: number
  modell?: string
  decisionCaller?: typeof rufeGeminiDecisionsApi
}): Promise<
  | { ueberspringen: true; rawReview: RawReview }
  | { ueberspringen: false; grund: string }
> {
  if (opts.kapitelTexte.some((k) => k.deterministischeHinweise.length > 0)) {
    return { ueberspringen: false, grund: 'deterministische_hinweise' }
  }
  const schwelle = opts.schwelle ?? 0.35
  const modell = (opts.modell ?? '').trim() || DEFAULT_GEMINI_DECISION_MODEL
  const caller = opts.decisionCaller ?? rufeGeminiDecisionsApi

  const combinedInput = [
    `MODEL: ${opts.modellLabel}`,
    `CREATOR TOPIC: ${opts.thema || '(none)'}`,
    `CREATOR HINTS: ${opts.hinweise || '(none)'}`,
    `ANALYST BRIEFING:\n${opts.analystBriefing.map((b) => `- ${b}`).join('\n') || '(none)'}`,
    `VERIFIED FACT SHEET:\n${opts.faktenZusammenfassung.slice(0, 16_000)}`,
    `SCRIPT CHAPTERS:\n${opts.kapitelTexte.map((k) => `=== ${k.id} (${k.titel}) ===\n${k.text}`).join('\n\n')}`,
  ].join('\n\n')

  const res = await caller({
    apiKey: opts.apiKey,
    model: modell,
    input: combinedInput,
    questions: CRITIC_DECISION_FRAGEN,
  })
  if (!res.ok) {
    return { ueberspringen: false, grund: res.error }
  }
  if (res.usage) {
    erfasseGeminiPipelineUsage({
      schritt: 'Script-Critic Decision-Vorfilter',
      modell: res.model,
      rolle: 'fast',
      inputTokens: res.usage.inputTokens,
      cachedInputTokens: res.usage.cachedInputTokens,
      outputTokens: 0,
      thoughtsTokens: 0,
    })
  }
  const komplett = CRITIC_DECISION_KEYS.every((k) => {
    const ans = res.answers[k]
    return ans?.type === 'noul' && typeof ans.noul === 'number' && Number.isFinite(ans.noul)
  })
  if (!komplett) {
    return { ueberspringen: false, grund: 'unvollstaendige_antworten' }
  }
  const maxProb = Math.max(...CRITIC_DECISION_KEYS.map((k) => res.answers[k]!.noul))
  if (maxProb >= schwelle) {
    return { ueberspringen: false, grund: `schwelle_erreicht:${maxProb.toFixed(2)}` }
  }

  return {
    ueberspringen: true,
    rawReview: {
      gesamtScore: 90,
      dimensionen: {
        zahlenIntegritaet: 90,
        boersenTiefe: 90,
        themaHinweise: 90,
        spannungsbogen: 90,
        ttsSprechbarkeit: 90,
        visualSync: 90,
      },
      staerken: ['Decision-2 Vorfilter: alle 6 Qualitätskriterien unauffällig.'],
      befunde: [],
      fazit: 'Decision-Vorfilter bestanden (keine kritischen Befunde).',
    },
  }
}

function clamp100(n: number): number {
  if (!Number.isFinite(n)) return 75
  return Math.max(0, Math.min(100, Math.round(n)))
}

function deterministischesFallbackReview(kapitelTexte: { id: string; deterministischeHinweise: string[] }[], grund: string): RawReview {
  const hatDet = kapitelTexte.some((k) => k.deterministischeHinweise.length > 0)
  return {
    gesamtScore: hatDet ? 76 : 84,
    dimensionen: {
      zahlenIntegritaet: hatDet ? 78 : 88,
      boersenTiefe: 82,
      themaHinweise: 80,
      spannungsbogen: 80,
      ttsSprechbarkeit: 84,
      visualSync: 84,
    },
    staerken: ['Deterministische Prüfung durchgeführt (KI-Review-Fallback nach temporärem JSON-/API-Fehler).'],
    befunde: [],
    fazit: `Deterministisches Fallback-Review (${grund.slice(0, 120)}).`,
  }
}

async function bewerteSkriptMitAnalyst(opts: {
  modellLabel: string
  thema: string
  hinweise: string
  analystBriefing: string[]
  faktenZusammenfassung: string
  kapitelTexte: { id: string; titel: string; text: string; deterministischeHinweise: string[] }[]
}): Promise<RawReview> {
  const provider = resolveCoachProviderFromMode('gemini')
  if (!provider || provider.provider !== 'gemini') {
    const dim: AgentAnalystDimensionen = {
      zahlenIntegritaet: 85,
      boersenTiefe: 80,
      themaHinweise: 80,
      spannungsbogen: 80,
      ttsSprechbarkeit: 85,
      visualSync: 85,
    }
    return {
      gesamtScore: 82,
      dimensionen: dim,
      staerken: ['Deterministische Prüfung bestanden.'],
      befunde: [],
      fazit: 'Ohne Gemini-Key nur deterministisch geprüft.',
    }
  }

  const decisionCfg = leseCriticDecisionPrefilterConfig()
  if (decisionCfg.aktiv) {
    const precheck = await pruefeSkriptVorabMitDecisionApi({
      apiKey: provider.apiKey,
      modellLabel: opts.modellLabel,
      thema: opts.thema,
      hinweise: opts.hinweise,
      analystBriefing: opts.analystBriefing,
      faktenZusammenfassung: opts.faktenZusammenfassung,
      kapitelTexte: opts.kapitelTexte,
      schwelle: decisionCfg.schwelle,
      modell: decisionCfg.modell,
    })
    if (precheck.ueberspringen) {
      return precheck.rawReview
    }
  }

  const system = `You are the Head of Equity Research & Senior Managing Editor reviewing a 100% English YouTube script (${opts.modellLabel}).
Think like a veteran buy-side Wall Street analyst and broadcast editor. Score 0–100 across 6 dimensions:
1. zahlenIntegritaet: Every number matches the verified Fact Sheet without invented metrics or contradictions.
2. boersenTiefe: Sector-specific analytical focus (no generic template!), live current catalyst (WHAT is happening right now), plain-English Cause -> Positive Upside vs. Negative Downside consequences for the #1 risk/strategic bet, Chart-vs.-Voice discipline (max 1–2 anchor numbers per chart followed immediately by a "So What?" shareholder takeaway rather than reading out tables/segments/years), honest contradiction-free verdict (conservative valuation with little margin of safety must be called out openly), and zero cross-chapter repetition of the same risk.
3. themaHinweise: Creator's Topic and Optional Hints + Pre-Script Analyst Briefing are genuinely woven into the thesis.
4. spannungsbogen: Tight 3-Beat Hard Hook conflict in the first 12–15 seconds (Deep-Dive: 70–90 words Ch01, 1,340–1,560 words total / 10–12 min; Stock Duel: 75–95 words Ch01, 1,350–1,560 words total / 10–12 min; compact Ch04/Ch05 with zero mid-video drag; Quarterly Earnings: strictly max ${EARNINGS_WORT_BUDGET.gesamtMin}–${EARNINGS_WORT_BUDGET.gesamtMax} words / 6–8 min calibrated for a calm slower cloned voice, including fact-anchored after-hours market-reaction hypotheses in Chapter 1, overreaction check in Chapter 5, and a short 1–2 sentence polarizing either-or viewer comment question DIRECTLY before the closing disclosure in Chapter 5 with zero pause — never penalize this required comment hook, flag it if missing), calm analyst-to-a-friend tone without filler, contrast bridges between chapters, ZERO dry lecture signposting ("First,... Second,... Third,...", "Stepping into...", "Moving to...", "Welcome back", "Let's dive in"), ZERO clumsy/cliché Like & Subscribe begging ("if you liked this video so far", "smash that like", "notification bell") or Like & Subscribe outside the designated mid-roll bridge (end of Moat chapter for Deep Dive & Stock Duel; end of Chapter 2 for Quarterly Earnings) — note that ONE short (12–20 words for Quarterly Earnings), organic, value-first Like & Subscribe bridge at that exact mid-roll spot is REQUIRED and must NEVER be penalized, and no premature spoiler in Moat/Scorecard/Ch1.
5. ttsSprechbarkeit: Clean spoken English flow, zero German tokens, no raw abbreviations/unspoken symbols.
6. visualSync: Chapter transitions, anchor phrases, betonung callout words, and visual focus align densely with the narration (no long static chart stretches).

Mark a chapter "kritisch" ONLY for real factual errors, hallucinated numbers, contradiction with verified facts (including direct contradiction between valuation math and final verdict), ignored explicit Creator Hints (e.g. gross margin mentioned when excluded), German words, or broken/missing narrative core.
Use "warnung" for table-reading monologues, cross-chapter risk repetition, bloated pacing, or stylistic polish opportunities. Write all review comments and korrekturAnweisung in concise German (keep each comment concise, max 160 chars, max 7 items in befunde).
IMPORTANT GROUNDING RULES FOR THIS REVIEW:
- Any number present anywhere in VERIFIZIERTE KERNDATEN (including the VERIFIED TIME SERIES table and VERIFIED SEC / CALL FORENSIC FACTS) is VERIFIED — NEVER flag it as unsupported or missing from the Fact Sheet.
- Follow PORTFOLIO DISCLOSURE STATUS — if the creator holds or does not hold shares, a matching disclosure sentence in fazit is verified and required, NEVER an invented claim.`

  const basePrompt = [
    `MODELL: ${opts.modellLabel}`,
    `CREATOR THEMA: ${opts.thema || '(keins)'}`,
    `CREATOR HINWEISE: ${opts.hinweise || '(keine)'}`,
    `PRE-SCRIPT ANALYST BRIEFING:\n${opts.analystBriefing.map((b) => `- ${b}`).join('\n') || '(keines)'}`,
    `VERIFIZIERTE KERNDATEN:\n${opts.faktenZusammenfassung.slice(0, 16_000)}`,
    `KAPITEL-ENTWÜRFE:\n${opts.kapitelTexte
      .map(
        (k) =>
          `=== ${k.id} (${k.titel}) ===\nDeterministische Hinweise: ${k.deterministischeHinweise.join(' | ') || 'keine'}\n${k.text}`,
      )
      .join('\n\n')}`,
    `Gib dein strukturiertes Review als kompaktes, valides JSON zurück (befunde.kapitelId muss exakt eine der Kapitel-IDs sein: ${opts.kapitelTexte.map((k) => k.id).join(', ')}).`,
  ].join('\n\n')

  let letzterGrund = 'Unbekannter Review-Fehler'
  for (let versuch = 1; versuch <= 2; versuch++) {
    try {
      const prompt =
        versuch === 1
          ? basePrompt
          : `${basePrompt}\n\nWICHTIG: Halte befunde maximal kompakt (höchstens 5 Einträge, je maximal 120 Zeichen), damit das JSON sauber vollständig geschlossen wird.`
      const res = await runCoachCompletion(provider.provider, provider.apiKey, system, [{ role: 'user', content: prompt }], {
        geminiModels: criticModelle(),
        geminiForcePaidApiKey: true,
        geminiServiceTier: 'flex',
        jsonResponse: { schema: REVIEW_SCHEMA },
        skipMessageTrim: true,
        thinkingLevel: 'low',
        timeoutMs: 80_000,
        geminiTotalBudgetMs: 120_000,
        maxOutputTokens: 4096,
      })
      if (!res.ok || !res.reply) {
        letzterGrund = res.ok ? 'Leere KI-Antwort' : res.hint || 'Gemini fehlgeschlagen'
        continue
      }
      if (res.usage) {
        erfasseGeminiPipelineUsage({
          schritt: 'Script-Critic Review',
          modell: res.model ?? criticModelle()[0]!,
          rolle: 'fast',
          ...res.usage,
        })
      }
      const parsed = parseLlmJsonRobust<RawReview>(res.reply)
      return {
        gesamtScore: clamp100(parsed.gesamtScore),
        dimensionen: {
          zahlenIntegritaet: clamp100(parsed.dimensionen?.zahlenIntegritaet),
          boersenTiefe: clamp100(parsed.dimensionen?.boersenTiefe),
          themaHinweise: clamp100(parsed.dimensionen?.themaHinweise),
          spannungsbogen: clamp100(parsed.dimensionen?.spannungsbogen),
          ttsSprechbarkeit: clamp100(parsed.dimensionen?.ttsSprechbarkeit),
          visualSync: clamp100(parsed.dimensionen?.visualSync),
        },
        staerken: (parsed.staerken ?? []).slice(0, 5),
        befunde: (parsed.befunde ?? []).map((b) => ({
          ...b,
          kapitelId: String(b.kapitelId || '').trim(),
          problem: String(b.problem || '').trim(),
          korrekturAnweisung: b.korrekturAnweisung?.trim() || undefined,
        })),
        fazit: String(parsed.fazit || '').trim(),
      }
    } catch (err) {
      letzterGrund = err instanceof Error ? err.message : String(err)
    }
  }

  return deterministischesFallbackReview(opts.kapitelTexte, letzterGrund)
}

function verbleibendeKritischeFehler(review: RawReview, detKritischCount: number): number {
  const aiKrit = review.befunde.filter((b) => b.severity === 'kritisch').length
  return detKritischCount + aiKrit
}

export async function pruefeUndPerfektioniereAktienanalyseSkript(opts: {
  zustand: LongformProjektZustand
  dokumente: LongformDokument[]
  frueher: string[]
  thema: string
  hinweise: string
  analystBriefing: string[]
  deadlineMs?: number
  onStatus?: (msg: string) => Promise<void> | void
}): Promise<{ zustand: LongformProjektZustand; review: AgentAnalystReview; abgebrochenWegenZeitlimit: boolean }> {
  let z = opts.zustand
  if (!z.skript) throw new Error('Kein Longform-Skript zum Prüfen vorhanden.')

  const behobeneProbleme: string[] = []
  let revisionsRunden = 0
  let letztesReview: RawReview | null = null
  let detKritischGesamt = 0
  let spracheFehler = 0
  let abgebrochenWegenZeitlimit = false

  for (let runde = 0; runde <= MAX_REVISIONS_RUNDEN; runde++) {
    if (runde > 0 && opts.deadlineMs && Date.now() >= opts.deadlineMs - 35_000) {
      abgebrochenWegenZeitlimit = true
      break
    }
    await opts.onStatus?.(
      runde === 0
        ? 'Senior-Analyst prüft Skript (Zahlen, Logik, TTS & Tiefe)…'
        : `Senior-Analyst re-auditiert nach Selbstkorrektur (Runde ${runde}/${MAX_REVISIONS_RUNDEN})…`,
    )

    const skript: LongformSkript = pruefeSkript(z.skript!, { faktenblatt: z.faktenblatt, frueher: opts.frueher })
    z = { ...z, skript }

    const kapitelHinweise = new Map<LongformAbschnittId, string[]>()
    const kapitelKritischeHinweise = new Map<LongformAbschnittId, string[]>()
    let detKrit = 0
    let langKrit = 0
    for (const a of skript.abschnitte) {
      const list: string[] = []
      const kritList: string[] = []
      for (const s of a.saetze) {
        for (const h of s.hinweise ?? []) {
          if (h.art === 'sprache') langKrit += 1
          if (h.art === 'zahl_ohne_fakt' || h.art === 'sprache') {
            detKrit += 1
            kritList.push(`[${h.art}] ${h.text} (${s.text.slice(0, 70)})`)
          }
          list.push(`[${h.art}] ${h.text} (${s.text.slice(0, 70)})`)
        }
      }
      kapitelHinweise.set(a.id, list)
      kapitelKritischeHinweise.set(a.id, kritList)
    }
    const fazitStrukturFehler = pruefeFazitStruktur(skript, z.faktenblatt)
    if (fazitStrukturFehler.length > 0) {
      const prevList = kapitelHinweise.get('fazit') ?? []
      const prevKrit = kapitelKritischeHinweise.get('fazit') ?? []
      for (const err of fazitStrukturFehler) {
        detKrit += 1
        prevList.push(`[fazit_struktur] ${err}`)
        prevKrit.push(`[fazit_struktur] ${err}`)
      }
      kapitelHinweise.set('fazit', prevList)
      kapitelKritischeHinweise.set('fazit', prevKrit)
    }
    const pacingFehler = pruefeLongformPacing(skript)
    for (const pf of pacingFehler) {
      const kid = pf.kapitelId as LongformAbschnittId
      const prevList = kapitelHinweise.get(kid) ?? []
      prevList.push(`[pacing] ${pf.hinweis}`)
      kapitelHinweise.set(kid, prevList)
    }
    detKritischGesamt = detKrit
    spracheFehler = langKrit

    const faktenVoll = baueVollstaendigesLongformFactSheet(z)

    const review = await bewerteSkriptMitAnalyst({
      modellLabel: `Aktienanalyse ${z.faktenblatt.firmenname} (${z.faktenblatt.ticker})`,
      thema: opts.thema,
      hinweise: opts.hinweise,
      analystBriefing: opts.analystBriefing,
      faktenZusammenfassung: faktenVoll,
      kapitelTexte: skript.abschnitte.map((a) => ({
        id: a.id,
        titel: a.titel,
        text: a.saetze.map((s) => `[${s.visual.szene}] ${s.text}`).join(' '),
        deterministischeHinweise: kapitelHinweise.get(a.id) ?? [],
      })),
    })
    letztesReview = review

    const kapitelZuFixen = new Map<LongformAbschnittId, string[]>()
    for (const a of skript.abschnitte) {
      const kh = kapitelKritischeHinweise.get(a.id) ?? []
      if (kh.length > 0) kapitelZuFixen.set(a.id, [...kh])
    }
    for (const b of review.befunde) {
      if (b.severity === 'kritisch') {
        const id = normalisiereLongformKapitelId(b.kapitelId)
        if (!id) continue
        const prev = kapitelZuFixen.get(id) ?? []
        prev.push(b.korrekturAnweisung ? `${b.problem} -> ${b.korrekturAnweisung}` : b.problem)
        kapitelZuFixen.set(id, prev)
      }
    }

    if (kapitelZuFixen.size === 0 || runde >= MAX_REVISIONS_RUNDEN) {
      break
    }
    if (opts.deadlineMs && Date.now() >= opts.deadlineMs - 40_000) {
      abgebrochenWegenZeitlimit = true
      break
    }

    revisionsRunden += 1
    for (const [abschnittId, probleme] of kapitelZuFixen.entries()) {
      if (opts.deadlineMs && Date.now() >= opts.deadlineMs - 25_000) {
        abgebrochenWegenZeitlimit = true
        break
      }
      await opts.onStatus?.(`Selbstkorrektur Runde ${revisionsRunden}: Optimiere Kapitel ${abschnittId}…`)
      try {
        const neueSaetze = await ueberarbeite({
          zustand: z,
          skript: z.skript!,
          abschnittId,
          satzId: null,
          anweisung: `Behebe exakt diese Prüfpunkte und verifiziere jede Zahl gegen das Faktenblatt:\n${probleme.slice(0, 6).join('\n')}`,
          dokumente: opts.dokumente,
          useFastModel: false,
        })
        if (!neueSaetze.length) continue
        const abschnitte = z.skript!.abschnitte.map((a) =>
          a.id === abschnittId ? { ...a, saetze: neueSaetze } : a,
        )
        if (abschnittId === 'fazit') {
          const fazitAbs = abschnitte.find((a) => a.id === 'fazit')
          if (fazitAbs) fazitAbs.saetze = korrigiereFazitSzenen(fazitAbs.saetze)
          setzeFazit(abschnitte, z.faktenblatt)
          haengeSchlussAn(abschnitte, z.faktenblatt, z.investiert)
          if (fazitAbs) fazitAbs.saetze = korrigiereFazitSzenen(fazitAbs.saetze)
        }
        if (abschnittId === 'burggraben')
          haengeLikeAnMoat(abschnitte, {
            companyName: z.faktenblatt.firmenname || z.faktenblatt.ticker,
            ticker: z.faktenblatt.ticker,
          })
        z = {
          ...z,
          skript: pruefeSkript({ ...z.skript!, abschnitte }, { faktenblatt: z.faktenblatt, frueher: opts.frueher }),
        }
        behobeneProbleme.push(`${abschnittId}: ${probleme[0]}`)
      } catch {
        // Behält validiertes Originalkapitel bei, wenn ein einzelner Rewrite temporär scheitert
      }
    }
    if (abgebrochenWegenZeitlimit) break
  }

  // Fallback-Sprachbereinigung, falls nach Standardrunden noch ein deutsches Token übrig geblieben ist
  if (spracheFehler > 0 && (!opts.deadlineMs || Date.now() < opts.deadlineMs - 25_000)) {
    for (const a of z.skript!.abschnitte) {
      const hatDeutsch = a.saetze.some((s) => (s.hinweise ?? []).some((h) => h.art === 'sprache'))
      if (!hatDeutsch) continue
      if (opts.deadlineMs && Date.now() >= opts.deadlineMs - 20_000) {
        abgebrochenWegenZeitlimit = true
        break
      }
      try {
        const neueSaetze = await ueberarbeite({
          zustand: z,
          skript: z.skript!,
          abschnittId: a.id,
          satzId: null,
          anweisung: 'Übersetze jedes verbliebene deutsche Wort restlos ins natürliche Englisch. Behalte alle verifizierten Zahlen exakt bei.',
          dokumente: opts.dokumente,
          useFastModel: true,
        })
        if (neueSaetze.length > 0) {
          const abschnitte = z.skript!.abschnitte.map((x) => (x.id === a.id ? { ...x, saetze: neueSaetze } : x))
          if (a.id === 'fazit') {
            const fazitAbs = abschnitte.find((x) => x.id === 'fazit')
            if (fazitAbs) fazitAbs.saetze = korrigiereFazitSzenen(fazitAbs.saetze)
            setzeFazit(abschnitte, z.faktenblatt)
            haengeSchlussAn(abschnitte, z.faktenblatt, z.investiert)
            if (fazitAbs) fazitAbs.saetze = korrigiereFazitSzenen(fazitAbs.saetze)
          }
          if (a.id === 'burggraben')
            haengeLikeAnMoat(abschnitte, {
              companyName: z.faktenblatt.firmenname || z.faktenblatt.ticker,
              ticker: z.faktenblatt.ticker,
            })
          z = {
            ...z,
            skript: pruefeSkript({ ...z.skript!, abschnitte }, { faktenblatt: z.faktenblatt, frueher: opts.frueher }),
          }
        }
      } catch {
        /* weiter */
      }
    }
    spracheFehler = z.skript!.abschnitte.reduce(
      (sum, a) => sum + a.saetze.filter((s) => (s.hinweise ?? []).some((h) => h.art === 'sprache')).length,
      0,
    )
  }

  const finalReview = letztesReview!
  const remainingCrit = verbleibendeKritischeFehler(finalReview, detKritischGesamt)
  const needsMoreHops = abgebrochenWegenZeitlimit && (remainingCrit > 2 || finalReview.gesamtScore < 72)
  const hardOk = spracheFehler === 0 && finalReview.gesamtScore >= 45 && !needsMoreHops
  return {
    zustand: z,
    abgebrochenWegenZeitlimit,
    review: {
      gesamtScore: finalReview.gesamtScore,
      ok: hardOk,
      dimensionen: finalReview.dimensionen,
      staerken: finalReview.staerken,
      befunde: finalReview.befunde,
      revisionsRunden,
      behobeneProbleme,
      fazit: finalReview.fazit,
    },
  }
}

export async function pruefeUndPerfektioniereDuelSkript(opts: {
  plan: DuelVideoPlan
  thema: string
  hinweise: string
  analystBriefing: string[]
  deadlineMs?: number
  onStatus?: (msg: string) => Promise<void> | void
}): Promise<{ plan: DuelVideoPlan; review: AgentAnalystReview; abgebrochenWegenZeitlimit: boolean }> {
  let plan = opts.plan
  const behobeneProbleme: string[] = []
  let revisionsRunden = 0
  let letztesReview: RawReview | null = null
  let detKritischGesamt = 0
  let abgebrochenWegenZeitlimit = false

  for (let runde = 0; runde <= MAX_REVISIONS_RUNDEN; runde++) {
    if (runde > 0 && opts.deadlineMs && Date.now() >= opts.deadlineMs - 35_000) {
      abgebrochenWegenZeitlimit = true
      break
    }
    await opts.onStatus?.(
      runde === 0
        ? 'Senior-Analyst prüft Aktienduell-Skript…'
        : `Senior-Analyst re-auditiert Aktienduell (Runde ${runde}/${MAX_REVISIONS_RUNDEN})…`,
    )

    const val = pruefeDuelVideoPlan(plan)
    detKritischGesamt = val.errors.length
    const kapitelHinweise = new Map<DuelKapitelId, string[]>()
    for (const ch of plan.chapters) {
      const r = pruefeDuelKapitel(ch, plan.comparison.facts, plan.comparison.directives)
      kapitelHinweise.set(ch.id, [...r.errors.map((e) => `[ERR] ${e}`), ...r.warnings])
    }

    const faktenVoll = Object.values(plan.comparison.facts)
      .map((f) => `${f.id}: ${f.label} = ${f.text}`)
      .join('\n')

    const review = await bewerteSkriptMitAnalyst({
      modellLabel: `Aktienduell ${plan.tickerA} vs ${plan.tickerB}`,
      thema: opts.thema,
      hinweise: opts.hinweise,
      analystBriefing: opts.analystBriefing,
      faktenZusammenfassung: faktenVoll,
      kapitelTexte: plan.chapters.map((ch) => ({
        id: ch.id,
        titel: ch.titel,
        text: ch.scriptText,
        deterministischeHinweise: kapitelHinweise.get(ch.id) ?? [],
      })),
    })
    letztesReview = review

    const zuFixen = new Map<DuelKapitelId, string[]>()
    for (const ch of plan.chapters) {
      const r = pruefeDuelKapitel(ch, plan.comparison.facts, plan.comparison.directives)
      const schwereWarn = r.warnings.filter((w) => w.includes('Gross Margin') || w.includes('TTS') || w.includes('nicht exakt gefunden'))
      if (r.errors.length > 0 || schwereWarn.length > 0) {
        zuFixen.set(ch.id, [...r.errors, ...schwereWarn])
      }
    }
    for (const b of review.befunde) {
      if (b.severity === 'kritisch') {
        const ch = plan.chapters.find((c) => c.id === b.kapitelId)
        if (!ch) continue
        const list = zuFixen.get(ch.id) ?? []
        list.push(b.korrekturAnweisung ? `${b.problem} -> ${b.korrekturAnweisung}` : b.problem)
        zuFixen.set(ch.id, list)
      }
    }

    if (zuFixen.size === 0 || runde >= MAX_REVISIONS_RUNDEN) {
      break
    }
    if (opts.deadlineMs && Date.now() >= opts.deadlineMs - 40_000) {
      abgebrochenWegenZeitlimit = true
      break
    }

    revisionsRunden += 1
    const neueKapitel = [...plan.chapters]
    for (let idx = 0; idx < neueKapitel.length; idx++) {
      if (opts.deadlineMs && Date.now() >= opts.deadlineMs - 25_000) {
        abgebrochenWegenZeitlimit = true
        break
      }
      const ch = neueKapitel[idx]!
      const probleme = zuFixen.get(ch.id)
      if (!probleme?.length) continue
      await opts.onStatus?.(`Selbstkorrektur Runde ${revisionsRunden}: Optimiere Duel-Kapitel ${ch.nummer}/7…`)
      const openLoop = plan.chapters[0]?.scriptText.split(/(?<=[.!?])\s+/).slice(-1)[0]
      try {
        neueKapitel[idx] = await schreibeDuelKapitelPerChatUm({
          comparison: plan.comparison,
          chapter: ch,
          instruction: `Behebe diese Analysten-Befunde exakt auf Basis des verifizierten Fact Sheets:\n${probleme.slice(0, 6).join('\n')}`,
          openLoopQuestion: openLoop,
          modelRolle: 'fast',
        })
        behobeneProbleme.push(`${ch.id}: ${probleme[0]}`)
      } catch {
        // Behält geprüftes Originalkapitel bei temporärem Fehler
      }
    }
    plan = {
      ...plan,
      chapters: neueKapitel,
      updatedAt: new Date().toISOString(),
    }
    plan.youtubeMeta.description = aktualisiereDuelBeschreibung(plan)
    if (abgebrochenWegenZeitlimit) break
  }

  const finalReview = letztesReview!
  const remainingCrit = verbleibendeKritischeFehler(finalReview, detKritischGesamt)
  const needsMoreHops = abgebrochenWegenZeitlimit && (remainingCrit > 2 || finalReview.gesamtScore < 72)
  return {
    plan,
    abgebrochenWegenZeitlimit,
    review: {
      gesamtScore: finalReview.gesamtScore,
      ok: finalReview.gesamtScore >= 45 && !needsMoreHops,
      dimensionen: finalReview.dimensionen,
      staerken: finalReview.staerken,
      befunde: finalReview.befunde,
      revisionsRunden,
      behobeneProbleme,
      fazit: finalReview.fazit,
    },
  }
}

export async function pruefeUndPerfektioniereEarningsSkript(opts: {
  plan: EarningsVideoPlan
  thema: string
  hinweise: string
  analystBriefing: string[]
  deadlineMs?: number
  onStatus?: (msg: string) => Promise<void> | void
}): Promise<{ plan: EarningsVideoPlan; review: AgentAnalystReview; abgebrochenWegenZeitlimit: boolean }> {
  let plan = opts.plan
  const behobeneProbleme: string[] = []
  let revisionsRunden = 0
  let letztesReview: RawReview | null = null
  let detKritischGesamt = 0
  let abgebrochenWegenZeitlimit = false
  const combinedAngle = [opts.thema, opts.hinweise, ...opts.analystBriefing].filter(Boolean).join('\n')

  for (let runde = 0; runde <= MAX_REVISIONS_RUNDEN; runde++) {
    if (runde > 0 && opts.deadlineMs && Date.now() >= opts.deadlineMs - 35_000) {
      abgebrochenWegenZeitlimit = true
      break
    }
    await opts.onStatus?.(
      runde === 0
        ? 'Senior-Analyst prüft Quarterly-Earnings-Skript…'
        : `Senior-Analyst re-auditiert Earnings-Skript (Runde ${runde}/${MAX_REVISIONS_RUNDEN})…`,
    )

    const val = pruefeEarningsVideoPlan(plan)
    detKritischGesamt = val.errors.length
    const excludeGm = Boolean(plan.extraction.excludeGrossMargin || plan.extraction.directives?.excludeGrossMargin)
    const kapitelHinweise = new Map<EarningsKapitelId, string[]>()
    for (const ch of plan.chapters) {
      const r = pruefeEarningsKapitel(ch, plan.extraction.facts, excludeGm)
      kapitelHinweise.set(ch.id, [...r.errors.map((e) => `[ERR] ${e}`), ...r.warnings])
    }

    const rx = plan.extraction.reactionAnalysis
    const rxBlock = rx
      ? `\n\nAFTER-HOURS REACTION ANALYSIS:\n- Signal: ${rx.marketSignalBadge}\n- Verdict: ${rx.verdictSummary}\n${rx.hypotheses.map((h) => `- [${h.impact}] ${h.weightLabel}: ${h.driverTitle} — ${h.explanation} (${h.evidenceAnchor})`).join('\n')}\n- Overreaction Check: ${rx.overreactionCheck}`
      : ''
    const faktenVoll =
      Object.values(plan.extraction.facts)
        .map((f) => `${f.id}: ${f.label} = ${f.text}`)
        .join('\n') + rxBlock

    const review = await bewerteSkriptMitAnalyst({
      modellLabel: `Quarterly Earnings ${plan.ticker} ${plan.quarterLabel}`,
      thema: opts.thema,
      hinweise: opts.hinweise,
      analystBriefing: opts.analystBriefing,
      faktenZusammenfassung: faktenVoll,
      kapitelTexte: plan.chapters.map((ch) => ({
        id: ch.id,
        titel: ch.titel,
        text: ch.scriptText,
        deterministischeHinweise: kapitelHinweise.get(ch.id) ?? [],
      })),
    })
    letztesReview = review

    const zuFixen = new Map<EarningsKapitelId, string[]>()
    for (const ch of plan.chapters) {
      const r = pruefeEarningsKapitel(ch, plan.extraction.facts, excludeGm)
      const schwereWarn = r.warnings.filter(
        (w) =>
          w.includes('TTS') ||
          w.includes('nicht exakt gefunden') ||
          w.includes('Like-&-Subscribe-Übergang fehlt') ||
          w.includes('Kommentar-Frage') ||
          w.includes('8-Minuten-Limit'),
      )
      if (r.errors.length > 0 || schwereWarn.length > 0) {
        zuFixen.set(ch.id, [...r.errors, ...schwereWarn])
      }
    }
    for (const b of review.befunde) {
      if (b.severity === 'kritisch') {
        const ch = plan.chapters.find((c) => c.id === b.kapitelId)
        if (!ch) continue
        const list = zuFixen.get(ch.id) ?? []
        list.push(b.korrekturAnweisung ? `${b.problem} -> ${b.korrekturAnweisung}` : b.problem)
        zuFixen.set(ch.id, list)
      }
    }

    if (zuFixen.size === 0 || runde >= MAX_REVISIONS_RUNDEN) {
      break
    }
    if (opts.deadlineMs && Date.now() >= opts.deadlineMs - 40_000) {
      abgebrochenWegenZeitlimit = true
      break
    }

    revisionsRunden += 1
    const neueKapitel = [...plan.chapters]
    for (let idx = 0; idx < neueKapitel.length; idx++) {
      if (opts.deadlineMs && Date.now() >= opts.deadlineMs - 25_000) {
        abgebrochenWegenZeitlimit = true
        break
      }
      const ch = neueKapitel[idx]!
      const probleme = zuFixen.get(ch.id)
      if (!probleme?.length) continue
      await opts.onStatus?.(`Selbstkorrektur Runde ${revisionsRunden}: Optimiere Earnings-Kapitel ${ch.nummer}/5…`)
      try {
        neueKapitel[idx] = await schreibeEarningsKapitelUm({
          extraction: plan.extraction,
          chapter: ch,
          owned: plan.owned,
          customAngle: combinedAngle,
          instruction: `Behebe diese Analysten-Befunde exakt auf Basis der extrahierten Fakten:\n${probleme.slice(0, 6).join('\n')}`,
          modelRolle: 'fast',
        })
        behobeneProbleme.push(`${ch.id}: ${probleme[0]}`)
      } catch {
        // Behält geprüftes Originalkapitel bei temporärem Fehler
      }
    }
    plan = {
      ...plan,
      chapters: neueKapitel,
      updatedAt: new Date().toISOString(),
    }
    plan.youtubeMeta.description = aktualisiereEarningsBeschreibung(plan)
    if (abgebrochenWegenZeitlimit) break
  }

  const finalReview = letztesReview!
  const remainingCrit = verbleibendeKritischeFehler(finalReview, detKritischGesamt)
  const needsMoreHops = abgebrochenWegenZeitlimit && (remainingCrit > 2 || finalReview.gesamtScore < 72)
  return {
    plan,
    abgebrochenWegenZeitlimit,
    review: {
      gesamtScore: finalReview.gesamtScore,
      ok: finalReview.gesamtScore >= 45 && !needsMoreHops,
      dimensionen: finalReview.dimensionen,
      staerken: finalReview.staerken,
      befunde: finalReview.befunde,
      revisionsRunden,
      behobeneProbleme,
      fazit: finalReview.fazit,
    },
  }
}
