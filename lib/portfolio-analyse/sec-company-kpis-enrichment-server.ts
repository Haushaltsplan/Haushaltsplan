/**
 * Fiscal.ai-Grade KPI-Anreicherung (100 % deterministisch, 0 €):
 *  1. Konzern-Finanzen & Konzern-Margen (Brutto, EBIT, EBITDA, Netto, FCF) direkt aus SEC XBRL
 *     (über `ladeSecFundamentaldaten` — bis 12 Jahre & 40 Quartale!).
 *  2. Konvertiert Ebene-A-Segmente (Umsatz, Operating Income, Marge %) in erstklassige KPI-Serien.
 *  3. Verschmilzt Ebene A & Ebene B ohne Duplikate (iXBRL hat Vorrang, ältere Pre-2019-Werte füllen Lücken).
 *  4. Synthetisiert fehlende Segment-Margen % (`OI / Umsatz × 100`) auch für Ebene-B-Segmente.
 *  5. Berechnet rollierende 4-Quartals-TTM-Zeitreihen (inkl. exakter TTM-Margen & TTM-YoY %).
 *  6. Berechnet 3J-, 5J- und 10J-CAGR für jede Serie.
 */

import { periodenSchluesselFuerDatum } from '@/lib/portfolio-analyse/sec-company-kpis-segment-server'
import type {
  SecCompanyKpiSerie,
  SecKpiWertPunkt,
  SecSegmentProfitabilitaetPeriode,
} from '@/lib/portfolio-analyse/sec-company-kpis-types'
import { ladeSecFundamentaldaten } from '@/lib/portfolio-analyse/sec-fundamentaldaten-server'

function runde1(n: number): number {
  return Math.round(n * 10) / 10
}

function runde2(n: number): number {
  return Math.round(n * 100) / 100
}

function slug(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/&amp;/g, 'and')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64)
}

function normSegKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/&amp;/g, 'and')
    .replace(/\((?:umsatz|operatives\s+ergebnis|oi[- ]marge|bruttomarge|bruttogewinn|loss)\)/gi, ' ')
    .replace(
      /\b(segments?|revenues?|sales|operating\s+income|operating\s+profit|operating\s+margin|gross\s+margin|gross\s+profit|oi[- ]marge|margin|percentage|percent|member|total|loss)\b/g,
      ' ',
    )
    .replace(/[^a-z0-9]+/g, '')
    .trim()
}

const GEO_ONLY_SEG_RE =
  /^(?:united\s+states|u\.?s\.?a?\.?|other\s+countries|non[- ]?u\.?s\.?|international|americas|north\s+america|south\s+america|latin\s+america|emea|apac|asia[- ]pacific|europe|asia|middle\s+east|africa|rest\s+of\s+(?:the\s+)?world|domestic|foreign|other\s+americas)$/i

function istGeoNurSegment(name: string): boolean {
  return GEO_ONLY_SEG_RE.test(name.trim())
}

const SKIP_LEGACY_SEG_NAME_RE =
  /^(?:google\s+inc\.?|alphabet\s+inc\.?|mastercard\s+incorporated|total\s+revenues?|consolidated\s+revenues?|operating\s+income|net\s+income|diluted\s+eps|weighted\s+average\s+shares|other|[\d.,\s%-]+)$/i

const JUNK_SEG_NAME_RE =
  /\b(?:cost\s+of\b|selling\s+and\s+admin|income\s+before|income\s+tax(?:es)?|continuing\s+operations|discontinued\s+operations|gain\s+on\s+sale|loss\s+on\s+sale|integration\s+expenses?|transaction\s+expenses?|operating\s+margin\s*%|u\.?s\.?\s+revenue|international\s+revenue)\b/i

const JUNK_MDA_NAME_RE =
  /^(?:total\s+(?:revenues?|operating\s+expenses?|share[- ]based\s+compensation)|net\s+income(?:\s+attributable|\s+per\s+share)?|operating\s+income|operating\s+profit|diluted\s+(?:earnings\s+per\s+share|eps)|basic\s+(?:earnings\s+per\s+share|eps)|weighted[- ]average\s+shares|cash\s+dividends?\s+per\s+share|share[- ]based\s+compensation)/i

/** Deterministisches Parent-Segment-Mapping für bekannte Umsatz-Disaggregations-Sublinien. */
const SUBLINIE_ZU_PARENT_RE: Array<{ re: RegExp; parent: string }> = [
  { re: /^google\s+(?:search|properties|network|subscriptions?|other)\b/i, parent: 'Google Services' },
  { re: /^youtube\s+(?:ads?|advertising)\b/i, parent: 'Google Services' },
  { re: /^fire\s+protection\b/i, parent: 'All Other Segments' },
  { re: /^uniform\s+direct\s+sales?\b/i, parent: 'All Other Segments' },
  { re: /^(?:office\s+commercial|linkedin|dynamics)\b/i, parent: 'Productivity and Business Processes' },
  { re: /^(?:server\s+products|azure|enterprise\s+services)\b/i, parent: 'Intelligent Cloud' },
  { re: /^(?:windows|xbox|gaming|devices)\b/i, parent: 'More Personal Computing' },
]

function bestimmeParentKandidat(name: string, bekannteParents: string[]): string | null {
  for (const rule of SUBLINIE_ZU_PARENT_RE) {
    if (!rule.re.test(name.trim())) continue
    const hit = bekannteParents.find(
      (p) => normSegKey(p) === normSegKey(rule.parent) || p.toLowerCase() === rule.parent.toLowerCase(),
    )
    if (hit && normSegKey(hit) !== normSegKey(name)) return hit
  }
  return null
}

/** Verwirft offensichtliche Zeilen-/Spalten-Verwechslungen in Quartalswerten (z. B. Konzernumsatz statt Teilsegment, Wachstums-% in Kartenanzahl, 0-Platzhalter). */
function bereinigeQuartalsBleedGegenJahr(
  serie: SecCompanyKpiSerie,
  konzernUmsatzByKey?: Map<string, number>,
): SecCompanyKpiSerie {
  if (serie.jahre.length === 0 || serie.quartale.length === 0) return serie
  const fyByYear = new Map(serie.jahre.map((j) => [j.fiskalJahr, j.wert]))
  const jVals = serie.jahre.map((j) => Math.abs(j.wert)).filter((v) => v > 0).sort((a, b) => a - b)
  const jMed = jVals.length ? jVals[Math.floor(jVals.length / 2)]! : null
  const istPct = serie.einheit === 'prozent'

  const sauberQ = serie.quartale.filter((q) => {
    if (q.abgeleitet) return true
    const sameYearRef = fyByYear.get(q.fiskalJahr) ?? fyByYear.get(q.fiskalJahr - 1) ?? null

    // 1) Null-Platzhalter in positiven Volumen-/Bestands-/Umsatzserien
    if (q.wert === 0 && jMed != null && jMed > 10 && !istPct) {
      return false
    }
    // 2) Wachstums-% / Mini-Zahl irrtümlich in Bestands-/GDV-Serie (z. B. 7.7 statt 2.000 Mio. Karten)
    if (!serie.additiv && !istPct && jMed != null && jMed > 50 && Math.abs(q.wert) < jMed * 0.05) {
      return false
    }
    // 3) Additiver Quartalswert > 58 % des EIGENEN Jahreswerts (NIEMALS gegen 10J-Median prüfen!)
    if (serie.additiv && sameYearRef != null && sameYearRef > 0 && q.wert > 0 && q.wert > sameYearRef * 0.58) {
      return false
    }
    // 4) Extremes Prozent-Artefakt bei organischem Wachstum (z. B. 76,9 % Umsatzmix statt ~8 % Wachstum)
    if (serie.kategorie === 'wachstum_retention' && istPct && jMed != null && jMed < 20 && Math.abs(q.wert) > 45) {
      return false
    }
    // 5) Teil-Umsatzserie hat exakt den Konzern-Gesamtumsatz derselben Periode erwischt
    if (
      serie.kategorie === 'segment_umsatz' &&
      konzernUmsatzByKey &&
      sameYearRef != null
    ) {
      const kRev = konzernUmsatzByKey.get(q.periodenKey)
      if (kRev != null && kRev > 10 && Math.abs(q.wert - kRev) <= 1 && sameYearRef < kRev * 3.5) {
        return false
      }
    }
    return true
  })
  return { ...serie, quartale: mitYoy(sauberQ, 'quartal', istPct) }
}

function berechneYoy(aktuell: number, vorjahr: number): number | null {
  if (!Number.isFinite(aktuell) || !Number.isFinite(vorjahr) || Math.abs(vorjahr) < 0.01) return null
  if (aktuell * vorjahr < 0) return null
  const pct = ((aktuell - vorjahr) / Math.abs(vorjahr)) * 100
  if (!Number.isFinite(pct) || Math.abs(pct) > 2000) return null
  return runde1(pct)
}

function mitYoy(
  punkte: SecKpiWertPunkt[],
  modus: 'jahr' | 'quartal',
  istProzent = false,
): SecKpiWertPunkt[] {
  const sorted = [...punkte].sort((a, b) => a.periodenKey.localeCompare(b.periodenKey))
  const byKey = new Map(sorted.map((p) => [p.periodenKey, p.wert]))
  return sorted.map((p) => {
    const prevKey =
      modus === 'jahr'
        ? `FY${p.fiskalJahr - 1}`
        : `FY${p.fiskalJahr - 1}-Q${p.quartal}`
    const prev = byKey.get(prevKey)
    return {
      ...p,
      yoyPct: prev != null ? berechneYoy(p.wert, prev) : null,
      ...(istProzent && prev != null
        ? { yoyDeltaPp: runde1(p.wert - prev) }
        : {}),
    }
  })
}

function berechneCagr(jahre: SecKpiWertPunkt[], spanne: number): number | null {
  if (jahre.length < 2) return null
  const sorted = [...jahre].sort((a, b) => a.fiskalJahr - b.fiskalJahr)
  const ende = sorted.at(-1)!
  if (!(ende.wert > 0)) return null
  const zielJahr = ende.fiskalJahr - spanne
  // Exaktes Zieljahr, sonst ±1 Jahr Toleranz
  const start =
    sorted.find((j) => j.fiskalJahr === zielJahr && j.wert > 0) ??
    sorted.find((j) => Math.abs(j.fiskalJahr - zielJahr) === 1 && j.wert > 0)
  if (!start) return null
  const n = ende.fiskalJahr - start.fiskalJahr
  if (n < Math.max(2, spanne - 1)) return null
  const cagr = (Math.pow(ende.wert / start.wert, 1 / n) - 1) * 100
  if (!Number.isFinite(cagr) || Math.abs(cagr) > 500) return null
  return runde1(cagr)
}

function istAufeinanderfolgend(a: SecKpiWertPunkt, b: SecKpiWertPunkt): boolean {
  if (a.quartal == null || b.quartal == null) return false
  const idxA = a.fiskalJahr * 4 + (a.quartal - 1)
  const idxB = b.fiskalJahr * 4 + (b.quartal - 1)
  return idxB - idxA === 1
}

/** Berechnet rollierende 4-Quartals-TTM-Werte für eine einzelne Serie. */
export function berechneTtmPunkte(
  serie: SecCompanyKpiSerie,
  opts?: { zaehlerTtm?: SecKpiWertPunkt[]; nennerTtm?: SecKpiWertPunkt[] },
): SecKpiWertPunkt[] {
  const qs = [...serie.quartale].sort((a, b) => a.periodenKey.localeCompare(b.periodenKey))

  // Exakte TTM-Marge % aus TTM-Zähler / TTM-Nenner
  if (serie.einheit === 'prozent' && opts?.zaehlerTtm?.length && opts?.nennerTtm?.length) {
    const nMap = new Map(opts.nennerTtm.map((p) => [p.periodenKey, p.wert]))
    const out: SecKpiWertPunkt[] = []
    for (const z of opts.zaehlerTtm) {
      const n = nMap.get(z.periodenKey)
      if (n == null || n <= 0) continue
      const m = (z.wert / n) * 100
      if (!Number.isFinite(m) || m < -300 || m > 100) continue
      out.push({
        ...z,
        wert: runde1(m),
        quelleFiling: 'TTM (4Q-Summe / Umsatz)',
        quellZitat: `${z.wert} / ${n}`,
        abgeleitet: true,
      })
    }
    if (out.length > 0) return mitYoy(out, 'quartal', true)
  }

  if (qs.length < 4) return []
  const out: SecKpiWertPunkt[] = []
  for (let i = 3; i < qs.length; i++) {
    const win = [qs[i - 3]!, qs[i - 2]!, qs[i - 1]!, qs[i]!]
    if (
      !istAufeinanderfolgend(win[0]!, win[1]!) ||
      !istAufeinanderfolgend(win[1]!, win[2]!) ||
      !istAufeinanderfolgend(win[2]!, win[3]!)
    ) {
      continue
    }
    const last = win[3]!
    const sum = win[0]!.wert + win[1]!.wert + win[2]!.wert + win[3]!.wert
    const val = serie.additiv ? runde1(sum) : runde2(sum / 4)
    out.push({
      periodenKey: last.periodenKey,
      label: `TTM ${last.label}`,
      endDate: last.endDate,
      fiskalJahr: last.fiskalJahr,
      quartal: last.quartal,
      wert: val,
      yoyPct: null,
      quelleFiling: serie.additiv ? 'TTM (4Q-Summe)' : 'TTM (4Q-Ø)',
      quellZitat: win.map((w) => w.wert).join(' + '),
      verifiziert: true,
      abgeleitet: true,
    })
  }
  return mitYoy(out, 'quartal', serie.einheit === 'prozent')
}

function mergeWertPunktListen(
  primär: SecKpiWertPunkt[],
  sekundär: SecKpiWertPunkt[],
  modus: 'jahr' | 'quartal',
  istProzent = false,
): SecKpiWertPunkt[] {
  const map = new Map<string, SecKpiWertPunkt>()
  for (const p of sekundär) map.set(p.periodenKey, p)
  // Primär (iXBRL / auditiert) überschreibt Sekundär
  for (const p of primär) map.set(p.periodenKey, p)
  return mitYoy([...map.values()], modus, istProzent)
}

/**
 * Baut Konzern-Finanzen & Konzern-Margen (Brutto, EBIT, EBITDA, Netto, FCF)
 * direkt aus SEC XBRL (`ladeSecFundamentaldaten`, 0 €).
 */
export async function baueKonzernFinanzenUndMargenKpis(opts: {
  ticker: string
  firmenname: string
  isin?: string | null
  fyEndMonth: number
}): Promise<SecCompanyKpiSerie[]> {
  const ident = {
    ticker: opts.ticker,
    slug: opts.ticker.toLowerCase(),
    firmenname: opts.firmenname,
    isin: opts.isin ?? undefined,
  }
  const [jahrRoh, quartalRoh] = await Promise.all([
    ladeSecFundamentaldaten(ident, 'jahr').catch(() => null),
    ladeSecFundamentaldaten(ident, 'quartal').catch(() => null),
  ])
  if (!jahrRoh && !quartalRoh) return []

  const leseSerie = (
    roh: typeof jahrRoh,
    zeileId: string,
    modus: 'jahr' | 'quartal',
  ): SecKpiWertPunkt[] => {
    if (!roh) return []
    const z = roh.zeilen.find((x) => x.id === zeileId)
    if (!z) return []
    const map = new Map<string, SecKpiWertPunkt>()
    for (const [iso, val] of Object.entries(z.werte)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || val == null || !Number.isFinite(val)) continue
      const keyInfo = periodenSchluesselFuerDatum(iso, opts.fyEndMonth, modus)
      if (!keyInfo) continue
      map.set(keyInfo.periodenKey, {
        periodenKey: keyInfo.periodenKey,
        label: keyInfo.label,
        endDate: iso,
        fiskalJahr: keyInfo.fiskalJahr,
        quartal: keyInfo.quartal,
        wert: runde1(val),
        yoyPct: null,
        quelleFiling: modus === 'jahr' ? `SEC XBRL ${keyInfo.label}` : `SEC XBRL ${keyInfo.label}`,
        quellZitat: null,
        verifiziert: true,
      })
    }
    const sorted = [...map.values()].sort((a, b) => a.periodenKey.localeCompare(b.periodenKey))
    const maxPts = modus === 'jahr' ? 12 : 42
    return mitYoy(sorted.slice(-maxPts), modus)
  }

  const baueMargeAus = (
    zaehler: SecKpiWertPunkt[],
    nenner: SecKpiWertPunkt[],
    modus: 'jahr' | 'quartal',
  ): SecKpiWertPunkt[] => {
    const nMap = new Map(nenner.map((p) => [p.periodenKey, p.wert]))
    const out: SecKpiWertPunkt[] = []
    for (const z of zaehler) {
      const n = nMap.get(z.periodenKey)
      if (n == null || n <= 0) continue
      const m = (z.wert / n) * 100
      if (!Number.isFinite(m) || m < -250 || m > 100) continue
      out.push({
        ...z,
        wert: runde1(m),
        quelleFiling: `SEC XBRL berechnet (${z.label})`,
        abgeleitet: true,
      })
    }
    return mitYoy(out, modus, true)
  }

  const revJ = leseSerie(jahrRoh, 'umsatz', 'jahr')
  const revQ = leseSerie(quartalRoh, 'umsatz', 'quartal')
  if (revJ.length === 0 && revQ.length === 0) return []

  const grossJ = leseSerie(jahrRoh, 'bruttogewinn', 'jahr')
  const grossQ = leseSerie(quartalRoh, 'bruttogewinn', 'quartal')
  const ebitJ = leseSerie(jahrRoh, 'ebit', 'jahr')
  const ebitQ = leseSerie(quartalRoh, 'ebit', 'quartal')
  const ebitdaJ = leseSerie(jahrRoh, 'ebitda', 'jahr')
  const ebitdaQ = leseSerie(quartalRoh, 'ebitda', 'quartal')
  const niJ = leseSerie(jahrRoh, 'nettogewinn', 'jahr')
  const niQ = leseSerie(quartalRoh, 'nettogewinn', 'quartal')
  const fcfJ = leseSerie(jahrRoh, 'fcf', 'jahr')
  const fcfQ = leseSerie(quartalRoh, 'fcf', 'quartal')

  const serien: SecCompanyKpiSerie[] = []
  const addAbs = (
    id: string,
    name: string,
    beschreibung: string,
    jahre: SecKpiWertPunkt[],
    quartale: SecKpiWertPunkt[],
  ): SecCompanyKpiSerie | null => {
    if (jahre.length + quartale.length < 2) return null
    const s: SecCompanyKpiSerie = {
      id,
      name,
      beschreibung,
      kategorie: 'konzern_finanzen',
      sektion: 'konzern_marge',
      quelle: 'sec_xbrl',
      einheit: 'usd_mio',
      einheitLabel: 'Mio. USD',
      additiv: true,
      segment: null,
      jahre,
      quartale,
    }
    s.ttm = berechneTtmPunkte(s)
    s.cagr3jPct = berechneCagr(s.jahre, 3)
    s.cagr5jPct = berechneCagr(s.jahre, 5)
    s.cagr10jPct = berechneCagr(s.jahre, 10)
    serien.push(s)
    return s
  }

  const addMargin = (
    id: string,
    name: string,
    beschreibung: string,
    margenTyp: 'gross' | 'oi' | 'ebitda' | 'net' | 'fcf',
    zaehlerSerie: SecCompanyKpiSerie | null,
    nennerSerie: SecCompanyKpiSerie | null,
    zJ: SecKpiWertPunkt[],
    zQ: SecKpiWertPunkt[],
  ) => {
    const j = baueMargeAus(zJ, revJ, 'jahr')
    const q = baueMargeAus(zQ, revQ, 'quartal')
    if (j.length + q.length < 2) return
    const s: SecCompanyKpiSerie = {
      id,
      name,
      beschreibung,
      kategorie: 'konzern_marge',
      sektion: 'konzern_marge',
      quelle: 'sec_xbrl',
      einheit: 'prozent',
      einheitLabel: '%',
      additiv: false,
      segment: null,
      margenTyp,
      jahre: j,
      quartale: q,
    }
    s.ttm = berechneTtmPunkte(s, {
      zaehlerTtm: zaehlerSerie?.ttm,
      nennerTtm: nennerSerie?.ttm,
    })
    serien.push(s)
  }

  const revS = addAbs('konzern_umsatz', 'Umsatz (Konzern)', 'Konsolidierter Gesamtumsatz laut SEC XBRL.', revJ, revQ)
  const grossS = addAbs('konzern_bruttogewinn', 'Bruttogewinn (Gross Profit)', 'Umsatz abzüglich Herstellungskosten.', grossJ, grossQ)
  addMargin('konzern_bruttomarge', 'Bruttomarge (Gross Margin)', 'Bruttogewinn in % des Umsatzes.', 'gross', grossS, revS, grossJ, grossQ)
  const ebitS = addAbs('konzern_ebit', 'Operatives Ergebnis (EBIT)', 'Operativer Gewinn vor Zinsen und Steuern.', ebitJ, ebitQ)
  addMargin('konzern_ebit_marge', 'Operative Marge (EBIT)', 'Operatives Ergebnis in % des Umsatzes.', 'oi', ebitS, revS, ebitJ, ebitQ)
  const ebitdaS = addAbs('konzern_ebitda', 'EBITDA', 'Operatives Ergebnis vor Abschreibungen.', ebitdaJ, ebitdaQ)
  addMargin('konzern_ebitda_marge', 'EBITDA-Marge', 'EBITDA in % des Umsatzes.', 'ebitda', ebitdaS, revS, ebitdaJ, ebitdaQ)
  const niS = addAbs('konzern_nettogewinn', 'Nettogewinn (Net Income)', 'Konzernjahresüberschuss nach Steuern.', niJ, niQ)
  addMargin('konzern_nettomarge', 'Nettomarge (Net Margin)', 'Nettogewinn in % des Umsatzes.', 'net', niS, revS, niJ, niQ)
  const fcfS = addAbs('konzern_fcf', 'Free Cashflow (FCF)', 'Operativer Cashflow minus Investitionen (CapEx).', fcfJ, fcfQ)
  addMargin('konzern_fcf_marge', 'FCF-Marge', 'Free Cashflow in % des Umsatzes.', 'fcf', fcfS, revS, fcfJ, fcfQ)

  return serien
}

function ebeneAZuSerien(
  segmenteJahr: SecSegmentProfitabilitaetPeriode[],
  segmenteQuartal: SecSegmentProfitabilitaetPeriode[],
): {
  serien: SecCompanyKpiSerie[]
  grossMarginBySegKey: Map<string, SecCompanyKpiSerie>
} {
  type SegBucket = {
    name: string
    latestSortKey: string
    revJ: SecKpiWertPunkt[]
    revQ: SecKpiWertPunkt[]
    oiJ: SecKpiWertPunkt[]
    oiQ: SecKpiWertPunkt[]
    gpJ: SecKpiWertPunkt[]
    gpQ: SecKpiWertPunkt[]
  }
  const map = new Map<string, SegBucket>()
  const ensure = (name: string, sortKey: string): SegBucket => {
    const k = normSegKey(name) || slug(name)
    let b = map.get(k)
    const isGeneric = /\b(?:revenues?|sales)\s*$/i.test(name.trim())
    if (!b) {
      b = { name, latestSortKey: sortKey, revJ: [], revQ: [], oiJ: [], oiQ: [], gpJ: [], gpQ: [] }
      map.set(k, b)
    } else if (sortKey >= b.latestSortKey && (!isGeneric || /\b(?:revenues?|sales)\s*$/i.test(b.name.trim()))) {
      // Immer den Namen aus der NEUESTEN Periode bevorzugen (verhindert "Google revenues" vor "Google Services"!)
      b.name = name
      b.latestSortKey = sortKey
    } else if (!isGeneric && /\b(?:revenues?|sales)\s*$/i.test(b.name.trim())) {
      b.name = name
    }
    return b
  }

  const pushPunkt = (
    list: SecKpiWertPunkt[],
    p: SecSegmentProfitabilitaetPeriode,
    wert: number,
    abgeleitet?: boolean,
  ) => {
    list.push({
      periodenKey: p.periodenKey,
      label: p.label,
      endDate: p.endDate,
      fiskalJahr: p.fiskalJahr,
      quartal: p.quartal,
      wert: runde1(wert),
      yoyPct: null,
      quelleFiling: p.quelleFiling,
      quellZitat: null,
      verifiziert: true,
      ...(abgeleitet ? { abgeleitet } : {}),
    })
  }

  for (const p of segmenteJahr) {
    for (const s of p.segmente) {
      if (istGeoNurSegment(s.name)) continue
      const b = ensure(s.name, p.endDate || p.periodenKey)
      if (s.umsatzMio != null) pushPunkt(b.revJ, p, s.umsatzMio)
      if (s.operatingIncomeMio != null) pushPunkt(b.oiJ, p, s.operatingIncomeMio)
      if (s.grossProfitMio != null) pushPunkt(b.gpJ, p, s.grossProfitMio)
    }
  }

  for (const p of segmenteQuartal) {
    for (const s of p.segmente) {
      if (istGeoNurSegment(s.name)) continue
      const b = ensure(s.name, p.endDate || p.periodenKey)
      if (s.umsatzMio != null) pushPunkt(b.revQ, p, s.umsatzMio, s.abgeleitet)
      if (s.operatingIncomeMio != null) pushPunkt(b.oiQ, p, s.operatingIncomeMio, s.abgeleitet)
      if (s.grossProfitMio != null) pushPunkt(b.gpQ, p, s.grossProfitMio, s.abgeleitet)
    }
  }

  const out: SecCompanyKpiSerie[] = []
  const grossMarginBySegKey = new Map<string, SecCompanyKpiSerie>()

  for (const [segKey, b] of map) {
    const baseId = slug(b.name)
    if (b.revJ.length + b.revQ.length >= 2) {
      out.push({
        id: `seg_rev_${baseId}`,
        name: `${b.name} (Umsatz)`,
        beschreibung: `Segment-Umsatz von ${b.name} laut SEC iXBRL.`,
        kategorie: 'segment_umsatz',
        sektion: 'segment_umsatz',
        quelle: 'sec_ixbrl',
        einheit: 'usd_mio',
        einheitLabel: 'Mio. USD',
        additiv: true,
        segment: b.name,
        jahre: mitYoy(b.revJ, 'jahr'),
        quartale: mitYoy(b.revQ, 'quartal'),
      })
    }
    if (b.oiJ.length + b.oiQ.length >= 2) {
      out.push({
        id: `seg_oi_${baseId}`,
        name: `${b.name} (Operatives Ergebnis)`,
        beschreibung: `Operatives Ergebnis (OI) von ${b.name} laut SEC iXBRL.`,
        kategorie: 'segment_ergebnis',
        sektion: 'segment_ergebnis',
        quelle: 'sec_ixbrl',
        einheit: 'usd_mio',
        einheitLabel: 'Mio. USD',
        additiv: true,
        segment: b.name,
        jahre: mitYoy(b.oiJ, 'jahr'),
        quartale: mitYoy(b.oiQ, 'quartal'),
      })
    }
    if (b.gpJ.length + b.gpQ.length >= 2 && b.revJ.length + b.revQ.length >= 2) {
      const calcGm = (gpList: SecKpiWertPunkt[], revList: SecKpiWertPunkt[], modus: 'jahr' | 'quartal') => {
        const rMap = new Map(revList.map((r) => [r.periodenKey, r.wert]))
        const pts: SecKpiWertPunkt[] = []
        for (const gp of gpList) {
          const rev = rMap.get(gp.periodenKey)
          if (rev == null || rev <= 0) continue
          const m = (gp.wert / rev) * 100
          if (!Number.isFinite(m) || m < -200 || m > 100) continue
          pts.push({
            ...gp,
            wert: runde1(m),
            quelleFiling: 'Berechnet (Bruttogewinn / Umsatz)',
            abgeleitet: true,
          })
        }
        return mitYoy(pts, modus, true)
      }
      const gmJ = calcGm(b.gpJ, b.revJ, 'jahr')
      const gmQ = calcGm(b.gpQ, b.revQ, 'quartal')
      if (gmJ.length + gmQ.length >= 2) {
        const gmSerie: SecCompanyKpiSerie = {
          id: `auto_gross_margin_${baseId}`,
          name: `${b.name} (Bruttomarge)`,
          beschreibung: `Bruttomarge (Bruttogewinn / Umsatz) für ${b.name}.`,
          kategorie: 'segment_marge',
          sektion: 'segment_marge',
          quelle: 'abgeleitet',
          einheit: 'prozent',
          einheitLabel: '%',
          additiv: false,
          segment: b.name,
          margenTyp: 'gross',
          jahre: gmJ,
          quartale: gmQ,
        }
        const revTtm = berechneTtmPunkte({
          ...gmSerie,
          einheit: 'usd_mio',
          additiv: true,
          quartale: b.revQ,
        })
        const gpTtm = berechneTtmPunkte({
          ...gmSerie,
          einheit: 'usd_mio',
          additiv: true,
          quartale: b.gpQ,
        })
        gmSerie.ttm = berechneTtmPunkte(gmSerie, { zaehlerTtm: gpTtm, nennerTtm: revTtm })
        grossMarginBySegKey.set(segKey, gmSerie)
      }
    }
  }
  return { serien: out, grossMarginBySegKey }
}

function zuMioNormalisiert(serie: SecCompanyKpiSerie): {
  jahre: SecKpiWertPunkt[]
  quartale: SecKpiWertPunkt[]
} {
  const lbl = serie.einheitLabel.toLowerCase()
  const faktor =
    serie.einheit === 'usd_mrd' || /\b(mrd|billion|bn)\b/.test(lbl)
      ? 1000
      : /\b(tsd|thousand|in thousands)\b/.test(lbl)
        ? 0.001
        : 1
  if (faktor === 1) return { jahre: serie.jahre, quartale: serie.quartale }
  return {
    jahre: serie.jahre.map((p) => ({ ...p, wert: runde1(p.wert * faktor) })),
    quartale: serie.quartale.map((p) => ({ ...p, wert: runde1(p.wert * faktor) })),
  }
}

/**
 * Führt Ebene A (iXBRL-Segmente), Ebene B (MD&A-KPIs) und Konzern-XBRL-Margen zu einem
 * lückenlosen, deduplizierten Fiscal.ai-Katalog inkl. Segment-Margen, Reverse-OI, Parent-Mapping,
 * Historisch-Markierung, TTM und CAGR zusammen.
 */
export function vereineSegmenteUndOperativeKpis(opts: {
  segmenteJahr: SecSegmentProfitabilitaetPeriode[]
  segmenteQuartal: SecSegmentProfitabilitaetPeriode[]
  operativeKpis: SecCompanyKpiSerie[]
  konzernKpis: SecCompanyKpiSerie[]
}): SecCompanyKpiSerie[] {
  const { serien: segA, grossMarginBySegKey } = ebeneAZuSerien(opts.segmenteJahr, opts.segmenteQuartal)
  const revMap = new Map<string, SecCompanyKpiSerie>()
  const oiMap = new Map<string, SecCompanyKpiSerie>()
  const oiMargeMdaBySegKey = new Map<string, SecCompanyKpiSerie>()
  const grossMargeMdaBySegKey = new Map<string, SecCompanyKpiSerie>()
  const margeMap = new Map<string, SecCompanyKpiSerie>()
  const operativ: SecCompanyKpiSerie[] = []

  for (const s of segA) {
    const rawSeg = (s.segment ?? s.name).trim()
    if (
      SKIP_LEGACY_SEG_NAME_RE.test(rawSeg) ||
      JUNK_SEG_NAME_RE.test(rawSeg) ||
      istGeoNurSegment(rawSeg) ||
      !/[a-zA-Z]{3,}/.test(rawSeg)
    ) {
      continue
    }
    const key = normSegKey(rawSeg)
    if (!key) continue
    if (s.sektion === 'segment_umsatz') revMap.set(key, s)
    else if (s.sektion === 'segment_ergebnis') oiMap.set(key, s)
  }

  // Synonym-Merge: "Google" / "Google revenues" → "Google Services"
  const mergeRevKeys = (fromKey: string, toKey: string) => {
    const from = revMap.get(fromKey)
    const to = revMap.get(toKey)
    if (!from || !to || fromKey === toKey) return
    to.jahre = mergeWertPunktListen(to.jahre, from.jahre, 'jahr')
    to.quartale = mergeWertPunktListen(to.quartale, from.quartale, 'quartal')
    revMap.delete(fromKey)
  }
  const mergeOiKeys = (fromKey: string, toKey: string) => {
    const from = oiMap.get(fromKey)
    const to = oiMap.get(toKey)
    if (!from || !to || fromKey === toKey) return
    to.jahre = mergeWertPunktListen(to.jahre, from.jahre, 'jahr')
    to.quartale = mergeWertPunktListen(to.quartale, from.quartale, 'quartal')
    oiMap.delete(fromKey)
  }

  if (revMap.has('google') && revMap.has('googleservices')) {
    mergeRevKeys('google', 'googleservices')
    mergeOiKeys('google', 'googleservices')
  }

  // Synonym-Merge: "All Other Segments" ↔ "Other Bets", wenn überlappende Umsätze nahezu identisch sind (±3 %)
  const umsatzMatcht = (a: SecCompanyKpiSerie, b: SecCompanyKpiSerie): boolean => {
    const aMap = new Map(a.jahre.map((j) => [j.fiskalJahr, j.wert]))
    let hits = 0
    for (const bj of b.jahre) {
      const av = aMap.get(bj.fiskalJahr)
      if (av != null && av > 0 && bj.wert > 0 && Math.abs(av - bj.wert) / Math.max(av, bj.wert) <= 0.03) {
        hits++
      }
    }
    return hits >= 1
  }
  if (revMap.has('allother') && revMap.has('otherbets') && umsatzMatcht(revMap.get('allother')!, revMap.get('otherbets')!)) {
    mergeRevKeys('allother', 'otherbets')
    mergeOiKeys('allother', 'otherbets')
  }

  const konzernUmsatzByKey = new Map<string, number>()
  const kUmsatzSerie = opts.konzernKpis.find((k) => k.id === 'konzern_umsatz')
  if (kUmsatzSerie) {
    for (const q of kUmsatzSerie.quartale) konzernUmsatzByKey.set(q.periodenKey, q.wert)
  }

  for (const raw of opts.operativeKpis) {
    // Keine trivialen Konzern-GuV-/EPS-/Aktien-Duplikate aus 10-Q MD&A zulassen
    if (JUNK_MDA_NAME_RE.test(raw.name.trim())) continue
    // Verwaiste Einmal-Treffer ohne Jahresbasis (außer echte mehrjährige Quartals-Serien >= 6Q)
    if (raw.jahre.length === 0 && raw.quartale.length < 6) continue

    const bereinigt = bereinigeQuartalsBleedGegenJahr(raw, konzernUmsatzByKey)
    if (bereinigt.jahre.length + bereinigt.quartale.length < 2) continue

    const istUmsatz = bereinigt.kategorie === 'segment_umsatz'
    const istOi =
      bereinigt.kategorie === 'segment_ergebnis' &&
      bereinigt.einheit !== 'prozent' &&
      !/\b(r&d|research|sales and marketing|general and admin|tac|traffic acquisition|expense)\b/i.test(bereinigt.name)
    const istMarge =
      bereinigt.einheit === 'prozent' &&
      (bereinigt.kategorie === 'segment_marge' || /\b(margin|operating income percent)\b/i.test(bereinigt.name))

    if (istUmsatz) {
      const segNameClean = (bereinigt.segment ?? bereinigt.name)
        .replace(/\s*\(?(?:revenues?|sales)\)?\s*$/i, '')
        .trim()
      if (istGeoNurSegment(segNameClean)) continue
      const segKey = normSegKey(segNameClean)
      const norm = zuMioNormalisiert(bereinigt)
      const hit = revMap.get(segKey)
      if (hit && segKey.length >= 4) {
        hit.jahre = mergeWertPunktListen(hit.jahre, norm.jahre, 'jahr')
        hit.quartale = mergeWertPunktListen(hit.quartale, norm.quartale, 'quartal')
      } else {
        revMap.set(segKey || bereinigt.id, {
          ...bereinigt,
          sektion: 'segment_umsatz',
          quelle: 'sec_mda',
          segment: segNameClean,
          jahre: mitYoy(bereinigt.jahre, 'jahr'),
          quartale: mitYoy(bereinigt.quartale, 'quartal'),
        })
      }
      continue
    }

    if (istOi) {
      const segNameClean = (bereinigt.segment ?? bereinigt.name)
        .replace(/\s*\(?(?:operating\s+(?:income|profit)(?:\s*\(loss\))?)\)?\s*$/i, '')
        .trim()
      if (istGeoNurSegment(segNameClean)) continue
      let segKey = normSegKey(segNameClean)
      if (segKey === 'allother' && revMap.has('otherbets')) segKey = 'otherbets'
      const norm = zuMioNormalisiert(bereinigt)
      const hit = oiMap.get(segKey)
      if (hit && segKey.length >= 4) {
        hit.jahre = mergeWertPunktListen(hit.jahre, norm.jahre, 'jahr')
        hit.quartale = mergeWertPunktListen(hit.quartale, norm.quartale, 'quartal')
      } else {
        oiMap.set(segKey || bereinigt.id, {
          ...bereinigt,
          sektion: 'segment_ergebnis',
          quelle: 'sec_mda',
          segment: segNameClean,
          jahre: mitYoy(bereinigt.jahre, 'jahr'),
          quartale: mitYoy(bereinigt.quartale, 'quartal'),
        })
      }
      continue
    }

    if (istMarge) {
      const isGross = /\bgross\s+margin|bruttomarge\b/i.test(bereinigt.name)
      const segClean = (bereinigt.segment ?? bereinigt.name)
        .replace(/\s*\(?(?:gross|operating|oi|segment)?\s*margin(?:\s*%)?\)?\s*$/i, '')
        .trim()
      const segKey = normSegKey(segClean)
      const prepared: SecCompanyKpiSerie = {
        ...bereinigt,
        sektion: 'segment_marge',
        quelle: 'sec_mda',
        additiv: false,
        segment: segClean || bereinigt.segment,
        margenTyp: isGross ? 'gross' : 'oi',
        jahre: mitYoy(bereinigt.jahre, 'jahr', true),
        quartale: mitYoy(bereinigt.quartale, 'quartal', true),
      }
      if (segKey && revMap.has(segKey)) {
        if (isGross) grossMargeMdaBySegKey.set(segKey, prepared)
        else oiMargeMdaBySegKey.set(segKey, prepared)
      } else {
        margeMap.set(`${slug(bereinigt.name)}`, prepared)
      }
      continue
    }

    const istPct = bereinigt.einheit === 'prozent'
    operativ.push({
      ...bereinigt,
      sektion: 'operativ',
      quelle: 'sec_mda',
      jahre: mitYoy(bereinigt.jahre, 'jahr', istPct),
      quartale: mitYoy(bereinigt.quartale, 'quartal', istPct),
    })
  }

  // Reverse-Ableitung: Fehlt Segment-OI, existieren aber Umsatz + MD&A OI-Marge % → OI = Umsatz * Marge / 100
  for (const [segKey, mdaMargin] of oiMargeMdaBySegKey) {
    const revSerie = revMap.get(segKey)
    if (!revSerie) continue
    const revMio = zuMioNormalisiert(revSerie)
    const deriveOi = (revList: SecKpiWertPunkt[], mList: SecKpiWertPunkt[], modus: 'jahr' | 'quartal') => {
      const mByKey = new Map(mList.map((p) => [p.periodenKey, p.wert]))
      const derived: SecKpiWertPunkt[] = []
      for (const r of revList) {
        const m = mByKey.get(r.periodenKey)
        if (m == null || !(r.wert > 0)) continue
        derived.push({
          ...r,
          wert: runde1((r.wert * m) / 100),
          quelleFiling: 'Abgeleitet (Umsatz × MD&A-OI-Marge)',
          abgeleitet: true,
        })
      }
      return mitYoy(derived, modus)
    }
    const dJ = deriveOi(revMio.jahre, mdaMargin.jahre, 'jahr')
    const dQ = deriveOi(revMio.quartale, mdaMargin.quartale, 'quartal')
    const existing = oiMap.get(segKey)
    if (existing) {
      existing.jahre = mergeWertPunktListen(existing.jahre, dJ, 'jahr')
      existing.quartale = mergeWertPunktListen(existing.quartale, dQ, 'quartal')
    } else if (dJ.length + dQ.length >= 2) {
      oiMap.set(segKey, {
        id: `seg_oi_${slug(revSerie.segment ?? revSerie.name)}`,
        name: `${revSerie.segment ?? revSerie.name} (Operatives Ergebnis)`,
        beschreibung: `Operatives Ergebnis für ${revSerie.segment ?? revSerie.name} (abgeleitet aus Umsatz × Marge).`,
        kategorie: 'segment_ergebnis',
        sektion: 'segment_ergebnis',
        quelle: 'abgeleitet',
        einheit: 'usd_mio',
        einheitLabel: 'Mio. USD',
        additiv: true,
        segment: revSerie.segment ?? revSerie.name,
        jahre: dJ,
        quartale: dQ,
      })
    }
  }

  // TTM & CAGR für Segment-Umsätze und Segment-Ergebnisse berechnen
  for (const s of [...revMap.values(), ...oiMap.values()]) {
    s.ttm = berechneTtmPunkte(s)
    s.cagr3jPct = berechneCagr(s.jahre, 3)
    s.cagr5jPct = berechneCagr(s.jahre, 5)
    s.cagr10jPct = berechneCagr(s.jahre, 10)
  }

  // Automatische OI-Segment-Margen % (und Merge mit MD&A-OI-Marge — KEINE Duplikate!)
  const verarbeiteteOiMargeKeys = new Set<string>()
  for (const [segKey, oiSerie] of oiMap) {
    const revSerie = revMap.get(segKey)
    if (!revSerie) continue
    const revMio = zuMioNormalisiert(revSerie)
    const oiMio = zuMioNormalisiert(oiSerie)

    const calcMarge = (zList: SecKpiWertPunkt[], nList: SecKpiWertPunkt[], modus: 'jahr' | 'quartal') => {
      const nMap = new Map(nList.map((p) => [p.periodenKey, p.wert]))
      const out: SecKpiWertPunkt[] = []
      for (const z of zList) {
        const n = nMap.get(z.periodenKey)
        if (n == null || n <= 0) continue
        const m = (z.wert / n) * 100
        if (!Number.isFinite(m) || m < -600 || m > 100) continue
        out.push({
          ...z,
          wert: runde1(m),
          quelleFiling: 'Berechnet (Segment-OI / Umsatz)',
          abgeleitet: true,
        })
      }
      return mitYoy(out, modus, true)
    }

    const mdaFallback = oiMargeMdaBySegKey.get(segKey)
    const mjAuto = calcMarge(oiMio.jahre, revMio.jahre, 'jahr')
    const mqAuto = calcMarge(oiMio.quartale, revMio.quartale, 'quartal')
    const mj = mdaFallback ? mergeWertPunktListen(mjAuto, mdaFallback.jahre, 'jahr', true) : mjAuto
    const mq = mdaFallback ? mergeWertPunktListen(mqAuto, mdaFallback.quartale, 'quartal', true) : mqAuto
    if (mj.length + mq.length < 2) continue

    const mKey = `auto_margin_${slug(revSerie.segment ?? revSerie.name)}`
    const mSerie: SecCompanyKpiSerie = {
      id: mKey,
      name: `${revSerie.segment ?? revSerie.name} (OI-Marge)`,
      beschreibung: `Operative Segment-Marge (OI / Umsatz) für ${revSerie.segment ?? revSerie.name}.`,
      kategorie: 'segment_marge',
      sektion: 'segment_marge',
      quelle: 'abgeleitet',
      einheit: 'prozent',
      einheitLabel: '%',
      additiv: false,
      segment: revSerie.segment ?? revSerie.name,
      margenTyp: 'oi',
      jahre: mj,
      quartale: mq,
    }
    const autoTtm = berechneTtmPunkte(mSerie, {
      zaehlerTtm: oiSerie.ttm,
      nennerTtm: revSerie.ttm,
    })
    mSerie.ttm = autoTtm.length > 0 ? autoTtm : berechneTtmPunkte(mSerie)
    margeMap.set(mKey, mSerie)
    verarbeiteteOiMargeKeys.add(segKey)
  }

  // MD&A OI-Margen übernehmen, falls für das Segment kein OI vorhanden war
  for (const [segKey, mdaSerie] of oiMargeMdaBySegKey) {
    if (verarbeiteteOiMargeKeys.has(segKey)) continue
    margeMap.set(`mda_oi_margin_${slug(mdaSerie.segment ?? mdaSerie.name)}`, mdaSerie)
  }

  // Bruttomargen separat (iXBRL-GrossProfit primär, MD&A-GrossMargin füllt Lücken!)
  const alleGmKeys = new Set([...grossMarginBySegKey.keys(), ...grossMargeMdaBySegKey.keys()])
  for (const segKey of alleGmKeys) {
    const ixGm = grossMarginBySegKey.get(segKey)
    const mdaGm = grossMargeMdaBySegKey.get(segKey)
    if (ixGm && mdaGm) {
      ixGm.jahre = mergeWertPunktListen(ixGm.jahre, mdaGm.jahre, 'jahr', true)
      ixGm.quartale = mergeWertPunktListen(ixGm.quartale, mdaGm.quartale, 'quartal', true)
      margeMap.set(ixGm.id, ixGm)
    } else if (ixGm) {
      margeMap.set(ixGm.id, ixGm)
    } else if (mdaGm) {
      margeMap.set(`mda_gross_margin_${slug(mdaGm.segment ?? mdaGm.name)}`, mdaGm)
    }
  }

  // Parent-Segment-Mapping für Disaggregations-Sublinien ohne eigenes OI
  const reportingSegmente = [...oiMap.keys()]
    .map((k) => revMap.get(k)?.segment)
    .filter((x): x is string => Boolean(x))
  if (reportingSegmente.length > 0) {
    for (const [segKey, revSerie] of revMap) {
      if (oiMap.has(segKey)) continue
      const parent = bestimmeParentKandidat(revSerie.segment ?? revSerie.name, reportingSegmente)
      if (parent) {
        revSerie.parentSegment = parent
      }
    }
  }

  // `istHistorisch` setzen für eingestellte/umbenannte Segmente (>= 2 Jahre hinter maxFy und ohne aktuelle Quartale)
  let maxFy = 0
  let maxQIdx = 0
  for (const s of [...revMap.values(), ...oiMap.values(), ...opts.konzernKpis]) {
    for (const j of s.jahre) if (j.fiskalJahr > maxFy) maxFy = j.fiskalJahr
    for (const q of s.quartale) {
      const idx = q.fiskalJahr * 4 + ((q.quartal ?? 1) - 1)
      if (idx > maxQIdx) maxQIdx = idx
    }
  }
  const pruefeHistorisch = (s: SecCompanyKpiSerie): boolean => {
    if (maxFy === 0) return false
    const lastFy = s.jahre.at(-1)?.fiskalJahr ?? 0
    const lastQ = s.quartale.at(-1)
    const lastQIdx = lastQ ? lastQ.fiskalJahr * 4 + ((lastQ.quartal ?? 1) - 1) : 0
    const jahreAlt = lastFy === 0 || lastFy <= maxFy - 2
    const qAlt = maxQIdx === 0 || lastQIdx === 0 || lastQIdx <= maxQIdx - 6
    return jahreAlt && qAlt
  }

  for (const s of [...revMap.values(), ...oiMap.values(), ...margeMap.values()]) {
    if (pruefeHistorisch(s)) s.istHistorisch = true
  }

  for (const s of [...margeMap.values(), ...operativ]) {
    if (!s.ttm) s.ttm = berechneTtmPunkte(s)
    if (s.einheit !== 'prozent') {
      s.cagr3jPct = berechneCagr(s.jahre, 3)
      s.cagr5jPct = berechneCagr(s.jahre, 5)
      s.cagr10jPct = berechneCagr(s.jahre, 10)
    }
  }

  return [
    ...revMap.values(),
    ...oiMap.values(),
    ...margeMap.values(),
    ...opts.konzernKpis,
    ...operativ,
  ]
}
