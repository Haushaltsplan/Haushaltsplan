/** SEC EDGAR Company Facts — standardisierte XBRL-Kennzahlen (10+ Jahre). */

import 'server-only'

import { leseAlsJson } from '@/lib/http/safe-json-response'
import {
  aktienreiheMitSplitFaktoren,
  bereinigeEpsGegenSplitUndNettogewinn,
} from '@/lib/portfolio-analyse/fundamentaldaten-format'
import type { SecKennzahlenHistorie } from '@/lib/portfolio-analyse/fundamentaldaten-erweitert-types'
import { padCik, secFetch } from '@/lib/portfolio-analyse/sec-edgar-common-server'
import { UMSATZ_TAG_KETTE, wendeUmsatzGrossVsNetAufMappe } from '@/lib/portfolio-analyse/sec-umsatz-netto'

const CACHE_MS = 24 * 60 * 60 * 1000
/** Cache-Invalidierung bei Logik-Änderungen (Jahr aus period end, echte Roh-USD/Shares, Splits). */
export const SEC_COMPANYFACTS_CACHE_VERSION = 6
const MAX_JAHRE = 16

const cache = new Map<number, { at: number; version: number; data: SecKennzahlenHistorie | null }>()
const jsonCache = new Map<number, { at: number; data: CompanyFactsJson | null }>()

type FactsUnit = {
  start?: string
  end?: string
  val?: number
  fy?: number
  fp?: string
  form?: string
  filed?: string
  accn?: string
}

type CompanyFactsJson = {
  facts?: {
    'us-gaap'?: Record<string, { units?: Record<string, FactsUnit[]> }>
    dei?: Record<string, { units?: Record<string, FactsUnit[]> }>
  }
}

const TAG_KETTEN: Record<
  Exclude<
    keyof SecKennzahlenHistorie,
    | 'aeltestesJahr'
    | 'juengstesJahr'
    | 'anzahlJahre'
    | 'ebitMargePct'
    | 'nettoMargePct'
    | 'rndAnteilPct'
    | 'capexAnteilPct'
    | 'fcfMio'
  >,
  string[]
> = {
  umsatzMio: [...UMSATZ_TAG_KETTE],
  nettogewinnMio: ['NetIncomeLoss', 'ProfitLoss'],
  ebitMio: [
    'OperatingIncomeLoss',
    'IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest',
  ],
  rndMio: ['ResearchAndDevelopmentExpense', 'ResearchAndDevelopmentExpenseExcludingAcquiredInProcessCost'],
  capexMio: [
    'PaymentsToAcquirePropertyPlantAndEquipment',
    'PaymentsToAcquireProductiveAssets',
    'CapitalExpendituresIncurredButNotYetPaid',
    'PaymentsToAcquireOtherPropertyPlantAndEquipment',
    'PaymentsToAcquireOilAndGasPropertyAndEquipment',
    'SegmentExpenditureAdditionToLongLivedAssets',
  ],
  ocfMio: ['NetCashProvidedByUsedInOperatingActivities'],
  assetsMio: ['Assets'],
  eigenkapitalMio: [
    'StockholdersEquity',
    'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest',
  ],
  langfristigeSchuldenMio: [
    'LongTermDebtNoncurrent',
    'LongTermDebt',
    'LongTermDebtAndCapitalLeaseObligations',
  ],
  zinsaufwandMio: [
    'InterestExpense',
    'InterestExpenseDebt',
    'InterestExpenseNonoperating',
    'InterestAndDebtExpense',
    'InterestCostsIncurred',
  ],
  kurzfristigeSchuldenMio: [
    'LongTermDebtCurrent',
    'LongTermDebtAndCapitalLeaseObligationsCurrent',
    'ShortTermBorrowings',
    'DebtCurrent',
    'CommercialPaper',
  ],
  verwässerteAktienMio: [
    'WeightedAverageNumberOfDilutedSharesOutstanding',
    'WeightedAverageNumberOfShareOutstandingBasicAndDiluted',
    'CommonStockSharesOutstanding',
  ],
  epsGaap: ['EarningsPerShareDiluted', 'EarningsPerShareBasicAndDiluted', 'EarningsPerShareBasic'],
  mitarbeiter: ['EntityNumberOfEmployees'],
  goodwillMio: ['Goodwill'],
  abschreibungMio: ['DepreciationDepletionAndAmortization', 'DepreciationAndAmortization'],
  aktienrueckkaufMio: ['PaymentsForRepurchaseOfCommonStock', 'StockRepurchasedDuringPeriodValue'],
}

const CAP_ALLOC_EXTRA_TAGS = {
  dividendenMio: [
    'PaymentsOfDividends',
    'PaymentsOfDividendsCommonStock',
    'PaymentsOfOrdinaryDividends',
    'DividendsPaid',
    'Dividends',
  ],
  mnaMio: [
    'PaymentsToAcquireBusinessesNetOfCashAcquired',
    'PaymentsToAcquireBusinessesAndInterestInAffiliates',
    'BusinessCombinationConsiderationTransferred',
    'PaymentsToAcquireBusinessTwoNetOfCashAcquired',
  ],
} as const

export type SecCapitalAllocationRoh = {
  jahr: number
  periodeLabel: string
  ocfUsd: number | null
  capexUsd: number | null
  dividendUsd: number | null
  buybackUsd: number | null
  mnaUsd: number | null
  revenueUsd: number | null
}

function zuMioUsd(val: number): number {
  // SEC CompanyFacts meldet Währungs- und Aktienwerte immer unskaliert (Roh-USD bzw. Roh-Aktien).
  return Math.round((val / 1_000_000) * 100) / 100
}

function ermittlePrimaerWaehrung(facts: CompanyFactsJson): string {
  const zaehler = new Map<string, number>()
  for (const ns of ['us-gaap', 'dei'] as const) {
    const nsObj = facts.facts?.[ns]
    if (!nsObj) continue
    for (const tag of Object.values(nsObj)) {
      for (const [unit, liste] of Object.entries(tag.units ?? {})) {
        if (!/^[A-Z]{3}$/.test(unit)) continue
        zaehler.set(unit, (zaehler.get(unit) ?? 0) + (liste?.length ?? 0))
      }
    }
  }
  let beste = 'USD'
  let max = 0
  for (const [unit, n] of zaehler) {
    if (n > max) {
      max = n
      beste = unit
    }
  }
  return beste
}

const JAHRESFORMULARE_CF = new Set(['10-K', '10-K/A', '20-F', '20-F/A', '40-F', '40-F/A'])
const INSTANT_SHARE_TAGS = new Set(['CommonStockSharesOutstanding', 'EntityCommonStockSharesOutstanding'])

/** Geschäftsjahr = Kalenderjahr des Periodenendes (end), nicht SEC-Filing-Feld fy. */
function jahrAusEintrag(e: FactsUnit): number | null {
  const iso = e.end
  if (iso) {
    const y = parseInt(iso.slice(0, 4), 10)
    if (Number.isFinite(y) && y >= 1990 && y <= 2035) return y
  }
  if (e.fy != null && e.fy >= 1990 && e.fy <= 2035) return e.fy
  return null
}

function extrahiereJahresreihe(
  facts: CompanyFactsJson,
  tags: string[],
  opts: {
    mio?: boolean
    nur10k?: boolean
    allowNegative?: boolean
    unitKind?: 'currency' | 'shares' | 'eps' | 'pure'
    isFlow?: boolean
    waehrung?: string
  } = {},
): Map<number, number> {
  const map = new Map<number, { val: number; filed: string }>()
  const namespaces: Array<'us-gaap' | 'dei'> = ['us-gaap', 'dei']
  const waehrung = opts.waehrung ?? ermittlePrimaerWaehrung(facts)
  const unitKind = opts.unitKind ?? 'currency'

  for (const tag of tags) {
    const diesesTag = new Map<number, { val: number; filed: string }>()
    const expectFlow = opts.isFlow === true && !INSTANT_SHARE_TAGS.has(tag)
    const expectInstant = opts.isFlow === false
    for (const ns of namespaces) {
      const einheiten = facts.facts?.[ns]?.[tag]?.units
      if (!einheiten) continue
      const unitEntries = Object.entries(einheiten).filter(([unit]) => {
        if (unitKind === 'currency') return unit === waehrung
        if (unitKind === 'shares') return /share/i.test(unit) && !/\/share/i.test(unit)
        if (unitKind === 'eps') return /\/shares/i.test(unit)
        return unit.toLowerCase() === 'pure'
      })
      const preferredEntries =
        unitKind === 'eps' && unitEntries.length > 1
          ? unitEntries.filter(([u]) => u.toUpperCase().startsWith(`${waehrung}/`))
          : unitEntries
      const finalEntries = preferredEntries.length > 0 ? preferredEntries : unitEntries

      for (const [, liste] of finalEntries) {
        for (const e of liste ?? []) {
          if (opts.nur10k !== false && e.form && !JAHRESFORMULARE_CF.has(e.form)) continue
          if (e.fp && e.fp !== 'FY') continue
          const start = (e as { start?: string }).start
          if (expectFlow) {
            if (!start || !e.end) continue
            const tage = (Date.parse(e.end) - Date.parse(start)) / 86_400_000
            if (tage < 330 || tage > 400) continue
          } else if (expectInstant && start) {
            continue
          }
          const jahr = jahrAusEintrag(e)
          const val = e.val
          if (jahr == null || val == null || !Number.isFinite(val)) continue
          if (
            val < 0 &&
            !opts.allowNegative &&
            tag !== 'NetIncomeLoss' &&
            !tag.includes('Income') &&
            !tag.includes('Loss')
          ) {
            continue
          }

          let norm = opts.allowNegative ? Math.abs(val) : val
          if (opts.mio) {
            norm = zuMioUsd(norm)
          }

          const filed = e.filed ?? e.end ?? ''
          const gerundet = unitKind === 'eps' ? Math.round(norm * 1000) / 1000 : Math.round(norm * 100) / 100
          const prevTag = diesesTag.get(jahr)
          if (!prevTag || filed > prevTag.filed) {
            diesesTag.set(jahr, { val: gerundet, filed })
          }
        }
      }
    }
    for (const [jahr, v] of diesesTag) {
      if (!map.has(jahr)) map.set(jahr, v)
    }
  }

  return new Map([...map.entries()].map(([j, { val }]) => [j, val]))
}

function berechneQuotient(
  zaehler: Map<number, number>,
  nenner: Map<number, number>,
): Map<number, number> {
  const out = new Map<number, number>()
  for (const [jahr, z] of zaehler) {
    const n = nenner.get(jahr)
    if (n == null || n === 0) continue
    out.set(jahr, Math.round((z / n) * 1000) / 10)
  }
  return out
}

function mapZuArray(map: Map<number, number>): { jahr: number; wert: number }[] {
  return [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .slice(-MAX_JAHRE)
    .map(([jahr, wert]) => ({ jahr, wert }))
}


export async function ladeCompanyFactsJson(cik: number): Promise<CompanyFactsJson | null> {
  const hit = jsonCache.get(cik)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data

  try {
    const res = await secFetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${padCik(cik)}.json`)
    if (!res.ok) {
      jsonCache.set(cik, { at: Date.now(), data: null })
      return null
    }
    const facts = (await leseAlsJson<CompanyFactsJson>(res)) ?? {}
    if (!facts.facts) {
      jsonCache.set(cik, { at: Date.now(), data: null })
      return null
    }
    jsonCache.set(cik, { at: Date.now(), data: facts })
    return facts
  } catch {
    jsonCache.set(cik, { at: Date.now(), data: null })
    return null
  }
}

export async function ladeSecCompanyFacts(cik: number): Promise<SecKennzahlenHistorie | null> {
  const hit = cache.get(cik)
  if (hit && hit.version === SEC_COMPANYFACTS_CACHE_VERSION && Date.now() - hit.at < CACHE_MS) {
    return hit.data
  }

  try {
    const facts = await ladeCompanyFactsJson(cik)
    if (!facts?.facts) {
      cache.set(cik, { at: Date.now(), version: SEC_COMPANYFACTS_CACHE_VERSION, data: null })
      return null
    }

    const waehrung = ermittlePrimaerWaehrung(facts)
    const umsatz = extrahiereJahresreihe(facts, TAG_KETTEN.umsatzMio, { mio: true, isFlow: true, waehrung })
    const netto = extrahiereJahresreihe(facts, TAG_KETTEN.nettogewinnMio, { mio: true, isFlow: true, waehrung })
    const ebit = extrahiereJahresreihe(facts, TAG_KETTEN.ebitMio, { mio: true, isFlow: true, waehrung })
    wendeUmsatzGrossVsNetAufMappe(umsatz, ebit)
    const rnd = extrahiereJahresreihe(facts, TAG_KETTEN.rndMio, { mio: true, isFlow: true, waehrung })
    const capex = extrahiereJahresreihe(facts, TAG_KETTEN.capexMio, { mio: true, allowNegative: true, isFlow: true, waehrung })
    const ocf = extrahiereJahresreihe(facts, TAG_KETTEN.ocfMio, { mio: true, allowNegative: true, isFlow: true, waehrung })
    const assets = extrahiereJahresreihe(facts, TAG_KETTEN.assetsMio, { mio: true, isFlow: false, waehrung })
    const ek = extrahiereJahresreihe(facts, TAG_KETTEN.eigenkapitalMio, { mio: true, isFlow: false, waehrung })
    const schuld = extrahiereJahresreihe(facts, TAG_KETTEN.langfristigeSchuldenMio, { mio: true, isFlow: false, waehrung })
    const ma = extrahiereJahresreihe(facts, TAG_KETTEN.mitarbeiter, { mio: false, unitKind: 'pure' })
    const goodwill = extrahiereJahresreihe(facts, TAG_KETTEN.goodwillMio, { mio: true, isFlow: false, waehrung })
    const da = extrahiereJahresreihe(facts, TAG_KETTEN.abschreibungMio, { mio: true, isFlow: true, waehrung })
    const buyback = extrahiereJahresreihe(facts, TAG_KETTEN.aktienrueckkaufMio, { mio: true, allowNegative: true, isFlow: true, waehrung })
    const zins = extrahiereJahresreihe(facts, TAG_KETTEN.zinsaufwandMio, { mio: true, allowNegative: true, isFlow: true, waehrung })
    const kurzSchuld = extrahiereJahresreihe(facts, TAG_KETTEN.kurzfristigeSchuldenMio, {
      mio: true,
      allowNegative: true,
      isFlow: false,
      waehrung,
    })
    const shares = extrahiereJahresreihe(facts, TAG_KETTEN.verwässerteAktienMio, {
      mio: true,
      unitKind: 'shares',
      isFlow: true,
      waehrung,
    })
    const epsGaap = extrahiereJahresreihe(facts, TAG_KETTEN.epsGaap, {
      mio: false,
      unitKind: 'eps',
      isFlow: true,
      waehrung,
    })

    // Aktien & EPS gemeinsam split-bereinigen (analog zu sec-fundamentaldaten-server)
    const shareYears = [...shares.keys()].sort((a, b) => a - b)
    const splitFaktorProJahr = new Map<number, number>()
    if (shareYears.length >= 2) {
      const { bereinigt, faktoren } = aktienreiheMitSplitFaktoren(shareYears.map((y) => shares.get(y)!))
      for (let i = 0; i < shareYears.length; i++) {
        const y = shareYears[i]!
        shares.set(y, Math.round(bereinigt[i]! * 1000) / 1000)
        splitFaktorProJahr.set(y, faktoren[i]!)
      }
    }
    const epsYears = [...new Set([...epsGaap.keys(), ...shareYears])].sort((a, b) => a - b)
    if (epsYears.length > 0 && epsGaap.size > 0) {
      const epsClean = bereinigeEpsGegenSplitUndNettogewinn({
        eps: epsYears.map((y) => epsGaap.get(y) ?? null),
        aktienBereinigt: epsYears.map((y) => shares.get(y) ?? null),
        nettogewinn: epsYears.map((y) => netto.get(y) ?? null),
        aktienSplitFaktoren: epsYears.map((y) => splitFaktorProJahr.get(y) ?? 1),
      })
      for (let i = 0; i < epsYears.length; i++) {
        const y = epsYears[i]!
        const v = epsClean.eps[i]
        if (v != null) epsGaap.set(y, Math.round(v * 100) / 100)
      }
    }

    const rndAnteil = berechneQuotient(rnd, umsatz)
    const capexAnteil = berechneQuotient(capex, umsatz)

    const fcf = new Map<number, number>()
    for (const [jahr, ocfVal] of ocf) {
      const cx = capex.get(jahr)
      if (cx != null) fcf.set(jahr, Math.round((ocfVal - Math.abs(cx)) * 10) / 10)
    }

    const ebitMarge = berechneQuotient(ebit, umsatz)
    const nettoMarge = berechneQuotient(netto, umsatz)

    const alleJahre = new Set<number>()
    for (const m of [umsatz, netto, ebit, rnd, capex, ocf, ma, zins, kurzSchuld, shares, epsGaap]) {
      for (const j of m.keys()) alleJahre.add(j)
    }
    if (alleJahre.size < 3) {
      cache.set(cik, { at: Date.now(), version: SEC_COMPANYFACTS_CACHE_VERSION, data: null })
      return null
    }

    const jahreSort = [...alleJahre].sort((a, b) => a - b)
    const data: SecKennzahlenHistorie = {
      umsatzMio: mapZuArray(umsatz),
      nettogewinnMio: mapZuArray(netto),
      ebitMio: mapZuArray(ebit),
      ebitMargePct: mapZuArray(ebitMarge),
      nettoMargePct: mapZuArray(nettoMarge),
      rndMio: mapZuArray(rnd),
      rndAnteilPct: mapZuArray(rndAnteil),
      capexMio: mapZuArray(capex),
      capexAnteilPct: mapZuArray(capexAnteil),
      ocfMio: mapZuArray(ocf),
      fcfMio: mapZuArray(fcf),
      assetsMio: mapZuArray(assets),
      eigenkapitalMio: mapZuArray(ek),
      langfristigeSchuldenMio: mapZuArray(schuld),
      zinsaufwandMio: mapZuArray(zins),
      kurzfristigeSchuldenMio: mapZuArray(kurzSchuld),
      verwässerteAktienMio: mapZuArray(shares),
      epsGaap: mapZuArray(epsGaap),
      mitarbeiter: mapZuArray(ma),
      goodwillMio: mapZuArray(goodwill),
      abschreibungMio: mapZuArray(da),
      aktienrueckkaufMio: mapZuArray(buyback),
      aeltestesJahr: jahreSort[0]!,
      juengstesJahr: jahreSort[jahreSort.length - 1]!,
      anzahlJahre: jahreSort.length,
    }

    cache.set(cik, { at: Date.now(), version: SEC_COMPANYFACTS_CACHE_VERSION, data })
    return data
  } catch {
    cache.set(cik, { at: Date.now(), version: SEC_COMPANYFACTS_CACHE_VERSION, data: null })
    return null
  }
}

function rohUsdAusMio(mio: number | undefined): number | null {
  if (mio == null || !Number.isFinite(mio)) return null
  return Math.round(mio * 1_000_000)
}

/** Letztes GJ — Cashflow-Kennzahlen für Capital-Allocation (SEC Company Facts). */
export async function ladeSecCapitalAllocation(cik: number): Promise<SecCapitalAllocationRoh | null> {
  try {
    const res = await secFetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${padCik(cik)}.json`)
    if (!res.ok) return null
    const facts = (await leseAlsJson<CompanyFactsJson>(res)) ?? {}
    if (!facts.facts) return null

    const waehrung = ermittlePrimaerWaehrung(facts)
    const ocfMap = extrahiereJahresreihe(facts, TAG_KETTEN.ocfMio, { mio: true, allowNegative: true, isFlow: true, waehrung })
    if (ocfMap.size === 0) return null

    const jahr = Math.max(...ocfMap.keys())
    const ocfMio = ocfMap.get(jahr)
    if (ocfMio == null) return null

    const capexMap = extrahiereJahresreihe(facts, TAG_KETTEN.capexMio, { mio: true, allowNegative: true, isFlow: true, waehrung })
    const divMap = extrahiereJahresreihe(facts, [...CAP_ALLOC_EXTRA_TAGS.dividendenMio], { mio: true, allowNegative: true, isFlow: true, waehrung })
    const buyMap = extrahiereJahresreihe(facts, TAG_KETTEN.aktienrueckkaufMio, { mio: true, allowNegative: true, isFlow: true, waehrung })
    const mnaMap = extrahiereJahresreihe(facts, [...CAP_ALLOC_EXTRA_TAGS.mnaMio], { mio: true, allowNegative: true, isFlow: true, waehrung })
    const umsatzMap = extrahiereJahresreihe(facts, TAG_KETTEN.umsatzMio, { mio: true, isFlow: true, waehrung })
    const ebitMap = extrahiereJahresreihe(facts, TAG_KETTEN.ebitMio, { mio: true, isFlow: true, waehrung })
    wendeUmsatzGrossVsNetAufMappe(umsatzMap, ebitMap)

    return {
      jahr,
      periodeLabel: `GJ ${jahr} (SEC 10-K)`,
      ocfUsd: rohUsdAusMio(ocfMio),
      capexUsd: rohUsdAusMio(capexMap.get(jahr)),
      dividendUsd: rohUsdAusMio(divMap.get(jahr)),
      buybackUsd: rohUsdAusMio(buyMap.get(jahr)),
      mnaUsd: rohUsdAusMio(mnaMap.get(jahr)),
      revenueUsd: rohUsdAusMio(umsatzMap.get(jahr)),
    }
  } catch {
    return null
  }
}
