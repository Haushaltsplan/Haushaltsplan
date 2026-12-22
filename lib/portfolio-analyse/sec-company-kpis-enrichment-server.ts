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
    .replace(/\b(segments?|revenues?|sales|operating|income|loss|profit|margin|percentage|percent|total|services?|and)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '')
    .trim()
}

const SKIP_LEGACY_SEG_NAME_RE =
  /^(?:google\s+inc\.?|alphabet\s+inc\.?|mastercard\s+incorporated|total\s+revenues?|consolidated\s+revenues?|operating\s+income|net\s+income|diluted\s+eps|weighted\s+average\s+shares)/i

const JUNK_MDA_NAME_RE =
  /^(?:total\s+(?:revenues?|operating\s+expenses?|share[- ]based\s+compensation)|net\s+income(?:\s+attributable|\s+per\s+share)?|operating\s+income|operating\s+profit|diluted\s+(?:earnings\s+per\s+share|eps)|basic\s+(?:earnings\s+per\s+share|eps)|weighted[- ]average\s+shares|cash\s+dividends?\s+per\s+share|share[- ]based\s+compensation)/i

/** Verwirft offensichtliche Zeilen-/Spalten-Verwechslungen in Quartalswerten (z. B. Konzernumsatz statt Teilsegment, Wachstums-% in Kartenanzahl, 0-Platzhalter). */
function bereinigeQuartalsBleedGegenJahr(
  serie: SecCompanyKpiSerie,
  konzernUmsatzByKey?: Map<string, number>,
): SecCompanyKpiSerie {
  if (serie.jahre.length === 0 || serie.quartale.length === 0) return serie
  const fyByYear = new Map(serie.jahre.map((j) => [j.fiskalJahr, j.wert]))
  const jVals = serie.jahre.map((j) => Math.abs(j.wert)).filter((v) => v > 0).sort((a, b) => a - b)
  const jMed = jVals.length ? jVals[Math.floor(jVals.length / 2)]! : null

  const sauberQ = serie.quartale.filter((q) => {
    if (q.abgeleitet) return true
    const ref = fyByYear.get(q.fiskalJahr) ?? fyByYear.get(q.fiskalJahr - 1) ?? jMed

    // 1) Null-Platzhalter in positiven Volumen-/Bestands-/Umsatzserien
    if (q.wert === 0 && jMed != null && jMed > 10 && serie.einheit !== 'prozent') {
      return false
    }
    // 2) Wachstums-% / Mini-Zahl irrtümlich in Bestands-/GDV-Serie (z. B. 7.7 statt 2.000 Mio. Karten)
    if (!serie.additiv && serie.einheit !== 'prozent' && jMed != null && jMed > 50 && Math.abs(q.wert) < jMed * 0.05) {
      return false
    }
    // 3) Additiver Quartalswert > 58 % des Jahreswerts (YTD- oder Gesamtumsatz-Bleed)
    if (serie.additiv && ref != null && ref > 0 && q.wert > 0 && q.wert > ref * 0.58) {
      return false
    }
    // 4) Extremes Prozent-Artefakt bei organischem Wachstum (z. B. 76,9 % Umsatzmix statt ~8 % Wachstum)
    if (serie.kategorie === 'wachstum_retention' && serie.einheit === 'prozent' && jMed != null && jMed < 20 && Math.abs(q.wert) > 45) {
      return false
    }
    // 5) Teil-Umsatzserie hat exakt den Konzern-Gesamtumsatz derselben Periode erwischt
    if (
      serie.kategorie === 'segment_umsatz' &&
      konzernUmsatzByKey &&
      jMed != null
    ) {
      const kRev = konzernUmsatzByKey.get(q.periodenKey)
      if (kRev != null && kRev > 10 && Math.abs(q.wert - kRev) <= 1 && ref != null && ref < kRev * 3.5) {
        return false
      }
    }
    return true
  })
  return { ...serie, quartale: mitYoy(sauberQ, 'quartal') }
}

function berechneYoy(aktuell: number, vorjahr: number): number | null {
  if (!Number.isFinite(aktuell) || !Number.isFinite(vorjahr) || Math.abs(vorjahr) < 0.01) return null
  if (aktuell * vorjahr < 0) return null
  const pct = ((aktuell - vorjahr) / Math.abs(vorjahr)) * 100
  if (!Number.isFinite(pct) || Math.abs(pct) > 2000) return null
  return runde1(pct)
}

function mitYoy(punkte: SecKpiWertPunkt[], modus: 'jahr' | 'quartal'): SecKpiWertPunkt[] {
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
    if (out.length > 0) return mitYoy(out, 'quartal')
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
  return mitYoy(out, 'quartal')
}

function mergeWertPunktListen(
  primär: SecKpiWertPunkt[],
  sekundär: SecKpiWertPunkt[],
  modus: 'jahr' | 'quartal',
): SecKpiWertPunkt[] {
  const map = new Map<string, SecKpiWertPunkt>()
  for (const p of sekundär) map.set(p.periodenKey, p)
  // Primär (iXBRL / auditiert) überschreibt Sekundär
  for (const p of primär) map.set(p.periodenKey, p)
  return mitYoy([...map.values()], modus)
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
    return mitYoy(out, modus)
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
  addMargin('konzern_bruttomarge', 'Bruttomarge (Gross Margin)', 'Bruttogewinn in % des Umsatzes.', grossS, revS, grossJ, grossQ)
  const ebitS = addAbs('konzern_ebit', 'Operatives Ergebnis (EBIT)', 'Operativer Gewinn vor Zinsen und Steuern.', ebitJ, ebitQ)
  addMargin('konzern_ebit_marge', 'Operative Marge (EBIT)', 'Operatives Ergebnis in % des Umsatzes.', ebitS, revS, ebitJ, ebitQ)
  const ebitdaS = addAbs('konzern_ebitda', 'EBITDA', 'Operatives Ergebnis vor Abschreibungen.', ebitdaJ, ebitdaQ)
  addMargin('konzern_ebitda_marge', 'EBITDA-Marge', 'EBITDA in % des Umsatzes.', ebitdaS, revS, ebitdaJ, ebitdaQ)
  const niS = addAbs('konzern_nettogewinn', 'Nettogewinn (Net Income)', 'Konzernjahresüberschuss nach Steuern.', niJ, niQ)
  addMargin('konzern_nettomarge', 'Nettomarge (Net Margin)', 'Nettogewinn in % des Umsatzes.', niS, revS, niJ, niQ)
  const fcfS = addAbs('konzern_fcf', 'Free Cashflow (FCF)', 'Operativer Cashflow minus Investitionen (CapEx).', fcfJ, fcfQ)
  addMargin('konzern_fcf_marge', 'FCF-Marge', 'Free Cashflow in % des Umsatzes.', fcfS, revS, fcfJ, fcfQ)

  return serien
}

function ebeneAZuSerien(
  segmenteJahr: SecSegmentProfitabilitaetPeriode[],
  segmenteQuartal: SecSegmentProfitabilitaetPeriode[],
): SecCompanyKpiSerie[] {
  type SegBucket = {
    name: string
    revJ: SecKpiWertPunkt[]
    revQ: SecKpiWertPunkt[]
    oiJ: SecKpiWertPunkt[]
    oiQ: SecKpiWertPunkt[]
  }
  const map = new Map<string, SegBucket>()
  const ensure = (name: string): SegBucket => {
    const k = normSegKey(name) || slug(name)
    let b = map.get(k)
    if (!b) {
      b = { name, revJ: [], revQ: [], oiJ: [], oiQ: [] }
      map.set(k, b)
    } else if (name.length < b.name.length && name.length > 4) {
      b.name = name
    }
    return b
  }

  for (const p of segmenteJahr) {
    for (const s of p.segmente) {
      const b = ensure(s.name)
      if (s.umsatzMio != null) {
        b.revJ.push({
          periodenKey: p.periodenKey,
          label: p.label,
          endDate: p.endDate,
          fiskalJahr: p.fiskalJahr,
          quartal: null,
          wert: runde1(s.umsatzMio),
          yoyPct: null,
          quelleFiling: p.quelleFiling,
          quellZitat: null,
          verifiziert: true,
        })
      }
      if (s.operatingIncomeMio != null) {
        b.oiJ.push({
          periodenKey: p.periodenKey,
          label: p.label,
          endDate: p.endDate,
          fiskalJahr: p.fiskalJahr,
          quartal: null,
          wert: runde1(s.operatingIncomeMio),
          yoyPct: null,
          quelleFiling: p.quelleFiling,
          quellZitat: null,
          verifiziert: true,
        })
      }
    }
  }

  for (const p of segmenteQuartal) {
    for (const s of p.segmente) {
      const b = ensure(s.name)
      if (s.umsatzMio != null) {
        b.revQ.push({
          periodenKey: p.periodenKey,
          label: p.label,
          endDate: p.endDate,
          fiskalJahr: p.fiskalJahr,
          quartal: p.quartal,
          wert: runde1(s.umsatzMio),
          yoyPct: null,
          quelleFiling: p.quelleFiling,
          quellZitat: null,
          verifiziert: true,
          abgeleitet: s.abgeleitet,
        })
      }
      if (s.operatingIncomeMio != null) {
        b.oiQ.push({
          periodenKey: p.periodenKey,
          label: p.label,
          endDate: p.endDate,
          fiskalJahr: p.fiskalJahr,
          quartal: p.quartal,
          wert: runde1(s.operatingIncomeMio),
          yoyPct: null,
          quelleFiling: p.quelleFiling,
          quellZitat: null,
          verifiziert: true,
          abgeleitet: s.abgeleitet,
        })
      }
    }
  }

  const out: SecCompanyKpiSerie[] = []
  for (const b of map.values()) {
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
  }
  return out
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
 * lückenlosen, deduplizierten Fiscal.ai-Katalog inkl. Segment-Margen, TTM und CAGR zusammen.
 */
export function vereineSegmenteUndOperativeKpis(opts: {
  segmenteJahr: SecSegmentProfitabilitaetPeriode[]
  segmenteQuartal: SecSegmentProfitabilitaetPeriode[]
  operativeKpis: SecCompanyKpiSerie[]
  konzernKpis: SecCompanyKpiSerie[]
}): SecCompanyKpiSerie[] {
  const segA = ebeneAZuSerien(opts.segmenteJahr, opts.segmenteQuartal)
  const revMap = new Map<string, SecCompanyKpiSerie>()
  const oiMap = new Map<string, SecCompanyKpiSerie>()
  const margeMap = new Map<string, SecCompanyKpiSerie>()
  const operativ: SecCompanyKpiSerie[] = []

  for (const s of segA) {
    if (SKIP_LEGACY_SEG_NAME_RE.test((s.segment ?? s.name).trim())) continue
    const key = normSegKey(s.segment ?? s.name)
    if (!key) continue
    if (s.sektion === 'segment_umsatz') revMap.set(key, s)
    else if (s.sektion === 'segment_ergebnis') oiMap.set(key, s)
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
      const segKey = normSegKey(bereinigt.segment ?? bereinigt.name)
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
          segment: bereinigt.segment ?? bereinigt.name.replace(/\s*\(?(?:revenues?|sales)\)?\s*$/i, '').trim(),
          jahre: mitYoy(bereinigt.jahre, 'jahr'),
          quartale: mitYoy(bereinigt.quartale, 'quartal'),
        })
      }
      continue
    }

    if (istOi) {
      const segKey = normSegKey(bereinigt.segment ?? bereinigt.name)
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
          segment: bereinigt.segment ?? bereinigt.name.replace(/\s*\(?(?:operating\s+(?:income|profit)(?:\s*\(loss\))?)\)?\s*$/i, '').trim(),
          jahre: mitYoy(bereinigt.jahre, 'jahr'),
          quartale: mitYoy(bereinigt.quartale, 'quartal'),
        })
      }
      continue
    }

    if (istMarge) {
      const key = `${slug(bereinigt.name)}`
      margeMap.set(key, {
        ...bereinigt,
        sektion: 'segment_marge',
        quelle: 'sec_mda',
        additiv: false,
        jahre: mitYoy(bereinigt.jahre, 'jahr'),
        quartale: mitYoy(bereinigt.quartale, 'quartal'),
      })
      continue
    }

    operativ.push({
      ...bereinigt,
      sektion: 'operativ',
      quelle: 'sec_mda',
      jahre: mitYoy(bereinigt.jahre, 'jahr'),
      quartale: mitYoy(bereinigt.quartale, 'quartal'),
    })
  }

  // TTM & CAGR für Segment-Umsätze und Segment-Ergebnisse berechnen
  for (const s of [...revMap.values(), ...oiMap.values()]) {
    s.ttm = berechneTtmPunkte(s)
    s.cagr3jPct = berechneCagr(s.jahre, 3)
    s.cagr5jPct = berechneCagr(s.jahre, 5)
    s.cagr10jPct = berechneCagr(s.jahre, 10)
  }

  // Automatische Segment-Margen % für jedes Segment mit Umsatz UND Ergebnis!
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
      return mitYoy(out, modus)
    }

    const mj = calcMarge(oiMio.jahre, revMio.jahre, 'jahr')
    const mq = calcMarge(oiMio.quartale, revMio.quartale, 'quartal')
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
      jahre: mj,
      quartale: mq,
    }
    mSerie.ttm = berechneTtmPunkte(mSerie, {
      zaehlerTtm: oiSerie.ttm,
      nennerTtm: revSerie.ttm,
    })
    margeMap.set(mKey, mSerie)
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
