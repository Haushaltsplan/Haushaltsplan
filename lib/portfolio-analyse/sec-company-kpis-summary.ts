/**
 * Gemeinsamer, deterministischer Null-Halluzinations-Quality-Gate & Summary-Layer
 * für US-SEC Unternehmens-KPIs (`SecCompanyKpisPaket`).
 *
 * Bewusst OHNE `server-only`, damit Nachkauf-Radar, YouTube-Server-Pipelines,
 * CLI/V2-Bridges und Unit-Tests exakt dieselben Prüfgrenzen nutzen.
 */

import type {
  SecCompanyKpiSerie,
  SecCompanyKpisPaket,
  SecKpiEinheit,
  SecKpiKategorie,
  SecKpiWertPunkt,
  SecSegmentProfitabilitaetEintrag,
  SecSegmentProfitabilitaetPeriode,
} from '@/lib/portfolio-analyse/sec-company-kpis-types'

/** Mindestanteil wörtlich gegen Original-HTML verifizierter Ebene-B-Werte (%). */
export const MIN_VERIFIZIERT_ANTEIL_PCT = 75

/** Plausibilitätsgrenzen für deterministische Qualitätsfilter. */
const SEG_MARGIN_MIN = -100
const SEG_MARGIN_MAX = 95
const SEG_SHARE_MIN = 0
const SEG_SHARE_MAX = 105
const SEG_YOY_MIN = -85
const SEG_YOY_MAX = 400
const SEG_MARGIN_DELTA_ABS_MAX = 40
const OP_KPI_YOY_ABS_MAX = 500
const CORP_MARGIN_MIN = -100
const CORP_MARGIN_MAX = 100
const MAX_STALE_YEARS = 2

export type SecKpiTrend = 'beschleunigend' | 'stabil' | 'abschwaechend' | 'negativ'

export type SecKpiSegmentSnapshot = {
  name: string
  umsatzMio: number | null
  operatingIncomeMio: number | null
  margePct: number | null
  margeYoYDeltaPp: number | null
  yoyUmsatzPct: number | null
  anteilUmsatzPct: number | null
  quelleFiling: string
}

export type SecKpiOperativSnapshot = {
  id: string
  name: string
  kategorie: SecKpiKategorie
  einheit: SecKpiEinheit
  einheitLabel: string
  aktuellWert: number
  aktuellPeriode: string
  ttmWert: number | null
  yoyPct: number | null
  yoyDeltaPp: number | null
  cagr3jPct: number | null
  cagr5jPct: number | null
  quelleFiling: string
  quellZitat: string | null
  trend: SecKpiTrend
}

export type SecKpiKonzernMargeSnapshot = {
  id: string
  name: string
  wertPct: number
  yoyDeltaPp: number | null
  periode: string
}

export type SecKpiVerifizierteSummary = {
  ticker: string
  standPeriode: string
  standDatum: string
  anzahl10k: number
  anzahl10q: number
  verifiziertAnteilPct: number | null
  ebeneBVertrauenswuerdig: boolean
  ebeneBBlockiertGrund: string | null
  anomalieHinweis: string | null
  segmente: SecKpiSegmentSnapshot[]
  kernSegmentMargeDeltaPp: number | null
  kernSegmentName: string | null
  mixShiftPositiv: boolean | null
  operativeKpis: SecKpiOperativSnapshot[]
  konzernMargen: SecKpiKonzernMargeSnapshot[]
}

/** Kompaktes, DB-sicheres Objekt für `datenSignale` im Nachkauf-Radar (kein String-Truncation). */
export type SecKpiNachkaufKompakt = {
  standPeriode: string
  verifiziertAnteilPct: number | null
  anzahlSegmente: number
  anzahlOperativeKpis: number
  kernSegmentName: string | null
  kernSegmentMargePct: number | null
  kernSegmentMargeDeltaPp: number | null
  mixShiftPositiv: boolean | null
  operativePositivCount: number
  operativeNegativCount: number
  topSegmente: Array<{
    name: string
    anteilPct: number | null
    margePct: number | null
    margeDeltaPp: number | null
    yoyPct: number | null
  }>
  topKpis: Array<{
    name: string
    wertText: string
    periode: string
    yoyPct: number | null
    cagr3jPct: number | null
  }>
}

/** 100 % englischer Block für alle YouTube-Videoformate. */
export type SecKpiYoutubeBlock = {
  asOfPeriod: string
  asOfDate: string
  verifiedPct: number | null
  filingsCountLabel: string
  segments: Array<{
    name: string
    revenueUsdM: number | null
    sharePct: number | null
    operatingMarginPct: number | null
    marginDeltaPp: number | null
    yoyGrowthPct: number | null
    filing: string
  }>
  operationalKpis: Array<{
    id: string
    name: string
    latestValueText: string
    latestPeriod: string
    ttmValueText: string | null
    yoyPct: number | null
    yoyDeltaPp: number | null
    cagr3yPct: number | null
    cagr5yPct: number | null
    filing: string
    quote: string | null
  }>
  corporateMargins: Array<{
    name: string
    valuePct: number
    yoyDeltaPp: number | null
    period: string
  }>
}

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

function inRange(v: number | null | undefined, min: number, max: number): v is number {
  return v != null && Number.isFinite(v) && v >= min && v <= max
}

function normName(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function toEnglishPeriod(raw: string): string {
  return raw
    .replace(/\bGJ\s*(\d{4})\b/gi, 'FY $1')
    .replace(/\bFY(\d{4})-Q([1-4])\b/i, 'Q$2 FY$1')
    .replace(/\bFY(\d{4})\b/i, 'FY $1')
    .replace(/\s+/g, ' ')
    .trim()
}

function toEnglishUnit(einheitLabel: string): string {
  return einheitLabel
    .replace(/\bMrd\.\s*USD\b/gi, 'B USD')
    .replace(/\bMio\.\s*USD\b/gi, 'M USD')
    .replace(/\bMrd\.\b/gi, 'B')
    .replace(/\bMio\.\b/gi, 'M')
    .replace(/\bTsd\.\b/gi, 'K')
    .replace(/\bStück\b/gi, 'units')
    .replace(/\bKunden\b/gi, 'customers')
    .replace(/\bNutzer\b/gi, 'users')
    .replace(/\bTransaktionen\b/gi, 'transactions')
    .replace(/\s+/g, ' ')
    .trim()
}

function formatNumberCompact(wert: number, lang: 'de' | 'en'): string {
  const abs = Math.abs(wert)
  const locale = lang === 'de' ? 'de-DE' : 'en-US'
  if (abs >= 1000) return wert.toLocaleString(locale, { maximumFractionDigits: 1 })
  if (abs >= 10) return wert.toLocaleString(locale, { maximumFractionDigits: 1 })
  return wert.toLocaleString(locale, { maximumFractionDigits: 2 })
}

function formatKpiWertText(
  wert: number,
  einheit: SecKpiEinheit,
  einheitLabel: string,
  lang: 'de' | 'en',
): string {
  const label = lang === 'en' ? toEnglishUnit(einheitLabel) : einheitLabel
  const num = formatNumberCompact(wert, lang)
  if (einheit === 'prozent') return `${num}%`
  if (einheit === 'usd_mrd') return lang === 'en' ? `$${num}B` : `${num} Mrd. USD`
  if (einheit === 'usd_mio') return lang === 'en' ? `$${num}M` : `${num} Mio. USD`
  if (einheit === 'ratio') return `${num}×`
  if (einheit === 'usd_je_einheit') return label.includes('$') ? `${num} ${label}` : `$${num}`
  return label ? `${num} ${label}` : num
}

function sortPeriodenAsc(perioden: SecSegmentProfitabilitaetPeriode[]): SecSegmentProfitabilitaetPeriode[] {
  return [...perioden].sort((a, b) => a.endDate.localeCompare(b.endDate))
}

function hauptSegmente(periode: SecSegmentProfitabilitaetPeriode): SecSegmentProfitabilitaetEintrag[] {
  const topLevel = periode.segmente.filter((s) => s.ebene !== 'sublinie')
  return topLevel.length > 0 ? topLevel : periode.segmente
}

function verifiziertePunkte(liste: SecKpiWertPunkt[] | undefined): SecKpiWertPunkt[] {
  if (!liste?.length) return []
  return liste
    .filter((p) => (p.verifiziert === true || p.abgeleitet === true) && Number.isFinite(p.wert))
    .sort((a, b) => a.endDate.localeCompare(b.endDate))
}

function bestimmeTrend(
  yoyPct: number | null,
  yoyDeltaPp: number | null,
  einheit: SecKpiEinheit,
): SecKpiTrend {
  const signal = einheit === 'prozent' ? (yoyDeltaPp ?? yoyPct) : yoyPct
  if (signal == null) return 'stabil'
  if (einheit === 'prozent') {
    if (signal >= 2.0) return 'beschleunigend'
    if (signal >= -0.5) return 'stabil'
    if (signal >= -2.5) return 'abschwaechend'
    return 'negativ'
  }
  if (signal >= 10) return 'beschleunigend'
  if (signal >= 0) return 'stabil'
  if (signal >= -5) return 'abschwaechend'
  return 'negativ'
}

function berechneLetztesFiskalJahr(paket: SecCompanyKpisPaket): number {
  let maxYear = 0
  for (const p of paket.segmenteJahr) if (p.fiskalJahr > maxYear) maxYear = p.fiskalJahr
  for (const p of paket.segmenteQuartal) if (p.fiskalJahr > maxYear) maxYear = p.fiskalJahr
  for (const s of paket.kpis) {
    for (const p of s.jahre) if (p.fiskalJahr > maxYear) maxYear = p.fiskalJahr
    for (const p of s.quartale) if (p.fiskalJahr > maxYear) maxYear = p.fiskalJahr
  }
  return maxYear
}

function istOperativeSerie(s: SecCompanyKpiSerie): boolean {
  if (s.sektion) {
    return s.sektion === 'operativ'
  }
  return (
    s.kategorie !== 'segment_umsatz' &&
    s.kategorie !== 'segment_ergebnis' &&
    s.kategorie !== 'segment_marge' &&
    s.kategorie !== 'konzern_finanzen' &&
    s.kategorie !== 'konzern_marge'
  )
}

/**
 * Erzeugt die deterministisch qualitätsgeprüfte SEC-KPI-Summary.
 * Gibt `null` zurück, wenn keine plausiblen, verifizierten Daten vorliegen.
 */
export function baueVerifizierteSecKpiSummary(
  paket: SecCompanyKpisPaket | null | undefined,
): SecKpiVerifizierteSummary | null {
  if (!paket || !paket.ok) return null

  const maxFy = berechneLetztesFiskalJahr(paket)
  const verifiziertAnteilPct =
    paket.verifiziertAnteilPct != null && Number.isFinite(paket.verifiziertAnteilPct)
      ? round1(paket.verifiziertAnteilPct)
      : null

  const anomalieSperrtEbeneB =
    paket.anomaliePruefung?.diagnose?.handlungsHinweis === 'ebene_b_sperren'
  const anomalieHinweis = paket.anomaliePruefung?.diagnose?.erklaerung ?? null
  const ebeneBVertrauenswuerdig =
    !anomalieSperrtEbeneB &&
    (verifiziertAnteilPct == null || verifiziertAnteilPct >= MIN_VERIFIZIERT_ANTEIL_PCT)
  const ebeneBBlockiertGrund = anomalieSperrtEbeneB
    ? `Anomalie-Prüfer hat Ebene B gesperrt: ${anomalieHinweis ?? 'MD&A-Extraktion unzuverlässig.'}`
    : ebeneBVertrauenswuerdig
      ? null
      : `Ebene-B-Verifikation unter ${MIN_VERIFIZIERT_ANTEIL_PCT} % (${verifiziertAnteilPct} %) — nur deterministische XBRL-Segmente aktiv.`

  // ── Ebene A: Deterministische Segment-Profitabilität ──
  const jahreAsc = sortPeriodenAsc(paket.segmenteJahr)
  const latestJahr = jahreAsc[jahreAsc.length - 1] ?? null
  const prevJahr = jahreAsc.length >= 2 ? jahreAsc[jahreAsc.length - 2]! : null

  const prevSegMap = new Map<string, SecSegmentProfitabilitaetEintrag>()
  if (prevJahr) {
    for (const s of hauptSegmente(prevJahr)) {
      prevSegMap.set(normName(s.name), s)
    }
  }

  const segmente: SecKpiSegmentSnapshot[] = []
  if (latestJahr) {
    for (const s of hauptSegmente(latestJahr)) {
      const margePct = inRange(s.margePct, SEG_MARGIN_MIN, SEG_MARGIN_MAX) ? round1(s.margePct) : null
      const anteilUmsatzPct = inRange(s.anteilUmsatzPct, SEG_SHARE_MIN + 0.001, SEG_SHARE_MAX)
        ? round1(s.anteilUmsatzPct)
        : null
      const yoyUmsatzPct = inRange(s.yoyUmsatzPct, SEG_YOY_MIN, SEG_YOY_MAX) ? round1(s.yoyUmsatzPct) : null

      const prev = prevSegMap.get(normName(s.name))
      let margeYoYDeltaPp: number | null = null
      if (margePct != null && prev && inRange(prev.margePct, SEG_MARGIN_MIN, SEG_MARGIN_MAX)) {
        const diff = round1(margePct - prev.margePct)
        // Große Sprünge > 40 Pp. sind fast immer Reclassifications / Restatements → verwerfen
        if (Math.abs(diff) <= SEG_MARGIN_DELTA_ABS_MAX) {
          margeYoYDeltaPp = diff
        }
      }

      if (anteilUmsatzPct == null && margePct == null && s.umsatzMio == null) continue

      segmente.push({
        name: s.name.trim(),
        umsatzMio: s.umsatzMio != null && Number.isFinite(s.umsatzMio) ? Math.round(s.umsatzMio * 10) / 10 : null,
        operatingIncomeMio:
          s.operatingIncomeMio != null && Number.isFinite(s.operatingIncomeMio)
            ? Math.round(s.operatingIncomeMio * 10) / 10
            : null,
        margePct,
        margeYoYDeltaPp,
        yoyUmsatzPct,
        anteilUmsatzPct,
        quelleFiling: latestJahr.quelleFiling,
      })
    }
  }
  segmente.sort((a, b) => (b.anteilUmsatzPct ?? b.umsatzMio ?? 0) - (a.anteilUmsatzPct ?? a.umsatzMio ?? 0))

  // Kernsegment & Mix-Shift (deterministisch)
  const kernSegment = segmente.find((s) => s.margePct != null) ?? segmente[0] ?? null
  const kernSegmentName = kernSegment?.name ?? null
  const kernSegmentMargeDeltaPp = kernSegment?.margeYoYDeltaPp ?? null

  let mixShiftPositiv: boolean | null = null
  const mitMargeUndWachstum = segmente.filter((s) => s.margePct != null && s.yoyUmsatzPct != null)
  if (mitMargeUndWachstum.length >= 2) {
    const byMargin = [...mitMargeUndWachstum].sort((a, b) => (b.margePct ?? 0) - (a.margePct ?? 0))
    const highMargin = byMargin[0]!
    const lowMargin = byMargin[byMargin.length - 1]!
    if (highMargin.margePct! - lowMargin.margePct! >= 5) {
      if (highMargin.yoyUmsatzPct! > lowMargin.yoyUmsatzPct! + 2) mixShiftPositiv = true
      else if (lowMargin.yoyUmsatzPct! > highMargin.yoyUmsatzPct! + 2) mixShiftPositiv = false
    }
  }

  // ── Konzern-Margen (XBRL deterministisch) ──
  const konzernMargen: SecKpiKonzernMargeSnapshot[] = []
  for (const s of paket.kpis) {
    if (s.sektion !== 'konzern_marge' && s.kategorie !== 'konzern_marge') continue
    if (s.istHistorisch) continue
    const ttm = verifiziertePunkte(s.ttm)
    const jahre = verifiziertePunkte(s.jahre)
    const latest = ttm[ttm.length - 1] ?? jahre[jahre.length - 1]
    if (!latest || !inRange(latest.wert, CORP_MARGIN_MIN, CORP_MARGIN_MAX)) continue
    let yoyDeltaPp =
      latest.yoyDeltaPp != null && Math.abs(latest.yoyDeltaPp) <= SEG_MARGIN_DELTA_ABS_MAX
        ? round1(latest.yoyDeltaPp)
        : null
    if (yoyDeltaPp == null && jahre.length >= 2) {
      const a = jahre[jahre.length - 1]!
      const b = jahre[jahre.length - 2]!
      if (inRange(a.wert, CORP_MARGIN_MIN, CORP_MARGIN_MAX) && inRange(b.wert, CORP_MARGIN_MIN, CORP_MARGIN_MAX)) {
        const diff = round1(a.wert - b.wert)
        if (Math.abs(diff) <= SEG_MARGIN_DELTA_ABS_MAX) yoyDeltaPp = diff
      }
    }
    konzernMargen.push({
      id: s.id,
      name: s.name,
      wertPct: round1(latest.wert),
      yoyDeltaPp,
      periode: latest.label || latest.periodenKey,
    })
  }

  // ── Ebene B: Strikt verifizierte operative MD&A-KPIs ──
  const operativeKpis: SecKpiOperativSnapshot[] = []
  if (ebeneBVertrauenswuerdig) {
    for (const s of paket.kpis) {
      if (!istOperativeSerie(s)) continue
      if (s.istHistorisch) continue

      const jahre = verifiziertePunkte(s.jahre)
      const quartale = verifiziertePunkte(s.quartale)
      const ttm = verifiziertePunkte(s.ttm)
      const latestJahrPt = jahre[jahre.length - 1] ?? null
      const latestQPt = quartale[quartale.length - 1] ?? null
      const latestTtmPt = ttm[ttm.length - 1] ?? null

      // Neuesten verifizierten Punkt wählen (Quartal bevorzugen, wenn neuer als Jahr)
      const latest =
        latestQPt && (!latestJahrPt || latestQPt.endDate > latestJahrPt.endDate)
          ? latestQPt
          : latestJahrPt
      if (!latest) continue

      // Veraltete Serien verwerfen (> 2 Geschäftsjahre hinter Paket-Stand)
      if (maxFy > 0 && latest.fiskalJahr < maxFy - MAX_STALE_YEARS) continue

      const yoyPct =
        latest.yoyPct != null && Number.isFinite(latest.yoyPct) && Math.abs(latest.yoyPct) <= OP_KPI_YOY_ABS_MAX
          ? round1(latest.yoyPct)
          : null
      const yoyDeltaPp =
        latest.yoyDeltaPp != null &&
        Number.isFinite(latest.yoyDeltaPp) &&
        Math.abs(latest.yoyDeltaPp) <= SEG_MARGIN_DELTA_ABS_MAX
          ? round1(latest.yoyDeltaPp)
          : null

      const cagr3jPct =
        s.cagr3jPct != null && Number.isFinite(s.cagr3jPct) && Math.abs(s.cagr3jPct) <= 200
          ? round1(s.cagr3jPct)
          : null
      const cagr5jPct =
        s.cagr5jPct != null && Number.isFinite(s.cagr5jPct) && Math.abs(s.cagr5jPct) <= 200
          ? round1(s.cagr5jPct)
          : null

      operativeKpis.push({
        id: s.id,
        name: s.name,
        kategorie: s.kategorie,
        einheit: s.einheit,
        einheitLabel: s.einheitLabel,
        aktuellWert: latest.wert,
        aktuellPeriode: latest.label || latest.periodenKey,
        ttmWert: latestTtmPt ? latestTtmPt.wert : null,
        yoyPct,
        yoyDeltaPp,
        cagr3jPct,
        cagr5jPct,
        quelleFiling: latest.quelleFiling,
        quellZitat: latest.quellZitat,
        trend: bestimmeTrend(yoyPct, yoyDeltaPp, s.einheit),
      })
    }
  }

  // Stand-Datum & Periode
  let standPeriode = latestJahr?.label ?? latestJahr?.periodenKey ?? ''
  let standDatum = latestJahr?.endDate ?? ''
  const latestQSeg = sortPeriodenAsc(paket.segmenteQuartal).at(-1)
  if (latestQSeg && latestQSeg.endDate > standDatum) {
    standPeriode = latestQSeg.label || latestQSeg.periodenKey
    standDatum = latestQSeg.endDate
  }
  if (!standPeriode && operativeKpis[0]) {
    standPeriode = operativeKpis[0].aktuellPeriode
  }
  if (!standDatum) {
    standDatum = paket.geladenAm.slice(0, 10)
  }

  if (segmente.length === 0 && operativeKpis.length === 0 && konzernMargen.length === 0) {
    return null
  }

  return {
    ticker: paket.ticker,
    standPeriode: standPeriode || `FY${maxFy}`,
    standDatum,
    anzahl10k: paket.anzahl10k,
    anzahl10q: paket.anzahl10q,
    verifiziertAnteilPct,
    ebeneBVertrauenswuerdig,
    ebeneBBlockiertGrund,
    anomalieHinweis,
    segmente,
    kernSegmentMargeDeltaPp,
    kernSegmentName,
    mixShiftPositiv,
    operativeKpis,
    konzernMargen,
  }
}

export function baueSecKpiNachkaufKompakt(
  summary: SecKpiVerifizierteSummary | null,
): SecKpiNachkaufKompakt | null {
  if (!summary) return null
  const kernSeg = summary.segmente.find((s) => s.name === summary.kernSegmentName) ?? summary.segmente[0] ?? null
  const operativePositivCount = summary.operativeKpis.filter((k) => k.trend === 'beschleunigend').length
  const operativeNegativCount = summary.operativeKpis.filter((k) => k.trend === 'negativ').length

  return {
    standPeriode: summary.standPeriode,
    verifiziertAnteilPct: summary.verifiziertAnteilPct,
    anzahlSegmente: summary.segmente.length,
    anzahlOperativeKpis: summary.operativeKpis.length,
    kernSegmentName: summary.kernSegmentName,
    kernSegmentMargePct: kernSeg?.margePct ?? null,
    kernSegmentMargeDeltaPp: summary.kernSegmentMargeDeltaPp,
    mixShiftPositiv: summary.mixShiftPositiv,
    operativePositivCount,
    operativeNegativCount,
    topSegmente: summary.segmente.slice(0, 4).map((s) => ({
      name: s.name,
      anteilPct: s.anteilUmsatzPct,
      margePct: s.margePct,
      margeDeltaPp: s.margeYoYDeltaPp,
      yoyPct: s.yoyUmsatzPct,
    })),
    topKpis: summary.operativeKpis.slice(0, 5).map((k) => ({
      name: k.name,
      wertText: formatKpiWertText(k.aktuellWert, k.einheit, k.einheitLabel, 'de'),
      periode: k.aktuellPeriode,
      yoyPct: k.yoyPct,
      cagr3jPct: k.cagr3jPct,
    })),
  }
}

export function baueSecKpiYoutubeBlock(
  summary: SecKpiVerifizierteSummary | null,
): SecKpiYoutubeBlock | null {
  if (!summary) return null
  return {
    asOfPeriod: toEnglishPeriod(summary.standPeriode),
    asOfDate: summary.standDatum,
    verifiedPct: summary.verifiziertAnteilPct,
    filingsCountLabel: `${summary.anzahl10k}× 10-K / ${summary.anzahl10q}× 10-Q`,
    segments: summary.segmente.slice(0, 6).map((s) => ({
      name: s.name,
      revenueUsdM: s.umsatzMio,
      sharePct: s.anteilUmsatzPct,
      operatingMarginPct: s.margePct,
      marginDeltaPp: s.margeYoYDeltaPp,
      yoyGrowthPct: s.yoyUmsatzPct,
      filing: toEnglishPeriod(s.quelleFiling),
    })),
    operationalKpis: summary.operativeKpis.slice(0, 8).map((k) => ({
      id: k.id,
      name: k.name,
      latestValueText: formatKpiWertText(k.aktuellWert, k.einheit, k.einheitLabel, 'en'),
      latestPeriod: toEnglishPeriod(k.aktuellPeriode),
      ttmValueText:
        k.ttmWert != null ? formatKpiWertText(k.ttmWert, k.einheit, k.einheitLabel, 'en') : null,
      yoyPct: k.yoyPct,
      yoyDeltaPp: k.yoyDeltaPp,
      cagr3yPct: k.cagr3jPct,
      cagr5yPct: k.cagr5jPct,
      filing: toEnglishPeriod(k.quelleFiling),
      quote: k.quellZitat ? k.quellZitat.slice(0, 220) : null,
    })),
    corporateMargins: summary.konzernMargen.slice(0, 5).map((m) => ({
      name: m.name,
      valuePct: m.wertPct,
      yoyDeltaPp: m.yoyDeltaPp,
      period: toEnglishPeriod(m.periode),
    })),
  }
}

// ---------------------------------------------------------------------------
// Deutsche Formatter (Nachkauf-Radar)
// ---------------------------------------------------------------------------

export function formatSecKpiKurzFuerScan(k: SecKpiNachkaufKompakt | null | undefined): string | null {
  if (!k) return null
  const teile: string[] = []
  if (k.kernSegmentName && k.kernSegmentMargePct != null) {
    const delta =
      k.kernSegmentMargeDeltaPp != null
        ? ` (${k.kernSegmentMargeDeltaPp > 0 ? '+' : ''}${k.kernSegmentMargeDeltaPp.toFixed(1)} Pp. YoY)`
        : ''
    teile.push(`SEC ${k.kernSegmentName}: OI-Marge ${k.kernSegmentMargePct.toFixed(1)} %${delta}`)
  }
  if (k.mixShiftPositiv === true) teile.push('Mix-Shift margenpositiv')
  else if (k.mixShiftPositiv === false) teile.push('Mix-Shift margenbelastend')
  for (const kpi of k.topKpis.slice(0, 2)) {
    const yoy = kpi.yoyPct != null ? ` (${kpi.yoyPct > 0 ? '+' : ''}${kpi.yoyPct.toFixed(1)} % YoY)` : ''
    teile.push(`${kpi.name}: ${kpi.wertText}${yoy}`)
  }
  if (!teile.length) return null
  return `${teile.join(' · ')} [${k.standPeriode}${k.verifiziertAnteilPct != null ? `, ${k.verifiziertAnteilPct} % verif.` : ''}]`
}

export function formatSecKpiKurzFuerKaufempfehlung(
  k: SecKpiNachkaufKompakt | null | undefined,
): string | null {
  if (!k) return null
  const segText = k.topSegmente
    .slice(0, 3)
    .map((s) => {
      const m = s.margePct != null ? ` OI ${s.margePct.toFixed(1)} %` : ''
      const d = s.margeDeltaPp != null ? ` (${s.margeDeltaPp > 0 ? '+' : ''}${s.margeDeltaPp.toFixed(1)} Pp.)` : ''
      const y = s.yoyPct != null ? ` YoY ${s.yoyPct > 0 ? '+' : ''}${s.yoyPct.toFixed(1)} %` : ''
      return `${s.name}${m}${d}${y}`
    })
    .join('; ')
  const kpiText = k.topKpis
    .slice(0, 3)
    .map((x) => `${x.name} ${x.wertText}${x.yoyPct != null ? ` (${x.yoyPct > 0 ? '+' : ''}${x.yoyPct.toFixed(1)} %)` : ''}`)
    .join('; ')
  const parts = [
    segText ? `Segmente (${k.standPeriode}): ${segText}` : '',
    kpiText ? `Verifizierte KPIs: ${kpiText}` : '',
  ].filter(Boolean)
  return parts.length ? parts.join(' | ') : null
}

export function formatSecKpiBlockFuerDeepResearch(
  summary: SecKpiVerifizierteSummary | null | undefined,
): string | null {
  if (!summary) return null
  const lines: string[] = [
    `Stand: ${summary.standPeriode} (${summary.standDatum}) | Quelle: ${summary.anzahl10k}× 10-K, ${summary.anzahl10q}× 10-Q | MD&A-Verifikation: ${summary.verifiziertAnteilPct != null ? `${summary.verifiziertAnteilPct} %` : 'nur XBRL-Ebene A'}`,
  ]
  if (summary.ebeneBBlockiertGrund) {
    lines.push(`Hinweis: ${summary.ebeneBBlockiertGrund}`)
  } else if (summary.anomalieHinweis) {
    lines.push(`Anomalie-Prüfer: ${summary.anomalieHinweis}`)
  }
  if (summary.segmente.length > 0) {
    lines.push('Segment-Profitabilität (deterministisch XBRL/iXBRL):')
    for (const s of summary.segmente.slice(0, 6)) {
      const share = s.anteilUmsatzPct != null ? `${s.anteilUmsatzPct.toFixed(1)} % Anteil` : ''
      const oi = s.margePct != null ? `OI-Marge ${s.margePct.toFixed(1)} %` : 'OI-Marge n/a'
      const d = s.margeYoYDeltaPp != null ? ` (${s.margeYoYDeltaPp > 0 ? '+' : ''}${s.margeYoYDeltaPp.toFixed(1)} Pp. YoY)` : ''
      const yoy = s.yoyUmsatzPct != null ? `Umsatz YoY ${s.yoyUmsatzPct > 0 ? '+' : ''}${s.yoyUmsatzPct.toFixed(1)} %` : ''
      lines.push(`- ${s.name}: ${[share, oi + d, yoy].filter(Boolean).join(' · ')} [${s.quelleFiling}]`)
    }
  }
  if (summary.konzernMargen.length > 0) {
    lines.push('Konzern-Margen (SEC XBRL):')
    for (const m of summary.konzernMargen.slice(0, 5)) {
      const d = m.yoyDeltaPp != null ? ` (${m.yoyDeltaPp > 0 ? '+' : ''}${m.yoyDeltaPp.toFixed(1)} Pp. YoY)` : ''
      lines.push(`- ${m.name}: ${m.wertPct.toFixed(1)} %${d} [${m.periode}]`)
    }
  }
  if (summary.operativeKpis.length > 0) {
    lines.push('Verifizierte operative MD&A-KPIs (wörtlich gegen Filing geprüft):')
    for (const k of summary.operativeKpis.slice(0, 8)) {
      const val = formatKpiWertText(k.aktuellWert, k.einheit, k.einheitLabel, 'de')
      const yoy = k.yoyPct != null ? `YoY ${k.yoyPct > 0 ? '+' : ''}${k.yoyPct.toFixed(1)} %` : ''
      const pp = k.yoyDeltaPp != null ? `${k.yoyDeltaPp > 0 ? '+' : ''}${k.yoyDeltaPp.toFixed(1)} Pp.` : ''
      const cagr = k.cagr3jPct != null ? `3J-CAGR ${k.cagr3jPct > 0 ? '+' : ''}${k.cagr3jPct.toFixed(1)} %` : ''
      lines.push(
        `- ${k.name}: ${val} (${k.aktuellPeriode})${[yoy, pp, cagr].filter(Boolean).length ? ` · ${[yoy, pp, cagr].filter(Boolean).join(', ')}` : ''} [${k.quelleFiling}]`,
      )
    }
  }
  return lines.join('\n')
}

// ---------------------------------------------------------------------------
// 100 % Englischer Formatter (alle YouTube-Videoformate)
// ---------------------------------------------------------------------------

export function formatSecKpiPromptBlockEn(
  block: SecKpiYoutubeBlock | null | undefined,
  opts?: {
    maxSegments?: number
    maxKpis?: number
    historicalBaselineOnly?: boolean
  },
): string | null {
  if (!block) return null
  const maxSeg = opts?.maxSegments ?? 5
  const maxKpi = opts?.maxKpis ?? 6
  const header = opts?.historicalBaselineOnly
    ? `HISTORICAL SEC-VERIFIED BASELINE (as of ${block.asOfPeriod}, ${block.asOfDate}; ${block.filingsCountLabel} — DO NOT overwrite current-quarter actuals with these historical values):`
    : `VERIFIED SEC 10-K / 10-Q KPIs & SEGMENT PROFITABILITY (as of ${block.asOfPeriod}, ${block.asOfDate}; ${block.filingsCountLabel}${block.verifiedPct != null ? `; ${block.verifiedPct}% verbatim filing-verified` : ''}):`

  const lines: string[] = [header]
  if (block.segments.length > 0) {
    lines.push('Segments (Operating Margin & YoY Growth — deterministic XBRL/iXBRL):')
    for (const s of block.segments.slice(0, maxSeg)) {
      const bits = [
        s.sharePct != null ? `${s.sharePct.toFixed(1)}% of revenue` : '',
        s.operatingMarginPct != null ? `${s.operatingMarginPct.toFixed(1)}% op margin` : '',
        s.marginDeltaPp != null ? `${s.marginDeltaPp > 0 ? '+' : ''}${s.marginDeltaPp.toFixed(1)} pp YoY` : '',
        s.yoyGrowthPct != null ? `${s.yoyGrowthPct > 0 ? '+' : ''}${s.yoyGrowthPct.toFixed(1)}% YoY rev` : '',
      ].filter(Boolean)
      lines.push(`- ${s.name}: ${bits.join(' | ')} [${s.filing}]`)
    }
  }
  if (block.operationalKpis.length > 0) {
    lines.push('Operational MD&A KPIs (verbatim-verified against SEC filings):')
    for (const k of block.operationalKpis.slice(0, maxKpi)) {
      const bits = [
        `${k.latestValueText} (${k.latestPeriod})`,
        k.ttmValueText ? `TTM ${k.ttmValueText}` : '',
        k.yoyPct != null ? `${k.yoyPct > 0 ? '+' : ''}${k.yoyPct.toFixed(1)}% YoY` : '',
        k.yoyDeltaPp != null ? `${k.yoyDeltaPp > 0 ? '+' : ''}${k.yoyDeltaPp.toFixed(1)} pp YoY` : '',
        k.cagr3yPct != null ? `3Y CAGR ${k.cagr3yPct > 0 ? '+' : ''}${k.cagr3yPct.toFixed(1)}%` : '',
      ].filter(Boolean)
      lines.push(`- ${k.name}: ${bits.join(' | ')} [${k.filing}]`)
    }
  }
  if (lines.length <= 1) return null
  return lines.join('\n')
}
