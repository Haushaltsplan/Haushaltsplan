/** Long-Form-Aktienanalyse: Projektzustand, Faktenblatt, Skript, Stimme. Client und Server. */
import type { SecKpiYoutubeBlock } from '@/lib/portfolio-analyse/sec-company-kpis-summary'

export const LONGFORM_INVEST_USD = 10_000

/** Fester Aufbau jedes Videos. Die Reihenfolge ändert sich nie. */
export const LONGFORM_ABSCHNITTE = [
  'hook',
  'chart10k',
  'geschaeft',
  'burggraben',
  'inhaber',
  'zahlen',
  'bewertung',
  'risiken',
  'scorecard',
  'fazit',
] as const
export type LongformAbschnittId = (typeof LONGFORM_ABSCHNITTE)[number]

/** 7-Kapitel High-End Format (GEMINI.md). `risiken`/`scorecard` bleiben im Union-Typ für ältere Projekte, fließen aber in `fazit` ein. */
export const LONGFORM_AKTIVE_ABSCHNITTE: LongformAbschnittId[] = [
  'chart10k',
  'geschaeft',
  'burggraben',
  'zahlen',
  'inhaber',
  'bewertung',
  'fazit',
]

export const LONGFORM_ABSCHNITT_TITEL: Record<LongformAbschnittId, string> = {
  hook: 'Hook',
  chart10k: '10 years, $10,000',
  geschaeft: 'How they make money',
  burggraben: 'The moat',
  inhaber: 'Capital & ownership',
  zahlen: 'The cash machine',
  bewertung: 'Valuation corridor',
  risiken: 'What could go wrong',
  scorecard: 'Scorecard',
  fazit: 'Risks, scorecard & buy zone',
}

export type LongformEinheit = 'usd' | 'pct' | 'pp' | 'x' | 'jahre' | 'score' | 'zahl' | 'text'

export type LongformFakt = {
  /** Stabile Kennung, z. B. „k10.endwert“. Das Skript verweist nur hierauf. */
  id: string
  label: string
  wert: number | null
  /** Englisch formatiert, so wie es im Video stehen darf. */
  text: string
  einheit: LongformEinheit
  /** ISO-Datum: Exportdatum oder Kursdatum. */
  stichtag: string
  /** Pfad bzw. Herkunft, für die Faktenblatt-Ansicht. */
  quelle: string
}

export type LongformChartPunkt = {
  d: string
  /** Total Return (Dividenden reinvestiert). */
  aktie: number
  /** Nur Kurs / Close, ohne Dividenden-Reinvest. */
  kursOhneDiv: number | null
  spy: number | null
  /** Sektor-ETF Total Return, falls bekannt. */
  sektor: number | null
}

export type LongformChart10k = {
  startDatum: string
  endDatum: string
  /** Wert eines 10.000-$-Investments, wöchentlich, Dividenden reinvestiert. */
  punkte: LongformChartPunkt[]
  /** Nur Kurs, ohne Dividenden — für den Dividendenanteil. */
  endwertNurKurs: number
  endwertGesamt: number
  endwertSpy: number | null
  endwertSektor: number | null
  /** Yahoo-Ticker des Sektor-ETFs (z. B. XLK), null wenn unbekannt/fehlend. */
  sektorEtf: string | null
  drawdown: { hochDatum: string; tiefDatum: string; pct: number } | null
  /** Handelswährung; die Rechnung läuft immer in USD. */
  waehrung: string
  jahre: number
}

export type LongformMoatPfeiler = { id: string; label: string; score: number; begruendung: string; risiko: string }

export type LongformMoat = {
  pfeiler: LongformMoatPfeiler[]
  score: number
  urteil: string
  geschaeftsmodell: string
  zerstoerung: string[]
}

export type LongformScorecardBalken = { label: string; wertText: string; position: number | null }

export type LongformScorecardSpalte = { titel: string; score: number | null; balken: LongformScorecardBalken[] }

export type LongformSegmentEintrag = {
  name: string
  anteilPct: number
  /** Operative Marge in Prozent, null wenn der 10-K sie nicht ausweist. */
  margePct: number | null
  /** Umsatzwachstum zum Vorjahr in Prozent, null ohne Vorjahr. */
  wachstumPct: number | null
}

export type LongformSegmente = {
  art: 'produkt' | 'geo'
  jahr: number | null
  eintraege: LongformSegmentEintrag[]
}

export type LongformJahresreiheId =
  | 'umsatz'
  | 'gewinn'
  | 'fcf'
  | 'marge'
  | 'roic'
  | 'capex'
  | 'schulden'
  | 'aktien'
  | 'kgv'
  | 'ev_ebitda'
  | 'ev_rev'
  | 'fcf_rendite'

/** Durchschnitt der letzten abgeschlossenen Jahre. Höchstens zehn, mindestens drei. */
export type LongformJahresSchnitt = {
  wert: number
  /** Jahre, die in den Durchschnitt eingingen. */
  jahre: number
  /** Abgeschlossene Jahre im Fenster, vor dem Ausfiltern. */
  fenster: number
  /** Negative Jahre sind aus dem Durchschnitt gefallen. */
  nurPositiv: boolean
}

export type LongformJahrespunkt = {
  jahr: number
  wert: number
  schaetzung: boolean
}

export type LongformJahreslinie = {
  id: string
  label: string
  punkte: LongformJahrespunkt[]
}

/** Große Zahl rechts oben. Dollar bleibt hell, nur ein Minus wird rot. */
export type LongformJahresGross = {
  text: string
  wert: number
  farbig: 'vorzeichen' | 'deckung' | 'neutral' | 'hell'
}

export type LongformJahresreihe = {
  id: LongformJahresreiheId
  label: string
  einheit: 'usd' | 'pct' | 'aktien' | 'x'
  /** balken: eine Geldreihe. linien: Margen, Aktienzahl oder ein Multiple. doppel: Schulden und Bargeld. roic: Linie plus eine WACC-Linie. */
  art: 'balken' | 'linien' | 'doppel' | 'roic'
  linien: LongformJahreslinie[]
  /** Aktuelle WACC-Schätzung in Prozent. Nur beim ROIC-Chart, keine Jahresreihe. */
  wacc: number | null
  /** Waagerechte Referenz. Bei Bewertungs-Charts der Durchschnitt der letzten bis zu zehn Jahre. */
  schnitt: LongformJahresSchnitt | null
  quelle: string
  gross: LongformJahresGross | null
}

export type LongformQuelle = {
  id: string
  name: string
  art: 'pdf' | 'bild' | 'text'
  /** Storage-Pfad im Bucket youtube-longform. */
  pfad: string
  mime: string
}

export type LongformFaktenblatt = {
  ticker: string
  firmenname: string
  isin: string | null
  symbolYahoo: string | null
  sektor: string | null
  branche: string | null
  beschreibung: string | null
  website: string | null
  exportDatum: string
  kursDatum: string | null
  fakten: LongformFakt[]
  chart: LongformChart10k | null
  moat: LongformMoat | null
  burggraben: LongformScorecardSpalte | null
  /** Alle vier Scorecard-Spalten. Leer bei alten Projekten. */
  scorecard?: LongformScorecardSpalte[]
  segmente: LongformSegmente | null
  /** Geografische Umsatzverteilung (zusätzlich zu Produktsegmenten). */
  geografien?: LongformSegmente | null
  /** Jahresreihen aus paket.zeilen. Leer, wenn der Export sie nicht hat. */
  reihen: LongformJahresreihe[]
  logoUrl: string | null
  /** Berichts-/Handelswährung des Exports (USD, EUR, GBP, CHF ...). */
  waehrung?: string
  /** true/false aus dem Cloud-Depot, null = unbekannt. */
  imDepot: boolean | null
  hinweise: string[]
  /** Stumme Karten nur für Einstiegsfotos. Nicht im Skript-Prompt. */
  hookKarten?: LongformHookKarte[]
  /** Market cap, WKN, ISIN — dieselbe Zeile auf jedem Einstiegsfoto. */
  hookBasis?: LongformHookBasis
  /** Deterministische Datenqualitäts-Prüfung (optional für ältere Projekte). */
  datenQualitaet?: {
    status: 'pass' | 'warn' | 'block'
    score: number
    checks: { id: string; label: string; ok: boolean; severity: 'ok' | 'warn' | 'error'; detail: string }[]
  }
  /** Verifizierte Forensic-Analyst-Insights aus 10-Q/10-K & Earnings Calls (strikte Belegpflicht). */
  forensicInsights?: LongformForensicInsights | null
  /** Deterministisch berechnete 5-Jahres-Renditespanne aus Konsens-Wachstum & Exit-Multiples. */
  renditeSpanne5J?: LongformRenditeSpanne5J | null
  /** Qualitaetsgepruefte US-SEC 10-K/10-Q KPIs & Segment-Profitabilitaet (100 % Englisch). */
  secKpiBlock?: SecKpiYoutubeBlock | null
}

/** Insight 1 (Kapitel 2): Konkreter Segment-Treiber oder -Gegenwind aus Filing/Call. */
export type LongformSegmentInsight = {
  segmentName: string
  direction: 'gegenwind' | 'rueckenwind'
  /** Max. 12 Wörter für die Detail-Card-Fußnote (z. B. "3-yr decline · AI summaries reduce clicks to third-party sites"). */
  calloutText: string
  /** Präziser 1-Satz-Fakt fürs Voiceover (ersetzt generischen Füllsatz). */
  voiceoverFact: string
  /** Wörtliches Zitat aus den gescrapten Quartals-/Call-Daten. */
  sourceEvidence: string
  /** Quelle, z. B. "Q4 2025 Earnings Call" oder "10-K FY2025". */
  sourceLabel: string
}

/** Insight 2 (Kapitel 4 oder 6): Konkrete GAAP-/Bilanz-/Margen- oder CapEx-Besonderheit. */
export type LongformAccountingInsight = {
  kapitel: 'zahlen' | 'bewertung'
  /** Bevorzugte Zahlenreihe für die Pill (z. B. "marge", "capex", "gewinn", "ev_ebitda"). */
  targetReihe: string
  /** Schlüsselwörter (lowercase), bei denen die Pill im Voiceover eingeblendet wird. */
  triggerKeywords: string[]
  /** Max. 10 Wörter (Großbuchstaben-Stil), z. B. "GAAP NET INCOME LIFTED BY NON-OPERATING GAINS". */
  pillText: string
  /** Präziser 1-Satz-Fakt fürs Voiceover. */
  voiceoverFact: string
  sourceEvidence: string
  sourceLabel: string
}

/** Insight 3 (Kapitel 7): Konkreter Bull-Case-Hebel & operatives Key Risk aus Call/Filing. */
export type LongformThesisInsight = {
  /** Kurze fettgedruckte/farbige Headline-Metrik, z. B. "~30% LOWER AI COMPUTE COST" oder "$205B CAPEX WAVE". */
  headlineMetric: string
  /** Kurzer, zweizeiliger Belegsatz aus dem Bericht/Call für die Karte. */
  detailText: string
  /** Präziser 1-Satz-Fakt fürs Voiceover. */
  voiceoverFact: string
  sourceEvidence: string
  sourceLabel: string
}

export type LongformRenditeSpanne5J = {
  baseCagrPct: number
  bullCagrPct: number
  baseExitMultiple: number
  bullExitMultiple: number
  currentMultiple: number
  multipleBasisLabel: string
  multipleRangeText: string
  growthCagrPct: number
  growthQuelle: string
  divYieldPct: number
}

export type LongformThesisGuardrails = {
  holdsIf: [string, string]
  exitIf: [string, string]
  holdsVoiceover: string
  exitVoiceover: string
  sourceEvidence: string
  sourceLabel: string
}

/** Insight 4 (Kapitel 1, 2 & 7): Aktuelle operative Entwicklung + konkrete positive & negative Auswirkung. */
export type LongformCatalystInsight = {
  /** Kurze Headline-Kennzahl oder Label (max. 6 Wörter, Großbuchstaben). */
  headlineMetric: string
  /** Was passiert gerade operativ beim Unternehmen (1 klarer Satz in einfachem Englisch)? */
  whatIsHappening: string
  /** Positive Auswirkung / Upside für Aktionäre, wenn die Wette aufgeht. */
  positiveImpact: string
  /** Negative Auswirkung / Downside für Aktionäre, wenn die Wette stockt oder scheitert. */
  negativeImpact: string
  /** Präziser 1-Satz-Fakt fürs Voiceover (ersetzt generischen Füllsatz). */
  voiceoverFact: string
  /** Wörtliches Zitat aus den gescrapten Quartals-/Call-/SEC-Daten. */
  sourceEvidence: string
  sourceLabel: string
}

export type LongformForensicInsights = {
  extractedAt: string
  segmentInsight: LongformSegmentInsight | null
  accountingInsight: LongformAccountingInsight | null
  bullInsight: LongformThesisInsight | null
  riskInsight: LongformThesisInsight | null
  thesisGuardrails?: LongformThesisGuardrails | null
  catalystInsight?: LongformCatalystInsight | null
}

export type LongformHookKarte = { wert: string; label: string; quelle: string }

export type LongformHookBasis = {
  marketCap: string | null
  wkn: string | null
  isin: string | null
}

export const LONGFORM_HOOK_TYPEN = [
  'zahl_schock',
  'gegen_konsens',
  'produkt_alltag',
  'gruender_story',
  'schlechtester_tag',
  'mythos_fakt',
  'rivalen_vergleich',
  'offene_frage',
] as const
export type LongformHookTyp = (typeof LONGFORM_HOOK_TYPEN)[number]

export type LongformHookVorschlag = {
  typ: LongformHookTyp
  leitfrage: string
  /** 2–4 Sätze, gesprochen. */
  saetze: { text: string; faktIds: string[] }[]
  /** Warum dieser Winkel zu den Daten passt, für dich im Studio. */
  begruendung: string
}

export const LONGFORM_SZENEN = [
  'hook_zahl',
  'hook_frage',
  'hook_bild',
  'chart_linie',
  'chart_endwert',
  'chart_drawdown',
  'chart_vergleich',
  'moat_geschaeft',
  'moat_pfeiler',
  'moat_scorecard',
  'moat_finanzen',
  'moat_segmente',
  'zahl_reihe',
  'inhaber_anteile',
  'bewertung_zahl',
  'risiko_karte',
  'scorecard_spalten',
  'fazit_antwort',
  'bild',
  'titel_karte',
  'abo_karte',
  'disclaimer',
  'schluss',
] as const
export type LongformSzenenTyp = (typeof LONGFORM_SZENEN)[number]

export type LongformVisual = {
  szene: LongformSzenenTyp
  /** Worauf die Kamera zielt, z. B. Pfeiler-ID oder „endwert“. */
  fokus?: string | null
  /** Wort im Satz, bei dem Zahl/Zoom einsetzt. */
  betonung?: string | null
  /** Englischer Suchbegriff für Fotos, nur bei szene „bild“ oder „hook_bild“. */
  bildWunsch?: string | null
  /** Firmennamen, die dieser Satz wirklich nennt. Höchstens vier. */
  konkurrenten?: string[] | null
  /** Gefundene Logos dazu. Ein Name ohne Logo fehlt. */
  konkurrentLogos?: { name: string; url: string }[] | null
}

export type LongformPruefHinweis = {
  art: 'zahl_ohne_fakt' | 'fakt_unbekannt' | 'floskel' | 'wiederholung' | 'behauptung' | 'sprache'
  text: string
}

export type LongformSatz = {
  id: string
  /** Bereinigter Display-Text (ohne Audio-Tags / phonetische Hilfen) für Remotion Captions & Sync. */
  text: string
  displayText?: string
  /** Eleven-v4-TTS-Text inkl. erlaubter Inline-Audio-Tags & Finanz-Normalisierung. */
  ttsText?: string
  faktIds: string[]
  visual: LongformVisual
  hinweise?: LongformPruefHinweis[]
}

export type LongformAbschnitt = { id: LongformAbschnittId; titel: string; saetze: LongformSatz[] }

export type LongformSkript = {
  leitfrage: string
  hookTyp: LongformHookTyp
  abschnitte: LongformAbschnitt[]
  /** Kernformulierungen für den Wiederholungscheck späterer Videos. */
  kernphrasen: string[]
}

export type LongformStimmeEinstellungen = {
  stability: number
  similarity: number
  style: number
  speed: number
}

/**
 * Long-Form-Defaults für Eleven v4 (nur Stability/Similarity wirken).
 * style/speed bleiben im Typ für ältere Takes, werden an v4 nicht gesendet.
 */
export const LONGFORM_STIMME_STANDARD: LongformStimmeEinstellungen = {
  stability: 0.54,
  similarity: 0.72,
  style: 0,
  speed: 1,
}

export type LongformWort = { text: string; startMs: number; endMs: number }

export type LongformTake = {
  id: string
  pfad: string
  /** Signierte URL, nur zur Laufzeit befüllt. */
  url?: string
  dauerMs: number
  woerter: LongformWort[]
  /** Fingerprint aus Text + Einstellungen: gleicher Fingerprint = kein neuer Aufruf. */
  fp: string
  /** Wenn FFmpeg `atempo` VOR dem Alignment/Timestamp-Schritt angewandt wurde (z. B. 1.12). */
  tempoApplied?: number
  erstellt: string
}

export type LongformSatzStimme = {
  aktiv: string | null
  takes: LongformTake[]
  /** Überschreibt die globalen Einstellungen für genau diesen Satz. */
  einstellungen?: LongformStimmeEinstellungen | null
}

export type LongformBild = {
  id: string
  quelle: 'upload' | 'wikimedia' | 'openverse' | 'pixabay'
  art: 'foto' | 'video'
  pfad: string
  url?: string
  breite: number | null
  hoehe: number | null
  /** Für die Videobeschreibung. Leer bei eigenen Uploads. */
  credit: string | null
  suchbegriff: string
}

export type LongformBildKandidat = Omit<LongformBild, 'pfad' | 'id'> & {
  /** Vorschau zur Auswahl; wird erst bei Bestätigung heruntergeladen. */
  vorschauUrl: string
  originalUrl: string
  /** 0–10 aus der KI-Bildprüfung, null = nicht geprüft. */
  eignung: number | null
  eignungGrund: string | null
}

export type LongformVarianten = {
  hookSzene: 'hook_zahl' | 'hook_frage' | 'hook_bild'
  chartStil: 'linie_flaeche' | 'linie_schlank'
  moatLayout: 'karten' | 'balken'
  aboPosition: number
  aboText: string
  akzent: string
  kameraSeed: number
}

export type LongformQuellenDigest = {
  fingerprint: string
  text: string
  erstelltAm: string
}

/** Deterministischer Fingerprint über alle hochgeladenen Projekt-Quellen (client- & CLI-sicher). */
export function berechneQuellenFingerprint(quellen: LongformQuelle[]): string {
  return [...quellen]
    .map((q) => `${q.id}:${q.pfad}:${q.mime}`)
    .sort()
    .join('|')
}

export type LongformProjektZustand = {
  version: 1
  thema: string
  /** Freitext, wie der Hook klingen soll. Geht in die Hook-Vorschläge und in den Hook-Abschnitt. */
  hookHinweis?: string
  faktenblatt: LongformFaktenblatt
  quellen: LongformQuelle[]
  /** Einmalig mit MODEL_FAST (gemini-helium) verdichteter Quellen-Digest (~3k Tokens), damit niemals wiederholt 18 MB Roh-PDFs gesendet werden. */
  quellenDigest?: LongformQuellenDigest | null
  hooks: LongformHookVorschlag[] | null
  gewaehlterHook: number | null
  skript: LongformSkript | null
  stimme: {
    global: LongformStimmeEinstellungen
    saetze: Record<string, LongformSatzStimme>
  }
  bilder: Record<string, LongformBild | null>
  varianten: LongformVarianten
  musik: { aktiv: boolean; pegel: number }
  /** Instrumentales Bett pro Abschnitt. Der Schlüssel ist der Abschnitt, der Fingerprint der Text plus Länge. */
  musikStuecke?: Partial<Record<LongformAbschnittId, LongformMusikStueck>>
  denkstufe: 'low' | 'medium' | 'high'
  /** null = noch nicht gewählt. true = investiert, false = nicht investiert. */
  investiert: boolean | null
  /** Nachgereichte Konkurrenten-Logos. Schlüssel ist der Firmenname in Kleinbuchstaben. */
  konkurrentLogos?: Record<string, { name: string; pfad: string; url?: string }>
  /** Kapitel, die geprüft und freigegeben sind (Reihenfolge egal). */
  freigegeben?: LongformAbschnittId[]
  /** Welches Kapitel gerade bearbeitet wird. Beliebige Reihenfolge. */
  aktivesKapitel?: LongformAbschnittId | null
  /** Export-Tempo: 1 = normal, 1.1 / 1.12 = strafferes Erzähltempo (Voice + Timeline). */
  wiedergabeTempo?: 1 | 1.1 | 1.12
  /** Fertige Kapitel-MP4s. Der Schlussfilm setzt nur diese Dateien aneinander. */
  kapitelDateien?: Partial<Record<LongformAbschnittId, LongformKapitelDatei>>
}

/** Dauerhafter Standard für Longform-Exporte (Agent & neue Studio-Projekte). Takes bleiben 1.0 bzw. atempo-vorberechnet. */
export const LONGFORM_STANDARD_TEMPO: 1 | 1.1 | 1.12 = 1.1

export type LongformKapitelDatei = { pfad: string; url?: string; dauerMs: number }

export type LongformMusikStueck = { pfad: string; fp: string; url?: string }

export type LongformProjektKurz = {
  id: string
  ticker: string
  firmenname: string
  titel: string | null
  aktualisiertAm: string
}

export type LongformProjekt = LongformProjektKurz & { zustand: LongformProjektZustand }
