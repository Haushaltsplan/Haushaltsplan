/**
 * Deterministische Aggregations-, Retention-Drop-Erkennungs-, Kapitel-Heatmap-, CSV-Import- & Markdown-Report-Logik.
 * Keine KI-Halluzinationen, keine Mathe durch das LLM: Alle Kennzahlen werden hier exakt berechnet.
 * Bewusst ohne `server-only`, damit Unit-Tests alle Funktionen direkt prüfen können.
 */
import {
  VIDEO_TYPE_LABELS,
  bewerteDatenQualitaet,
  countryLabel,
  deviceTypeLabel,
  formatiereUtcUndEst,
  formatTimestampSekunden,
  normalisiereStudioTrafficSource,
  parseVideoChapters,
  playbackLocationLabel,
  subscribedStatusLabel,
  trafficSourceLabel,
} from '@/lib/youtube/analytics/analytics-config'
import type {
  AnalyticsGuardrailConfig,
  AnalyticsReportSummaryJson,
  ChannelLongformSplit,
  ChapterHeatmapRow,
  ChapterRetentionEntry,
  CountryBreakdownEntry,
  CrossChannelAggregation,
  DailyTrendPoint,
  DeviceTypeEntry,
  ExcludedVideoInfo,
  FormatAggregation,
  HookMetrics,
  ParsedChapter,
  PlaybackLocationEntry,
  RecurringDropZone,
  RecurringSpikeZone,
  RetentionBucketAvg,
  RetentionDrop,
  RetentionPoint,
  RetentionSpike,
  SearchTermEntry,
  StudioCtrImportRow,
  StudioCtrTrafficSourceRow,
  SubscribedStatusEntry,
  TemplateVersionSummary,
  TrafficSourceEntry,
  VelocityType,
  VideoCorrelationPoint,
  VideoPackagingInfo,
  VideoWithLatestSnapshot,
  YoutubeAnalyticsChannelSnapshot,
  YoutubeAnalyticsSnapshot,
  YoutubeVideoType,
  YoutubeVideoTypeFilter,
} from '@/lib/youtube/analytics/analytics-types'

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000
}

function mean(values: number[]): number {
  if (values.length === 0) return 0
  return values.reduce((acc, v) => acc + v, 0) / values.length
}

function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = values.slice().sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
}

/**
 * Liefert die konsistente Analytics-API-v2-Aufrufzahl (ohne Data-API-v3-Echtzeit-Lag-Verzerrung).
 * Reihenfolge: explizites `analyticsViews` → Summe `playbackLocations.views` → Summe `trafficSources.views` → `views`.
 */
export function resolveAnalyticsViews(
  snapshot: Pick<YoutubeAnalyticsSnapshot, 'views' | 'analyticsViews' | 'playbackLocations' | 'trafficSources'>,
): number {
  if (snapshot.analyticsViews != null && Number.isFinite(snapshot.analyticsViews) && snapshot.analyticsViews > 0) {
    return Math.round(snapshot.analyticsViews)
  }
  const playbackSum = (snapshot.playbackLocations ?? []).reduce((acc, p) => acc + (Number(p.views) || 0), 0)
  if (playbackSum > 0) return Math.round(playbackSum)
  const trafficSum = (snapshot.trafficSources ?? []).reduce((acc, t) => acc + (Number(t.views) || 0), 0)
  if (trafficSum > 0) return Math.round(trafficSum)
  return Math.max(0, Math.round(snapshot.views || 0))
}

/**
 * Zweiphasige Drop-Erkennung:
 * 1. Steile Einzelsegmente (>= `dropThresholdPctPoints`) — erfasst typische Intro-Drops zuverlässig.
 * 2. Rollende Mehrschritt-Fenster (3–5 Punkte) im Mittel-/Schlussteil (`elapsedRatio > 0.08`) —
 *    erfasst auch schrittweise Kapitel-Verluste auf glatten 100-Punkte-Kurven.
 */
export function erkenneRetentionDropsUndSpikes(
  curve: RetentionPoint[],
  durationSeconds: number,
  config: AnalyticsGuardrailConfig,
): { drops: RetentionDrop[]; spikes: RetentionSpike[] } {
  if (!curve || curve.length < 3) {
    return { drops: [], spikes: [] }
  }

  const sorted = curve
    .slice()
    .filter((p) => Number.isFinite(p.elapsedRatio) && Number.isFinite(p.audienceWatchRatio))
    .sort((a, b) => a.elapsedRatio - b.elapsedRatio)

  if (sorted.length < 3) {
    return { drops: [], spikes: [] }
  }

  const dropThresh = config.dropThresholdPctPoints
  const spikeThresh = config.spikeThresholdPctPoints

  // Phase 1: Steile Einzelsegmente sammeln & angrenzende verschmelzen
  const rawDrops: RetentionDrop[] = []
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]!
    const curr = sorted[i]!
    const deltaPct = (prev.audienceWatchRatio - curr.audienceWatchRatio) * 100
    if (deltaPct >= dropThresh) {
      rawDrops.push({
        startRatio: round3(prev.elapsedRatio),
        endRatio: round3(curr.elapsedRatio),
        startSec: Math.round(prev.elapsedSeconds || prev.elapsedRatio * durationSeconds),
        endSec: Math.round(curr.elapsedSeconds || curr.elapsedRatio * durationSeconds),
        dropPctPoints: round2(deltaPct),
        watchRatioBefore: round3(prev.audienceWatchRatio),
        watchRatioAfter: round3(curr.audienceWatchRatio),
      })
    }
  }

  const mergedDrops: RetentionDrop[] = []
  for (const d of rawDrops) {
    const last = mergedDrops[mergedDrops.length - 1]
    if (last && d.startRatio - last.endRatio <= 0.025) {
      last.endRatio = d.endRatio
      last.endSec = d.endSec
      last.watchRatioAfter = d.watchRatioAfter
      last.dropPctPoints = round2((last.watchRatioBefore - last.watchRatioAfter) * 100)
    } else {
      mergedDrops.push({ ...d })
    }
  }

  // Phase 2: Rollende Mehrschritt-Drops nach dem Intro (elapsedRatio > 0.08)
  const midMinDelta = Math.max(3.0, dropThresh * 0.85)
  const midCandidates: RetentionDrop[] = []
  const windowStep = sorted.length >= 40 ? 4 : 2

  for (let i = 0; i + windowStep < sorted.length; i++) {
    const startPt = sorted[i]!
    const endPt = sorted[i + windowStep]!
    if (startPt.elapsedRatio <= 0.08) continue
    if (endPt.elapsedRatio - startPt.elapsedRatio > 0.09) continue
    const deltaPct = (startPt.audienceWatchRatio - endPt.audienceWatchRatio) * 100
    if (deltaPct >= midMinDelta) {
      midCandidates.push({
        startRatio: round3(startPt.elapsedRatio),
        endRatio: round3(endPt.elapsedRatio),
        startSec: Math.round(startPt.elapsedSeconds || startPt.elapsedRatio * durationSeconds),
        endSec: Math.round(endPt.elapsedSeconds || endPt.elapsedRatio * durationSeconds),
        dropPctPoints: round2(deltaPct),
        watchRatioBefore: round3(startPt.audienceWatchRatio),
        watchRatioAfter: round3(endPt.audienceWatchRatio),
      })
    }
  }

  // Nicht-überlappende Mid-Video-Drops nach Stärke auswählen (ohne bestehende Phase-1-Zonen zu duplizieren)
  const allDrops: RetentionDrop[] = [...mergedDrops]
  for (const cand of midCandidates.sort((a, b) => b.dropPctPoints - a.dropPctPoints)) {
    const overlaps = allDrops.some(
      (ex) => cand.startRatio <= ex.endRatio + 0.015 && cand.endRatio >= ex.startRatio - 0.015,
    )
    if (!overlaps) {
      allDrops.push(cand)
    }
  }

  // Fallback für sehr kleine Kurven ohne Phase-1/2-Treffer
  if (allDrops.length === 0) {
    for (let i = 2; i < sorted.length; i++) {
      const prev = sorted[i - 2]!
      const curr = sorted[i]!
      const deltaPct = (prev.audienceWatchRatio - curr.audienceWatchRatio) * 100
      if (deltaPct >= dropThresh * 1.1) {
        allDrops.push({
          startRatio: round3(prev.elapsedRatio),
          endRatio: round3(curr.elapsedRatio),
          startSec: Math.round(prev.elapsedSeconds || prev.elapsedRatio * durationSeconds),
          endSec: Math.round(curr.elapsedSeconds || curr.elapsedRatio * durationSeconds),
          dropPctPoints: round2(deltaPct),
          watchRatioBefore: round3(prev.audienceWatchRatio),
          watchRatioAfter: round3(curr.audienceWatchRatio),
        })
      }
    }
  }

  // Intro-Drop(s) + bis zu 5 stärkste Mid-/Late-Drops
  const introDrops = allDrops
    .filter((d) => d.startRatio <= 0.08 && d.dropPctPoints > 0)
    .sort((a, b) => b.dropPctPoints - a.dropPctPoints)
    .slice(0, 1)
  const midLateDrops = allDrops
    .filter((d) => d.startRatio > 0.08 && d.dropPctPoints > 0)
    .sort((a, b) => b.dropPctPoints - a.dropPctPoints)
    .slice(0, 5)
  const drops = [...introDrops, ...midLateDrops].slice(0, 6)

  // Rewatch-/Wiedergabe-Spitzen (Anstieg gegenüber Vorgängerpunkt)
  const rawSpikes: RetentionSpike[] = []
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]!
    const curr = sorted[i]!
    const risePct = (curr.audienceWatchRatio - prev.audienceWatchRatio) * 100
    if (risePct >= spikeThresh) {
      rawSpikes.push({
        ratio: round3(curr.elapsedRatio),
        timestampSec: Math.round(curr.elapsedSeconds || curr.elapsedRatio * durationSeconds),
        deltaPctPoints: round2(risePct),
        watchRatio: round3(curr.audienceWatchRatio),
      })
    }
  }

  const spikes = rawSpikes
    .sort((a, b) => b.deltaPctPoints - a.deltaPctPoints)
    .slice(0, 5)

  return { drops, spikes }
}

/** Parst eine einzelne CSV-Zeile sauber unter Beachtung von Anführungszeichen. */
function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = []
  let cur = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim())
      cur = ''
    } else {
      cur += ch
    }
  }
  out.push(cur.trim())
  return out
}

function parseLocalizedNumber(raw: string | undefined, opts?: { integer?: boolean }): number | null {
  if (!raw) return null
  const hadPercent = raw.includes('%')
  const cleaned = raw
    .replace(/%/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, '')
    .trim()
  if (!cleaned || cleaned === '-' || cleaned === '—' || /^n\/a$/i.test(cleaned)) return null

  let normalized = cleaned
  if (cleaned.includes(',') && cleaned.includes('.')) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.')
    } else {
      normalized = cleaned.replace(/,/g, '')
    }
  } else if (cleaned.includes(',')) {
    normalized = !hadPercent && (opts?.integer || /^-?\d{1,3},\d{3}$/.test(cleaned))
      ? cleaned.replace(/,/g, '')
      : cleaned.replace(',', '.')
  } else if (cleaned.includes('.') && opts?.integer && /^-?\d{1,3}(?:\.\d{3})+$/.test(cleaned)) {
    normalized = cleaned.replace(/\./g, '')
  }
  const n = Number(normalized)
  return Number.isFinite(n) ? n : null
}

function detectFlatTrafficSourceFromHeader(headerLower: string): {
  sourceType: string
  metric: 'impressions' | 'ctr'
} | null {
  const isImp = headerLower.includes('impression')
  const isCtr = headerLower.includes('ctr') || headerLower.includes('click-through') || headerLower.includes('klickrate')
  if (!isImp && !isCtr) return null
  if (/browse|startseite|subscriber|abo[- ]?feed/.test(headerLower)) {
    return { sourceType: 'SUBSCRIBER', metric: isCtr ? 'ctr' : 'impressions' }
  }
  if (/search|suche/.test(headerLower)) {
    return { sourceType: 'YT_SEARCH', metric: isCtr ? 'ctr' : 'impressions' }
  }
  if (/suggested|vorgeschlagen|related/.test(headerLower)) {
    return { sourceType: 'RELATED_VIDEO', metric: isCtr ? 'ctr' : 'impressions' }
  }
  if (/channel|kanal/.test(headerLower)) {
    return { sourceType: 'YT_CHANNEL', metric: isCtr ? 'ctr' : 'impressions' }
  }
  return null
}

/**
 * Parst eine YouTube-Studio-Dauer (`H:MM:SS`, `MM:SS` oder reine Sekunden) in Sekunden.
 */
export function parseStudioDurationSeconds(raw: string | undefined): number | null {
  if (!raw) return null
  const clean = raw.replace(/\u00a0/g, ' ').trim()
  if (!clean || clean === '-' || clean === '—' || /^n\/a$/i.test(clean)) return null
  if (clean.includes(':')) {
    const parts = clean.split(':').map((p) => Number(p.trim()))
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null
    if (parts.length === 3) {
      return Math.round(parts[0]! * 3600 + parts[1]! * 60 + parts[2]!)
    }
    if (parts.length === 2) {
      return Math.round(parts[0]! * 60 + parts[1]!)
    }
    return null
  }
  const n = parseLocalizedNumber(clean, { integer: false })
  return n != null && n >= 0 ? Math.round(n) : null
}

/**
 * Ermittelt den letzten finalisierten Analytics-API-v2-Tag (`YYYY-MM-DD`) über Kanal-Trend und Video-Velocity.
 */
export function ermittleLetztenAnalyticsTag(
  channelSnapshot: YoutubeAnalyticsChannelSnapshot | null | undefined,
  videos: VideoWithLatestSnapshot[],
): string | null {
  let latest: string | null = null
  const consider = (d: string | null | undefined) => {
    if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return
    if (!latest || d > latest) latest = d
  }
  for (const pt of channelSnapshot?.dailyTrend ?? []) {
    consider(pt.date)
  }
  for (const it of videos) {
    for (const pt of it.latestSnapshot?.dailyVelocity ?? []) {
      consider(pt.date)
    }
    consider(it.latestSnapshot?.lastAnalyticsDate)
  }
  return latest
}

/**
 * Parst einen YouTube-Studio-Tabellenexport (CSV) auf Englisch oder Deutsch,
 * um `impressions`, `impressionsCtr` (%), optional per-Traffic-Source-Werte UND
 * frische Leistungsmetriken der letzten 2–3 Tage (`views`, `engagedViews`, `watchTimeMinutes`,
 * `averageViewDuration`, `averageViewPercentage`, `subscribersGained`) zuzuordnen.
 */
export function parseStudioCtrCsv(csvText: string): StudioCtrImportRow[] {
  const clean = csvText.replace(/^\uFEFF/, '').trim()
  if (!clean) return []

  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0)
  if (lines.length < 2) return []

  const headerLine = lines[0]!
  const delimiter = headerLine.split(';').length > headerLine.split(',').length ? ';' : ','
  const headers = splitCsvLine(headerLine, delimiter).map((h) => h.toLowerCase())

  const idIdx = headers.findIndex(
    (h) =>
      /^(content|inhalt|video|video id|video-id)$/i.test(h) ||
      h.includes('video id') ||
      h.includes('video-id'),
  )
  const srcIdx = headers.findIndex(
    (h) =>
      h.includes('traffic source') ||
      h.includes('zugriffsquelle') ||
      h === 'source' ||
      h === 'quelle' ||
      h === 'source_type',
  )

  const flatCols: Array<{ idx: number; sourceType: string; metric: 'impressions' | 'ctr' }> = []
  headers.forEach((h, idx) => {
    const flat = detectFlatTrafficSourceFromHeader(h)
    if (flat) flatCols.push({ idx, ...flat })
  })
  const flatIdxSet = new Set(flatCols.map((c) => c.idx))

  const impIdx = headers.findIndex(
    (h, idx) => !flatIdxSet.has(idx) && (h === 'impressions' || h === 'impressionen' || h.includes('impression')),
  )
  const ctrIdx = headers.findIndex(
    (h, idx) =>
      !flatIdxSet.has(idx) && (h.includes('click-through rate') || h.includes('klickrate') || h.includes('ctr')),
  )
  const engagedIdx = headers.findIndex(
    (h) =>
      h.includes('engaged views') ||
      h.includes('aufrufe mit interaktion') ||
      h.includes('interaktionsaufrufe') ||
      h === 'engaged_views',
  )
  const viewsIdx = headers.findIndex(
    (h, idx) =>
      idx !== engagedIdx &&
      (h === 'views' || h === 'aufrufe') &&
      !/unique|eindeutig|returning|wiederkehrend|new|neu|engaged|interaktion/.test(h),
  )
  const watchHoursIdx = headers.findIndex(
    (h) => h.includes('watch time (hours)') || h.includes('wiedergabezeit (stunden)'),
  )
  const watchMinIdx = headers.findIndex(
    (h) => h.includes('watch time (minutes)') || h.includes('wiedergabezeit (minuten)'),
  )
  const avdIdx = headers.findIndex(
    (h) => h.includes('average view duration') || h.includes('durchschnittliche wiedergabedauer'),
  )
  const avpIdx = headers.findIndex(
    (h) =>
      h.includes('average percentage viewed') ||
      h.includes('durchschnittlich angesehen') ||
      h.includes('wiedergabe in prozent'),
  )
  const subsIdx = headers.findIndex(
    (h) =>
      (h === 'subscribers' || h === 'abonnenten' || h === 'subscribers gained' || h === 'gewonnene abonnenten') &&
      !/lost|verloren|change|veränderung/.test(h),
  )

  const hasAnyMetricCol =
    impIdx >= 0 ||
    ctrIdx >= 0 ||
    flatCols.length > 0 ||
    viewsIdx >= 0 ||
    engagedIdx >= 0 ||
    watchHoursIdx >= 0 ||
    watchMinIdx >= 0 ||
    avdIdx >= 0 ||
    avpIdx >= 0 ||
    subsIdx >= 0

  if (idIdx < 0 || !hasAnyMetricCol) {
    return []
  }

  interface AggVideo {
    videoId: string
    directImpressions: number | null
    directCtr: number | null
    directViews: number | null
    directEngagedViews: number | null
    directWatchMinutes: number | null
    directAvd: number | null
    directAvp: number | null
    directSubs: number | null
    sumSourceViews: number
    hasSourceViews: boolean
    sumSourceEngaged: number
    hasSourceEngaged: boolean
    sumSourceWatchMin: number
    hasSourceWatchMin: boolean
    bySource: Map<string, { impressions: number | null; ctr: number | null }>
  }
  const byVideo = new Map<string, AggVideo>()

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]!, delimiter)
    const rawId = (cols[idIdx] ?? '').trim()
    if (!rawId || /^(total|gesamt)$/i.test(rawId)) continue
    const idMatch = rawId.match(/(?:v=|youtu\.be\/|\/videos\/)?([A-Za-z0-9_-]{11})(?:$|[^A-Za-z0-9_-])/)
    const videoId = idMatch?.[1] ?? rawId
    if (videoId.length < 6) continue

    const impRaw = impIdx >= 0 ? parseLocalizedNumber(cols[impIdx], { integer: true }) : null
    const ctrRaw = ctrIdx >= 0 ? parseLocalizedNumber(cols[ctrIdx], { integer: false }) : null
    const impVal = impRaw != null ? Math.max(0, Math.round(impRaw)) : null
    const ctrVal = ctrRaw != null ? round3(Math.min(100, Math.max(0, ctrRaw))) : null

    const viewsRaw = viewsIdx >= 0 ? parseLocalizedNumber(cols[viewsIdx], { integer: true }) : null
    const viewsVal = viewsRaw != null ? Math.max(0, Math.round(viewsRaw)) : null
    const engagedRaw = engagedIdx >= 0 ? parseLocalizedNumber(cols[engagedIdx], { integer: true }) : null
    const engagedVal = engagedRaw != null ? Math.max(0, Math.round(engagedRaw)) : null
    const watchHoursRaw = watchHoursIdx >= 0 ? parseLocalizedNumber(cols[watchHoursIdx], { integer: false }) : null
    const watchMinRaw = watchMinIdx >= 0 ? parseLocalizedNumber(cols[watchMinIdx], { integer: false }) : null
    const watchMinVal =
      watchMinRaw != null
        ? Math.max(0, round2(watchMinRaw))
        : watchHoursRaw != null
          ? Math.max(0, round2(watchHoursRaw * 60))
          : null
    const avdVal = avdIdx >= 0 ? parseStudioDurationSeconds(cols[avdIdx]) : null
    const avpRaw = avpIdx >= 0 ? parseLocalizedNumber(cols[avpIdx], { integer: false }) : null
    const avpVal = avpRaw != null ? round2(Math.min(1000, Math.max(0, avpRaw))) : null
    const subsRaw = subsIdx >= 0 ? parseLocalizedNumber(cols[subsIdx], { integer: true }) : null
    const subsVal = subsRaw != null ? Math.max(0, Math.round(subsRaw)) : null

    const srcRaw = srcIdx >= 0 ? (cols[srcIdx] ?? '').trim() : ''
    const isTotalSourceRow = /^(total|gesamt|all|alle)$/i.test(srcRaw)
    const mappedSource = srcIdx >= 0 && !isTotalSourceRow ? normalisiereStudioTrafficSource(srcRaw) : null

    let hasFlatData = false
    for (const fc of flatCols) {
      const val = parseLocalizedNumber(cols[fc.idx], { integer: fc.metric === 'impressions' })
      if (val != null) hasFlatData = true
    }

    const hasRowMetric =
      impVal != null ||
      ctrVal != null ||
      viewsVal != null ||
      engagedVal != null ||
      watchMinVal != null ||
      avdVal != null ||
      avpVal != null ||
      subsVal != null ||
      hasFlatData
    if (!hasRowMetric) continue

    let agg = byVideo.get(videoId)
    if (!agg) {
      agg = {
        videoId,
        directImpressions: null,
        directCtr: null,
        directViews: null,
        directEngagedViews: null,
        directWatchMinutes: null,
        directAvd: null,
        directAvp: null,
        directSubs: null,
        sumSourceViews: 0,
        hasSourceViews: false,
        sumSourceEngaged: 0,
        hasSourceEngaged: false,
        sumSourceWatchMin: 0,
        hasSourceWatchMin: false,
        bySource: new Map(),
      }
      byVideo.set(videoId, agg)
    }

    if (mappedSource) {
      const prev = agg.bySource.get(mappedSource) ?? { impressions: null, ctr: null }
      agg.bySource.set(mappedSource, {
        impressions: impVal ?? prev.impressions,
        ctr: ctrVal ?? prev.ctr,
      })
      if (viewsVal != null) {
        agg.sumSourceViews += viewsVal
        agg.hasSourceViews = true
      }
      if (engagedVal != null) {
        agg.sumSourceEngaged += engagedVal
        agg.hasSourceEngaged = true
      }
      if (watchMinVal != null) {
        agg.sumSourceWatchMin += watchMinVal
        agg.hasSourceWatchMin = true
      }
    } else {
      if (agg.directImpressions == null && impVal != null) agg.directImpressions = impVal
      if (agg.directCtr == null && ctrVal != null) agg.directCtr = ctrVal
      if (agg.directViews == null && viewsVal != null) agg.directViews = viewsVal
      if (agg.directEngagedViews == null && engagedVal != null) agg.directEngagedViews = engagedVal
      if (agg.directWatchMinutes == null && watchMinVal != null) agg.directWatchMinutes = watchMinVal
      if (agg.directAvd == null && avdVal != null) agg.directAvd = avdVal
      if (agg.directAvp == null && avpVal != null) agg.directAvp = avpVal
      if (agg.directSubs == null && subsVal != null) agg.directSubs = subsVal
    }

    for (const fc of flatCols) {
      const rawVal = parseLocalizedNumber(cols[fc.idx], { integer: fc.metric === 'impressions' })
      if (rawVal == null) continue
      const prev = agg.bySource.get(fc.sourceType) ?? { impressions: null, ctr: null }
      if (fc.metric === 'impressions') {
        prev.impressions = Math.max(0, Math.round(rawVal))
      } else {
        prev.ctr = round3(Math.min(100, Math.max(0, rawVal)))
      }
      agg.bySource.set(fc.sourceType, prev)
    }
  }

  const rows: StudioCtrImportRow[] = []
  for (const agg of byVideo.values()) {
    const byTrafficSource: StudioCtrTrafficSourceRow[] = [...agg.bySource.entries()]
      .filter(([, v]) => v.impressions != null || v.ctr != null)
      .map(([sourceType, v]) => ({
        sourceType,
        impressions: v.impressions,
        impressionsCtr: v.ctr,
      }))

    let impressions = agg.directImpressions
    let impressionsCtr = agg.directCtr

    // Falls nur Traffic-Source-Zeilen vorhanden waren (ohne Gesamtzeile), sauber gewichtet hochrechnen
    if (impressions == null && byTrafficSource.some((s) => s.impressions != null)) {
      impressions = byTrafficSource.reduce((acc, s) => acc + (s.impressions ?? 0), 0)
    }
    if (impressionsCtr == null && byTrafficSource.length > 0) {
      let weightedClicks = 0
      let weightedImp = 0
      for (const s of byTrafficSource) {
        if (s.impressions != null && s.impressions > 0 && s.impressionsCtr != null) {
          weightedClicks += s.impressions * s.impressionsCtr
          weightedImp += s.impressions
        }
      }
      if (weightedImp > 0) {
        impressionsCtr = round3(weightedClicks / weightedImp)
      }
    }

    const views = agg.directViews ?? (agg.hasSourceViews ? agg.sumSourceViews : null)
    const engagedViews = agg.directEngagedViews ?? (agg.hasSourceEngaged ? agg.sumSourceEngaged : null)
    const watchTimeMinutes =
      agg.directWatchMinutes ?? (agg.hasSourceWatchMin ? round2(agg.sumSourceWatchMin) : null)

    if (
      impressions == null &&
      impressionsCtr == null &&
      views == null &&
      engagedViews == null &&
      watchTimeMinutes == null &&
      agg.directAvd == null &&
      agg.directAvp == null &&
      agg.directSubs == null &&
      byTrafficSource.length === 0
    ) {
      continue
    }

    rows.push({
      videoId: agg.videoId,
      impressions,
      impressionsCtr,
      ...(views != null ? { views } : {}),
      ...(engagedViews != null ? { engagedViews } : {}),
      ...(watchTimeMinutes != null ? { watchTimeMinutes } : {}),
      ...(agg.directAvd != null ? { averageViewDuration: agg.directAvd } : {}),
      ...(agg.directAvp != null ? { averageViewPercentage: agg.directAvp } : {}),
      ...(agg.directSubs != null ? { subscribersGained: agg.directSubs } : {}),
      ...(byTrafficSource.length > 0 ? { byTrafficSource } : {}),
    })
  }

  return rows
}

/**
 * Stückweise lineare Interpolation der Retention-Kurve (inkl. 0s → 100%).
 * Behebt den früheren Nearest-Neighbor-Fehler (z. B. bei 15s auf langen Videos oder K1-Start bei 0s).
 */
export function interpoliereRetentionBeiRatio(
  curve: RetentionPoint[],
  targetRatio: number,
): { watchPct: number; relPct: number | null } | null {
  if (!curve.length) return null
  const sorted = curve
    .slice()
    .filter((p) => Number.isFinite(p.elapsedRatio) && Number.isFinite(p.audienceWatchRatio))
    .sort((a, b) => a.elapsedRatio - b.elapsedRatio)
  if (!sorted.length) return null

  const first = sorted[0]!
  const last = sorted[sorted.length - 1]!

  if (targetRatio <= 0) {
    return {
      watchPct: first.audienceWatchRatio > 1.0 ? first.audienceWatchRatio * 100 : 100,
      relPct: first.relativeRetentionPerformance != null ? first.relativeRetentionPerformance * 100 : null,
    }
  }

  // Zwischen 0 und erstem Messpunkt linear ab 100% interpolieren (außer bei sofortigem Rewatch > 100%)
  if (targetRatio <= first.elapsedRatio) {
    if (first.elapsedRatio <= 0 || first.audienceWatchRatio > 1.0) {
      return {
        watchPct: first.audienceWatchRatio * 100,
        relPct: first.relativeRetentionPerformance != null ? first.relativeRetentionPerformance * 100 : null,
      }
    }
    const t = targetRatio / first.elapsedRatio
    return {
      watchPct: (1.0 + t * (first.audienceWatchRatio - 1.0)) * 100,
      relPct: first.relativeRetentionPerformance != null ? first.relativeRetentionPerformance * 100 : null,
    }
  }

  if (targetRatio >= last.elapsedRatio) {
    if (targetRatio - last.elapsedRatio > 0.08) return null
    return {
      watchPct: last.audienceWatchRatio * 100,
      relPct: last.relativeRetentionPerformance != null ? last.relativeRetentionPerformance * 100 : null,
    }
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const p1 = sorted[i]!
    const p2 = sorted[i + 1]!
    if (targetRatio >= p1.elapsedRatio && targetRatio <= p2.elapsedRatio) {
      const span = p2.elapsedRatio - p1.elapsedRatio
      const t = span > 0 ? (targetRatio - p1.elapsedRatio) / span : 0
      const watch = p1.audienceWatchRatio + t * (p2.audienceWatchRatio - p1.audienceWatchRatio)
      let rel: number | null = null
      if (p1.relativeRetentionPerformance != null && p2.relativeRetentionPerformance != null) {
        rel = p1.relativeRetentionPerformance + t * (p2.relativeRetentionPerformance - p1.relativeRetentionPerformance)
      } else {
        rel = p1.relativeRetentionPerformance ?? p2.relativeRetentionPerformance
      }
      return {
        watchPct: watch * 100,
        relPct: rel != null ? rel * 100 : null,
      }
    }
  }

  return null
}

/** Berechnet Retention-Verlust, relative Benchmark-Retention & Rewatch-Spikes pro Kapitel. */
export function berechneKapitelRetention(
  chapters: ParsedChapter[],
  curve: RetentionPoint[],
  spikes: RetentionSpike[],
  durationSeconds: number,
): ChapterRetentionEntry[] {
  if (!chapters.length || curve.length < 3 || durationSeconds <= 0) return []
  const sorted = curve.slice().sort((a, b) => a.elapsedRatio - b.elapsedRatio)

  return chapters.map((ch) => {
    const startRatio = ch.startSec / durationSeconds
    const endRatio = Math.min(1, ch.endSec / durationSeconds)

    const startHit = interpoliereRetentionBeiRatio(sorted, startRatio)
    const endHit = interpoliereRetentionBeiRatio(sorted, endRatio)

    const inside = sorted.filter((pt) => pt.elapsedRatio >= startRatio && pt.elapsedRatio <= endRatio)
    const relVals = inside
      .map((p) => p.relativeRetentionPerformance)
      .filter((v): v is number => v != null && Number.isFinite(v))
      .map((v) => v * 100)

    const startWatchPct = round1(startHit?.watchPct ?? (inside[0]?.audienceWatchRatio ?? 0) * 100)
    const endWatchPct = round1(endHit?.watchPct ?? (inside[inside.length - 1]?.audienceWatchRatio ?? 0) * 100)
    const rewatchSpikeCount = spikes.filter((sp) => sp.timestampSec >= ch.startSec && sp.timestampSec < ch.endSec).length

    return {
      index: ch.index,
      title: ch.title,
      startSec: ch.startSec,
      endSec: ch.endSec,
      durationSec: ch.durationSec,
      startWatchPct,
      endWatchPct,
      retentionDeltaPctPoints: round1(endWatchPct - startWatchPct),
      avgRelativePct: relVals.length > 0 ? round1(mean(relVals)) : null,
      rewatchSpikeCount,
    }
  })
}

/** Berechnet Hook-Trichter (`0s → 15s → 30s → 60s → 25% → 50% → 75% → 100%`), Engaged-Rate & Velocity-Klassifikation. */
export function berechneHookUndVelocityMetriken(opts: {
  curve: RetentionPoint[]
  durationSeconds: number
  views: number
  analyticsViews?: number | null
  engagedViews: number | null
  dailyVelocity: DailyTrendPoint[]
}): HookMetrics {
  const { curve, durationSeconds, views, analyticsViews, engagedViews, dailyVelocity } = opts
  const hasCurve = curve.length >= 3 && durationSeconds > 0

  const r0 = hasCurve ? interpoliereRetentionBeiRatio(curve, 0) : null
  const r15 = hasCurve && durationSeconds >= 25 ? interpoliereRetentionBeiRatio(curve, Math.min(0.95, 15 / durationSeconds)) : null
  const r30 = hasCurve && durationSeconds >= 45 ? interpoliereRetentionBeiRatio(curve, Math.min(0.95, 30 / durationSeconds)) : null
  const r60 = hasCurve && durationSeconds >= 90 ? interpoliereRetentionBeiRatio(curve, Math.min(0.95, 60 / durationSeconds)) : null
  const r25 = hasCurve ? interpoliereRetentionBeiRatio(curve, 0.25) : null
  const rMid = hasCurve ? interpoliereRetentionBeiRatio(curve, 0.5) : null
  const r75 = hasCurve ? interpoliereRetentionBeiRatio(curve, 0.75) : null
  const r100 = hasCurve ? interpoliereRetentionBeiRatio(curve, 1.0) : null
  const rEnd = hasCurve ? interpoliereRetentionBeiRatio(curve, 0.96) : null

  const relValues = curve
    .map((p) => p.relativeRetentionPerformance)
    .filter((v): v is number => v != null && Number.isFinite(v))
    .map((v) => v * 100)

  const denomViews = analyticsViews != null && analyticsViews > 0 ? analyticsViews : views
  const engagedRatePct =
    engagedViews != null && denomViews > 0 ? round1((engagedViews / denomViews) * 100) : null

  let velocityType: VelocityType = 'unknown'
  let first72hSharePct: number | null = null
  if (dailyVelocity.length >= 4) {
    const sortedDays = dailyVelocity.slice().sort((a, b) => a.date.localeCompare(b.date))
    const totalDayViews = sortedDays.reduce((acc, d) => acc + d.views, 0)
    if (totalDayViews > 0) {
      const first3Views = sortedDays.slice(0, 3).reduce((acc, d) => acc + d.views, 0)
      first72hSharePct = round1((first3Views / totalDayViews) * 100)
      if (first72hSharePct >= 75) velocityType = 'front_loaded'
      else if (first72hSharePct <= 45 && sortedDays.length >= 7) velocityType = 'evergreen'
      else velocityType = 'stable'
    }
  }

  return {
    retention0sPct: r0 ? round1(r0.watchPct) : null,
    retention15sPct: r15 ? round1(r15.watchPct) : null,
    retention30sPct: r30 ? round1(r30.watchPct) : null,
    retention60sPct: r60 ? round1(r60.watchPct) : null,
    retention25Pct: r25 ? round1(r25.watchPct) : null,
    retentionMidpointPct: rMid ? round1(rMid.watchPct) : null,
    retention75Pct: r75 ? round1(r75.watchPct) : null,
    retention100Pct: r100 ? round1(r100.watchPct) : null,
    retentionEndPct: rEnd ? round1(rEnd.watchPct) : null,
    avgRelativeRetentionPct: relValues.length > 0 ? round1(mean(relValues)) : null,
    engagedRatePct,
    velocityType,
    first72hSharePct,
  }
}

export function resolveSnapshotChapters(item: VideoWithLatestSnapshot): ChapterRetentionEntry[] {
  const s = item.latestSnapshot
  if (!s) return []
  const parsed = parseVideoChapters(item.video.description, item.video.durationSeconds)
  if (parsed.length > 0 && s.retentionCurve.length >= 3) {
    return berechneKapitelRetention(parsed, s.retentionCurve, s.detectedSpikes, item.video.durationSeconds)
  }
  return s.chaptersAnalysis
}

export function resolveSnapshotHook(item: VideoWithLatestSnapshot): HookMetrics | null {
  const s = item.latestSnapshot
  if (!s) return null
  if (s.retentionCurve.length >= 3 || s.engagedViews != null) {
    return berechneHookUndVelocityMetriken({
      curve: s.retentionCurve,
      durationSeconds: item.video.durationSeconds,
      views: s.views,
      analyticsViews: resolveAnalyticsViews(s),
      engagedViews: s.engagedViews,
      dailyVelocity: s.dailyVelocity,
    })
  }
  return s.hookMetrics
}

function berechneFormatAggregation(
  videoType: YoutubeVideoType,
  items: VideoWithLatestSnapshot[],
): FormatAggregation {
  const snaps = items.map((i) => i.latestSnapshot!).filter(Boolean)
  const aViewsList = snaps.map((s) => resolveAnalyticsViews(s))
  const totalAnalyticsViews = aViewsList.reduce((acc, v) => acc + v, 0)
  const totalSubscribersGained = snaps.reduce((acc, s) => acc + (s.subscribersGained || 0), 0)

  const avgViews = round1(mean(snaps.map((s) => s.views)))
  const medianViews = round1(median(snaps.map((s) => s.views)))
  const avgDurationSec = Math.round(mean(items.map((i) => i.video.durationSeconds)))
  const avgViewDurationSec = round1(mean(snaps.map((s) => s.averageViewDuration)))
  const avgViewPercentage = round1(mean(snaps.map((s) => s.averageViewPercentage)))
  const weightedAvgViewPercentage =
    totalAnalyticsViews > 0
      ? round1(snaps.reduce((acc, s, i) => acc + s.averageViewPercentage * aViewsList[i]!, 0) / totalAnalyticsViews)
      : avgViewPercentage

  const avgSubConversionPct = round3(
    mean(snaps.map((s, i) => (aViewsList[i]! > 0 ? (s.subscribersGained / aViewsList[i]!) * 100 : 0))),
  )
  const weightedSubConversionPct =
    totalAnalyticsViews > 0 ? round3((totalSubscribersGained / totalAnalyticsViews) * 100) : 0
  const avgLikeRatePct = round2(
    mean(snaps.map((s, i) => (aViewsList[i]! > 0 ? (s.likes / aViewsList[i]!) * 100 : 0))),
  )
  const avgShareRatePct = round2(
    mean(snaps.map((s, i) => (aViewsList[i]! > 0 ? (s.shares / aViewsList[i]!) * 100 : 0))),
  )

  const engagedRates = snaps
    .map((s, i) => (s.engagedViews != null && aViewsList[i]! > 0 ? (s.engagedViews / aViewsList[i]!) * 100 : null))
    .filter((v): v is number => v != null && Number.isFinite(v))
  const avgEngagedRatePct = engagedRates.length > 0 ? round1(mean(engagedRates)) : null

  const ctrValues = snaps.map((s) => s.impressionsCtr).filter((v): v is number => v != null && Number.isFinite(v))
  const avgCtrPct = ctrValues.length > 0 ? round2(mean(ctrValues)) : null

  // Hook-Trichter über alle qualifizierten Videos im Format
  const hookList = items.map(resolveSnapshotHook).filter((h): h is HookMetrics => Boolean(h))
  const pickAvg = (vals: Array<number | null>): number | null => {
    const clean = vals.filter((v): v is number => v != null && Number.isFinite(v))
    return clean.length > 0 ? round1(mean(clean)) : null
  }
  const introRetention15sPct = pickAvg(hookList.map((h) => h.retention15sPct))
  const introRetention30sPct = pickAvg(hookList.map((h) => h.retention30sPct))
  const introRetention60sPct = pickAvg(hookList.map((h) => h.retention60sPct))
  const retentionMidpointPct = pickAvg(hookList.map((h) => h.retentionMidpointPct))
  const retentionEndPct = pickAvg(hookList.map((h) => h.retentionEndPct))
  const avgRelativeRetentionPct = pickAvg(hookList.map((h) => h.avgRelativeRetentionPct))

  // Durchschnittliche Retention-Buckets (5 % bis 100 %)
  const avgRetentionBuckets: RetentionBucketAvg[] = []
  for (let pct = 5; pct <= 100; pct += 5) {
    const ratio = pct / 100
    const watchSamples: number[] = []
    const relSamples: number[] = []
    for (const s of snaps) {
      const hit = interpoliereRetentionBeiRatio(s.retentionCurve, ratio)
      if (hit) {
        watchSamples.push(hit.watchPct)
        if (hit.relPct != null) relSamples.push(hit.relPct)
      }
    }
    if (watchSamples.length > 0) {
      avgRetentionBuckets.push({
        pctOfVideo: pct,
        avgWatchPct: round1(mean(watchSamples)),
        avgRelativePct: relSamples.length > 0 ? round1(mean(relSamples)) : null,
        sampleSize: watchSamples.length,
      })
    }
  }

  // Kapitel-Heatmap (positionell nach Kapitel-Index 1..N)
  const chByIdx = new Map<number, Array<{ entry: ChapterRetentionEntry; startPct: number }>>()
  for (const item of items) {
    const chs = resolveSnapshotChapters(item)
    const dur = item.video.durationSeconds || 1
    for (const ch of chs) {
      const arr = chByIdx.get(ch.index) ?? []
      arr.push({ entry: ch, startPct: (ch.startSec / dur) * 100 })
      chByIdx.set(ch.index, arr)
    }
  }
  const chapterHeatmap: ChapterHeatmapRow[] = [...chByIdx.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([index, entries]) => {
      const titles = entries.map((e) => e.entry.title)
      // Häufigster Titel (oder erster)
      const titleFreq = new Map<string, number>()
      for (const t of titles) titleFreq.set(t, (titleFreq.get(t) ?? 0) + 1)
      const typicalTitle = [...titleFreq.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? `Kapitel ${index}`
      const relVals = entries
        .map((e) => e.entry.avgRelativePct)
        .filter((v): v is number => v != null && Number.isFinite(v))
      return {
        index,
        typicalTitle,
        sampleCount: entries.length,
        avgStartPct: round1(mean(entries.map((e) => e.startPct))),
        avgStartWatchPct: round1(mean(entries.map((e) => e.entry.startWatchPct))),
        avgEndWatchPct: round1(mean(entries.map((e) => e.entry.endWatchPct))),
        avgDeltaPctPoints: round1(mean(entries.map((e) => e.entry.retentionDeltaPctPoints))),
        avgRelativePct: relVals.length > 0 ? round1(mean(relVals)) : null,
        totalRewatchSpikes: entries.reduce((acc, e) => acc + e.entry.rewatchSpikeCount, 0),
      }
    })

  // Wiederkehrende Drop-Zonen über mehrere Videos clustern (+/- 4 %-Punkte Video-Fortschritt)
  const allDrops = items.flatMap((item) =>
    (item.latestSnapshot?.detectedDrops ?? []).map((d) => ({
      videoId: item.video.videoId,
      ...d,
    })),
  )
  const dropClusters: Array<typeof allDrops> = []
  for (const d of allDrops.sort((a, b) => a.startRatio - b.startRatio)) {
    const match = dropClusters.find((cluster) => {
      const avgStart = mean(cluster.map((c) => c.startRatio))
      return Math.abs(d.startRatio - avgStart) <= 0.04
    })
    if (match) match.push(d)
    else dropClusters.push([d])
  }

  const recurringDropZones: RecurringDropZone[] = dropClusters
    .map((cluster) => {
      const uniqueVideos = [...new Set(cluster.map((c) => c.videoId))]
      return {
        startPct: Math.round(mean(cluster.map((c) => c.startRatio)) * 100),
        endPct: Math.round(mean(cluster.map((c) => c.endRatio)) * 100),
        avgStartSec: Math.round(mean(cluster.map((c) => c.startSec))),
        avgEndSec: Math.round(mean(cluster.map((c) => c.endSec))),
        avgDropPctPoints: round1(mean(cluster.map((c) => c.dropPctPoints))),
        affectedVideoCount: uniqueVideos.length,
        affectedVideoIds: uniqueVideos,
      }
    })
    .filter((z) => (items.length >= 2 ? z.affectedVideoCount >= 2 : z.affectedVideoCount >= 1))
    .sort((a, b) => b.affectedVideoCount - a.affectedVideoCount || b.avgDropPctPoints - a.avgDropPctPoints)
    .slice(0, 6)

  // Wiederkehrende Rewatch-Spikes clustern
  const allSpikes = items.flatMap((item) =>
    (item.latestSnapshot?.detectedSpikes ?? []).map((sp) => ({
      videoId: item.video.videoId,
      ...sp,
    })),
  )
  const spikeClusters: Array<typeof allSpikes> = []
  for (const sp of allSpikes.sort((a, b) => a.ratio - b.ratio)) {
    const match = spikeClusters.find((cluster) => {
      const avgRatio = mean(cluster.map((c) => c.ratio))
      return Math.abs(sp.ratio - avgRatio) <= 0.04
    })
    if (match) match.push(sp)
    else spikeClusters.push([sp])
  }

  const recurringSpikes: RecurringSpikeZone[] = spikeClusters
    .map((cluster) => {
      const uniqueVideos = [...new Set(cluster.map((c) => c.videoId))]
      return {
        pctOfVideo: Math.round(mean(cluster.map((c) => c.ratio)) * 100),
        avgTimestampSec: Math.round(mean(cluster.map((c) => c.timestampSec))),
        avgDeltaPctPoints: round1(mean(cluster.map((c) => c.deltaPctPoints))),
        affectedVideoCount: uniqueVideos.length,
        affectedVideoIds: uniqueVideos,
      }
    })
    .sort((a, b) => b.affectedVideoCount - a.affectedVideoCount || b.avgDeltaPctPoints - a.avgDeltaPctPoints)
    .slice(0, 4)

  // Aggregierter Geräte-Split
  const devMap = new Map<string, { views: number; watchTime: number; weightedDur: number; weightedPct: number }>()
  for (const s of snaps) {
    for (const d of s.deviceTypes) {
      const key = d.deviceType.toUpperCase()
      const cur = devMap.get(key) ?? { views: 0, watchTime: 0, weightedDur: 0, weightedPct: 0 }
      cur.views += d.views
      cur.watchTime += d.watchTimeMinutes
      cur.weightedDur += d.avgViewDuration * d.views
      cur.weightedPct += d.avgViewPercentage * d.views
      devMap.set(key, cur)
    }
  }
  const totalDevViews = [...devMap.values()].reduce((acc, d) => acc + d.views, 0)
  const deviceBreakdown: DeviceTypeEntry[] = [...devMap.entries()]
    .map(([deviceType, d]) => ({
      deviceType,
      label: deviceTypeLabel(deviceType),
      views: d.views,
      watchTimeMinutes: round1(d.watchTime),
      avgViewDuration: d.views > 0 ? round1(d.weightedDur / d.views) : 0,
      avgViewPercentage: d.views > 0 ? round1(d.weightedPct / d.views) : 0,
      sharePct: totalDevViews > 0 ? round1((d.views / totalDevViews) * 100) : 0,
    }))
    .sort((a, b) => b.views - a.views)

  // Aggregierter Traffic-Quellen-Split
  const srcMap = new Map<string, { views: number; watchTime: number }>()
  for (const s of snaps) {
    for (const t of s.trafficSources) {
      const key = t.sourceType.toUpperCase()
      const cur = srcMap.get(key) ?? { views: 0, watchTime: 0 }
      cur.views += t.views
      cur.watchTime += t.watchTimeMinutes
      srcMap.set(key, cur)
    }
  }
  const totalSrcViews = [...srcMap.values()].reduce((acc, t) => acc + t.views, 0)
  const trafficSourceBreakdown: TrafficSourceEntry[] = [...srcMap.entries()]
    .map(([sourceType, t]) => ({
      sourceType,
      label: trafficSourceLabel(sourceType),
      views: t.views,
      watchTimeMinutes: round1(t.watchTime),
      sharePct: totalSrcViews > 0 ? round1((t.views / totalSrcViews) * 100) : 0,
    }))
    .sort((a, b) => b.views - a.views)

  // Abonnenten vs. Nicht-Abonnenten
  const subMap = new Map<string, { views: number; watchTime: number; weightedDur: number; weightedPct: number }>()
  for (const s of snaps) {
    for (const sub of s.subscribedStatus) {
      const key = sub.status.toUpperCase()
      const cur = subMap.get(key) ?? { views: 0, watchTime: 0, weightedDur: 0, weightedPct: 0 }
      cur.views += sub.views
      cur.watchTime += sub.watchTimeMinutes
      cur.weightedDur += sub.avgViewDuration * sub.views
      cur.weightedPct += sub.avgViewPercentage * sub.views
      subMap.set(key, cur)
    }
  }
  const totalSubViews = [...subMap.values()].reduce((acc, v) => acc + v.views, 0)
  const subscribedBreakdown: SubscribedStatusEntry[] = [...subMap.entries()]
    .map(([status, v]) => ({
      status,
      label: subscribedStatusLabel(status),
      views: v.views,
      watchTimeMinutes: round1(v.watchTime),
      avgViewDuration: v.views > 0 ? round1(v.weightedDur / v.views) : 0,
      avgViewPercentage: v.views > 0 ? round1(v.weightedPct / v.views) : 0,
      sharePct: totalSubViews > 0 ? round1((v.views / totalSubViews) * 100) : 0,
    }))
    .sort((a, b) => b.views - a.views)

  // Wiedergabeorte (Watch-Page vs. Inline-Autoplay)
  const locMap = new Map<string, { views: number; watchTime: number }>()
  for (const s of snaps) {
    for (const loc of s.playbackLocations) {
      const key = loc.locationType.toUpperCase()
      const cur = locMap.get(key) ?? { views: 0, watchTime: 0 }
      cur.views += loc.views
      cur.watchTime += loc.watchTimeMinutes
      locMap.set(key, cur)
    }
  }
  const totalLocViews = [...locMap.values()].reduce((acc, v) => acc + v.views, 0)
  const playbackLocationBreakdown: PlaybackLocationEntry[] = [...locMap.entries()]
    .map(([locationType, v]) => ({
      locationType,
      label: playbackLocationLabel(locationType),
      views: v.views,
      watchTimeMinutes: round1(v.watchTime),
      sharePct: totalLocViews > 0 ? round1((v.views / totalLocViews) * 100) : 0,
    }))
    .sort((a, b) => b.views - a.views)

  // Länder
  const cMap = new Map<string, { views: number; watchTime: number; weightedDur: number; weightedPct: number }>()
  for (const s of snaps) {
    for (const c of s.countries) {
      const key = c.countryCode.toUpperCase()
      const cur = cMap.get(key) ?? { views: 0, watchTime: 0, weightedDur: 0, weightedPct: 0 }
      cur.views += c.views
      cur.watchTime += c.watchTimeMinutes
      cur.weightedDur += c.avgViewDuration * c.views
      cur.weightedPct += c.avgViewPercentage * c.views
      cMap.set(key, cur)
    }
  }
  const totalCViews = [...cMap.values()].reduce((acc, v) => acc + v.views, 0)
  const countryBreakdown: CountryBreakdownEntry[] = [...cMap.entries()]
    .map(([countryCode, v]) => ({
      countryCode,
      label: countryLabel(countryCode),
      views: v.views,
      watchTimeMinutes: round1(v.watchTime),
      avgViewDuration: v.views > 0 ? round1(v.weightedDur / v.views) : 0,
      avgViewPercentage: v.views > 0 ? round1(v.weightedPct / v.views) : 0,
      sharePct: totalCViews > 0 ? round1((v.views / totalCViews) * 100) : 0,
    }))
    .sort((a, b) => b.views - a.views)
    .slice(0, 10)

  // Top Suchbegriffe
  const termMap = new Map<string, { views: number; watchTime: number }>()
  for (const s of snaps) {
    for (const st of s.searchTerms) {
      const key = st.term.trim().toLowerCase()
      if (!key) continue
      const cur = termMap.get(key) ?? { views: 0, watchTime: 0 }
      cur.views += st.views
      cur.watchTime += st.watchTimeMinutes
      termMap.set(key, cur)
    }
  }
  const totalTermViews = [...termMap.values()].reduce((acc, v) => acc + v.views, 0)
  const topSearchTerms: SearchTermEntry[] = [...termMap.entries()]
    .map(([term, v]) => ({
      term,
      views: v.views,
      watchTimeMinutes: round1(v.watchTime),
      sharePct: totalTermViews > 0 ? round1((v.views / totalTermViews) * 100) : 0,
    }))
    .sort((a, b) => b.views - a.views)
    .slice(0, 15)

  // Template-/Prompt-Versionierungs-Vergleich
  const tplMap = new Map<string, VideoWithLatestSnapshot[]>()
  for (const item of items) {
    const version = item.video.templateVersion?.trim() || 'untagged'
    const midroll = item.video.hasMidrollCta === true ? '1' : item.video.hasMidrollCta === false ? '0' : 'n'
    const key = `${version}||${midroll}`
    const arr = tplMap.get(key) ?? []
    arr.push(item)
    tplMap.set(key, arr)
  }
  const templateVersionComparison: TemplateVersionSummary[] = [...tplMap.entries()]
    .map(([key, list]) => {
      const [templateVersion, midrollCode] = key.split('||')
      const listSnaps = list.map((l) => l.latestSnapshot!).filter(Boolean)
      const listCtrs = listSnaps
        .map((s) => s.impressionsCtr)
        .filter((v): v is number => v != null && Number.isFinite(v))
      return {
        templateVersion: templateVersion || 'untagged',
        hasMidrollCta: midrollCode === '1' ? true : midrollCode === '0' ? false : null,
        videoCount: list.length,
        avgViews: round1(mean(listSnaps.map((s) => s.views))),
        avgViewPercentage: round1(mean(listSnaps.map((s) => s.averageViewPercentage))),
        avgSubConversionPct: round3(
          mean(listSnaps.map((s) => (s.views > 0 ? (s.subscribersGained / s.views) * 100 : 0))),
        ),
        avgCtrPct: listCtrs.length > 0 ? round2(mean(listCtrs)) : null,
      }
    })
    .sort((a, b) => b.videoCount - a.videoCount || b.avgViewPercentage - a.avgViewPercentage)

  // Einzelvideo-Korrelationspunkte — korrektes API-v2-Mapping:
  // `SUBSCRIBER` + `BROWSE` = Browse Features / Startseite; `RELATED_VIDEO` + `SUGGESTED` = Vorgeschlagen
  const videoCorrelations: VideoCorrelationPoint[] = items.map((item) => {
    const s = item.latestSnapshot!
    const aViews = resolveAnalyticsViews(s)
    const browse = round1(
      s.trafficSources
        .filter((t) => {
          const st = t.sourceType.toUpperCase()
          return st === 'BROWSE' || st === 'SUBSCRIBER'
        })
        .reduce((acc, t) => acc + t.sharePct, 0),
    )
    const search = round1(
      s.trafficSources.find((t) => t.sourceType.toUpperCase() === 'YT_SEARCH')?.sharePct ?? 0,
    )
    const suggested = round1(
      s.trafficSources
        .filter((t) => {
          const st = t.sourceType.toUpperCase()
          return st === 'SUGGESTED' || st === 'RELATED_VIDEO'
        })
        .reduce((acc, t) => acc + t.sharePct, 0),
    )
    return {
      videoId: item.video.videoId,
      title: item.video.title,
      browseSharePct: browse,
      searchSharePct: search,
      suggestedSharePct: suggested,
      ctrPct: s.impressionsCtr,
      engagedRatePct: s.engagedViews != null && aViews > 0 ? round1((s.engagedViews / aViews) * 100) : null,
      subConversionPct: aViews > 0 ? round3((s.subscribersGained / aViews) * 100) : 0,
      avgViewPercentage: s.averageViewPercentage,
      views: s.views,
      templateVersion: item.video.templateVersion,
      hasMidrollCta: item.video.hasMidrollCta,
    }
  })

  return {
    videoType,
    label: VIDEO_TYPE_LABELS[videoType] ?? videoType,
    videoCount: items.length,
    avgViews,
    medianViews,
    totalAnalyticsViews,
    totalSubscribersGained,
    avgEngagedRatePct,
    avgLikeRatePct,
    avgShareRatePct,
    avgDurationSec,
    avgViewDurationSec,
    avgViewPercentage,
    weightedAvgViewPercentage,
    avgSubConversionPct,
    weightedSubConversionPct,
    avgCtrPct,
    ctrCoverageCount: ctrValues.length,
    introRetention15sPct,
    introRetention30sPct,
    introRetention60sPct,
    retentionMidpointPct,
    retentionEndPct,
    avgRelativeRetentionPct,
    avgRetentionBuckets,
    recurringDropZones,
    recurringSpikes,
    chapterHeatmap,
    deviceBreakdown,
    trafficSourceBreakdown,
    subscribedBreakdown,
    playbackLocationBreakdown,
    countryBreakdown,
    topSearchTerms,
    templateVersionComparison,
    videoCorrelations,
  }
}

/**
 * Wendet harte statistische Leitplanken an und aggregiert alle qualifizierten Videos
 * getrennt nach Format (`Deep Dive`, `Duel`, `Earnings`, ...).
 */
export function aggregiereKanalMuster(
  items: VideoWithLatestSnapshot[],
  config: AnalyticsGuardrailConfig,
  videoTypeFilter: YoutubeVideoTypeFilter = 'all',
): CrossChannelAggregation {
  const qualified: VideoWithLatestSnapshot[] = []
  const excludedVideos: ExcludedVideoInfo[] = []

  for (const item of items) {
    if (videoTypeFilter !== 'all' && item.video.videoType !== videoTypeFilter) {
      continue
    }
    const snap = item.latestSnapshot
    if (!snap) {
      excludedVideos.push({
        videoId: item.video.videoId,
        title: item.video.title,
        videoType: item.video.videoType,
        videoAgeHours: 0,
        views: 0,
        engagedViews: null,
        reason: 'Noch kein Performance-Snapshot vorhanden',
      })
      continue
    }

    const aViews = resolveAnalyticsViews(snap)
    const q = bewerteDatenQualitaet(
      {
        videoAgeHours: snap.videoAgeHours,
        views: aViews > 0 ? aViews : snap.views,
        engagedViews: snap.engagedViews,
      },
      config,
    )

    if (q.analysisStatus === 'qualified') {
      qualified.push(item)
    } else {
      excludedVideos.push({
        videoId: item.video.videoId,
        title: item.video.title,
        videoType: item.video.videoType,
        videoAgeHours: snap.videoAgeHours,
        views: snap.views,
        engagedViews: snap.engagedViews,
        reason: q.insufficientReason ?? 'Schwellenwerte nicht erreicht',
      })
    }
  }

  const byFormat = new Map<YoutubeVideoType, VideoWithLatestSnapshot[]>()
  for (const item of qualified) {
    const arr = byFormat.get(item.video.videoType) ?? []
    arr.push(item)
    byFormat.set(item.video.videoType, arr)
  }

  const formatOrder: YoutubeVideoType[] = ['deep_dive', 'duel', 'earnings', 'short', 'other', 'unknown']
  const formats: FormatAggregation[] = formatOrder
    .filter((ft) => byFormat.has(ft))
    .map((ft) => berechneFormatAggregation(ft, byFormat.get(ft)!))

  return {
    generatedAt: new Date().toISOString(),
    config,
    videoTypeFilter,
    totalVideos: qualified.length + excludedVideos.length,
    qualifiedCount: qualified.length,
    excludedCount: excludedVideos.length,
    excludedVideos,
    formats,
  }
}

export interface PackagingExtraContext {
  activeAgentVideoIds?: Map<string, string> // agentAuftragId -> aktive youtube_video_id
  vidiqByVideoId?: Map<string, { selectedTitle: string | null; titleCandidates: string[]; thumbnailUrl: string | null; thumbnailScore: number | null }>
  vidiqByAuftragId?: Map<string, { selectedTitle: string | null; titleCandidates: string[]; thumbnailUrl: string | null; thumbnailScore: number | null }>
}

/**
 * Aggregiert kanalweite Longform-KPIs (ohne Shorts und ohne private Entwürfe)
 * und stellt sie dem Shorts-Anteil aus dem 28T-Kanal-Snapshot gegenüber.
 */
export function berechneKanalLongformSplit(
  channelSnapshot: YoutubeAnalyticsChannelSnapshot | null,
  videos: VideoWithLatestSnapshot[],
): ChannelLongformSplit {
  const lfItems = videos.filter(
    (it) =>
      it.latestSnapshot != null &&
      it.video.videoType !== 'short' &&
      (it.video.privacyStatus ?? '').toLowerCase() !== 'private',
  )

  let views = 0
  let liveViews = 0
  let engagedViews = 0
  let hasEngaged = false
  let watchTimeMinutes = 0
  let weightedAvdSum = 0
  let weightedPctSum = 0
  let likes = 0
  let comments = 0
  let shares = 0
  let subscribersGained = 0
  let subscribersLost = 0

  const srcMap = new Map<string, { views: number; watchTime: number; impressions: number; hasImp: boolean; weightedClicks: number; weightedImp: number }>()
  const locMap = new Map<string, { views: number; watchTime: number }>()
  const devMap = new Map<string, { views: number; watchTime: number; weightedDur: number; weightedPct: number }>()
  const cMap = new Map<string, { views: number; watchTime: number; weightedDur: number; weightedPct: number }>()

  for (const it of lfItems) {
    const s = it.latestSnapshot!
    const av = resolveAnalyticsViews(s)
    views += av
    liveViews += Math.max(0, Math.round(s.views || 0))
    if (s.engagedViews != null) {
      engagedViews += s.engagedViews
      hasEngaged = true
    }
    watchTimeMinutes += s.estimatedMinutesWatched || 0
    weightedAvdSum += (s.averageViewDuration || 0) * av
    weightedPctSum += (s.averageViewPercentage || 0) * av
    likes += s.likes || 0
    comments += s.comments || 0
    shares += s.shares || 0
    subscribersGained += s.subscribersGained || 0
    subscribersLost += s.subscribersLost || 0

    for (const t of s.trafficSources) {
      const key = t.sourceType.toUpperCase()
      if (key === 'SHORTS') continue
      const cur = srcMap.get(key) ?? { views: 0, watchTime: 0, impressions: 0, hasImp: false, weightedClicks: 0, weightedImp: 0 }
      cur.views += t.views
      cur.watchTime += t.watchTimeMinutes
      if (t.impressions != null) {
        cur.impressions += t.impressions
        cur.hasImp = true
        if (t.impressionsCtr != null) {
          cur.weightedClicks += t.impressions * t.impressionsCtr
          cur.weightedImp += t.impressions
        }
      }
      srcMap.set(key, cur)
    }
    for (const loc of s.playbackLocations) {
      const key = loc.locationType.toUpperCase()
      if (key === 'SHORTS_FEED') continue
      const cur = locMap.get(key) ?? { views: 0, watchTime: 0 }
      cur.views += loc.views
      cur.watchTime += loc.watchTimeMinutes
      locMap.set(key, cur)
    }
    for (const d of s.deviceTypes) {
      const key = d.deviceType.toUpperCase()
      const cur = devMap.get(key) ?? { views: 0, watchTime: 0, weightedDur: 0, weightedPct: 0 }
      cur.views += d.views
      cur.watchTime += d.watchTimeMinutes
      cur.weightedDur += d.avgViewDuration * d.views
      cur.weightedPct += d.avgViewPercentage * d.views
      devMap.set(key, cur)
    }
    for (const c of s.countries) {
      const key = c.countryCode.toUpperCase()
      const cur = cMap.get(key) ?? { views: 0, watchTime: 0, weightedDur: 0, weightedPct: 0 }
      cur.views += c.views
      cur.watchTime += c.watchTimeMinutes
      cur.weightedDur += c.avgViewDuration * c.views
      cur.weightedPct += c.avgViewPercentage * c.views
      cMap.set(key, cur)
    }
  }

  const totalSrcViews = [...srcMap.values()].reduce((acc, v) => acc + v.views, 0)
  const trafficSources: TrafficSourceEntry[] = [...srcMap.entries()]
    .map(([sourceType, v]) => ({
      sourceType,
      label: trafficSourceLabel(sourceType),
      views: v.views,
      watchTimeMinutes: round1(v.watchTime),
      sharePct: totalSrcViews > 0 ? round1((v.views / totalSrcViews) * 100) : 0,
      ...(v.hasImp ? { impressions: v.impressions } : {}),
      ...(v.weightedImp > 0 ? { impressionsCtr: round2(v.weightedClicks / v.weightedImp) } : {}),
    }))
    .sort((a, b) => b.views - a.views)

  const totalLocViews = [...locMap.values()].reduce((acc, v) => acc + v.views, 0)
  const playbackLocations: PlaybackLocationEntry[] = [...locMap.entries()]
    .map(([locationType, v]) => ({
      locationType,
      label: playbackLocationLabel(locationType),
      views: v.views,
      watchTimeMinutes: round1(v.watchTime),
      sharePct: totalLocViews > 0 ? round1((v.views / totalLocViews) * 100) : 0,
    }))
    .sort((a, b) => b.views - a.views)

  const totalDevViews = [...devMap.values()].reduce((acc, v) => acc + v.views, 0)
  const deviceTypes: DeviceTypeEntry[] = [...devMap.entries()]
    .map(([deviceType, v]) => ({
      deviceType,
      label: deviceTypeLabel(deviceType),
      views: v.views,
      watchTimeMinutes: round1(v.watchTime),
      avgViewDuration: v.views > 0 ? round1(v.weightedDur / v.views) : 0,
      avgViewPercentage: v.views > 0 ? round1(v.weightedPct / v.views) : 0,
      sharePct: totalDevViews > 0 ? round1((v.views / totalDevViews) * 100) : 0,
    }))
    .sort((a, b) => b.views - a.views)

  const totalCViews = [...cMap.values()].reduce((acc, v) => acc + v.views, 0)
  const countries: CountryBreakdownEntry[] = [...cMap.entries()]
    .map(([countryCode, v]) => ({
      countryCode,
      label: countryLabel(countryCode),
      views: v.views,
      watchTimeMinutes: round1(v.watchTime),
      avgViewDuration: v.views > 0 ? round1(v.weightedDur / v.views) : 0,
      avgViewPercentage: v.views > 0 ? round1(v.weightedPct / v.views) : 0,
      sharePct: totalCViews > 0 ? round1((v.views / totalCViews) * 100) : 0,
    }))
    .sort((a, b) => b.views - a.views)

  const sfLoc = channelSnapshot?.playbackLocations.find((p) => p.locationType.toUpperCase() === 'SHORTS_FEED')
  const shSrc = channelSnapshot?.trafficSources.find((t) => t.sourceType.toUpperCase() === 'SHORTS')
  const sfViews = sfLoc?.views ?? 0
  const sfMinutes = sfLoc?.watchTimeMinutes ?? 0
  const shViews = shSrc?.views ?? 0
  const shMinutes = shSrc?.watchTimeMinutes ?? 0
  const nonShortsLocations = (channelSnapshot?.playbackLocations ?? []).filter(
    (p) => p.locationType.toUpperCase() !== 'SHORTS_FEED',
  )

  return {
    longform: {
      videoCount: lfItems.length,
      views,
      liveViews,
      engagedViews,
      engagedRatePct: hasEngaged && views > 0 ? round1((engagedViews / views) * 100) : null,
      watchTimeMinutes: round1(watchTimeMinutes),
      weightedAvgViewDurationSec: views > 0 ? round1(weightedAvdSum / views) : 0,
      effectiveSecPerView: views > 0 ? round1((watchTimeMinutes * 60) / views) : 0,
      weightedAvgViewPercentage: views > 0 ? round1(weightedPctSum / views) : 0,
      likes,
      comments,
      shares,
      subscribersGained,
      subscribersLost,
      netSubscribers: subscribersGained - subscribersLost,
      trafficSources,
      playbackLocations,
      deviceTypes,
      countries,
    },
    shortsInfo: {
      shortsFeedViews: sfViews,
      shortsFeedMinutes: round1(sfMinutes),
      shortsFeedSecPerView: sfViews > 0 ? round1((sfMinutes * 60) / sfViews) : 0,
      shortsTrafficViews: shViews,
      shortsTrafficMinutes: round1(shMinutes),
      shortsTrafficSecPerView: shViews > 0 ? round1((shMinutes * 60) / shViews) : 0,
      nonShortsPlaybackViews: nonShortsLocations.reduce((acc, p) => acc + p.views, 0),
      nonShortsPlaybackMinutes: round1(nonShortsLocations.reduce((acc, p) => acc + p.watchTimeMinutes, 0)),
    },
  }
}

/**
 * Erzeugt deterministische Packaging-Audit-Metadaten pro Video:
 * - UTC & EST Veröffentlichungszeit
 * - Eindeutige Doppeltitel-/Re-Upload-/Entwurf-/Unlisted-Klassifikation
 * - A/B-Test-Erkennung aus Notizen und vidIQ-Kandidaten
 */
export function klassifiziereVideosFuerPackaging(
  videos: VideoWithLatestSnapshot[],
  extra?: PackagingExtraContext,
): Map<string, VideoPackagingInfo> {
  const result = new Map<string, VideoPackagingInfo>()

  // Gruppieren nach agentAuftragId oder (Format + Datum-48h + Kern-Ticker/Firma) für Doppeltitel-/Re-Upload-Erkennung
  const byAuftrag = new Map<string, VideoWithLatestSnapshot[]>()
  for (const it of videos) {
    const aid = it.video.agentAuftragId?.trim()
    if (!aid) continue
    const arr = byAuftrag.get(aid) ?? []
    arr.push(it)
    byAuftrag.set(aid, arr)
  }

  for (const it of videos) {
    const v = it.video
    const privacy = (v.privacyStatus ?? 'unknown').toLowerCase()
    const isPrivateOrDraft = privacy === 'private' || privacy === 'unlisted'
    const { utc, est } = formatiereUtcUndEst(v.publishedAt)

    const aid = v.agentAuftragId?.trim() || null
    const siblings = aid ? (byAuftrag.get(aid) ?? []) : []
    const activeVidForAuftrag = aid ? extra?.activeAgentVideoIds?.get(aid) ?? null : null

    // Auch Titel-/Dauer-Duplikate ohne identische agent_auftrag_id erkennen
    const sameDurationSiblings = videos.filter((other) => {
      if (other.video.videoId === v.videoId) return false
      const dtHours = Math.abs(Date.parse(other.video.publishedAt) - Date.parse(v.publishedAt)) / 3_600_000
      if (!Number.isFinite(dtHours) || dtHours > 72) return false
      const firstWordA = v.title.trim().split(/[\s(:]+/)[0]?.toLowerCase() ?? ''
      const firstWordB = other.video.title.trim().split(/[\s(:]+/)[0]?.toLowerCase() ?? ''
      const sameDur = v.durationSeconds > 0 && other.video.durationSeconds === v.durationSeconds
      const sameBrand = firstWordA.length >= 3 && firstWordA === firstWordB
      return sameDur && sameBrand
    })
    const allSiblings = [...new Map([...siblings, ...sameDurationSiblings].map((x) => [x.video.videoId, x])).values()]
    const hasDuplicates = allSiblings.length > 1 || sameDurationSiblings.length > 0

    let publicationClassification = 'Öffentlich (public)'
    if (privacy === 'unlisted') {
      publicationClassification = 'Unlisted / Test-Video'
    } else if (privacy === 'private') {
      if (hasDuplicates) {
        const sorted = allSiblings
          .slice()
          .sort((a, b) => Date.parse(b.video.publishedAt) - Date.parse(a.video.publishedAt))
        const newestId = activeVidForAuftrag && allSiblings.some((s) => s.video.videoId === activeVidForAuftrag)
          ? activeVidForAuftrag
          : sorted[0]?.video.videoId
        if (v.videoId === newestId) {
          publicationClassification = 'Re-Upload / Aktiver Entwurf (private)'
        } else {
          publicationClassification = 'Veralteter Entwurf / Duplikat vor Re-Upload (private)'
        }
      } else {
        publicationClassification = 'Entwurf (private)'
      }
    } else if (privacy === 'public' && hasDuplicates) {
      publicationClassification = 'Öffentlich (Re-Upload / Duplikat-Gruppe)'
    } else if (privacy !== 'public') {
      publicationClassification = `Status: ${privacy}`
    }

    const vidiq =
      extra?.vidiqByVideoId?.get(v.videoId) ??
      (aid ? extra?.vidiqByAuftragId?.get(aid) : undefined)
    const note = v.customNotes ?? ''
    const noteMentionsAb = /\ba\/b\b|\btest\b|\bvariante\b|\bsplit\b/i.test(note)
    const titleCandidates = vidiq?.titleCandidates ?? []
    const siblingTitles = allSiblings
      .filter((s) => s.video.videoId !== v.videoId && s.video.title !== v.title)
      .map((s) => s.video.title)

    let abTestDetected = false
    let abTestInfo = 'Kein A/B-Test dokumentiert (YouTube Analytics API liefert kein A/B-Flag).'
    if (noteMentionsAb) {
      abTestDetected = true
      abTestInfo = `Hinweis in Notiz: „${note.replace(/\r?\n/g, ' ').trim()}“`
    } else if (titleCandidates.length >= 2) {
      abTestInfo = `Kein Live-A/B-Flag in API; ${titleCandidates.length} vidIQ-Titelkandidaten im Repo/DB vorhanden.`
    } else if (siblingTitles.length > 0) {
      abTestInfo = `Titel-Variante im Duplikat-Upload vorhanden: „${siblingTitles[0]}“`
    }

    const thumbnailUrl = v.thumbnailUrl ?? vidiq?.thumbnailUrl ?? null
    const visualParts: string[] = []
    if (vidiq?.thumbnailScore != null) {
      visualParts.push(`vidIQ-Score: ${vidiq.thumbnailScore}/100`)
    }
    visualParts.push('Visuelle Beschreibung lokal nicht hinterlegt (nur YouTube-URL; für Packaging-Audit Screenshot/Datei bereitstellen).')

    result.set(v.videoId, {
      abTestInfo,
      abTestDetected,
      titleCandidates,
      thumbnailUrl,
      thumbnailLocalPath: null,
      thumbnailVisualSummary: visualParts.join(' · '),
      publishedAtUtc: utc,
      publishedAtEst: est,
      publicationClassification,
      isPrivateOrDraft,
    })
  }

  return result
}

/** Deterministischer Fallback-Report, wenn noch kein Video die statistischen Mindest-Schwellen erreicht. */
export function baueInsufficientDataReport(
  aggregation: CrossChannelAggregation,
  config: AnalyticsGuardrailConfig,
): { summaryJson: AnalyticsReportSummaryJson; markdownContent: string } {
  const datenbasis = `0 von ${aggregation.totalVideos} Videos erfüllen aktuell die statistischen Mindestkriterien (Alter >= ${config.minAgeHours} Std. und Aufrufe >= ${config.minViews}). Es wurden bewusst keine KI-Muster berechnet, um Datenrauschen auszuschließen.`

  const summaryJson: AnalyticsReportSummaryJson = {
    datenbasis,
    topMuster: [],
    aenderungsvorschlaege: [
      {
        ziel: 'packaging_traffic',
        format: 'Kanalweit',
        titel: 'Weiterhin Snapshots sammeln & Template-Tags pflegen',
        problem: 'Noch keine Videos über den statistischen Leitplanken.',
        konkreterVorschlag:
          'Warte mindestens 72 Stunden nach Veröffentlichung bzw. bis 150+ Aufrufe erreicht sind. Trage bis dahin bei jedem Video `template_version`, `prompt_version` und `has_midroll_cta` ein.',
        erwarteterEffekt: 'Sobald 2+ Videos pro Format qualifiziert sind, liefert der KI-Agent belastbare Drop- und Traffic-Muster.',
        messMetrik: 'Qualifizierte Videos je Format',
        prioritaet: 'mittel',
      },
    ],
    geraeteUndTrafficKontext: 'Noch nicht auswertbar (insufficient_data).',
  }

  const markdownContent = rendereAnalyticsReportMarkdown({
    reportDate: new Date().toISOString().slice(0, 10),
    aggregation,
    summary: summaryJson,
    modelUsed: 'deterministic-guardrail',
  })

  return { summaryJson, markdownContent }
}

/** Rendert den strukturierten Markdown-Report für `/reports/weekly-analytics-YYYY-MM-DD.md` und die UI. */
export function rendereAnalyticsReportMarkdown(opts: {
  reportDate: string
  aggregation: CrossChannelAggregation
  summary: AnalyticsReportSummaryJson
  modelUsed: string | null
}): string {
  const { reportDate, aggregation, summary, modelUsed } = opts
  const lines: string[] = [
    `# YouTube Analytics Report — ${reportDate}`,
    '',
    `> **Leitplanken:** Min. Alter **${aggregation.config.minAgeHours} Std.** · Min. Aufrufe **${aggregation.config.minViews}** · Format-Filter: **${aggregation.videoTypeFilter}** · Modell: \`${modelUsed ?? 'n/a'}\``,
    '> **Human-in-the-Loop:** Dieser Report ändert *niemals* selbstständig Remotion-Templates, Skript-Prompts oder Live-Videos.',
    '',
    '## 1. Datenbasis & ausgeschlossene Videos',
    '',
    summary.datenbasis,
    '',
    `- **Qualifiziert für Musteranalyse:** ${aggregation.qualifiedCount} Videos`,
    `- **Ausgeschlossen (\`insufficient_data\`):** ${aggregation.excludedCount} Videos`,
    '',
  ]

  if (aggregation.formats.length > 0) {
    lines.push('### Format-Übersicht (qualifizierte Videos)', '')
    lines.push('| Format | Videos | Ø Aufrufe (Median) | Engaged-Rate | Ø Retention (gew.) | Ø Dauer | Abo-Konv. Ø (Ges.) | Ø CTR (Abdeckung) |')
    lines.push('|---|---:|---:|---:|---:|---:|---:|---:|')
    for (const f of aggregation.formats) {
      const engTxt = f.avgEngagedRatePct != null ? `${f.avgEngagedRatePct.toFixed(1)}%` : '—'
      const ctrTxt = f.avgCtrPct != null ? `${f.avgCtrPct.toFixed(2)}% (${f.ctrCoverageCount}/${f.videoCount})` : `— (0/${f.videoCount})`
      lines.push(
        `| ${f.label} | ${f.videoCount} | ${Math.round(f.avgViews)} (${Math.round(f.medianViews)}) | ${engTxt} | ${f.avgViewPercentage.toFixed(1)}% (${f.weightedAvgViewPercentage.toFixed(1)}%) | ${formatTimestampSekunden(f.avgViewDurationSec)} | ${f.avgSubConversionPct.toFixed(2)}% (${f.weightedSubConversionPct.toFixed(2)}%) | ${ctrTxt} |`,
      )
    }
    lines.push('')

    for (const f of aggregation.formats) {
      if (f.introRetention30sPct != null || f.chapterHeatmap.length > 0) {
        lines.push(`#### Hook-Trichter & Kapitel-Heatmap (${f.label})`, '')
        const funnelParts = [
          f.introRetention15sPct != null ? `15s: **${f.introRetention15sPct.toFixed(1)}%**` : null,
          f.introRetention30sPct != null ? `30s: **${f.introRetention30sPct.toFixed(1)}%**` : null,
          f.introRetention60sPct != null ? `60s: **${f.introRetention60sPct.toFixed(1)}%**` : null,
          f.retentionMidpointPct != null ? `50%: **${f.retentionMidpointPct.toFixed(1)}%**` : null,
          f.retentionEndPct != null ? `Ende: **${f.retentionEndPct.toFixed(1)}%**` : null,
        ].filter(Boolean)
        if (funnelParts.length > 0) {
          lines.push(`Hook-Verlauf: ${funnelParts.join(' → ')}`, '')
        }
        if (f.chapterHeatmap.length > 0) {
          lines.push('| # | Kapitel (typisch) | Videos | Start | Ende | Δ Pp. | Rel. Perf. | Rewatches |')
          lines.push('|---:|---|---:|---:|---:|---:|---:|---:|')
          for (const ch of f.chapterHeatmap) {
            const rel = ch.avgRelativePct != null ? `${ch.avgRelativePct.toFixed(0)}%` : '—'
            const delta = `${ch.avgDeltaPctPoints > 0 ? '+' : ''}${ch.avgDeltaPctPoints.toFixed(1)}`
            lines.push(
              `| ${ch.index} | ${ch.typicalTitle.replace(/\|/g, '/')} | ${ch.sampleCount} | ${ch.avgStartWatchPct.toFixed(1)}% | ${ch.avgEndWatchPct.toFixed(1)}% | ${delta} | ${rel} | ${ch.totalRewatchSpikes} |`,
            )
          }
          lines.push('')
        }
      }
    }
  }

  if (aggregation.excludedVideos.length > 0) {
    lines.push('### Ausgeschlossene Videos (`insufficient_data`)', '')
    lines.push('| Titel | Format | Alter | Aufrufe | Grund |')
    lines.push('|---|---|---:|---:|---|')
    for (const ex of aggregation.excludedVideos.slice(0, 20)) {
      const safeTitle = ex.title.replace(/\|/g, '/')
      lines.push(
        `| ${safeTitle} | ${VIDEO_TYPE_LABELS[ex.videoType] ?? ex.videoType} | ${Math.floor(ex.videoAgeHours)} Std. | ${ex.views} | ${ex.reason} |`,
      )
    }
    lines.push('')
  }

  if (summary.brutaleDiagnose) {
    lines.push('### Brutale Diagnose (Status Quo: Outlier vs. Baseline)', '', summary.brutaleDiagnose, '')
  }

  if (summary.packagingAudit) {
    lines.push('### Packaging-Audit (Impressions, CTR & Fit)', '', summary.packagingAudit, '')
  }

  lines.push('## 2. Die 1–3 stärksten kanalübergreifenden Muster', '')
  if (summary.topMuster.length === 0) {
    lines.push('_Noch keine statistisch belastbaren Muster verfügbar (`insufficient_data`)._', '')
  } else {
    summary.topMuster.forEach((m, idx) => {
      lines.push(`### Muster ${idx + 1}: ${m.titel}`)
      lines.push(`- **Format:** ${m.format}`)
      lines.push(`- **Zeitfenster:** ${m.zeitfenster}`)
      lines.push(`- **Kennzahl:** ${m.kennzahl}`)
      if (m.betroffeneVideos.length > 0) {
        lines.push(`- **Betroffene Videos:** ${m.betroffeneVideos.join(', ')}`)
      }
      lines.push(`- **Ursachen-Hypothese:** ${m.ursacheHypothese}`)
      lines.push('')
    })
  }

  if (summary.kapitelUndHookDiagnose) {
    lines.push('### Kapitel- & Hook-Diagnose', '', summary.kapitelUndHookDiagnose, '')
  }

  if (summary.geraeteUndTrafficKontext) {
    lines.push('### Geräte- & Traffic-Kontext (Mobile vs. TV / Browse vs. Search)', '', summary.geraeteUndTrafficKontext, '')
  }

  if (summary.seoUndZielgruppenInsights) {
    lines.push('### SEO-, Länder- & Zielgruppen-Insights', '', summary.seoUndZielgruppenInsights, '')
  }

  if (summary.fehlendeDaten && summary.fehlendeDaten.length > 0) {
    lines.push('### Fehlende Daten (vor weiterer Spekulation anzufordern)', '')
    for (const item of summary.fehlendeDaten) {
      lines.push(`- ${item}`)
    }
    lines.push('')
  }

  lines.push('## 3. Konkrete Änderungsvorschläge (Skript-Prompts & Remotion-Templates)', '')
  const zielLabel: Record<string, string> = {
    skript_prompt: 'Skript-Prompt',
    remotion_visual: 'Remotion-Visual',
    packaging_traffic: 'Packaging / Traffic',
  }
  if (summary.aenderungsvorschlaege.length === 0) {
    lines.push('_Derzeit keine Änderungsvorschläge._', '')
  } else {
    summary.aenderungsvorschlaege.forEach((v, idx) => {
      lines.push(`### Vorschlag ${idx + 1}: ${v.titel} [${zielLabel[v.ziel] ?? v.ziel} · Priorität: ${v.prioritaet}]`)
      lines.push(`- **Format:** ${v.format}`)
      if (v.vorgeschlageneTemplateVersion) {
        lines.push(`- **Template-Tag (für Experiment):** \`${v.vorgeschlageneTemplateVersion}\``)
      }
      if (v.ausfuehrungshinweis) {
        lines.push(`- **Ausführungsempfehlung:** ${v.ausfuehrungshinweis}`)
      }
      if (v.zielDateien?.length) {
        lines.push(`- **Zieldateien:** ${v.zielDateien.map((f) => `\`${f}\``).join(', ')}`)
      }
      lines.push(`- **Beobachtetes Problem:** ${v.problem}`)
      if (v.istZustand) lines.push(`- **Ist:** ${v.istZustand}`)
      if (v.sollZustand) lines.push(`- **Soll:** ${v.sollZustand}`)
      lines.push(`- **Konkreter Vorschlag:** ${v.konkreterVorschlag}`)
      lines.push(`- **Erwarteter Effekt:** ${v.erwarteterEffekt}`)
      lines.push(
        `- **Mess-Metrik:** ${v.primaerMetrik ? `\`${v.primaerMetrik}\`` : v.messMetrik}${v.zielDelta != null ? ` (Ziel-Delta: +${v.zielDelta})` : ''}`,
      )
      if (v.antigravityPrompt) {
        lines.push('', '<details><summary>Antigravity-Auftrag (Copy & Paste)</summary>', '', '```markdown', v.antigravityPrompt, '```', '</details>')
      }
      lines.push('')
    })
  }

  return lines.join('\n')
}
