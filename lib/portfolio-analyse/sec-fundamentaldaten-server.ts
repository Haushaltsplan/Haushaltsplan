/**
 * SEC Company Facts → MacrotrendsFundamentalRoh (GuV/Bilanz/CF, 10+ Jahre).
 * Bewertungs-Multiples (KGV/KUV/…) kommen danach aus Yahoo-Kursen, nicht aus SEC.
 */

import 'server-only'

import { leseAlsJson } from '@/lib/http/safe-json-response'
import { FUNDAMENTAL_TTM_KEY, type FundamentalFrequenz, type FundamentalMetrikZeile, type FundamentalPeriode } from '@/lib/portfolio-analyse/fundamentaldaten-types'
import {
  aktienreiheMitSplitFaktoren,
  bereinigeEpsGegenSplitUndNettogewinn,
  formatFundamentalPeriodeLabel,
} from '@/lib/portfolio-analyse/fundamentaldaten-format'
import { ergaenzeNettoverschuldungZeilen } from '@/lib/portfolio-analyse/fundamentaldaten-nettoverschuldung-zeilen'
import { cikFuerTicker, padCik, secFetch } from '@/lib/portfolio-analyse/sec-edgar-common-server'
import { UMSATZ_TAG_KETTE, wendeUmsatzGrossVsNetAufTreffer } from '@/lib/portfolio-analyse/sec-umsatz-netto'
import type { MacrotrendsFundamentalRoh, MacrotrendsIdent } from '@/lib/portfolio-analyse/macrotrends-scraper-server'

const CACHE_MS = 24 * 60 * 60 * 1000
const JAHRESFORMULARE = new Set(['10-K', '10-K/A', '20-F', '20-F/A', '40-F', '40-F/A'])
const QUARTALSFORMULARE = new Set(['10-Q', '10-Q/A', '6-K'])
/** Obergrenze nur als Schutz vor Extremfällen; SEC-XBRL reicht meist ~2009–heute. */
const SEC_HIST_JAHRE = 40
const SEC_HIST_QUARTALE = SEC_HIST_JAHRE * 4

type FactsUnit = {
  start?: string
  end?: string
  val?: number
  fy?: number
  fp?: string
  form?: string
  filed?: string
}

type CompanyFactsJson = {
  facts?: Record<string, Record<string, { units?: Record<string, FactsUnit[]> }>>
}

type SecFeld =
  | 'umsatz'
  | 'bruttogewinn'
  | 'cogs'
  | 'ebit'
  | 'nettogewinn'
  | 'eps'
  | 'rd'
  | 'sga'
  | 'sga_verkauf'
  | 'sga_verwaltung'
  | 'sbc'
  | 'aktien'
  | 'ocf'
  | 'capex'
  | 'da'
  | 'aktienrueckkauf'
  | 'dividenden_gezahlt'
  | 'akquisitionen'
  | 'gesamtvermoegen'
  | 'gesamtverbindlichkeiten'
  | 'eigenkapital'
  | 'langfristigeSchulden'
  | 'kurzfristigeSchulden'
  | 'leaseLangfristig'
  | 'leaseKurzfristig'
  | 'leaseGesamt'
  | 'bargeld'
  | 'bargeld_nur_cash'
  | 'kurzfristige_anlagen'
  | 'forderungen'
  | 'vorraete'
  | 'goodwill'
  | 'intangibles'
  | 'umlaufvermoegen'
  | 'kurzfrist_verbindl'
  | 'lieferverbindlichkeiten'

const STROMFELDER = new Set<SecFeld>([
  'umsatz',
  'bruttogewinn',
  'cogs',
  'ebit',
  'nettogewinn',
  'eps',
  'rd',
  'sga',
  'sga_verkauf',
  'sga_verwaltung',
  'sbc',
  'aktien',
  'ocf',
  'capex',
  'da',
  'aktienrueckkauf',
  'dividenden_gezahlt',
  'akquisitionen',
])

/** TTM = Summe der letzten 4 Quartale. Aktienzahl/EPS nicht addieren. */
const TTM_SUMME = new Set<SecFeld>([
  'umsatz',
  'bruttogewinn',
  'cogs',
  'ebit',
  'nettogewinn',
  // eps bewusst nicht: Summe verwässert bei Share-Count-Änderung — nur NI/WAS
  'rd',
  'sga',
  'sbc',
  'ocf',
  'capex',
  'da',
  'aktienrueckkauf',
  'dividenden_gezahlt',
  'akquisitionen',
])

/** 10-Q-Cashflow/GuV oft YTD — Quartale per Differenz H1−Q1, 9M−H1, FY−9M. EPS/WAS nicht additiv. */
const YTD_DIFFERENZ = new Set<SecFeld>([
  'umsatz',
  'bruttogewinn',
  'cogs',
  'ebit',
  'nettogewinn',
  'rd',
  'sga',
  'sga_verkauf',
  'sga_verwaltung',
  'sbc',
  'ocf',
  'capex',
  'da',
  'aktienrueckkauf',
  'dividenden_gezahlt',
  'akquisitionen',
])

const NEGATIV_ERLAUBT = new Set<SecFeld>([
  'ebit',
  'nettogewinn',
  'eps',
  'ocf',
  'capex',
  'sbc',
  'da',
  'aktienrueckkauf',
  'dividenden_gezahlt',
  'akquisitionen',
  'eigenkapital',
])

const ABFLUSS = new Set<SecFeld>(['capex', 'aktienrueckkauf', 'dividenden_gezahlt', 'akquisitionen'])

const TAG_KETTEN: Record<SecFeld, string[]> = {
  umsatz: [...UMSATZ_TAG_KETTE],
  bruttogewinn: [
    'GrossProfit',
    'GrossProfitLoss',
    // Manche Emittenten nur „Gross Profit from Sales“
    'GrossProfitOnSales',
  ],
  cogs: [
    'CostOfGoodsAndServicesSold',
    'CostOfRevenue',
    'CostOfGoodsSold',
    'CostOfSales',
    'CostsAndExpensesRelatedToSales',
    // Nur Fallback: sonst D&A-Lage vs. EBITDA inkonsistent
    'CostOfGoodsAndServiceExcludingDepreciationDepletionAndAmortization',
  ],
  ebit: [
    'OperatingIncomeLoss',
    'ProfitLossFromOperatingActivities',
    // Manche Filings (z. B. Zoetis) melden keinen OperatingIncomeLoss-Tag
    'IncomeLossFromOperations',
    'OperatingProfitLoss',
  ],
  nettogewinn: ['NetIncomeLoss', 'ProfitLoss', 'NetIncomeLossAvailableToCommonStockholdersBasic'],
  eps: ['EarningsPerShareDiluted', 'EarningsPerShareBasicAndDiluted', 'EarningsPerShareBasic'],
  rd: ['ResearchAndDevelopmentExpense', 'ResearchAndDevelopmentExpenseExcludingAcquiredInProcessCost'],
  // Kombiniert zuerst — Teilsätze nur als Lückenfüllung (Summe), nie einzeln statt Gesamt
  sga: ['SellingGeneralAndAdministrativeExpense'],
  sga_verkauf: ['SellingAndMarketingExpense'],
  sga_verwaltung: ['GeneralAndAdministrativeExpense'],
  sbc: [
    'ShareBasedCompensation',
    'AllocatedShareBasedCompensationExpense',
    'SharebasedCompensationArrangementBySharebasedPaymentAwardCompensationCost',
  ],
  aktien: [
    'WeightedAverageNumberOfDilutedSharesOutstanding',
    'WeightedAverageNumberOfShareOutstandingBasicAndDiluted',
    'WeightedAverageNumberOfSharesOutstandingBasic',
    'CommonStockSharesOutstanding',
    'EntityCommonStockSharesOutstanding',
  ],
  ocf: [
    'NetCashProvidedByUsedInOperatingActivities',
    'NetCashProvidedByUsedInOperatingActivitiesContinuingOperations',
  ],
  capex: [
    'PaymentsToAcquirePropertyPlantAndEquipment',
    'PaymentsToAcquireProductiveAssets',
    'PaymentsForCapitalImprovements',
    'PurchaseOfPropertyPlantAndEquipment',
    'PaymentsToAcquireOtherPropertyPlantAndEquipment',
    'PaymentsToAcquireOilAndGasPropertyAndEquipment',
    'PaymentsToAcquireMachineryAndEquipment',
    'SegmentExpenditureAdditionToLongLivedAssets',
  ],
  da: [
    'DepreciationDepletionAndAmortization',
    'DepreciationAmortizationAndAccretionNet',
    'DepreciationAndAmortization',
    'Depreciation',
  ],
  aktienrueckkauf: [
    'PaymentsForRepurchaseOfCommonStock',
    'PaymentsForRepurchaseOfEquity',
    'TreasuryStockValueAcquiredCostMethod',
  ],
  dividenden_gezahlt: [
    'PaymentsOfDividends',
    'PaymentsOfDividendsCommonStock',
    'PaymentsOfOrdinaryDividends',
    'DividendsPaid',
  ],
  akquisitionen: [
    'PaymentsToAcquireBusinessesNetOfCashAcquired',
    'PaymentsToAcquireBusinessesAndInterestInAffiliates',
    'PaymentsToAcquireBusinessesGross',
  ],
  gesamtvermoegen: ['Assets'],
  // Nie LiabilitiesAndStockholdersEquity (= Bilanzsumme L+E, nicht Verbindlichkeiten)
  gesamtverbindlichkeiten: ['Liabilities'],
  eigenkapital: [
    'StockholdersEquity',
    'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest',
    'EquityAttributableToOwnersOfParent',
    'Equity',
  ],
  langfristigeSchulden: [
    'LongTermDebtNoncurrent',
    'LongTermDebtAndCapitalLeaseObligations',
    'LongTermDebt',
    'LongTermBorrowings',
    'ConvertibleDebtNoncurrent',
    'ConvertibleLongTermNotesPayable',
  ],
  kurzfristigeSchulden: [
    'LongTermDebtCurrent',
    'ShortTermBorrowings',
    'CommercialPaper',
    'ConvertibleDebtCurrent',
    'ConvertibleNotesPayableCurrent',
    // Nur Fallback wenn keine Teilleisten — sonst Doppelzählung mit CPLTD/ST
    'DebtCurrent',
    'LongTermDebtAndCapitalLeaseObligationsCurrent',
  ],
  leaseLangfristig: ['OperatingLeaseLiabilityNoncurrent'],
  leaseKurzfristig: ['OperatingLeaseLiabilityCurrent'],
  leaseGesamt: ['OperatingLeaseLiability'],
  bargeld: [
    'CashCashEquivalentsAndShortTermInvestments',
    'CashAndCashEquivalentsAtCarryingValue',
    'CashAndCashEquivalents',
    'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents',
  ],
  bargeld_nur_cash: [
    'CashAndCashEquivalentsAtCarryingValue',
    'CashAndCashEquivalents',
    'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents',
  ],
  kurzfristige_anlagen: [
    'MarketableSecuritiesCurrent',
    'ShortTermInvestments',
    'AvailableForSaleSecuritiesDebtSecuritiesCurrent',
    'AvailableForSaleSecuritiesCurrent',
    'OtherShortTermInvestments',
  ],
  forderungen: [
    'AccountsReceivableNetCurrent',
    'AccountsReceivableNet',
    'ReceivablesNetCurrent',
    'TradeAndOtherCurrentReceivables',
    'OtherReceivables',
  ],
  vorraete: ['InventoryNet', 'Inventory'],
  goodwill: ['Goodwill'],
  intangibles: [
    'IntangibleAssetsNetExcludingGoodwill',
    'FiniteLivedIntangibleAssetsNet',
    'IndefiniteLivedIntangibleAssetsExcludingGoodwill',
  ],
  umlaufvermoegen: ['AssetsCurrent'],
  kurzfrist_verbindl: ['LiabilitiesCurrent'],
  lieferverbindlichkeiten: [
    'AccountsPayableCurrent',
    'AccountsPayable',
    'AccountsPayableAndAccruedLiabilitiesCurrent',
  ],
}

type ZeileDef = {
  id: string
  feld?: SecFeld
  label: string
  gruppe: FundamentalMetrikZeile['gruppe']
  einheit: FundamentalMetrikZeile['einheit']
  statement: NonNullable<FundamentalMetrikZeile['macrotrendsStatement']>
  slug?: string
}

const ZEILEN: ZeileDef[] = [
  { id: 'umsatz', feld: 'umsatz', label: 'Umsatz', gruppe: 'finanzdaten', einheit: 'waehrung_usd_mio', statement: 'income-statement', slug: 'revenue' },
  { id: 'bruttogewinn', feld: 'bruttogewinn', label: 'Bruttogewinn', gruppe: 'finanzdaten', einheit: 'waehrung_usd_mio', statement: 'income-statement', slug: 'gross-profit' },
  { id: 'ebitda', label: 'EBITDA', gruppe: 'finanzdaten', einheit: 'waehrung_usd_mio', statement: 'income-statement', slug: 'ebitda' },
  { id: 'ebit', feld: 'ebit', label: 'EBIT', gruppe: 'finanzdaten', einheit: 'waehrung_usd_mio', statement: 'income-statement', slug: 'operating-income' },
  { id: 'nettogewinn', feld: 'nettogewinn', label: 'Nettogewinn', gruppe: 'finanzdaten', einheit: 'waehrung_usd_mio', statement: 'income-statement', slug: 'net-income' },
  { id: 'eps', feld: 'eps', label: 'EPS (verwässert)', gruppe: 'finanzdaten', einheit: 'waehrung_usd_aktie', statement: 'income-statement', slug: 'eps-earnings-per-share-diluted' },
  { id: 'rd', feld: 'rd', label: 'Forschung & Entwicklung (R&D)', gruppe: 'finanzdaten', einheit: 'waehrung_usd_mio', statement: 'income-statement', slug: 'research-development-expenses' },
  { id: 'sga', feld: 'sga', label: 'SG&A (Vertrieb & Verwaltung)', gruppe: 'finanzdaten', einheit: 'waehrung_usd_mio', statement: 'income-statement', slug: 'selling-general-administrative-expenses' },
  { id: 'aktien', feld: 'aktien', label: 'Ausstehende Aktien', gruppe: 'finanzdaten', einheit: 'aktien_mio', statement: 'income-statement', slug: 'shares-outstanding' },
  { id: 'ocf', feld: 'ocf', label: 'Operativer Cashflow', gruppe: 'cashflow', einheit: 'waehrung_usd_mio', statement: 'cash-flow-statement', slug: 'cash-flow-from-operating-activities' },
  { id: 'capex', feld: 'capex', label: 'CapEx (Investitionen)', gruppe: 'cashflow', einheit: 'waehrung_usd_mio', statement: 'cash-flow-statement', slug: 'net-change-in-property-plant-equipment' },
  { id: 'sbc', feld: 'sbc', label: 'Stock-Based Compensation (SBC)', gruppe: 'cashflow', einheit: 'waehrung_usd_mio', statement: 'cash-flow-statement', slug: 'stock-based-compensation' },
  { id: 'da', feld: 'da', label: 'Abschreibungen (D&A)', gruppe: 'cashflow', einheit: 'waehrung_usd_mio', statement: 'cash-flow-statement', slug: 'depreciation-amortization' },
  { id: 'aktienrueckkauf', feld: 'aktienrueckkauf', label: 'Aktienrückkäufe', gruppe: 'cashflow', einheit: 'waehrung_usd_mio', statement: 'cash-flow-statement', slug: 'common-stock-repurchased' },
  { id: 'dividenden_gezahlt', feld: 'dividenden_gezahlt', label: 'Gezahlte Dividenden', gruppe: 'cashflow', einheit: 'waehrung_usd_mio', statement: 'cash-flow-statement', slug: 'common-stock-dividends-paid' },
  { id: 'akquisitionen', feld: 'akquisitionen', label: 'Akquisitionen (Cash)', gruppe: 'cashflow', einheit: 'waehrung_usd_mio', statement: 'cash-flow-statement', slug: 'cash-acquisitions' },
  { id: 'gesamtvermoegen', feld: 'gesamtvermoegen', label: 'Gesamtvermögen', gruppe: 'bilanz', einheit: 'waehrung_usd_mio', statement: 'balance-sheet', slug: 'total-assets' },
  { id: 'gesamtverbindlichkeiten', feld: 'gesamtverbindlichkeiten', label: 'Gesamtverbindlichkeiten', gruppe: 'bilanz', einheit: 'waehrung_usd_mio', statement: 'balance-sheet', slug: 'total-liabilities' },
  { id: 'eigenkapital', feld: 'eigenkapital', label: 'Eigenkapital', gruppe: 'bilanz', einheit: 'waehrung_usd_mio', statement: 'balance-sheet', slug: 'total-share-holder-equity' },
  { id: 'gesamtverschuldung', label: 'Gesamtverschuldung', gruppe: 'bilanz', einheit: 'waehrung_usd_mio', statement: 'balance-sheet', slug: 'total-debt' },
  { id: 'bargeld', feld: 'bargeld', label: 'Bargeld & Äquivalente', gruppe: 'bilanz', einheit: 'waehrung_usd_mio', statement: 'balance-sheet', slug: 'cash-on-hand' },
  { id: 'forderungen', feld: 'forderungen', label: 'Forderungen (netto)', gruppe: 'bilanz', einheit: 'waehrung_usd_mio', statement: 'balance-sheet', slug: 'receivables-total' },
  { id: 'vorraete', feld: 'vorraete', label: 'Vorräte', gruppe: 'bilanz', einheit: 'waehrung_usd_mio', statement: 'balance-sheet', slug: 'inventory' },
  { id: 'lieferverbindlichkeiten', feld: 'lieferverbindlichkeiten', label: 'Lieferverbindlichkeiten', gruppe: 'bilanz', einheit: 'waehrung_usd_mio', statement: 'balance-sheet', slug: 'accounts-payable' },
  { id: 'goodwill', feld: 'goodwill', label: 'Goodwill', gruppe: 'bilanz', einheit: 'waehrung_usd_mio', statement: 'balance-sheet', slug: 'goodwill' },
  { id: 'umlaufvermoegen', feld: 'umlaufvermoegen', label: 'Umlaufvermögen', gruppe: 'bilanz', einheit: 'waehrung_usd_mio', statement: 'balance-sheet', slug: 'total-current-assets' },
  { id: 'kurzfrist_verbindl', feld: 'kurzfrist_verbindl', label: 'Kurzfristige Verbindlichkeiten', gruppe: 'bilanz', einheit: 'waehrung_usd_mio', statement: 'balance-sheet', slug: 'total-current-liabilities' },
]

type Treffer = { wert: number; filed: string; periodenEnde: string }

const factsCache = new Map<number, { at: number; data: CompanyFactsJson | null }>()
const paketCache = new Map<string, { at: number; data: MacrotrendsFundamentalRoh | null }>()

function skalieren(feld: SecFeld, roh: number): number {
  if (feld === 'eps') return roh
  // SEC CompanyFacts units.shares und Währungs-Units sind immer unskaliert (Roh-Aktien / Roh-USD)
  if (feld === 'aktien') return roh / 1_000_000
  return roh / 1_000_000
}

function baueJahresLabels(facts: CompanyFactsJson): Map<string, number> {
  const enden: string[] = []
  for (const [namensraum, tags] of Object.entries(facts.facts ?? {})) {
    if (namensraum === 'dei') continue
    for (const tag of Object.values(tags)) {
      for (const [einheit, liste] of Object.entries(tag.units ?? {})) {
        if (!/^[A-Z]{3}$/.test(einheit)) continue
        for (const e of liste ?? []) {
          if (e.fp !== 'FY' || !e.end) continue
          if (!e.form || !JAHRESFORMULARE.has(e.form)) continue
          enden.push(e.end)
        }
      }
    }
  }
  if (enden.length === 0) return new Map()

  const monatsZaehler = new Map<number, number>()
  for (const ende of enden) {
    const monat = Number.parseInt(ende.slice(5, 7), 10)
    if (!Number.isFinite(monat)) continue
    monatsZaehler.set(monat, (monatsZaehler.get(monat) ?? 0) + 1)
  }
  let stichtagMonat = 12
  let max = 0
  for (const [monat, n] of monatsZaehler) {
    if (n > max) {
      max = n
      stichtagMonat = monat
    }
  }

  const passendZumStichtag = (ende: string): boolean => {
    const monat = Number.parseInt(ende.slice(5, 7), 10)
    const tag = Number.parseInt(ende.slice(8, 10), 10)
    if (!Number.isFinite(monat) || !Number.isFinite(tag)) return false
    if (monat === stichtagMonat) return true
    if (monat === (stichtagMonat % 12) + 1 && tag <= 7) return true
    if (monat === ((stichtagMonat + 10) % 12) + 1 && tag >= 24) return true
    return false
  }

  const kandidaten = [...new Set(enden)].filter(passendZumStichtag)
  const besteEnde = new Map<number, string>()
  for (const ende of kandidaten) {
    const jahr = Number.parseInt(ende.slice(0, 4), 10)
    if (!Number.isFinite(jahr)) continue
    const alt = besteEnde.get(jahr)
    if (alt == null || ende > alt) besteEnde.set(jahr, ende)
  }

  const labels = new Map<string, number>()
  for (const [jahr, ende] of besteEnde) labels.set(ende, jahr)
  return labels
}

function ermittleWaehrung(facts: CompanyFactsJson): string {
  const zaehler = new Map<string, number>()
  for (const namespace of Object.values(facts.facts ?? {})) {
    for (const tag of Object.values(namespace)) {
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

function einheitenFuerFeld(
  tagObj: { units?: Record<string, FactsUnit[]> } | undefined,
  feld: SecFeld,
  waehrung: string,
): FactsUnit[] {
  const units = tagObj?.units
  if (!units) return []
  if (feld === 'eps') {
    const keys = Object.keys(units).filter((k) => /\/shares/i.test(k))
    const preferred = keys.find((k) => k.toUpperCase().startsWith(`${waehrung}/`)) ?? keys[0]
    return preferred ? (units[preferred] ?? []) : []
  }
  if (feld === 'aktien') {
    if (units.shares?.length) return units.shares
    const keys = Object.keys(units).filter((k) => /share/i.test(k))
    return keys[0] ? (units[keys[0]!] ?? []) : []
  }
  return units[waehrung] ?? []
}

/** Stichtag ±16 Tage zählt als dasselbe Geschäftsjahr. Sonst fällt z. B. der 30. August weg, wenn das Label auf den 3. September liegt. */
function endeImLabel(end: string, labels: Map<string, number>): string | null {
  if (labels.has(end)) return end
  const ziel = Date.parse(end)
  if (!Number.isFinite(ziel)) return null
  let best: string | null = null
  let bestDiff = 17
  for (const ende of labels.keys()) {
    const d = Math.abs(Date.parse(ende) - ziel) / 86_400_000
    if (d < bestDiff) {
      bestDiff = d
      best = ende
    }
  }
  return bestDiff <= 16 ? best : null
}

function jahresreihe(
  facts: CompanyFactsJson,
  labels: Map<string, number>,
  waehrung: string,
  feld: SecFeld,
): Map<string, Treffer> {
  const out = new Map<string, Treffer>()
  const strom = STROMFELDER.has(feld)
  const negOk = NEGATIV_ERLAUBT.has(feld)

  for (const tag of TAG_KETTEN[feld]) {
    const perEnde = new Map<string, Treffer>()
    for (const namespace of Object.values(facts.facts ?? {})) {
      const liste = einheitenFuerFeld(namespace[tag], feld, waehrung)
      if (!liste.length) continue
      for (const e of liste) {
        if (!e.end || e.val == null || !Number.isFinite(e.val)) continue
        if (!e.form || !JAHRESFORMULARE.has(e.form)) continue
        if (strom) {
          if (feld === 'aktien' && !e.start) {
            if (e.fp && e.fp !== 'FY') continue
          } else {
            if (!e.start) continue
            const tage = (Date.parse(e.end) - Date.parse(e.start)) / 86_400_000
            if (tage < 330 || tage > 400) continue
          }
        } else if (e.start) {
          continue
        }
        const kanon = endeImLabel(e.end, labels)
        if (!kanon) continue
        if (!negOk && e.val < 0) continue
        const filed = e.filed ?? e.end
        const alt = perEnde.get(kanon)
        if (!alt || filed > alt.filed) {
          perEnde.set(kanon, { wert: skalieren(feld, e.val), filed, periodenEnde: kanon })
        }
      }
    }
    for (const [ende, treffer] of perEnde) {
      if (!out.has(ende)) out.set(ende, treffer)
    }
  }
  if (feld === 'aktien') {
    const faktoren = wendeAktienSplitsAn(out)
    // Speichern für konsistente EPS-Bereinigung im Aufrufer (via aktienSplitFaktoren)
    void faktoren
  }
  return out
}

function wendeAktienSplitsAn(reihe: Map<string, Treffer>): Map<string, number> {
  const faktorenMap = new Map<string, number>()
  const keys = [...reihe.keys()].sort()
  if (keys.length < 2) return faktorenMap
  const vals = keys.map((k) => reihe.get(k)!.wert)
  const { bereinigt, faktoren } = aktienreiheMitSplitFaktoren(vals)
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i]!
    const t = reihe.get(k)!
    reihe.set(k, { ...t, wert: Math.round(bereinigt[i]! * 1000) / 1000 })
    faktorenMap.set(k, faktoren[i]!)
  }
  return faktorenMap
}

type Rohfakt = {
  end: string
  start?: string
  val: number
  filed: string
  tage: number | null
  form: string
}

function sammleRohfakten(facts: CompanyFactsJson, waehrung: string, feld: SecFeld): Rohfakt[] {
  // Kurzfristige Schulden: CPLTD + ST Borrowings + CP addieren (nicht „erster Tag gewinnt“)
  if (feld === 'kurzfristigeSchulden') return sammleKurzfristigeSchulden(facts, waehrung)

  const out: Rohfakt[] = []
  const negOk = NEGATIV_ERLAUBT.has(feld)
  const belegt = new Set<string>()
  for (const tag of TAG_KETTEN[feld]) {
    const best = new Map<string, Rohfakt>()
    for (const namespace of Object.values(facts.facts ?? {})) {
      const liste = einheitenFuerFeld(namespace[tag], feld, waehrung)
      if (!liste.length) continue
      for (const e of liste) {
        if (!e.end || e.val == null || !Number.isFinite(e.val)) continue
        if (!e.form || (!JAHRESFORMULARE.has(e.form) && !QUARTALSFORMULARE.has(e.form))) continue
        if (!negOk && e.val < 0) continue
        const tage = e.start ? (Date.parse(e.end) - Date.parse(e.start)) / 86_400_000 : null
        const tageOk = tage != null && Number.isFinite(tage) ? tage : null
        const k = rohPrioKey(e.end, tageOk, e.form)
        const fakt: Rohfakt = {
          end: e.end,
          start: e.start,
          val: e.val,
          filed: e.filed ?? e.end,
          tage: tageOk,
          form: e.form,
        }
        const alt = best.get(k)
        if (!alt || fakt.filed > alt.filed) best.set(k, fakt)
      }
    }
    for (const [k, fakt] of best) {
      if (belegt.has(k)) continue
      belegt.add(k)
      out.push(fakt)
    }
  }
  return out
}

/** Additive ST-Debt-Tags; DebtCurrent nur wenn keine Teilleisten. */
const ST_DEBT_TEILE = [
  'LongTermDebtCurrent',
  'ShortTermBorrowings',
  'CommercialPaper',
  'ConvertibleDebtCurrent',
  'ConvertibleNotesPayableCurrent',
] as const
const ST_DEBT_FALLBACK = [
  'DebtCurrent',
  'LongTermDebtAndCapitalLeaseObligationsCurrent',
] as const

function besteInstantsProKey(
  facts: CompanyFactsJson,
  tag: string,
  waehrung: string,
): Map<string, Rohfakt> {
  const best = new Map<string, Rohfakt>()
  for (const namespace of Object.values(facts.facts ?? {})) {
    const liste = einheitenFuerFeld(namespace[tag], 'kurzfristigeSchulden', waehrung)
    if (!liste.length) continue
    for (const e of liste) {
      if (!e.end || e.val == null || !Number.isFinite(e.val) || e.val < 0) continue
      if (!e.form || (!JAHRESFORMULARE.has(e.form) && !QUARTALSFORMULARE.has(e.form))) continue
      if (e.start) continue
      const k = rohPrioKey(e.end, null, e.form)
      const fakt: Rohfakt = {
        end: e.end,
        val: e.val,
        filed: e.filed ?? e.end,
        tage: null,
        form: e.form,
      }
      const alt = best.get(k)
      if (!alt || fakt.filed > alt.filed) best.set(k, fakt)
    }
  }
  return best
}

function sammleKurzfristigeSchulden(facts: CompanyFactsJson, waehrung: string): Rohfakt[] {
  const teileMaps = ST_DEBT_TEILE.map((tag) => besteInstantsProKey(facts, tag, waehrung))
  const keys = new Set<string>()
  for (const m of teileMaps) for (const k of m.keys()) keys.add(k)

  const out = new Map<string, Rohfakt>()
  for (const k of keys) {
    let sum = 0
    let filed = ''
    let end = ''
    let form = ''
    let n = 0
    for (const m of teileMaps) {
      const t = m.get(k)
      if (!t) continue
      sum += t.val
      n++
      if (t.filed > filed) {
        filed = t.filed
        end = t.end
        form = t.form
      }
    }
    if (n > 0 && Number.isFinite(sum)) {
      out.set(k, { end, val: sum, filed, tage: null, form })
    }
  }

  for (const tag of ST_DEBT_FALLBACK) {
    for (const [k, fakt] of besteInstantsProKey(facts, tag, waehrung)) {
      if (out.has(k)) continue
      out.set(k, fakt)
    }
  }

  return [...out.values()]
}

function rohPrioKey(end: string, tage: number | null, form: string): string {
  const fam = form.startsWith('10-K') || form.startsWith('20-F') || form.startsWith('40-F') ? 'fy' : 'q'
  const bucket =
    tage == null ? 'inst' : tage < 140 ? 'q' : tage < 230 ? 'h1' : tage < 310 ? '9m' : 'fy'
  return `${end}|${fam}|${bucket}`
}

function besterRoh(liste: Rohfakt[]): Rohfakt | null {
  if (!liste.length) return null
  return liste.reduce((a, b) => (b.filed > a.filed ? b : a))
}

function setzeRaw(
  ziel: Map<string, { val: number; filed: string }>,
  end: string,
  val: number,
  filed: string,
) {
  if (!Number.isFinite(val)) return
  const alt = ziel.get(end)
  if (!alt || filed > alt.filed) ziel.set(end, { val, filed })
}

/** Bilanz-Stichtage (±10 Tage) auf GuV-Anker legen — eine Spalte pro Quartal. */
function snapReiheAufAnker(reihe: Map<string, Treffer>, anker: Map<string, Treffer>): void {
  const ankerEnds = [...anker.keys()]
  if (ankerEnds.length === 0) return
  const bewegungen: Array<{ von: string; nach: string; t: Treffer }> = []
  for (const [ende, t] of reihe) {
    if (anker.has(ende)) continue
    let best: string | null = null
    let bestDiff = Infinity
    for (const a of ankerEnds) {
      const d = Math.abs(Date.parse(a) - Date.parse(ende)) / 86_400_000
      if (d < bestDiff && d <= 10) {
        bestDiff = d
        best = a
      }
    }
    if (best) bewegungen.push({ von: ende, nach: best, t })
  }
  for (const { von, nach, t } of bewegungen) {
    reihe.delete(von)
    const alt = reihe.get(nach)
    if (!alt || t.filed > alt.filed) {
      reihe.set(nach, { ...t, periodenEnde: nach })
    }
  }
}

function quartalsreihe(facts: CompanyFactsJson, waehrung: string, feld: SecFeld): Map<string, Treffer> {
  const fakten = sammleRohfakten(facts, waehrung, feld)
  const raw = new Map<string, { val: number; filed: string }>()
  const strom = STROMFELDER.has(feld)
  const negOk = NEGATIV_ERLAUBT.has(feld)

  if (feld === 'aktien') {
    for (const f of fakten) {
      // Gewichtete Aktien: Quartal in 10-Q; Q4 oft nur in 10-K
      if (f.tage != null && f.tage >= 70 && f.tage <= 110) {
        if (QUARTALSFORMULARE.has(f.form) || JAHRESFORMULARE.has(f.form)) {
          setzeRaw(raw, f.end, f.val, f.filed)
        }
      } else if (f.tage == null && QUARTALSFORMULARE.has(f.form)) {
        setzeRaw(raw, f.end, f.val, f.filed)
      }
    }
    // Q4: kein 90-Tage-WAS in der 10-K → Jahres-WAS am FY-Ende als Näherung (für EPS=NI/WAS)
    for (const f of fakten) {
      if (!JAHRESFORMULARE.has(f.form)) continue
      if (f.tage == null || f.tage < 330 || f.tage > 400) continue
      if (!raw.has(f.end)) setzeRaw(raw, f.end, f.val, f.filed)
    }
  } else {
    for (const f of fakten) {
      if (strom) {
        // Echtes Quartal (≈90 Tage): 10-Q/6-K, Q4 oft nur in 10-K/20-F
        if (f.tage == null || f.tage < 70 || f.tage > 110) continue
        if (!QUARTALSFORMULARE.has(f.form) && !JAHRESFORMULARE.has(f.form)) continue
      } else {
        // Bilanz-Instant: 10-Q und 10-K (Q4/FY-Ende nur in 10-K)
        if (f.tage != null) continue
        if (!QUARTALSFORMULARE.has(f.form) && !JAHRESFORMULARE.has(f.form)) continue
      }
      setzeRaw(raw, f.end, f.val, f.filed)
    }

    if (YTD_DIFFERENZ.has(feld)) {
      const byStart = new Map<string, Rohfakt[]>()
      for (const f of fakten) {
        if (f.tage == null || !f.start) continue
        const arr = byStart.get(f.start) ?? []
        arr.push(f)
        byStart.set(f.start, arr)
      }
      for (const [, liste] of byStart) {
        // Interim nur aus 10-Q/6-K; FY nur aus 10-K/20-F — sonst YTD/FY-Mix
        const q1f = besterRoh(
          liste.filter((f) => QUARTALSFORMULARE.has(f.form) && f.tage! >= 70 && f.tage! <= 110),
        )
        const h1f = besterRoh(
          liste.filter((f) => QUARTALSFORMULARE.has(f.form) && f.tage! >= 160 && f.tage! <= 200),
        )
        const m9f = besterRoh(
          liste.filter((f) => QUARTALSFORMULARE.has(f.form) && f.tage! >= 250 && f.tage! <= 290),
        )
        const fyf = besterRoh(
          liste.filter((f) => JAHRESFORMULARE.has(f.form) && f.tage! >= 330 && f.tage! <= 400),
        )

        const q1 = q1f ? (raw.get(q1f.end)?.val ?? q1f.val) : null
        if (q1f && !raw.has(q1f.end)) setzeRaw(raw, q1f.end, q1f.val, q1f.filed)

        // Echtes Quartal am H1-Ende hat Vorrang vor H1−Q1
        let q2: number | null = h1f ? (raw.get(h1f.end)?.val ?? null) : null
        if (q2 == null && h1f && q1 != null) {
          const diff = h1f.val - q1
          if (Number.isFinite(diff) && (negOk || diff >= 0 || feld === 'capex' || ABFLUSS.has(feld))) {
            q2 = diff
            setzeRaw(raw, h1f.end, q2, h1f.filed)
          }
        }

        let q3: number | null = m9f ? (raw.get(m9f.end)?.val ?? null) : null
        if (q3 == null && m9f) {
          let diff: number | null = null
          if (q1 != null && q2 != null) diff = m9f.val - q1 - q2
          else if (h1f) diff = m9f.val - h1f.val
          if (
            diff != null &&
            Number.isFinite(diff) &&
            (negOk || diff >= 0 || feld === 'capex' || ABFLUSS.has(feld))
          ) {
            q3 = diff
            setzeRaw(raw, m9f.end, q3, m9f.filed)
          }
        }

        if (fyf && !raw.has(fyf.end)) {
          let q4: number | null = null
          if (m9f) q4 = fyf.val - m9f.val
          else if (q1 != null && q2 != null && q3 != null) q4 = fyf.val - q1 - q2 - q3
          if (
            q4 != null &&
            Number.isFinite(q4) &&
            (negOk || q4 >= 0 || feld === 'capex' || ABFLUSS.has(feld))
          ) {
            setzeRaw(raw, fyf.end, q4, fyf.filed)
          }
        }
      }
    }
  }

  const out = new Map<string, Treffer>()
  for (const [end, t] of raw) {
    out.set(end, { wert: skalieren(feld, t.val), filed: t.filed, periodenEnde: end })
  }
  if (feld === 'aktien') wendeAktienSplitsAn(out)
  return out
}

function vorzeichen(feld: SecFeld, wert: number): number {
  if (!ABFLUSS.has(feld)) return wert
  return wert <= 0 ? wert : -Math.abs(wert)
}

async function ladeFacts(cik: number): Promise<CompanyFactsJson | null> {
  const hit = factsCache.get(cik)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data
  try {
    const res = await secFetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${padCik(cik)}.json`)
    if (!res.ok) {
      factsCache.set(cik, { at: Date.now(), data: null })
      return null
    }
    const facts = (await leseAlsJson<CompanyFactsJson>(res)) ?? null
    factsCache.set(cik, { at: Date.now(), data: facts })
    return facts
  } catch {
    factsCache.set(cik, { at: Date.now(), data: null })
    return null
  }
}

function bauePerioden(isoListe: string[], mitTtm: boolean, frequenz?: FundamentalFrequenz): FundamentalPeriode[] {
  const perioden: FundamentalPeriode[] = isoListe.map((iso) => ({
    iso,
    label: formatFundamentalPeriodeLabel(iso, frequenz),
  }))
  if (mitTtm) perioden.push({ iso: FUNDAMENTAL_TTM_KEY, label: 'TTM', istLtm: true })
  return perioden
}

function werteAusReihe(
  reihe: Map<string, Treffer> | undefined,
  feld: SecFeld | undefined,
  isoListe: string[],
  ttm: number | null,
): Record<string, number | null> {
  const out: Record<string, number | null> = {}
  for (const iso of isoListe) {
    const t = reihe?.get(iso)
    out[iso] = t != null && feld ? vorzeichen(feld, t.wert) : t?.wert ?? null
  }
  if (ttm !== undefined) out[FUNDAMENTAL_TTM_KEY] = ttm
  return out
}

function ttmAusQuartalen(
  reihe: Map<string, Treffer>,
  feld: SecFeld | undefined,
  modus: 'sum' | 'last',
  /** Neuestes GuV-Anker-ISO (z. B. Umsatz) — verwirft TTM aus uralten Quartalen. */
  ankerIso?: string | null,
): number | null {
  const sortiert = [...reihe.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  if (sortiert.length === 0) return null
  if (modus !== 'sum') {
    const last = sortiert[sortiert.length - 1]
    if (!last) return null
    if (ankerIso) {
      // Gerichtet prüfen: ein Quartal NACH dem letzten 10-K ist neuer (gut!), nicht veraltet.
      const alterVsAnker = (Date.parse(ankerIso) - Date.parse(last[0])) / 86_400_000
      if (alterVsAnker > 400) return null
    }
    return feld ? vorzeichen(feld, last[1].wert) : last[1].wert
  }
  const letzte = sortiert.slice(-4)
  if (letzte.length < 4) return null
  // Folgequartale: Abstand je ~60–130 Tage (kein Lücken-TTM aus Q1+Q2+Q3+Q1)
  for (let i = 1; i < letzte.length; i++) {
    const gap =
      (Date.parse(letzte[i]![0]) - Date.parse(letzte[i - 1]![0])) / 86_400_000
    if (gap < 60 || gap > 130) return null
  }
  const span =
    (Date.parse(letzte[letzte.length - 1]![0]) - Date.parse(letzte[0]![0])) / 86_400_000
  if (span < 250 || span > 420) return null
  // Kein „TTM“ aus 2019-Quartalen neben 2025-Umsatz (z. B. TMO ohne aktuelle GrossProfit-Tags).
  // Aber Quartale NACH dem letzten 10-K (z. B. Q3 2026 nach FY2025 = -273d) sind AKTUELL!
  const neuestesQ = letzte[letzte.length - 1]![0]
  if (ankerIso) {
    const alterVsAnker = (Date.parse(ankerIso) - Date.parse(neuestesQ)) / 86_400_000
    if (alterVsAnker > 200) return null
  }
  const alterTage = (Date.now() - Date.parse(neuestesQ)) / 86_400_000
  if (alterTage > 450) return null
  let sum = 0
  for (const [, t] of letzte) sum += feld ? vorzeichen(feld, t.wert) : t.wert
  return sum
}

/** SG&A: fehlende Perioden = Selling & Marketing + G&A (nie nur eine Teilleiste). */
function ergaenzeSgaAusTeilen(
  sga: Map<string, Treffer>,
  verkauf: Map<string, Treffer> | undefined,
  verwaltung: Map<string, Treffer> | undefined,
): void {
  if (!verkauf && !verwaltung) return
  const ends = new Set<string>()
  for (const e of verkauf?.keys() ?? []) ends.add(e)
  for (const e of verwaltung?.keys() ?? []) ends.add(e)
  for (const ende of ends) {
    if (sga.has(ende)) continue
    const a = verkauf?.get(ende)
    const b = verwaltung?.get(ende)
    if (a == null && b == null) continue
    const wert = (a?.wert ?? 0) + (b?.wert ?? 0)
    const filed = [a?.filed, b?.filed].filter(Boolean).sort().at(-1) ?? ende
    sga.set(ende, { wert, filed, periodenEnde: ende })
  }
}

function ratioPct(a: number | null, b: number | null): number | null {
  if (a == null || b == null || !(b > 0) || !Number.isFinite(a)) return null
  return (a / b) * 100
}

function ratio(a: number | null, b: number | null): number | null {
  if (a == null || b == null || !(b > 0) || !Number.isFinite(a)) return null
  return a / b
}

/** Durchschnitt Bestand t / t−1 (ROE/ROA-Standard). */
function durchschnittBestand(
  zeile: FundamentalMetrikZeile | undefined,
  iso: string,
  isoListe: string[],
): number | null {
  const cur = zeile?.werte[iso] ?? null
  if (iso === FUNDAMENTAL_TTM_KEY) {
    const a = isoListe.length >= 1 ? (zeile?.werte[isoListe[isoListe.length - 1]!] ?? null) : null
    const b = isoListe.length >= 2 ? (zeile?.werte[isoListe[isoListe.length - 2]!] ?? null) : null
    if (a != null && b != null) return (a + b) / 2
    return a ?? cur
  }
  const idx = isoListe.indexOf(iso)
  const prev = idx > 0 ? (zeile?.werte[isoListe[idx - 1]!] ?? null) : null
  if (prev != null && cur != null) return (prev + cur) / 2
  return cur
}

function zaehle(zeile: FundamentalMetrikZeile | undefined, isoListe: string[]): number {
  if (!zeile) return 0
  return isoListe.filter((iso) => {
    const v = zeile.werte[iso]
    return v != null && Number.isFinite(v)
  }).length
}

/**
 * Ergänzt `bargeld` um `MarketableSecuritiesCurrent` / `ShortTermInvestments`,
 * ausschließlich in Perioden, die NICHT bereits über den kombinierten Tag
 * `CashCashEquivalentsAndShortTermInvestments` gefüllt wurden (verhindert Doppelzählung
 * und schließt die 80–95%-Cash-Einbrüche bei Tech-/Growth-Werten).
 */
function ergaenzeBargeldUmKurzfristigeAnlagen(
  facts: CompanyFactsJson,
  waehrung: string,
  labels: Map<string, number>,
  bargeld: Map<string, Treffer> | undefined,
  nurCash: Map<string, Treffer> | undefined,
  anlagen: Map<string, Treffer> | undefined,
  quartal: boolean,
): void {
  if (!bargeld || !nurCash || !anlagen || anlagen.size === 0) return
  const kombiniert = quartal
    ? new Set<string>()
    : (() => {
        const set = new Set<string>()
        for (const namespace of Object.values(facts.facts ?? {})) {
          const liste = einheitenFuerFeld(
            namespace.CashCashEquivalentsAndShortTermInvestments,
            'bargeld',
            waehrung,
          )
          for (const e of liste) {
            if (!e.end || e.val == null || !Number.isFinite(e.val) || e.start) continue
            if (!e.form || !JAHRESFORMULARE.has(e.form)) continue
            const kanon = endeImLabel(e.end, labels)
            if (kanon) set.add(kanon)
          }
        }
        return set
      })()

  for (const [iso, sec] of anlagen) {
    if (kombiniert.has(iso)) continue
    const cashOnly = nurCash.get(iso)
    const cur = bargeld.get(iso)
    if (!cashOnly || !cur) continue
    // Nur addieren, wenn der bisherige Wert wirklich nur dem reinen Cash-Wert entspricht (±1%)
    if (Math.abs(cur.wert - cashOnly.wert) > Math.max(0.5, Math.abs(cashOnly.wert) * 0.01)) continue
    if (sec.wert <= 0) continue
    bargeld.set(iso, {
      ...cur,
      wert: cur.wert + sec.wert,
    })
  }
}

type SubmissionsJson = {
  filings?: {
    recent?: { form?: string[]; filingDate?: string[]; reportDate?: string[]; accessionNumber?: string[] }
    files?: Array<{ name?: string; filingFrom?: string; filingTo?: string }>
  }
}

function findeLueckenJahreFuerCapex(
  labels: Map<string, number>,
  capex: Map<string, Treffer>,
  umsatz: Map<string, Treffer>,
): number[] {
  const capexJahre = [...capex.keys()].map((iso) => labels.get(iso) ?? Number(iso.slice(0, 4))).filter(Number.isFinite)
  const umsatzJahre = [...umsatz.keys()].map((iso) => labels.get(iso) ?? Number(iso.slice(0, 4))).filter(Number.isFinite)
  if (!umsatzJahre.length) return []
  const minJahr = capexJahre.length ? Math.min(...capexJahre) : Math.max(Math.min(...umsatzJahre), new Date().getUTCFullYear() - 12)
  const maxJahr = Math.max(...umsatzJahre, ...(capexJahre.length ? capexJahre : [0]))
  const vorhanden = new Set(capexJahre)
  const fehlend: number[] = []
  for (let y = minJahr; y <= maxJahr; y++) {
    if (!vorhanden.has(y)) fehlend.push(y)
  }
  return fehlend
}

function parseHtmlCellNumber(raw: string): number | null {
  const cleaned = raw
    // Legacy SEC XBRL R*.htm bettet den Tag-Namen in einem versteckten <span style="display:none"> ein
    .replace(/<span[^>]*display\s*:\s*none[^>]*>[\s\S]*?<\/span>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;|&#xA0;/gi, ' ')
    .replace(/[$€£¥,]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned || cleaned === '—' || cleaned === '-' || cleaned === '–') return null
  const neg = /^\(.*\)$/.test(cleaned)
  const numStr = cleaned.replace(/[()]/g, '').trim()
  if (!/^-?\d+(?:\.\d+)?$/.test(numStr)) return null
  const val = Number(numStr)
  if (!Number.isFinite(val)) return null
  return neg ? -Math.abs(val) : val
}

function parseCashFlowCapexFromRHtml(html: string): Map<number, number> {
  const out = new Map<number, number>()
  // Einheit aus Tabellen-Kopf erkennen
  const headerText = html.slice(0, 6000).replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ')
  const scaleToMio = /in\s+thousands/i.test(headerText)
    ? 0.001
    : /in\s+billions/i.test(headerText)
      ? 1000
      : /in\s+millions/i.test(headerText)
        ? 1
        : 0.000001

  const rows = [...html.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((m) => m[0])
  let years: number[] = []
  for (const row of rows.slice(0, 6)) {
    const thMatches = [...row.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/gi)].map((m) =>
      m[1]!.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ').trim(),
    )
    const foundYears = thMatches
      .map((t) => t.match(/\b(20\d{2})\b/)?.[1])
      .filter((y): y is string => Boolean(y))
      .map(Number)
    if (foundYears.length >= 2) {
      years = foundYears
      break
    }
  }
  if (!years.length) return out

  const CAPEX_LINE_RE =
    /(?:purchases?|additions?|payments?)\s+(?:related\s+to|of|for)\s+(?:property(?:\s*,?\s*plant)?\s+and\s+equipment|productive\s+assets)|capital\s+expenditures?/i
  const EXCLUDE_LINE_RE =
    /(?:incurred\s+but\s+not\s+yet\s+paid|principal\s+payments|proceeds|disposal|sale\s+of|non-?cash|accrued|lease\s+payments|software\s+development|deferred|interest|tax|supplemental)/i

  for (const row of rows) {
    const cells = [...row.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((m) => m[1]!)
    if (cells.length < years.length + 1) continue
    const label = cells[0]!.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ').trim()
    if (!label || !CAPEX_LINE_RE.test(label) || EXCLUDE_LINE_RE.test(label)) continue
    const valCells = cells.slice(1, 1 + years.length)
    for (let i = 0; i < years.length; i++) {
      const yr = years[i]!
      const num = parseHtmlCellNumber(valCells[i] ?? '')
      if (num == null) continue
      const mio = Math.abs(num) * scaleToMio
      if (!Number.isFinite(mio) || mio <= 0) continue
      if (!out.has(yr)) out.set(yr, mio)
    }
    if (out.size >= years.length) break
  }
  return out
}

/**
 * Füllt fehlende CapEx-Jahre aus offiziellen SEC 10-K Cash-Flow-Statement-Tabellen (`FilingSummary.xml` -> `R*.htm`),
 * wenn Firmen in älteren 10-Ks Custom-XBRL-Extension-Tags genutzt haben (die in CompanyFacts fehlen).
 */
async function ergaenzeCapexAusSec10kCashFlow(
  cik: number,
  labels: Map<string, number>,
  capex: Map<string, Treffer>,
  umsatz: Map<string, Treffer>,
): Promise<void> {
  const fehlend = findeLueckenJahreFuerCapex(labels, capex, umsatz)
  if (fehlend.length === 0) return

  const isoFuerJahr = new Map<number, string>()
  for (const [iso, yr] of labels) isoFuerJahr.set(yr, iso)

  const subRes = await secFetch(`https://data.sec.gov/submissions/CIK${padCik(cik)}.json`).catch(() => null)
  if (!subRes?.ok) return
  const sub = (await leseAlsJson<SubmissionsJson>(subRes)) ?? null
  if (!sub?.filings?.recent) return

  const ks: Array<{ reportDate: string; reportYear: number; acc: string; filed: string }> = []
  const pushFromBlock = (blk?: { form?: string[]; filingDate?: string[]; reportDate?: string[]; accessionNumber?: string[] }) => {
    const forms = blk?.form ?? []
    for (let i = 0; i < forms.length; i++) {
      if (forms[i] !== '10-K') continue
      const reportDate = blk?.reportDate?.[i] ?? ''
      const acc = blk?.accessionNumber?.[i] ?? ''
      const filed = blk?.filingDate?.[i] ?? reportDate
      const reportYear = Number(reportDate.slice(0, 4))
      if (!acc || !Number.isFinite(reportYear) || reportYear < 2005) continue
      ks.push({ reportDate, reportYear, acc, filed })
    }
  }
  pushFromBlock(sub.filings.recent)

  const minFehlend = Math.min(...fehlend)
  const oldestRecent = ks.length ? Math.min(...ks.map((k) => k.reportYear)) : 9999
  if (minFehlend < oldestRecent && sub.filings.files?.length) {
    for (const f of sub.filings.files) {
      if (!f.name || (f.filingTo && Number(f.filingTo.slice(0, 4)) < minFehlend)) continue
      const aRes = await secFetch(`https://data.sec.gov/submissions/${f.name}`).catch(() => null)
      if (!aRes?.ok) continue
      const a = (await leseAlsJson<{ form?: string[]; filingDate?: string[]; reportDate?: string[]; accessionNumber?: string[] }>(aRes)) ?? null
      if (a) pushFromBlock(a)
    }
  }

  // Deduplizieren pro reportYear (neuestes Filing) und absteigend sortieren
  const byYr = new Map<number, { reportDate: string; reportYear: number; acc: string; filed: string }>()
  for (const k of ks) {
    const alt = byYr.get(k.reportYear)
    if (!alt || k.filed > alt.filed) byYr.set(k.reportYear, k)
  }

  // Greedy minimale 10-K-Auswahl (jedes 10-K deckt [yr-2, yr-1, yr] ab)
  const offen = new Set(fehlend)
  const gewaehlt: Array<{ reportDate: string; reportYear: number; acc: string; filed: string }> = []
  const sortiert = [...byYr.values()].sort((a, b) => b.reportYear - a.reportYear)
  while (offen.size > 0 && gewaehlt.length < 5) {
    let bester: (typeof sortiert)[number] | null = null
    let bestHits = 0
    for (const k of sortiert) {
      const hits = [k.reportYear, k.reportYear - 1, k.reportYear - 2].filter((y) => offen.has(y)).length
      if (hits > bestHits) {
        bestHits = hits
        bester = k
      }
    }
    if (!bester || bestHits === 0) break
    gewaehlt.push(bester)
    for (const y of [bester.reportYear, bester.reportYear - 1, bester.reportYear - 2]) offen.delete(y)
  }

  for (const k of gewaehlt) {
    const accNoDash = k.acc.replace(/-/g, '')
    const base = `https://www.sec.gov/Archives/edgar/data/${cik}/${accNoDash}`
    const fsRes = await secFetch(`${base}/FilingSummary.xml`).catch(() => null)
    if (!fsRes?.ok) continue
    const xml = await fsRes.text().catch(() => '')
    const cf = [...xml.matchAll(/<Report[\s\S]*?<\/Report>/g)].find(
      (m) => /cash\s*flow/i.test(m[0]) && !/parenthetical|supplemental/i.test(m[0]),
    )
    const htmlFile = cf?.[0].match(/<HtmlFileName>([^<]+)<\/HtmlFileName>/)?.[1]
    if (!htmlFile) continue
    const cfRes = await secFetch(`${base}/${htmlFile}`).catch(() => null)
    if (!cfRes?.ok) continue
    const cfHtml = await cfRes.text().catch(() => '')
    const parsed = parseCashFlowCapexFromRHtml(cfHtml)
    for (const [yr, mioAbs] of parsed) {
      const iso = isoFuerJahr.get(yr)
      if (!iso || capex.has(iso)) continue
      capex.set(iso, { wert: mioAbs, filed: k.filed, periodenEnde: iso })
    }
  }
}

export async function ladeSecFundamentaldaten(
  ident: MacrotrendsIdent,
  frequenz: FundamentalFrequenz = 'jahr',
): Promise<MacrotrendsFundamentalRoh | null> {
  // v3: gerichteter TTM-Frischheitscheck + Split-Faktoren für EPS + erweiterte SEC-Tags + Lease-Gesamt
  const cacheKey = `v3|${ident.ticker}|${frequenz}`
  const hit = paketCache.get(cacheKey)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data

  const merke = (data: MacrotrendsFundamentalRoh | null) => {
    paketCache.set(cacheKey, { at: Date.now(), data })
    return data
  }

  const cik = await cikFuerTicker(ident.ticker)
  if (!cik) return merke(null)
  const facts = await ladeFacts(cik)
  if (!facts?.facts) return merke(null)

  const waehrung = ermittleWaehrung(facts)
  const quartal = frequenz === 'quartal'
  const labels = quartal ? new Map<string, number>() : baueJahresLabels(facts)
  if (!quartal && labels.size === 0) return merke(null)

  const reihen = new Map<SecFeld, Map<string, Treffer>>()
  for (const feld of Object.keys(TAG_KETTEN) as SecFeld[]) {
    reihen.set(feld, quartal ? quartalsreihe(facts, waehrung, feld) : jahresreihe(facts, labels, waehrung, feld))
  }
  const sgaReihe = reihen.get('sga')
  if (sgaReihe) {
    ergaenzeSgaAusTeilen(sgaReihe, reihen.get('sga_verkauf'), reihen.get('sga_verwaltung'))
  }
  // Bargeld: wenn nur CashAndCashEquivalents vorhanden (ohne Kombinierten Tag), MarketableSecuritiesCurrent addieren
  ergaenzeBargeldUmKurzfristigeAnlagen(
    facts,
    waehrung,
    labels,
    reihen.get('bargeld'),
    reihen.get('bargeld_nur_cash'),
    reihen.get('kurzfristige_anlagen'),
    quartal,
  )
  // CapEx-Lücken durch Custom-XBRL-Extension-Tags (z. B. nvda:PurchasesOfPropertyAndEquipmentAndIntangibleAssets)
  // deterministisch aus den offiziellen SEC 10-K Cash-Flow-Statement-Tabellen (FilingSummary.xml -> R*.htm) füllen.
  if (!quartal) {
    const capexReihe = reihen.get('capex')
    const umsatzRef = reihen.get('umsatz')
    if (capexReihe && umsatzRef) {
      await ergaenzeCapexAusSec10kCashFlow(cik, labels, capexReihe, umsatzRef)
    }
  }
  const umsatzReihe = reihen.get('umsatz')
  const ebitReihe = reihen.get('ebit')
  // Gross-vs-Net für Jahr und Quartal (ASC-606-Klasse)
  if (umsatzReihe && ebitReihe) {
    wendeUmsatzGrossVsNetAufTreffer(umsatzReihe, ebitReihe)
  }

  // Quartal: Perioden-Achse an GuV-Umsatz (keine Orphan-Spalten aus Bilanz-Instants)
  const isoSet = new Set<string>()
  if (quartal) {
    const anker =
      umsatzReihe && umsatzReihe.size > 0
        ? umsatzReihe
        : reihen.get('nettogewinn') && reihen.get('nettogewinn')!.size > 0
          ? reihen.get('nettogewinn')!
          : reihen.get('eps')
    if (anker && anker.size > 0) {
      for (const ende of anker.keys()) isoSet.add(ende)
      // Bilanz-Werte auf nächstgelegenen GuV-Stichtag (±10d) legen
      for (const reihe of reihen.values()) {
        if (reihe === anker) continue
        snapReiheAufAnker(reihe, anker)
      }
    } else {
      for (const reihe of reihen.values()) for (const ende of reihe.keys()) isoSet.add(ende)
    }
  } else {
    for (const reihe of reihen.values()) for (const ende of reihe.keys()) isoSet.add(ende)
  }
  // Früher: Quartal auch slice(-16) → nur ~4 Jahre. Jahr und Quartal gleiche Kalender-Tiefe (bis 40J).
  const isoListe = [...isoSet].sort().slice(quartal ? -SEC_HIST_QUARTALE : -SEC_HIST_JAHRE)
  if (isoListe.length < (quartal ? 4 : 6)) return merke(null)

  const mitTtm = frequenz === 'jahr'
  const perioden = bauePerioden(isoListe, mitTtm, frequenz)
  const zeilen: FundamentalMetrikZeile[] = []
  const umsatzAnkerIso = [...(reihen.get('umsatz')?.keys() ?? [])].sort().at(-1) ?? isoListe.at(-1) ?? null

  const quartalCache = new Map<SecFeld, Map<string, Treffer>>()
  const holeQuartalsReihe = (feld: SecFeld): Map<string, Treffer> => {
    const cached = quartalCache.get(feld)
    if (cached) return cached
    const r = quartalsreihe(facts, waehrung, feld)
    quartalCache.set(feld, r)
    return r
  }
  let quartalAnkerIso: string | null = umsatzAnkerIso
  if (mitTtm) {
    const qUmsatz = holeQuartalsReihe('umsatz')
    const qEbit = holeQuartalsReihe('ebit')
    wendeUmsatzGrossVsNetAufTreffer(qUmsatz, qEbit)
    const qSga = holeQuartalsReihe('sga')
    ergaenzeSgaAusTeilen(qSga, holeQuartalsReihe('sga_verkauf'), holeQuartalsReihe('sga_verwaltung'))
    quartalAnkerIso = [...qUmsatz.keys()].sort().at(-1) ?? umsatzAnkerIso
  }

  for (const def of ZEILEN) {
    if (def.id === 'ebitda' || def.id === 'gesamtverschuldung') continue
    if (!def.feld) continue
    // Hilfsfelder nur intern (SG&A-Teile, Cash-Teile) — nicht als Chart-Zeile
    if (
      def.feld === 'sga_verkauf' ||
      def.feld === 'sga_verwaltung' ||
      def.feld === 'bargeld_nur_cash' ||
      def.feld === 'kurzfristige_anlagen'
    ) continue
    const reihe = reihen.get(def.feld)
    const ttm = mitTtm
      ? ttmAusQuartalen(
          holeQuartalsReihe(def.feld),
          def.feld,
          TTM_SUMME.has(def.feld) ? 'sum' : 'last',
          quartalAnkerIso,
        )
      : null
    const werte = werteAusReihe(reihe, def.feld, isoListe, ttm)
    // Additives TTM nicht mit letztem GJ auffüllen — sonst FCF-TTM = GJ und NI-TTM = 4Q.
    if (mitTtm && werte[FUNDAMENTAL_TTM_KEY] == null && !TTM_SUMME.has(def.feld)) {
      const last = [...isoListe].reverse().find((iso) => werte[iso] != null)
      if (last) werte[FUNDAMENTAL_TTM_KEY] = werte[last] ?? null
    }
    zeilen.push({
      id: def.id,
      label: def.label,
      gruppe: def.gruppe,
      einheit: def.einheit,
      werte,
      macrotrendsSlug: def.slug,
      macrotrendsStatement: def.statement,
    })
  }

  const bruttoZeile = zeilen.find((z) => z.id === 'bruttogewinn')
  const umsatzVorab = zeilen.find((z) => z.id === 'umsatz')
  if (bruttoZeile && umsatzVorab) {
    const cogsReihe = reihen.get('cogs')
    for (const iso of [...isoListe, ...(mitTtm ? [FUNDAMENTAL_TTM_KEY] : [])]) {
      if (bruttoZeile.werte[iso] != null) continue
      const u = umsatzVorab.werte[iso]
      const c =
        iso === FUNDAMENTAL_TTM_KEY
          ? ttmAusQuartalen(holeQuartalsReihe('cogs'), 'cogs', 'sum', quartalAnkerIso)
          : cogsReihe?.get(iso)
            ? vorzeichen('cogs', cogsReihe.get(iso)!.wert)
            : null
      if (u != null && c != null) bruttoZeile.werte[iso] = u - Math.abs(c)
    }
    // Nach Gross→Net-Umsatz: Bruttogewinn darf Umsatz nicht übersteigen
    for (const iso of [...isoListe, ...(mitTtm ? [FUNDAMENTAL_TTM_KEY] : [])]) {
      const u = umsatzVorab.werte[iso]
      const b = bruttoZeile.werte[iso]
      if (u == null || b == null || !(b > u)) continue
      const c =
        iso === FUNDAMENTAL_TTM_KEY
          ? ttmAusQuartalen(holeQuartalsReihe('cogs'), 'cogs', 'sum', quartalAnkerIso)
          : cogsReihe?.get(iso)
            ? vorzeichen('cogs', cogsReihe.get(iso)!.wert)
            : null
      bruttoZeile.werte[iso] = c != null ? u - Math.abs(c) : null
    }
  }

  const ebit = zeilen.find((z) => z.id === 'ebit')
  const da = zeilen.find((z) => z.id === 'da')

  /**
   * Emittenten ohne OperatingIncomeLoss-Tag (z. B. Zoetis): EBIT aus
   * Bruttogewinn − SG&A − R&D (± D&A) ableiten — Jahr und Quartal.
   */
  if (ebit && bruttoZeile) {
    const sgaZeile = zeilen.find((z) => z.id === 'sga')
    const rdZeile = zeilen.find((z) => z.id === 'rd')
    const isos = [...isoListe, ...(mitTtm ? [FUNDAMENTAL_TTM_KEY] : [])]
    for (const iso of isos) {
      if (ebit.werte[iso] != null && Number.isFinite(ebit.werte[iso]!)) continue
      const bg = bruttoZeile.werte[iso]
      const sga = sgaZeile?.werte[iso]
      // Ohne SG&A wäre EBIT ≈ Bruttogewinn — systematisch zu hoch
      if (bg == null || sga == null || !Number.isFinite(bg) || !Number.isFinite(sga)) continue
      const rd = rdZeile?.werte[iso]
      const dep = da?.werte[iso]
      let est = bg - Math.abs(sga)
      if (rd != null && Number.isFinite(rd)) est -= Math.abs(rd)
      // D&A nur abziehen wenn wahrscheinlich unter dem Brutto (nicht schon in COGS).
      // Wenn |DA| > 35 % von (Gross−OpEx), ist Doppelzählung wahrscheinlicher.
      if (dep != null && Number.isFinite(dep) && est > 0) {
        const daAbs = Math.abs(dep)
        if (daAbs / est <= 0.35) est -= daAbs
      }
      if (!Number.isFinite(est)) continue
      ebit.werte[iso] = Math.round(est * 1000) / 1000
    }
  }

  const ebitdaWerte: Record<string, number | null> = {}
  for (const iso of [...isoListe, ...(mitTtm ? [FUNDAMENTAL_TTM_KEY] : [])]) {
    const e = ebit?.werte[iso]
    const d = da?.werte[iso]
    ebitdaWerte[iso] = e != null && d != null ? e + Math.abs(d) : e ?? null
  }
  zeilen.splice(2, 0, {
    id: 'ebitda',
    label: 'EBITDA',
    gruppe: 'finanzdaten',
    einheit: 'waehrung_usd_mio',
    werte: ebitdaWerte,
    macrotrendsSlug: 'ebitda',
    macrotrendsStatement: 'income-statement',
  })

  const ltWerte = werteAusReihe(
    reihen.get('langfristigeSchulden'),
    'langfristigeSchulden',
    isoListe,
    mitTtm
      ? ttmAusQuartalen(holeQuartalsReihe('langfristigeSchulden'), 'langfristigeSchulden', 'last', quartalAnkerIso)
      : null,
  )
  const stWerte = werteAusReihe(
    reihen.get('kurzfristigeSchulden'),
    'kurzfristigeSchulden',
    isoListe,
    mitTtm
      ? ttmAusQuartalen(holeQuartalsReihe('kurzfristigeSchulden'), 'kurzfristigeSchulden', 'last', quartalAnkerIso)
      : null,
  )
  const leaseLt = werteAusReihe(
    reihen.get('leaseLangfristig'),
    'leaseLangfristig',
    isoListe,
    mitTtm
      ? ttmAusQuartalen(holeQuartalsReihe('leaseLangfristig'), 'leaseLangfristig', 'last', quartalAnkerIso)
      : null,
  )
  const leaseSt = werteAusReihe(
    reihen.get('leaseKurzfristig'),
    'leaseKurzfristig',
    isoListe,
    mitTtm
      ? ttmAusQuartalen(holeQuartalsReihe('leaseKurzfristig'), 'leaseKurzfristig', 'last', quartalAnkerIso)
      : null,
  )
  const leaseGesamt = werteAusReihe(
    reihen.get('leaseGesamt'),
    'leaseGesamt',
    isoListe,
    mitTtm
      ? ttmAusQuartalen(holeQuartalsReihe('leaseGesamt'), 'leaseGesamt', 'last', quartalAnkerIso)
      : null,
  )
  const debtWerte: Record<string, number | null> = {}
  for (const iso of [...isoListe, ...(mitTtm ? [FUNDAMENTAL_TTM_KEY] : [])]) {
    const lt = ltWerte[iso]
    const st = stWerte[iso]
    const lLt = leaseLt[iso]
    const lSt = leaseSt[iso]
    const lGes = leaseGesamt[iso]
    const leaseTotal =
      lLt != null && lSt != null
        ? lLt + lSt
        : lGes != null && (lLt == null || lGes >= lLt)
          ? lGes
          : lLt != null || lSt != null
            ? (lLt ?? 0) + (lSt ?? 0)
            : null
    if (lt == null && st == null && leaseTotal == null) debtWerte[iso] = null
    else debtWerte[iso] = (lt ?? 0) + (st ?? 0) + (leaseTotal ?? 0)
  }
  zeilen.push({
    id: 'gesamtverschuldung',
    label: 'Gesamtverschuldung',
    gruppe: 'bilanz',
    einheit: 'waehrung_usd_mio',
    werte: debtWerte,
    macrotrendsSlug: 'total-debt',
    macrotrendsStatement: 'balance-sheet',
  })

  const ocf = zeilen.find((z) => z.id === 'ocf')
  const capex = zeilen.find((z) => z.id === 'capex')
  if (ocf || capex) {
    const fcf: Record<string, number | null> = {}
    for (const iso of [...isoListe, ...(mitTtm ? [FUNDAMENTAL_TTM_KEY] : [])]) {
      const o = ocf?.werte[iso]
      const c = capex?.werte[iso]
      // FCF nur wenn beide Seiten da — fehlendes CapEx ≠ 0 (sonst FCF = OCF)
      if (o == null || c == null) fcf[iso] = null
      else fcf[iso] = o + c
    }
    zeilen.push({
      id: 'fcf',
      label: 'Free Cashflow (FCF)',
      gruppe: 'cashflow',
      einheit: 'waehrung_usd_mio',
      werte: fcf,
      macrotrendsStatement: 'cash-flow-statement',
    })
  }

  const umsatz = zeilen.find((z) => z.id === 'umsatz')
  const brutto = zeilen.find((z) => z.id === 'bruttogewinn')
  const netto = zeilen.find((z) => z.id === 'nettogewinn')
  const ek = zeilen.find((z) => z.id === 'eigenkapital')
  const assets = zeilen.find((z) => z.id === 'gesamtvermoegen')
  const vorraete = zeilen.find((z) => z.id === 'vorraete')
  const forderungen = zeilen.find((z) => z.id === 'forderungen')
  const lieferverb = zeilen.find((z) => z.id === 'lieferverbindlichkeiten')
  const epsZeile = zeilen.find((z) => z.id === 'eps')
  const aktienZeile = zeilen.find((z) => z.id === 'aktien')

  // TTM-EPS nur NI_TTM / WAS — nie Summe der Quartals-EPS
  if (mitTtm && epsZeile) {
    const niTtm = netto?.werte[FUNDAMENTAL_TTM_KEY]
    const wasTtm = aktienZeile?.werte[FUNDAMENTAL_TTM_KEY]
    if (niTtm != null && wasTtm != null && wasTtm > 0) {
      epsZeile.werte[FUNDAMENTAL_TTM_KEY] = niTtm / wasTtm
    } else {
      epsZeile.werte[FUNDAMENTAL_TTM_KEY] = null
    }
  }

  // Fehlendes EPS (Jahr + Quartal): NI / WAS (beide Mio.). Kein YTD-EPS — nicht additiv.
  if (epsZeile && netto && aktienZeile) {
    for (const iso of isoListe) {
      if (epsZeile.werte[iso] != null) continue
      const ni = netto.werte[iso]
      const was = aktienZeile.werte[iso]
      if (ni == null || was == null || was <= 0) continue
      const derived = Math.round((ni / was) * 1000) / 1000
      if (!Number.isFinite(derived) || Math.abs(derived) > 500) continue
      epsZeile.werte[iso] = derived
    }
    // EPS split-bereinigen (analog zu bereinigten Aktien & NI/WAS)
    const aktienRohWerte = isoListe
      .map((iso) => aktienZeile.werte[iso] ?? null)
    const aktienSplitFaktoren = aktienRohWerte.map(() => 1)
    const aktienMitWert = isoListe
      .map((iso, idx) => ({ iso, idx, val: aktienZeile.werte[iso] }))
      .filter((x): x is { iso: string; idx: number; val: number } => x.val != null && x.val > 0)
    if (aktienMitWert.length >= 2) {
      const { bereinigt, faktoren } = aktienreiheMitSplitFaktoren(aktienMitWert.map((x) => x.val))
      for (let i = 0; i < aktienMitWert.length; i++) {
        const entry = aktienMitWert[i]!
        aktienZeile.werte[entry.iso] = Math.round(bereinigt[i]! * 1000) / 1000
        aktienSplitFaktoren[entry.idx] = faktoren[i]!
      }
    }
    const epsBereinigt = bereinigeEpsGegenSplitUndNettogewinn({
      eps: isoListe.map((iso) => epsZeile.werte[iso] ?? null),
      aktienBereinigt: isoListe.map((iso) => aktienZeile.werte[iso] ?? null),
      nettogewinn: isoListe.map((iso) => netto.werte[iso] ?? null),
      aktienSplitFaktoren,
    })
    for (let i = 0; i < isoListe.length; i++) {
      epsZeile.werte[isoListe[i]!] = epsBereinigt.eps[i] ?? null
    }
  }

  const cogsFuerIso = (iso: string): number | null => {
    const u = umsatz?.werte[iso] ?? null
    const b = brutto?.werte[iso] ?? null
    if (u != null && b != null) {
      const c = u - b
      return c > 0 ? c : null
    }
    const roh = reihen.get('cogs')?.get(iso)
    return roh != null ? Math.abs(vorzeichen('cogs', roh.wert)) : null
  }

  const ratioZeile = (
    id: string,
    label: string,
    gruppe: FundamentalMetrikZeile['gruppe'],
    einheit: FundamentalMetrikZeile['einheit'],
    slug: string,
    fn: (iso: string) => number | null,
  ) => {
    const werte: Record<string, number | null> = {}
    for (const iso of [...isoListe, ...(mitTtm ? [FUNDAMENTAL_TTM_KEY] : [])]) werte[iso] = fn(iso)
    zeilen.push({ id, label, gruppe, einheit, werte, macrotrendsSlug: slug, macrotrendsStatement: 'financial-ratios' })
  }

  ratioZeile('bruttomarge', 'Bruttomarge %', 'margen', 'prozent', 'gross-margin', (iso) =>
    ratioPct(brutto?.werte[iso] ?? null, umsatz?.werte[iso] ?? null),
  )
  ratioZeile('ebitda_marge', 'EBITDA-Marge %', 'margen', 'prozent', 'ebitda-margin', (iso) =>
    ratioPct(ebitdaWerte[iso] ?? null, umsatz?.werte[iso] ?? null),
  )
  ratioZeile('ebit_marge', 'EBIT-Marge %', 'margen', 'prozent', 'ebit-margin', (iso) =>
    ratioPct(ebit?.werte[iso] ?? null, umsatz?.werte[iso] ?? null),
  )
  ratioZeile('nettomarge', 'Nettomarge %', 'margen', 'prozent', 'net-profit-margin', (iso) =>
    ratioPct(netto?.werte[iso] ?? null, umsatz?.werte[iso] ?? null),
  )
  // Quartal: ROA/ROE/Umschlag hier nicht als Einzelquartal — TTM in ergaenzeQuartalsRenditenTTM
  if (!quartal) {
    ratioZeile('roa', 'Gesamtkapitalrendite (ROA %)', 'rentabilitaet', 'prozent', 'roa', (iso) =>
      ratioPct(netto?.werte[iso] ?? null, durchschnittBestand(assets, iso, isoListe)),
    )
    ratioZeile('roe', 'Eigenkapitalrendite (ROE %)', 'rentabilitaet', 'prozent', 'roe', (iso) =>
      ratioPct(netto?.werte[iso] ?? null, durchschnittBestand(ek, iso, isoListe)),
    )
    ratioZeile('kapitalumschlag', 'Kapitalumschlaghäufigkeit', 'umschlag', 'ratio', 'asset-turnover', (iso) =>
      ratio(umsatz?.werte[iso] ?? null, durchschnittBestand(assets, iso, isoListe)),
    )
    ratioZeile('anlagenumschlag', 'Lagerumschlag', 'umschlag', 'ratio', 'inventory-turnover', (iso) =>
      ratio(cogsFuerIso(iso), vorraete?.werte[iso] ?? null),
    )
    ratioZeile('forderungsumschlag', 'Forderungsumschlag', 'umschlag', 'ratio', 'receiveable-turnover', (iso) =>
      ratio(umsatz?.werte[iso] ?? null, forderungen?.werte[iso] ?? null),
    )
  } else {
    ratioZeile('roa', 'Gesamtkapitalrendite (ROA %)', 'rentabilitaet', 'prozent', 'roa', () => null)
    ratioZeile('roe', 'Eigenkapitalrendite (ROE %)', 'rentabilitaet', 'prozent', 'roe', () => null)
    ratioZeile('kapitalumschlag', 'Kapitalumschlaghäufigkeit', 'umschlag', 'ratio', 'asset-turnover', () => null)
    ratioZeile('anlagenumschlag', 'Lagerumschlag', 'umschlag', 'ratio', 'inventory-turnover', () => null)
    ratioZeile('forderungsumschlag', 'Forderungsumschlag', 'umschlag', 'ratio', 'receiveable-turnover', () => null)
  }
  // Quartal: DSO/DIO/DPO hier NICHT mit ×365 auf Quartals-Flows — das wären ~4× zu groß.
  // TTM-Korrektur in ergaenzeQuartalsRenditenTTM. Jahresmodus: ×365 auf Jahresraten OK.
  if (!quartal) {
    ratioZeile('dso', 'Forderungslaufzeit (DSO, Tage)', 'umschlag', 'zahl', 'days-sales-in-receivables', (iso) => {
      const t = ratio(forderungen?.werte[iso] ?? null, umsatz?.werte[iso] ?? null)
      return t == null ? null : t * 365
    })
    ratioZeile('dio', 'Lagerdauer (DIO, Tage)', 'umschlag', 'zahl', 'days-in-inventory', (iso) => {
      const t = ratio(vorraete?.werte[iso] ?? null, cogsFuerIso(iso))
      return t == null ? null : t * 365
    })
    ratioZeile('dpo', 'Verbindlichkeitenlaufzeit (DPO, Tage)', 'umschlag', 'zahl', 'days-payables-outstanding', (iso) => {
      const ap = lieferverb?.werte[iso] ?? null
      const t = ratio(ap, cogsFuerIso(iso))
      return t == null ? null : t * 365
    })
  } else {
    // Platzhalter-Zeilen (null) — Charts erwarten die IDs; Werte kommen aus TTM-Pfad
    for (const [id, label, slug] of [
      ['dso', 'Forderungslaufzeit (DSO, Tage)', 'days-sales-in-receivables'],
      ['dio', 'Lagerdauer (DIO, Tage)', 'days-in-inventory'],
      ['dpo', 'Verbindlichkeitenlaufzeit (DPO, Tage)', 'days-payables-outstanding'],
    ] as const) {
      ratioZeile(id, label, 'umschlag', 'zahl', slug, () => null)
    }
  }

  const capexDa: Record<string, number | null> = {}
  for (const iso of [...isoListe, ...(mitTtm ? [FUNDAMENTAL_TTM_KEY] : [])]) {
    const c = capex?.werte[iso]
    const d = da?.werte[iso]
    capexDa[iso] = c != null && d != null && d !== 0 ? Math.abs(c) / Math.abs(d) : null
  }
  zeilen.push({
    id: 'capex_da_ratio',
    label: 'CapEx / D&A (Wartungs-CapEx-Proxy)',
    gruppe: 'cashflow',
    einheit: 'ratio',
    werte: capexDa,
    macrotrendsStatement: 'cash-flow-statement',
  })

  ergaenzeNettoverschuldungZeilen(perioden, zeilen)

  const umsatzJ = zaehle(umsatz, isoListe)
  const epsJ = zaehle(zeilen.find((z) => z.id === 'eps'), isoListe)
  const niJ = zaehle(netto, isoListe)
  const ekJ = zaehle(ek, isoListe)
  // EPS fehlt in Company Facts bei manchen Filern (z. B. Visa) — NI+Umsatz+EK reichen.
  // EPS wird ggf. später aus NI/WAS oder Yahoo aufgefüllt.
  const ertragOk = quartal ? true : epsJ >= 4 || niJ >= 6
  if (umsatzJ < (quartal ? 4 : 6) || !ertragOk || ekJ < (quartal ? 4 : 4)) {
    console.warn(
      `[sec-fundamental] zu dünn für ${ident.ticker} umsatz=${umsatzJ} eps=${epsJ} ni=${niJ} ek=${ekJ}`,
    )
    return merke(null)
  }

  return merke({
    ident,
    perioden,
    zeilen,
    beschreibung: null,
    branche: null,
    guvQuelle: 'sec',
    waehrung,
  })
}

export async function baueUmsatzProJahrAusSec(ident: MacrotrendsIdent): Promise<Map<number, number>> {
  const roh = await ladeSecFundamentaldaten(ident, 'jahr')
  const map = new Map<number, number>()
  const umsatz = roh?.zeilen.find((z) => z.id === 'umsatz')
  if (!umsatz) return map
  for (const [iso, v] of Object.entries(umsatz.werte)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || v == null || !(v > 0)) continue
    map.set(parseInt(iso.slice(0, 4), 10), v)
  }
  return map
}
