/**
 * Typen für unternehmensspezifische US-SEC KPIs (10-K / 10-Q).
 *
 * Ebene A: Deterministische Segment-Profitabilität (Umsatz, Operating Income, Marge %).
 * Ebene B: Operative KPIs aus MD&A-Tabellen (Volumen, Preise, Wachstum, Retention, Kunden),
 *          hybrid extrahiert und deterministisch gegen den Original-Filing-Text verifiziert.
 */

export type SecKpiEinheit =
  | 'usd_mio'
  | 'usd_mrd'
  | 'prozent'
  | 'usd_je_einheit'
  | 'anzahl'
  | 'volumen'
  | 'ratio'

export type SecKpiKategorie =
  | 'segment_umsatz'
  | 'segment_ergebnis'
  | 'segment_marge'
  | 'konzern_finanzen'
  | 'konzern_marge'
  | 'volumen_aktivitaet'
  | 'preis_yield'
  | 'wachstum_retention'
  | 'kunden_netzwerk'
  | 'profitabilitaet'

export type SecKpiSektion =
  | 'segment_umsatz'
  | 'segment_ergebnis'
  | 'segment_marge'
  | 'konzern_marge'
  | 'operativ'

export type SecKpiQuelle = 'sec_xbrl' | 'sec_ixbrl' | 'sec_mda' | 'abgeleitet'

export type SecKpiStatus =
  | 'ok'
  | 'nicht_im_universum'
  | 'kein_us_sec_filer'
  | 'keine_kpis_gefunden'
  | 'ki_nicht_konfiguriert'
  | 'fehler'

export type SecKpiWertPunkt = {
  /** Normalisierter Key: z. B. `"FY2025"` oder `"FY2026-Q1"`. */
  periodenKey: string
  /** Lesbares Label: z. B. `"GJ 2025"`, `"Q3 2025"` oder `"Q1 FY26"`. */
  label: string
  /** Periodenende ISO (`YYYY-MM-DD`). */
  endDate: string
  /** Fiskaljahr (z. B. `2025` oder `2026`). */
  fiskalJahr: number
  /** Quartal `1–4` bei Quartalswerten, `null` bei Jahreswerten. */
  quartal: 1 | 2 | 3 | 4 | null
  wert: number
  /** YoY-Veränderung in % (vs. Vorjahr bzw. gleiches Fiskalquartal Vorjahr). */
  yoyPct: number | null
  /** Exakte YoY-Veränderung in Prozentpunkten (für Margen/Prozent-Serien). */
  yoyDeltaPp?: number | null
  /** Filing-Quelle, z. B. `"10-K 2025"` oder `"Abgeleitet (10-K − Q1–Q3)"`. */
  quelleFiling: string
  /** Kurzes wörtliches Zitat aus der Tabelle / dem Filing. */
  quellZitat: string | null
  /** `true` wenn die Zahl wörtlich im Original-Extrakt verifiziert oder deterministisch abgeleitet wurde. */
  verifiziert: boolean
  /** `true` wenn deterministisch aus `FY − (Q1 + Q2 + Q3)` berechnet. */
  abgeleitet?: boolean
}

export type SecCompanyKpiSerie = {
  /** Stabile kanonische ID (slug). */
  id: string
  /** Klarer KPI-Name (Original-Englisch / Branchenstandard). */
  name: string
  /** Optionale deutsche Kurzbezeichnung / 1-Satz-Erklärung. */
  beschreibung: string
  kategorie: SecKpiKategorie
  einheit: SecKpiEinheit
  /** Anzeigeeinheit, z. B. `"Mrd. USD"`, `"Mboe/d"`, `"Mio. Transaktionen"`, `"%"`, `"$/Boe"`. */
  einheitLabel: string
  /** `true` wenn Quartale zu einem Geschäftsjahr aufsummiert werden dürfen (für Q4-Ableitung). */
  additiv: boolean
  /** Optionale Zuordnung zu einem Geschäftssegment. */
  segment: string | null
  /** Übergeordnetes Reporting-Segment (z. B. Google Search → Google Services). */
  parentSegment?: string | null
  /** `true` wenn das Segment seit >= 2 Geschäftsjahren nicht mehr berichtet wird. */
  istHistorisch?: boolean
  /** Art der Marge für klare UI-Trennung (OI vs. Brutto vs. EBITDA vs. Netto vs. FCF). */
  margenTyp?: 'oi' | 'gross' | 'ebitda' | 'net' | 'fcf' | null
  /** Tabellensektion in der Fiscal.ai-Workbench. */
  sektion?: SecKpiSektion
  /** Primärquelle der Zeitreihe. */
  quelle?: SecKpiQuelle
  jahre: SecKpiWertPunkt[]
  quartale: SecKpiWertPunkt[]
  /** Rollierende 4-Quartals-Werte (TTM) für additive Serien, Margen & Quoten. */
  ttm?: SecKpiWertPunkt[]
  /** CAGR in % (nur für positive Jahreszeitreihen). */
  cagr3jPct?: number | null
  cagr5jPct?: number | null
  cagr10jPct?: number | null
}

export type SecSegmentProfitabilitaetEintrag = {
  name: string
  umsatzMio: number | null
  operatingIncomeMio: number | null
  margePct: number | null
  yoyUmsatzPct: number | null
  yoyOiPct: number | null
  anteilUmsatzPct: number | null
  /** Segment-Bruttogewinn (Mio. USD), separat von Operating Income! */
  grossProfitMio?: number | null
  /** Segment-Bruttomarge (%). */
  grossMarginPct?: number | null
  /** Berichtsebene: Reporting-Segment oder Disaggregations-Sublinie. */
  ebene?: 'segment' | 'sublinie'
  /** Übergeordnetes Reporting-Segment (für Sublinien). */
  parentSegment?: string | null
  /** `true` wenn der Eintrag aus `FY − (Q1 + Q2 + Q3)` abgeleitet wurde. */
  abgeleitet?: boolean
}

export type SecSegmentProfitabilitaetPeriode = {
  periodenKey: string
  label: string
  endDate: string
  fiskalJahr: number
  quartal: 1 | 2 | 3 | 4 | null
  quelleFiling: string
  segmente: SecSegmentProfitabilitaetEintrag[]
}

export type SecCompanyKpisPaket = {
  ok: boolean
  ticker: string
  isin: string | null
  cik: number
  firmenname: string
  waehrung: string
  geschaeftsjahrEndeMonat: number
  /** Ebene A: Segment-Umsatz, Operating Income & Marge (jährlich). */
  segmenteJahr: SecSegmentProfitabilitaetPeriode[]
  /** Ebene A: Segment-Umsatz, Operating Income & Marge (quartalsweise, inkl. abgeleitetem Q4). */
  segmenteQuartal: SecSegmentProfitabilitaetPeriode[]
  /** Ebene B: Unternehmensspezifische operative KPIs (jährlich & quartalsweise). */
  kpis: SecCompanyKpiSerie[]
  verarbeiteteAccessions: string[]
  anzahl10k: number
  anzahl10q: number
  /** Anteil wörtlich gegen Original-HTML verifizierter KPI-Datenpunkte (0–100 %). */
  verifiziertAnteilPct: number | null
  kiModell: string | null
  /** Ob die Extraktion kostenlos (FreeKey), bezahlt (BilledKey) oder gemischt lief. */
  kiAbrechnung?: 'free' | 'paid' | 'mixed' | 'none'
  /** Anzahl ausgeführter KI-Calls über den Free-Key. */
  kiCallsFree?: number
  /** Anzahl ausgeführter KI-Calls über den Billed-Key. */
  kiCallsPaid?: number
  /** Geschätzte Kosten in USD für Paid-Calls (0 bei Free-Key). */
  geschaetzteKostenUsd?: number
  ausCache: boolean
  geladenAm: string
  cacheVersion: number
  status: SecKpiStatus
  hinweis: string | null
  /** Event-gesteuerte Anomalie-Prüfung (Agent 2 — nur bei Validator-Triggern ausgeführt). */
  anomaliePruefung?: import('@/lib/portfolio-analyse/sec-company-kpis-anomalie-logik').SecKpiAnomalieBericht | null
}
