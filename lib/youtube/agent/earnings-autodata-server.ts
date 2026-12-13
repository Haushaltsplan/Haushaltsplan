/**
 * Autonomer Live-Daten-Sammler für das Quarterly-Earnings-Longform-Modell (`server-only`).
 * Holt vollautomatisch ohne manuelle PDFs/Screenshots:
 *  - Aktuelle Unternehmens-/Bewertungsdaten (`holeFrischeUnternehmensdaten`)
 *  - Quartals-Beat/Miss-Historie (Ist vs. Konsens für EPS & Umsatz)
 *  - Forward-Konsens-Schätzungen (nächstes Quartal & Gesamtjahr)
 *  - SEC EDGAR 8-K Item 2.02 (Earnings Press Release) + jüngstes 10-Q / 10-K
 *  - Earnings Call Transkript & Analysten-Q&A
 * und speist damit `extractQuarterlyEarnings`.
 */
import 'server-only'

import { ladeDepotRadarAktien } from '@/lib/portfolio-analyse/depot-gewichte-server'
import { ladeEarningsBeatMissHistorie } from '@/lib/portfolio-analyse/earnings-beat-miss-historie-server'
import { ladeEarningsCallZusammenfassung } from '@/lib/portfolio-analyse/earnings-call-server'
import { ladeEarningsSchaetzungen } from '@/lib/portfolio-analyse/earnings-schaetzungen'
import { ladeFundamentalExportAnreicherung } from '@/lib/portfolio-analyse/fundamentaldaten-export-anreichern-server'
import { ladeFundamentalNews } from '@/lib/portfolio-analyse/fundamentaldaten-news-server'
import {
  ladeSecEdgarBerichteHistorie,
  ladeSecEdgarBerichtVolltext,
} from '@/lib/portfolio-analyse/sec-edgar-filings-server'
import { holeFrischeUnternehmensdaten } from '@/lib/youtube/agent/frische-daten-server'
import { extractQuarterlyEarnings, type EarningsExtractInput } from '@/lib/youtube/earnings/earnings-extractor-server'
import type { EarningsExtraction } from '@/lib/youtube/earnings/earnings-types'
import { extrahiereStrukturAuszug } from '@/lib/youtube/longform/longform-forensic-logik'
import { findeMoatShortLogo } from '@/lib/youtube/moat-short-logo-server'

function parseKursReaktionAusHinweisen(hinweise: string): {
  pct: number | null
  session: 'After-Hours' | 'Pre-Market' | 'Intraday' | 'Close'
} {
  const m = hinweise.match(/([+-]?\d+(?:[.,]\d+)?)\s*%/)
  const pct = m ? Number(m[1]!.replace(',', '.')) : null
  const low = hinweise.toLowerCase()
  const session: 'After-Hours' | 'Pre-Market' | 'Intraday' | 'Close' = low.includes('pre')
    ? 'Pre-Market'
    : low.includes('close') || low.includes('schluss')
      ? 'Close'
      : low.includes('intraday')
        ? 'Intraday'
        : 'After-Hours'
  return { pct: pct != null && Number.isFinite(pct) ? pct : null, session }
}

export async function sammleAutonomeEarningsDaten(opts: {
  ticker: string
  isin?: string | null
  firmenname?: string | null
  quartalHint?: string | null
  thema?: string
  hinweise?: string
}): Promise<{
  extraction: EarningsExtraction
  corpusText: string
  rawInput: EarningsExtractInput
  logoUrl: string | null
  owned: boolean | null
  datenStand: string
  quellenLog: string[]
}> {
  const ticker = opts.ticker.trim().toUpperCase()
  const quellenLog: string[] = []

  const frisch = await holeFrischeUnternehmensdaten({
    ticker,
    isin: opts.isin,
    name: opts.firmenname,
  })
  const paket = frisch.paket
  const resolvedTicker = frisch.ticker
  quellenLog.push(`Fundamentaldaten (${paket.quelle}): ${frisch.firmenname}`)

  const [beatMiss, schaetzungen, secHist, callRes, anreicherung, news, logoUrl, depot] = await Promise.all([
    ladeEarningsBeatMissHistorie({
      ticker: resolvedTicker,
      symbolYahoo: paket.symbolYahoo ?? resolvedTicker,
      isin: frisch.isin,
    }).catch(() => null),
    ladeEarningsSchaetzungen({
      isin: frisch.isin,
      name: frisch.firmenname,
      symbolYahoo: paket.symbolYahoo ?? resolvedTicker,
      symbolCandidates: [resolvedTicker],
    }).catch(() => null),
    ladeSecEdgarBerichteHistorie(resolvedTicker, { max: 8 }).catch(() => null),
    ladeEarningsCallZusammenfassung({ ticker: resolvedTicker, firmenname: frisch.firmenname }).catch(() => null),
    ladeFundamentalExportAnreicherung({ ticker: resolvedTicker }).catch(() => ({
      earningsCalls: null,
      secBerichte: null,
      moatKi: null,
      aktienanalyse: null,
    })),
    ladeFundamentalNews(resolvedTicker, frisch.firmenname).catch(() => []),
    findeMoatShortLogo({
      ticker: resolvedTicker,
      firmenname: frisch.firmenname,
      isin: frisch.isin,
      website: paket.website,
      symbolYahoo: paket.symbolYahoo,
    }).catch(() => null),
    frisch.isin
      ? ladeDepotRadarAktien()
          .then((list) => list.some((d) => d.isin.toUpperCase() === frisch.isin))
          .catch(() => null)
      : Promise.resolve(null),
  ])

  const consensusLines: string[] = [
    `COMPANY: ${frisch.firmenname} (${resolvedTicker}) | Currency: ${paket.waehrung || 'USD'} | Sector: ${paket.sektor || 'N/A'}`,
  ]
  const kurs = paket.keyMetrics.find((m) => m.id === 'kurs')?.zahl
  const fwdPe = paket.keyMetrics.find((m) => m.id === 'ntm_pe')?.zahl
  if (kurs != null) consensusLines.push(`Current Share Price: ${kurs} ${paket.waehrung || 'USD'}`)
  if (fwdPe != null) consensusLines.push(`Current Forward P/E: ${fwdPe.toFixed(1)}x`)

  if (beatMiss?.ok && beatMiss.quartale.length > 0) {
    quellenLog.push(`Beat/Miss-Konsens (${beatMiss.quelle ?? 'live'}): ${beatMiss.quartale.length} Quartale`)
    consensusLines.push(`\n=== REPORTED QUARTERLY ACTUALS VS WALL STREET CONSENSUS (${beatMiss.quelle ?? 'MarketBeat/Finnhub'}) ===`)
    for (const q of beatMiss.quartale.slice(0, 4)) {
      const epsPart = `EPS Actual=${q.eps.ist ?? 'N/A'} vs Consensus=${q.eps.schaetzung ?? 'N/A'} (${q.eps.anzeige ?? 'n/a'})`
      const revPart =
        q.umsatz.ist != null || q.umsatz.schaetzung != null
          ? ` | Revenue Actual=${q.umsatz.ist != null ? `${(q.umsatz.ist / 1e6).toFixed(1)}M` : 'N/A'} vs Consensus=${q.umsatz.schaetzung != null ? `${(q.umsatz.schaetzung / 1e6).toFixed(1)}M` : 'N/A'} (${q.umsatz.anzeige ?? 'n/a'})`
          : ''
      consensusLines.push(`- ${q.quartalLabel}${q.period ? ` (${q.period})` : ''}: ${epsPart}${revPart}`)
    }
  }

  if (schaetzungen) {
    quellenLog.push(`Forward-Schätzungen (${schaetzungen.quelle}) geladen`)
    consensusLines.push('\n=== FORWARD WALL STREET CONSENSUS (NEXT QUARTER & FULL YEAR) ===')
    if (schaetzungen.quartalsPrognose) {
      const qp = schaetzungen.quartalsPrognose
      const qRev = qp.zeilen.find((z) => z.metrik === 'umsatz')
      const qEps = qp.zeilen.find((z) => z.metrik === 'eps')
      consensusLines.push(
        `Next Quarter Consensus (${qp.quartalLabel}): Revenue=${qRev?.schaetzungAnzeige ?? (qRev?.schaetzung != null ? String(qRev.schaetzung) : 'N/A')} | EPS=${qEps?.schaetzungAnzeige ?? (qEps?.schaetzung != null ? String(qEps.schaetzung) : 'N/A')}`,
      )
    } else if (schaetzungen.umsatz.average != null || schaetzungen.eps.average != null) {
      consensusLines.push(
        `Forward Consensus (${schaetzungen.prognosePeriode ?? 'Next Period'}): Revenue=${schaetzungen.umsatz.averageAnzeige ?? 'N/A'} | EPS=${schaetzungen.eps.averageAnzeige ?? 'N/A'}`,
      )
    }
    if (schaetzungen.jahresSchaetzung) {
      const js = schaetzungen.jahresSchaetzung
      consensusLines.push(
        `Full Year ${js.jahrLabel}: Revenue Consensus=${js.umsatz.schaetzungAnzeige ?? (js.umsatz.schaetzung != null ? String(js.umsatz.schaetzung) : 'N/A')} | EPS Consensus=${js.eps.schaetzungAnzeige ?? (js.eps.schaetzung != null ? String(js.eps.schaetzung) : 'N/A')}`,
      )
    }
  }

  if (opts.thema?.trim()) consensusLines.push(`\nCREATOR FOCUS / TOPIC: ${opts.thema.trim()}`)
  if (opts.hinweise?.trim()) consensusLines.push(`CREATOR HINTS: ${opts.hinweise.trim()}`)

  // SEC 8-K Earnings Release + letztes 10-Q/10-K Volltext laden
  const secTextBlocks: string[] = []
  if (secHist?.berichte?.length) {
    const picks = [
      secHist.berichte.find((b) => b.formular === '8-K-ER'),
      secHist.berichte.find((b) => b.formular === '10-Q'),
      secHist.berichte.find((b) => b.formular === '10-K'),
    ].filter((x): x is NonNullable<typeof x> => Boolean(x))

    for (const f of picks.slice(0, 2)) {
      const voll = await ladeSecEdgarBerichtVolltext(resolvedTicker, f.accession).catch(() => null)
      if (voll?.text && voll.text.length > 200) {
        const filingLabel = f.labelOverride?.trim() || `${f.formular} ${f.berichtszeitraum ?? f.filingDatum ?? ''}`.trim()
        quellenLog.push(`SEC ${f.formular} (${f.filingDatum ?? filingLabel})`)
        secTextBlocks.push(
          `=== SEC ${f.formular} (${filingLabel}, filed ${f.filingDatum ?? 'n/a'}) ===\n${extrahiereStrukturAuszug(voll.text, 28_000)}`,
        )
      }
    }
  }

  // Fallback auf DB-SEC-Zusammenfassungen falls Live-SEC leer
  if (!secTextBlocks.length && anreicherung.secBerichte?.berichte?.length) {
    for (const b of anreicherung.secBerichte.berichte.slice(0, 2)) {
      const txt = b.textAuszug || b.zusammenfassung || ''
      if (txt.trim()) {
        quellenLog.push(`SEC Cache ${b.formular} (${b.filingDatum ?? b.label})`)
        secTextBlocks.push(`=== SEC ${b.formular} (${b.label}) ===\n${txt.slice(0, 20_000)}`)
      }
    }
  }

  // Earnings Call Transkript & Summary
  const callBlocks: string[] = []
  const callQuartale: {
    jahr: number
    quartal: number
    label: string
    callDatum?: string | null
    zusammenfassung?: string | null
    transcriptText?: string | null
  }[] = [
    ...(callRes?.quartale ?? []),
    ...(anreicherung.earningsCalls?.quartale ?? []),
  ]
  const seenCall = new Set<string>()
  for (const q of callQuartale) {
    const key = `${q.jahr}-${q.quartal}-${q.label}`
    if (seenCall.has(key)) continue
    seenCall.add(key)
    const parts = [
      q.zusammenfassung ? `Summary:\n${q.zusammenfassung}` : '',
      q.transcriptText ? `Full Transcript:\n${q.transcriptText.slice(0, 48_000)}` : '',
    ].filter(Boolean)
    if (parts.length) {
      quellenLog.push(`Earnings Call (${q.label || `Q${q.quartal} ${q.jahr}`})`)
      callBlocks.push(`=== EARNINGS CALL ${q.label || `Q${q.quartal} ${q.jahr}`} (${q.callDatum ?? ''}) ===\n${parts.join('\n\n')}`)
      if (callBlocks.length >= 2) break
    }
  }

  if (news.length) {
    callBlocks.push(`=== RECENT EARNINGS NEWS ===\n${news.slice(0, 8).map((n) => `- ${n.titel}`).join('\n')}`)
  }

  if (!secTextBlocks.length && !callBlocks.length && !(beatMiss?.ok && beatMiss.quartale.length)) {
    throw new Error(
      `Für ${resolvedTicker} wurden weder SEC-Earnings-Releases (8-K/10-Q), noch ein Earnings-Call-Transkript noch Konsensdaten gefunden.`,
    )
  }

  const combinedTranscript = [...secTextBlocks, ...callBlocks].join('\n\n')
  const consensusText = consensusLines.join('\n')
  const reaction = parseKursReaktionAusHinweisen(opts.hinweise ?? '')

  const rawInput: EarningsExtractInput = {
    tickerHint: resolvedTicker,
    quarterHint: opts.quartalHint?.trim() || beatMiss?.quartale[0]?.quartalLabel || undefined,
    accountingBasisHint: 'Auto',
    stockReactionPct: reaction.pct,
    stockReactionSession: reaction.session,
    consensusText,
    consensusImage: null,
    pdfs: [],
    transcriptText: combinedTranscript,
  }

  const extraction = await extractQuarterlyEarnings(rawInput)
  const corpusText = [consensusText, combinedTranscript].filter(Boolean).join('\n\n')

  return {
    extraction,
    corpusText,
    rawInput,
    logoUrl,
    owned: depot,
    datenStand: frisch.geholtAm,
    quellenLog,
  }
}
