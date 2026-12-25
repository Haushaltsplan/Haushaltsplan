/**
 * Konfiguration, statistische Leitplanken & Hilfsfunktionen für die YouTube Analytics Pipeline.
 * Bewusst ohne `server-only`, damit Client, CLI und Unit-Tests identische Regeln nutzen.
 */
import type {
  AnalysisStatus,
  AnalyticsGuardrailConfig,
  SnapshotWindow,
  YoutubeVideoType,
} from '@/lib/youtube/analytics/analytics-types'

export const DEFAULT_MIN_AGE_HOURS = 72
export const DEFAULT_MIN_VIEWS = 150
export const DEFAULT_DROP_THRESHOLD_PCT = 4.0
export const DEFAULT_SPIKE_THRESHOLD_PCT = 2.5

export const VIDEO_TYPE_LABELS: Record<YoutubeVideoType, string> = {
  deep_dive: 'Deep Dive',
  duel: 'Duel',
  earnings: 'Earnings',
  short: 'Short',
  other: 'Sonstige',
  unknown: 'Unbekannt',
}

export const TRAFFIC_SOURCE_LABELS: Record<string, string> = {
  BROWSE: 'Startseite (Browse)',
  SUGGESTED: 'Vorgeschlagen (Suggested)',
  YT_SEARCH: 'YouTube-Suche',
  EXT_URL: 'Extern',
  SUBSCRIBER: 'Abos / Benachrichtigungen',
  YT_CHANNEL: 'Kanalseite',
  NO_LINK_OTHER: 'Direkt / Unbekannt',
  PLAYLIST: 'Playlist',
  SHORTS: 'Shorts-Feed',
  END_SCREEN: 'Abspann',
  ANNOTATION: 'Infokarte / Annotation',
  RELATED_VIDEO: 'Verknüpftes Video',
  YT_OTHER_PAGE: 'Sonstige YouTube-Seite',
  NOTIFICATION: 'Benachrichtigung',
  ADVERTISING: 'Werbung',
}

export const DEVICE_TYPE_LABELS: Record<string, string> = {
  MOBILE: 'Mobile',
  TV: 'TV / Smart-TV',
  DESKTOP: 'Desktop',
  TABLET: 'Tablet',
  GAME_CONSOLE: 'Konsole',
  UNKNOWN_PLATFORM: 'Unbekannt',
}

function parseNumberEnv(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (!raw?.trim()) return fallback
  const n = Number(raw.trim().replace(',', '.'))
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

/** Liest die aktiven statistischen Leitplanken aus Env (`YT_ANALYTICS_*`) und optionalen Overrides. */
export function leseAnalyticsConfig(
  overrides?: Partial<AnalyticsGuardrailConfig>,
): AnalyticsGuardrailConfig {
  const envMinAge = parseNumberEnv(process.env.YT_ANALYTICS_MIN_AGE_HOURS, DEFAULT_MIN_AGE_HOURS, 0, 24 * 365)
  const envMinViews = parseNumberEnv(process.env.YT_ANALYTICS_MIN_VIEWS, DEFAULT_MIN_VIEWS, 0, 1_000_000)
  const envDrop = parseNumberEnv(process.env.YT_ANALYTICS_DROP_THRESHOLD_PCT, DEFAULT_DROP_THRESHOLD_PCT, 0.5, 50)
  const envSpike = parseNumberEnv(process.env.YT_ANALYTICS_SPIKE_THRESHOLD_PCT, DEFAULT_SPIKE_THRESHOLD_PCT, 0.5, 50)

  const minAgeHours =
    overrides?.minAgeHours != null && Number.isFinite(overrides.minAgeHours)
      ? Math.max(0, Math.round(overrides.minAgeHours))
      : Math.round(envMinAge)
  const minViews =
    overrides?.minViews != null && Number.isFinite(overrides.minViews)
      ? Math.max(0, Math.round(overrides.minViews))
      : Math.round(envMinViews)
  const dropThresholdPctPoints =
    overrides?.dropThresholdPctPoints != null && Number.isFinite(overrides.dropThresholdPctPoints)
      ? Math.max(0.5, overrides.dropThresholdPctPoints)
      : envDrop
  const spikeThresholdPctPoints =
    overrides?.spikeThresholdPctPoints != null && Number.isFinite(overrides.spikeThresholdPctPoints)
      ? Math.max(0.5, overrides.spikeThresholdPctPoints)
      : envSpike

  return {
    minAgeHours,
    minViews,
    dropThresholdPctPoints,
    spikeThresholdPctPoints,
  }
}

/** Ordnet einen Snapshot anhand des Videoalters einem konsistenten Vergleichsfenster zu. */
export function klassifiziereSnapshotWindow(ageHours: number): SnapshotWindow {
  if (!Number.isFinite(ageHours) || ageHours < 0) return 'manual'
  if (ageHours < 72) return '48h'
  if (ageHours < 240) return '7d'
  if (ageHours < 1080) return '28d'
  if (ageHours < 2880) return '90d'
  return 'lifetime'
}

/**
 * Harte statistische Leitplanke gegen Datenrauschen:
 * Ein Video wird erst dann als `qualified` für Retention-/Musteranalysen gewertet,
 * wenn es mindestens `minAgeHours` alt ist UND mindestens `minViews` Aufrufe/Engaged Views erreicht hat.
 */
export function bewerteDatenQualitaet(
  input: { videoAgeHours: number; views: number; engagedViews?: number | null },
  config: AnalyticsGuardrailConfig,
): { analysisStatus: AnalysisStatus; insufficientReason: string | null } {
  const age = Math.max(0, Number.isFinite(input.videoAgeHours) ? input.videoAgeHours : 0)
  const views = Math.max(0, Number.isFinite(input.views) ? input.views : 0)
  const engaged =
    input.engagedViews != null && Number.isFinite(input.engagedViews) && input.engagedViews > 0
      ? input.engagedViews
      : null
  const effectiveViews = engaged != null ? Math.max(views, engaged) : views

  const zuJung = age < config.minAgeHours
  const zuWenigViews = effectiveViews < config.minViews

  if (!zuJung && !zuWenigViews) {
    return { analysisStatus: 'qualified', insufficientReason: null }
  }

  const gruende: string[] = []
  if (zuJung) {
    gruende.push(`Video erst ${Math.floor(age)} Std. alt (min. ${config.minAgeHours} Std.)`)
  }
  if (zuWenigViews) {
    gruende.push(`nur ${Math.round(effectiveViews)} Aufrufe (min. ${config.minViews})`)
  }

  return {
    analysisStatus: 'insufficient_data',
    insufficientReason: gruende.join(' · '),
  }
}

/** Parst ISO-8601-Videolängen aus der YouTube Data API v3 (z. B. `PT1H14M23S`, `PT6M45S`, `PT58S`). */
export function parseIso8601Duration(iso: string | null | undefined): number {
  if (!iso) return 0
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(iso.trim())
  if (!m) return 0
  const days = Number(m[1] ?? 0)
  const hours = Number(m[2] ?? 0)
  const mins = Number(m[3] ?? 0)
  const secs = Number(m[4] ?? 0)
  return days * 86400 + hours * 3600 + mins * 60 + secs
}

/** Formatiert Sekunden als `MM:SS` (oder `H:MM:SS` ab 1 Stunde). */
export function formatTimestampSekunden(seconds: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0))
  const h = Math.floor(safe / 3600)
  const m = Math.floor((safe % 3600) / 60)
  const s = safe % 60
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/** Erkennt das Video-Format anhand des Agent-Auftrags oder einer deterministischen Heuristik. */
export function erkenneVideoFormat(input: {
  title: string
  durationSeconds: number
  agentTyp?: string | null
}): YoutubeVideoType {
  const agentTyp = (input.agentTyp ?? '').trim().toLowerCase()
  if (agentTyp === 'aktienanalyse' || agentTyp === 'longform') return 'deep_dive'
  if (agentTyp === 'aktienduell' || agentTyp === 'duel') return 'duel'
  if (agentTyp === 'quarterly_earnings' || agentTyp === 'earnings') return 'earnings'

  if (input.durationSeconds > 0 && input.durationSeconds <= 90) return 'short'
  const title = input.title || ''
  if (/\bvs\.?\b|\bduel\b|\bhead[- ]to[- ]head\b|\bcomparison\b/i.test(title)) return 'duel'
  if (/\bearnings\b|\bq[1-4]\s*20\d{2}\b|\bquarterly\b|\bquartalszahlen\b/i.test(title)) return 'earnings'
  if (input.durationSeconds >= 480) return 'deep_dive'
  return 'unknown'
}

export function trafficSourceLabel(sourceType: string): string {
  const key = sourceType.trim().toUpperCase()
  return TRAFFIC_SOURCE_LABELS[key] ?? sourceType
}

export function deviceTypeLabel(deviceType: string): string {
  const key = deviceType.trim().toUpperCase()
  return DEVICE_TYPE_LABELS[key] ?? deviceType
}
