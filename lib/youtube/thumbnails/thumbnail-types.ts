/**
 * Zentrale Typen & Konstanten für die automatisierte Post-Production-Thumbnail-Engine.
 * Browser-sicher (kein `server-only`, kein `node:*`).
 */

export const THUMBNAIL_WIDTH = 1280
export const THUMBNAIL_HEIGHT = 720
/** Strenges YouTube-Dateigrößenlimit: 2 MB (wir halten Sicherheitsabstand). */
export const THUMBNAIL_MAX_BYTES = 2 * 1024 * 1024
export const THUMBNAIL_SAFE_TARGET_BYTES = 1_950_000
/** Small-Channel SEO-Titel-Korridor für Smartphone-Lesbarkeit (kein Abschneiden mit ...). */
export const THUMBNAIL_TITEL_MIN_ZEICHEN = 50
export const THUMBNAIL_TITEL_MAX_ZEICHEN = 70

export const THUMBNAIL_VARIANTEN = ['A', 'B', 'C'] as const
export type ThumbnailVarianteId = (typeof THUMBNAIL_VARIANTEN)[number]

export type ThumbnailPsychologie = 'konflikt_schmerz' | 'neugier_luecke' | 'kuehnes_urteil'

export type ThumbnailVisualCue =
  | 'crash_arrow'
  | 'split_question'
  | 'verdict_bar'
  | 'up_breakout'
  | 'gauge_arc'

export type ThumbnailLayout = 'hero_right' | 'split_vs' | 'bottom_monument'

export type ThumbnailModus = 'aktienanalyse' | 'aktienduell' | 'quarterly_earnings'

export type ThumbnailKontext = {
  modus: ThumbnailModus
  companyName: string
  ticker: string
  companyNameB?: string | null
  tickerB?: string | null
  quarterLabel?: string | null
  videoTitle: string
  titleOptions?: string[]
  centralConflict: string
  strongestAnchorMetric: string
  verdictSummary: string
  hookText?: string
  sector?: string | null
  industry?: string | null
  logoPathOrUrl?: string | null
  logoPathOrUrlB?: string | null
}

export type ThumbnailKonzept = {
  variante: ThumbnailVarianteId
  psychologie: ThumbnailPsychologie
  /** Extrem kurz & fett: max. 2–4 Wörter, darf den Videotitel NICHT wiederholen. */
  headline: string
  /** Optionales kurzes Anker-Badge über der Headline (z. B. `-49.6%`, `7/10 MOAT`). */
  subBadge?: string | null
  /** Ein einziger starker Hex-Akzent (Signal-Grün, Warn-Rot, Gold/Gelb oder Cyan). */
  accentColor: string
  visualCue: ThumbnailVisualCue
  /** Layout-Archetyp für echte visuelle Abwechslung zwischen Variante A, B und C. */
  layout?: ThumbnailLayout
  /** Optionale Kontrast-Labels für das 50/50 Rot-vs-Grün Split-Layout (z. B. `-$42B` vs `+39%`). */
  splitLeft?: string | null
  splitRight?: string | null
  /** Reiner Hintergrund-Bildprompt (STRICTLY NO TEXT / NO LETTERS / NO NUMBERS). */
  imagePrompt: string
  /** Passend ergänzender YouTube-Videotitel für diese Variante. */
  recommendedTitle: string
  rationale: string
}

export type ThumbnailBewertungEintrag = {
  variante: ThumbnailVarianteId
  score: number
  ctrPotenzial: number
  mobileLesbarkeit: number
  feedKontrast: number
  hookPassung: number
  recommendedTitle: string
  kurzbeschreibung: string
  staerken: string
  risiko: string
}

export type ThumbnailEmpfehlung = {
  bewertungen: ThumbnailBewertungEintrag[]
  gewinner: ThumbnailVarianteId
  gewinnerBegruendung: string
  abTestZweitVariante: ThumbnailVarianteId
  abTestBegruendung: string
  markdown: string
}

export type ThumbnailBildQuelle = 'gemini_image' | 'imagen' | 'editorial_backdrop'

export type ThumbnailArtefakt = {
  variante: ThumbnailVarianteId
  dateiName: 'thumbnail_A.png' | 'thumbnail_B.png' | 'thumbnail_C.png'
  dateiPfad: string | null
  storagePfad?: string | null
  bytes: number
  mimeType: 'image/png' | 'image/jpeg'
  breite: typeof THUMBNAIL_WIDTH
  hoehe: typeof THUMBNAIL_HEIGHT
  bildQuelle: ThumbnailBildQuelle
  konzept: ThumbnailKonzept
}

export type ThumbnailPaketErgebnis = {
  erstelltAm: string
  kontext: ThumbnailKontext
  artefakte: ThumbnailArtefakt[]
  empfehlung: ThumbnailEmpfehlung
  recommendationPath: string | null
  recommendationStoragePath?: string | null
  buffers?: Record<ThumbnailVarianteId, Buffer>
}
