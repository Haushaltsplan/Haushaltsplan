/**
 * Umsatz nach iXBRL-Dimensionen (ProductOrServiceAxis, StatementGeographicalAxis).
 * Fallback wenn keine TableTextBlocks (ODFL, UNP, KNSL …).
 */

import {
  anteileBerechnen,
  type SecSegmentJahrEintrag,
  type SecSegmentRoh,
} from '@/lib/portfolio-analyse/sec-edgar-segment-extraktion'
import { merkeBesserenUmsatz } from '@/lib/portfolio-analyse/sec-umsatz-netto'

type Ctx = {
  dims: Record<string, string>
  endYear?: number
  startDate?: string
  endDate?: string
  days: number | null
  isAnnual: boolean
  isQuarter: boolean
}

const REVENUE_TAGS =
  /^(RevenueFromContractWithCustomer(?:Excluding|Including)AssessedTax|Revenues|SalesRevenueNet|SalesRevenueServicesNet|Revenue|PremiumsWrittenGross)$/i

const OPERATING_INCOME_TAGS =
  /^(OperatingIncomeLoss|SegmentOperatingIncomeLoss|SegmentOperatingProfitLoss|SegmentOperatingIncome|SegmentProfitLoss|OperatingProfitLoss|IncomeLossFromOperations|AdjustedOperatingIncome|SegmentAdjustedOperatingIncome|SegmentIncomeLoss|IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest|IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments|EarningsBeforeInterestAndTaxes|IncomeLossFromContinuingOperationsBeforeIncomeTaxesDomestic|SegmentAdjustedEBITDA|SegmentEBITDA)$/i

const CUSTOM_SEGMENT_OI_RE =
  /Segment.*(?:OperatingIncome|OperatingProfit|ProfitLoss|OperatingEarnings)/i

const CUSTOM_SEGMENT_OI_EXCLUDE_RE =
  /(?:Margin|Percent|Percentage|Ratio|Asset|Expense|Revenue|Cost|Depreciation|Amortization|CapitalExpenditure|Capex|Tax|Share|PerShare)/i

const GROSS_PROFIT_TAGS = /^GrossProfit$/i

function isOperatingIncomeTag(tag: string): boolean {
  if (OPERATING_INCOME_TAGS.test(tag)) return true
  if (CUSTOM_SEGMENT_OI_RE.test(tag) && !CUSTOM_SEGMENT_OI_EXCLUDE_RE.test(tag)) return true
  return false
}

function operatingIncomeTagPrio(tag: string): number {
  const t = tag.toLowerCase()
  if (
    t === 'operatingincomeloss' ||
    t === 'segmentoperatingincomeloss' ||
    t === 'segmentoperatingprofitloss' ||
    t === 'segmentoperatingincome' ||
    t === 'segmentprofitloss' ||
    t === 'operatingprofitloss' ||
    t === 'incomelossfromoperations'
  ) {
    return 6
  }
  if (CUSTOM_SEGMENT_OI_RE.test(tag) && !CUSTOM_SEGMENT_OI_EXCLUDE_RE.test(tag)) {
    return 5
  }
  if (
    t === 'adjustedoperatingincome' ||
    t === 'segmentadjustedoperatingincome' ||
    t === 'segmentincomeloss'
  ) {
    return 4
  }
  if (
    t === 'incomelossfromcontinuingoperationsbeforeincometaxesextraordinaryitemsnoncontrollinginterest' ||
    t === 'incomelossfromcontinuingoperationsbeforeincometaxesminorityinterestandincomelossfromequitymethodinvestments' ||
    t === 'earningsbeforeinterestandtaxes'
  ) {
    return 3
  }
  if (
    t === 'incomelossfromcontinuingoperationsbeforeincometaxesdomestic' ||
    t === 'segmentadjustedebitda' ||
    t === 'segmentebitda'
  ) {
    return 2
  }
  return 0
}

const PCT_TAGS = /^PercentageOfRevenue/i

const MEMBER_LABELS: Record<string, string> = {
  US: 'United States',
  MX: 'Mexico',
  NonUs: 'Non-U.S.',
  Bulk: 'Bulk',
  Industrial: 'Industrial',
  Premium: 'Premium',
  LTLServiceRevenue: 'LTL services',
  OtherServiceRevenue: 'Other services',
  EasementandSundry: 'Easements and sundry',
  OilAndGasRoyalties: 'Oil and gas royalties',
  WaterSalesAndRoyalties: 'Water sales and royalties',
  ProducedWaterRoyalties: 'Produced water royalties',
  LandSales: 'Land sales',
}

const SKIP_MEMBERS =
  /^(ReportableSegment|CargoAndFreight|ProductAndServiceOther|Consolidated|Elimination|IntersegmentElimination|Corporate|CorporateAndEliminations|AllOther|ReconcilingItems|Parent|Total)$/i

function memberLabel(raw: string): string {
  const key = raw
    .replace(/^[^:]+:/, '')
    .replace(/SegmentMember$/i, '')
    .replace(/Member$/i, '')
  if (MEMBER_LABELS[key]) return MEMBER_LABELS[key]!
  return key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([a-z])and\s/g, '$1 and ')
    .replace(/InsuranceProductLine$/i, '')
    .replace(/ProductLine$/i, '')
    .trim()
}

function parseContexts(html: string): Map<string, Ctx> {
  const out = new Map<string, Ctx>()
  for (const m of html.matchAll(/<xbrli:context id="([^"]+)"[^>]*>([\s\S]*?)<\/xbrli:context>/gi)) {
    const dims: Record<string, string> = {}
    for (const em of m[2].matchAll(/dimension="([^"]+)"[^>]*>([^<]+)</gi)) {
      const axis = em[1]!.split(':').pop()!
      dims[axis] = em[2]!.replace(/^[^:]+:/, '')
    }
    const startFull = m[2].match(/<xbrli:startDate>(\d{4}-\d{2}-\d{2})/)?.[1]
    const endFull = m[2].match(/<xbrli:endDate>(\d{4}-\d{2}-\d{2})/)?.[1]
    const instantFull = m[2].match(/<xbrli:instant>(\d{4}-\d{2}-\d{2})/)?.[1]
    const days =
      startFull && endFull ? (Date.parse(endFull) - Date.parse(startFull)) / 86_400_000 : null
    const isAnnual = days != null && days >= 330 && days <= 400
    const isQuarter = days != null && days >= 75 && days <= 105
    const endYearStr = (endFull ?? instantFull ?? '').slice(0, 4)
    const y = parseInt(endYearStr || '0', 10)
    out.set(m[1]!, {
      dims,
      endYear: y > 2000 ? y : undefined,
      startDate: startFull,
      endDate: endFull,
      days,
      isAnnual,
      isQuarter,
    })
  }
  return out
}

function scaledVal(attrs: string, raw: string): number {
  const scale = parseInt(attrs.match(/scale="(-?\d+)"/)?.[1] ?? '0', 10)
  const signAttrNeg = /\bsign\s*=\s*["']-["']/i.test(attrs)
  const cleaned = raw.replace(/<[^>]+>/g, '').replace(/&nbsp;/gi, ' ').trim()
  const parenNeg = /^\s*\([^)]+\)\s*$/.test(cleaned)
  const numStr = cleaned.replace(/[$,()\s]/g, '').replace(/[−–—]/g, '-')
  const n = parseFloat(numStr)
  if (!Number.isFinite(n)) return NaN
  const signed = signAttrNeg || parenNeg ? -Math.abs(n) : n
  return signed * 10 ** scale
}

type Fact = { tag: string; val: number; geo?: string; prod?: string; bizSeg?: string; year: number }

function parseFacts(html: string, contexts: Map<string, Ctx>): Fact[] {
  const facts: Fact[] = []
  for (const m of html.matchAll(
    /<ix:nonFraction([^>]*)contextRef="([^"]+)"([^>]*)name="([^"]+)"([^>]*)>([\s\S]*?)<\/ix:nonFraction>/gi,
  )) {
    const attrs = m[1] + m[3] + m[5]
    if (/xsi:nil="true"/i.test(attrs)) continue
    const ctx = contexts.get(m[2]!)
    if (!ctx?.endYear) continue
    const tag = m[4]!.replace(/^[^:]+:/, '')
    const isRev = REVENUE_TAGS.test(tag)
    const isPct = PCT_TAGS.test(tag)
    if (!isRev && !isPct) continue
    // Umsatz-Facts nur aus echten Jahreskontexten (330–400 Tage), keine 90d/180d/270d-Zwischenwerte
    if (isRev && !ctx.isAnnual) continue
    const val = scaledVal(attrs, m[6]!)
    if (!Number.isFinite(val) || val <= 0) continue

    const dimEntries = Object.entries(ctx.dims)
    if (dimEntries.length === 0) {
      if (isRev) facts.push({ tag, val, year: ctx.endYear })
      continue
    }

    const geo = dimEntries.find(([k]) => /Geographical|Geographic|Country/i.test(k))
    const prod = dimEntries.find(([k]) => /Product|Service|Commodity|LineOfBusiness/i.test(k))
    const biz = dimEntries.find(([k]) => /StatementBusinessSegmentsAxis/i.test(k))
    const cons = dimEntries.find(([k]) => /ConsolidationItemsAxis/i.test(k))

    // Keine Cross-Axis-Zellen (z. B. Product × Segment): sonst überschreibt die Teilzelle den Konzernwert!
    if (dimEntries.length === 1) {
      if (geo) {
        facts.push({ tag, val, geo: geo[1], year: ctx.endYear })
      } else if (prod) {
        facts.push({ tag, val, prod: prod[1], year: ctx.endYear })
      } else if (biz) {
        facts.push({ tag, val, bizSeg: biz[1], year: ctx.endYear })
      }
      continue
    }

    if (
      dimEntries.length === 2 &&
      biz &&
      cons &&
      /OperatingSegmentsMember/i.test(cons[1]) &&
      isRev
    ) {
      facts.push({ tag, val, bizSeg: biz[1], year: ctx.endYear })
    }
  }
  return facts
}

function mio(usd: number): number {
  return Math.round((usd / 1_000_000) * 10) / 10
}

type UmsatzTreffer = { val: number; tag: string }

function valMap(m: Map<number, UmsatzTreffer>): Map<number, number> {
  return new Map([...m].map(([k, v]) => [k, v.val]))
}

function besteProduktFacts(facts: Fact[]): Map<string, Map<number, number>> {
  const byMember = new Map<string, Map<number, UmsatzTreffer>>()
  for (const f of facts) {
    if (!f.prod) continue
    const label = memberLabel(f.prod)
    if (SKIP_MEMBERS.test(label.replace(/\s/g, ''))) continue
    if (/Accessorial|OtherSubsidiary|OtherMiscellaneous/i.test(f.prod)) continue
    let ym = byMember.get(label)
    if (!ym) {
      ym = new Map()
      byMember.set(label, ym)
    }
    ym.set(f.year, merkeBesserenUmsatz(ym.get(f.year), { val: f.val, tag: f.tag }))
  }

  // Fallback auf StatementBusinessSegmentsAxis, wenn keine ProductOrServiceAxis-Daten vorhanden
  if (byMember.size < 2) {
    const byBiz = new Map<string, Map<number, UmsatzTreffer>>()
    for (const f of facts) {
      if (!f.bizSeg) continue
      const label = memberLabel(f.bizSeg)
      if (SKIP_MEMBERS.test(label.replace(/\s/g, ''))) continue
      if (/Elimination|Corporate|Reconciling|Unallocated/i.test(f.bizSeg)) continue
      let ym = byBiz.get(label)
      if (!ym) {
        ym = new Map()
        byBiz.set(label, ym)
      }
      ym.set(f.year, merkeBesserenUmsatz(ym.get(f.year), { val: f.val, tag: f.tag }))
    }
    if (byBiz.size >= 2) {
      const out = new Map<string, Map<number, number>>()
      for (const [k, ym] of byBiz) out.set(k, valMap(ym))
      return out
    }
  }

  const commodity = ['Bulk', 'Industrial', 'Premium'].filter((n) => byMember.has(n))
  const quelle = commodity.length >= 2
    ? new Map(commodity.map((n) => [n, byMember.get(n)!] as const))
    : byMember
  const out = new Map<string, Map<number, number>>()
  for (const [k, ym] of quelle) out.set(k, valMap(ym))
  return out
}

function jahreAusMap(byMember: Map<string, Map<number, number>>, minSeg = 2): SecSegmentJahrEintrag[] {
  const jahreSet = new Set<number>()
  for (const ym of byMember.values()) {
    for (const y of ym.keys()) jahreSet.add(y)
  }
  const jahre: SecSegmentJahrEintrag[] = []
  for (const jahr of [...jahreSet].sort()) {
    const segmente: SecSegmentRoh[] = []
    for (const [name, ym] of byMember) {
      const v = ym.get(jahr)
      if (v != null && v > 0) segmente.push({ name, umsatzMio: mio(v), anteilPct: null })
    }
    const val = segmente.filter((s) => (s.umsatzMio ?? 0) >= 0.2)
    if (val.length >= minSeg) {
      jahre.push({ jahr, segmente: anteileBerechnen(val) })
    }
  }
  return jahre
}

function baueGeoAusDollar(facts: Fact[], totals: Map<number, number>): SecSegmentJahrEintrag[] {
  const geoByMember = new Map<string, Map<number, UmsatzTreffer>>()
  for (const f of facts) {
    if (!f.geo || PCT_TAGS.test(f.tag)) continue
    const label = memberLabel(f.geo)
    let ym = geoByMember.get(label)
    if (!ym) {
      ym = new Map()
      geoByMember.set(label, ym)
    }
    ym.set(f.year, merkeBesserenUmsatz(ym.get(f.year), { val: f.val, tag: f.tag }))
  }

  const geoVals = new Map<string, Map<number, number>>()
  for (const [k, ym] of geoByMember) geoVals.set(k, valMap(ym))

  const jahreSet = new Set<number>([...totals.keys()])
  for (const ym of geoVals.values()) {
    for (const y of ym.keys()) jahreSet.add(y)
  }

  const jahre: SecSegmentJahrEintrag[] = []
  for (const jahr of [...jahreSet].sort()) {
    const segmente: SecSegmentRoh[] = []
    const total = totals.get(jahr) ?? 0

    for (const [name, ym] of geoVals) {
      const v = ym.get(jahr)
      if (v != null && v > 0) segmente.push({ name, umsatzMio: mio(v), anteilPct: null })
    }

    if (total > 0 && geoVals.size >= 1 && segmente.length < 2) {
      const abroad = [...geoVals.values()].reduce((s, ym) => s + (ym.get(jahr) ?? 0), 0)
      const us = total - abroad
      if (us > 0 && abroad > 0) {
        segmente.length = 0
        segmente.push({ name: 'United States', umsatzMio: mio(us), anteilPct: null })
        for (const [name, ym] of geoVals) {
          const v = ym.get(jahr)
          if (v != null) segmente.push({ name, umsatzMio: mio(v), anteilPct: null })
        }
      }
    }

    const pctFacts = facts.filter((f) => f.geo && PCT_TAGS.test(f.tag) && f.year === jahr)
    if (pctFacts.length >= 2 && total > 0) {
      segmente.length = 0
      for (const pf of pctFacts) {
        const pct = pf.val > 1 ? pf.val / 100 : pf.val
        segmente.push({
          name: memberLabel(pf.geo!),
          umsatzMio: mio(total * pct),
          anteilPct: null,
        })
      }
    }

    const val = segmente.filter((s) => (s.umsatzMio ?? 0) >= 1)
    if (val.length >= 2) jahre.push({ jahr, segmente: anteileBerechnen(val) })
  }
  return jahre
}

function ergaenzeGeoAusProzent(
  html: string,
  totals: Map<number, number>,
  geo: SecSegmentJahrEintrag[],
): SecSegmentJahrEintrag[] {
  if (geo.length >= 2) return geo

  let usPct: number | null = null
  let intlPct: number | null = null

  if (geo.length === 1) {
    const j = geo[0]!
    const sum = j.segmente.reduce((s, x) => s + (x.umsatzMio ?? 0), 0)
    const us = j.segmente.find((s) => /united states|^us$/i.test(s.name))
    const intl = j.segmente.find((s) => /non-u\.?s|international|foreign/i.test(s.name))
    if (us && sum > 0) {
      usPct = (us.umsatzMio ?? 0) / sum
      intlPct = intl ? (intl.umsatzMio ?? 0) / sum : 1 - usPct
    }
  }

  if (usPct == null) {
    const text = html.replace(/<[^>]+>/g, ' ')
    const m1 = text.match(
      /(\d{1,3}(?:\.\d+)?)\s*%\s+of\s+our\s+revenue[^.]{0,100}united\s+states/i,
    )
    if (m1) usPct = parseFloat(m1[1]!) / 100
    const m2 = text.match(/less\s+than\s+(\d{1,2})\s*%\s+[^.]{0,40}international/i)
    if (m2) intlPct = parseFloat(m2[1]!) / 100
    if (usPct != null && intlPct == null) intlPct = 1 - usPct
  }

  if (usPct == null || intlPct == null || totals.size < 2) return geo

  const jahre: SecSegmentJahrEintrag[] = []
  for (const [jahr, totalUsd] of [...totals.entries()].sort((a, b) => a[0] - b[0])) {
    const totalMio = mio(totalUsd)
    jahre.push({
      jahr,
      segmente: anteileBerechnen([
        { name: 'United States', umsatzMio: Math.round(totalMio * usPct * 10) / 10, anteilPct: null },
        { name: 'Non-U.S.', umsatzMio: Math.round(totalMio * intlPct * 10) / 10, anteilPct: null },
      ]),
    })
  }
  return jahre.length >= 2 ? jahre : geo
}

export function extrahiereUmsatzAusIxbrlDimensionen(html: string): {
  produkt: SecSegmentJahrEintrag[]
  geo: SecSegmentJahrEintrag[]
} {
  if (html.length < 5_000) return { produkt: [], geo: [] }

  const contexts = parseContexts(html)
  const facts = parseFacts(html, contexts)

  const totalsRoh = new Map<number, UmsatzTreffer>()
  for (const f of facts) {
    if (!f.geo && !f.prod && !f.bizSeg && REVENUE_TAGS.test(f.tag)) {
      totalsRoh.set(f.year, merkeBesserenUmsatz(totalsRoh.get(f.year), { val: f.val, tag: f.tag }))
    }
  }
  for (const f of facts) {
    if (f.prod && /ReportableSegment/i.test(f.prod) && REVENUE_TAGS.test(f.tag)) {
      totalsRoh.set(f.year, merkeBesserenUmsatz(totalsRoh.get(f.year), { val: f.val, tag: f.tag }))
    }
  }
  const totals = valMap(totalsRoh)
  const prodMap = besteProduktFacts(facts)
  for (const ym of prodMap.values()) {
    for (const [year, v] of ym) {
      if (v <= 0 || totals.has(year)) continue
      let summe = 0
      for (const m of prodMap.values()) summe += m.get(year) ?? 0
      if (summe > 0) totals.set(year, summe)
    }
  }

  const produkt = jahreAusMap(prodMap)
  let geo = baueGeoAusDollar(facts, totals)
  geo = ergaenzeGeoAusProzent(html, totals, geo)

  return { produkt, geo }
}

export type IxbrlSegmentProfitabilitaetPeriode = {
  endDate: string
  segmente: {
    name: string
    umsatzMio: number | null
    operatingIncomeMio: number | null
    margePct: number | null
    grossProfitMio?: number | null
    grossMarginPct?: number | null
    ebene?: 'segment' | 'sublinie'
  }[]
}

const SKIP_BIZ_SEGMENT_RE =
  /^(ReportableSegment|Consolidated|Elimination|Eliminations|IntersegmentElimination|IntersegmentEliminations|Corporate|CorporateAndEliminations|CorporateAndOther|CorporateAndUnallocated|Unallocated|UnallocatedCorporate|AllOther|ReconcilingItems|Reconciling|Parent|Total|OperatingSegments|Hedging|CorporateActivities|AlphabetLevelActivities|GoogleLevelActivities|HedgingGainsLosses)$/i

const SKIP_GEO_SEGMENT_RE =
  /^(UnitedStates|US|USA|OtherCountries|NonUs|NonUS|International|Americas|NorthAmerica|SouthAmerica|LatinAmerica|Europe|EMEA|APAC|AsiaPacific|Asia|MiddleEast|Africa|RestOfWorld|Foreign|Domestic|UnitedKingdom|Germany|Japan|China|Canada|Mexico|Brazil|Australia)$/i

function istSkipSegmentMember(raw: string): boolean {
  const norm = raw
    .replace(/^[^:]+:/, '')
    .replace(/SegmentMember$/i, '')
    .replace(/Member$/i, '')
    .replace(/[^a-zA-Z0-9]/g, '')
  if (!norm) return true
  if (SKIP_BIZ_SEGMENT_RE.test(norm)) return true
  if (SKIP_GEO_SEGMENT_RE.test(norm)) return true
  if (/unallocated|elimination|reconcil|hedging|corporateactivit|alphabetlevel|googlelevel/i.test(norm)) {
    return true
  }
  return false
}

function normVergleichName(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '')
}

/**
 * Extrahiert Segment-Umsätze, Segment-Operating-Income (auch negativ über `sign="-"`),
 * separaten Bruttogewinn (`GrossProfit`) und Segment-Margen % direkt aus iXBRL-Dimensionen
 * (10-K jährlich oder 10-Q quartalsweise).
 *
 * Primäre Achse: `StatementBusinessSegmentsAxis` (`ebene: 'segment'`).
 * Ergänzung: nicht-überlappende `ProductOrServiceAxis`-Umsatz-Sublinien (`ebene: 'sublinie'`).
 */
export function extrahiereSegmentProfitabilitaetAusIxbrl(
  html: string,
  modus: 'jahr' | 'quartal',
): IxbrlSegmentProfitabilitaetPeriode[] {
  if (html.length < 2_000) return []
  const contexts = parseContexts(html)

  type Bucket = {
    revBySeg: Map<string, UmsatzTreffer>
    oiBySeg: Map<string, { val: number; tag: string; prio: number }>
    gpBySeg: Map<string, number>
  }

  const sammeln = (achse: 'biz' | 'prod'): IxbrlSegmentProfitabilitaetPeriode[] => {
    const byEndDate = new Map<string, Bucket>()

    for (const m of html.matchAll(
      /<ix:nonFraction([^>]*)contextRef="([^"]+)"([^>]*)name="([^"]+)"([^>]*)>([\s\S]*?)<\/ix:nonFraction>/gi,
    )) {
      const attrs = m[1] + m[3] + m[5]
      if (/xsi:nil="true"/i.test(attrs)) continue
      const ctx = contexts.get(m[2]!)
      if (!ctx?.endDate) continue
      if (modus === 'jahr' ? !ctx.isAnnual : !ctx.isQuarter) continue

      const tag = m[4]!.replace(/^[^:]+:/, '')
      const isRev = REVENUE_TAGS.test(tag)
      const isOi = isOperatingIncomeTag(tag)
      const isGp = GROSS_PROFIT_TAGS.test(tag)
      if (!isRev && !isOi && !isGp) continue

      const dimEntries = Object.entries(ctx.dims)
      if (dimEntries.length === 0) continue

      const biz = dimEntries.find(([k]) => /StatementBusinessSegmentsAxis/i.test(k))
      const prod = dimEntries.find(([k]) => /Product|Service|Commodity|LineOfBusiness/i.test(k))
      const cons = dimEntries.find(([k]) => /ConsolidationItemsAxis/i.test(k))
      const geo = dimEntries.find(([k]) => /Geographical|Geographic|Country/i.test(k))
      if (geo) continue

      let segRaw: string | null = null
      if (achse === 'biz') {
        if (!biz) continue
        // Entweder genau 1 Dimension (biz) oder 2 Dimensionen (biz + ConsolidationItems=Operating/ReportableSegments)
        if (
          dimEntries.length === 1 ||
          (dimEntries.length === 2 && cons && /OperatingSegmentsMember|ReportableSegmentsMember/i.test(cons[1]))
        ) {
          segRaw = biz[1]
        }
      } else {
        if (!prod || dimEntries.length !== 1) continue
        segRaw = prod[1]
      }
      if (!segRaw || istSkipSegmentMember(segRaw)) continue

      const val = scaledVal(attrs, m[6]!)
      if (!Number.isFinite(val)) continue
      if (isRev && val <= 0) continue

      const label = memberLabel(segRaw)
      if (!label || istSkipSegmentMember(label)) continue

      let bucket = byEndDate.get(ctx.endDate)
      if (!bucket) {
        bucket = { revBySeg: new Map(), oiBySeg: new Map(), gpBySeg: new Map() }
        byEndDate.set(ctx.endDate, bucket)
      }

      if (isRev) {
        bucket.revBySeg.set(
          label,
          merkeBesserenUmsatz(bucket.revBySeg.get(label), { val, tag }),
        )
      } else if (isGp) {
        if (!bucket.gpBySeg.has(label) || Math.abs(val) > Math.abs(bucket.gpBySeg.get(label)!)) {
          bucket.gpBySeg.set(label, val)
        }
      } else if (isOi) {
        const prio = operatingIncomeTagPrio(tag)
        const prev = bucket.oiBySeg.get(label)
        if (!prev || prio > prev.prio) {
          bucket.oiBySeg.set(label, { val, tag, prio })
        }
      }
    }

    const out: IxbrlSegmentProfitabilitaetPeriode[] = []
    for (const [endDate, bucket] of [...byEndDate.entries()].sort((a, b) =>
      a[0].localeCompare(b[0]),
    )) {
      const namen = new Set<string>([
        ...bucket.revBySeg.keys(),
        ...bucket.oiBySeg.keys(),
        ...bucket.gpBySeg.keys(),
      ])
      const hatEchtesOi = [...bucket.oiBySeg.values()].some((x) => x.prio >= 2)
      const segmente: IxbrlSegmentProfitabilitaetPeriode['segmente'] = []
      for (const name of namen) {
        const revRaw = bucket.revBySeg.get(name)?.val ?? null
        const oiEntry = bucket.oiBySeg.get(name) ?? null
        const oiRaw =
          oiEntry && (!hatEchtesOi || oiEntry.prio >= 2) ? oiEntry.val : null
        const gpRaw = bucket.gpBySeg.get(name) ?? null
        const umsatzMio = revRaw != null ? mio(revRaw) : null
        const operatingIncomeMio = oiRaw != null ? mio(oiRaw) : null
        const grossProfitMio = gpRaw != null ? mio(gpRaw) : null
        if (
          (umsatzMio == null || umsatzMio < 0.1) &&
          (operatingIncomeMio == null || Math.abs(operatingIncomeMio) < 0.1) &&
          (grossProfitMio == null || Math.abs(grossProfitMio) < 0.1)
        ) {
          continue
        }
        const margePct =
          umsatzMio != null && umsatzMio > 0 && operatingIncomeMio != null
            ? Math.round((operatingIncomeMio / umsatzMio) * 1000) / 10
            : null
        const grossMarginPct =
          umsatzMio != null && umsatzMio > 0 && grossProfitMio != null
            ? Math.round((grossProfitMio / umsatzMio) * 1000) / 10
            : null
        segmente.push({
          name,
          umsatzMio,
          operatingIncomeMio,
          margePct,
          ...(grossProfitMio != null ? { grossProfitMio, grossMarginPct } : {}),
          ebene: achse === 'biz' ? 'segment' : 'sublinie',
        })
      }
      if (segmente.length >= 2) {
        segmente.sort((a, b) => (b.umsatzMio ?? 0) - (a.umsatzMio ?? 0))
        out.push({ endDate, segmente })
      }
    }
    return out
  }

  const bizResult = sammeln('biz')
  const prodResult = sammeln('prod')

  // Wenn beide Ebenen existieren: Reporting-Segmente behalten und nicht-überlappende Product/Service-Sublinien anhängen
  if (bizResult.length > 0 && prodResult.length > 0) {
    const prodByDate = new Map(prodResult.map((p) => [p.endDate, p]))
    const bizHatOi = bizResult.some((p) => p.segmente.some((s) => s.operatingIncomeMio != null))
    const merged: IxbrlSegmentProfitabilitaetPeriode[] = bizResult.map((bp) => {
      const pp = prodByDate.get(bp.endDate)
      if (!pp) return bp
      const bizKeys = new Set(bp.segmente.map((s) => normVergleichName(s.name)))
      const extras = pp.segmente.filter((ps) => {
        if ((ps.umsatzMio ?? 0) <= 0) return false
        const pk = normVergleichName(ps.name)
        if (!pk || bizKeys.has(pk)) return false
        // Skip offensichtliche Gesamtsummen wie "Google revenues"
        if (/revenues?$/i.test(ps.name) && /google/i.test(ps.name)) return false
        return true
      })
      if (extras.length === 0) return bp
      return {
        ...bp,
        segmente: [
          ...bp.segmente,
          ...extras.map((e) => ({
            ...e,
            ebene: (bizHatOi ? 'sublinie' : 'segment') as 'segment' | 'sublinie',
          })),
        ],
      }
    })
    // Perioden, die nur in prod vorkommen (z. B. ältere Jahre vor Segment-Restatement), ebenfalls übernehmen
    const bizDates = new Set(bizResult.map((p) => p.endDate))
    for (const pp of prodResult) {
      if (!bizDates.has(pp.endDate)) merged.push(pp)
    }
    merged.sort((a, b) => a.endDate.localeCompare(b.endDate))
    return merged
  }

  return bizResult.length > 0 ? bizResult : prodResult
}
