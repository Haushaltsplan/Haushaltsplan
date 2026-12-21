/** Geo- & Produktsegmente aus iXBRL-10-K-Tabellen (us-gaap TextBlocks). */

import type { SecSegmentHistorie } from '@/lib/portfolio-analyse/fundamentaldaten-erweitert-types'
import { segmentNamenPassen } from '@/lib/portfolio-analyse/segment-margen-hilfen'

export type SecSegmentRoh = {
  name: string
  umsatzMio: number | null
  anteilPct: number | null
  /** Segment-Operating-Income (Mio. USD) — aus 10-K Segment-Reporting. */
  operatingIncomeMio?: number | null
  /** Netto- oder Operating-Marge = Gewinn / Umsatz (wenn in 10-K ausgewiesen). */
  margePct?: number | null
  netIncomeMio?: number | null
}

/** Segment-Umbenennungen über Jahre (10-K-Reporting-Änderungen). */
const SEGMENT_NAME_ALIASES: [RegExp, string][] = [
  [/^google$/i, 'Google Services'],
  [/^google segment$/i, 'Google Services'],
  [/^google advertising$/i, 'Google advertising'],
  [/^google search\s*&?\s*other$/i, 'Google Search & other'],
  [/^youtube ads$/i, 'YouTube ads'],
  [/^youtube advertising$/i, 'YouTube ads'],
  [/^google network$/i, 'Google Network'],
  [/^google subscriptions?,?\s*platforms?,?\s*(?:and|&)\s*devices$/i, 'Google subscriptions, platforms & devices'],
  [/^other bets$/i, 'Other Bets'],
  [/^intelligent cloud$/i, 'Intelligent Cloud'],
  [/^productivity and business processes$/i, 'Productivity and Business Processes'],
  [/^more personal computing$/i, 'More Personal Computing'],
]

/** Umsatz-Disaggregation → Reporting-Segment für EBIT-Marge (GOOGL, MSFT, …). */
const UMSATZ_ZU_REPORTING_SEGMENT: [RegExp, string][] = [
  [/^google cloud$/i, 'Google Cloud'],
  [/^other bets$/i, 'Other Bets'],
  [/^google services$/i, 'Google Services'],
  [/^google search/i, 'Google Services'],
  [/^youtube ads?$/i, 'Google Services'],
  [/^youtube advertising$/i, 'Google Services'],
  [/^google network/i, 'Google Services'],
  [/^google subscriptions/i, 'Google Services'],
  [/^google other$/i, 'Google Services'],
  [/^google advertising$/i, 'Google Services'],
  [/^intelligent cloud$/i, 'Intelligent Cloud'],
  [/^productivity and business/i, 'Productivity and Business Processes'],
  [/^more personal computing$/i, 'More Personal Computing'],
  [/^server products/i, 'Intelligent Cloud'],
  [/^microsoft 365/i, 'Productivity and Business Processes'],
  [/^linked[in]?in/i, 'Productivity and Business Processes'],
  [/^dynamics/i, 'Productivity and Business Processes'],
  [/^windows$/i, 'More Personal Computing'],
  [/^gaming$/i, 'More Personal Computing'],
  [/^devices$/i, 'More Personal Computing'],
  [/^unitedhealthcare$/i, 'UnitedHealthcare'],
  [/^optum/i, 'Optum'],
]

export function kanonisereSegmentNamen(segmente: SecSegmentRoh[]): SecSegmentRoh[] {
  return segmente.map((s) => {
    let name = s.name.trim()
    for (const [re, ziel] of SEGMENT_NAME_ALIASES) {
      if (re.test(name)) {
        name = ziel
        break
      }
    }
    return { ...s, name }
  })
}

const XBRL_GEO_TAGS = [
  'ScheduleOfRevenuesFromExternalCustomersAndLongLivedAssetsByGeographicalAreasTableTextBlock',
  'RevenueFromExternalCustomersByGeographicAreasTableTextBlock',
  'RevenuesFromExternalCustomersByGeographicAreasTableTextBlock',
]

const XBRL_OPERATING_TAG = 'ScheduleOfSegmentReportingInformationBySegmentTextBlock'
const XBRL_OPERATING_FALLBACK = 'SegmentReportingDisclosureTextBlock'

const SKIP_LABELS =
  /^(net revenue[s]?|total revenue[s]?|total net sales|revenue[s]?|revenues?|total[s]?|consolidated|eliminations?|intercompany|corporate|other(\s+and)?\s+unallocated|unallocated|not\s+assigned|all\s+other|year ended|in millions|in thousands|dollars in millions|% of net sales|% of total(?: revenues?| sales)?|segment and geographic information|segment revenues?|\(in millions\)|cost of revenue|operating expenses|operating income|gross profit|depreciation|amortization|assets|liabilities|capital expenditures|adjusted ebitda|reconciling items|long-lived assets|property and equipment|revenue from operations|revenue from external customers|revenues from external customers|consolidated revenues|intersegment revenues|segment operating profit|operating profit|gross margin|employee benefit|less: other segment items|reportable segment net sales|reportable segments?|other adjustments|other operating segment)$/i

const JUNK_LABEL =
  /incorporated|recognized|privacy|union\s*\(|&#|payments,|chief executive|officer since|previous business|accounts receivable|contract assets|receivables from contracts|shares outstanding|shares subject|employee stock purchase|weighted[- ]average|diluted|basic shares|per share|stockholders|shareholders|remeasurement|held for sale|medical costs|payable|long-term assets|assets employed|capitalized software|common stock|preferred stock|class [a-z0-9]|client incentives/i

const BALANCE_JUNK =
  /\breceivable\b|\bprepaid\b|\bother assets\b|\bother current\b|\bother liabilities\b|\bliabilit|\bnet income\b|\bgoodwill\b|\bintangible\b|\bproperty, plant\b|\bcash and cash\b|\btotal assets\b|\bsegment assets\b|\bassets employed\b/i

const FINANCIAL_LINE_ITEM =
  /^(premiums?|products?|services?|investment|interest|depreciation|amortization|earnings|employee|personnel|professional fees|data processing|foreign exchange|advertising|marketing|provision|capital expenditure|total operating costs|total company|total franchised|total other|other costs|other segment items|other \(income\)|gains|losses|hedging|elimination|corporate|unallocated|income tax|tax expense|membership|operating loss|income before|operating supplies and expenses|general supplies and expenses|operating taxes and licenses|insurance and claims|communications and utilities|purchased transportation|miscellaneous expenses, net|other income, net|revenues?|client incentives)$/i

/** GuV-/Reconciliation-Zeilen — keine echten Segmente. */
const AUFWAND_ZEILE =
  /\b(expense|expenses|depreciation|amortization|provision|litigation|interest|income tax|tax expense|compensation|salary|salaries|benefits|employee-related|manufacturing costs|contribution profit|personnel|professional fees|foreign exchange|data processing|telecommunications|purchased|fuel|salaries|membership and other|corporate and support|alphabet-level|employee compensation|other costs and expenses|operating supplies|general supplies|operating taxes|insurance and claims|communications and utilities|purchased transportation|miscellaneous expenses|other income, net|reconciling|elimination|materials and supplies|other cost of services|restructuring costs?|cost of services|cost of goods|cost of sales|cost of revenue|cost of professional|cost of subscription|rsus?\b|psus?\b|ad valorem|other taxes|severance tax|production tax|property tax|water service-related|service-related)\b/i

const GEO_SKIP =
  /hedging|elimination|intercompany|unallocated|corporate activities|alphabet-level/i

const GEO_HINT =
  /america|europe|asia|pacific|africa|middle east|international|united states|u\.s\.|emea|apac|latin|canada|china|japan|korea|india|germany|uk|united kingdom|austral|mexico|brazil|regional|foreign|domestic|north america|south america|rest of world|outside|geograph|country|market[s]?$|americas|other countries|other americas/i

const MONATSNAMEN_RE =
  /^(january|february|march|april|may|june|july|august|september|october|november|december)$/i

/** Quartals-/Perioden-Header — keine Umsatzsegmente (MSFT: „December“, „Quarter Ended“). */
export function istPeriodenLabel(name: string): boolean {
  const n = bereinigeLabel(name)
  if (!n) return false
  if (MONATSNAMEN_RE.test(n)) return true
  if (/^quarter ended$/i.test(n)) return true
  if (/^year ended$/i.test(n)) return true
  if (/^(three|six|nine|twelve)\s+months?\s+ended$/i.test(n)) return true
  if (/months?\s+ended$/i.test(n)) return true
  if (/^fiscal\s+year/i.test(n)) return true
  if (/^q[1-4](?:\s+fy\d{2,4})?$/i.test(n)) return true
  if (/^fy\s*\d{2,4}$/i.test(n)) return true
  if (/^(january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2},?\s+\d{4}$/i.test(n)) {
    return true
  }
  return false
}

function sindAllesPeriodenLabels(namen: string[]): boolean {
  return namen.length >= 2 && namen.every((n) => istPeriodenLabel(n))
}

export function filterPeriodenSegmente(segmente: SecSegmentRoh[]): SecSegmentRoh[] {
  return segmente.filter((s) => !istPeriodenLabel(s.name))
}

export type SegmentExtraktionErgebnis = {
  segmente: SecSegmentRoh[]
  art: 'produkt' | 'geo' | null
  quelle: 'xbrl_operating' | 'xbrl_geo' | 'html_heuristik' | null
}

type TabellenZeile = { zellen: string[]; betraege: number[] }

function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(parseInt(code, 10)))
}

function zellenText(tdHtml: string): string {
  return decodeHtmlEntities(
    tdHtml
      .replace(/<ix:nonfraction[^>]*>([\s\S]*?)<\/ix:nonfraction>/gi, '$1')
      .replace(/<ix:nonnumeric[^>]*>([\s\S]*?)<\/ix:nonnumeric>/gi, '$1')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  )
}

function betraegeAusZeile(trHtml: string): number[] {
  const betraege: number[] = []
  const ixRe = /<ix:nonfraction[^>]*>([\s\S]*?)<\/ix:nonfraction>/gi
  let m: RegExpExecArray | null
  while ((m = ixRe.exec(trHtml)) !== null) {
    const s = m[1].replace(/<[^>]+>/g, '').replace(/,/g, '').replace(/\$/g, '').trim()
    if (!/^-?\d+(?:\.\d+)?$/.test(s)) continue
    const n = Number(s)
    if (Number.isFinite(n) && n > 0) betraege.push(n)
  }
  if (betraege.length > 0) return betraege

  const zellen = [...trHtml.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => zellenText(c[1]!))
  for (const z of zellen) {
    const s = z.replace(/[$,()]/g, '').trim()
    if (!/^\d+(?:\.\d+)?$/.test(s)) continue
    const n = Number(s)
    if (Number.isFinite(n) && n > 0) betraege.push(n)
  }
  return betraege
}

function parseTabellenZeilen(fragment: string): TabellenZeile[] {
  const rows: TabellenZeile[] = []
  const rowRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi
  let row: RegExpExecArray | null
  while ((row = rowRe.exec(fragment)) !== null) {
    const tr = row[1]!
    if (/visibility:\s*collapse/i.test(row[0]!)) continue
    const zellen = [...tr.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)]
      .map((c) => zellenText(c[1]!))
    const sichtbar = nichtLeereZellen(zellen)
    if (sichtbar.length === 0) continue
    rows.push({ zellen, betraege: betraegeAusZeile(tr) })
  }
  return rows
}

function normalisiereZelle(z: string): string {
  return z.replace(/\u00a0/g, ' ').trim()
}

function nichtLeereZellen(zellen: string[]): string[] {
  return zellen.map(normalisiereZelle).filter((z) => z.length > 0 && z !== '$')
}

function segmentNameAusZeile(zellen: string[], betraege: number[] = [], skalaFaktor = 1): string | null {
  const cleaned = nichtLeereZellen(zellen)
  if (cleaned.length === 0) return null
  const label0 = bereinigeLabel(cleaned[0]!)
  if (!istSegmentLabel(label0, false, false)) return null
  if (betraege.length > 0 && betragZuMio(betraege[0]!, skalaFaktor) >= 100) return null
  if (cleaned.length === 1) return label0
  const restNurLeer = cleaned.slice(1).every((c) => c.length <= 1 || c === '$')
  return restNurLeer ? label0 : null
}

function bereinigeLabel(raw: string): string {
  return decodeHtmlEntities(raw)
    .replace(/\s*\(\s*[a-z]\s*\)\s*$/gi, '')
    .replace(/\s*\(\s*\d+\s*\)\s*$/g, '')
    .replace(/\s+\d{1,2}\s*$/g, '')
    .replace(/\s*\$\s*$/g, '')
    .replace(/[:;]+\s*$/g, '')
    .replace(/\s*\(\s*in\s+millions?\s*\)\s*/gi, '')
    .trim()
}

function parseBetragAusText(raw: string): number | null {
  // Kein bereinigeLabel — das entfernt „(278)“ als Fußnote und zerstört Negativ-Beträge
  const s = decodeHtmlEntities(raw)
    .replace(/&#8212;/gi, '—')
    .replace(/\$/g, '')
    .replace(/%/g, '')
    .replace(/,/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  // SEC: „( 4,095 )“ / „(278)“ = negativ
  const paren = s.match(/^\(\s*(-?\d+(?:\.\d+)?)\s*\)$/)
  if (paren) {
    const n = -Math.abs(Number(paren[1]))
    return Number.isFinite(n) ? n : null
  }
  if (!/^-?\d+(?:\.\d+)?$/.test(s)) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

/** Große Beträge pro Zeile (ohne Prozent-Spalten). */
function grossWerteAusZeile(z: TabellenZeile, minWert: number): number[] {
  const ausIx = z.betraege.filter((n) => Math.abs(n) >= minWert)
  if (ausIx.length >= 2) return ausIx
  const ausZellen: number[] = []
  for (const cell of z.zellen) {
    const n = parseBetragAusText(cell)
    if (n != null && Math.abs(n) >= minWert) ausZellen.push(n)
  }
  return ausZellen.length >= 2 ? ausZellen : ausIx.length > 0 ? ausIx : ausZellen
}

/**
 * Erkennt den Multiplikator, um Tabellen-Beträge in Mio. USD umzurechnen.
 * Primär aus iXBRL `scale="..."`-Attributen, sonst aus dem Tabellen-Kopf ("in thousands" / "in millions" / "in billions").
 */
export function erkenneTabellenSkala(fragment: string): number {
  if (!fragment) return 1
  const scaleCounts = new Map<number, number>()
  const scaleRe = /<ix:nonFraction[^>]*\bscale="(-?\d+)"[^>]*>([\s\S]*?)<\/ix:nonFraction>/gi
  let m: RegExpExecArray | null
  while ((m = scaleRe.exec(fragment)) !== null) {
    const s = Number.parseInt(m[1]!, 10)
    if (!Number.isFinite(s)) continue
    if (s !== 0 && s !== 3 && s !== 6 && s !== 9) continue
    const txt = m[2]!.replace(/<[^>]+>/g, '').replace(/[$,()\s]/g, '')
    if (!/^-?\d+(?:\.\d+)?$/.test(txt)) continue
    const n = Math.abs(Number(txt))
    if (n < 10) continue
    scaleCounts.set(s, (scaleCounts.get(s) ?? 0) + 1)
  }
  if (scaleCounts.size > 0) {
    let bestScale = 6
    let bestCount = -1
    for (const [sc, cnt] of scaleCounts) {
      if (cnt > bestCount) {
        bestCount = cnt
        bestScale = sc
      }
    }
    if (bestScale === 3) return 0.001
    if (bestScale === 0) return 1e-6
    if (bestScale === 9) return 1000
    return 1
  }

  const kopf = fragment.slice(0, 4000).replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ')
  if (/\(\s*(?:dollars?\s+|amounts?\s+)?in\s+thousands\b|\bamounts?\s+in\s+thousands\b|\bin\s+thousands\s*\)/i.test(kopf)) {
    return 0.001
  }
  if (/\(\s*(?:dollars?\s+|amounts?\s+)?in\s+billions\b|\bamounts?\s+in\s+billions\b/i.test(kopf)) {
    return 1000
  }
  if (/\(\s*(?:dollars?\s+|amounts?\s+)?in\s+millions\b|\bamounts?\s+in\s+millions\b/i.test(kopf)) {
    return 1
  }
  return 1
}

type SubspaltenLayout = {
  stride: number
  consOffset: number | null
}

/**
 * Erkennt Multi-Subspalten-Jahrestabellen wie:
 *   2025 [LRM | WSO | Cons] | 2024 [LRM | WSO | Cons] | 2023 [LRM | WSO | Cons]
 */
function erkenneSubspaltenLayout(
  zeilen: TabellenZeile[],
  headerIdx: number,
  jahrAnzahl: number,
): SubspaltenLayout | null {
  if (headerIdx < 0 || jahrAnzahl < 2) return null
  for (let offset = 1; offset <= 2; offset++) {
    const z = zeilen[headerIdx + offset]
    if (!z) continue
    const tokens = nichtLeereZellen(z.zellen)
      .map((c) => bereinigeLabel(c).replace(/[()]/g, '').trim())
      .filter((c) => c.length > 0 && c.length <= 24)
    if (tokens.length < jahrAnzahl * 2) continue
    if (tokens.length % jahrAnzahl !== 0) continue
    const stride = tokens.length / jahrAnzahl
    if (stride < 2 || stride > 8) continue
    // Prüfe, ob sich das Subspalten-Muster je Jahr wiederholt
    let repeats = true
    for (let y = 1; y < jahrAnzahl; y++) {
      for (let k = 0; k < stride; k++) {
        if (tokens[k]!.toLowerCase() !== tokens[y * stride + k]!.toLowerCase()) {
          repeats = false
          break
        }
      }
      if (!repeats) break
    }
    if (!repeats) continue
    const consIdx = tokens
      .slice(0, stride)
      .findIndex((t) => /^(cons\.?|consolidated|total|combined)$/i.test(t))
    return { stride, consOffset: consIdx >= 0 ? consIdx : null }
  }
  return null
}

function betragAnSpaltenIdx(z: TabellenZeile, idx: number, minWert: number, skalaFaktor = 1): number | null {
  let best: number | null = null
  for (let di = -3; di <= 3; di++) {
    const n = parseBetragAusText(z.zellen[idx + di] ?? '')
    if (n != null && Math.abs(n) >= minWert && (best == null || n > best)) best = n
  }
  if (best != null) return betragZuMio(best, skalaFaktor)

  const klassisch = betragAnIndex(z, idx, skalaFaktor)
  if (klassisch != null && klassisch >= (minWert >= 500 ? 30 : 1)) return klassisch

  return null
}

function betragAnJahrIndex(
  z: TabellenZeile,
  jahrSpalten: { jahr: number; idx: number }[],
  yearIdx: number,
  metrik: 'umsatz' | 'assets',
  skalaFaktor = 1,
  subspalten?: SubspaltenLayout | null,
): number | null {
  if (subspalten) {
    if (subspalten.consOffset == null) return null
    const slots = wertSlotsAusDatenzeile(z)
    const slotVal = slots[yearIdx * subspalten.stride + subspalten.consOffset]
    if (slotVal == null || !Number.isFinite(slotVal)) return null
    return betragZuMio(slotVal, skalaFaktor)
  }

  // Bei "in thousands" (skalaFaktor=0.001) dürfen auch kleine Positionen wie Land sales = 819 Tsd. ($0,8M) nicht wegfallen
  const minWert =
    skalaFaktor < 0.01 ? 10 : metrik === 'assets' ? 50 : skalaFaktor > 1 ? 0.5 : 10
  const gross = grossWerteAusZeile(z, minWert)

  // 10-Q: oft 4 Beträge (3M+6M) bei 2 deduplizierten Jahres-Spalten → erste N = Three Months
  if (gross.length >= jahrSpalten.length && yearIdx < jahrSpalten.length) {
    return betragZuMio(gross[yearIdx]!, skalaFaktor)
  }

  const spalte = jahrSpalten[yearIdx]
  if (spalte) {
    const anSpalte = betragAnSpaltenIdx(z, spalte.idx, minWert, skalaFaktor)
    if (anSpalte != null) return anSpalte
  }

  if (yearIdx < gross.length) return betragZuMio(gross[yearIdx]!, skalaFaktor)
  return null
}

function betragZuMio(n: number, skalaFaktor = 1): number {
  if (skalaFaktor !== 1) {
    return Math.round(n * skalaFaktor * 10) / 10
  }
  if (Math.abs(n) > 50_000_000) return Math.round((n / 1_000_000) * 10) / 10
  return Math.round(n * 10) / 10
}

function istGeoName(name: string): boolean {
  const n = bereinigeLabel(name)
  if (istGeoartigesOperatingSegment(n)) return false

  // Gebühren-/Produktzeilen mit geo-ähnlichen Wörtern (MA, V, …)
  if (
    /\b(assessment|assessments|fee|fees|processing|network|incentive|incentives|rebate|volume|service|services|solution|solutions|product|products|subscription|license|royalt|contra-revenue|cross-border|cross border|gross revenue|other revenue)\b/i.test(
      n,
    )
  ) {
    return false
  }

  // Reine Regions-Labels
  if (
    /^(?:the\s+)?(?:americas?|europe|asia|africa|emea|apac|international|foreign|u\.s\.?|united states|north america|south america|latin america|rest of (?:the )?world|other countries)(?:\s+markets?)?$/i.test(
      n,
    )
  ) {
    return true
  }
  if (/north american markets?|international markets?/i.test(n)) return true
  if (/asia pacific/i.test(n) && /(?:europe|africa|middle east)/i.test(n)) return true
  if (/middle east and africa/i.test(n)) return true

  if (GEO_SKIP.test(n)) return false
  if (/^(domestic|international|foreign|regional)$/i.test(n)) return true

  return GEO_HINT.test(n) && n.length <= 50 && !/\brevenue[s]?\b/i.test(n)
}

/** Öffentliche API für Segment-Trennung Produkt vs. Region. */
export function segmentIstGeo(name: string): boolean {
  return istGeoName(name)
}

function istEindeutigeProduktDisaggZeile(name: string): boolean {
  const n = bereinigeLabel(name)
  return /\b(assessment|assessments|fee|fees|processing|network|incentive|incentives|rebate|volume|service|services|solution|solutions|product|products|subscription|license|royalt|contra-revenue|cross-border|cross border|gross revenue|other revenue|payment network|transaction processing|value-added|client incentives)\b/i.test(
    n,
  )
}

function segmentGehoertZuProdukt(name: string): boolean {
  return !istGeoName(name) || istGeoartigesOperatingSegment(name)
}

function segmentGehoertZuGeo(name: string): boolean {
  if (istGeoartigesOperatingSegment(name)) return false
  if (istGeoName(name)) return true
  // KNSL: Commercial/Personal als Regions-Tab (kein klassisches Geo-Label)
  if (/^(commercial|personal)$/i.test(bereinigeLabel(name))) return true
  return false
}

/** Jahre auf reine Produkt- bzw. Geo-Segmente filtern (Anteile neu berechnen). */
export function filterJahreNachArt(
  jahre: SecSegmentJahrEintrag[],
  art: 'produkt' | 'geo',
): SecSegmentJahrEintrag[] {
  const out: SecSegmentJahrEintrag[] = []
  for (const j of jahre) {
    let segmente: SecSegmentRoh[]
    if (art === 'produkt') {
      segmente = j.segmente.filter(
        (s) =>
          segmentGehoertZuProdukt(s.name) &&
          istPlausiblerSegmentname(s.name) &&
          !istPeriodenLabel(s.name),
      )
    } else {
      const ohneProduktZeilen = j.segmente.filter((s) => !istEindeutigeProduktDisaggZeile(s.name))
      const nurGeo = ohneProduktZeilen.filter((s) => segmentGehoertZuGeo(s.name))
      segmente = nurGeo.length >= 2 ? nurGeo : []
    }
    if (segmente.length >= 2) {
      out.push({ jahr: j.jahr, segmente: anteileBerechnen(segmente) })
    }
  }
  return out
}

/** Historie bereinigen — gemischte Disaggregation (MA, V) in reine Produkt-/Geo-Sicht. */
export function filterSegmentHistorie(
  hist: SecSegmentHistorie | null,
  art: 'produkt' | 'geo',
): SecSegmentHistorie | null {
  if (!hist) return null
  const jahre = filterJahreNachArt(hist.jahre, art)
  if (jahre.length < 2) return null
  const segmentNamen = [...new Set(jahre.flatMap((j) => j.segmente.map((s) => s.name)))].sort()
  return {
    art,
    jahre,
    segmentNamen,
    anzahlJahre: jahre.length,
    aeltestesJahr: jahre[0]!.jahr,
    juengstesJahr: jahre[jahre.length - 1]!.jahr,
  }
}

/** MCD & Co.: Geschäftssegmente, die wie Geo-Namen aussehen. */
function istGeoartigesOperatingSegment(name: string): boolean {
  const n = bereinigeLabel(name)
  return (
    /^u\.s\.?$/i.test(n) ||
    /operated markets|developmental licensed|licensed markets\s*&\s*corporate/i.test(n)
  )
}

function istSegmentLabel(name: string, geoModus: boolean, ausXbrlGeo: boolean): boolean {
  const n = bereinigeLabel(name)
  if (n.length < 3 || n.length > 90) return false
  if (/^\(.*millions?\)$/i.test(n) || /^amounts in millions$/i.test(n)) return false
  if (/^\(?\s*in (?:millions?|thousands?|billions?|dollars)\s*\)?$/i.test(n)) return false
  if (/^\(?\s*millions of dollars\s*\)?$/i.test(n)) return false
  if (/^(january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2},?\s+\d{4}$/i.test(n)) return false
  if (/^fiscal\s+\d{4}$/i.test(n)) return false
  if (istPeriodenLabel(n)) return false
  // YoY-Spalten/Zeilen (MA „2025 Increase/(Decrease)“) — keine Segmente
  if (/\bincrease\b|\bdecrease\b|%\s*change|\bversus\b|\bvs\.?\b/i.test(n)) return false
  if (SKIP_LABELS.test(n)) return false
  if (JUNK_LABEL.test(n)) return false
  if (BALANCE_JUNK.test(n)) return false
  if (/^\d{4}$/.test(n)) return false
  if (/^\(in /i.test(n)) return false
  if (/[,(]$/.test(n)) return false
  if (!/[a-zA-Z]{2,}/.test(n) && !/^u\.s\.?$/i.test(n)) return false
  if (geoModus && !ausXbrlGeo && !istGeoName(n)) return false
  return true
}

/** iXBRL-TextBlock inkl. ix:continuation-Kette (MA, moderne 10-K). */
export function extrahiereIxbrlTextBlock(html: string, tagSuffix: string): string {
  const escaped = tagSuffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const nameRe = new RegExp(`name="(?:[a-zA-Z0-9_-]+:)?${escaped}"`, 'i')
  const nameMatch = nameRe.exec(html)
  if (!nameMatch) return ''
  const idx = nameMatch.index

  const nonNumericStart = html.lastIndexOf('<ix:nonNumeric', idx)
  if (nonNumericStart < 0) return ''

  const nonNumericOpenEnd = html.indexOf('>', nonNumericStart) + 1
  const nonNumericEnd = html.indexOf('</ix:nonNumeric>', nonNumericStart)
  if (nonNumericEnd < 0) return ''

  const header = html.slice(nonNumericStart, Math.min(nonNumericStart + 4000, nonNumericEnd))
  let out = html.slice(nonNumericOpenEnd, nonNumericEnd)

  let contId = header.match(/continuedAt="([^"]+)"/)?.[1]
  const visited = new Set<string>()

  while (contId && !visited.has(contId)) {
    visited.add(contId)
    const tagStart = html.indexOf(`<ix:continuation id="${contId}"`, nonNumericStart)
    if (tagStart < 0) break
    const openEnd = html.indexOf('>', tagStart) + 1
    const contEnd = html.indexOf('</ix:continuation>', openEnd)
    if (contEnd < 0) break
    const chunkHeader = html.slice(tagStart, openEnd)
    out += html.slice(openEnd, contEnd)
    contId = chunkHeader.match(/continuedAt="([^"]+)"/)?.[1]
  }

  return out
}

export function extrahiereErstenGeoBlock(html: string): string {
  for (const tag of XBRL_GEO_TAGS) {
    const block = extrahiereIxbrlTextBlock(html, tag)
    if (block.length > 200) return block
  }
  return ''
}

/** Produktsegmente: Segmentname-Zeile + folgende Revenue-Zeile (MSFT-Muster). */
export function parseOperatingSegmente(fragment: string): SecSegmentRoh[] {
  if (!fragment) return []
  const skalaFaktor = erkenneTabellenSkala(fragment)
  const zeilen = parseTabellenZeilen(fragment)
  let subspalten: SubspaltenLayout | null = null
  for (let i = 0; i < Math.min(zeilen.length, 30); i++) {
    const sp = jahresSpaltenAusZeile(zeilen[i]!.zellen)
    if (sp.length >= 2) {
      subspalten = erkenneSubspaltenLayout(zeilen, i, sp.length)
      break
    }
  }
  const segmente: SecSegmentRoh[] = []
  const seen = new Set<string>()
  let aktuellesSegment = ''
  let nachTotal = false

  for (const z of zeilen) {
    const sichtbar = nichtLeereZellen(z.zellen)
    const label0 = bereinigeLabel(sichtbar[0] ?? '')

    if (/^total(?:\s+(?:revenues?|net sales))?$/i.test(label0) && segmente.length >= 2) {
      nachTotal = true
      aktuellesSegment = ''
      break
    }
    if (nachTotal) continue
    if (segmente.length >= 2 && istUmsatzSektionEnde(label0)) {
      break
    }

    const segName = segmentNameAusZeile(z.zellen, z.betraege, skalaFaktor)
    if (segName) {
      aktuellesSegment = segName
      continue
    }

    if (aktuellesSegment && /^(revenue|total revenues)$/i.test(label0) && z.betraege.length > 0) {
      const key = aktuellesSegment.toLowerCase()
      if (!seen.has(key)) {
        seen.add(key)
        const raw = subspalten
          ? (subspalten.consOffset != null ? wertSlotsAusDatenzeile(z)[subspalten.consOffset] : null)
          : z.betraege[0]
        if (raw != null && raw > 0) {
          segmente.push({ name: aktuellesSegment, umsatzMio: betragZuMio(raw, skalaFaktor), anteilPct: null })
        }
      }
      aktuellesSegment = ''
      continue
    }

    // GOOGL/MCD/TPL-Muster: Segmentname und Umsatz in einer Zeile
    if (
      sichtbar.length >= 2 &&
      !/^total\b/i.test(label0) &&
      istSegmentLabel(label0, false, false) &&
      (!istGeoName(label0) || istGeoartigesOperatingSegment(label0)) &&
      !FINANCIAL_LINE_ITEM.test(label0) &&
      !AUFWAND_ZEILE.test(label0) &&
      !istIncomeStatementZeile(label0) &&
      !SKIP_LABELS.test(label0) &&
      (z.betraege.length > 0 || subspalten != null)
    ) {
      if (subspalten && subspalten.consOffset == null) continue
      const raw = subspalten
        ? wertSlotsAusDatenzeile(z)[subspalten.consOffset!]
        : z.betraege[0]
      if (raw == null || raw <= 0) continue
      const mio = betragZuMio(raw, skalaFaktor)
      if (mio >= 0.5) {
        const key = label0.toLowerCase()
        if (!seen.has(key)) {
          seen.add(key)
          segmente.push({ name: label0, umsatzMio: mio, anteilPct: null })
        }
      }
    }
  }

  return segmente
}

export function parseSpaltenOrientierteSegmente(fragment: string): SecSegmentRoh[] {
  if (!fragment) return []
  const skalaFaktor = erkenneTabellenSkala(fragment)
  const zeilen = parseTabellenZeilen(fragment)
  let spalten: { name: string; idx: number }[] = []
  const segmente: SecSegmentRoh[] = []

  for (const z of zeilen) {
    const sichtbar = nichtLeereZellen(z.zellen).map(bereinigeLabel)
    const pot = segmentSpaltenAusZeile(z.zellen)

    if (pot.length >= 2 && z.betraege.length < pot.length) {
      if (!sindAllesPeriodenLabels(pot.map((p) => p.name)) && pot.length >= spalten.length) {
        spalten = pot
      }
      continue
    }

    const label0 = sichtbar[0] ?? ''
    if (/unaffiliated|affiliated/i.test(label0)) continue
    if (spalten.length >= 2 && istSegmentUmsatzZeile(label0)) {
      const paare = betraegeZuSegmentSpalten(z, spalten)
      if (paare.length >= 2) {
        for (const { name, betrag } of paare) {
          segmente.push({ name, umsatzMio: betragZuMio(betrag, skalaFaktor), anteilPct: null })
        }
        if (segmente.length >= 2) return bereinigeSpaltenSegmente(segmente)
      }
    }
  }

  return segmente
}

function bereinigeSpaltenSegmente(segmente: SecSegmentRoh[]): SecSegmentRoh[] {
  let ohneElim = segmente.filter(
    (s) => !/elimination|intercompany|^total$|^engineering$|^other$/i.test(bereinigeLabel(s.name)),
  )
  const hatOptumUntereinheiten = ohneElim.some((s) => /^optum (health|insight|rx)/i.test(s.name))
  if (hatOptumUntereinheiten) {
    ohneElim = ohneElim.filter((s) => !/^optum$/i.test(bereinigeLabel(s.name)))
  }
  const mitUmsatz = ohneElim.filter((s) => (s.umsatzMio ?? 0) >= 30)
  return mitUmsatz.length >= 2 ? mitUmsatz : ohneElim
}

export function parseGeoSegmente(fragment: string, ausXbrlGeo: boolean): SecSegmentRoh[] {
  if (!fragment) return []
  const skalaFaktor = erkenneTabellenSkala(fragment)
  const zeilen = parseTabellenZeilen(fragment)
  const segmente: SecSegmentRoh[] = []
  const seen = new Set<string>()
  const combinedAssetsTable = /RevenuesFromExternalCustomersAndLongLivedAssets|LongLivedAssetsByGeographical/i.test(
    fragment,
  )
  let inRevenueSection = !combinedAssetsTable

  let headerIdx = -1
  let jahrSpalten: { jahr: number; idx: number }[] = []
  for (let i = 0; i < Math.min(zeilen.length, 15); i++) {
    const sp = jahresSpaltenAusZeile(zeilen[i]!.zellen)
    if (sp.length >= 1) {
      headerIdx = i
      jahrSpalten = sp
      break
    }
  }
  const subspalten = erkenneSubspaltenLayout(zeilen, headerIdx, jahrSpalten.length)
  const juengstesYearIdx =
    jahrSpalten.length > 0
      ? jahrSpalten.reduce(
          (best, s, i) => (s.jahr > jahrSpalten[best]!.jahr ? i : best),
          0,
        )
      : -1

  for (const z of zeilen) {
    const sichtbar = nichtLeereZellen(z.zellen)
    const label0 = bereinigeLabel(sichtbar[0] ?? '')
    const labelJoin = sichtbar.join(' ').toLowerCase()

    if (/long[- ]lived assets|property and equipment|total assets/i.test(labelJoin)) {
      inRevenueSection = false
      continue
    }
    if (/net revenue|revenue[s]? by|revenues? by|net sales/i.test(labelJoin) && !/cost of revenue/i.test(labelJoin)) {
      inRevenueSection = true
    }
    if (!inRevenueSection) continue

    if (!label0 || GEO_SKIP.test(label0)) continue
    if (istIncomeStatementZeile(label0)) continue
    if (/^total\b/i.test(label0)) continue
    if (/^net sales$/i.test(label0) && !istGeoName(label0)) continue
    if (!istSegmentLabel(label0, true, ausXbrlGeo)) continue
    if (/^net revenue|^total revenue|^total$|^total net sales|^revenue$/i.test(label0)) continue
    if (z.betraege.length === 0 && grossWerteAusZeile(z, skalaFaktor < 0.01 ? 10 : 500).length === 0) continue

    let mio: number | null = null
    if (juengstesYearIdx >= 0) {
      mio = betragAnJahrIndex(z, jahrSpalten, juengstesYearIdx, 'umsatz', skalaFaktor, subspalten)
    } else if (z.betraege.length > 0) {
      const gross = grossWerteAusZeile(z, skalaFaktor < 0.01 ? 10 : 500)
      const raw = gross.length > 0 ? gross[gross.length - 1]! : z.betraege[0]!
      mio = betragZuMio(raw, skalaFaktor)
    }
    if (mio == null || mio < 1) continue
    if (combinedAssetsTable && mio < 100) continue

    const key = label0.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    segmente.push({ name: label0, umsatzMio: mio, anteilPct: null })
  }

  return segmente
}

function istIncomeStatementZeile(label: string): boolean {
  const n = bereinigeLabel(label)
  return (
    /cost of sales|cost of revenue|cost of products sold|research and development|selling and marketing|general and administrative|operating income|operating loss|operating earnings|gross profit|^net sales$|income before|earnings before income|corporate and support|other \(gains\)|contingent consideration|^impairment$/i.test(
      n,
    ) ||
    /reportable segment operating earnings/i.test(n) ||
    /** Other-income / Investment-Zeilen (kein Produkt-/Geo-Segment). */
    /gain\s*\(?\s*loss\)?\s*on\s+(debt|equity)\s+securities|income\s*\(?\s*loss\)?\s+and\s+impairment\s+from\s+equity\s+method|equity\s+method\s+investments|unrealized\s+gain|realized\s+gain\s*\(?\s*loss\)?\s*on|interest\s+and\s+other\s+income|other\s+income\s*\(?\s*expense\)?/i.test(
      n,
    )
  )
}

function istOperatingIncomeZeile(label: string): boolean {
  const n = bereinigeLabel(label)
  return /^(operating income|operating loss|operating income\s*\/?\s*\(?\s*loss\s*\)?|operating \(loss\) income|segment operating income(\s*\(loss\))?|segment operating profit|income \(loss\) from operations|loss from operations|earnings from operations|operating profit|segment profit|income from operations|adjusted operating (income|profit)|adjusted segment operating (income|profit))$/i.test(
    n,
  )
}

/** Ende der Umsatz-Sektion — danach Kosten/GuV, nicht als Segmentumsatz lesen. */
function istUmsatzSektionEnde(label: string): boolean {
  const n = bereinigeLabel(label)
  return /^(?:(?:segment|operating)\s+)?(?:cost of revenue|costs? of revenues?|segment cost|operating expenses|expenses:?|costs?\s+and\s+expenses:?|total\s+expenses|other\s+income|total segment cost|reconciling|depreciation|amortization|impairments?|other segment items)/i.test(
    n,
  )
}

/** Total-/Eliminations-Spalten — keine echten Segmente. */
function istAggregatSpaltenName(name: string): boolean {
  return /^(totals?|total company|total reportable segments?|consolidated|intersegment(\s+eliminations?)?|eliminations?|all other|corporate(\s+and\s+eliminations?)?|optum eliminations?)$/i.test(
    bereinigeLabel(name),
  )
}

function zelleIstLeerOderStrich(raw: string): boolean {
  const s = normalisiereZelle(raw)
    .replace(/&#8212;/gi, '—')
    .replace(/&mdash;/gi, '—')
    .replace(/[\$]/g, '')
    .trim()
  return !s || /^[—–\-−]+$/.test(s) || /^n\/?m$/i.test(s) || /^n\/?a$/i.test(s)
}

/**
 * Wert-Slots einer Datenzeile (Label in [0]): `$` überspringen, `—` = null-Slot
 * (verhindert Shift der Total-Spalte auf das Vorgänger-Segment).
 */
function wertSlotsAusDatenzeile(z: TabellenZeile): (number | null)[] {
  const slots: (number | null)[] = []
  for (let i = 1; i < z.zellen.length; i++) {
    const raw = z.zellen[i] ?? ''
    const norm = normalisiereZelle(raw)
    if (!norm || norm === '$') continue
    if (zelleIstLeerOderStrich(raw)) {
      slots.push(null)
      continue
    }
    if (/%/.test(norm)) continue
    const n = parseBetragAusText(raw)
    if (n != null) slots.push(n)
  }
  return slots
}

/**
 * Segment-Header in Lesereihenfolge (inkl. Total — wird beim Zip gefiltert).
 * Index nur für Stabilität; Werte kommen aus wertSlotsAusDatenzeile.
 */
function segmentSpaltenAusZeile(zellen: string[]): { name: string; idx: number }[] {
  const out: { name: string; idx: number }[] = []
  for (let i = 0; i < zellen.length; i++) {
    const c = bereinigeLabel(normalisiereZelle(zellen[i] ?? ''))
    if (!c || c === '$') continue
    if (/^\(?\s*in (?:millions?|thousands?|billions?|dollars)\s*\)?$/i.test(c)) continue
    if (/^\(?\s*millions of dollars\s*\)?$/i.test(c)) continue
    if (!istSegmentLabel(c, false, false) && !istAggregatSpaltenName(c)) continue
    if (istPeriodenLabel(c) || FINANCIAL_LINE_ITEM.test(c) || AUFWAND_ZEILE.test(c)) continue
    if (istIncomeStatementZeile(c)) continue
    out.push({ name: c, idx: i })
  }
  return out
}

/** Zip Header-Segmente × Wert-Slots; Total/Elim. und null-Slots entfallen. */
function betraegeZuSegmentSpalten(
  z: TabellenZeile,
  spalten: { name: string; idx: number }[],
): { name: string; betrag: number }[] {
  const slots = wertSlotsAusDatenzeile(z)
  const out: { name: string; betrag: number }[] = []
  const n = Math.min(spalten.length, slots.length)
  for (let i = 0; i < n; i++) {
    const name = spalten[i]!.name
    if (istAggregatSpaltenName(name)) continue
    const betrag = slots[i]
    if (betrag == null) continue
    out.push({ name, betrag })
  }
  // UNH: „Optum“-Summe weglassen, wenn Optum Health/Insight/Rx einzeln da sind
  const hatOptumUnter = out.some((s) => /^optum (health|insight|rx)/i.test(s.name))
  return hatOptumUnter ? out.filter((s) => !/^optum$/i.test(bereinigeLabel(s.name))) : out
}

function istNetIncomeZeile(label: string): boolean {
  const n = bereinigeLabel(label)
  return /^(net income|net earnings|net profit|net loss|net income \(loss\)|net \(loss\) income)$/i.test(n)
}

function istSegmentUmsatzZeile(label: string): boolean {
  const n = bereinigeLabel(label)
  return /^(revenues?|net revenues?|net sales|sales(\s*\(gaap\))?|total revenues?|total net revenues?|revenue from external customers|revenues from external customers)$/i.test(
    n,
  )
}

/** „Year Ended December 31, 2025“ / „Fiscal 2025“ → Berichtjahr. */
function jahrAusSektionsLabel(label: string): number | null {
  const n = bereinigeLabel(label)
  if (/^(20\d{2})$/.test(n)) return parseInt(n, 10)
  if (!/year ended|fiscal(?:\s+year)?|months?\s+ended|december|january|july|june/i.test(n)) return null
  const m = n.match(/\b(20\d{2})\b/)
  if (!m) return null
  const y = parseInt(m[1]!, 10)
  return y >= 2010 && y <= 2035 ? y : null
}

function reportingSegmentFuerUmsatzZeile(name: string, oiKeys: Set<string>): string {
  const trimmed = name.trim()
  const lower = trimmed.toLowerCase()
  if (oiKeys.has(lower)) return trimmed
  for (const [re, parent] of UMSATZ_ZU_REPORTING_SEGMENT) {
    if (re.test(trimmed)) return parent
  }
  return trimmed
}

/** Disaggregations-Zeilen (GOOGL, MSFT) auf Reporting-Segmente rollen. */
export function rollupZuReportingSegmenten(segmente: SecSegmentRoh[]): SecSegmentRoh[] {
  const oiKeys = new Set(
    segmente.filter((s) => s.operatingIncomeMio != null).map((s) => s.name.trim().toLowerCase()),
  )
  const byParent = new Map<string, SecSegmentRoh>()
  for (const s of segmente) {
    const parent = reportingSegmentFuerUmsatzZeile(s.name, oiKeys)
    const prev = byParent.get(parent)
    if (!prev) {
      byParent.set(parent, { ...s, name: parent })
      continue
    }
    const umsatz = (prev.umsatzMio ?? 0) + (s.umsatzMio ?? 0)
    const oi =
      prev.operatingIncomeMio != null || s.operatingIncomeMio != null
        ? (prev.operatingIncomeMio ?? 0) + (s.operatingIncomeMio ?? 0)
        : null
    byParent.set(parent, {
      name: parent,
      umsatzMio: umsatz > 0 ? Math.round(umsatz * 10) / 10 : prev.umsatzMio,
      anteilPct: null,
      operatingIncomeMio: oi,
      margePct: null,
      netIncomeMio: prev.netIncomeMio ?? s.netIncomeMio,
    })
  }
  const merged = [...byParent.values()]
  return merged.length >= 2 ? anteileBerechnen(merged) : segmente
}

/**
 * Disaggregation (Search/YouTube/…, MSFT-Produkte) bewusst NICHT auf Reporting-Segmente
 * rollen — Jahresansicht soll dieselbe Granularität wie die Quartale behalten.
 * `rollupZuReportingSegmenten` bleibt für gezielte Aufrufe verfügbar.
 */
export function brauchtReportingRollup(_jahre: SecSegmentJahrEintrag[]): boolean {
  return false
}

export function berechneSegmentMargePct(umsatzMio: number | null, operatingIncomeMio: number | null): number | null {
  if (umsatzMio == null || operatingIncomeMio == null || umsatzMio === 0) return null
  const pct = Math.round((operatingIncomeMio / umsatzMio) * 1000) / 10
  if (pct > 100) return null
  return pct
}

/** Anteil Segmente mit gesetzter Marge (jungstes Jahr). */
export function segmentMargeAbdeckung(hist: SecSegmentHistorie | null | undefined): number {
  const segs = hist?.jahre.at(-1)?.segmente ?? []
  if (segs.length === 0) return 0
  return segs.filter((s) => s.margePct != null).length / segs.length
}

/**
 * Reporting-Historie aus OI-Tabellen, die zugleich Umsatz je Segment enthalten
 * (AMZN NA/Intl/AWS, WMT, COST Geo, META FoA/RL, …).
 */
export function historieAusOiMitUmsatz(
  oiJahre: SecSegmentJahrEintrag[],
  art: 'produkt' | 'geo',
): SecSegmentHistorie | null {
  const jahre = oiJahre
    .map((j) => {
      const roh = j.segmente
        .filter((s) => (s.umsatzMio ?? 0) > 0 && s.operatingIncomeMio != null)
        .map((s) => ({
          name: s.name,
          umsatzMio: s.umsatzMio!,
          anteilPct: null as number | null,
          operatingIncomeMio: s.operatingIncomeMio,
          margePct: berechneSegmentMargePct(s.umsatzMio!, s.operatingIncomeMio!),
        }))
        .filter((s) => s.margePct != null || (s.operatingIncomeMio ?? 0) !== 0)
      return { jahr: j.jahr, segmente: anteileBerechnen(roh) }
    })
    .filter((j) => j.segmente.length >= 2)
  if (jahre.length < 2) return null
  const segmentNamen = [...new Set(jahre.flatMap((j) => j.segmente.map((s) => s.name)))].sort()
  return {
    art,
    jahre,
    segmentNamen,
    anzahlJahre: jahre.length,
    aeltestesJahr: jahre[0]!.jahr,
    juengstesJahr: jahre[jahre.length - 1]!.jahr,
  }
}

/** Heuristik: OI-Schnitt eher Geo (COST US/Canada) oder Produkt (AMZN AWS). */
export function oiHistorieEherGeo(oiJahre: SecSegmentJahrEintrag[]): boolean {
  const namen = oiJahre.flatMap((j) => j.segmente.map((s) => s.name))
  if (namen.length === 0) return false
  const joined = namen.join(' ')
  // Reporting-/Produktsegmente mit Geo-Wörtern im Namen → trotzdem Produkt
  if (
    /aws|cloud|family of apps|reality labs|walmart|sam'?s\s*club|optum|ratings|indices|energy|mobility|intelligent cloud|google/i.test(
      joined,
    )
  ) {
    return false
  }
  const geoHits = namen.filter(
    (n) =>
      segmentGehoertZuGeo(n) ||
      /united states|u\.s\.|canada|international|americas|europe|asia|china|japan|emea|apac|rest of/i.test(
        n,
      ),
  ).length
  return geoHits >= Math.ceil(namen.length * 0.6)
}

function betragAnJahrIndexSigned(
  z: TabellenZeile,
  jahrSpalten: { jahr: number; idx: number }[],
  yearIdx: number,
  skalaFaktor = 1,
): number | null {
  const minWert = skalaFaktor < 0.01 ? 10 : 30
  const gross = grossWerteAusZeile(z, minWert)
  if (gross.length >= jahrSpalten.length && yearIdx < jahrSpalten.length) {
    return betragZuMio(gross[yearIdx]!, skalaFaktor)
  }
  const spalte = jahrSpalten[yearIdx]
  if (spalte) {
    const anSpalte = betragAnSpaltenIdx(z, spalte.idx, minWert, skalaFaktor)
    if (anSpalte != null) return anSpalte
  }
  if (yearIdx < gross.length) return betragZuMio(gross[yearIdx]!, skalaFaktor)
  return null
}

function kennzahlFuerSegmentname(
  kennz: Map<string, { oi?: number; rev?: number; ni?: number }> | undefined,
  name: string,
): { oi?: number; rev?: number; ni?: number } | undefined {
  if (!kennz) return undefined
  const exact = kennz.get(name.toLowerCase())
  if (exact) return exact
  for (const [key, val] of kennz) {
    if (segmentNamenPassen(key, name)) return val
  }
  return undefined
}

/** Operating-Income-Historie in bestehende Umsatz-Segment-Historie einmischen (alle Titel). */
export function ergaenzeSegmentHistorieMitMargen(
  historie: SecSegmentHistorie,
  oiJahre: SecSegmentJahrEintrag[],
): SecSegmentHistorie {
  const kennzByJahr = new Map<number, Map<string, { oi?: number; rev?: number; ni?: number }>>()
  for (const j of oiJahre) {
    const map = new Map<string, { oi?: number; rev?: number; ni?: number }>()
    for (const s of j.segmente) {
      const key = s.name.toLowerCase()
      const cur = map.get(key) ?? {}
      if (s.operatingIncomeMio != null) cur.oi = s.operatingIncomeMio
      if (s.netIncomeMio != null) cur.ni = s.netIncomeMio
      if (s.umsatzMio != null) cur.rev = s.umsatzMio
      map.set(key, cur)
    }
    if (map.size > 0) kennzByJahr.set(j.jahr, map)
  }

  return {
    ...historie,
    jahre: historie.jahre.map((j) => {
      const kennz = kennzByJahr.get(j.jahr)
      const oiKeys = new Set(kennz ? [...kennz.keys()] : [])

      const kindRev = new Map<string, number>()
      for (const s of j.segmente) {
        if (s.umsatzMio == null) continue
        const parent = reportingSegmentFuerUmsatzZeile(s.name, oiKeys).toLowerCase()
        kindRev.set(parent, Math.round(((kindRev.get(parent) ?? 0) + s.umsatzMio) * 10) / 10)
      }

      return {
        ...j,
        segmente: j.segmente.map((s) => {
          const parent = reportingSegmentFuerUmsatzZeile(s.name, oiKeys)
          const pk = parent.toLowerCase()
          const kOwn = kennzahlFuerSegmentname(kennz, s.name)
          const kParent = kennzahlFuerSegmentname(kennz, parent)
          const istReportingZeile =
            segmentNamenPassen(parent, s.name) || parent.toLowerCase() === s.name.toLowerCase()
          const revReporting = kindRev.get(pk) ?? null

          // 1) Eigenes OI am Segment (SPGI, GOOGL Reporting, …)
          if (kOwn?.oi != null || kOwn?.ni != null) {
            const gewinn = kOwn.oi ?? kOwn.ni ?? null
            const rev = s.umsatzMio ?? kOwn.rev ?? null
            return {
              ...s,
              operatingIncomeMio: kOwn.oi ?? null,
              netIncomeMio: kOwn.ni ?? null,
              margePct: berechneSegmentMargePct(rev, gewinn),
            }
          }

          // 2) Reporting-Segment-Zeile mit Parent-OI
          if (istReportingZeile && (kParent?.oi != null || kParent?.ni != null)) {
            const gewinn = kParent!.oi ?? kParent!.ni ?? null
            const rev = revReporting ?? s.umsatzMio ?? null
            return {
              ...s,
              operatingIncomeMio: kParent!.oi ?? null,
              netIncomeMio: kParent!.ni ?? null,
              margePct: berechneSegmentMargePct(rev, gewinn),
            }
          }

          // 3) Disaggregation-Kind: Reporting-Marge (%) vom Parent (nicht Parent-OI / Kind-Umsatz)
          if (kParent?.oi != null && revReporting != null) {
            return {
              ...s,
              operatingIncomeMio: null,
              netIncomeMio: null,
              margePct: berechneSegmentMargePct(revReporting, kParent.oi),
            }
          }

          return s
        }),
      }
    }),
  }
}

export function mergeOiJahrSmart(
  map: Map<number, SecSegmentRoh[]>,
  jahr: number,
  segmente: SecSegmentRoh[],
  filingBerichtJahr?: number,
  meta?: Map<number, number>,
): void {
  const norm = kanonisereSegmentNamen(segmente).filter((s) => s.operatingIncomeMio != null)
  if (norm.length === 0) return
  const filing = filingBerichtJahr ?? 0
  const prevFiling = meta?.get(jahr) ?? 0
  const neuereQuelle = filing > prevFiling
  const gleicheQuelle = filing === prevFiling && filing > 0
  const alt = map.get(jahr)
  if (!alt || neuereQuelle || gleicheQuelle) {
    const merged = new Map<string, SecSegmentRoh>()
    for (const s of alt ?? []) merged.set(s.name.toLowerCase(), s)
    for (const s of norm) {
      const key = s.name.toLowerCase()
      const prev = merged.get(key)
      merged.set(key, {
        ...s,
        // Umsatz aus OI-Tabelle behalten (AMZN/WMT/COST) — sonst keine Marge am Reporting-Schnitt
        umsatzMio: s.umsatzMio ?? prev?.umsatzMio ?? null,
        anteilPct: null,
        margePct: berechneSegmentMargePct(
          s.umsatzMio ?? prev?.umsatzMio ?? null,
          s.operatingIncomeMio ?? null,
        ),
      })
    }
    map.set(jahr, [...merged.values()])
    if (meta && filing > 0) meta.set(jahr, Math.max(filing, prevFiling))
  }
}

/** Zeilenorientiert: Segment-Kopf + „Operating income“-Zeile (MSFT, GOOGL). */
function parseMehrjahresOperatingIncomeRowOriented(fragment: string): SecSegmentJahrEintrag[] {
  if (!fragment || fragment.length < 200) return []
  const skalaFaktor = erkenneTabellenSkala(fragment)
  const zeilen = parseTabellenZeilen(fragment)
  let headerIdx = -1
  let jahrSpalten: { jahr: number; idx: number }[] = []

  for (let i = 0; i < Math.min(zeilen.length, 30); i++) {
    const spalten = jahresSpaltenAusZeile(zeilen[i]!.zellen)
    if (spalten.length >= 2) {
      headerIdx = i
      jahrSpalten = spalten
      break
    }
  }
  if (headerIdx < 0 || jahrSpalten.length < 2) return []
  const subspalten = erkenneSubspaltenLayout(zeilen, headerIdx, jahrSpalten.length)
  if (subspalten && subspalten.consOffset == null) return []

  const byJahr = new Map<number, Map<string, { oi?: number; rev?: number; ni?: number }>>()
  for (const { jahr } of jahrSpalten) byJahr.set(jahr, new Map())
  let aktivesSegment: string | null = null

  const touch = (jahr: number, seg: string) => {
    const key = seg.toLowerCase()
    const m = byJahr.get(jahr)!
    if (!m.has(key)) m.set(key, {})
    return m.get(key)!
  }

  for (let i = headerIdx + 1; i < zeilen.length; i++) {
    const z = zeilen[i]!
    const sichtbar = nichtLeereZellen(z.zellen)
    const label0 = bereinigeLabel(sichtbar[0] ?? '')

    const segName = segmentNameAusZeile(z.zellen, z.betraege)
    if (
      segName &&
      !istOperatingIncomeZeile(label0) &&
      !istSegmentUmsatzZeile(label0) &&
      !istIncomeStatementZeile(label0)
    ) {
      aktivesSegment = segName
      continue
    }

    if (
      (istSegmentUmsatzZeile(label0) || /^total revenues?$/i.test(label0)) &&
      aktivesSegment
    ) {
      jahrSpalten.forEach(({ jahr }, yearIdx) => {
        const mio = betragAnJahrIndexSigned(z, jahrSpalten, yearIdx, skalaFaktor)
        if (mio == null || mio <= 0) return
        touch(jahr, aktivesSegment!).rev = mio
      })
      continue
    }

    if (istOperatingIncomeZeile(label0) && aktivesSegment) {
      const alsVerlust = /^loss\b|operating loss/i.test(label0)
      jahrSpalten.forEach(({ jahr }, yearIdx) => {
        let mio = betragAnJahrIndexSigned(z, jahrSpalten, yearIdx, skalaFaktor)
        if (mio == null) return
        if (alsVerlust && mio > 0) mio = -mio
        touch(jahr, aktivesSegment!).oi = mio
      })
      aktivesSegment = null
      continue
    }

    if (istNetIncomeZeile(label0) && aktivesSegment) {
      jahrSpalten.forEach(({ jahr }, yearIdx) => {
        const mio = betragAnJahrIndexSigned(z, jahrSpalten, yearIdx, skalaFaktor)
        if (mio == null) return
        touch(jahr, aktivesSegment!).ni = mio
      })
      aktivesSegment = null
      continue
    }

    if (
      istSegmentLabel(label0, false, false) &&
      !istGeoName(label0) &&
      z.betraege.length > 0 &&
      istOperatingIncomeZeile(sichtbar[1] ?? '')
    ) {
      continue
    }
  }

  return [...byJahr.entries()]
    .sort((a, b) => a[0] - b[0])
    .filter(([, map]) => map.size >= 1)
    .map(([jahr, map]) => ({
      jahr,
      segmente: [...map.entries()]
        .filter(([, k]) => k.oi != null || k.ni != null || k.rev != null)
        .map(([name, k]) => ({
          name,
          umsatzMio: k.rev ?? null,
          anteilPct: null,
          operatingIncomeMio: k.oi ?? null,
          netIncomeMio: k.ni ?? null,
        })),
    }))
    .filter((j) => j.segmente.length >= 1)
}

/** Spaltenorientiert: Spalten = Segmente, Zeile = Operating income. */
function parseMehrjahresOperatingIncomeSpaltenOrientiert(fragment: string): SecSegmentJahrEintrag[] {
  if (!fragment || fragment.length < 200) return []
  const byJahr = new Map<number, SecSegmentRoh[]>()
  let pendingJahr: number | null = null

  const speichere = (jahr: number | null, segmente: SecSegmentRoh[]) => {
    const norm = kanonisereSegmentNamen(segmente).filter(
      (s) => s.operatingIncomeMio != null || s.umsatzMio != null,
    )
    if (norm.length < 1) return
    // Nur explizites Jahres-Label (pendingJahr) — kein Fallback aufs erste Jahr im HTML
    const j = jahr != null && jahr >= 2010 && jahr <= 2030 ? jahr : pendingJahr
    if (j == null || j < 2010) return
    const merged = new Map<string, SecSegmentRoh>()
    for (const s of byJahr.get(j) ?? []) merged.set(s.name.toLowerCase(), s)
    for (const s of norm) {
      const key = s.name.toLowerCase()
      const prev = merged.get(key)
      merged.set(key, {
        name: s.name,
        umsatzMio: s.umsatzMio ?? prev?.umsatzMio ?? null,
        anteilPct: null,
        operatingIncomeMio: s.operatingIncomeMio ?? prev?.operatingIncomeMio ?? null,
      })
    }
    byJahr.set(j, [...merged.values()])
  }

  const skalaFaktor = erkenneTabellenSkala(fragment)
  const verarbeiteTeil = (teil: string) => {
    const zeilen = parseTabellenZeilen(teil)
    let spalten: { name: string; idx: number }[] = []

    for (const z of zeilen) {
      const sichtbar = nichtLeereZellen(z.zellen).map(bereinigeLabel)
      const label0 = sichtbar[0] ?? ''

      const pot = segmentSpaltenAusZeile(z.zellen)
      if (pot.length >= 2 && z.betraege.length < pot.length) {
        if (!sindAllesPeriodenLabels(pot.map((p) => p.name)) && pot.length >= spalten.length) {
          spalten = pot
        }
        continue
      }

      const sektionsJahr = jahrAusSektionsLabel(label0)
      if (sektionsJahr != null) {
        pendingJahr = sektionsJahr
        continue
      }

      if (pendingJahr == null) continue

      if (spalten.length >= 2 && istSegmentUmsatzZeile(label0)) {
        const paare = betraegeZuSegmentSpalten(z, spalten)
        if (paare.length < 2) continue
        speichere(
          pendingJahr,
          paare.map(({ name, betrag }) => ({
            name,
            umsatzMio: betragZuMio(betrag, skalaFaktor),
            anteilPct: null,
            operatingIncomeMio: null,
          })),
        )
        continue
      }

      if (spalten.length >= 2 && istOperatingIncomeZeile(label0)) {
        const paare = betraegeZuSegmentSpalten(z, spalten)
        if (paare.length < 2) continue
        speichere(
          pendingJahr,
          paare.map(({ name, betrag }) => ({
            name,
            umsatzMio: null,
            anteilPct: null,
            operatingIncomeMio: betragZuMio(betrag, skalaFaktor),
          })),
        )
      }
    }
  }

  verarbeiteTeil(fragment)
  const teile = fragment.split(/(?=<table\b)/i)
  if (teile.length > 1) {
    for (const teil of teile) {
      if (teil.length < 300) continue
      verarbeiteTeil(teil)
    }
  }

  return [...byJahr.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([jahr, segmente]) => ({ jahr, segmente }))
}

/**
 * Zeilen = Segmente, Spalten = Jahre, Beträge = Segment Operating Profit / Income
 * (SPGI-Profit-Tabelle; GOOGL/MSFT-Sektion „Operating income (loss):“).
 */
function parseSegmentOperatingProfitAlsZeilenTabelle(fragment: string): SecSegmentJahrEintrag[] {
  if (!fragment || fragment.length < 200) return []
  const kopf = fragment.slice(0, 4_000)
  const hatProfitKopf =
    /segment\s+operating\s+profit|operating\s+profit\s+by\s+segment|reconciliation.*operating\s+profit|total\s+segment\s+operating\s+profit/i.test(
      kopf,
    ) || /total\s+segment\s+operating\s+profit/i.test(fragment.slice(0, 12_000))
  const hatIncomeSektion =
    /operating\s+income\s*\(?\s*loss\s*\)?|segment\s+operating\s+income|earnings\s+from\s+operations/i.test(
      fragment.slice(0, 30_000),
    )
  if (!hatProfitKopf && !hatIncomeSektion) return []

  const skalaFaktor = erkenneTabellenSkala(fragment)
  const zeilen = parseTabellenZeilen(fragment)
  let headerIdx = -1
  let jahrSpalten: { jahr: number; idx: number }[] = []
  for (let i = 0; i < Math.min(zeilen.length, 40); i++) {
    const spalten = jahresSpaltenAusZeile(zeilen[i]!.zellen)
    if (spalten.length >= 2) {
      headerIdx = i
      jahrSpalten = spalten
      break
    }
  }
  if (headerIdx < 0 || jahrSpalten.length < 2) return []
  const subspalten = erkenneSubspaltenLayout(zeilen, headerIdx, jahrSpalten.length)
  if (subspalten && subspalten.consOffset == null) return []

  // GOOGL u. a.: erst ab der OI-Sektionszeile lesen (nicht die Revenue-Zeilen darüber)
  let startIdx = headerIdx + 1
  let oiSektionGefunden = false
  for (let i = headerIdx + 1; i < zeilen.length; i++) {
    const label0 = bereinigeLabel(nichtLeereZellen(zeilen[i]!.zellen)[0] ?? '')
    if (!label0) continue
    if (istOperatingIncomeZeile(label0)) {
      const slots = wertSlotsAusDatenzeile(zeilen[i]!)
      // reine Sektionsüberschrift (keine Beträge) → darunter liegen die Segment-OI-Zeilen
      if (slots.length === 0) {
        startIdx = i + 1
        oiSektionGefunden = true
        break
      }
    }
  }
  if (!oiSektionGefunden && !hatProfitKopf) return []

  const jahreInReihenfolge = jahrSpalten.map((j) => j.jahr)
  const byJahr = new Map<number, SecSegmentRoh[]>()
  for (const jahr of jahreInReihenfolge) byJahr.set(jahr, [])

  for (let i = startIdx; i < zeilen.length; i++) {
    const z = zeilen[i]!
    const sichtbar = nichtLeereZellen(z.zellen)
    const label0 = bereinigeLabel(sichtbar[0] ?? '')
    if (!label0) continue
    if (
      /^total\b|^corporate\b|^alphabet-level|^equity in|^eliminat|^unallocated|^reconcil|^supplemental/i.test(
        label0,
      )
    ) {
      // Nach Total-OI/Ende der Sektion abbrechen (keine Kosten-Unterzeilen)
      if (oiSektionGefunden && /^total\b|^supplemental/i.test(label0)) break
      continue
    }
    if (istOperatingIncomeZeile(label0) || istSegmentUmsatzZeile(label0) || istNetIncomeZeile(label0)) {
      continue
    }
    if (/^revenues?:?$/i.test(label0)) continue
    if (!istSegmentLabel(label0, false, false) || istPeriodenLabel(label0)) continue
    if (FINANCIAL_LINE_ITEM.test(label0) || AUFWAND_ZEILE.test(label0)) continue

    const slots = wertSlotsAusDatenzeile(z)
    if (slots.length === 0) continue
    for (let yi = 0; yi < jahreInReihenfolge.length; yi++) {
      const betrag = slots[yi]
      if (betrag == null) continue
      const jahr = jahreInReihenfolge[yi]!
      byJahr.get(jahr)!.push({
        name: label0,
        umsatzMio: null,
        anteilPct: null,
        operatingIncomeMio: betragZuMio(betrag, skalaFaktor),
      })
    }
  }

  return [...byJahr.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([jahr, segmente]) => ({
      jahr,
      segmente: dedupliziereSegmente(segmente).filter((s) => s.operatingIncomeMio != null),
    }))
    .filter((j) => j.segmente.length >= 2)
}

/** OI-Jahre mergen — behält Zeilen mit Operating Income (Umsatz optional). */
function mergeOiJahrEintraege(...listen: SecSegmentJahrEintrag[][]): SecSegmentJahrEintrag[] {
  const map = new Map<number, Map<string, SecSegmentRoh>>()
  for (const liste of listen) {
    for (const j of liste) {
      let m = map.get(j.jahr)
      if (!m) {
        m = new Map()
        map.set(j.jahr, m)
      }
      for (const s of kanonisereSegmentNamen(filterPeriodenSegmente(j.segmente))) {
        if (s.operatingIncomeMio == null && s.netIncomeMio == null) continue
        const key = s.name.toLowerCase()
        const prev = m.get(key)
        const oi = s.operatingIncomeMio ?? prev?.operatingIncomeMio ?? null
        const ni = s.netIncomeMio ?? prev?.netIncomeMio ?? null
        const rev = s.umsatzMio ?? prev?.umsatzMio ?? null
        m.set(key, {
          name: s.name,
          umsatzMio: rev,
          anteilPct: null,
          operatingIncomeMio: oi,
          netIncomeMio: ni,
          margePct: berechneSegmentMargePct(rev, oi ?? ni),
        })
      }
    }
  }
  return [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([jahr, segMap]) => ({
      jahr,
      segmente: [...segMap.values()].filter((s) => s.operatingIncomeMio != null || s.netIncomeMio != null),
    }))
    .filter((j) => j.segmente.length >= 2)
}

export function parseMehrjahresOperatingIncome(fragment: string): SecSegmentJahrEintrag[] {
  return mergeOiJahrEintraege(
    parseMehrjahresOperatingIncomeRowOriented(fragment),
    parseMehrjahresOperatingIncomeSpaltenOrientiert(fragment),
    parseSegmentOperatingProfitAlsZeilenTabelle(fragment),
  )
}

/** Fallback: Tabellen mit „Segment operating profit“ im Voll-HTML (wenn iXBRL-Tag fehlt). */
function parseOperatingIncomeAusHtmlTabellen(html: string): SecSegmentJahrEintrag[] {
  if (!html || html.length < 5_000) return []
  const tables = html.match(/<table[\s\S]*?<\/table>/gi) ?? []
  let best: SecSegmentJahrEintrag[] = []
  let bestSeg = 0
  for (const tab of tables) {
    if (tab.length < 400) continue
    const plain = tab.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 4_000).toLowerCase()
    if (!/segment operating profit|operating income/.test(plain)) continue
    const parsed = parseMehrjahresOperatingIncome(tab)
    const segCount = parsed.reduce((n, j) => n + j.segmente.length, 0)
    if (parsed.length > best.length || (parsed.length === best.length && segCount > bestSeg)) {
      best = parsed
      bestSeg = segCount
    }
  }
  return best
}

/** Operating-Income je Segment & Jahr aus Segment-Reporting-TextBlock. */
export function extrahiereOperatingIncomeHistorieAus10kHtml(html: string): SecSegmentJahrEintrag[] {
  const operatingBlock = extrahiereIxbrlTextBlock(html, XBRL_OPERATING_TAG)
  const fallbackBlock = extrahiereIxbrlTextBlock(html, XBRL_OPERATING_FALLBACK)
  let hist = parseMehrjahresOperatingIncome(operatingBlock)
  if (hist.length < 2 && fallbackBlock.length > 500) {
    const fb = parseMehrjahresOperatingIncome(fallbackBlock)
    if (fb.length > hist.length) hist = fb
  }
  if (hist.length < 2) {
    const htmlHist = parseOperatingIncomeAusHtmlTabellen(html)
    if (htmlHist.length > hist.length) hist = htmlHist
  }
  return hist
}

function dedupliziereSegmente(segmente: SecSegmentRoh[]): SecSegmentRoh[] {
  const seen = new Set<string>()
  const out: SecSegmentRoh[] = []
  for (const s of segmente) {
    const key = s.name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(s)
  }
  return out
}

function sindKlareProduktsegmente(segmente: SecSegmentRoh[]): boolean {
  if (segmente.length < 2) return false
  const produktHinweis =
    /google (services|cloud)|other bets|intelligent cloud|productivity|unitedhealthcare|optum|walmart u\.s|sam's club|more personal computing|bulk|industrial|east tier|west tier|index|analytics|sustainability|zts|pharma|cloud|software|platform/i
  const mitHinweis = segmente.filter((s) => produktHinweis.test(s.name)).length
  if (mitHinweis >= 2) return true
  const geoCount = segmente.filter((s) => istGeoName(s.name)).length
  return geoCount < Math.ceil(segmente.length / 2)
}

function inferArt(segmente: SecSegmentRoh[]): 'produkt' | 'geo' {
  if (segmente.some((s) => istGeoartigesOperatingSegment(s.name) || /operated markets|market intelligence|ratings|life sciences|analytical instruments|walmart|google /i.test(s.name))) {
    return 'produkt'
  }
  const geoCount = segmente.filter((s) => istGeoName(s.name)).length
  return geoCount >= Math.ceil(segmente.length / 2) ? 'geo' : 'produkt'
}

export function istPlausiblerSegmentname(name: string): boolean {
  const n = bereinigeLabel(name)
  if (/^product$/i.test(n) || /^services?$/i.test(n)) return true
  if (istPeriodenLabel(n)) return false
  if (istIncomeStatementZeile(n) || FINANCIAL_LINE_ITEM.test(n) || AUFWAND_ZEILE.test(n)) return false
  if (
    /adjusted ebitda|segment expenses|other segment items|locomotive fuel|salaries|variable costs|fixed costs|gross margin|expenditures for|corporate and support|revenue from operations|operating \[|administrative \[|other subsidiary|intersegment revenues|consolidated revenues|selling, general|operating supplies|general supplies|operating taxes|insurance and claims|communications and utilities|purchased transportation|miscellaneous expenses|deferral of|recognition of|unearned revenue|beginning balance|ending balance|residential revenues|commercial revenues|termite and ancillary|debt securities|equity securities|equity method|fair value|derivative|hedge gain|mark[- ]to[- ]market/i.test(
      n,
    )
  ) {
    return false
  }
  if (/^fiscal\s+\d{4}$/i.test(n)) return false
  if (/^\w{3,9}\s+\d{1,2},/i.test(n)) return false
  if (/^millions|^may \d|^\(millions/i.test(n)) return false
  if (/^primary$|^secondary$|^total company$|^all other$|^total segments?$/i.test(n)) return false
  if (/^(actual|non-?gaap|gross revenue|rebates and incentives)/i.test(n)) return false
  return true
}

function korrigiereSkalierung(segmente: SecSegmentRoh[]): SecSegmentRoh[] {
  const werte = segmente.map((s) => s.umsatzMio ?? 0).filter((v) => v > 0)
  if (werte.length === 0) return segmente
  const median = [...werte].sort((a, b) => a - b)[Math.floor(werte.length / 2)] ?? 0
  if (median > 200_000) {
    const summeRoh = werte.reduce((a, b) => a + b, 0)
    // Nur skalieren wenn Werte wie Tausender aussehen (nach /1000 noch sinnvolle Konzernsumme).
    if (summeRoh / 1000 >= 100) {
      for (const s of segmente) {
        if (s.umsatzMio != null) s.umsatzMio = Math.round((s.umsatzMio / 1000) * 10) / 10
      }
    }
  }
  return segmente
}

/** Entfernt Prozent-Spalten, die fälschlich als Umsatz (z. B. „104“ statt 10.400) gelesen wurden. */
function filterProzentArtefakte(segmente: SecSegmentRoh[]): SecSegmentRoh[] {
  if (segmente.length < 2) return segmente
  const werte = segmente.map((s) => s.umsatzMio ?? 0).filter((v) => v > 0)
  const max = Math.max(...werte)
  if (max < 200) return segmente
  const faktor = max >= 5000 ? 0.005 : 0.001
  return segmente.filter((s) => {
    const v = s.umsatzMio ?? 0
    if (v >= max * faktor) return true
    if (v >= 500) return true
    return false
  })
}

export function validiereSegmente(segmente: SecSegmentRoh[]): SecSegmentRoh[] {
  const skaliert = korrigiereSkalierung(filterPeriodenSegmente([...segmente]))
  const plausibel = skaliert.filter((s) => istPlausiblerSegmentname(s.name))
  if (plausibel.filter((s) => istIncomeStatementZeile(s.name)).length >= 2) return []

  const vorSumme = plausibel.reduce((s, e) => s + (e.umsatzMio ?? 0), 0)
  const minEinzel = vorSumme >= 3000 ? 30 : 0.5
  const mitUmsatz = filterProzentArtefakte(plausibel.filter((s) => (s.umsatzMio ?? 0) >= minEinzel))
  if (mitUmsatz.length < 2) return []

  const nameKeys = mitUmsatz.map((s) => s.name.toLowerCase())
  if (new Set(nameKeys).size !== nameKeys.length) return []

  const summe = mitUmsatz.reduce((s, e) => s + (e.umsatzMio ?? 0), 0)
  // Keine $3 Mrd.-Hürde (sonst fallen Mid-/Small-Caps wie TPL weg).
  // Schutz gegen reine Prozent-Tabellen (Summe ≈ 100 mit winzigen Einzelwerten).
  if (summe < 20) return []
  if (summe >= 95 && summe <= 105 && mitUmsatz.every((s) => (s.umsatzMio ?? 0) < 90)) return []

  for (const s of mitUmsatz) {
    s.anteilPct = Math.round(((s.umsatzMio ?? 0) / summe) * 1000) / 10
  }

  if (mitUmsatz.length > 10) return []

  const anteile = mitUmsatz.map((s) => s.anteilPct ?? 0)
  if (anteile.some((a) => a > 99.5)) return []
  if (anteile.filter((a) => a < 0.05).length > 1) return []

  const summeAnteil = anteile.reduce((a, b) => a + b, 0)
  if (summeAnteil < 75 || summeAnteil > 125) return []

  return mitUmsatz
}

/** Detail-Tabellen: mehr Zeilen, kleinere Mindestsummen (Disaggregation, Sub-Produkte). */
function approxGleich(a: number, b: number, tol = 0.03): boolean {
  if (a <= 0 || b <= 0) return false
  return Math.abs(a - b) / Math.max(a, b) <= tol
}

/** Entfernt Zwischen- und Gesamtsummen (z. B. „Google advertising“, „… total“). */
export function entferneSubtotalZeilen(segmente: SecSegmentRoh[]): SecSegmentRoh[] {
  if (segmente.length < 3) return segmente
  const toRemove = new Set<string>()

  for (const s of segmente) {
    const sv = s.umsatzMio ?? 0
    if (sv <= 0) continue
    const n = s.name.toLowerCase()
    const kandidat =
      /\btotal\b|subtotal|gesamt|reportable segment|\badvertising$/i.test(n) ||
      /services total$/i.test(n)
    if (!kandidat) continue
    const others = segmente.filter((o) => o.name !== s.name)
    for (let mask = 1; mask < 1 << others.length; mask++) {
      if (mask === (1 << others.length) - 1) continue
      const subset = others.filter((_, i) => mask & (1 << i))
      if (subset.length < 2) continue
      const sum = subset.reduce((a, b) => a + (b.umsatzMio ?? 0), 0)
      if (approxGleich(sum, sv)) {
        toRemove.add(s.name)
        break
      }
    }
  }

  for (const s of segmente) {
    const n = s.name.toLowerCase()
    if (/\btotal\b|subtotal|gesamt|reportable segment/i.test(n)) toRemove.add(s.name)
    if (/\badvertising$/i.test(n) && !/search|youtube|network/i.test(n)) toRemove.add(s.name)
    if (/services total$/i.test(n)) toRemove.add(s.name)
  }

  const rest = segmente.filter((s) => !toRemove.has(s.name))
  return rest.length >= 2 ? rest : segmente
}

export function validiereSegmenteDetail(segmente: SecSegmentRoh[]): SecSegmentRoh[] {
  const skaliert = korrigiereSkalierung(filterPeriodenSegmente([...segmente]))
  const plausibel = skaliert.filter((s) => istPlausiblerSegmentname(s.name))
  const vorSumme = plausibel.reduce((s, e) => s + (e.umsatzMio ?? 0), 0)
  const minEinzel = vorSumme >= 1000 ? 5 : 0.2
  const mitUmsatz = plausibel.filter((s) => (s.umsatzMio ?? 0) >= minEinzel)
  if (mitUmsatz.length < 2) return []

  const ohneSubtotals = entferneSubtotalZeilen(mitUmsatz)

  const merged = new Map<string, SecSegmentRoh>()
  for (const s of ohneSubtotals) {
    const key = s.name.toLowerCase()
    const hit = merged.get(key)
    if (!hit || (s.umsatzMio ?? 0) > (hit.umsatzMio ?? 0)) merged.set(key, s)
  }
  const dedup = [...merged.values()]
  if (dedup.length < 2) return []

  const summe = dedup.reduce((s, e) => s + (e.umsatzMio ?? 0), 0)
  if (summe < 20) return []

  for (const s of dedup) {
    s.anteilPct = Math.round(((s.umsatzMio ?? 0) / summe) * 1000) / 10
  }

  if (dedup.length > 25) return []

  const anteile = dedup.map((s) => s.anteilPct ?? 0)
  const summeAnteil = anteile.reduce((a, b) => a + b, 0)
  if (summeAnteil < 85 || summeAnteil > 115) return []

  return dedup
}

function scoreSegmente(segmente: SecSegmentRoh[], art: 'produkt' | 'geo'): number {
  if (segmente.length < 2) return 0
  const summeAnteil = segmente.reduce((s, e) => s + (e.anteilPct ?? 0), 0)
  let score = segmente.length * 20
  if (art === 'produkt') score += 10
  if (summeAnteil >= 90 && summeAnteil <= 110) score += 25
  if (segmente.every((s) => (s.umsatzMio ?? 0) >= 100)) score += 10
  const junk = segmente.filter((s) => JUNK_LABEL.test(s.name) || BALANCE_JUNK.test(s.name)).length
  score -= junk * 50
  return score
}

const HTML_SECTION_RES = [
  /RevenueFromExternalCustomersByGeographicAreasTableTextBlock/i,
  /ScheduleOfRevenuesFromExternalCustomersAndLongLivedAssetsByGeographicalAreasTableTextBlock/i,
  /ScheduleOfSegmentReportingInformationBySegmentTextBlock/i,
  /revenue[s]?,?\s+classified by the major geographic/i,
  /net revenue[s]? by geographic(?:al)?(?:\s+area|\s+region)?/i,
  /revenues? by geographic(?:al)?(?:\s+area|\s+region)?/i,
  /revenue by geographic/i,
  /segment revenue, cost of revenue/i,
  /net revenues? by region/i,
]

function extrahiereHtmlHeuristik(html: string): SegmentExtraktionErgebnis {
  let fensterStart = -1
  for (const re of HTML_SECTION_RES) {
    const m = re.exec(html)
    if (m && (fensterStart < 0 || m.index < fensterStart)) fensterStart = m.index
  }
  if (fensterStart < 0) return { segmente: [], art: null, quelle: null }

  const fenster = html.slice(fensterStart, fensterStart + 45_000)
  const geoModus = /geographic|GeographicalAreas|country|region/i.test(fenster.slice(0, 1500))

  const spalten = validiereSegmente(parseSpaltenOrientierteSegmente(fenster))
  const zeilen = validiereSegmente(dedupliziereSegmente(parseOperatingSegmente(fenster)))
  const operating = spalten.length >= 2 ? spalten : zeilen
  const geo = validiereSegmente(parseGeoSegmente(fenster, geoModus))

  if (operating.length >= 2 && sindKlareProduktsegmente(operating)) {
    return { segmente: operating, art: 'produkt', quelle: 'html_heuristik' }
  }
  if (operating.length >= 2 && scoreSegmente(operating, 'produkt') >= scoreSegmente(geo, 'geo')) {
    return { segmente: operating, art: inferArt(operating), quelle: 'html_heuristik' }
  }
  if (geo.length >= 2) return { segmente: geo, art: 'geo', quelle: 'html_heuristik' }
  if (operating.length >= 2) return { segmente: operating, art: inferArt(operating), quelle: 'html_heuristik' }
  return { segmente: [], art: null, quelle: null }
}

/** Haupt-Einstieg: XBRL-TextBlocks bevorzugen, HTML-Heuristik als Fallback. */
export function extrahiereSegmenteAus10kHtml(html: string): SegmentExtraktionErgebnis {
  const operatingBlock = extrahiereIxbrlTextBlock(html, XBRL_OPERATING_TAG)
  const geoBlock = extrahiereErstenGeoBlock(html)
  const geoRaw = parseGeoSegmente(geoBlock, true)

  const spalten = validiereSegmente(parseSpaltenOrientierteSegmente(operatingBlock))
  const zeilen = validiereSegmente(dedupliziereSegmente(parseOperatingSegmente(operatingBlock)))
  let operating = spalten.length >= 2 ? spalten : zeilen
  let geo = validiereSegmente(geoRaw)

  if (operating.length < 2) {
    const fallbackBlock = extrahiereIxbrlTextBlock(html, XBRL_OPERATING_FALLBACK)
    if (fallbackBlock.length > 500) {
      const spaltenFb = validiereSegmente(parseSpaltenOrientierteSegmente(fallbackBlock))
      const zeilenFb = validiereSegmente(dedupliziereSegmente(parseOperatingSegmente(fallbackBlock)))
      const fbOp = spaltenFb.length >= 2 ? spaltenFb : zeilenFb
      if (fbOp.length > operating.length) operating = fbOp
      if (geo.length < 2) {
        const geoFromFallback = validiereSegmente(parseGeoSegmente(fallbackBlock, false))
        if (geoFromFallback.length > geo.length) geo = geoFromFallback
      }
    }
  }

  if (geo.length < 2 && geoBlock) {
    const geoHtml = validiereSegmente(parseGeoSegmente(geoBlock, false))
    if (geoHtml.length > geo.length) geo = geoHtml
  }

  const opScore = scoreSegmente(operating, 'produkt')
  const geoScore = scoreSegmente(geo, 'geo')

  if (operating.length >= 2 && sindKlareProduktsegmente(operating)) {
    return { segmente: operating, art: 'produkt', quelle: 'xbrl_operating' }
  }

  const operatingIstProdukt = operating.length >= 2 && operating.some((s) => !istGeoName(s.name))

  if (operatingIstProdukt && operating.length >= 2 && opScore >= geoScore - 5) {
    return { segmente: operating, art: 'produkt', quelle: 'xbrl_operating' }
  }
  if (geo.length >= 2 && geoScore >= opScore) {
    return { segmente: geo, art: 'geo', quelle: 'xbrl_geo' }
  }
  if (operating.length >= 2) {
    const art = inferArt(operating)
    return { segmente: operating, art, quelle: 'xbrl_operating' }
  }
  if (geo.length >= 2) {
    return { segmente: geo, art: 'geo', quelle: 'xbrl_geo' }
  }

  return extrahiereHtmlHeuristik(html)
}

export function segmentHinweisFuerErgebnis(ergebnis: SegmentExtraktionErgebnis): string | null {
  if (ergebnis.segmente.length === 0) {
    return 'Keine Geo-/Produktsegmente automatisch erkannt (10-K prüfen).'
  }
  if (ergebnis.art === 'geo') return 'Geografische Umsatzverteilung (10-K).'
  if (ergebnis.art === 'produkt') return 'Produkt-/Geschäftssegmente (10-K).'
  return null
}

// ---------------------------------------------------------------------------
// Dual-Extraktion (Geo + Produkt parallel) & Mehrjahres-Historie
// ---------------------------------------------------------------------------

export type SecSegmentJahrEintrag = {
  jahr: number
  segmente: SecSegmentRoh[]
}

export type SecSegmentMehrjahresErgebnis = {
  art: 'produkt' | 'geo'
  jahre: SecSegmentJahrEintrag[]
  quelle: SegmentExtraktionErgebnis['quelle']
}

function extrahiereOperatingSegmente(html: string): SecSegmentRoh[] {
  let operatingBlock = extrahiereIxbrlTextBlock(html, XBRL_OPERATING_TAG)
  let spalten = validiereSegmente(parseSpaltenOrientierteSegmente(operatingBlock))
  let zeilen = validiereSegmente(dedupliziereSegmente(parseOperatingSegmente(operatingBlock)))
  let operating = spalten.length >= 2 ? spalten : zeilen

  if (operating.length < 2) {
    const fallbackBlock = extrahiereIxbrlTextBlock(html, XBRL_OPERATING_FALLBACK)
    if (fallbackBlock.length > 500) {
      const spaltenFb = validiereSegmente(parseSpaltenOrientierteSegmente(fallbackBlock))
      const zeilenFb = validiereSegmente(dedupliziereSegmente(parseOperatingSegmente(fallbackBlock)))
      const fbOp = spaltenFb.length >= 2 ? spaltenFb : zeilenFb
      if (fbOp.length > operating.length) {
        operating = fbOp
        operatingBlock = fallbackBlock
      }
    }
  }

  if (operating.length >= 2 && sindKlareProduktsegmente(operating)) return operating
  if (operating.length >= 2 && operating.some((s) => !istGeoName(s.name))) return operating
  return operating
}

function extrahiereGeoSegmenteListe(html: string): SecSegmentRoh[] {
  const geoBlock = extrahiereErstenGeoBlock(html)
  let geo = validiereSegmente(parseGeoSegmente(geoBlock, true))
  if (geo.length < 2 && geoBlock) {
    const geoHtml = validiereSegmente(parseGeoSegmente(geoBlock, false))
    if (geoHtml.length > geo.length) geo = geoHtml
  }
  if (geo.length < 2) {
    const operatingBlock = extrahiereIxbrlTextBlock(html, XBRL_OPERATING_TAG)
    const geoFromOp = validiereSegmente(parseGeoSegmente(operatingBlock, false))
    if (geoFromOp.length > geo.length) geo = geoFromOp
  }
  return geo
}

/** Geo- und Produktsegmente getrennt — nicht nur die „beste“ Variante. */
export function extrahiereBeideSegmentartenAus10kHtml(html: string): {
  produkt: SegmentExtraktionErgebnis
  geo: SegmentExtraktionErgebnis
} {
  let operating = extrahiereOperatingSegmente(html)
  let geoListe = extrahiereGeoSegmenteListe(html)

  if (operating.length < 2 || geoListe.length < 2) {
    const heur = extrahiereHtmlHeuristik(html)
    if (heur.segmente.length >= 2) {
      if (heur.art === 'geo' && geoListe.length < 2) geoListe = heur.segmente
      else if (heur.art === 'produkt' && operating.length < 2) operating = heur.segmente
      else if (geoListe.length < 2 && heur.segmente.every((s) => istGeoName(s.name))) geoListe = heur.segmente
      else if (operating.length < 2) operating = heur.segmente
    }
  }

  if (geoListe.length < 2 && operating.length >= 2 && operating.every((s) => istGeoName(s.name))) {
    geoListe = operating
    operating = []
  }

  const produkt: SegmentExtraktionErgebnis = {
    segmente: operating,
    art: operating.length >= 2 ? 'produkt' : null,
    quelle: operating.length >= 2 ? 'xbrl_operating' : null,
  }
  const geo: SegmentExtraktionErgebnis = {
    segmente: geoListe,
    art: geoListe.length >= 2 ? 'geo' : null,
    quelle: geoListe.length >= 2 ? 'xbrl_geo' : null,
  }
  return { produkt, geo }
}

function parseJahrAusZelle(z: string): number | null {
  const n = bereinigeLabel(z)
  const m4 = n.match(/^(20\d{2})$/)
  if (m4) return parseInt(m4[1]!, 10)
  const mLong = n.match(
    /(?:year ended|years ended|fiscal year|(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2})[^0-9]{0,40}(20\d{2})/i,
  )
  if (mLong) return parseInt(mLong[1]!, 10)
  return null
}

/**
 * Jahres-Spalten aus Header-Zeile.
 * Bei 10-Q oft „Three Months … 2026 2025 | Six Months … 2026 2025“ —
 * erste Nennung je Jahr behalten (= Three Months, nicht YTD Six/Nine).
 */
function jahresSpaltenAusZeile(zellen: string[]): { jahr: number; idx: number }[] {
  const out: { jahr: number; idx: number }[] = []
  const gesehen = new Set<number>()
  for (let i = 0; i < zellen.length; i++) {
    const jahr = parseJahrAusZelle(zellen[i] ?? '')
    if (jahr == null || jahr < 2010 || jahr > 2035) continue
    if (gesehen.has(jahr)) continue
    gesehen.add(jahr)
    out.push({ jahr, idx: i })
  }
  return out
}

function betragAnIndex(z: TabellenZeile, idx: number, skalaFaktor = 1): number | null {
  const zelle = z.zellen[idx]
  if (zelle != null) {
    const s = bereinigeLabel(zelle).replace(/[$,()]/g, '').trim()
    if (/^\d+(?:\.\d+)?$/.test(s)) {
      const n = Number(s)
      if (n > 0) return betragZuMio(n, skalaFaktor)
    }
  }
  if (z.betraege.length > 0) {
    const offset = Math.max(0, idx - 1)
    if (z.betraege[offset] != null) return betragZuMio(z.betraege[offset]!, skalaFaktor)
  }
  return null
}

export function anteileBerechnen(segmente: SecSegmentRoh[]): SecSegmentRoh[] {
  const summe = segmente.reduce((s, e) => s + (e.umsatzMio ?? 0), 0)
  if (summe <= 0) return segmente
  for (const s of segmente) {
    s.anteilPct = Math.round(((s.umsatzMio ?? 0) / summe) * 1000) / 10
  }
  return segmente
}

function scoreSegmentMenge(segmente: SecSegmentRoh[]): number {
  const clean = segmente.filter(
    (s) => !istPeriodenLabel(s.name) && istPlausiblerSegmentname(s.name) && (s.umsatzMio ?? 0) > 0,
  )
  if (clean.length < 2) return -1000
  let score = 0
  score -= segmente.filter((s) => istPeriodenLabel(s.name)).length * 100
  if (clean.length >= 2 && clean.length <= 8) score += 25
  if (clean.length > 12) score -= 40
  const summe = clean.reduce((s, x) => s + (x.umsatzMio ?? 0), 0)
  if (summe > 0) {
    const maxAnteil = Math.max(...clean.map((s) => (s.umsatzMio ?? 0) / summe))
    if (maxAnteil < 0.95) score += 10
  }
  return score
}

function mergeJahrEintraege(
  primaer: SecSegmentJahrEintrag[],
  sekundaer: SecSegmentJahrEintrag[],
): SecSegmentJahrEintrag[] {
  const map = new Map<number, Map<string, SecSegmentRoh>>()

  const add = (jahr: number, segmente: SecSegmentRoh[]) => {
    const clean = filterPeriodenSegmente(segmente).filter((s) => (s.umsatzMio ?? 0) > 0)
    if (clean.length < 2) return

    const existing = map.get(jahr)
    if (existing && existing.size > 0) {
      const existingArr = [...existing.values()]
      if (scoreSegmentMenge(clean) <= scoreSegmentMenge(existingArr)) return
      map.set(jahr, new Map())
    }

    let m = map.get(jahr)
    if (!m) {
      m = new Map()
      map.set(jahr, m)
    }
    for (const s of kanonisereSegmentNamen(clean)) {
      const key = s.name.toLowerCase()
      m.set(key, { ...s })
    }
  }

  for (const j of primaer) add(j.jahr, j.segmente)
  for (const j of sekundaer) add(j.jahr, j.segmente)

  return [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([jahr, segMap]) => ({ jahr, segmente: [...segMap.values()] }))
}

/** Spalten = Segmente, Zeilen = Jahre (UNH, viele Healthcare-/Finanz-Titel). */
function parseSpaltenOrientierteMehrjahresSegmente(
  fragment: string,
  validiere: (seg: SecSegmentRoh[]) => SecSegmentRoh[],
): SecSegmentJahrEintrag[] {
  if (!fragment || fragment.length < 200) return []
  const byJahr = new Map<number, SecSegmentRoh[]>()
  let pendingJahr: number | null = null

  const speichere = (jahr: number | null, roh: SecSegmentRoh[]) => {
    const val = validiere(roh)
    if (val.length < 2) return
    const j = jahr != null && jahr >= 2010 && jahr <= 2030 ? jahr : pendingJahr
    if (j == null || j < 2010) return
    byJahr.set(j, anteileBerechnen(val))
  }

  const skalaFaktor = erkenneTabellenSkala(fragment)
  const verarbeiteTeil = (teil: string) => {
    const zeilen = parseTabellenZeilen(teil)
    let spalten: { name: string; idx: number }[] = []

    for (const z of zeilen) {
      const sichtbar = nichtLeereZellen(z.zellen).map(bereinigeLabel)
      const label0 = sichtbar[0] ?? ''

      const pot = segmentSpaltenAusZeile(z.zellen)
      if (pot.length >= 2 && z.betraege.length < pot.length) {
        if (!sindAllesPeriodenLabels(pot.map((p) => p.name)) && pot.length >= spalten.length) {
          spalten = pot
        }
        continue
      }

      const sektionsJahr = jahrAusSektionsLabel(label0)
      if (sektionsJahr != null) {
        pendingJahr = sektionsJahr
        continue
      }

      if (pendingJahr == null) continue
      if (/unaffiliated|affiliated/i.test(label0)) continue

      if (spalten.length >= 2 && istSegmentUmsatzZeile(label0)) {
        const paare = betraegeZuSegmentSpalten(z, spalten)
        if (paare.length < 2) continue
        const roh = bereinigeSpaltenSegmente(
          paare.map(({ name, betrag }) => ({
            name,
            umsatzMio: betragZuMio(betrag, skalaFaktor),
            anteilPct: null,
          })),
        )
        speichere(pendingJahr, roh)
      }
    }
  }

  // Gesamter Block
  verarbeiteTeil(fragment)

  // Unter-Tabellen (UNH: mehrere Jahresblöcke in einem TextBlock)
  const teile = fragment.split(/(?=<table\b)/i)
  if (teile.length > 1) {
    for (const teil of teile) {
      if (teil.length < 300) continue
      verarbeiteTeil(teil)
    }
  }

  return [...byJahr.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([jahr, segmente]) => ({ jahr, segmente }))
}

/**
 * LIN & ähnliche: pro Jahr eigene Tabelle ("Year Ended December 31, 20XX"),
 * Spalten = Regionen, Zeilen = Produktlinien.
 */
function parseJahresSektionsMatrix(
  fragment: string,
  modus: 'geo' | 'produkt',
  validiere: (seg: SecSegmentRoh[]) => SecSegmentRoh[],
): SecSegmentJahrEintrag[] {
  if (!/Year Ended/i.test(fragment) || !/Americas/i.test(fragment)) return []

  const byJahr = new Map<number, Map<string, number>>()
  const teile = fragment.split(/(?=Year Ended)/gi)

  for (const teil of teile) {
    const jahrM = teil.match(/Year Ended[\s\S]{0,200}?(20\d{2})/i)
    if (!jahrM) continue
    const jahr = parseInt(jahrM[1]!, 10)
    if (jahr < 2010 || jahr > 2030) continue

    const zeilen = parseTabellenZeilen(teil)
    let geoSpalten: { name: string; idx: number }[] = []

    for (const z of zeilen) {
      const sichtbar = nichtLeereZellen(z.zellen).map(bereinigeLabel)
      if (sichtbar.length < 2) continue

      const geoInZeile = sichtbar
        .map((c, idx) => ({ name: c, idx }))
        .filter(({ name }) => istGeoName(name) && !/^total$/i.test(name))
      if (geoInZeile.length >= 2) {
        geoSpalten = geoInZeile
        continue
      }

      const label0 = sichtbar[0] ?? ''
      if (!label0 || /^sales$/i.test(label0) || SKIP_LABELS.test(label0) || istIncomeStatementZeile(label0)) {
        continue
      }
      if (/^total\s*%?$/i.test(label0) || /^%$/i.test(label0)) continue
      if (!/[a-zA-Z]{3,}/.test(label0)) continue

      if (modus === 'geo' && geoSpalten.length >= 2) {
        if (!byJahr.has(jahr)) byJahr.set(jahr, new Map())
        const map = byJahr.get(jahr)!
        for (const { name, idx } of geoSpalten) {
          const mio = betragAnSpaltenIdx(z, idx, 500)
          if (mio == null || mio < 5) continue
          map.set(name, (map.get(name) ?? 0) + mio)
        }
        continue
      }

      if (modus === 'produkt') {
        const totalIdx = sichtbar.findIndex((c) => /^total$/i.test(c))
        let totalMio = totalIdx >= 0 ? betragAnSpaltenIdx(z, totalIdx, 500) : null
        if (totalMio == null) {
          const gross = grossWerteAusZeile(z, 500)
          if (gross.length >= 1) totalMio = betragZuMio(gross[gross.length - 1]!)
        }
        if (totalMio == null || totalMio < 5) continue
        if (!byJahr.has(jahr)) byJahr.set(jahr, new Map())
        byJahr.get(jahr)!.set(label0, totalMio)
      }
    }
  }

  const jahre: SecSegmentJahrEintrag[] = []
  for (const [jahr, map] of [...byJahr.entries()].sort((a, b) => a[0] - b[0])) {
    const roh: SecSegmentRoh[] = [...map.entries()].map(([name, umsatzMio]) => ({
      name,
      umsatzMio,
      anteilPct: null,
    }))
    const val = validiere(roh)
    if (val.length >= 2) jahre.push({ jahr, segmente: anteileBerechnen(val) })
  }
  return jahre
}

/** Mehrjahres-Tabelle: Zeilen = Segmente, Spalten = Geschäftsjahre. */
export function parseMehrjahresSegmente(
  fragment: string,
  art: 'produkt' | 'geo',
  metrik: 'umsatz' | 'assets' = 'umsatz',
): SecSegmentJahrEintrag[] {
  return parseMehrjahresSegmenteIntern(fragment, art, metrik, validiereSegmente)
}

/** Detail-Aufschlüsselung (Disaggregation, Sub-Produkte) — lockere Validierung. */
export function parseMehrjahresSegmenteDetail(
  fragment: string,
  art: 'produkt' | 'geo',
  metrik: 'umsatz' | 'assets' = 'umsatz',
): SecSegmentJahrEintrag[] {
  return parseMehrjahresSegmenteIntern(fragment, art, metrik, validiereSegmenteDetail)
}

function parseMehrjahresSegmenteIntern(
  fragment: string,
  art: 'produkt' | 'geo',
  metrik: 'umsatz' | 'assets',
  validiere: (seg: SecSegmentRoh[]) => SecSegmentRoh[],
): SecSegmentJahrEintrag[] {
  const jahreRowOrientiert = parseMehrjahresSegmenteInternRowOnly(fragment, art, metrik, validiere)
  const jahreSpaltenOrientiert = parseSpaltenOrientierteMehrjahresSegmente(fragment, validiere)
  let merged = mergeJahrEintraege(jahreRowOrientiert, jahreSpaltenOrientiert)
  if (merged.length < 2 && /Year Ended/i.test(fragment) && /Americas/i.test(fragment)) {
    const matrixModus = art === 'geo' ? 'geo' : 'produkt'
    const matrix = parseJahresSektionsMatrix(fragment, matrixModus, validiere)
    merged = mergeJahrEintraege(merged, matrix)
    if (merged.length < 2 && matrixModus === 'produkt') {
      const geoMatrix = parseJahresSektionsMatrix(fragment, 'geo', validiere)
      merged = mergeJahrEintraege(merged, geoMatrix)
    }
  }
  return merged
}

function parseMehrjahresSegmenteInternRowOnly(
  fragment: string,
  art: 'produkt' | 'geo',
  metrik: 'umsatz' | 'assets',
  validiere: (seg: SecSegmentRoh[]) => SecSegmentRoh[],
): SecSegmentJahrEintrag[] {
  if (!fragment || fragment.length < 200) return []
  const skalaFaktor = erkenneTabellenSkala(fragment)
  const zeilen = parseTabellenZeilen(fragment)
  const geoModus = art === 'geo'
  const ausXbrlGeo = /GeographicalAreas|geographic/i.test(fragment.slice(0, 2000))

  let headerIdx = -1
  let jahrSpalten: { jahr: number; idx: number }[] = []

  for (let i = 0; i < Math.min(zeilen.length, 30); i++) {
    const spalten = jahresSpaltenAusZeile(zeilen[i]!.zellen)
    if (spalten.length >= 2) {
      headerIdx = i
      jahrSpalten = spalten
      break
    }
  }

  if (headerIdx < 0 || jahrSpalten.length < 2) return []
  const subspalten = erkenneSubspaltenLayout(zeilen, headerIdx, jahrSpalten.length)
  // Multi-Subspalten-Tabelle ohne Cons/Total-Spalte nicht blind quer über Segmente lesen
  if (subspalten && subspalten.consOffset == null) return []

  const byJahr = new Map<number, Map<string, number>>()
  for (const { jahr } of jahrSpalten) byJahr.set(jahr, new Map())

  let inRevenueSection = metrik === 'assets' ? false : geoModus || !/LongLivedAssetsByGeographical/i.test(fragment)
  if (metrik === 'assets') inRevenueSection = false
  let aktivesSegment: string | null = null
  const minBetragMio = skalaFaktor < 0.01 ? 0.2 : 5
  const startRow = subspalten ? headerIdx + 2 : headerIdx + 1

  for (let i = startRow; i < zeilen.length; i++) {
    const z = zeilen[i]!
    const sichtbar = nichtLeereZellen(z.zellen)
    const label0 = bereinigeLabel(sichtbar[0] ?? '')
    const labelJoin = sichtbar.join(' ').toLowerCase()

    if (/long[- ]lived assets|property and equipment/i.test(labelJoin)) {
      inRevenueSection = metrik !== 'assets'
      if (metrik === 'assets') inRevenueSection = true
      aktivesSegment = null
      if (/total assets/i.test(labelJoin) && metrik === 'assets') continue
      continue
    }
    if (/total assets/i.test(labelJoin) && metrik === 'assets') {
      aktivesSegment = null
      continue
    }
    // GOOGL: Sektion „Operating income (loss):“ (ohne Beträge) — danach keine Umsatz-Zeilen mehr.
    // MSFT: „Operating income“ ist Unterzeile pro Segment → nicht abbrechen.
    if (metrik === 'umsatz' && istOperatingIncomeZeile(label0)) {
      const slots = wertSlotsAusDatenzeile(z)
      if (slots.length === 0) break
      aktivesSegment = null
      continue
    }
    // Ende der Umsatzsektion (Total revenues nach >=2 gesammelten Segmenten, Expenses, Segment cost…)
    if (metrik === 'umsatz' && istUmsatzSektionEnde(label0)) {
      break
    }
    if (
      metrik === 'umsatz' &&
      /^total\s+(?:revenues?|net sales|segment revenues?)$/i.test(label0) &&
      [...byJahr.values()].some((m) => m.size >= 2)
    ) {
      break
    }
    if (
      (/^revenues?:?$/i.test(label0) ||
        /^net revenues?:?$/i.test(label0) ||
        /net revenue|revenue[s]? by|revenues? by/i.test(labelJoin)) &&
      !/cost of revenue/i.test(labelJoin)
    ) {
      inRevenueSection = true
      if (/^(net\s+)?revenues?:?$/i.test(label0)) continue
    }
    if (!inRevenueSection && geoModus && metrik === 'umsatz') continue
    if (metrik === 'assets' && !/asset|property|equipment|long[- ]lived/i.test(labelJoin) && !istGeoName(label0)) {
      if (!inRevenueSection) continue
    }

    if (!label0 || GEO_SKIP.test(label0)) continue

    // MSFT-Stil: Segment-Kopfzeile, Revenue in Folgezeile
    if (
      /^revenues?$/i.test(label0) &&
      aktivesSegment &&
      inRevenueSection &&
      !istIncomeStatementZeile(aktivesSegment)
    ) {
      jahrSpalten.forEach(({ jahr }, yearIdx) => {
        const mio = betragAnJahrIndex(z, jahrSpalten, yearIdx, metrik, skalaFaktor, subspalten)
        if (mio == null || mio < minBetragMio) return
        byJahr.get(jahr)!.set(aktivesSegment!, mio)
      })
      aktivesSegment = null
      continue
    }

    if (istIncomeStatementZeile(label0)) continue
    if (/^total\b/i.test(label0) && !istGeoName(label0)) continue
    if (!istSegmentLabel(label0, geoModus, ausXbrlGeo)) continue
    if (FINANCIAL_LINE_ITEM.test(label0) || AUFWAND_ZEILE.test(label0)) continue

    const hatBetragInZeile = jahrSpalten.some((_, yearIdx) => {
      const mio = betragAnJahrIndex(z, jahrSpalten, yearIdx, metrik, skalaFaktor, subspalten)
      return mio != null && mio >= minBetragMio
    })

    if (!hatBetragInZeile) {
      const hatRevenueChild = zeilen.slice(i + 1, i + 6).some((nz) =>
        /^revenues?$/i.test(bereinigeLabel(nichtLeereZellen(nz.zellen)[0] ?? '')),
      )
      if (hatRevenueChild) {
        aktivesSegment = label0
        continue
      }
    }

    // Nur positive Umsatz-Beträge (OI-Verluste nicht als Umsatz)
    jahrSpalten.forEach(({ jahr }, yearIdx) => {
      const mio = betragAnJahrIndex(z, jahrSpalten, yearIdx, metrik, skalaFaktor, subspalten)
      if (mio == null || mio < minBetragMio) return
      byJahr.get(jahr)!.set(label0, mio)
    })
    aktivesSegment = null
  }

  const jahre: SecSegmentJahrEintrag[] = []
  for (const [jahr, map] of [...byJahr.entries()].sort((a, b) => a[0] - b[0])) {
    const roh: SecSegmentRoh[] = [...map.entries()].map(([name, umsatzMio]) => ({
      name,
      umsatzMio,
      anteilPct: null,
    }))
    const val = validiere(roh)
    if (val.length >= 2) {
      jahre.push({ jahr, segmente: anteileBerechnen(val) })
    }
  }

  return jahre
}

function mehrjahresAusBloecke(html: string): {
  produkt: SecSegmentJahrEintrag[]
  geo: SecSegmentJahrEintrag[]
} {
  const operatingBlock = extrahiereIxbrlTextBlock(html, XBRL_OPERATING_TAG)
  const fallbackBlock = extrahiereIxbrlTextBlock(html, XBRL_OPERATING_FALLBACK)
  const geoBlock = extrahiereErstenGeoBlock(html)
  const geoKombiBlock = extrahiereIxbrlTextBlock(
    html,
    'ScheduleOfRevenuesFromExternalCustomersAndLongLivedAssetsByGeographicalAreasTableTextBlock',
  )
  let disaggBlock = extrahiereIxbrlTextBlock(html, 'DisaggregationOfRevenueTableTextBlock')
  if (disaggBlock.length < 200) {
    const alt = extrahiereIxbrlTextBlock(html, 'DisaggregatedRevenueTableTextBlock')
    if (alt.length > disaggBlock.length) disaggBlock = alt
  }

  let produkt = parseMehrjahresSegmente(operatingBlock, 'produkt')
  if (produkt.length < 2 && fallbackBlock.length > 500) {
    const fb = parseMehrjahresSegmente(fallbackBlock, 'produkt')
    if (fb.length > produkt.length) produkt = fb
  }
  if (produkt.length < 2 && disaggBlock.length > 200) {
    const det = parseMehrjahresSegmenteDetail(disaggBlock, 'produkt')
    const prodOnly = det
      .map((j) => ({
        jahr: j.jahr,
        segmente: anteileBerechnen(j.segmente.filter((s) => segmentGehoertZuProdukt(s.name))),
      }))
      .filter((j) => j.segmente.length >= 2)
    if (prodOnly.length > produkt.length) produkt = prodOnly
  }

  let geo = parseMehrjahresSegmente(geoBlock, 'geo')
  if (geo.length < 2 && geoKombiBlock.length > 200) {
    const gk = parseMehrjahresSegmente(geoKombiBlock, 'geo')
    if (gk.length > geo.length) geo = gk
  }
  if (geo.length < 2 && disaggBlock.length > 200) {
    const det = parseMehrjahresSegmenteDetail(disaggBlock, 'geo')
    const geoOnly = det
      .map((j) => ({
        jahr: j.jahr,
        segmente: anteileBerechnen(j.segmente.filter((s) => segmentGehoertZuGeo(s.name))),
      }))
      .filter((j) => j.segmente.length >= 2)
    if (geoOnly.length > geo.length) geo = geoOnly
  }
  if (geo.length < 2) {
    const geoOp = parseMehrjahresSegmente(operatingBlock, 'geo')
      .map((j) => ({
        jahr: j.jahr,
        segmente: anteileBerechnen(j.segmente.filter((s) => segmentGehoertZuGeo(s.name))),
      }))
      .filter((j) => j.segmente.length >= 2)
    if (geoOp.length > geo.length) geo = geoOp
  }
  if (geo.length < 2 && fallbackBlock.length > 500) {
    const geoFb = parseMehrjahresSegmente(fallbackBlock, 'geo')
      .map((j) => ({
        jahr: j.jahr,
        segmente: anteileBerechnen(j.segmente.filter((s) => segmentGehoertZuGeo(s.name))),
      }))
      .filter((j) => j.segmente.length >= 2)
    if (geoFb.length > geo.length) geo = geoFb
  }

  return { produkt, geo }
}

/** Disaggregation-Tabelle in Produkt- vs. Geo-Zeilen splitten (MA, V …). */
export function teileUmsatzDetailInProduktUndGeo(jahre: SecSegmentJahrEintrag[]): {
  produkt: SecSegmentJahrEintrag[]
  geo: SecSegmentJahrEintrag[]
} {
  const produkt: SecSegmentJahrEintrag[] = []
  const geo: SecSegmentJahrEintrag[] = []
  for (const j of jahre) {
    const geoSeg = j.segmente.filter((s) => segmentGehoertZuGeo(s.name))
    const prodSeg = j.segmente.filter((s) => segmentGehoertZuProdukt(s.name))
    if (geoSeg.length >= 2) geo.push({ jahr: j.jahr, segmente: anteileBerechnen(geoSeg) })
    if (prodSeg.length >= 2) produkt.push({ jahr: j.jahr, segmente: anteileBerechnen(prodSeg) })
  }
  return { produkt, geo }
}

/** Mehrjahres-Segmenthistorie aus einem 10-K (typ. 3 Spalten). */
export function extrahiereSegmentHistorieAus10kHtml(html: string): {
  produkt: SecSegmentMehrjahresErgebnis | null
  geo: SecSegmentMehrjahresErgebnis | null
} {
  const { produkt, geo } = mehrjahresAusBloecke(html)
  return {
    produkt:
      produkt.length >= 2
        ? { art: 'produkt', jahre: produkt, quelle: 'xbrl_operating' }
        : null,
    geo: geo.length >= 2 ? { art: 'geo', jahre: geo, quelle: 'xbrl_geo' } : null,
  }
}

/** Einzeljahr-Segmente für ältere 10-K-Filings. */
export function extrahiereSegmenteFuerJahr(
  html: string,
  zielJahr: number,
): { produkt: SecSegmentRoh[]; geo: SecSegmentRoh[] } {
  const { produkt: pHist, geo: gHist } = mehrjahresAusBloecke(html)
  const pJahr = pHist.find((j) => j.jahr === zielJahr)
  const gJahr = gHist.find((j) => j.jahr === zielJahr)
  if (pJahr || gJahr) {
    return {
      produkt: kanonisereSegmentNamen(pJahr?.segmente ?? []),
      geo: kanonisereSegmentNamen(gJahr?.segmente ?? []),
    }
  }

  // Kein Fallback auf „aktuelles“ Segment — verhindert falsche Jahreszuordnung
  return { produkt: [], geo: [] }
}
