/** Reine Typen für den autonomen Longform-YouTube-Produktions-Agenten, Daten-Audits & Analysten-Reviews. */
import type { AgentWochentag } from '@/lib/youtube/agent/zeitplan'
import type { LongformAbschnittId } from '@/lib/youtube/longform/longform-types'
import type { YoutubePrivacy } from '@/lib/youtube/youtube-upload-server'

export type AgentLongformModell = 'aktienanalyse' | 'aktienduell' | 'quarterly_earnings'
export type AgentVideoTyp = AgentLongformModell

export type AgentAuftragStatus =
  | 'wartend'
  | 'laeuft'
  | 'qa_warnung'
  | 'qa_fehler'
  | 'fertig'
  | 'fehler'

export type AgentQaZeitpunkt = {
  id: string
  label: string
  sekunden: number
  frame: number
  kapitelId?: LongformAbschnittId | string
  szene?: string
  erwarteterText: string
}

export type AgentStilleLuecke = {
  startSek: number
  endSek: number
  dauerSek: number
}

export type AgentAudioMessung = {
  dauerSek: number
  hatVideo: boolean
  hatAudio: boolean
  meanVolumeDb: number | null
  maxVolumeDb: number | null
  stilleLuecken: AgentStilleLuecke[]
}

export type AgentAudioQaBericht = {
  ok: boolean
  messung: AgentAudioMessung
  kritischeFehler: string[]
  warnungen: string[]
}

export type AgentVisionBefund = {
  frameId: string
  label: string
  sekunden: number
  status: 'ok' | 'warnung' | 'fehler'
  beschreibung: string
  problemtyp:
    | 'kein'
    | 'ueberlappung'
    | 'abgeschnitten'
    | 'leerer_frame'
    | 'doppeltes_label'
    | 'zahlen_widerspruch'
    | 'sonstiges'
}

export type AgentVisionQaBericht = {
  ok: boolean
  uebersprungen?: boolean
  gepruefteFrames: number
  score: number
  kritischeAnzahl: number
  warnungenAnzahl: number
  zusammenfassung: string
  befunde: AgentVisionBefund[]
}

export type AgentContentQaBericht = {
  ok: boolean
  kritischeFehler: string[]
  warnungen: string[]
}

export type AgentQaBericht = {
  gesamtStatus: 'PASS' | 'WARN' | 'FAIL'
  uploadErlaubt: boolean
  geprueftAm: string
  datenStand: string
  content: AgentContentQaBericht
  audio: AgentAudioQaBericht
  vision: AgentVisionQaBericht
}

export type AgentDatenReparaturAktion =
  | 'fill_series_gaps'
  | 'clean_valuation_outliers'
  | 'fix_share_splits'
  | 'clean_segments'
  | 'calibrate_moat'
  | 'reload_chart10k'
  | 'refresh_forensic'
  | 'enable_exclude_gross_margin'
  | 'calibrate_duel_moat'
  | 'reextract_earnings'

export type AgentDatenAuditPunkt = {
  id: string
  kategorie:
    | 'kurshistorie'
    | 'finanzreihen'
    | 'margen_logik'
    | 'aktien_splits'
    | 'bewertung'
    | 'roic_wacc'
    | 'segmente'
    | 'moat'
    | 'forensik'
    | 'earnings'
  label: string
  severity: 'ok' | 'warnung' | 'kritisch'
  detail: string
  autoReparierbar: boolean
  reparaturAktion?: AgentDatenReparaturAktion
}

export type AgentDatenReparatur = {
  aktion: AgentDatenReparaturAktion
  problem: string
  loesung: string
  erfolgreich: boolean
}

export type AgentDatenAuditErgebnis = {
  ok: boolean
  score: number
  punkte: AgentDatenAuditPunkt[]
  kritischeAnzahl: number
  warnungenAnzahl: number
}

export type AgentAnalystDimensionen = {
  zahlenIntegritaet: number
  boersenTiefe: number
  themaHinweise: number
  spannungsbogen: number
  ttsSprechbarkeit: number
  visualSync: number
}

export type AgentAnalystKapitelBefund = {
  kapitelId: string
  severity: 'ok' | 'warnung' | 'kritisch'
  problem: string
  korrekturAnweisung?: string
}

export type AgentAnalystReview = {
  gesamtScore: number
  ok: boolean
  dimensionen: AgentAnalystDimensionen
  staerken: string[]
  befunde: AgentAnalystKapitelBefund[]
  revisionsRunden: number
  behobeneProbleme: string[]
  fazit: string
}

export type AgentThumbnailEintrag = {
  variante: 'A' | 'B' | 'C'
  dateiName: 'thumbnail_A.png' | 'thumbnail_B.png' | 'thumbnail_C.png'
  storagePfad?: string | null
  lokalerPfad?: string | null
  headline: string
  recommendedTitle: string
  score: number
  kurzbeschreibung: string
  bildQuelle: 'gemini_image' | 'imagen' | 'editorial_backdrop'
}

export type AgentThumbnailPaketMeta = {
  erstelltAm: string
  gewinner: 'A' | 'B' | 'C'
  gewinnerBegruendung: string
  abTestZweitVariante: 'A' | 'B' | 'C'
  abTestBegruendung: string
  recommendationPath?: string | null
  recommendationStoragePath?: string | null
  markdown: string
  varianten: AgentThumbnailEintrag[]
}

export type AgentPackagingMeta = {
  titel: string
  titleOptions?: string[]
  pinnedComment?: string
  youtubeChapters?: { timestamp: string; title: string }[]
  thumbnails?: AgentThumbnailPaketMeta
}

export type AgentAnalystBericht = {
  modell: AgentLongformModell
  datenAuditVorher: AgentDatenAuditErgebnis
  reparaturen: AgentDatenReparatur[]
  datenAuditNachher: AgentDatenAuditErgebnis
  analystBriefing: string[]
  scriptReview: AgentAnalystReview | null
  packaging?: AgentPackagingMeta
  quellenLog?: string[]
  geprueftAm: string
}

export type AgentWorkerHeartbeat = {
  lastSeenAm: string
  mode: string
  currentJobId: string | null
  hostname: string | null
  online: boolean
  sekundenHer: number
}

export type AgentAutomatikStatus = {
  modus: 'cloud_inngest' | 'cloud_cron' | 'lokal_auto' | 'bereit'
  aktiv: boolean
  label: string
  hinweis: string
  lambdaBereit: boolean
  elevenLabsBereit: boolean
  inngestAktiv: boolean
  istVercel: boolean
  lokalerWorkerPid: number | null
  windowsAutostartAktiv: boolean | null
}

export type AgentAuftrag = {
  id: string
  woche: string | null
  geplantFuer: string
  typ: AgentLongformModell
  ticker: string
  isin: string | null
  firmenname: string | null
  tickerB: string | null
  isinB: string | null
  firmennameB: string | null
  thema: string
  hinweise: string
  quartal: string | null
  startAm: string | null
  wochentag: AgentWochentag | null
  uhrzeit: string | null
  zeitzone: string
  privacy: YoutubePrivacy
  status: AgentAuftragStatus
  schritt: string
  fortschritt: number
  projektId: string | null
  youtubeVideoId: string | null
  youtubeUrl: string | null
  studioUrl: string | null
  qaBericht: AgentQaBericht | null
  analystBericht: AgentAnalystBericht | null
  reparaturVersuche: number
  fehler: string | null
  erstelltAm: string
  aktualisiertAm: string
  gestartetAm: string | null
  beendetAm: string | null
}

export type WochenplanEingabeEintrag = {
  geplantFuer: string
  typ: AgentLongformModell
  ticker: string
  tickerB?: string | null
  wochentag?: AgentWochentag | null
  uhrzeit?: string | null
  startAm?: string | null
  thema: string
  hinweise?: string
  quartal?: string | null
}
