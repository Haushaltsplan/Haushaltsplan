import { cagrProzent } from '@/lib/portfolio-analyse/fundamentaldaten-format'
import {
  historischeJahresKeys,
  historischeWerteAusZeile,
  letzterVerfuegbarerWert,
  ttmOderLetzterFlow,
} from '@/lib/portfolio-analyse/fundamentaldaten-roic-hilfen'
import {
  FUNDAMENTAL_TTM_KEY,
  type FundamentaldatenPaket,
  type FundamentalMetrikZeile,
  type FundamentalPeriode,
} from '@/lib/portfolio-analyse/fundamentaldaten-types'
import { analyseTickerFuerPosition } from '@/lib/portfolio-analyse/isin-kenntnisse'
import {
  KAPITAL_PROFIL_HINWEIS,
  KAPITAL_PROFIL_LABEL,
  erkenneKapitalProfil,
  istBuchRenditeUnbrauchbar,
  type KapitalProfil,
} from '@/lib/portfolio-analyse/kapital-profil'
import { bereinigeBewertungsSerie } from '@/lib/portfolio-analyse/nachkauf-radar/nachkauf-qualitaet-signale'
import type { InvestmentHuerdeKiAntwort } from '@/lib/portfolio-analyse/investmenthuerde-ki-types'

export type InvestmentHuerdePunktId =
  | 'profitabilitaet'
  | 'wachstum'
  | 'finanzgesundheit'
  | 'roic'
  | 'bewertung'
  | 'verstaendlichkeit'
  | 'burggraben'

export type InvestmentHuerdeStatus =
  | 'erfuellt'
  | 'teilweise'
  | 'nicht_erfuellt'
  | 'nicht_relevant'
  | 'keine_daten'

export type InvestmentHuerdeGesamtUrteil =
  | 'bestanden'
  | 'watchlist'
  | 'nicht_bestanden'
  | 'unvollstaendig'

export type InvestmentHuerdeKennzahlChip = {
  label: string
  wert: string
  ton?: 'positiv' | 'warnung' | 'negativ' | 'neutral'
}

export type InvestmentHuerdeModellKlasse =
  | 'bank'
  | 'reit'
  | 'float_finance'
  | 'capital_return'
  | 'asset_heavy'
  | 'software'
  | 'platform'
  | 'standard'

export type InvestmentHuerdePunkt = {
  id: InvestmentHuerdePunktId
  nummer: 1 | 2 | 3 | 4 | 5 | 6 | 7
  titel: string
  frage: string
  zielText: string
  status: InvestmentHuerdeStatus
  kennzahlen: InvestmentHuerdeKennzahlChip[]
  kommentar: string
  nichtRelevantGrund: string | null
  istQualitativ: boolean
  /** Optionaler 30-Sekunden-Pitch aus der KI-Anreicherung (Punkt 6). */
  geschaeftsmodell30s?: string | null
  /** Optionale Burggraben-Quellen aus der KI-Anreicherung (Punkt 7). */
  moatQuellen?: string[]
  /** Kennzeichnet, ob Kommentar/Bewertung durch die KI ergänzt wurde. */
  kiAngereichert?: boolean
}

export type InvestmentHuerdeModell = {
  ticker: string
  firmenname: string
  isin: string | null
  sektor: string | null
  branche: string | null
  kapitalProfil: KapitalProfil
  kapitalProfilLabel: string
  kapitalProfilHinweis: string
  modellKlasse: InvestmentHuerdeModellKlasse
  punkte: InvestmentHuerdePunkt[]
  zusammenfassung: {
    erfuellt: number
    teilweise: number
    nichtErfuellt: number
    nichtRelevant: number
    keineDaten: number
    bewertbar: number
  }
  gesamtUrteil: InvestmentHuerdeGesamtUrteil
  gesamtLabel: string
  gesamtHinweis: string
  datenFingerprint: string
  kiFazit?: string | null
  kiStand?: string | null
  kiModell?: string | null
}

// ---------------------------------------------------------------------------
// Format & Zugriff
// ---------------------------------------------------------------------------

function fmtPct(v: number | null | undefined, digits = 1): string {
  if (v == null || !Number.isFinite(v)) return '–'
  return `${v.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits })} %`
}

function fmtMult(v: number | null | undefined, digits = 1): string {
  if (v == null || !Number.isFinite(v)) return '–'
  return `${v.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits })}×`
}

function fmtJahre(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '–'
  return `${v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} J.`
}

function parseMetricWert(wertStr: string | null | undefined): number | null {
  if (!wertStr || wertStr === '–' || wertStr === '-') return null
  const s = wertStr
    .replace(/[x×%\s$€]/g, '')
    .replace(/\./g, '')
    .replace(',', '.')
  const v = parseFloat(s)
  return Number.isFinite(v) ? v : null
}

function zeile(paket: FundamentaldatenPaket, id: string): FundamentalMetrikZeile | undefined {
  return paket.zeilen.find((z) => z.id === id)
}

function kmZahl(paket: FundamentaldatenPaket, id: string): number | null {
  const m = paket.keyMetrics.find((x) => x.id === id)
  if (m?.zahl != null && Number.isFinite(m.zahl)) return m.zahl
  return parseMetricWert(m?.wert)
}

function jahresSerie(
  paket: FundamentaldatenPaket,
  zeilenId: string,
): Array<{ iso: string; wert: number }> {
  const z = zeile(paket, zeilenId)
  if (!z) return []
  const keys = historischeJahresKeys(paket.perioden).filter((iso) => iso !== FUNDAMENTAL_TTM_KEY)
  const out: Array<{ iso: string; wert: number }> = []
  for (const k of keys) {
    const v = z.werte[k]
    if (v != null && Number.isFinite(v)) out.push({ iso: k, wert: v })
  }
  return out
}

function durchschnitt(werte: number[]): number | null {
  if (werte.length === 0) return null
  return werte.reduce((a, b) => a + b, 0) / werte.length
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}

// ---------------------------------------------------------------------------
// Klassen-Erkennung (keine Ticker-Hardcodes)
// ---------------------------------------------------------------------------

function branchenText(sektor: string | null | undefined, branche: string | null | undefined): string {
  return [sektor, branche].filter((t): t is string => Boolean(t && t.trim())).join(' ')
}

export function istBankBranche(sektor: string | null | undefined, branche: string | null | undefined): boolean {
  const t = branchenText(sektor, branche)
  if (!t) return false
  return /banks?|banking|regional bank|diversified bank|credit services|mortgage|consumer finance|capital markets|investment banking/i.test(
    t,
  )
}

export function istReitBranche(sektor: string | null | undefined, branche: string | null | undefined): boolean {
  const t = branchenText(sektor, branche)
  if (!t) return false
  return /reit|real estate investment trust|immobilienfonds/i.test(t)
}

function bestimmeKapitalProfilUndKlasse(paket: FundamentaldatenPaket): {
  kapitalProfil: KapitalProfil
  modellKlasse: InvestmentHuerdeModellKlasse
  kapitalProfilLabel: string
  kapitalProfilHinweis: string
} {
  const ekMio = letzterVerfuegbarerWert(zeile(paket, 'eigenkapital'), paket.perioden)
  const equityUsd = ekMio != null ? ekMio * 1_000_000 : null
  const roicPct = kmZahl(paket, 'ltm_roic') ?? letzterVerfuegbarerWert(zeile(paket, 'roi'), paket.perioden)
  const roePct = kmZahl(paket, 'ltm_roe') ?? letzterVerfuegbarerWert(zeile(paket, 'roe'), paket.perioden)
  const fcfConv = kmZahl(paket, 'fcf_conversion')
  const fcfMarge = (() => {
    const fcf = ttmOderLetzterFlow(zeile(paket, 'fcf'), paket.perioden)
    const rev = ttmOderLetzterFlow(zeile(paket, 'umsatz'), paket.perioden)
    if (fcf != null && rev != null && rev > 0) return (fcf / rev) * 100
    return null
  })()
  const capexSales = (() => {
    const capex = ttmOderLetzterFlow(zeile(paket, 'capex'), paket.perioden)
    const rev = ttmOderLetzterFlow(zeile(paket, 'umsatz'), paket.perioden)
    if (capex != null && rev != null && rev > 0) return (Math.abs(capex) / rev) * 100
    return null
  })()
  const assetTurnover = letzterVerfuegbarerWert(zeile(paket, 'asset_turnover'), paket.perioden)
  const bruttoMarge = kmZahl(paket, 'ltm_brutto')
  const revGrowth = kmZahl(paket, 'rev_cagr_3y') ?? kmZahl(paket, 'rev_cagr_5y')
  const nrrPct = kmZahl(paket, 'nrr')
  const netDebtEbitda = kmZahl(paket, 'net_debt_ebitda')
  const interestCoverage = kmZahl(paket, 'interest_coverage')

  const erkannt =
    paket.mantra?.kapitalProfil ??
    erkenneKapitalProfil({
      stockholdersEquityUsd: equityUsd,
      roePct,
      roicPct,
      fcfConversionPct: fcfConv,
      fcfMargePct: fcfMarge,
      capexSalesPct: capexSales,
      assetTurnover,
      nrrPct,
      bruttoMargePct: bruttoMarge,
      revGrowthPct: revGrowth,
      interestCoverage,
      netDebtEbitda,
      sektor: paket.sektor,
      branche: paket.branche,
    }).profil

  if (istBankBranche(paket.sektor, paket.branche)) {
    return {
      kapitalProfil: erkannt,
      modellKlasse: 'bank',
      kapitalProfilLabel: 'Bank / Finanzdienstleister',
      kapitalProfilHinweis:
        'Einlagen und Fremdkapital sind Teil des operativen Produkts. Verschuldungs- und Kapitalrendite-Kennzahlen unterscheiden sich grundlegend von Industrieunternehmen.',
    }
  }

  if (istReitBranche(paket.sektor, paket.branche)) {
    return {
      kapitalProfil: erkannt,
      modellKlasse: 'reit',
      kapitalProfilLabel: 'REIT / Immobilien',
      kapitalProfilHinweis:
        'Immobilienabschreibungen drücken den GAAP-Gewinn und das gebundene Anlagevermögen senkt den klassischen ROIC. Maßgeblich sind Cashflow- und Vermietungskennzahlen.',
    }
  }

  const modellKlasse: InvestmentHuerdeModellKlasse =
    erkannt === 'quality_default' ? 'standard' : erkannt

  return {
    kapitalProfil: erkannt,
    modellKlasse,
    kapitalProfilLabel: KAPITAL_PROFIL_LABEL[erkannt],
    kapitalProfilHinweis: KAPITAL_PROFIL_HINWEIS[erkannt],
  }
}

function normTicker(paket: FundamentaldatenPaket, isin?: string | null): string {
  const viaPos = analyseTickerFuerPosition(isin ?? null, paket.symbolYahoo ?? paket.ticker)
  const raw = (viaPos || paket.ticker || paket.symbolYahoo || '').trim().toUpperCase()
  return raw || 'UNBEKANNT'
}

export function baueInvestmenthuerdeFingerprint(paket: FundamentaldatenPaket, isin?: string | null): string {
  const t = normTicker(paket, isin)
  const stand = (paket.geladenAm ?? '').slice(0, 10)
  const n = paket.perioden.length
  const pe = kmZahl(paket, 'ltm_pe')
  const pfcf = kmZahl(paket, 'ltm_pfcf')
  const roic = kmZahl(paket, 'ltm_roic')
  const nd = kmZahl(paket, 'net_debt_ebitda')
  const r = (v: number | null) => (v != null && Number.isFinite(v) ? v.toFixed(1) : 'x')
  return `v3|${t}|${stand}|p${n}|pe${r(pe)}|pf${r(pfcf)}|rc${r(roic)}|nd${r(nd)}`
}

// ---------------------------------------------------------------------------
// Punkt 1: Profitabilität
// ---------------------------------------------------------------------------

function pruefeProfitabilitaet(
  paket: FundamentaldatenPaket,
  klasse: InvestmentHuerdeModellKlasse,
): InvestmentHuerdePunkt {
  const niSerie = jahresSerie(paket, 'nettogewinn')
  const fcfSerie = jahresSerie(paket, 'fcf')
  const ocfSerie = jahresSerie(paket, 'ocf')

  const ni5 = niSerie.slice(-5)
  const fcf5 = fcfSerie.slice(-5)
  const ocf5 = ocfSerie.slice(-5)

  const niPos5 = ni5.filter((x) => x.wert > 0).length
  const niPosAll = niSerie.filter((x) => x.wert > 0).length
  const fcfPos5 = fcf5.filter((x) => x.wert > 0).length
  const fcfPosAll = fcfSerie.filter((x) => x.wert > 0).length
  const ocfPos5 = ocf5.filter((x) => x.wert > 0).length
  const ocfPosAll = ocfSerie.filter((x) => x.wert > 0).length

  const base: Omit<InvestmentHuerdePunkt, 'status' | 'kennzahlen' | 'kommentar' | 'nichtRelevantGrund'> = {
    id: 'profitabilitaet',
    nummer: 1,
    titel: 'Profitabilität',
    frage: 'Ist das Unternehmen dauerhaft profitabel?',
    zielText: 'Nettogewinn & FCF mind. 5 J. in Folge positiv (besser 10+ J.)',
    istQualitativ: false,
  }

  if (klasse === 'bank' || klasse === 'float_finance') {
    if (niSerie.length < 3) {
      return {
        ...base,
        status: 'keine_daten',
        kennzahlen: [],
        kommentar: 'Zu wenige Jahresabschlüsse vorhanden, um die nachhaltige Gewinnstabilität zu prüfen.',
        nichtRelevantGrund: null,
      }
    }
    const chips: InvestmentHuerdeKennzahlChip[] = [
      {
        label: `Gewinn (${Math.min(5, ni5.length)}J)`,
        wert: `${niPos5}/${ni5.length} pos.`,
        ton: niPos5 === ni5.length ? 'positiv' : 'negativ',
      },
      {
        label: 'Historie',
        wert: `${niPosAll}/${niSerie.length} J. pos.`,
        ton: niPosAll === niSerie.length && niSerie.length >= 8 ? 'positiv' : 'neutral',
      },
    ]
    const klassenLabel = klasse === 'bank' ? 'Banken' : 'Versicherern'
    if (ni5.length >= 5 && niPos5 === 5) {
      return {
        ...base,
        status: 'erfuellt',
        kennzahlen: chips,
        kommentar: `FCF ist bei ${klassenLabel} durch Kundengelder bzw. Float verzerrt — maßgeblich ist nachhaltiger Nettogewinn (${niPosAll}/${niSerie.length} J. positiv).`,
        nichtRelevantGrund: null,
      }
    }
    if (ni5.length >= 3 && niPos5 === ni5.length) {
      return {
        ...base,
        status: 'teilweise',
        kennzahlen: chips,
        kommentar: `Erst ${ni5.length} Jahre Historie (alle positiv) — das Video fordert mind. 5 Jahre Track Record. FCF bleibt bei ${klassenLabel} außen vor.`,
        nichtRelevantGrund: null,
      }
    }
    return {
      ...base,
      status: 'nicht_erfuellt',
      kennzahlen: chips,
      kommentar: `Nur ${niPos5} von ${ni5.length} jüngeren Jahren mit positivem Nettogewinn — mangelnde Ertragskonstanz.`,
      nichtRelevantGrund: null,
    }
  }

  if (klasse === 'reit') {
    const cfSerie = fcfSerie.length >= 3 ? fcfSerie : ocfSerie
    const cf5 = cfSerie.slice(-5)
    const cfLabel = fcfSerie.length >= 3 ? 'FCF' : 'OCF'
    const cfPos5 = cf5.filter((x) => x.wert > 0).length
    const cfPosAll = cfSerie.filter((x) => x.wert > 0).length
    if (cfSerie.length < 3) {
      return {
        ...base,
        status: 'keine_daten',
        kennzahlen: [],
        kommentar: 'Zu wenige Cashflow-Jahresdaten für eine belastbare REIT-Prüfung vorhanden.',
        nichtRelevantGrund: null,
      }
    }
    const chips: InvestmentHuerdeKennzahlChip[] = [
      {
        label: `${cfLabel} (${cf5.length}J)`,
        wert: `${cfPos5}/${cf5.length} pos.`,
        ton: cfPos5 === cf5.length ? 'positiv' : 'negativ',
      },
      {
        label: 'Gesamt',
        wert: `${cfPosAll}/${cfSerie.length} J.`,
        ton: cfPosAll === cfSerie.length ? 'positiv' : 'neutral',
      },
    ]
    if (cf5.length >= 5 && cfPos5 === 5) {
      return {
        ...base,
        status: 'erfuellt',
        kennzahlen: chips,
        kommentar: `GAAP-Nettogewinn wird bei REITs durch planmäßige Gebäudeabschreibungen gedrückt — maßgeblicher ${cfLabel} ist in ${cfPosAll}/${cfSerie.length} J. positiv.`,
        nichtRelevantGrund: null,
      }
    }
    if (cfPos5 === cf5.length) {
      return {
        ...base,
        status: 'teilweise',
        kennzahlen: chips,
        kommentar: `Erst ${cf5.length} Jahre ${cfLabel}-Historie (alle positiv) — 5+ Jahre werden empfohlen.`,
        nichtRelevantGrund: null,
      }
    }
    return {
      ...base,
      status: 'nicht_erfuellt',
      kennzahlen: chips,
      kommentar: `${cfLabel} war nur in ${cfPos5} von ${cf5.length} Jahren positiv — Cashflow-Konstanz prüfen.`,
      nichtRelevantGrund: null,
    }
  }

  if (niSerie.length < 3 && fcfSerie.length < 3) {
    return {
      ...base,
      status: 'keine_daten',
      kennzahlen: [],
      kommentar: 'Zu wenige Jahresabschlüsse vorhanden (mind. 3 Jahre für eine erste Einordnung nötig).',
      nichtRelevantGrund: null,
    }
  }

  const chips: InvestmentHuerdeKennzahlChip[] = [
    {
      label: `Gewinn (${ni5.length}J)`,
      wert: ni5.length ? `${niPos5}/${ni5.length} pos.` : '–',
      ton: ni5.length && niPos5 === ni5.length ? 'positiv' : ni5.length ? 'negativ' : 'neutral',
    },
    {
      label: `FCF (${fcf5.length}J)`,
      wert: fcf5.length ? `${fcfPos5}/${fcf5.length} pos.` : ocf5.length ? `OCF ${ocfPos5}/${ocf5.length}` : '–',
      ton:
        fcf5.length && fcfPos5 === fcf5.length
          ? 'positiv'
          : fcf5.length && fcfPos5 >= fcf5.length - 1
            ? 'warnung'
            : fcf5.length
              ? 'negativ'
              : 'neutral',
    },
  ]
  if (niSerie.length >= 6) {
    chips.push({
      label: 'Langfrist',
      wert: `${niPosAll}/${niSerie.length} J. NI`,
      ton: niPosAll === niSerie.length && niSerie.length >= 10 ? 'positiv' : 'neutral',
    })
  }

  const beide5Pos =
    ni5.length >= 5 && niPos5 === 5 && fcf5.length >= 5 && fcfPos5 === 5
  const langResilient =
    niSerie.length >= 10 && niPosAll === niSerie.length && fcfSerie.length >= 10 && fcfPosAll === fcfSerie.length

  if (beide5Pos) {
    return {
      ...base,
      status: 'erfuellt',
      kennzahlen: chips,
      kommentar: langResilient
        ? `Top-Resilienz: Gewinn (${niPosAll}/${niSerie.length} J.) und FCF (${fcfPosAll}/${fcfSerie.length} J.) durchgehend positiv.`
        : `Mindesthürde erfüllt: letzten 5 Jahre durchgängig mit positivem Gewinn und Free Cash Flow (${niPosAll}/${niSerie.length} J. NI, ${fcfPosAll}/${fcfSerie.length} J. FCF).`,
      nichtRelevantGrund: null,
    }
  }

  if (ni5.length >= 3 && ni5.length < 5 && niPos5 === ni5.length && (fcf5.length === 0 || fcfPos5 === fcf5.length)) {
    return {
      ...base,
      status: 'teilweise',
      kennzahlen: chips,
      kommentar: `Erst ${ni5.length} Jahre Historie (alle positiv) — das Video fordert mind. 5 Jahre Track Record, um Einmaleffekte auszuschließen.`,
      nichtRelevantGrund: null,
    }
  }

  if (ni5.length >= 5 && niPos5 === 5 && fcf5.length >= 5 && fcfPos5 === 4) {
    return {
      ...base,
      status: 'teilweise',
      kennzahlen: chips,
      kommentar: 'Nettogewinn in allen 5 Jahren positiv, aber ein FCF-Ausrutscher — Investitionsphase oder Working-Capital-Effekt prüfen.',
      nichtRelevantGrund: null,
    }
  }

  if (ni5.length >= 5 && niPos5 === 5 && fcf5.length === 0) {
    if (ocf5.length >= 5 && ocfPos5 === 5) {
      return {
        ...base,
        status: 'teilweise',
        kennzahlen: chips,
        kommentar: 'Nettogewinn und operativer Cashflow 5/5 Jahre positiv, FCF-Reihe fehlt jedoch im Datensatz.',
        nichtRelevantGrund: null,
      }
    }
    return {
      ...base,
      status: 'teilweise',
      kennzahlen: chips,
      kommentar: 'Nettogewinn 5/5 Jahre positiv, aber Free-Cash-Flow-Historie fehlt für die volle Prüfung.',
      nichtRelevantGrund: null,
    }
  }

  const fehlNI = ni5.length - niPos5
  const fehlFCF = fcf5.length - fcfPos5
  const grund =
    fehlNI > 0 && fehlFCF > 0
      ? `${fehlNI} Verlustjahr(e) und ${fehlFCF} Jahr(e) mit negativem FCF in den letzten 5 Jahren.`
      : fehlNI > 0
        ? `${fehlNI} Verlustjahr(e) in den letzten ${ni5.length} Jahren — kein durchgehend profitables Modell.`
        : `FCF war in ${fehlFCF} von ${fcf5.length} Jahren negativ — Cash-Conversion prüfen.`
  return {
    ...base,
    status: 'nicht_erfuellt',
    kennzahlen: chips,
    kommentar: grund,
    nichtRelevantGrund: null,
  }
}

// ---------------------------------------------------------------------------
// Punkt 2: Wachstum
// ---------------------------------------------------------------------------

function cagrAusSerieLetzte(paket: FundamentaldatenPaket, zeilenId: string, jahre = 5): number | null {
  const werte = historischeWerteAusZeile(zeile(paket, zeilenId), paket.perioden)
  if (werte.length < 2) return null
  const n = Math.min(jahre, werte.length - 1)
  return cagrProzent(werte, n)
}

function zaehlePositiveYoyJahre(paket: FundamentaldatenPaket, zeilenId: string, maxJahre = 5): { pos: number; gesamt: number } {
  const s = jahresSerie(paket, zeilenId)
  if (s.length < 2) return { pos: 0, gesamt: 0 }
  const slice = s.slice(-(maxJahre + 1))
  let pos = 0
  let gesamt = 0
  for (let i = 1; i < slice.length; i++) {
    const prev = slice[i - 1]!.wert
    const curr = slice[i]!.wert
    if (prev <= 0) continue
    gesamt++
    if (curr > prev) pos++
  }
  return { pos, gesamt }
}

function pruefeWachstum(
  paket: FundamentaldatenPaket,
  klasse: InvestmentHuerdeModellKlasse,
): InvestmentHuerdePunkt {
  const base: Omit<InvestmentHuerdePunkt, 'status' | 'kennzahlen' | 'kommentar' | 'nichtRelevantGrund'> = {
    id: 'wachstum',
    nummer: 2,
    titel: 'Wachstum',
    frage: 'Wachsen Umsatz & Gewinn konstant?',
    zielText: 'Umsatz & Gewinn (EPS) ≥ 5–10 % p.a. (konstant)',
    istQualitativ: false,
  }

  const revCagr =
    kmZahl(paket, 'rev_cagr_5y') ??
    cagrAusSerieLetzte(paket, 'umsatz', 5) ??
    kmZahl(paket, 'rev_cagr_3y') ??
    cagrAusSerieLetzte(paket, 'umsatz', 3)
  const epsCagr =
    kmZahl(paket, 'eps_cagr_5y') ??
    cagrAusSerieLetzte(paket, 'eps', 5) ??
    cagrAusSerieLetzte(paket, 'nettogewinn', 5) ??
    kmZahl(paket, 'eps_cagr_3y') ??
    cagrAusSerieLetzte(paket, 'eps', 3)
  const fcfAktieCagr = kmZahl(paket, 'fcf_je_aktie_cagr_5y')
  const fwdRev = kmZahl(paket, 'fwd_rev_cagr_2y')
  const fwdEps = kmZahl(paket, 'fwd_eps_cagr_2y')
  const revYoy = zaehlePositiveYoyJahre(paket, 'umsatz', 5)

  if (revCagr == null && epsCagr == null) {
    return {
      ...base,
      status: 'keine_daten',
      kennzahlen: [],
      kommentar: 'Keine mehrjährigen Umsatz- oder EPS-Wachstumsraten im Datensatz verfügbar.',
      nichtRelevantGrund: null,
    }
  }

  const chips: InvestmentHuerdeKennzahlChip[] = [
    {
      label: 'Umsatz-CAGR',
      wert: fmtPct(revCagr),
      ton: revCagr == null ? 'neutral' : revCagr >= 10 ? 'positiv' : revCagr >= 5 ? 'warnung' : 'negativ',
    },
    {
      label: 'EPS-CAGR',
      wert: fmtPct(epsCagr),
      ton: epsCagr == null ? 'neutral' : epsCagr >= 10 ? 'positiv' : epsCagr >= 5 ? 'warnung' : 'negativ',
    },
  ]
  if (fcfAktieCagr != null) {
    chips.push({
      label: 'FCF/Aktie 5J',
      wert: fmtPct(fcfAktieCagr),
      ton: fcfAktieCagr >= 10 ? 'positiv' : fcfAktieCagr >= 5 ? 'neutral' : 'warnung',
    })
  }
  if (revYoy.gesamt >= 3) {
    chips.push({
      label: 'Konstanz',
      wert: `${revYoy.pos}/${revYoy.gesamt} J. ↑`,
      ton: revYoy.pos >= revYoy.gesamt - 1 ? 'positiv' : 'warnung',
    })
  }
  if (fwdRev != null || fwdEps != null) {
    chips.push({
      label: 'Fwd 2J (Rev/EPS)',
      wert: `${fwdRev != null ? fmtPct(fwdRev, 0) : '–'} / ${fwdEps != null ? fmtPct(fwdEps, 0) : '–'}`,
      ton: 'neutral',
    })
  }

  const revOk10 = revCagr != null && revCagr >= 10
  const epsOk10 = epsCagr != null && epsCagr >= 10
  const revOk5 = revCagr != null && revCagr >= 5
  const epsOk5 = epsCagr != null && epsCagr >= 5
  const konstant = revYoy.gesamt < 3 || revYoy.pos >= 3

  if (revOk10 && epsOk10 && konstant) {
    return {
      ...base,
      status: 'erfuellt',
      kennzahlen: chips,
      kommentar: `Starkes, gleichmäßiges Doppelwachstum: Umsatz (${fmtPct(revCagr)}) und Gewinn (${fmtPct(epsCagr)}) klar über der 10-%-Top-Hürde.`,
      nichtRelevantGrund: null,
    }
  }

  if (revOk5 && epsOk5) {
    if (!konstant) {
      return {
        ...base,
        status: 'teilweise',
        kennzahlen: chips,
        kommentar: `Im Schnitt ≥ 5 % Wachstum, aber schwankend (nur ${revYoy.pos} von ${revYoy.gesamt} Umsatzjahren positiv) — Zyklizität prüfen.`,
        nichtRelevantGrund: null,
      }
    }
    return {
      ...base,
      status: 'erfuellt',
      kennzahlen: chips,
      kommentar: `Umsatz (${fmtPct(revCagr)}) und Gewinn (${fmtPct(epsCagr)}) liegen konstant im Zielkorridor von 5–10 %+ p.a.`,
      nichtRelevantGrund: null,
    }
  }

  if (revOk5 && !epsOk5) {
    if (klasse === 'software' && fcfAktieCagr != null && fcfAktieCagr >= 10) {
      return {
        ...base,
        status: 'teilweise',
        kennzahlen: chips,
        kommentar: `Umsatz wächst stark (${fmtPct(revCagr)}), GAAP-EPS hängt hinterher — bei Software oft durch Investitionen verzerrt; FCF/Aktie wächst stark (${fmtPct(fcfAktieCagr)}).`,
        nichtRelevantGrund: null,
      }
    }
    if (epsCagr != null && epsCagr > 0) {
      return {
        ...base,
        status: 'teilweise',
        kennzahlen: chips,
        kommentar: `Umsatz wächst (${fmtPct(revCagr)}), aber der Gewinn (${fmtPct(epsCagr)}) hinkt der 5-%-Hürde hinterher — Margenentwicklung prüfen.`,
        nichtRelevantGrund: null,
      }
    }
    return {
      ...base,
      status: 'nicht_erfuellt',
      kennzahlen: chips,
      kommentar: `Umsatzwachstum (${fmtPct(revCagr)}) ohne Gewinnwachstum (${fmtPct(epsCagr)}) — im Video klares Warnsignal.`,
      nichtRelevantGrund: null,
    }
  }

  if (!revOk5 && epsOk5) {
    return {
      ...base,
      status: 'teilweise',
      kennzahlen: chips,
      kommentar: `Gewinn wächst ordentlich (${fmtPct(epsCagr)}), aber Umsatz (${fmtPct(revCagr)}) unter 5 % — getrieben von Margen/Rückkäufen statt Top-Line.`,
      nichtRelevantGrund: null,
    }
  }

  return {
    ...base,
    status: 'nicht_erfuellt',
    kennzahlen: chips,
    kommentar: `Weder Umsatz (${fmtPct(revCagr)}) noch Gewinn (${fmtPct(epsCagr)}) erreichen die 5-%-Mindesthürde pro Jahr.`,
    nichtRelevantGrund: null,
  }
}

// ---------------------------------------------------------------------------
// Punkt 3: Finanzielle Gesundheit & Bilanz
// ---------------------------------------------------------------------------

function pruefeBilanzRedFlags(paket: FundamentaldatenPaket): string[] {
  const flags: string[] = []
  const rev = jahresSerie(paket, 'umsatz')
  const inv = jahresSerie(paket, 'vorraete')
  const rec = jahresSerie(paket, 'forderungen')
  const fcf = jahresSerie(paket, 'fcf')

  const yoy = (s: Array<{ iso: string; wert: number }>): number | null => {
    if (s.length < 2) return null
    const a = s[s.length - 2]!.wert
    const b = s[s.length - 1]!.wert
    if (a <= 0 || !Number.isFinite(a) || !Number.isFinite(b)) return null
    return ((b - a) / a) * 100
  }

  const revYoy = yoy(rev)
  const invYoy = yoy(inv)
  const recYoy = yoy(rec)
  const fcfYoy = yoy(fcf)

  if (invYoy != null && revYoy != null) {
    if (invYoy - revYoy > 35) {
      flags.push(`Vorräte +${invYoy.toFixed(0)} % ggü. Umsatz ${revYoy >= 0 ? '+' : ''}${revYoy.toFixed(0)} %`)
    }
    if (invYoy < -30 && fcfYoy != null && fcfYoy > 30) {
      flags.push(`Starker Vorratsabbau (${invYoy.toFixed(0)} %) bei FCF-Sprung (+${fcfYoy.toFixed(0)} %) — Value-Trap prüfen`)
    }
  }
  if (recYoy != null && revYoy != null && recYoy - revYoy > 25) {
    flags.push(`Forderungen +${recYoy.toFixed(0)} % deutlich schneller als Umsatz (${revYoy >= 0 ? '+' : ''}${revYoy.toFixed(0)} %)`)
  }

  const sloan = kmZahl(paket, 'sloan_ratio')
  if (sloan != null && Math.abs(sloan) > 10) {
    flags.push(`Sloan-Ratio ${fmtPct(sloan)} (erhöhte Accrual-Abweichung)`)
  }
  const beneish = kmZahl(paket, 'beneish_m')
  if (beneish != null && beneish > -1.78) {
    flags.push(`Beneish-M ${beneish.toLocaleString('de-DE', { maximumFractionDigits: 2 })} (> −1,78 Warnschwelle)`)
  }

  return flags
}

function pruefeFinanzgesundheit(
  paket: FundamentaldatenPaket,
  klasse: InvestmentHuerdeModellKlasse,
): InvestmentHuerdePunkt {
  const base: Omit<InvestmentHuerdePunkt, 'status' | 'kennzahlen' | 'kommentar' | 'nichtRelevantGrund'> = {
    id: 'finanzgesundheit',
    nummer: 3,
    titel: 'Finanzgesundheit',
    frage: 'Wenig Schulden & saubere Bilanz?',
    zielText: 'Net Debt / EBITDA < 2× · Tilgung ≤ 4 J. · Keine Bilanz-Red-Flags',
    istQualitativ: false,
  }

  if (klasse === 'bank' || klasse === 'float_finance') {
    const grund =
      klasse === 'bank'
        ? 'Bei Banken sind Kundeneinlagen und Verbindlichkeiten operativer Rohstoff des Geschäftsmodells — Net Debt / EBITDA ist hier nicht anwendbar. Stattdessen zählen Eigenkapitalquote (CET1), Kreditqualität und Zinsmarge.'
        : 'Bei Versicherern ist der Float (Beiträge vor Schadenauszahlung) keine klassische Industrie-Verschuldung — Net Debt / EBITDA ist hier nicht anwendbar. Stattdessen zählen Solvabilität, Combined Ratio und Underwriting-Disziplin.'
    return {
      ...base,
      status: 'nicht_relevant',
      kennzahlen: [
        { label: 'Bewertungsfokus', wert: klasse === 'bank' ? 'EK-Quote / Kreditrisiko' : 'Solvabilität / Float', ton: 'neutral' },
      ],
      kommentar: 'Klassischer Verschuldungsgrad greift für dieses Geschäftsmodell nicht.',
      nichtRelevantGrund: grund,
    }
  }

  const totalDebtUsd = paket.mantraMeta?.totalDebtUsd ?? null
  const totalCashUsd = paket.mantraMeta?.totalCashUsd ?? null
  const ltmEbitdaMio = ttmOderLetzterFlow(zeile(paket, 'ebitda'), paket.perioden)
  const ltmFcfMio = ttmOderLetzterFlow(zeile(paket, 'fcf'), paket.perioden)
  const netDebtEbitda =
    kmZahl(paket, 'net_debt_ebitda') ??
    (totalDebtUsd != null && totalCashUsd != null && ltmEbitdaMio != null && ltmEbitdaMio > 0
      ? (totalDebtUsd - totalCashUsd) / (ltmEbitdaMio * 1_000_000)
      : null)
  const netCash =
    (netDebtEbitda != null && netDebtEbitda <= 0) ||
    (totalCashUsd != null && totalDebtUsd != null && totalCashUsd >= totalDebtUsd)
  const tilgungsJahre =
    kmZahl(paket, 'net_debt_fcf') ??
    (totalDebtUsd != null && ltmFcfMio != null && ltmFcfMio > 0
      ? Math.max(0, totalDebtUsd - (totalCashUsd ?? 0)) / (ltmFcfMio * 1_000_000)
      : null)
  const interestCoverage = kmZahl(paket, 'interest_coverage')
  const redFlags = pruefeBilanzRedFlags(paket)

  if (netDebtEbitda == null && tilgungsJahre == null && !netCash) {
    return {
      ...base,
      status: 'keine_daten',
      kennzahlen: [],
      kommentar: 'Es fehlen Schulden-/EBITDA- und Cashflow-Daten für die Bilanzprüfung.',
      nichtRelevantGrund: null,
    }
  }

  const chips: InvestmentHuerdeKennzahlChip[] = []
  if (netCash) {
    chips.push({ label: 'Bilanz', wert: 'Net Cash', ton: 'positiv' })
  }
  if (netDebtEbitda != null) {
    chips.push({
      label: 'Net Debt/EBITDA',
      wert: fmtMult(netDebtEbitda),
      ton: netDebtEbitda < 2 ? 'positiv' : netDebtEbitda < 3 ? 'warnung' : 'negativ',
    })
  }
  if (tilgungsJahre != null) {
    chips.push({
      label: 'Tilgung (FCF)',
      wert: tilgungsJahre <= 0.05 ? '0 J.' : fmtJahre(tilgungsJahre),
      ton: tilgungsJahre <= 1 ? 'positiv' : tilgungsJahre <= 4 ? 'neutral' : 'warnung',
    })
  }
  if (interestCoverage != null) {
    chips.push({
      label: 'Zinsdeckung',
      wert: fmtMult(interestCoverage),
      ton: interestCoverage >= 6 ? 'positiv' : interestCoverage >= 3 ? 'warnung' : 'negativ',
    })
  }
  if (redFlags.length > 0) {
    chips.push({ label: 'Red Flags', wert: `${redFlags.length}`, ton: 'warnung' })
  }

  const flagSuffix = redFlags.length > 0 ? ` Bilanz-Hinweis: ${redFlags[0]}.` : ''
  const tilgungText =
    tilgungsJahre == null
      ? ''
      : tilgungsJahre <= 1
        ? ' Nettoschulden in ≤ 1 J. aus FCF tilgbar (sehr stark).'
        : tilgungsJahre <= 4
          ? ` Tilgung aus FCF in ~${fmtJahre(tilgungsJahre)} (im Rahmen).`
          : ` Tilgung dauert ~${fmtJahre(tilgungsJahre)} (Yellow Flag > 4 J.).`

  if (klasse === 'asset_heavy' || klasse === 'reit') {
    if ((netCash || (netDebtEbitda != null && netDebtEbitda < 2.5) || (interestCoverage != null && interestCoverage >= 5 && (netDebtEbitda ?? 99) <= 3.5)) && redFlags.length === 0) {
      return {
        ...base,
        status: 'erfuellt',
        kennzahlen: chips,
        kommentar: `Für kapitalintensive ${klasse === 'reit' ? 'Immobilienmodelle' : 'Infrastrukturmodelle'} solide Verschuldung (${fmtMult(netDebtEbitda)}).${tilgungText}`,
        nichtRelevantGrund: null,
      }
    }
    if (netDebtEbitda != null && netDebtEbitda <= 4) {
      return {
        ...base,
        status: 'teilweise',
        kennzahlen: chips,
        kommentar: `Erhöhte Verschuldung (${fmtMult(netDebtEbitda)}), bei langlebigen Sachwerten noch tragbar sofern Cashflows krisenfest sind.${tilgungText}${flagSuffix}`,
        nichtRelevantGrund: null,
      }
    }
    return {
      ...base,
      status: 'nicht_erfuellt',
      kennzahlen: chips,
      kommentar: `Deutlich zu hohe Verschuldung (${fmtMult(netDebtEbitda)}) selbst für kapitalintensive Modelle.${flagSuffix}`,
      nichtRelevantGrund: null,
    }
  }

  if (klasse === 'capital_return' && netDebtEbitda != null && netDebtEbitda >= 2 && netDebtEbitda <= 3 && (interestCoverage ?? 0) >= 8 && redFlags.length === 0) {
    return {
      ...base,
      status: 'teilweise',
      kennzahlen: chips,
      kommentar: `Net Debt/EBITDA (${fmtMult(netDebtEbitda)}) liegt über 2×, ist aber bei Kapitalrückgabe-Modellen mit ${fmtMult(interestCoverage)} Zinsdeckung gut bedienbar.${tilgungText}`,
      nichtRelevantGrund: null,
    }
  }

  const schuldOk = netCash || (netDebtEbitda != null && netDebtEbitda < 2)
  const tilgungOk = tilgungsJahre == null || tilgungsJahre <= 4

  if (schuldOk && tilgungOk && redFlags.length === 0) {
    return {
      ...base,
      status: 'erfuellt',
      kennzahlen: chips,
      kommentar: netCash
        ? 'Sehr gesunde Bilanz mit Netto-Cash-Position und ohne Bilanz-Auffälligkeiten.'
        : `Niedrige Verschuldung (Net Debt/EBITDA ${fmtMult(netDebtEbitda)} < 2×) ohne Bilanz-Red-Flags.${tilgungText}`,
      nichtRelevantGrund: null,
    }
  }

  if (schuldOk && (redFlags.length > 0 || !tilgungOk)) {
    return {
      ...base,
      status: 'teilweise',
      kennzahlen: chips,
      kommentar: `Verschuldung moderat, aber genau hinschauen:${tilgungText}${flagSuffix}`,
      nichtRelevantGrund: null,
    }
  }

  if (netDebtEbitda != null && netDebtEbitda >= 2 && netDebtEbitda < 3 && (interestCoverage ?? 0) >= 5 && tilgungOk) {
    return {
      ...base,
      status: 'teilweise',
      kennzahlen: chips,
      kommentar: `Net Debt/EBITDA (${fmtMult(netDebtEbitda)}) leicht über der 2×-Hürde, Zinsdeckung (${fmtMult(interestCoverage)}) federt ab.${tilgungText}${flagSuffix}`,
      nichtRelevantGrund: null,
    }
  }

  return {
    ...base,
    status: 'nicht_erfuellt',
    kennzahlen: chips,
    kommentar: `Verschuldung zu hoch (Net Debt/EBITDA ${fmtMult(netDebtEbitda)} ≥ 2×).${tilgungText}${flagSuffix}`,
    nichtRelevantGrund: null,
  }
}

// ---------------------------------------------------------------------------
// Punkt 4: Kapitalrendite (ROIC)
// ---------------------------------------------------------------------------

function pruefeRoic(
  paket: FundamentaldatenPaket,
  klasse: InvestmentHuerdeModellKlasse,
): InvestmentHuerdePunkt {
  const base: Omit<InvestmentHuerdePunkt, 'status' | 'kennzahlen' | 'kommentar' | 'nichtRelevantGrund'> = {
    id: 'roic',
    nummer: 4,
    titel: 'Kapitalrendite (ROIC)',
    frage: 'Erzielt das Unternehmen hohe Kapitalrenditen?',
    zielText: 'ROIC dauerhaft > 15 % (langfristiger 5–10J-Durchschnitt)',
    istQualitativ: false,
  }

  const roe = kmZahl(paket, 'ltm_roe') ?? letzterVerfuegbarerWert(zeile(paket, 'roe'), paket.perioden)
  const roicLtm = kmZahl(paket, 'ltm_roic') ?? letzterVerfuegbarerWert(zeile(paket, 'roi'), paket.perioden)
  const roicExGw = kmZahl(paket, 'ltm_roic_ex_gw')
  const roic5Avg = kmZahl(paket, 'roic_5y_avg')
  const valueSpread = kmZahl(paket, 'ltm_value_spread')
  const fcfConv = kmZahl(paket, 'fcf_conversion')
  const fcfMarge = (() => {
    const fcf = ttmOderLetzterFlow(zeile(paket, 'fcf'), paket.perioden)
    const rev = ttmOderLetzterFlow(zeile(paket, 'umsatz'), paket.perioden)
    if (fcf != null && rev != null && rev > 0) return (fcf / rev) * 100
    return null
  })()
  const ekMio = letzterVerfuegbarerWert(zeile(paket, 'eigenkapital'), paket.perioden)
  const equityUsd = ekMio != null ? ekMio * 1_000_000 : null

  if (klasse === 'bank' || klasse === 'float_finance') {
    return {
      ...base,
      status: 'nicht_relevant',
      kennzahlen: [
        {
          label: 'ROE (Ersatz)',
          wert: fmtPct(roe),
          ton: roe == null ? 'neutral' : roe >= 12 ? 'positiv' : roe >= 8 ? 'warnung' : 'negativ',
        },
      ],
      kommentar: 'Klassischer Industrie-ROIC ist für dieses Geschäftsmodell ungeeignet.',
      nichtRelevantGrund: `Der klassische Industrie-ROIC ist bei ${klasse === 'bank' ? 'Banken' : 'Versicherern'} nicht aussagekräftig, weil Fremdkapital und Float Teil des Produkts sind. Maßgeblich ist die Eigenkapitalrendite (ROE: ${fmtPct(roe)}) und sauberes Risikomanagement.`,
    }
  }

  if (klasse === 'reit') {
    return {
      ...base,
      status: 'nicht_relevant',
      kennzahlen: [
        { label: 'Fokus', wert: 'FFO-Rendite / Spread', ton: 'neutral' },
        { label: 'FCF-Marge', wert: fmtPct(fcfMarge), ton: 'neutral' },
      ],
      kommentar: 'Buchhalterischer ROIC unterschätzt Immobilien-REITs strukturell.',
      nichtRelevantGrund:
        'Bei Immobilien-REITs drückt das kapitalintensive Immobilienvermögen den buchhalterischen ROIC strukturell. Maßgeblich sind stattdessen FFO-Rendite, Vermietungsquote und Spread über den Finanzierungskosten.',
    }
  }

  if (
    klasse === 'capital_return' &&
    istBuchRenditeUnbrauchbar({
      stockholdersEquityUsd: equityUsd,
      roePct: roe,
      roicPct: roicLtm,
      fcfConversionPct: fcfConv,
      fcfMargePct: fcfMarge,
    })
  ) {
    return {
      ...base,
      status: 'nicht_relevant',
      kennzahlen: [
        {
          label: 'FCF-Marge',
          wert: fmtPct(fcfMarge),
          ton: fcfMarge != null && fcfMarge >= 15 ? 'positiv' : 'neutral',
        },
        {
          label: 'FCF-Conversion',
          wert: fmtPct(fcfConv),
          ton: fcfConv != null && fcfConv >= 90 ? 'positiv' : 'neutral',
        },
      ],
      kommentar: 'ROIC/ROE sind durch massive Aktienrückkäufe rechnerisch verzerrt.',
      nichtRelevantGrund:
        'Hohe Aktienrückkäufe haben das Buch-Eigenkapital stark gedrückt oder ins Negative gedreht — ROIC und ROE sind dadurch rechnerisch verzerrt. Wichtiger sind hier FCF-Marge und FCF-Conversion.',
    }
  }

  const roiHist = jahresSerie(paket, 'roi').map((x) => x.wert).filter((v) => v > -100 && v < 150)
  const roi10Slice = roiHist.slice(-10)
  const roi10Avg = roi10Slice.length >= 3 ? durchschnitt(roi10Slice) : null
  const roiJahreUeber15 = roi10Slice.filter((v) => v > 15).length
  const langAvg = roi10Avg ?? roic5Avg
  const langLabel = roi10Avg != null ? `${roi10Slice.length}J-Ø` : '5J-Ø'

  if (roicLtm == null && langAvg == null && roicExGw == null) {
    return {
      ...base,
      status: 'keine_daten',
      kennzahlen: [],
      kommentar: 'Keine ROIC-Historie im Datensatz verfügbar.',
      nichtRelevantGrund: null,
    }
  }

  const chips: InvestmentHuerdeKennzahlChip[] = [
    {
      label: 'ROIC LTM',
      wert: fmtPct(roicLtm),
      ton: roicLtm == null ? 'neutral' : roicLtm > 15 ? 'positiv' : roicLtm >= 10 ? 'warnung' : 'negativ',
    },
  ]
  if (langAvg != null) {
    chips.push({
      label: `ROIC ${langLabel}`,
      wert: fmtPct(langAvg),
      ton: langAvg > 15 ? 'positiv' : langAvg >= 12 ? 'warnung' : 'negativ',
    })
  }
  if (roi10Slice.length >= 5) {
    chips.push({
      label: 'Jahre > 15 %',
      wert: `${roiJahreUeber15}/${roi10Slice.length} J.`,
      ton: roiJahreUeber15 >= roi10Slice.length - 1 ? 'positiv' : 'warnung',
    })
  }
  if (roicExGw != null && roicLtm != null && roicExGw > roicLtm + 3) {
    chips.push({
      label: 'ROIC ex GW',
      wert: fmtPct(roicExGw),
      ton: roicExGw > 15 ? 'positiv' : 'neutral',
    })
  }

  if (klasse === 'asset_heavy' && roicLtm != null && roicLtm >= 10 && roicLtm <= 15 && valueSpread != null && valueSpread > 0) {
    return {
      ...base,
      status: 'teilweise',
      kennzahlen: chips,
      kommentar: `Kapitalintensives Modell: ROIC (${fmtPct(roicLtm)}) liegt unter der 15-%-Software-Hürde, schafft aber über WACC positiven Wert (Spread +${fmtPct(valueSpread)}).`,
      nichtRelevantGrund: null,
    }
  }

  const ltmOk = roicLtm != null && roicLtm > 15
  const langOk = langAvg != null && langAvg > 15

  if (ltmOk && (langOk || langAvg == null)) {
    return {
      ...base,
      status: 'erfuellt',
      kennzahlen: chips,
      kommentar:
        langAvg != null
          ? `Effiziente Reinvestition belegt: ROIC aktuell (${fmtPct(roicLtm)}) und ${langLabel} (${fmtPct(langAvg)}) liegen dauerhaft über 15 %.`
          : `Aktueller ROIC (${fmtPct(roicLtm)}) klar über 15 % — langfristige Reihe weiter beobachten.`,
      nichtRelevantGrund: null,
    }
  }

  if (
    (ltmOk && langAvg != null && langAvg >= 12) ||
    (!ltmOk && langOk) ||
    (roicExGw != null && roicExGw > 15 && (roicLtm == null || roicExGw > roicLtm + 3))
  ) {
    const grund =
      roicExGw != null && roicExGw > 15 && (roicLtm == null || roicLtm <= 15)
        ? `Akquisitions-Goodwill drückt den Standard-ROIC (${fmtPct(roicLtm)}); operativ ohne Goodwill stark (${fmtPct(roicExGw)}).`
        : ltmOk
          ? `Aktuell über 15 % (${fmtPct(roicLtm)}), der langfristige ${langLabel} (${fmtPct(langAvg)}) liegt aber knapp darunter.`
          : `Langfristig stark (${langLabel} ${fmtPct(langAvg)}), aktuell jedoch vorübergehend unter 15 % (${fmtPct(roicLtm)}).`
    return {
      ...base,
      status: 'teilweise',
      kennzahlen: chips,
      kommentar: grund,
      nichtRelevantGrund: null,
    }
  }

  return {
    ...base,
    status: 'nicht_erfuellt',
    kennzahlen: chips,
    kommentar: `ROIC (${fmtPct(roicLtm)}${langAvg != null ? `, ${langLabel} ${fmtPct(langAvg)}` : ''}) liegt dauerhaft unter 15 % — im Video klares Ausschlusskriterium.`,
    nichtRelevantGrund: null,
  }
}

// ---------------------------------------------------------------------------
// Punkt 5: Bewertung & konservative Renditehürde (IRR per Bisektion)
// ---------------------------------------------------------------------------

function pvCashflows10J(fcf0: number, g: number, exitMultiple: number, r: number): number {
  let pv = 0
  let fcf = fcf0
  for (let t = 1; t <= 10; t++) {
    fcf = fcf * (1 + g)
    pv += fcf / Math.pow(1 + r, t)
  }
  const terminal = fcf * exitMultiple
  pv += terminal / Math.pow(1 + r, 10)
  return pv
}

function berechneImplizierteRendite10J(
  fcf0Usd: number,
  marketCapUsd: number,
  gPct: number,
  exitMultiple: number,
): { irrPct: number | null; fairValueDiffPct: number } {
  const g = gPct / 100
  const fairValue10 = pvCashflows10J(fcf0Usd, g, exitMultiple, 0.1)
  const fairValueDiffPct = ((fairValue10 - marketCapUsd) / marketCapUsd) * 100

  let lo = -0.25
  let hi = 0.5
  const pvLo = pvCashflows10J(fcf0Usd, g, exitMultiple, lo)
  const pvHi = pvCashflows10J(fcf0Usd, g, exitMultiple, hi)
  if (!(pvLo >= marketCapUsd && pvHi <= marketCapUsd)) {
    return { irrPct: pvHi > marketCapUsd ? 50 : pvLo < marketCapUsd ? -25 : null, fairValueDiffPct }
  }
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2
    const pv = pvCashflows10J(fcf0Usd, g, exitMultiple, mid)
    if (pv > marketCapUsd) lo = mid
    else hi = mid
  }
  return { irrPct: ((lo + hi) / 2) * 100, fairValueDiffPct }
}

type HistorischesMultipleStat = {
  avg5: number | null
  avg10: number | null
  label5: string
  label10: string
  refNiedrig: number | null
  refHoch: number | null
  hatHistorie: boolean
  vergleichText: string
  bewerte: (wert: number | null) => 'guenstig' | 'fair' | 'teuer' | null
  ton: (wert: number | null) => 'positiv' | 'warnung' | 'negativ' | 'neutral'
}

function analysiereHistorischesMultiple(
  werteRoh: number[],
  opts: { prefix: string; maxVal: number; minVal: number },
): HistorischesMultipleStat {
  const werte5 = bereinigeBewertungsSerie(werteRoh.slice(-5), opts.maxVal, opts.minVal)
  const werte10 = bereinigeBewertungsSerie(werteRoh.slice(-10), opts.maxVal, opts.minVal)
  const avg5 = werte5.length >= 2 ? durchschnitt(werte5) : null
  const avg10 = werte10.length >= 6 ? durchschnitt(werte10) : null
  const label5 = werte5.length === 5 ? `${opts.prefix} 5J-Ø` : `${opts.prefix} ${werte5.length}J-Ø`
  const label10 = werte10.length === 10 ? `${opts.prefix} 10J-Ø` : `${opts.prefix} ${werte10.length}J-Ø`
  const refs = [avg5, avg10].filter((v): v is number => v != null)
  const refNiedrig = refs.length > 0 ? Math.min(...refs) : null
  const refHoch = refs.length > 0 ? Math.max(...refs) : null
  const hatHistorie = refs.length > 0
  const vergleichText =
    [
      avg5 != null ? `${werte5.length}J-Ø ${fmtMult(avg5)}` : null,
      avg10 != null ? `${werte10.length}J-Ø ${fmtMult(avg10)}` : null,
    ]
      .filter(Boolean)
      .join(' · ') || `keine ${opts.prefix}-Historie`

  const bewerte = (wert: number | null): 'guenstig' | 'fair' | 'teuer' | null => {
    if (wert == null) return null
    if (refNiedrig != null && refHoch != null) {
      if (wert <= refNiedrig * 1.05) return 'guenstig'
      if (wert <= refHoch * 1.15) return 'fair'
      return 'teuer'
    }
    // Fallback nur, wenn gar keine eigene Historie (< 2 J.) vorhanden ist
    if (wert <= 22) return 'guenstig'
    if (wert < 30) return 'fair'
    return 'teuer'
  }

  const ton = (wert: number | null): 'positiv' | 'warnung' | 'negativ' | 'neutral' => {
    const s = bewerte(wert)
    if (s === 'guenstig') return 'positiv'
    if (s === 'fair') return 'warnung'
    if (s === 'teuer') return 'negativ'
    return 'neutral'
  }

  return {
    avg5,
    avg10,
    label5,
    label10,
    refNiedrig,
    refHoch,
    hatHistorie,
    vergleichText,
    bewerte,
    ton,
  }
}

function pruefeBewertung(
  paket: FundamentaldatenPaket,
  klasse: InvestmentHuerdeModellKlasse,
): InvestmentHuerdePunkt {
  const base: Omit<InvestmentHuerdePunkt, 'status' | 'kennzahlen' | 'kommentar' | 'nichtRelevantGrund'> = {
    id: 'bewertung',
    nummer: 5,
    titel: 'Bewertung & Renditehürde',
    frage: 'Ist die Aktie fair oder günstig bewertet?',
    zielText: 'KGV & P/FCF ≤ eigener 5J-/10J-Ø · Erw. Rendite ≥ 10–12 % p.a.',
    istQualitativ: false,
  }

  const ltmPe = kmZahl(paket, 'ltm_pe') ?? letzterVerfuegbarerWert(zeile(paket, 'kgv'), paket.perioden)
  const ntmPe = kmZahl(paket, 'ntm_pe')
  const ltmPb = kmZahl(paket, 'ltm_pb') ?? letzterVerfuegbarerWert(zeile(paket, 'pb'), paket.perioden)
  const fcfMio = ttmOderLetzterFlow(zeile(paket, 'fcf'), paket.perioden)
  const fcf0Usd = fcfMio != null && fcfMio > 0 ? fcfMio * 1_000_000 : null
  const marketCapUsd = paket.mantraMeta?.marketCapUsd ?? kmZahl(paket, 'market_cap')
  const ltmPfcf =
    kmZahl(paket, 'ltm_pfcf') ??
    (marketCapUsd != null && marketCapUsd > 0 && fcf0Usd != null && fcf0Usd > 0
      ? marketCapUsd / fcf0Usd
      : letzterVerfuegbarerWert(zeile(paket, 'pfcf'), paket.perioden))

  // Eigene historische 5J-/10J-Durchschnitte für KGV und P/FCF (Ausreißer bereinigt)
  const kgvStat = analysiereHistorischesMultiple(
    jahresSerie(paket, 'kgv').map((x) => x.wert),
    { prefix: 'KGV', maxVal: 100, minVal: 3 },
  )
  const pfcfStat = analysiereHistorischesMultiple(
    jahresSerie(paket, 'pfcf').map((x) => x.wert),
    { prefix: 'P/FCF', maxVal: 80, minVal: 3 },
  )

  if (klasse === 'bank' || klasse === 'float_finance') {
    const peEff = ltmPe ?? ntmPe
    if (peEff == null && ltmPb == null) {
      return {
        ...base,
        status: 'keine_daten',
        kennzahlen: [],
        kommentar: 'Keine KGV- oder KBV-Daten für die Bewertung verfügbar.',
        nichtRelevantGrund: null,
      }
    }
    const peStufe = kgvStat.bewerte(peEff)
    const chips: InvestmentHuerdeKennzahlChip[] = [
      {
        label: 'KGV (LTM)',
        wert: fmtMult(ltmPe),
        ton: kgvStat.ton(peEff),
      },
    ]
    if (kgvStat.avg5 != null) chips.push({ label: kgvStat.label5, wert: fmtMult(kgvStat.avg5), ton: 'neutral' })
    if (kgvStat.avg10 != null) chips.push({ label: kgvStat.label10, wert: fmtMult(kgvStat.avg10), ton: 'neutral' })
    chips.push({ label: 'KBV (P/B)', wert: fmtMult(ltmPb), ton: 'neutral' })

    const klassenLabel = klasse === 'bank' ? 'Banken' : 'Versicherern'
    if (peStufe === 'guenstig') {
      return {
        ...base,
        status: 'erfuellt',
        kennzahlen: chips,
        kommentar: `P/FCF ist bei ${klassenLabel} wegen Einlagen/Float nicht aussagekräftig — KGV (${fmtMult(peEff)}) liegt auf/unter dem eigenen Schnitt (${kgvStat.vergleichText}), KBV ${fmtMult(ltmPb)}.`,
        nichtRelevantGrund: null,
      }
    }
    if (peStufe === 'fair') {
      return {
        ...base,
        status: 'teilweise',
        kennzahlen: chips,
        kommentar: `P/FCF bei ${klassenLabel} nicht anwendbar. KGV (${fmtMult(peEff)}) liegt leicht über dem eigenen Schnitt (${kgvStat.vergleichText}) — Geduld bewahren.`,
        nichtRelevantGrund: null,
      }
    }
    return {
      ...base,
      status: 'nicht_erfuellt',
      kennzahlen: chips,
      kommentar: `KGV (${fmtMult(peEff)}) liegt deutlich über dem eigenen Durchschnitt (${kgvStat.vergleichText}) — zu teuer, besser auf der Watchlist parken.`,
      nichtRelevantGrund: null,
    }
  }

  const peEff = ltmPe ?? ntmPe
  if (peEff == null && ltmPfcf == null) {
    return {
      ...base,
      status: 'keine_daten',
      kennzahlen: [],
      kommentar: 'Keine KGV- oder P/FCF-Daten für die Bewertung verfügbar.',
      nichtRelevantGrund: null,
    }
  }

  // Konservatives 10-Jahres-Cashflow-Renditemodell (Video: 20 % Sicherheitsabschlag auf hist. CAGR)
  let irrPct: number | null = null
  let gKonservativPct: number | null = null
  let exitMultUsed: number | null = null
  if (fcf0Usd != null && fcf0Usd > 0 && marketCapUsd != null && marketCapUsd > 0) {
    const basisWachstum =
      kmZahl(paket, 'fcf_je_aktie_cagr_5y') ??
      cagrAusSerieLetzte(paket, 'fcf', 5) ??
      kmZahl(paket, 'eps_cagr_5y') ??
      kmZahl(paket, 'rev_cagr_5y') ??
      kmZahl(paket, 'fwd_eps_cagr_2y') ??
      kmZahl(paket, 'fwd_rev_cagr_2y')
    gKonservativPct = basisWachstum != null ? clamp(basisWachstum * 0.8, 3, 15) : 8
    exitMultUsed = Math.round(clamp(pfcfStat.refNiedrig ?? 20, 12, 25))
    const modell = berechneImplizierteRendite10J(fcf0Usd, marketCapUsd, gKonservativPct, exitMultUsed)
    irrPct = modell.irrPct
  }

  const peStufe = kgvStat.bewerte(peEff)
  const pfcfStufe = pfcfStat.bewerte(ltmPfcf)

  const chips: InvestmentHuerdeKennzahlChip[] = [
    {
      label: 'KGV LTM',
      wert: fmtMult(ltmPe),
      ton: kgvStat.ton(peEff),
    },
  ]
  if (kgvStat.avg5 != null) {
    chips.push({ label: kgvStat.label5, wert: fmtMult(kgvStat.avg5), ton: 'neutral' })
  }
  if (kgvStat.avg10 != null) {
    chips.push({ label: kgvStat.label10, wert: fmtMult(kgvStat.avg10), ton: 'neutral' })
  }
  chips.push({
    label: 'P/FCF LTM',
    wert: fmtMult(ltmPfcf),
    ton: pfcfStat.ton(ltmPfcf),
  })
  if (pfcfStat.avg5 != null) {
    chips.push({ label: pfcfStat.label5, wert: fmtMult(pfcfStat.avg5), ton: 'neutral' })
  }
  if (pfcfStat.avg10 != null) {
    chips.push({ label: pfcfStat.label10, wert: fmtMult(pfcfStat.avg10), ton: 'neutral' })
  }
  if (irrPct != null) {
    chips.push({
      label: 'Erw. Rendite 10J',
      wert: fmtPct(irrPct),
      ton: irrPct >= 10 ? 'positiv' : irrPct >= 7 ? 'warnung' : 'negativ',
    })
  }

  const modellHinweis =
    irrPct != null && gKonservativPct != null && exitMultUsed != null
      ? ` Modell (g=${fmtPct(gKonservativPct, 0)}, Exit ${exitMultUsed}×): ~${fmtPct(irrPct)} p.a.`
      : ''

  const peZuTeuer = peStufe === 'teuer'
  const pfcfZuTeuer = pfcfStufe === 'teuer'

  if (
    klasse === 'software' &&
    peZuTeuer &&
    ntmPe != null &&
    kgvStat.refHoch != null &&
    ntmPe <= kgvStat.refHoch * 1.05 &&
    !pfcfZuTeuer
  ) {
    return {
      ...base,
      status: 'teilweise',
      kennzahlen: chips,
      kommentar: `LTM-KGV (${fmtMult(ltmPe)}) deutlich über eigenem Schnitt (${kgvStat.vergleichText}), Forward-KGV (${fmtMult(ntmPe)}) liegt jedoch im Rahmen — Grenzfall.${modellHinweis}`,
      nichtRelevantGrund: null,
    }
  }

  if (peZuTeuer || pfcfZuTeuer || (irrPct != null && irrPct < 7)) {
    const ursachen: string[] = []
    if (peZuTeuer) {
      ursachen.push(
        kgvStat.hatHistorie
          ? `KGV ${fmtMult(peEff)} deutlich über eigenem Schnitt (${kgvStat.vergleichText})`
          : `KGV ${fmtMult(peEff)} ≥ 30× (keine Historie)`,
      )
    }
    if (pfcfZuTeuer) {
      ursachen.push(
        pfcfStat.hatHistorie
          ? `P/FCF ${fmtMult(ltmPfcf)} deutlich über eigenem Schnitt (${pfcfStat.vergleichText})`
          : `P/FCF ${fmtMult(ltmPfcf)} ≥ 30× (keine Historie)`,
      )
    }
    if (irrPct != null && irrPct < 7) ursachen.push(`erw. Rendite nur ${fmtPct(irrPct)}`)
    return {
      ...base,
      status: 'nicht_erfuellt',
      kennzahlen: chips,
      kommentar: `Zu teuer gegenüber der eigenen Historie / Renditehürde (${ursachen.join(', ')}) — auf der Watchlist parken.${modellHinweis}`,
      nichtRelevantGrund: null,
    }
  }

  if (
    (peStufe === 'guenstig' || peEff == null) &&
    (pfcfStufe === 'guenstig' || ltmPfcf == null) &&
    (irrPct == null || irrPct >= 10)
  ) {
    const schnitte: string[] = []
    if (kgvStat.hatHistorie && peEff != null) schnitte.push(`KGV ${fmtMult(peEff)} vs. ${kgvStat.vergleichText}`)
    if (pfcfStat.hatHistorie && ltmPfcf != null) schnitte.push(`P/FCF ${fmtMult(ltmPfcf)} vs. ${pfcfStat.vergleichText}`)
    return {
      ...base,
      status: 'erfuellt',
      kennzahlen: chips,
      kommentar:
        schnitte.length > 0
          ? `Attraktiv bewertet: auf oder unter eigenem Durchschnitt (${schnitte.join(' · ')}).${modellHinweis}`
          : `Attraktiv bewertet (noch keine ausreichende KGV-/P/FCF-Historie für 5J/10J-Ø).${modellHinweis}`,
      nichtRelevantGrund: null,
    }
  }

  const schnitte: string[] = []
  if (kgvStat.hatHistorie && peEff != null) schnitte.push(`KGV ${kgvStat.vergleichText}`)
  if (pfcfStat.hatHistorie && ltmPfcf != null) schnitte.push(`P/FCF ${pfcfStat.vergleichText}`)
  return {
    ...base,
    status: 'teilweise',
    kennzahlen: chips,
    kommentar:
      schnitte.length > 0
        ? `Fair bis leicht ambitioniert im Umfeld des eigenen Schnitts (${schnitte.join(' · ')}), aber ohne klaren Sicherheitsabschlag für 10–12 % Rendite.${modellHinweis}`
        : `Fair bis leicht ambitioniert bewertet — ohne klaren Sicherheitsabschlag für 10–12 % Rendite.${modellHinweis}`,
    nichtRelevantGrund: null,
  }
}

// ---------------------------------------------------------------------------
// Punkt 6 & 7: Qualitative Baseline (sofort ohne Warten, KI verfeinert)
// ---------------------------------------------------------------------------

function pruefeVerstaendlichkeitBasis(paket: FundamentaldatenPaket): InvestmentHuerdePunkt {
  const sektorLabel = [paket.sektor, paket.branche].filter(Boolean).join(' · ') || 'Branche unbekannt'
  const komplex = /biotech|derivative|investment banking|life sciences|pharmaceutical|semiconductor equipment|reinsurance/i.test(
    branchenText(paket.sektor, paket.branche),
  )
  const hatBeschreibung = Boolean(paket.beschreibung && paket.beschreibung.trim().length > 20)

  return {
    id: 'verstaendlichkeit',
    nummer: 6,
    titel: 'Geschäftsmodell (30-Sek.-Check)',
    frage: 'Ist das Geschäft in 30 Sekunden erklärbar?',
    zielText: 'Circle of Competence — einfach erklärbar inkl. Hauptrisiko',
    status: 'teilweise',
    kennzahlen: [{ label: 'Sektor', wert: paket.sektor || '–', ton: komplex ? 'warnung' : 'neutral' }],
    kommentar: hatBeschreibung
      ? `${sektorLabel}. ${komplex ? 'Komplexere Branche — tieferes Verständnis nötig. ' : ''}30-Sekunden-Pitch wird per KI geprüft …`
      : 'Keine Firmenbeschreibung hinterlegt — bitte selbst prüfen, ob du das Geschäftsmodell in 30 Sek. erklären kannst.',
    nichtRelevantGrund: null,
    istQualitativ: true,
    geschaeftsmodell30s: null,
  }
}

function pruefeBurggrabenBasis(paket: FundamentaldatenPaket): InvestmentHuerdePunkt {
  const brutto = kmZahl(paket, 'ltm_brutto')
  const roic5 = kmZahl(paket, 'roic_5y_avg')
  const watch = paket.mantra?.sellTriggerWatch ?? []
  const erosion = watch.find((w) => w.id === 'moat_erosion')
  const warnung = erosion?.status === 'warnung'

  const chips: InvestmentHuerdeKennzahlChip[] = []
  if (brutto != null) {
    chips.push({
      label: 'Bruttomarge',
      wert: fmtPct(brutto),
      ton: brutto >= 50 ? 'positiv' : brutto >= 30 ? 'neutral' : 'warnung',
    })
  }
  if (roic5 != null) {
    chips.push({
      label: 'ROIC 5J-Ø',
      wert: fmtPct(roic5),
      ton: roic5 >= 18 ? 'positiv' : roic5 >= 12 ? 'neutral' : 'warnung',
    })
  }
  if (erosion) {
    chips.push({
      label: 'Erosions-Check',
      wert: erosion.status === 'warnung' ? 'Warnung' : erosion.status === 'beobachten' ? 'Beobachten' : 'OK',
      ton: erosion.status === 'warnung' ? 'negativ' : erosion.status === 'beobachten' ? 'warnung' : 'positiv',
    })
  }

  let status: InvestmentHuerdeStatus = 'teilweise'
  let kommentar = 'Quantitative Moat-Indizien gemischt — qualitativer KI-Check zu Marke, Netzwerkeffekt und Wechselkosten läuft.'
  if (warnung) {
    status = 'nicht_erfuellt'
    kommentar = `Warnung vor Burggraben-Erosion: ${erosion?.begruendung || 'Margen oder Kapitalrendite unter Druck.'}`
  } else if ((brutto != null && brutto >= 50) || (roic5 != null && roic5 >= 18)) {
    status = 'erfuellt'
    kommentar = `Starke quantitative Moat-Indizien (${brutto != null ? `Bruttomarge ${fmtPct(brutto)}` : ''}${brutto != null && roic5 != null ? ', ' : ''}${roic5 != null ? `ROIC 5J-Ø ${fmtPct(roic5)}` : ''}) ohne Erosionswarnung.`
  }

  return {
    id: 'burggraben',
    nummer: 7,
    titel: 'Dauerhafter Burggraben',
    frage: 'Schützt ein starker Moat die Gewinne?',
    zielText: 'Marke, Netzwerkeffekt, Wechselkosten oder Preissetzungsmacht',
    status,
    kennzahlen: chips,
    kommentar,
    nichtRelevantGrund: null,
    istQualitativ: true,
    moatQuellen: [],
  }
}

// ---------------------------------------------------------------------------
// Zusammenfassung & Gesamturteil („Strenger Prüfer“)
// ---------------------------------------------------------------------------

function berechneZusammenfassungUndUrteil(punkte: InvestmentHuerdePunkt[]): {
  zusammenfassung: InvestmentHuerdeModell['zusammenfassung']
  gesamtUrteil: InvestmentHuerdeGesamtUrteil
  gesamtLabel: string
  gesamtHinweis: string
} {
  let erfuellt = 0
  let teilweise = 0
  let nichtErfuellt = 0
  let nichtRelevant = 0
  let keineDaten = 0

  for (const p of punkte) {
    if (p.status === 'erfuellt') erfuellt++
    else if (p.status === 'teilweise') teilweise++
    else if (p.status === 'nicht_erfuellt') nichtErfuellt++
    else if (p.status === 'nicht_relevant') nichtRelevant++
    else keineDaten++
  }

  const bewertbar = erfuellt + teilweise + nichtErfuellt
  const quantitativBewertbar = punkte
    .filter((p) => p.nummer <= 5 && p.status !== 'nicht_relevant' && p.status !== 'keine_daten')
    .length

  const zusammenfassung = {
    erfuellt,
    teilweise,
    nichtErfuellt,
    nichtRelevant,
    keineDaten,
    bewertbar,
  }

  if (quantitativBewertbar < 3) {
    return {
      zusammenfassung,
      gesamtUrteil: 'unvollstaendig',
      gesamtLabel: 'Unvollständig',
      gesamtHinweis: 'Zu wenige belastbare Kennzahlen vorhanden, um ein faires Gesamturteil zu fällen.',
    }
  }

  const kernFail = punkte.some((p) => p.nummer <= 4 && p.status === 'nicht_erfuellt')
  if (kernFail || nichtErfuellt >= 2) {
    const fails = punkte.filter((p) => p.status === 'nicht_erfuellt').map((p) => p.titel)
    return {
      zusammenfassung,
      gesamtUrteil: 'nicht_bestanden',
      gesamtLabel: 'Nicht bestanden',
      gesamtHinweis: `Strenger Prüfer: Durchgefallen bei ${fails.join(', ')} — laut Video-Prinzip aussortieren und die nächsten Qualitätstitel prüfen.`,
    }
  }

  const bewertung = punkte.find((p) => p.id === 'bewertung')
  const andereTeilweise = punkte.filter((p) => p.id !== 'bewertung' && p.status === 'teilweise').length
  if (
    bewertung &&
    (bewertung.status === 'nicht_erfuellt' || bewertung.status === 'teilweise')
  ) {
    return {
      zusammenfassung,
      gesamtUrteil: 'watchlist',
      gesamtLabel: 'Watchlist',
      gesamtHinweis:
        bewertung.status === 'nicht_erfuellt'
          ? 'Starkes Qualitätsunternehmen, aber aktuell zu teuer — auf der Watchlist parken und auf Rücksetzer warten.'
          : 'Qualität überzeugt, Bewertung liegt im Grenzbereich — auf Rücksetzer für bessere Sicherheitsmarge warten.',
    }
  }

  if (nichtErfuellt === 0 && andereTeilweise === 0) {
    return {
      zusammenfassung,
      gesamtUrteil: 'bestanden',
      gesamtLabel: 'Hürde bestanden',
      gesamtHinweis: `Alle ${erfuellt}/${bewertbar} relevanten Kriterien erfüllt — starker Kaufkandidat nach Checkliste.`,
    }
  }

  return {
    zusammenfassung,
    gesamtUrteil: 'watchlist',
    gesamtLabel: 'Watchlist',
    gesamtHinweis: `${erfuellt}/${bewertbar} erfüllt, ${teilweise} teilweise — solide Basis, aber offene Detailfragen vor einem Kauf klären.`,
  }
}

// ---------------------------------------------------------------------------
// Öffentliche Hauptfunktionen
// ---------------------------------------------------------------------------

export function bewerteInvestmenthuerde(
  paket: FundamentaldatenPaket,
  isin?: string | null,
): InvestmentHuerdeModell {
  const ticker = normTicker(paket, isin)
  const { kapitalProfil, modellKlasse, kapitalProfilLabel, kapitalProfilHinweis } =
    bestimmeKapitalProfilUndKlasse(paket)

  const punkte: InvestmentHuerdePunkt[] = [
    pruefeProfitabilitaet(paket, modellKlasse),
    pruefeWachstum(paket, modellKlasse),
    pruefeFinanzgesundheit(paket, modellKlasse),
    pruefeRoic(paket, modellKlasse),
    pruefeBewertung(paket, modellKlasse),
    pruefeVerstaendlichkeitBasis(paket),
    pruefeBurggrabenBasis(paket),
  ]

  const meta = berechneZusammenfassungUndUrteil(punkte)

  return {
    ticker,
    firmenname: paket.firmenname,
    isin: isin?.trim().toUpperCase() || null,
    sektor: paket.sektor,
    branche: paket.branche,
    kapitalProfil,
    kapitalProfilLabel,
    kapitalProfilHinweis,
    modellKlasse,
    punkte,
    ...meta,
    datenFingerprint: baueInvestmenthuerdeFingerprint(paket, isin),
    kiFazit: null,
    kiStand: null,
    kiModell: null,
  }
}

/**
 * Verbindet das deterministische Modell mit der Free-Tier-KI-Antwort.
 * Guardrail: Für Punkte 1–5 darf das LLM keinen deterministischen Fail schönreden;
 * numerische Stati bleiben unangetastet (außer explizit begründetem `nichtRelevant`).
 * Punkte 6 & 7 übernehmen KI-Status, 30s-Pitch und Moat-Quellen.
 */
export function mergeInvestmenthuerdeMitKi(
  basis: InvestmentHuerdeModell,
  ki: InvestmentHuerdeKiAntwort | null,
): InvestmentHuerdeModell {
  if (!ki) return basis
  const byId = new Map(ki.punkte.map((p) => [p.id, p]))

  const punkte = basis.punkte.map((p): InvestmentHuerdePunkt => {
    const kp = byId.get(p.id)
    if (!kp) return p

    // Deterministisches "nicht relevant" bleibt immer erhalten
    if (p.status === 'nicht_relevant') {
      return {
        ...p,
        nichtRelevantGrund: p.nichtRelevantGrund || kp.nichtRelevantGrund,
        kiAngereichert: true,
      }
    }

    if (p.istQualitativ) {
      const nextStatus: InvestmentHuerdeStatus = kp.nichtRelevant && kp.nichtRelevantGrund
        ? 'nicht_relevant'
        : kp.statusVorschlag ?? p.status
      return {
        ...p,
        status: nextStatus,
        kommentar: kp.kommentar || p.kommentar,
        nichtRelevantGrund: nextStatus === 'nicht_relevant' ? kp.nichtRelevantGrund : null,
        geschaeftsmodell30s:
          p.id === 'verstaendlichkeit' ? ki.geschaeftsmodell30s || null : p.geschaeftsmodell30s,
        moatQuellen:
          p.id === 'burggraben' ? ki.moatQuellen : p.moatQuellen,
        kiAngereichert: true,
      }
    }

    // Punkte 1–5: numerische Guardrails bewahren
    if (kp.nichtRelevant && kp.nichtRelevantGrund && kp.nichtRelevantGrund.trim().length >= 20) {
      return {
        ...p,
        status: 'nicht_relevant',
        kommentar: kp.kommentar || p.kommentar,
        nichtRelevantGrund: kp.nichtRelevantGrund.trim(),
        kiAngereichert: true,
      }
    }

    return {
      ...p,
      kommentar: kp.kommentar || p.kommentar,
      kiAngereichert: true,
    }
  })

  const meta = berechneZusammenfassungUndUrteil(punkte)
  return {
    ...basis,
    punkte,
    ...meta,
    kiFazit: ki.fazit || null,
    kiStand: ki.stand || null,
    kiModell: ki.kiModell || null,
  }
}
