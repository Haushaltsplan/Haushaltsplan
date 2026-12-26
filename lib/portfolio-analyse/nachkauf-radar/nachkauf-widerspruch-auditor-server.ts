/**
 * Nachkauf-Radar — Widerspruchs-Auditor (Agent 1, `server-only`, vor Stufe C Kaufempfehlung).
 *
 * Prüft rein qualitativ über alle Quellen hinweg (Scan-Score vs. Deep Research vs.
 * Earnings-Call-Sentiment vs. SEC-Segment-Margen vs. Trim-Signale), ob Widersprüche bestehen.
 * Ändert NIEMALS selbstständig Euro-Beträge — gibt strukturierte Prüfbefunde zurück.
 * Fail-open: Bei KI-Timeout/Fehler bleibt der deterministische Bericht vollständig erhalten.
 */

import 'server-only'

import {
  geminiPaidFlashModelKandidaten,
  resolveCoachProviderFromMode,
  runCoachCompletion,
} from '@/lib/ki-coach-backend'
import { parseLlmJsonRobust } from '@/lib/youtube/llm-json'
import type { NachkaufScanEintrag } from './nachkauf-radar-types'
import {
  dedupliziereWiderspruchBefunde,
  erkenneDeterministischeWidersprueche,
  type NachkaufWiderspruchAuditBericht,
  type NachkaufWiderspruchBefund,
} from './nachkauf-widerspruch-logik'

const AUDIT_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    zusammenfassung: { type: 'string' },
    befunde: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          ticker: { type: 'string' },
          schwere: { type: 'string', enum: ['hoch', 'mittel', 'hinweis'] },
          typ: { type: 'string' },
          beschreibung: { type: 'string' },
          empfohleneAktion: { type: 'string', enum: ['kuerzen', 'beobachten', 'pruefen'] },
        },
        required: ['ticker', 'schwere', 'typ', 'beschreibung', 'empfohleneAktion'],
      },
    },
  },
  required: ['zusammenfassung', 'befunde'],
}

function kompakteEintragSicht(e: NachkaufScanEintrag, rolle: 'kauf' | 'verkauf' | 'beobachtung') {
  return {
    rolle,
    ticker: e.ticker,
    name: e.name,
    ampel: e.ampel,
    score: e.score,
    datenVollstaendigkeitPct: e.scoreDetail?.datenVollstaendigkeitPct ?? null,
    deepResearchMalus: e.scoreDetail?.deepResearchMalus ?? 0,
    earningsSentimentScore: e.datenSignale?.earningsSentimentScore ?? null,
    sellTriggerOk: e.sellTriggerOk,
    trimSignal: e.trimSignal ? { aktion: e.trimSignal.aktion, dringlichkeit: e.trimSignal.dringlichkeit, grund: e.trimSignal.grund } : null,
    secKpi: e.datenSignale?.secKpiKompakt
      ? {
          standPeriode: e.datenSignale.secKpiKompakt.standPeriode,
          kernSegmentName: e.datenSignale.secKpiKompakt.kernSegmentName,
          kernSegmentMargePct: e.datenSignale.secKpiKompakt.kernSegmentMargePct,
          kernSegmentMargeDeltaPp: e.datenSignale.secKpiKompakt.kernSegmentMargeDeltaPp,
          operativePositivCount: e.datenSignale.secKpiKompakt.operativePositivCount,
          operativeNegativCount: e.datenSignale.secKpiKompakt.operativeNegativCount,
        }
      : null,
    kiBegruendung: e.kiBegruendung?.slice(0, 320) ?? null,
    deepResearchAuszug: e.tiefenAnalyse?.memo?.slice(0, 750) ?? null,
  }
}

export async function pruefeNachkaufWidersprueche(opts: {
  kaufKandidaten: NachkaufScanEintrag[]
  verkaufKandidaten: NachkaufScanEintrag[]
  beobachtungsKandidaten: NachkaufScanEintrag[]
}): Promise<NachkaufWiderspruchAuditBericht> {
  const geprueftAm = new Date().toISOString()
  const detBefunde = erkenneDeterministischeWidersprueche(opts)

  const alleKandidaten = [
    ...opts.kaufKandidaten.slice(0, 8).map((e) => kompakteEintragSicht(e, 'kauf')),
    ...opts.verkaufKandidaten.slice(0, 5).map((e) => kompakteEintragSicht(e, 'verkauf')),
    ...opts.beobachtungsKandidaten.slice(0, 5).map((e) => kompakteEintragSicht(e, 'beobachtung')),
  ]

  const buildReport = (
    befunde: NachkaufWiderspruchBefund[],
    modell: string | null,
    zusammenfassung?: string,
  ): NachkaufWiderspruchAuditBericht => {
    const clean = dedupliziereWiderspruchBefunde(befunde)
    const anzahlHoch = clean.filter((b) => b.schwere === 'hoch').length
    return {
      geprueftAm,
      modell,
      befunde: clean,
      anzahlHoch,
      zusammenfassung:
        zusammenfassung?.trim() ||
        (clean.length === 0
          ? 'Keine quellenübergreifenden Widersprüche erkannt.'
          : `${clean.length} Prüfbefund(e) erkannt (${anzahlHoch}× Schwere HOCH).`),
    }
  }

  if (alleKandidaten.length === 0) {
    return buildReport(detBefunde, null)
  }

  const provider = resolveCoachProviderFromMode('gemini')
  if (!provider || provider.provider !== 'gemini') {
    return buildReport(detBefunde, null)
  }

  try {
    const system = `Du bist ein unabhängiger Risiko- & Konsistenz-Prüfer (Red-Team-Auditor) für ein langfristiges Qualitätsaktien-Depot.
Prüfe AUSSCHLIESSLICH auf echte Widersprüche zwischen Quellen (z. B. hoher Scan-Score/grüne Ampel vs. warnendes Deep-Research-Memo, fallende SEC-Segment-Margen, negatives Call-Sentiment oder Trim-Signal).
REGELN:
- Erfinde KEINE Zahlen, Kurse oder neuen Kennzahlen.
- Melde nur echte, quellenbelegte Spannungen (max. 6 Befunde insgesamt). Wenn alles konsistent ist, gib ein leeres Array \`befunde\` zurück.
- Sprache: Deutsch, knapp und präzise.`

    const user = [
      'KANDIDATEN (JSON):',
      JSON.stringify(alleKandidaten),
      '',
      'BEREITS DETERMINISTISCH ERKANNTE BEFUNDE (nicht 1:1 doppeln, nur neue qualitative Widersprüche ergänzen):',
      JSON.stringify(detBefunde),
    ].join('\n')

    const res = await runCoachCompletion(
      provider.provider,
      provider.apiKey,
      system,
      [{ role: 'user', content: user }],
      {
        geminiModels: geminiPaidFlashModelKandidaten(),
        geminiForcePaidApiKey: true,
        geminiServiceTier: 'flex',
        thinkingLevel: 'low',
        jsonResponse: { schema: AUDIT_SCHEMA },
        skipMessageTrim: true,
        temperature: 0.15,
        maxOutputTokens: 2_048,
        timeoutMs: 35_000,
        geminiTotalBudgetMs: 45_000,
      },
    )

    if (!res.ok || !res.reply?.trim()) {
      return buildReport(detBefunde, null)
    }

    const parsed = parseLlmJsonRobust<{
      zusammenfassung?: string
      befunde?: Array<{
        ticker?: string
        schwere?: 'hoch' | 'mittel' | 'hinweis'
        typ?: string
        beschreibung?: string
        empfohleneAktion?: 'kuerzen' | 'beobachten' | 'pruefen'
      }>
    }>(res.reply)

    const validTickers = new Set(alleKandidaten.map((k) => k.ticker.toUpperCase()))
    const kiBefunde: NachkaufWiderspruchBefund[] = (parsed.befunde ?? [])
      .filter((b) => b.ticker && validTickers.has(b.ticker.toUpperCase()) && b.beschreibung?.trim())
      .slice(0, 6)
      .map((b) => ({
        ticker: b.ticker!.toUpperCase(),
        quelle: 'ki' as const,
        schwere: b.schwere === 'hoch' || b.schwere === 'mittel' ? b.schwere : 'hinweis',
        typ: (b.typ ?? 'quellen_widerspruch').trim().slice(0, 48),
        beschreibung: b.beschreibung!.trim().slice(0, 320),
        empfohleneAktion:
          b.empfohleneAktion === 'kuerzen' || b.empfohleneAktion === 'beobachten'
            ? b.empfohleneAktion
            : 'pruefen',
      }))

    return buildReport([...detBefunde, ...kiBefunde], res.model ?? 'gemini-3.8-flash', parsed.zusammenfassung)
  } catch {
    return buildReport(detBefunde, null)
  }
}
