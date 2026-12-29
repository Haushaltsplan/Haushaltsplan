/**
 * Autonome Daten-Reparatur & Managing-Director Pre-Flight Briefing (`server-only`).
 * Behebt erkannte Datenfehler (Jahreslücken, Split-Sprünge, Bewertungs-Ausreißer, Segment-Müll,
 * 10/10-Moat-Inflation, Gross-Margin-Sektor-Fallen, Earnings-Re-Extraction) selbstständig vor Skript-Start.
 */
import 'server-only'

import { resolveCoachProviderFromMode, runCoachCompletion } from '@/lib/ki-coach-backend'
import { erfasseGeminiPipelineUsage, pipelineFastModelle } from '@/lib/youtube/gemini-pipeline-config'
import { parseLlmJsonRobust } from '@/lib/youtube/llm-json'
import { recalculateAndGroundDuel, calibrateDuelMoatPillars } from '@/lib/youtube/duel/duel-math'
import type { DuelComparisonData } from '@/lib/youtube/duel/duel-types'
import { extractQuarterlyEarnings, type EarningsExtractInput } from '@/lib/youtube/earnings/earnings-extractor-server'
import { recalculateAndGroundExtraction } from '@/lib/youtube/earnings/earnings-math'
import type { EarningsExtraction } from '@/lib/youtube/earnings/earnings-types'
import {
  auditiereDuelAlsAnalyst,
  auditiereEarningsAlsAnalyst,
  auditiereFaktenblattAlsAnalyst,
} from '@/lib/youtube/agent/analyst-data-auditor'
import type {
  AgentDatenAuditErgebnis,
  AgentDatenReparatur,
} from '@/lib/youtube/agent/types'
import { istUngueltigerSegmentName, LARGE_CAP_YOY_MAX_PCT, LARGE_CAP_YOY_MIN_PCT } from '@/lib/youtube/longform-v2/data-quality-gate'
import { speichereProjekt } from '@/lib/youtube/longform/longform-db-server'
import { haengeRisikoUndFazit } from '@/lib/youtube/longform/longform-fakten'
import { extrahiereForensicInsights } from '@/lib/youtube/longform/longform-forensic-server'
import { moatTexteEnglisch } from '@/lib/youtube/longform/longform-moat-en-server'
import { ergaenzeKapitelAusExport, erneuereChart10k } from '@/lib/youtube/longform/longform-projekt-server'
import { aktienAenderung } from '@/lib/youtube/longform/longform-reihen'
import { bereinigeBewertungsReihen } from '@/lib/youtube/longform/longform-sync'
import type {
  LongformFaktenblatt,
  LongformJahrespunkt,
  LongformProjektZustand,
} from '@/lib/youtube/longform/longform-types'
import { pfeilerAufZielScore, urteilAusMoatScore } from '@/lib/youtube/moat-short-urteil'

const BRIEFING_SCHEMA = {
  type: 'object',
  properties: {
    briefing: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: ['briefing'],
} as const

function geminiModelle(): string[] {
  return [
    ...new Set([
      ...(process.env.AGENT_BRIEFING_MODELL?.split(/[,;\s]+/).filter(Boolean) ?? []),
      ...pipelineFastModelle('AGENT_ANALYST_MODELL'),
    ]),
  ]
}

async function generierePreScriptBriefing(opts: {
  modellLabel: string
  thema: string
  hinweise: string
  zusammenfassung: string
  audit: AgentDatenAuditErgebnis
}): Promise<string[]> {
  const provider = resolveCoachProviderFromMode('gemini')
  if (!provider || provider.provider !== 'gemini') return []

  const system = `You are a Managing Director of Equity Research briefing your lead analyst before writing an institutional YouTube video script (${opts.modellLabel}).
Deliver 4 to 6 razor-sharp, actionable analytical directives in concise German:
- Identify the #1 CURRENT real-world catalyst or market debate happening RIGHT NOW for the stock(s) (latest filings, Earnings Call, CapEx cycle, segment inflection, regulatory overhang).
- Specify the exact CAUSE -> POSITIVE UPSIDE vs. NEGATIVE DOWNSIDE consequence for shareholders of the biggest risk or strategic bet, explained in plain everyday English (zero Wall Street jargon).
- Point out any sector-specific accounting quirks (e.g. financial/payment firms where gross margin is meaningless, CapEx cycles, SBC dilution, currency mismatch, or valuation outliers).
- Specify how to integrate the Creator's Topic and Optional Hints directly into the narrative arc, and tighten Ch01 (<= 90 words) and Ch04/Ch05 (no spreadsheet recitation).`

  const warnungen = opts.audit.punkte
    .filter((p) => p.severity !== 'ok')
    .map((p) => `- [${p.severity.toUpperCase()}] ${p.label}: ${p.detail}`)
    .join('\n')

  const prompt = [
    `MODELL: ${opts.modellLabel}`,
    `THEMA / LEITFRAGE: ${opts.thema || '(Standard-Analyse)'}`,
    `OPTIONALE HINWEISE DES CREATORS: ${opts.hinweise || '(keine)'}`,
    `VERBLEIBENDE AUDIT-HINWEISE:\n${warnungen || '(alle Checks grün)'}`,
    `VERIFIED SUMMARY:\n${opts.zusammenfassung}`,
    `Gib exakt 4–6 präzise Analysten-Direktiven als JSON-Array "briefing" zurück.`,
  ].join('\n\n')

  try {
    const res = await runCoachCompletion(provider.provider, provider.apiKey, system, [{ role: 'user', content: prompt }], {
      geminiModels: geminiModelle(),
      geminiForcePaidApiKey: true,
      geminiServiceTier: 'flex',
      jsonResponse: { schema: BRIEFING_SCHEMA },
      skipMessageTrim: true,
      thinkingLevel: 'low',
      timeoutMs: 60_000,
      maxOutputTokens: 2048,
    })
    if (!res.ok || !res.reply) return []
    if (res.usage) {
      erfasseGeminiPipelineUsage({
        schritt: 'Analyst Briefing',
        modell: res.model ?? geminiModelle()[0]!,
        rolle: 'fast',
        ...res.usage,
      })
    }
    const parsed = parseLlmJsonRobust<{ briefing?: string[] }>(res.reply)
    return (parsed.briefing ?? []).map((s) => s.trim()).filter(Boolean).slice(0, 6)
  } catch {
    return []
  }
}

const SPLIT_FAKTOREN = [2, 3, 4, 5, 10, 15, 20, 25, 40, 50]

function bereinigeSplitSpruengeInAktienReihe(fb: LongformFaktenblatt): {
  fb: LongformFaktenblatt
  beschreibung: string | null
} {
  const idx = fb.reihen.findIndex((r) => r.id === 'aktien')
  if (idx < 0) return { fb, beschreibung: null }
  const reihe = fb.reihen[idx]!
  const linie = reihe.linien[0]
  if (!linie) return { fb, beschreibung: null }

  const pts = [...linie.punkte].sort((a, b) => a.jahr - b.jahr)
  const actuals = pts.filter((p) => !p.schaetzung && p.wert > 0)
  if (actuals.length < 3) return { fb, beschreibung: null }

  let bereinigt = [...pts]
  let aktionInfo: string | null = null

  // Von hinten nach vorne prüfen: falls ein sauberer Split-Sprung (> 2.2x) auftritt, ältere Jahre auf aktuelles Split-Niveau skalieren
  for (let i = actuals.length - 1; i >= 1; i--) {
    const prev = actuals[i - 1]!
    const curr = actuals[i]!
    const ratio = curr.wert / prev.wert
    const inv = prev.wert / curr.wert
    const maxR = Math.max(ratio, inv)
    if (maxR <= 2.2) continue

    const faktorKandidat = SPLIT_FAKTOREN.find((f) => Math.abs(maxR - f) / f <= 0.12)
    if (faktorKandidat) {
      const mul = ratio > 1 ? faktorKandidat : 1 / faktorKandidat
      bereinigt = bereinigt.map((p) =>
        p.jahr <= prev.jahr ? { ...p, wert: Math.round(p.wert * mul * 100) / 100 } : p,
      )
      aktionInfo = `Split-Faktor ${faktorKandidat}:1 vor ${curr.jahr} rückwärts auf aktuelles Niveau normiert`
    } else {
      // Unklarer Strukturbruch (z. B. Spin-off / Fusion): auf das konsistente Suffix ab curr.jahr kürzen
      bereinigt = bereinigt.filter((p) => p.jahr >= curr.jahr)
      aktionInfo = `Unbereinigten Aktiensprung vor ${curr.jahr} (${maxR.toFixed(1)}x) abgeschnitten`
    }
    break
  }

  if (!aktionInfo) return { fb, beschreibung: null }

  const aend = aktienAenderung(bereinigt)
  const neueReihe = {
    ...reihe,
    linien: [{ ...linie, punkte: bereinigt }, ...reihe.linien.slice(1)],
    ...(aend ? { grosseZahl: { text: aend.gross, farbig: (aend.deltaMio <= 0 ? 'gut' : 'schlecht') as 'gut' | 'schlecht' }, kern: aend.label } : {}),
  }
  const neueReihen = fb.reihen.map((r, i) => (i === idx ? neueReihe : r))

  // Zugehörige fakten.* aktualisieren
  const aktClean = bereinigt.filter((p) => !p.schaetzung)
  const erster = aktClean[0]
  const letzter = aktClean[aktClean.length - 1]
  const neueFakten = fb.fakten.map((f) => {
    if (f.id === 'reihe.aktien.anfang' && erster) return { ...f, wert: erster.wert, text: `${Math.round(erster.wert)} million` }
    if (f.id === 'reihe.aktien' && letzter) return { ...f, wert: letzter.wert, text: `${Math.round(letzter.wert)} million` }
    if (f.id === 'reihe.aktien.aenderung' && aend) return { ...f, wert: aend.deltaMio, text: aend.text }
    return f
  })

  return {
    fb: { ...fb, reihen: neueReihen, fakten: neueFakten },
    beschreibung: aktionInfo,
  }
}

function bereinigeBewertungsAusreisser(fb: LongformFaktenblatt): {
  fb: LongformFaktenblatt
  beschreibung: string | null
} {
  let geaendert = false
  let cleanReihen = bereinigeBewertungsReihen(fb.reihen)
  cleanReihen = cleanReihen.map((r) => {
    if (r.id !== 'kgv' && r.id !== 'ev_ebitda') return r
    const linien = r.linien.map((l) => {
      const pts: LongformJahrespunkt[] = l.punkte
      const positives = pts.filter((p) => !p.schaetzung && p.wert > 0).map((p) => p.wert).sort((a, b) => a - b)
      const med = positives.length ? positives[Math.floor(positives.length / 2)]! : null
      const filtered = pts.filter((p) => {
        if (p.schaetzung) return p.wert > 0
        if (p.wert <= 0) {
          geaendert = true
          return false
        }
        if (med && p.wert > Math.max(85, med * 3.2)) {
          geaendert = true
          return false
        }
        return true
      })
      if (filtered.length < 3) return l
      return { ...l, punkte: filtered }
    })
    return { ...r, linien }
  })
  return {
    fb: geaendert ? { ...fb, reihen: cleanReihen } : { ...fb, reihen: cleanReihen },
    beschreibung: geaendert ? 'Negative oder >3,2x Median-Ausreißer aus KGV-/EV-EBITDA-Reihen entfernt' : null,
  }
}

function bereinigeSegmenteImFaktenblatt(fb: LongformFaktenblatt): {
  fb: LongformFaktenblatt
  beschreibung: string | null
} {
  if (!fb.segmente?.eintraege?.length) return { fb, beschreibung: null }
  let changed = false
  const gefiltert = fb.segmente.eintraege
    .filter((s) => {
      if (istUngueltigerSegmentName(s.name)) {
        changed = true
        return false
      }
      return true
    })
    .map((s) => {
      if (s.wachstumPct != null && (s.wachstumPct < LARGE_CAP_YOY_MIN_PCT || s.wachstumPct > LARGE_CAP_YOY_MAX_PCT)) {
        changed = true
        return { ...s, wachstumPct: null }
      }
      return s
    })

  if (!changed) return { fb, beschreibung: null }
  return {
    fb: {
      ...fb,
      segmente: gefiltert.length >= 2 ? { ...fb.segmente, eintraege: gefiltert } : null,
    },
    beschreibung: 'Ungültige Segmentzeilen bzw. extreme YoY-Sprünge bereinigt',
  }
}

function kalibriereMoatImFaktenblatt(fb: LongformFaktenblatt): {
  fb: LongformFaktenblatt
  beschreibung: string | null
} {
  if (!fb.moat || fb.moat.pfeiler.length < 4) return { fb, beschreibung: null }
  const tens = fb.moat.pfeiler.map((p, i) => (p.score >= 10 ? i : -1)).filter((i) => i >= 0)
  if (tens.length <= 1) return { fb, beschreibung: null }

  const keep = tens[0]!
  const neuePfeiler = fb.moat.pfeiler.map((p, i) => (i !== keep && p.score >= 10 ? { ...p, score: 9 } : p))
  const avg = Math.round((neuePfeiler.reduce((s, p) => s + p.score, 0) / neuePfeiler.length) * 10) / 10
  const urteil = urteilAusMoatScore(avg)
  const urteilEn = urteil === 'tief' ? 'wide moat' : urteil === 'moderat' ? 'narrow moat' : 'no moat'

  // Optional auch Scorecard-Moat-Spalte synchronisieren falls vorhanden
  const pfeilerAdjusted = pfeilerAufZielScore(
    neuePfeiler.map((p) => p.score),
    avg,
  )
  const finalPfeiler = neuePfeiler.map((p, i) => ({ ...p, score: pfeilerAdjusted[i] ?? p.score }))

  return {
    fb: {
      ...fb,
      moat: { ...fb.moat, pfeiler: finalPfeiler, score: avg, urteil: urteilEn },
      fakten: fb.fakten.map((f) => (f.id === 'moat.gesamt' ? { ...f, wert: avg, text: `${avg} out of 10` } : f)),
    },
    beschreibung: `10/10-Moat-Inflation auf realistische ${avg}/10 (${urteilEn}) kalibriert`,
  }
}

export async function repariereUndVertiefeFaktenblatt(opts: {
  projektId: string
  zustand: LongformProjektZustand
  ticker: string
  thema: string
  hinweise: string
}): Promise<{
  zustand: LongformProjektZustand
  auditVorher: AgentDatenAuditErgebnis
  auditNachher: AgentDatenAuditErgebnis
  reparaturen: AgentDatenReparatur[]
  analystBriefing: string[]
}> {
  let z = opts.zustand
  const auditVorher = auditiereFaktenblattAlsAnalyst(z.faktenblatt)
  const reparaturen: AgentDatenReparatur[] = []

  const aktionen = new Set(auditVorher.punkte.filter((p) => p.severity !== 'ok' && p.reparaturAktion).map((p) => p.reparaturAktion!))

  if (aktionen.has('reload_chart10k')) {
    try {
      z = await erneuereChart10k(opts.projektId, z)
      reparaturen.push({
        aktion: 'reload_chart10k',
        problem: '10Y Kurs-Historie war lückenhaft',
        loesung: '10-Jahres-Kursreihe & SPY-Benchmark frisch geladen',
        erfolgreich: true,
      })
    } catch (e) {
      reparaturen.push({
        aktion: 'reload_chart10k',
        problem: '10Y Kurs-Historie fehlte',
        loesung: e instanceof Error ? e.message : 'Neuladen fehlgeschlagen',
        erfolgreich: false,
      })
    }
  }

  if (aktionen.has('fill_series_gaps')) {
    const zaehleLuecken = (fb: LongformFaktenblatt): number =>
      fb.reihen.reduce((sum, r) => {
        const jahre = [...new Set(r.linien.flatMap((l) => l.punkte.filter((p) => !p.schaetzung).map((p) => p.jahr)))].sort((a, b) => a - b)
        if (jahre.length < 2) return sum
        const set = new Set(jahre)
        let n = 0
        for (let y = jahre[0]!; y <= jahre[jahre.length - 1]!; y++) if (!set.has(y)) n++
        return sum + n
      }, 0)
    const vorherLuecken = zaehleLuecken(z.faktenblatt)
    try {
      z = await ergaenzeKapitelAusExport(opts.projektId, z)
      z = { ...z, faktenblatt: await moatTexteEnglisch(z.faktenblatt).catch(() => z.faktenblatt) }
      const nachherLuecken = zaehleLuecken(z.faktenblatt)
      const reduziert = nachherLuecken < vorherLuecken || nachherLuecken === 0
      reparaturen.push({
        aktion: 'fill_series_gaps',
        problem: 'Fehlende Zwischenjahre in Finanzreihen',
        loesung: reduziert
          ? nachherLuecken === 0
            ? `Alle ${vorherLuecken} Jahreslücken geschlossen`
            : `Jahreslücken von ${vorherLuecken} auf ${nachherLuecken} reduziert`
          : `Keine zusätzlichen Quellen gefunden (${nachherLuecken} Lücken verbleiben)`,
        erfolgreich: reduziert,
      })
    } catch (e) {
      reparaturen.push({
        aktion: 'fill_series_gaps',
        problem: 'Fehlende Zwischenjahre',
        loesung: e instanceof Error ? e.message : 'Lücken-Füllung fehlgeschlagen',
        erfolgreich: false,
      })
    }
  }

  if (aktionen.has('fix_share_splits')) {
    const res = bereinigeSplitSpruengeInAktienReihe(z.faktenblatt)
    if (res.beschreibung) {
      z = { ...z, faktenblatt: res.fb }
      reparaturen.push({
        aktion: 'fix_share_splits',
        problem: 'Unbereinigter Aktiensplit-Sprung in Share Count',
        loesung: res.beschreibung,
        erfolgreich: true,
      })
    }
  }

  if (aktionen.has('clean_valuation_outliers')) {
    const res = bereinigeBewertungsAusreisser(z.faktenblatt)
    if (res.beschreibung) {
      z = { ...z, faktenblatt: res.fb }
      reparaturen.push({
        aktion: 'clean_valuation_outliers',
        problem: 'Verzerrende Bewertungs-Ausreißer in KGV / EV-EBITDA',
        loesung: res.beschreibung,
        erfolgreich: true,
      })
    }
  }

  if (aktionen.has('clean_segments')) {
    const res = bereinigeSegmenteImFaktenblatt(z.faktenblatt)
    if (res.beschreibung) {
      z = { ...z, faktenblatt: res.fb }
      reparaturen.push({
        aktion: 'clean_segments',
        problem: 'Segment-Müll oder extremes YoY-Wachstum',
        loesung: res.beschreibung,
        erfolgreich: true,
      })
    }
  }

  if (aktionen.has('calibrate_moat')) {
    const res = kalibriereMoatImFaktenblatt(z.faktenblatt)
    if (res.beschreibung) {
      z = { ...z, faktenblatt: res.fb }
      reparaturen.push({
        aktion: 'calibrate_moat',
        problem: 'Mehrfache 10/10-Moat-Bewertung',
        loesung: res.beschreibung,
        erfolgreich: true,
      })
    }
  }

  if (aktionen.has('refresh_forensic')) {
    try {
      const fi = await extrahiereForensicInsights({ ticker: opts.ticker, faktenblatt: z.faktenblatt })
      if (fi) {
        z = { ...z, faktenblatt: { ...z.faktenblatt, forensicInsights: fi } }
        reparaturen.push({
          aktion: 'refresh_forensic',
          problem: 'SEC-Forensik-Insights fehlten',
          loesung: 'Aktuelle 10-K/10-Q & Call-Forensik extrahiert',
          erfolgreich: true,
        })
      }
    } catch {
      /* optional */
    }
  }

  z = { ...z, faktenblatt: haengeRisikoUndFazit(z.faktenblatt) }
  if (reparaturen.some((r) => r.erfolgreich)) {
    await speichereProjekt(opts.projektId, z).catch(() => undefined)
  }

  const auditNachher = auditiereFaktenblattAlsAnalyst(z.faktenblatt)
  const summary = [
    `Unternehmen: ${z.faktenblatt.firmenname} (${z.faktenblatt.ticker}) | Sektor: ${z.faktenblatt.sektor ?? 'N/A'}`,
    `Moat: ${z.faktenblatt.moat?.score ?? 'n/a'}/10 (${z.faktenblatt.moat?.urteil ?? 'n/a'})`,
    `Segmente: ${(z.faktenblatt.segmente?.eintraege ?? []).map((s) => `${s.name} ${s.anteilPct}%`).join(', ') || 'keine'}`,
    `5Y Renditespanne: ${z.faktenblatt.renditeSpanne5J ? `Base ${z.faktenblatt.renditeSpanne5J.baseCagrPct}% / Bull ${z.faktenblatt.renditeSpanne5J.bullCagrPct}%` : 'n/a'}`,
  ].join('\n')

  const analystBriefing = await generierePreScriptBriefing({
    modellLabel: 'Aktienanalyse (13–15 Min Deep-Dive)',
    thema: opts.thema,
    hinweise: opts.hinweise,
    zusammenfassung: summary,
    audit: auditNachher,
  })

  return { zustand: z, auditVorher, auditNachher, reparaturen, analystBriefing }
}

export async function repariereUndVertiefeDuel(opts: {
  comparison: DuelComparisonData
  thema: string
  hinweise: string
}): Promise<{
  comparison: DuelComparisonData
  auditVorher: AgentDatenAuditErgebnis
  auditNachher: AgentDatenAuditErgebnis
  reparaturen: AgentDatenReparatur[]
  analystBriefing: string[]
}> {
  let cmp = opts.comparison
  const auditVorher = auditiereDuelAlsAnalyst(cmp)
  const reparaturen: AgentDatenReparatur[] = []

  const aktionen = new Set(auditVorher.punkte.filter((p) => p.severity !== 'ok' && p.reparaturAktion).map((p) => p.reparaturAktion!))

  if (aktionen.has('enable_exclude_gross_margin')) {
    cmp = {
      ...cmp,
      directives: { ...cmp.directives, excludeGrossMargin: true },
    }
    reparaturen.push({
      aktion: 'enable_exclude_gross_margin',
      problem: 'Bruttomarge bei Finanz-/Payment-Wert nicht sinnvoll vergleichbar',
      loesung: 'excludeGrossMargin automatisch aktiviert, Fokus auf EBIT-/Netto-/FCF-Marge',
      erfolgreich: true,
    })
  }

  if (aktionen.has('calibrate_duel_moat')) {
    const cal = calibrateDuelMoatPillars({
      pillarsA: cmp.companyA.moat.pillars,
      pillarsB: cmp.companyB.moat.pillars,
    })
    cmp = {
      ...cmp,
      companyA: { ...cmp.companyA, moat: { ...cmp.companyA.moat, pillars: cal.pillarsA } },
      companyB: { ...cmp.companyB, moat: { ...cmp.companyB.moat, pillars: cal.pillarsB } },
    }
    reparaturen.push({
      aktion: 'calibrate_duel_moat',
      problem: '10/10-Moat-Inflation im Duell erkannt',
      loesung: 'Moat-Säulen deterministisch geglättet (max. eine 10/10 pro Firma)',
      erfolgreich: true,
    })
  }

  cmp = recalculateAndGroundDuel(cmp)
  const auditNachher = auditiereDuelAlsAnalyst(cmp)

  const summary = [
    `Duell: ${cmp.companyA.companyName} (${cmp.companyA.ticker}, ${cmp.companyA.currency}) vs. ${cmp.companyB.companyName} (${cmp.companyB.ticker}, ${cmp.companyB.currency})`,
    `10Y Backtest: ${cmp.companyA.ticker} $${Math.round(cmp.companyA.backtest.endUsd)} (${cmp.companyA.backtest.cagrPct}% CAGR) vs. ${cmp.companyB.ticker} $${Math.round(cmp.companyB.backtest.endUsd)} (${cmp.companyB.backtest.cagrPct}% CAGR)`,
    `Moat: ${cmp.companyA.ticker} ${cmp.companyA.moat.averageScore}/10 vs. ${cmp.companyB.ticker} ${cmp.companyB.moat.averageScore}/10`,
    `Scorecard: ${cmp.companyA.ticker} ${cmp.companyA.scorecard100.total}/100 vs. ${cmp.companyB.ticker} ${cmp.companyB.scorecard100.total}/100`,
    `excludeGrossMargin: ${cmp.directives?.excludeGrossMargin ? 'JA' : 'NEIN'}`,
  ].join('\n')

  const analystBriefing = await generierePreScriptBriefing({
    modellLabel: 'Aktienduell (Head-to-Head 13–15 Min)',
    thema: opts.thema,
    hinweise: opts.hinweise,
    zusammenfassung: summary,
    audit: auditNachher,
  })

  return { comparison: cmp, auditVorher, auditNachher, reparaturen, analystBriefing }
}

export async function repariereUndVertiefeEarnings(opts: {
  extraction: EarningsExtraction
  corpusText: string
  rawInput: EarningsExtractInput
  thema: string
  hinweise: string
}): Promise<{
  extraction: EarningsExtraction
  auditVorher: AgentDatenAuditErgebnis
  auditNachher: AgentDatenAuditErgebnis
  reparaturen: AgentDatenReparatur[]
  analystBriefing: string[]
}> {
  let ex = recalculateAndGroundExtraction(opts.extraction, opts.corpusText)
  const auditVorher = auditiereEarningsAlsAnalyst(ex)
  const reparaturen: AgentDatenReparatur[] = []

  const needsReextract = auditVorher.punkte.some((p) => p.severity !== 'ok' && p.reparaturAktion === 'reextract_earnings')
  if (needsReextract) {
    const probleme = auditVorher.punkte
      .filter((p) => p.severity !== 'ok')
      .map((p) => `${p.label}: ${p.detail}`)
      .join(' | ')
    try {
      const erneut = await extractQuarterlyEarnings({
        ...opts.rawInput,
        consensusText: [
          opts.rawInput.consensusText ?? '',
          `\nSELF-CORRECTION AUDIT DIAGNOSTICS (FIX THESE EXACT ISSUES):\n${probleme}\nEnsure consensusValue & actualValue use the exact same unit (money_b vs money_m vs eps) and exact same currency, and copy evidenceQuote verbatim from the text.`,
        ]
          .filter(Boolean)
          .join('\n'),
      })
      const regrounded = recalculateAndGroundExtraction(erneut, opts.corpusText)
      const probeAudit = auditiereEarningsAlsAnalyst(regrounded)
      if (probeAudit.score >= auditVorher.score) {
        ex = regrounded
        reparaturen.push({
          aktion: 'reextract_earnings',
          problem: probleme,
          loesung: `Gezielte Re-Extraktion verbesserte Audit-Score von ${auditVorher.score} auf ${probeAudit.score}/100`,
          erfolgreich: true,
        })
      } else {
        reparaturen.push({
          aktion: 'reextract_earnings',
          problem: probleme,
          loesung: 'Re-Extraktion lieferte keinen höheren Score; Ausgangs-Extraktion beibehalten',
          erfolgreich: false,
        })
      }
    } catch (e) {
      reparaturen.push({
        aktion: 'reextract_earnings',
        problem: probleme,
        loesung: e instanceof Error ? e.message : 'Re-Extraktion fehlgeschlagen',
        erfolgreich: false,
      })
    }
  }

  const auditNachher = auditiereEarningsAlsAnalyst(ex)
  const rxLine = ex.reactionAnalysis
    ? `After-Hours Reaction: ${ex.reactionAnalysis.marketSignalBadge} — ${ex.reactionAnalysis.verdictSummary}`
    : ''
  const summary = [
    `${ex.companyName} (${ex.ticker}) ${ex.quarterLabel} (${ex.currency}, ${ex.accountingBasisDefault})`,
    `Headlines: ${ex.headlineMetrics.map((m) => `${m.label}: ${m.actualDisplay} vs ${m.consensusDisplay} (${m.status})`).join(' | ')}`,
    `Focus KPIs: ${ex.focusKpis.map((k) => `${k.name}: ${k.actualDisplay}`).join(' | ')}`,
    `Guidance: ${ex.guidance.guidanceVerdict ?? ex.guidance.direction} (${ex.guidance.guidanceDisplay} vs ${ex.guidance.consensusDisplay})`,
    rxLine,
  ]
    .filter(Boolean)
    .join('\n')

  const analystBriefing = await generierePreScriptBriefing({
    modellLabel: 'Quarterly Earnings (6–8 Min, 740–900 Wörter)',
    thema: opts.thema,
    hinweise: opts.hinweise,
    zusammenfassung: summary,
    audit: auditNachher,
  })

  return { extraction: ex, auditVorher, auditNachher, reparaturen, analystBriefing }
}
