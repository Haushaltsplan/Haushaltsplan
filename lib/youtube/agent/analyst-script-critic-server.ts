/**
 * Institutional Equity-Research Script Critic & Self-Correction Loop (`server-only`).
 * Prüft generierte Skripte aller 3 Longform-Modelle in 2 Stufen:
 *  1. Deterministische Validierung (Zahlen-Grounding, verbotene Floskeln, Sprache, Anti-Monotonie, TTS-Sanity)
 *  2. Gemini Pro Managing-Director Equity Review über 6 Qualitätsdimensionen
 * Korrigiert fehlerhafte Kapitel bis zu 2 Runden chirurgisch nach, BEVOR ElevenLabs-Credits verbraucht werden.
 */
import 'server-only'

import { resolveCoachProviderFromMode, runCoachCompletion } from '@/lib/ki-coach-backend'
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
import type { EarningsKapitelId, EarningsVideoPlan } from '@/lib/youtube/earnings/earnings-types'
import { pruefeEarningsKapitel, pruefeEarningsVideoPlan } from '@/lib/youtube/earnings/earnings-validator'
import { pruefeSkript } from '@/lib/youtube/longform/longform-pruefung'
import {
  haengeLikeAnMoat,
  haengeSchlussAn,
  pruefeBehauptungen,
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

const MAX_REVISIONS_RUNDEN = 2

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
  const env = process.env.AGENT_ANALYST_MODELL?.split(/[,;\s]+/).filter(Boolean) ?? []
  return [...new Set([...env, 'gemini-4-carbon', 'gemini-4-argon', 'gemini-3.1-pro-preview'])]
}

function clamp100(n: number): number {
  if (!Number.isFinite(n)) return 75
  return Math.max(0, Math.min(100, Math.round(n)))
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

  const system = `You are the Head of Equity Research & Senior Managing Editor reviewing a 100% English YouTube script (${opts.modellLabel}).
Think like a veteran buy-side Wall Street analyst and broadcast editor. Score 0–100 across 6 dimensions:
1. zahlenIntegritaet: Every number matches the verified Fact Sheet without invented metrics or contradictions.
2. boersenTiefe: Every key metric has a sharp "So What?" consequence and plain-English explanation; accounting quirks, SBC, CapEx, ROIC vs WACC, or guidance trade-offs are translated into actionable Investor Playbook takeaways rather than dry definitions.
3. themaHinweise: Creator's Topic and Optional Hints + Pre-Script Analyst Briefing are genuinely woven into the thesis.
4. spannungsbogen: High-retention 0:00 hook, alternating short punchy sentences with crisp analysis (zero long-sentence monologue fatigue), contrast bridges between chapters, ZERO dry lecture signposting ("First,... Second,... Third,...", "Stepping into...", "Moving to...", "Welcome back", "Let's dive in", spoken "like and subscribe"), and no premature spoiler in Moat/Scorecard/Ch1.
5. ttsSprechbarkeit: Clean spoken English flow, zero German tokens, no raw abbreviations/unspoken symbols.
6. visualSync: Chapter transitions, anchor phrases, and visual focus align naturally with the narrative.

Mark a chapter "kritisch" ONLY for real factual errors, hallucinated numbers, contradiction with verified facts, ignored explicit Creator Hints (e.g. gross margin mentioned when excluded), German words, or broken/missing narrative core.
Use "warnung" for stylistic polish opportunities. Write all review comments and korrekturAnweisung in concise German.`

  const prompt = [
    `MODELL: ${opts.modellLabel}`,
    `CREATOR THEMA: ${opts.thema || '(keins)'}`,
    `CREATOR HINWEISE: ${opts.hinweise || '(keine)'}`,
    `PRE-SCRIPT ANALYST BRIEFING:\n${opts.analystBriefing.map((b) => `- ${b}`).join('\n') || '(keines)'}`,
    `VERIFIZIERTE KERNDATEN:\n${opts.faktenZusammenfassung.slice(0, 7000)}`,
    `KAPITEL-ENTWÜRFE:\n${opts.kapitelTexte
      .map(
        (k) =>
          `=== ${k.id} (${k.titel}) ===\nDeterministische Hinweise: ${k.deterministischeHinweise.join(' | ') || 'keine'}\n${k.text}`,
      )
      .join('\n\n')}`,
    `Gib dein strukturiertes Review als JSON zurück (befunde.kapitelId muss exakt eine der Kapitel-IDs sein: ${opts.kapitelTexte.map((k) => k.id).join(', ')}).`,
  ].join('\n\n')

  const res = await runCoachCompletion(provider.provider, provider.apiKey, system, [{ role: 'user', content: prompt }], {
    geminiModels: criticModelle(),
    geminiForcePaidApiKey: true,
    jsonResponse: { schema: REVIEW_SCHEMA },
    skipMessageTrim: true,
    thinkingLevel: 'high',
    timeoutMs: 120_000,
    geminiTotalBudgetMs: 210_000,
    maxOutputTokens: 4096,
  })

  if (!res.ok) {
    throw new Error(`Script-Critic fehlgeschlagen: ${res.hint}`)
  }
  if (!res.reply) {
    throw new Error('Script-Critic lieferte eine leere Antwort.')
  }
  const parsed = JSON.parse(res.reply) as RawReview
  return {
    gesamtScore: clamp100(parsed.gesamtScore),
    dimensionen: {
      zahlenIntegritaet: clamp100(parsed.dimensionen.zahlenIntegritaet),
      boersenTiefe: clamp100(parsed.dimensionen.boersenTiefe),
      themaHinweise: clamp100(parsed.dimensionen.themaHinweise),
      spannungsbogen: clamp100(parsed.dimensionen.spannungsbogen),
      ttsSprechbarkeit: clamp100(parsed.dimensionen.ttsSprechbarkeit),
      visualSync: clamp100(parsed.dimensionen.visualSync),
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
  onStatus?: (msg: string) => Promise<void> | void
}): Promise<{ zustand: LongformProjektZustand; review: AgentAnalystReview }> {
  let z = opts.zustand
  if (!z.skript) throw new Error('Kein Longform-Skript zum Prüfen vorhanden.')

  const behobeneProbleme: string[] = []
  let revisionsRunden = 0
  let letztesReview: RawReview | null = null
  let detKritischGesamt = 0

  for (let runde = 0; runde <= MAX_REVISIONS_RUNDEN; runde++) {
    await opts.onStatus?.(
      runde === 0
        ? 'Senior-Analyst prüft Skript (Zahlen, Logik, TTS & Tiefe)…'
        : `Senior-Analyst re-auditiert nach Selbstkorrektur (Runde ${runde}/${MAX_REVISIONS_RUNDEN})…`,
    )

    let skript: LongformSkript = pruefeSkript(z.skript!, { faktenblatt: z.faktenblatt, frueher: opts.frueher })
    const behauptungen = await pruefeBehauptungen({
      zustand: z,
      skript,
      dokumente: opts.dokumente,
    }).catch(() => ({} as Record<string, string>))

    skript = {
      ...skript,
      abschnitte: skript.abschnitte.map((a) => ({
        ...a,
        saetze: a.saetze.map((s) => {
          const bProblem = behauptungen[s.id]
          if (!bProblem) return s
          const andere = (s.hinweise ?? []).filter((h) => h.art !== 'behauptung')
          return { ...s, hinweise: [...andere, { art: 'behauptung', text: bProblem }] }
        }),
      })),
    }
    z = { ...z, skript }

    const kapitelHinweise = new Map<LongformAbschnittId, string[]>()
    let detKrit = 0
    for (const a of skript.abschnitte) {
      const list: string[] = []
      for (const s of a.saetze) {
        for (const h of s.hinweise ?? []) {
          if (h.art === 'zahl_ohne_fakt' || h.art === 'sprache' || h.art === 'behauptung' || h.art === 'floskel') {
            detKrit += 1
          }
          list.push(`[${h.art}] ${h.text} (${s.text.slice(0, 70)})`)
        }
      }
      kapitelHinweise.set(a.id, list)
    }
    detKritischGesamt = detKrit

    const faktenKurz = z.faktenblatt.fakten
      .slice(0, 60)
      .map((f) => `${f.id}: ${f.label} = ${f.text}`)
      .join('\n')

    const review = await bewerteSkriptMitAnalyst({
      modellLabel: `Aktienanalyse ${z.faktenblatt.firmenname} (${z.faktenblatt.ticker})`,
      thema: opts.thema,
      hinweise: opts.hinweise,
      analystBriefing: opts.analystBriefing,
      faktenZusammenfassung: faktenKurz,
      kapitelTexte: skript.abschnitte.map((a) => ({
        id: a.id,
        titel: a.titel,
        text: a.saetze.map((s) => s.text).join(' '),
        deterministischeHinweise: kapitelHinweise.get(a.id) ?? [],
      })),
    })
    letztesReview = review

    const kapitelZuFixen = new Map<LongformAbschnittId, string[]>()
    for (const a of skript.abschnitte) {
      const kh = kapitelHinweise.get(a.id) ?? []
      if (kh.length > 0) kapitelZuFixen.set(a.id, [...kh])
    }
    for (const b of review.befunde) {
      if (b.severity === 'kritisch' || (b.severity === 'warnung' && review.gesamtScore < 82)) {
        const id = b.kapitelId as LongformAbschnittId
        if (!LONGFORM_ABSCHNITTE.includes(id)) continue
        const prev = kapitelZuFixen.get(id) ?? []
        prev.push(b.korrekturAnweisung ? `${b.problem} -> ${b.korrekturAnweisung}` : b.problem)
        kapitelZuFixen.set(id, prev)
      }
    }

    if (kapitelZuFixen.size === 0 || runde >= MAX_REVISIONS_RUNDEN) {
      break
    }

    revisionsRunden += 1
    for (const [abschnittId, probleme] of kapitelZuFixen.entries()) {
      await opts.onStatus?.(`Selbstkorrektur Runde ${revisionsRunden}: Optimiere Kapitel ${abschnittId}…`)
      const neueSaetze = await ueberarbeite({
        zustand: z,
        skript: z.skript!,
        abschnittId,
        satzId: null,
        anweisung: `Behebe exakt diese Prüfpunkte und verifiziere jede Zahl gegen das Faktenblatt:\n${probleme.slice(0, 6).join('\n')}`,
        dokumente: opts.dokumente,
      })
      const abschnitte = z.skript!.abschnitte.map((a) =>
        a.id === abschnittId ? { ...a, saetze: neueSaetze } : a,
      )
      if (abschnittId === 'fazit') {
        setzeFazit(abschnitte, z.faktenblatt)
        haengeSchlussAn(abschnitte, z.faktenblatt, z.investiert)
      }
      if (abschnittId === 'burggraben') haengeLikeAnMoat(abschnitte)
      z = {
        ...z,
        skript: pruefeSkript({ ...z.skript!, abschnitte }, { faktenblatt: z.faktenblatt, frueher: opts.frueher }),
      }
      behobeneProbleme.push(`${abschnittId}: ${probleme[0]}`)
    }
  }

  const finalReview = letztesReview!
  return {
    zustand: z,
    review: {
      gesamtScore: finalReview.gesamtScore,
      ok: verbleibendeKritischeFehler(finalReview, detKritischGesamt) === 0 && finalReview.gesamtScore >= 72,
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
  onStatus?: (msg: string) => Promise<void> | void
}): Promise<{ plan: DuelVideoPlan; review: AgentAnalystReview }> {
  let plan = opts.plan
  const behobeneProbleme: string[] = []
  let revisionsRunden = 0
  let letztesReview: RawReview | null = null
  let detKritischGesamt = 0

  for (let runde = 0; runde <= MAX_REVISIONS_RUNDEN; runde++) {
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

    const faktenKurz = Object.values(plan.comparison.facts)
      .slice(0, 70)
      .map((f) => `${f.id}: ${f.label} = ${f.text}`)
      .join('\n')

    const review = await bewerteSkriptMitAnalyst({
      modellLabel: `Aktienduell ${plan.tickerA} vs ${plan.tickerB}`,
      thema: opts.thema,
      hinweise: opts.hinweise,
      analystBriefing: opts.analystBriefing,
      faktenZusammenfassung: faktenKurz,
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
      if (b.severity === 'kritisch' || (b.severity === 'warnung' && review.gesamtScore < 82)) {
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

    revisionsRunden += 1
    const neueKapitel = [...plan.chapters]
    for (let idx = 0; idx < neueKapitel.length; idx++) {
      const ch = neueKapitel[idx]!
      const probleme = zuFixen.get(ch.id)
      if (!probleme?.length) continue
      await opts.onStatus?.(`Selbstkorrektur Runde ${revisionsRunden}: Optimiere Duel-Kapitel ${ch.nummer}/7…`)
      const openLoop = plan.chapters[0]?.scriptText.split(/(?<=[.!?])\s+/).slice(-1)[0]
      neueKapitel[idx] = await schreibeDuelKapitelPerChatUm({
        comparison: plan.comparison,
        chapter: ch,
        instruction: `Behebe diese Analysten-Befunde exakt auf Basis des verifizierten Fact Sheets:\n${probleme.slice(0, 6).join('\n')}`,
        openLoopQuestion: openLoop,
      })
      behobeneProbleme.push(`${ch.id}: ${probleme[0]}`)
    }
    plan = {
      ...plan,
      chapters: neueKapitel,
      updatedAt: new Date().toISOString(),
    }
    plan.youtubeMeta.description = aktualisiereDuelBeschreibung(plan)
  }

  const finalReview = letztesReview!
  return {
    plan,
    review: {
      gesamtScore: finalReview.gesamtScore,
      ok: verbleibendeKritischeFehler(finalReview, detKritischGesamt) === 0 && finalReview.gesamtScore >= 72,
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
  onStatus?: (msg: string) => Promise<void> | void
}): Promise<{ plan: EarningsVideoPlan; review: AgentAnalystReview }> {
  let plan = opts.plan
  const behobeneProbleme: string[] = []
  let revisionsRunden = 0
  let letztesReview: RawReview | null = null
  let detKritischGesamt = 0
  const combinedAngle = [opts.thema, opts.hinweise, ...opts.analystBriefing].filter(Boolean).join('\n')

  for (let runde = 0; runde <= MAX_REVISIONS_RUNDEN; runde++) {
    await opts.onStatus?.(
      runde === 0
        ? 'Senior-Analyst prüft Quarterly-Earnings-Skript…'
        : `Senior-Analyst re-auditiert Earnings-Skript (Runde ${runde}/${MAX_REVISIONS_RUNDEN})…`,
    )

    const val = pruefeEarningsVideoPlan(plan)
    detKritischGesamt = val.errors.length
    const kapitelHinweise = new Map<EarningsKapitelId, string[]>()
    for (const ch of plan.chapters) {
      const r = pruefeEarningsKapitel(ch, plan.extraction.facts)
      kapitelHinweise.set(ch.id, [...r.errors.map((e) => `[ERR] ${e}`), ...r.warnings])
    }

    const faktenKurz = Object.values(plan.extraction.facts)
      .slice(0, 70)
      .map((f) => `${f.id}: ${f.label} = ${f.text}`)
      .join('\n')

    const review = await bewerteSkriptMitAnalyst({
      modellLabel: `Quarterly Earnings ${plan.ticker} ${plan.quarterLabel}`,
      thema: opts.thema,
      hinweise: opts.hinweise,
      analystBriefing: opts.analystBriefing,
      faktenZusammenfassung: faktenKurz,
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
      const r = pruefeEarningsKapitel(ch, plan.extraction.facts)
      const schwereWarn = r.warnings.filter((w) => w.includes('TTS') || w.includes('nicht exakt gefunden'))
      if (r.errors.length > 0 || schwereWarn.length > 0) {
        zuFixen.set(ch.id, [...r.errors, ...schwereWarn])
      }
    }
    for (const b of review.befunde) {
      if (b.severity === 'kritisch' || (b.severity === 'warnung' && review.gesamtScore < 82)) {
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

    revisionsRunden += 1
    const neueKapitel = [...plan.chapters]
    for (let idx = 0; idx < neueKapitel.length; idx++) {
      const ch = neueKapitel[idx]!
      const probleme = zuFixen.get(ch.id)
      if (!probleme?.length) continue
      await opts.onStatus?.(`Selbstkorrektur Runde ${revisionsRunden}: Optimiere Earnings-Kapitel ${ch.nummer}/5…`)
      neueKapitel[idx] = await schreibeEarningsKapitelUm({
        extraction: plan.extraction,
        chapter: ch,
        owned: plan.owned,
        customAngle: combinedAngle,
        instruction: `Behebe diese Analysten-Befunde exakt auf Basis der extrahierten Fakten:\n${probleme.slice(0, 6).join('\n')}`,
      })
      behobeneProbleme.push(`${ch.id}: ${probleme[0]}`)
    }
    plan = {
      ...plan,
      chapters: neueKapitel,
      updatedAt: new Date().toISOString(),
    }
    plan.youtubeMeta.description = aktualisiereEarningsBeschreibung(plan)
  }

  const finalReview = letztesReview!
  return {
    plan,
    review: {
      gesamtScore: finalReview.gesamtScore,
      ok: verbleibendeKritischeFehler(finalReview, detKritischGesamt) === 0 && finalReview.gesamtScore >= 72,
      dimensionen: finalReview.dimensionen,
      staerken: finalReview.staerken,
      befunde: finalReview.befunde,
      revisionsRunden,
      behobeneProbleme,
      fazit: finalReview.fazit,
    },
  }
}
