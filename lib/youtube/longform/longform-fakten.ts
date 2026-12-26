/**
 * Faktenblatt: jede Zahl, die im Video vorkommen darf, rechnet der Code — nie die KI.
 * Fehlt ein Wert, fehlt der Fakt. Es wird nichts geschätzt.
 */
import { baueScorecard } from '@/lib/portfolio-analyse/fundamentaldaten-scorecard'
import type { FundamentaldatenPaket } from '@/lib/portfolio-analyse/fundamentaldaten-types'
import { gesamtScoreAusPfeilern, type MoatKiBewertung } from '@/lib/portfolio-analyse/moat-ki-types'
import {
  baueSecKpiYoutubeBlock,
  baueVerifizierteSecKpiSummary,
} from '@/lib/portfolio-analyse/sec-company-kpis-summary'
import type { SecCompanyKpisPaket } from '@/lib/portfolio-analyse/sec-company-kpis-types'
import { istMuellSegmentName, sektorBrancheEnglisch } from '@/lib/youtube/longform/longform-en'
import { bereinigeFirmenname, bewertungsFazitAusForward, moatStatusTitelAusScore } from '@/lib/youtube/longform/longform-sync'
import { berechneRenditeSpanne5J } from '@/lib/youtube/longform/longform-forensic-logik'
import { pruefeDatenQualitaetFaktenblatt, waehleVerifizierteSegmente } from '@/lib/youtube/longform-v2/data-quality-gate'
import { monatJahr, moatTextEnglisch, multiple, pct, scorecardTextEnglisch, usd } from '@/lib/youtube/longform/longform-format'
import { metrikenAusPaket } from '@/lib/youtube/moat-short-zahlen'
import { pfeilerAufZielScore } from '@/lib/youtube/moat-short-urteil'
import { faktenAusReihen, reihenAusZeilen } from '@/lib/youtube/longform/longform-reihen'
import {
  LONGFORM_INVEST_USD,
  type LongformChart10k,
  type LongformFakt,
  type LongformFaktenblatt,
  type LongformMoat,
  type LongformScorecardSpalte,
  type LongformSegmentEintrag,
  type LongformSegmente,
} from '@/lib/youtube/longform/longform-types'
import type { SecSegmentEintrag, SecSegmentHistorie } from '@/lib/portfolio-analyse/fundamentaldaten-erweitert-types'

const PFEILER_LABEL: Record<string, string> = {
  preissetzungsmacht: 'Pricing power',
  replikationsbarriere: 'Hard to copy',
  wechselkosten: 'Switching costs',
  marktdichte: 'Market control',
}

const URTEIL_EN: Record<string, string> = {
  tief: 'wide moat',
  moderat: 'narrow moat',
  schwach: 'no moat',
  unklar: 'unclear moat',
}

const BALKEN_EN: Record<string, string> = {
  gewinnstabilitaet: 'Earnings stability',
  gewinnwachstum: 'Earnings growth',
  umsatzwachstum: 'Revenue growth',
  tilgungsjahre: 'Years to repay debt',
  discount: 'Discount',
  dividendenrendite: 'Dividend yield',
  dividendenstabilitaet: 'Dividend stability',
  dividendenwachstum: 'Dividend growth',
  ausschuettung: 'Payout ratio',
  fcfDeckung: 'FCF coverage',
  zinsdeckung: 'Interest coverage',
  fcfConversion: 'FCF conversion',
  verwaesserung: 'Share count p.a.',
  fwdWachstum: 'Exp. EPS growth',
  nrr: 'Net revenue retention',
  roic: 'ROIC',
  bruttomarge: 'Pricing power',
  bruttoStabilitaet: 'Margin stability',
  moatErosion: 'Moat status',
  renditeVerfall: 'Return decay',
  wachstumSubstanz: 'Growth quality',
  roic5y: 'ROIC model',
  incrementalRoic: 'Incremental ROIC',
  mantraQualitaet: 'Quality checklist',
}

type FaktEingabe = Omit<LongformFakt, 'stichtag' | 'quelle'> & { stichtag?: string; quelle?: string }

export type FaktenblattEingabe = {
  paket: FundamentaldatenPaket
  isin: string | null
  exportDatum: string
  chart: LongformChart10k | null
  moatKi: MoatKiBewertung | null
  logoUrl: string | null
  imDepot: boolean | null
  /** Optional: gecachte US-SEC Unternehmens-KPIs (werden deterministisch geprüft). */
  secKpis?: SecCompanyKpisPaket | null
}

export function baueFaktenblatt(e: FaktenblattEingabe): LongformFaktenblatt {
  const { paket } = e
  const fakten: LongformFakt[] = []
  const hinweise: string[] = []
  const exportTag = e.exportDatum.slice(0, 10)
  const add = (f: FaktEingabe, standard: { stichtag: string; quelle: string }) => {
    if (f.einheit !== 'text' && (f.wert == null || !Number.isFinite(f.wert))) return
    fakten.push({ ...f, stichtag: f.stichtag ?? standard.stichtag, quelle: f.quelle ?? standard.quelle })
  }

  const c = e.chart
  if (c) {
    const s = { stichtag: c.endDatum, quelle: 'Yahoo Finance, Tageskurse (adjclose = Dividenden reinvestiert)' }
    const invest = LONGFORM_INVEST_USD
    const rendite = (c.endwertGesamt / invest - 1) * 100
    const cagr = (Math.pow(c.endwertGesamt / invest, 1 / c.jahre) - 1) * 100
    const divUsd = c.endwertGesamt - c.endwertNurKurs
    add({ id: 'k10.invest', label: 'Amount invested', wert: invest, text: usd(invest), einheit: 'usd' }, s)
    add({ id: 'k10.start', label: 'Start date', wert: null, text: monatJahr(c.startDatum), einheit: 'text' }, s)
    add({ id: 'k10.jahre', label: 'Holding period (years)', wert: c.jahre, text: `${Math.round(c.jahre)} years`, einheit: 'jahre' }, s)
    add({ id: 'k10.endwert', label: 'Value today, dividends reinvested', wert: c.endwertGesamt, text: usd(c.endwertGesamt), einheit: 'usd' }, s)
    add({ id: 'k10.rendite', label: 'Total return', wert: rendite, text: pct(rendite), einheit: 'pct' }, s)
    add({ id: 'k10.cagr', label: 'Annual return (CAGR)', wert: cagr, text: pct(cagr), einheit: 'pct' }, s)
    add({ id: 'k10.nur_kurs', label: 'Value today, price only', wert: c.endwertNurKurs, text: usd(c.endwertNurKurs), einheit: 'usd' }, s)
    if (divUsd > 50) {
      add({ id: 'k10.dividenden_usd', label: 'Extra from reinvested dividends', wert: divUsd, text: usd(divUsd), einheit: 'usd' }, s)
    }
    if (c.endwertSpy != null) {
      const spyRendite = (c.endwertSpy / invest - 1) * 100
      add({ id: 'k10.spy_endwert', label: 'Same $10,000 in the S&P 500 (SPY)', wert: c.endwertSpy, text: usd(c.endwertSpy), einheit: 'usd' }, s)
      add({ id: 'k10.spy_rendite', label: 'S&P 500 total return', wert: spyRendite, text: pct(spyRendite), einheit: 'pct' }, s)
      const diff = c.endwertGesamt - c.endwertSpy
      add({ id: 'k10.vs_spy', label: diff >= 0 ? 'Ahead of the S&P 500 by' : 'Behind the S&P 500 by', wert: Math.abs(diff), text: usd(Math.abs(diff)), einheit: 'usd' }, s)
    }
    if (c.endwertSektor != null && c.sektorEtf) {
      const sektRendite = (c.endwertSektor / invest - 1) * 100
      add({
        id: 'k10.sektor_endwert',
        label: `Same $10,000 in sector ETF ${c.sektorEtf}`,
        wert: c.endwertSektor,
        text: usd(c.endwertSektor),
        einheit: 'usd',
      }, s)
      add({
        id: 'k10.sektor_rendite',
        label: `${c.sektorEtf} total return`,
        wert: sektRendite,
        text: pct(sektRendite),
        einheit: 'pct',
      }, s)
      const diffS = c.endwertGesamt - c.endwertSektor
      add({
        id: 'k10.vs_sektor',
        label: diffS >= 0 ? `Ahead of ${c.sektorEtf} by` : `Behind ${c.sektorEtf} by`,
        wert: Math.abs(diffS),
        text: usd(Math.abs(diffS)),
        einheit: 'usd',
      }, s)
    }
    if (c.drawdown) {
      add({ id: 'k10.drawdown', label: 'Last correction before the rise', wert: c.drawdown.pct, text: pct(c.drawdown.pct), einheit: 'pct' }, s)
      add({ id: 'k10.drawdown_hoch', label: 'Correction started', wert: null, text: monatJahr(c.drawdown.hochDatum), einheit: 'text' }, s)
      const hochWert = c.punkte.reduce((m, p) => (p.d <= c.drawdown!.hochDatum ? p.aktie : m), c.punkte[0]?.aktie ?? 0)
      if (hochWert > 0) {
        add({ id: 'k10.drawdown_hoch_wert', label: 'Peak portfolio value before drawdown', wert: hochWert, text: usd(hochWert), einheit: 'usd' }, s)
      }
      add({ id: 'k10.drawdown_tief', label: 'Low of that correction', wert: null, text: monatJahr(c.drawdown.tiefDatum), einheit: 'text' }, s)
      const tiefWert = c.punkte.reduce((m, p) => (p.d <= c.drawdown!.tiefDatum ? p.aktie : m), c.punkte[0]?.aktie ?? 0)
      add({ id: 'k10.drawdown_wert', label: 'Portfolio value at drawdown low (down from peak)', wert: tiefWert, text: usd(tiefWert), einheit: 'usd' }, s)
    }
    if (c.waehrung !== 'USD') hinweise.push(`Kurse in ${c.waehrung}, für die 10.000-$-Rechnung tagesgenau in USD umgerechnet.`)
  } else {
    hinweise.push('Keine 10-Jahres-Kurshistorie gefunden — der Chart-Abschnitt hat keine Zahlen.')
  }

  const exp = { stichtag: exportTag, quelle: 'Fundamentaldaten-Export, Kennzahlen' }
  for (const m of metrikenAusPaket(paket)) {
    const roh = paket.keyMetrics.find((k) => k.id === m.id)?.zahl ?? null
    add({ id: `km.${m.id}`, label: m.label, wert: roh, text: m.value, einheit: m.value.endsWith('%') ? 'pct' : m.value.endsWith('pts') ? 'pp' : 'x' }, exp)
  }

  let burggraben: LongformScorecardSpalte | null = null
  let scorecard: LongformScorecardSpalte[] = []
  try {
    const sc = baueScorecard(paket, e.isin)
    const scQuelle = { stichtag: exportTag, quelle: 'Scorecard der App (baueScorecard)' }
    scorecard = sc.strategien.map((sp) => ({
      titel: SCORE_EN[sp.id] ?? sp.titel,
      score: sp.score,
      balken: sp.balken.map((b) => {
        const cleanVal = scorecardTextEnglisch(b.wertText)
        return {
          label: BALKEN_EN[b.id] ?? scorecardTextEnglisch(b.label),
          wertText: b.id === 'moatErosion' && sp.score != null ? moatStatusTitelAusScore(sp.score, cleanVal) : cleanVal,
          position: b.position,
        }
      }),
    }))
    sc.strategien.forEach((sp, i) => {
      const titel = scorecard[i]?.titel ?? sp.titel
      if (sp.score == null) return
      add({ id: `sc.${sp.id}`, label: `Scorecard: ${titel} (1–10)`, wert: sp.score, text: `${sp.score} out of 10`, einheit: 'score' }, scQuelle)
    })
    burggraben = scorecard.find((s) => s.titel === 'Moat') ?? null
  } catch {
    hinweise.push('Scorecard konnte nicht berechnet werden.')
  }
  ergaenzeBewertungUndEigentum(paket, add, exportTag)

  let moat: LongformMoat | null = null
  if (e.moatKi) {
    const rohScores = e.moatKi.pfeiler.map((p) => Math.round(p.score))
    const kiScore = rohScores.length ? gesamtScoreAusPfeilern(rohScores) : e.moatKi.score
    const pfeilerMind7 = rohScores.filter((s) => s >= 7).length
    const bewahreQualitativenMoat =
      rohScores.length > 0 && Number.isFinite(kiScore) && kiScore >= 7 && pfeilerMind7 >= 2
    const mechanischerScore =
      burggraben?.score != null && Number.isFinite(burggraben.score) ? burggraben.score : null

    const nutzeMechanischenZielScore =
      mechanischerScore != null && (!bewahreQualitativenMoat || mechanischerScore > kiScore)
    const kalibriert = nutzeMechanischenZielScore
      ? pfeilerAufZielScore(rohScores, mechanischerScore)
      : rohScores
    const score = nutzeMechanischenZielScore
      ? Math.round(mechanischerScore * 10) / 10
      : Math.round(kiScore * 10) / 10
    const s = {
      stichtag: (e.moatKi.stand || exportTag).slice(0, 10),
      quelle: nutzeMechanischenZielScore
        ? 'Moat-Check, Gesamtscore = Scorecard-Burggraben; Pfeiler relativ kalibriert'
        : 'Moat-Check (KI-Bewertung, qualitativ geschützt bei intaktem Burggraben)',
    }
    const pfeiler = e.moatKi.pfeiler.map((p, i) => ({
      id: p.id,
      label: PFEILER_LABEL[p.id] ?? p.id,
      score: kalibriert[i] ?? Math.round(p.score),
      begruendung: p.begruendung,
      risiko: p.risiko,
    }))
    const urteilKey = score >= 7 ? 'tief' : score >= 5 ? 'moderat' : 'schwach'
    moat = {
      pfeiler,
      score,
      urteil: URTEIL_EN[urteilKey] ?? urteilKey,
      geschaeftsmodell: moatTextEnglisch(e.moatKi.geschaeftsmodell) ?? e.moatKi.geschaeftsmodell,
      zerstoerung: e.moatKi.zerstoerungsszenarien ?? [],
    }
    // Synchronisiere Kapitel 3 ("The moat") und Kapitel 7 ("Scorecard") bei erhaltenem qualitativen Moat
    if (!nutzeMechanischenZielScore && burggraben && burggraben.score !== score) {
      const statusTitel = moatStatusTitelAusScore(score)
      const aktualisierteBalken = burggraben.balken.map((b) =>
        b.label === 'Moat status'
          ? { ...b, wertText: statusTitel, position: Math.max(0, Math.min(1, score / 10)) }
          : b,
      )
      burggraben = { ...burggraben, score, balken: aktualisierteBalken }
      scorecard = scorecard.map((sp) => (sp.titel === 'Moat' ? burggraben! : sp))
      const scFakt = fakten.find((f) => f.id === 'sc.burggraben')
      if (scFakt) {
        scFakt.wert = score
        scFakt.text = `${score} out of 10`
      }
    }
    add({ id: 'moat.score', label: 'Moat score (out of 10)', wert: score, text: `${score} out of 10`, einheit: 'score' }, s)
    add({ id: 'moat.urteil', label: 'Moat verdict', wert: null, text: moat.urteil, einheit: 'text' }, s)
    for (const p of pfeiler) {
      add({ id: `moat.${p.id}`, label: `${p.label} (out of 10)`, wert: p.score, text: `${p.score} out of 10`, einheit: 'score' }, s)
    }
  } else {
    hinweise.push('Kein Moat-Check vorhanden — die Pfeiler-Szene entfällt.')
  }

  // Deterministischer Gesamtscore über alle numerischen Scorecard-Säulen (nach Moat-Sync)
  const numerischeSpalten = scorecard.filter((sp) => sp.score != null && Number.isFinite(sp.score))
  if (numerischeSpalten.length > 0) {
    const gesamtScore = Math.round(numerischeSpalten.reduce((sum, sp) => sum + (sp.score ?? 0), 0) * 10) / 10
    const maxScore = numerischeSpalten.length * 10
    const scGesamtText = `${gesamtScore} out of ${maxScore}`
    const vorhanden = fakten.find((f) => f.id === 'sc.gesamt')
    if (vorhanden) {
      vorhanden.label = `Scorecard: Total score (out of ${maxScore})`
      vorhanden.wert = gesamtScore
      vorhanden.text = scGesamtText
    } else {
      add(
        { id: 'sc.gesamt', label: `Scorecard: Total score (out of ${maxScore})`, wert: gesamtScore, text: scGesamtText, einheit: 'score' },
        { stichtag: exportTag, quelle: 'Scorecard der App (deterministische Summe)' },
      )
    }
  }

  const { produkt: segmente, geo: geografien, warnungen: segWarnungen } = beideSegmenteAus(paket)
  for (const w of segWarnungen) hinweise.push(w)
  const secKpiBlock = baueSecKpiYoutubeBlock(baueVerifizierteSecKpiSummary(e.secKpis))
  if (segmente && secKpiBlock?.segments.length) {
    const normSeg = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    const byNorm = new Map(secKpiBlock.segments.map((s) => [normSeg(s.name), s]))
    for (const entry of segmente.eintraege) {
      const hit = byNorm.get(normSeg(entry.name))
      if (!hit) continue
      if (entry.margePct == null && hit.operatingMarginPct != null) entry.margePct = hit.operatingMarginPct
      if (entry.wachstumPct == null && hit.yoyGrowthPct != null) entry.wachstumPct = hit.yoyGrowthPct
    }
  }
  if (segmente) {
    const s = { stichtag: exportTag, quelle: `SEC-Segmente ${segmente.art === 'geo' ? 'nach Region' : 'nach Produkt'}${segmente.jahr ? ` FY${segmente.jahr}` : ''}` }
    segmente.eintraege.forEach((x, i) => {
      add({ id: `seg.${i}`, label: `Revenue share: ${x.name}`, wert: x.anteilPct, text: pct(x.anteilPct), einheit: 'pct' }, s)
      if (x.margePct != null) {
        add({ id: `seg.${i}.marge`, label: `Operating margin: ${x.name}`, wert: x.margePct, text: pct(x.margePct), einheit: 'pct' }, s)
      }
      if (x.wachstumPct != null) {
        add({
          id: `seg.${i}.wachstum`,
          label: `Revenue growth vs last year: ${x.name}`,
          wert: x.wachstumPct,
          text: pct(x.wachstumPct, { vorzeichen: true }),
          einheit: 'pct',
        }, s)
      }
      if (x.name === 'Other') {
        add({ id: 'seg.other', label: 'Revenue share: other businesses', wert: x.anteilPct, text: pct(x.anteilPct), einheit: 'pct' }, s)
      }
    })
  } else if (!segWarnungen.length) {
    hinweise.push('Kein Umsatzmix im Export (bei EU/CH/UK üblich). Lade ein IR-Dokument hoch, sonst entfällt die Segmentgrafik.')
  }
  if (secKpiBlock) {
    secKpiBlock.segments.slice(0, 6).forEach((seg, idx) => {
      const q = { stichtag: secKpiBlock.asOfDate, quelle: `SEC 10-K/10-Q (${seg.filing})` }
      if (seg.operatingMarginPct != null) {
        add(
          { id: `kpi.seg.${idx}.margin`, label: `Operating margin: ${seg.name}`, wert: seg.operatingMarginPct, text: pct(seg.operatingMarginPct), einheit: 'pct' },
          q,
        )
      }
      if (seg.yoyGrowthPct != null) {
        add(
          { id: `kpi.seg.${idx}.growth`, label: `Segment YoY growth: ${seg.name}`, wert: seg.yoyGrowthPct, text: pct(seg.yoyGrowthPct, { vorzeichen: true }), einheit: 'pct' },
          q,
        )
      }
    })
    secKpiBlock.operationalKpis.slice(0, 6).forEach((kpi) => {
      const details = [
        kpi.latestValueText,
        kpi.yoyPct != null ? `${kpi.yoyPct > 0 ? '+' : ''}${kpi.yoyPct.toFixed(1)}% YoY` : '',
        kpi.cagr3yPct != null ? `3Y CAGR ${kpi.cagr3yPct > 0 ? '+' : ''}${kpi.cagr3yPct.toFixed(1)}%` : '',
      ].filter(Boolean)
      add(
        { id: `kpi.op.${kpi.id}`, label: kpi.name, wert: null, text: details.join(' | '), einheit: 'text' },
        { stichtag: secKpiBlock.asOfDate, quelle: kpi.filing },
      )
    })
  }
  if (geografien && geografien !== segmente) {
    const sg = { stichtag: exportTag, quelle: `SEC-Segmente nach Region${geografien.jahr ? ` FY${geografien.jahr}` : ''}` }
    geografien.eintraege.forEach((x, i) => {
      add({ id: `geo.${i}`, label: `Region share: ${x.name}`, wert: x.anteilPct, text: pct(x.anteilPct), einheit: 'pct' }, sg)
    })
  }

  const reihen = reihenAusZeilen(paket)
  for (const f of faktenAusReihen(reihen, paket)) {
    add(
      { id: f.id, label: f.label, wert: f.wert, text: f.text, einheit: f.einheit },
      { stichtag: exportTag, quelle: f.quelle },
    )
  }
  const evReihe = reihen.find((r) => r.id === 'ev_ebitda') ?? reihen.find((r) => r.id === 'kgv')
  const fwdPunkt = evReihe?.linien[0]?.punkte
    .filter((p) => p.schaetzung && Number.isFinite(p.wert) && p.wert > 0)
    .sort((a, b) => a.jahr - b.jahr)[0]
  if (evReihe && fwdPunkt) {
    const fwdQuelle = { stichtag: exportTag, quelle: `${evReihe.quelle}, Forward Estimate` }
    add(
      {
        id: 'val.fwd_ev_ebitda',
        label: `${evReihe.label}, FY ${fwdPunkt.jahr}e forward estimate`,
        wert: fwdPunkt.wert,
        text: multiple(fwdPunkt.wert),
        einheit: 'x',
      },
      fwdQuelle,
    )
    const avgWert = evReihe.schnitt?.wert ?? fakten.find((f) => f.id === 'val.ev_ebitda_mitte')?.wert ?? null
    const avgYears = evReihe.schnitt?.jahre ?? 5
    if (avgWert != null && avgWert > 0) {
      const fwdAbstand = Math.round(((fwdPunkt.wert - avgWert) / avgWert) * 1000) / 10
      add(
        {
          id: 'val.fwd_ev_ebitda_abstand',
          label: `FY ${fwdPunkt.jahr}e forward ${evReihe.label} vs own ${avgYears}-year average`,
          wert: fwdAbstand,
          text: pct(fwdAbstand, { vorzeichen: true }),
          einheit: 'pct',
        },
        fwdQuelle,
      )
    }
  }
  if (!reihen.length) hinweise.push('Keine Jahresreihen mit mindestens drei abgeschlossenen Jahren im Export.')

  const blatt: LongformFaktenblatt = {
    ticker: (paket.symbolYahoo?.split('.')[0] || paket.ticker).toUpperCase(),
    firmenname: bereinigeFirmenname(paket.firmenname),
    isin: e.isin,
    symbolYahoo: paket.symbolYahoo,
    sektor: sektorBrancheEnglisch(paket.sektor),
    branche: sektorBrancheEnglisch(paket.branche),
    beschreibung: paket.beschreibung,
    secKpiBlock,
    website: paket.website,
    exportDatum: exportTag,
    kursDatum: c?.endDatum ?? null,
    fakten,
    chart: c,
    moat,
    burggraben,
    scorecard,
    segmente,
    geografien,
    reihen,
    logoUrl: e.logoUrl,
    waehrung: (paket.waehrung || 'USD').toUpperCase(),
    imDepot: e.imDepot,
    hinweise,
  }
  blatt.datenQualitaet = pruefeDatenQualitaetFaktenblatt(blatt)
  return blatt
}

const SCORE_EN: Record<string, string> = {
  dividendenertrag: 'Dividend yield',
  dividendenwachstum: 'Dividend growth',
  gewinnwachstum: 'Earnings growth',
  burggraben: 'Moat',
}

const VAL_IDS = ['ntm_pe', 'ltm_pe', 'ntm_ev_ebitda', 'ntm_fcf_rendite', 'peg_ratio'] as const

function anteilAusJson(v: number | null | undefined): number | null {
  if (v == null || !Number.isFinite(v) || v <= 0) return null
  return v <= 1 ? Math.round(v * 1000) / 10 : Math.round(v * 10) / 10
}

function fuenfJahresMitte(paket: FundamentaldatenPaket, zeileId: string): number | null {
  const zeile = paket.zeilen.find((z) => z.id === zeileId)
  if (!zeile) return null
  const keys = paket.perioden
    .filter((p) => !p.istLtm && !p.istNtm && !p.istSchaetzung && /^\d{4}-\d{2}-\d{2}$/.test(p.iso))
    .map((p) => p.iso)
    .slice(-5)
  const werte = keys.map((k) => zeile.werte[k]).filter((v): v is number => v != null && Number.isFinite(v) && v > 0)
  if (werte.length < 3) return null
  const sortiert = [...werte].sort((a, b) => a - b)
  const mid = Math.floor(sortiert.length / 2)
  const mitte = sortiert.length % 2 ? sortiert[mid]! : (sortiert[mid - 1]! + sortiert[mid]!) / 2
  return Math.round(mitte * 10) / 10
}

function ergaenzeBewertungUndEigentum(
  paket: FundamentaldatenPaket,
  add: (f: FaktEingabe, standard: { stichtag: string; quelle: string }) => void,
  exportTag: string,
) {
  const quelle = { stichtag: exportTag, quelle: 'Fundamentaldaten-Export' }
  for (const id of VAL_IDS) {
    const m = paket.keyMetrics.find((k) => k.id === id)
    if (m?.zahl == null || !Number.isFinite(m.zahl)) continue
    const pctZahl = id.includes('rendite')
    add(
      {
        id: `val.${id}`,
        label: m.label,
        wert: m.zahl,
        text: pctZahl ? pct(m.zahl) : multiple(m.zahl),
        einheit: pctZahl ? 'pct' : 'x',
      },
      quelle,
    )
  }
  const mitte = fuenfJahresMitte(paket, 'ev_ebitda')
  const aktuell = paket.keyMetrics.find((k) => k.id === 'ntm_ev_ebitda')?.zahl
  if (mitte != null) {
    add({ id: 'val.ev_ebitda_mitte', label: 'EV/EBITDA, own 5-year middle', wert: mitte, text: multiple(mitte), einheit: 'x' }, quelle)
  }
  if (mitte != null && mitte > 0 && aktuell != null && Number.isFinite(aktuell)) {
    const abstand = ((aktuell - mitte) / mitte) * 100
    add(
      {
        id: 'val.ev_ebitda_abstand',
        label: abstand > 0 ? 'Above its own 5-year middle' : 'Below its own 5-year middle',
        wert: abstand,
        text: pct(abstand, { vorzeichen: true }),
        einheit: 'pct',
      },
      quelle,
    )
  }
  const h = paket.erweitert?.holders
  const insider = anteilAusJson(h?.insiderPct)
  const inst = anteilAusJson(h?.institutionenPct)
  if (insider != null) add({ id: 'own.insider', label: 'Insiders', wert: insider, text: pct(insider), einheit: 'pct' }, { ...quelle, quelle: 'Yahoo Finance, Holders' })
  if (inst != null) add({ id: 'own.institutionen', label: 'Institutions', wert: inst, text: pct(inst), einheit: 'pct' }, { ...quelle, quelle: 'Yahoo Finance, Holders' })
  const netto = paket.erweitert?.insiderNetto
  if (netto && (netto.nettoRichtung === 'kauf' || netto.nettoRichtung === 'verkauf')) {
    const kauf = netto.nettoRichtung === 'kauf'
    const betrag = netto.nettoWertUsd90d
    add(
      {
        id: 'own.insider_netto',
        label: kauf ? 'Insider net buying, 90 days' : 'Insider net selling, 90 days',
        wert: betrag,
        text: betrag != null && Number.isFinite(betrag) ? `${kauf ? 'bought' : 'sold'} ${usd(Math.abs(betrag))} over 90 days` : kauf ? 'net buyers over 90 days' : 'net sellers over 90 days',
        einheit: betrag != null ? 'usd' : 'text',
      },
      { ...quelle, quelle: netto.quelle },
    )
  }
  const kunde = paket.keyMetrics.find((k) => k.id === 'kunden_top1' || k.id === 'kunden_top3')
  if (kunde?.zahl != null && Number.isFinite(kunde.zahl)) {
    add({ id: 'risk.kunden', label: kunde.label, wert: kunde.zahl, text: pct(kunde.zahl), einheit: 'pct' }, quelle)
  }
}

export function haengeRisikoUndFazit(blatt: LongformFaktenblatt): LongformFaktenblatt {
  const hat = (id: string) => blatt.fakten.some((f) => f.id === id)
  const upsert = (fakt: LongformFakt) => {
    const idx = blatt.fakten.findIndex((f) => f.id === fakt.id)
    if (idx >= 0) blatt.fakten[idx] = fakt
    else blatt.fakten.push(fakt)
  }
  const basis = { stichtag: blatt.exportDatum, quelle: 'Moat-Check' }
  ;(blatt.moat?.zerstoerung ?? []).slice(0, 3).forEach((text, i) => {
    const id = `risk.${i + 1}`
    const sauber = text.trim()
    if (hat(id) || !sauber) return
    blatt.fakten.push({ id, label: 'What could break it', wert: null, text: sauber, einheit: 'text', ...basis })
  })

  // Forward FY26e Bewertung für bestehende Projekte aus blatt.reihen nachrüsten, falls noch nicht vorhanden
  const evReihe = blatt.reihen.find((r) => r.id === 'ev_ebitda') ?? blatt.reihen.find((r) => r.id === 'kgv')
  const fwdPunkt = evReihe?.linien[0]?.punkte
    .filter((p) => p.schaetzung && Number.isFinite(p.wert) && p.wert > 0)
    .sort((a, b) => a.jahr - b.jahr)[0]
  if (evReihe && fwdPunkt) {
    if (!hat('val.fwd_ev_ebitda')) {
      blatt.fakten.push({
        id: 'val.fwd_ev_ebitda',
        label: `${evReihe.label}, FY ${fwdPunkt.jahr}e forward estimate`,
        wert: fwdPunkt.wert,
        text: multiple(fwdPunkt.wert),
        einheit: 'x',
        stichtag: blatt.exportDatum,
        quelle: `${evReihe.quelle}, Forward Estimate`,
      })
    }
    const avgWert = evReihe.schnitt?.wert ?? blatt.fakten.find((f) => f.id === 'val.ev_ebitda_mitte')?.wert ?? null
    const avgYears = evReihe.schnitt?.jahre ?? 10
    if (avgWert != null && avgWert > 0 && !hat('val.fwd_ev_ebitda_abstand')) {
      const fwdAbstand = Math.round(((fwdPunkt.wert - avgWert) / avgWert) * 1000) / 10
      blatt.fakten.push({
        id: 'val.fwd_ev_ebitda_abstand',
        label: `FY ${fwdPunkt.jahr}e forward ${evReihe.label} vs own ${avgYears}-year average`,
        wert: fwdAbstand,
        text: pct(fwdAbstand, { vorzeichen: true }),
        einheit: 'pct',
        stichtag: blatt.exportDatum,
        quelle: `${evReihe.quelle}, Forward Estimate`,
      })
    }
  }

  // Deterministische 5-Jahres-Renditespanne zuerst berechnen, damit das Fazit niemals dagegen läuft
  const spanne5j = berechneRenditeSpanne5J(blatt)
  blatt.renditeSpanne5J = spanne5j
  if (spanne5j) {
    const baseRound = Math.round(spanne5j.baseCagrPct)
    const bullRound = Math.round(spanne5j.bullCagrPct)
    upsert({
      id: 'val.cagr5y_base',
      label: `Implied 5Y Base Case Return (${spanne5j.multipleRangeText})`,
      wert: spanne5j.baseCagrPct,
      text: `${baseRound}% per year`,
      einheit: 'pct',
      stichtag: blatt.exportDatum,
      quelle: `${spanne5j.growthQuelle} & ${spanne5j.multipleBasisLabel}`,
    })
    upsert({
      id: 'val.cagr5y_bull',
      label: `Implied 5Y Bull Case Return (${spanne5j.multipleRangeText})`,
      wert: spanne5j.bullCagrPct,
      text: `${bullRound}% per year`,
      einheit: 'pct',
      stichtag: blatt.exportDatum,
      quelle: `${spanne5j.growthQuelle} & ${spanne5j.multipleBasisLabel}`,
    })
    upsert({
      id: 'val.cagr5y_range',
      label: `Implied 5Y Total Return Range`,
      wert: null,
      text: `${baseRound}% to ${bullRound}% per year ${spanne5j.multipleRangeText}`,
      einheit: 'text',
      stichtag: blatt.exportDatum,
      quelle: `${spanne5j.growthQuelle} & ${spanne5j.multipleBasisLabel}`,
    })
  }

  const moat = blatt.fakten.find((f) => f.id === 'moat.score')?.wert ?? blatt.fakten.find((f) => f.id === 'sc.burggraben')?.wert ?? null
  const fwdAbstand = blatt.fakten.find((f) => f.id === 'val.fwd_ev_ebitda_abstand')?.wert ?? null
  const fallbackAbstand = blatt.fakten.find((f) => f.id === 'val.ev_ebitda_abstand')?.wert ?? null
  const abstand = fwdAbstand ?? fallbackAbstand
  let text = moat != null && Number.isFinite(moat) ? bewertungsFazitAusForward(moat, abstand).text : null
  if (text && spanne5j) {
    if (spanne5j.bullCagrPct < 6 && /attractive|fairly priced|reasonable/i.test(text)) {
      text =
        'Strong business with a durable moat, optically cheaper than its past multiples, yet the five-year return math still argues for patience and a wider margin of safety.'
    } else if (spanne5j.baseCagrPct >= 10 && /expensive|steep|priced for perfection|wait for a pullback/i.test(text)) {
      text =
        'High-quality business trading above its historical multiple, yet consensus growth still supports attractive five-year returns if execution holds.'
    }
  }
  if (text && (!hat('fazit.urteil') || fwdAbstand != null || spanne5j != null)) {
    upsert({
      id: 'fazit.urteil',
      label: 'Verdict',
      wert: null,
      text,
      einheit: 'text',
      stichtag: blatt.exportDatum,
      quelle: 'Regel aus Burggraben, Forward-Bewertung und 5J-Renditespanne',
    })
  }
  return blatt
}

function margeVon(x: SecSegmentEintrag): number | null {
  if (x.margePct != null && Number.isFinite(x.margePct)) return Math.round(x.margePct * 10) / 10
  if (x.umsatzMio != null && x.operatingIncomeMio != null && x.umsatzMio !== 0) {
    return Math.round((x.operatingIncomeMio / x.umsatzMio) * 1000) / 10
  }
  return null
}

function wachstumYoY(historie: SecSegmentHistorie | null | undefined, name: string): number | null {
  const jahre = historie?.jahre ?? []
  if (jahre.length < 2) return null
  const neu = jahre[jahre.length - 1]!
  const alt = jahre[jahre.length - 2]!
  if (neu.jahr - alt.jahr !== 1) return null
  const gleich = (s: SecSegmentEintrag) => s.name.trim().toLowerCase() === name.trim().toLowerCase()
  const n = neu.segmente.find(gleich)
  const a = alt.segmente.find(gleich)
  if (n?.umsatzMio == null || a?.umsatzMio == null || !(a.umsatzMio > 0)) return null
  const neuSum = neu.segmente.reduce((s, x) => s + (x.umsatzMio ?? 0), 0)
  const altSum = alt.segmente.reduce((s, x) => s + (x.umsatzMio ?? 0), 0)
  if (neuSum > 0 && altSum > 0) {
    const ratio = altSum / neuSum
    if (ratio < 0.55 || ratio > 1.75) return null
  }
  const yoy = Math.round(((n.umsatzMio - a.umsatzMio) / a.umsatzMio) * 1000) / 10
  if (yoy < -25 || yoy > 80) {
    console.warn(`[Sanity-Check] Unplausibles Segment-Wachstum bei "${name}": ${yoy}% (-25% bis +80%)`)
  }
  if (yoy < -45 || yoy > 100) return null
  return yoy
}

function normSegmentListe(
  art: 'produkt' | 'geo',
  jahr: number | null,
  liste: SecSegmentEintrag[],
  historie: SecSegmentHistorie | null,
): LongformSegmente | null {
  const eintraege: LongformSegmentEintrag[] = liste
    .filter((x) => x.anteilPct != null && x.anteilPct > 0 && x.name?.trim() && !istMuellSegmentName(x.name))
    .map((x) => ({
      name: x.name.trim(),
      anteilPct: Math.round(x.anteilPct! * 10) / 10,
      margePct: margeVon(x),
      wachstumPct: wachstumYoY(historie, x.name),
    }))
    .sort((a, b) => b.anteilPct - a.anteilPct)
  if (eintraege.length < 2) return null
  const top = eintraege.slice(0, 6)
  const rest = eintraege.slice(6).reduce((a, x) => a + x.anteilPct, 0)
  if (rest > 0.5) top.push({ name: 'Other', anteilPct: Math.round(rest * 10) / 10, margePct: null, wachstumPct: null })
  const summe = top.reduce((a, x) => a + x.anteilPct, 0)
  const luecke = Math.round((100 - summe) * 10) / 10
  if (luecke > 0.5) {
    const other = top.find((x) => x.name === 'Other')
    if (other) other.anteilPct = Math.round((other.anteilPct + luecke) * 10) / 10
    else top.push({ name: 'Other', anteilPct: luecke, margePct: null, wachstumPct: null })
  }
  return { art, jahr, eintraege: top }
}

function umsatzAusPaketMio(paket: FundamentaldatenPaket): number | null {
  const zeile = paket.zeilen.find((z) => z.id === 'umsatz')
  if (!zeile) return null
  const ists = paket.perioden
    .filter((p) => !p.istLtm && !p.istNtm && !p.istSchaetzung && /^\d{4}-\d{2}-\d{2}$/.test(p.iso))
    .map((p) => zeile.werte[p.iso])
    .filter((v): v is number => v != null && Number.isFinite(v) && v > 0)
  return ists.length ? ists[ists.length - 1]! : null
}

/** Extrahiert Produkt- UND Geografie-Segmente gleichzeitig mit strenger Umsatz-Abstimmung. */
function beideSegmenteAus(paket: FundamentaldatenPaket): {
  produkt: LongformSegmente | null
  geo: LongformSegmente | null
  warnungen: string[]
} {
  const st = paket.erweitert?.secStruktur
  const hist = paket.erweitert?.secSegmentHistorie
  if (!st && !hist) return { produkt: null, geo: null, warnungen: [] }

  const totalUmsatzMio = umsatzAusPaketMio(paket)
  const pJahre = hist?.produkt?.jahre ?? []
  const gJahre = hist?.geo?.jahre ?? []
  const pLast = pJahre[pJahre.length - 1]
  const pPrev = pJahre.length >= 2 ? pJahre[pJahre.length - 2] : undefined
  const gLast = gJahre[gJahre.length - 1]
  const gPrev = gJahre.length >= 2 ? gJahre[gJahre.length - 2] : undefined

  const prodRes = waehleVerifizierteSegmente({
    kandidaten: [
      {
        quelle: 'secStruktur.segmente',
        liste: st?.segmente,
        vorjahr: pPrev?.segmente,
        aktuellJahr: st?.berichtJahr ?? pLast?.jahr ?? null,
        vorjahrJahr: pPrev?.jahr ?? null,
        vorjahrReferenzAktuell: pLast?.segmente,
      },
      {
        quelle: 'secStruktur.segmenteProdukt',
        liste: st?.segmenteProdukt,
        vorjahr: pPrev?.segmente,
        aktuellJahr: st?.berichtJahr ?? pLast?.jahr ?? null,
        vorjahrJahr: pPrev?.jahr ?? null,
        vorjahrReferenzAktuell: pLast?.segmente,
      },
      {
        quelle: 'secSegmentHistorie.produkt',
        liste: pLast?.segmente,
        vorjahr: pPrev?.segmente,
        aktuellJahr: pLast?.jahr ?? null,
        vorjahrJahr: pPrev?.jahr ?? null,
      },
    ],
    totalUmsatzMio,
    art: 'produkt',
  })

  const geoRes = waehleVerifizierteSegmente({
    kandidaten: [
      {
        quelle: 'secStruktur.segmenteGeo',
        liste: st?.segmenteGeo,
        vorjahr: gPrev?.segmente,
        aktuellJahr: st?.berichtJahr ?? gLast?.jahr ?? null,
        vorjahrJahr: gPrev?.jahr ?? null,
        vorjahrReferenzAktuell: gLast?.segmente,
      },
      {
        quelle: 'secSegmentHistorie.geo',
        liste: gLast?.segmente,
        vorjahr: gPrev?.segmente,
        aktuellJahr: gLast?.jahr ?? null,
        vorjahrJahr: gPrev?.jahr ?? null,
      },
    ],
    totalUmsatzMio,
    art: 'geo',
  })

  const jahr = st?.berichtJahr ?? pLast?.jahr ?? null
  const geoJahr = st?.berichtJahr ?? gLast?.jahr ?? null

  const zuLongform = (art: 'produkt' | 'geo', j: number | null, res: ReturnType<typeof waehleVerifizierteSegmente>): LongformSegmente | null =>
    res.eintraege.length >= 2
      ? {
          art,
          jahr: j,
          eintraege: res.eintraege.map((e) => ({
            name: e.name,
            anteilPct: e.sharePct,
            margePct: e.operatingMarginPct,
            wachstumPct: e.growthPct,
          })),
        }
      : null

  const produkt = zuLongform('produkt', jahr, prodRes)
  const geo = zuLongform('geo', geoJahr, geoRes)
  return {
    produkt,
    geo,
    warnungen: [...prodRes.warnungen, ...geoRes.warnungen],
  }
}

/** Kompakte Textform fürs KI-Prompt: nur Kennung, Bezeichnung, erlaubter Text. */
export function faktenFuerPrompt(fb: LongformFaktenblatt): string {
  return fb.fakten
    .filter((f) => !f.id.startsWith('hook.'))
    .map((f) => `${f.id} | ${f.label} | ${f.text} | as of ${f.stichtag}`)
    .join('\n')
}
