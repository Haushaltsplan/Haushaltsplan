/**
 * Nachkauf-Radar — Deterministische Widerspruchs-Logik (Agent 1, ohne `server-only`).
 *
 * Erkennt harte Konflikte zwischen Scan-Score, SEC-Segment-Margen, Earnings-Sentiment,
 * Deep-Research-Malus, Trim-Signalen und Datenabdeckung — rein regelbasiert (0 €).
 */

import type { NachkaufScanEintrag } from './nachkauf-radar-types'

export type NachkaufWiderspruchSchwere = 'hoch' | 'mittel' | 'hinweis'

export type NachkaufWiderspruchBefund = {
  ticker: string
  quelle: 'deterministisch' | 'ki'
  schwere: NachkaufWiderspruchSchwere
  typ: string
  beschreibung: string
  empfohleneAktion: 'kuerzen' | 'beobachten' | 'pruefen'
}

export type NachkaufWiderspruchAuditBericht = {
  geprueftAm: string
  modell: string | null
  befunde: NachkaufWiderspruchBefund[]
  anzahlHoch: number
  zusammenfassung: string
}

export function erkenneDeterministischeWidersprueche(opts: {
  kaufKandidaten: NachkaufScanEintrag[]
  verkaufKandidaten: NachkaufScanEintrag[]
  beobachtungsKandidaten: NachkaufScanEintrag[]
}): NachkaufWiderspruchBefund[] {
  const befunde: NachkaufWiderspruchBefund[] = []
  const trimByTicker = new Map<string, string>()

  for (const e of opts.verkaufKandidaten) {
    trimByTicker.set(e.ticker.toUpperCase(), e.trimSignal?.aktion ?? 'teilverkauf')
  }
  for (const e of opts.beobachtungsKandidaten) {
    const key = e.ticker.toUpperCase()
    if (!trimByTicker.has(key)) trimByTicker.set(key, e.trimSignal?.aktion ?? 'ueberpruefen')
  }

  for (const e of opts.kaufKandidaten) {
    const ticker = e.ticker.toUpperCase()
    const sec = e.datenSignale?.secKpiKompakt
    const drMalus = e.scoreDetail?.deepResearchMalus ?? 0
    const sentiment = e.datenSignale?.earningsSentimentScore ?? null
    const vollPct = e.scoreDetail?.datenVollstaendigkeitPct ?? 100

    // 1. Harte SEC-Segment-Margen-Kompression trotz Kauf-Kandidatur
    if (sec?.kernSegmentMargeDeltaPp != null && sec.kernSegmentMargeDeltaPp <= -3.0) {
      befunde.push({
        ticker,
        quelle: 'deterministisch',
        schwere: 'hoch',
        typ: 'sec_margen_kompression',
        beschreibung: `Kauf-Kandidat trotz starker SEC-Margenkompression im Kernsegment ${sec.kernSegmentName ?? ''} (${sec.kernSegmentMargeDeltaPp.toFixed(1)} Pp. YoY).`.replace('  ', ' '),
        empfohleneAktion: 'kuerzen',
      })
    } else if (
      sec &&
      sec.operativeNegativCount >= 2 &&
      sec.operativeNegativCount > sec.operativePositivCount
    ) {
      befunde.push({
        ticker,
        quelle: 'deterministisch',
        schwere: 'hoch',
        typ: 'sec_kpi_verschlechterung',
        beschreibung: `Kauf-Kandidat, aber ${sec.operativeNegativCount} verifizierte SEC-MD&A-KPIs drehen negativ (nur ${sec.operativePositivCount} positiv, Stand ${sec.standPeriode}).`,
        empfohleneAktion: 'beobachten',
      })
    }

    // 2. Hoher Scan-Score vs. stark negatives Management-Sentiment / Deep-Research-Malus
    if (e.score >= 76 && (sentiment != null && sentiment <= -25)) {
      befunde.push({
        ticker,
        quelle: 'deterministisch',
        schwere: 'hoch',
        typ: 'sentiment_konflikt',
        beschreibung: `Hoher Scan-Score (${e.score}/100), aber stark negatives Earnings-Call-Sentiment (${sentiment}/100).`,
        empfohleneAktion: 'beobachten',
      })
    }
    if (e.score >= 76 && drMalus <= -6) {
      befunde.push({
        ticker,
        quelle: 'deterministisch',
        schwere: 'hoch',
        typ: 'deep_research_malus',
        beschreibung: `Hoher Scan-Score (${e.score}/100), aber deutlicher Deep-Research-Malus (${drMalus} Punkte).`,
        empfohleneAktion: 'kuerzen',
      })
    }

    // 3. Kauf-Kandidat steht gleichzeitig auf Trim-/Beobachtungsliste
    const aktiveTrimAktion = e.trimSignal?.aktion ?? trimByTicker.get(ticker) ?? null
    if (
      aktiveTrimAktion === 'ueberpruefen' ||
      aktiveTrimAktion === 'teilverkauf' ||
      aktiveTrimAktion === 'vollverkauf'
    ) {
      befunde.push({
        ticker,
        quelle: 'deterministisch',
        schwere: 'hoch',
        typ: 'kauf_vs_trim',
        beschreibung: `Gleichzeitiger Kauf-Kandidat und aktives Trim-/Prüfsignal („${aktiveTrimAktion}“).`,
        empfohleneAktion: aktiveTrimAktion === 'ueberpruefen' ? 'beobachten' : 'kuerzen',
      })
    }

    // 4. Dünne Datenbasis oder fehlendes Deep Research
    if (vollPct < 60) {
      befunde.push({
        ticker,
        quelle: 'deterministisch',
        schwere: 'mittel',
        typ: 'geringe_datenabdeckung',
        beschreibung: `Datenabdeckung nur ${vollPct} % (< 60 %) — erhöhte Unsicherheit für die Euro-Allokation.`,
        empfohleneAktion: 'pruefen',
      })
    }
    if (!e.tiefenAnalyse) {
      befunde.push({
        ticker,
        quelle: 'deterministisch',
        schwere: 'mittel',
        typ: 'deep_research_fehlt',
        beschreibung: `Kein aktuelles Deep-Research-Memo vorhanden — Nachkauf vorerst nur unter Vorbehalt.`,
        empfohleneAktion: 'pruefen',
      })
    }
  }

  return befunde
}

export function dedupliziereWiderspruchBefunde(
  liste: NachkaufWiderspruchBefund[],
): NachkaufWiderspruchBefund[] {
  const rank: Record<NachkaufWiderspruchSchwere, number> = { hoch: 3, mittel: 2, hinweis: 1 }
  const seen = new Set<string>()
  const out: NachkaufWiderspruchBefund[] = []
  for (const b of liste) {
    const key = `${b.ticker.toUpperCase()}::${b.typ.toLowerCase()}::${b.beschreibung.slice(0, 48).toLowerCase()}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ ...b, ticker: b.ticker.toUpperCase() })
  }
  out.sort((a, b) => rank[b.schwere] - rank[a.schwere] || a.ticker.localeCompare(b.ticker))
  return out
}

export function formatiereWiderspruchAuditFuerPrompt(
  bericht: NachkaufWiderspruchAuditBericht | null | undefined,
): string {
  if (!bericht || bericht.befunde.length === 0) {
    return '_Keine Widersprüche zwischen Scan-Score, Deep Research, SEC-KPIs und Trim-Signalen erkannt._'
  }
  const zeilen = bericht.befunde.map((b) => {
    const tag = b.schwere === 'hoch' ? 'HOCH' : b.schwere === 'mittel' ? 'MITTEL' : 'HINWEIS'
    return `- [${tag} · ${b.quelle}] **${b.ticker}** (${b.typ}) → Empfehlung: *${b.empfohleneAktion}*: ${b.beschreibung}`
  })
  return [
    bericht.zusammenfassung,
    '',
    ...zeilen,
    '',
    'PFLICHT: Gehe bei jedem Befund mit Schwere **[HOCH]** explizit darauf ein, ob der Kaufbetrag gekürzt/gestrichen werden sollte oder warum die Evidenz dennoch für Halten/Kaufen reicht.',
  ].join('\n')
}
