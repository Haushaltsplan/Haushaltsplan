/**
 * Reine Typdefinitionen für die YouTube Analytics Pipeline v2 & den KI-Musteranalyse-Agenten.
 * Bewusst ohne `server-only`, damit Client-Komponenten, CLI-Skripte und Tests sie direkt importieren können.
 */

export type YoutubeVideoType = 'deep_dive' | 'duel' | 'earnings' | 'short' | 'other' | 'unknown'
export type YoutubeVideoTypeFilter = 'all' | 'deep_dive' | 'duel' | 'earnings' | 'short' | 'other' | 'unknown'
export type SnapshotWindow = '48h' | '7d' | '28d' | '90d' | 'lifetime' | 'manual'
export type AnalysisStatus = 'qualified' | 'insufficient_data'
export type VelocityType = 'evergreen' | 'stable' | 'front_loaded' | 'unknown'

export type ExperimentMetricKey =
  | 'intro_retention_30s'
  | 'intro_retention_60s'
  | 'chapter1_drop_pp'
  | 'avg_view_percentage'
  | 'retention_midpoint_pct'
  | 'engaged_rate_pct'
  | 'watch_page_share_pct'
  | 'desktop_retention_pct'
  | 'mobile_retention_pct'
  | 'sub_conversion_pct'
  | 'impressions_ctr_pct'

export type ExperimentStatus = 'planned' | 'running' | 'won' | 'inconclusive' | 'reverted'
export type ExperimentVerdict = 'waiting_for_data' | 'won' | 'inconclusive' | 'regression'
export type ExperimentVideoScope = 'all' | 'deep_dive' | 'duel' | 'earnings' | 'short' | 'other'
export type ExperimentZiel = 'skript_prompt' | 'remotion_visual' | 'packaging_traffic'

export interface ExperimentMetricsSnapshot {
  sampleSize: number
  intro_retention_30s: number | null
  intro_retention_60s: number | null
  chapter1_drop_pp: number | null
  avg_view_percentage: number | null
  retention_midpoint_pct: number | null
  engaged_rate_pct: number | null
  watch_page_share_pct: number | null
  desktop_retention_pct: number | null
  mobile_retention_pct: number | null
  sub_conversion_pct: number | null
  impressions_ctr_pct: number | null
}

export interface YoutubeAnalyticsExperiment {
  id: string
  reportId: string | null
  title: string
  videoType: ExperimentVideoScope
  ziel: ExperimentZiel
  templateVersionTag: string
  hypothesis: string
  antigravityPrompt: string
  targetFiles: string[]
  primaryMetric: ExperimentMetricKey
  targetDelta: number
  minTreatmentVideos: number
  status: ExperimentStatus
  startedAt: string
  completedAt: string | null
  baselineVideoIds: string[]
  baselineMetrics: ExperimentMetricsSnapshot
  notes: string | null
  createdAt: string
  updatedAt: string
}

export interface ExperimentMetricDiff {
  key: ExperimentMetricKey
  label: string
  shortLabel: string
  unit: string
  baseline: number | null
  treatment: number | null
  delta: number | null
  isPrimary: boolean
}

export interface ExperimentVideoMatch {
  videoId: string
  title: string
  publishedAt: string
  views: number
  avgViewPercentage: number
  templateVersion: string | null
  matchReason: 'template_tag' | 'date_window'
  analysisStatus: AnalysisStatus
  insufficientReason: string | null
}

export interface EvaluatedExperiment {
  experiment: YoutubeAnalyticsExperiment
  treatmentMetrics: ExperimentMetricsSnapshot
  qualifiedTreatmentVideos: ExperimentVideoMatch[]
  pendingTreatmentVideos: ExperimentVideoMatch[]
  primaryBaseline: number | null
  primaryTreatment: number | null
  primaryDelta: number | null
  metricDiffs: ExperimentMetricDiff[]
  progressPct: number
  verdict: ExperimentVerdict
  verdictSummary: string
}

export interface TrafficSourceEntry {
  sourceType: string
  label: string
  views: number
  watchTimeMinutes: number
  sharePct: number
  impressions?: number | null
  impressionsCtr?: number | null
}

export interface DeviceTypeEntry {
  deviceType: string
  label: string
  views: number
  watchTimeMinutes: number
  avgViewDuration: number
  avgViewPercentage: number
  sharePct: number
}

export interface CountryBreakdownEntry {
  countryCode: string
  label: string
  views: number
  watchTimeMinutes: number
  avgViewDuration: number
  avgViewPercentage: number
  sharePct: number
}

export interface SubscribedStatusEntry {
  status: string
  label: string
  views: number
  watchTimeMinutes: number
  avgViewDuration: number
  avgViewPercentage: number
  sharePct: number
}

export interface PlaybackLocationEntry {
  locationType: string
  label: string
  views: number
  watchTimeMinutes: number
  sharePct: number
}

export interface OperatingSystemEntry {
  os: string
  label: string
  views: number
  watchTimeMinutes: number
  sharePct: number
}

export interface DemographicEntry {
  ageGroup: string
  gender: string
  viewerPercentage: number
}

export interface SearchTermEntry {
  term: string
  views: number
  watchTimeMinutes: number
  sharePct: number
}

export interface SuggestedSourceEntry {
  sourceVideoId: string
  title: string | null
  channelTitle: string | null
  views: number
  watchTimeMinutes: number
  sharePct: number
}

export interface ExternalSourceEntry {
  source: string
  views: number
  watchTimeMinutes: number
  sharePct: number
}

export interface DailyTrendPoint {
  date: string
  views: number
  engagedViews: number | null
  watchTimeMinutes: number
  subscribersGained: number
  subscribersLost: number
  netSubscribers: number
}

export interface ParsedChapter {
  index: number
  title: string
  startSec: number
  endSec: number
  durationSec: number
}

export interface ChapterRetentionEntry {
  index: number
  title: string
  startSec: number
  endSec: number
  durationSec: number
  startWatchPct: number
  endWatchPct: number
  retentionDeltaPctPoints: number
  avgRelativePct: number | null
  rewatchSpikeCount: number
}

export interface HookMetrics {
  retention0sPct?: number | null
  retention15sPct: number | null
  retention30sPct: number | null
  retention60sPct: number | null
  retention25Pct?: number | null
  retentionMidpointPct: number | null
  retention75Pct?: number | null
  retention100Pct?: number | null
  retentionEndPct: number | null
  avgRelativeRetentionPct: number | null
  engagedRatePct: number | null
  velocityType: VelocityType
  first72hSharePct: number | null
}

/**
 * Einzelner Punkt der Zuschauerbindungs-Kurve.
 * `audienceWatchRatio` und `relativeRetentionPerformance` liegen als Roh-Ratio aus der API vor
 * (z. B. `0.62` = 62 %, Werte > 1.0 entstehen durch häufiges Zurückspulen).
 */
export interface RetentionPoint {
  elapsedRatio: number
  elapsedSeconds: number
  audienceWatchRatio: number
  relativeRetentionPerformance: number | null
}

export interface RetentionDrop {
  startRatio: number
  endRatio: number
  startSec: number
  endSec: number
  dropPctPoints: number
  watchRatioBefore: number
  watchRatioAfter: number
}

export interface RetentionSpike {
  ratio: number
  timestampSec: number
  deltaPctPoints: number
  watchRatio: number
}

export interface YoutubeAnalyticsVideo {
  videoId: string
  channelId: string | null
  title: string
  description: string
  publishedAt: string
  durationSeconds: number
  tags: string[]
  thumbnailUrl: string | null
  privacyStatus: string | null
  videoType: YoutubeVideoType
  templateVersion: string | null
  promptVersion: string | null
  hasMidrollCta: boolean | null
  customNotes: string | null
  agentAuftragId: string | null
  firstSeenAt: string
  updatedAt: string
}

export interface YoutubeAnalyticsSnapshot {
  id: string
  videoId: string
  capturedAt: string
  snapshotWindow: SnapshotWindow
  videoAgeHours: number
  views: number
  analyticsViews?: number | null
  studioOverrideAt?: string | null
  lastAnalyticsDate?: string | null
  engagedViews: number | null
  estimatedMinutesWatched: number
  averageViewDuration: number
  averageViewPercentage: number
  likes: number
  dislikes: number
  comments: number
  shares: number
  playlistAdds: number
  cardClickRate: number | null
  subscribersGained: number
  subscribersLost: number
  impressions: number | null
  impressionsCtr: number | null
  subConversionRate: number
  trafficSources: TrafficSourceEntry[]
  deviceTypes: DeviceTypeEntry[]
  subscribedStatus: SubscribedStatusEntry[]
  playbackLocations: PlaybackLocationEntry[]
  countries: CountryBreakdownEntry[]
  searchTerms: SearchTermEntry[]
  suggestedSources?: SuggestedSourceEntry[]
  chaptersAnalysis: ChapterRetentionEntry[]
  dailyVelocity: DailyTrendPoint[]
  hookMetrics: HookMetrics | null
  retentionCurve: RetentionPoint[]
  detectedDrops: RetentionDrop[]
  detectedSpikes: RetentionSpike[]
  analysisStatus: AnalysisStatus
  insufficientReason: string | null
}

export interface YoutubeAnalyticsChannelSnapshot {
  id: string
  channelId: string | null
  channelTitle: string | null
  capturedAt: string
  windowDays: number
  views: number
  engagedViews: number | null
  estimatedMinutesWatched: number
  averageViewDuration: number
  averageViewPercentage: number
  likes: number
  dislikes: number
  comments: number
  shares: number
  playlistAdds: number
  subscribersGained: number
  subscribersLost: number
  totalSubscribers: number | null
  totalVideos: number | null
  trafficSources: TrafficSourceEntry[]
  deviceTypes: DeviceTypeEntry[]
  dailyTrend: DailyTrendPoint[]
  countries: CountryBreakdownEntry[]
  subscribedStatus: SubscribedStatusEntry[]
  playbackLocations: PlaybackLocationEntry[]
  operatingSystems: OperatingSystemEntry[]
  demographics: DemographicEntry[]
  topSearchTerms: SearchTermEntry[]
  topSuggestedSources: SuggestedSourceEntry[]
  topExternalSources: ExternalSourceEntry[]
}

export interface VideoPackagingInfo {
  abTestInfo: string
  abTestDetected: boolean
  titleCandidates: string[]
  thumbnailUrl: string | null
  thumbnailLocalPath: string | null
  thumbnailVisualSummary: string | null
  publishedAtUtc: string
  publishedAtEst: string
  publicationClassification: string
  isPrivateOrDraft: boolean
}

export interface VideoWithLatestSnapshot {
  video: YoutubeAnalyticsVideo
  latestSnapshot: YoutubeAnalyticsSnapshot | null
  snapshotCount: number
  packaging?: VideoPackagingInfo
}

export interface AnalyticsGuardrailConfig {
  minAgeHours: number
  minViews: number
  dropThresholdPctPoints: number
  spikeThresholdPctPoints: number
}

export interface RetentionBucketAvg {
  pctOfVideo: number
  avgWatchPct: number
  avgRelativePct: number | null
  sampleSize: number
}

export interface RecurringDropZone {
  startPct: number
  endPct: number
  avgStartSec: number
  avgEndSec: number
  avgDropPctPoints: number
  affectedVideoCount: number
  affectedVideoIds: string[]
}

export interface RecurringSpikeZone {
  pctOfVideo: number
  avgTimestampSec: number
  avgDeltaPctPoints: number
  affectedVideoCount: number
  affectedVideoIds: string[]
}

export interface ChapterHeatmapRow {
  index: number
  typicalTitle: string
  sampleCount: number
  avgStartPct: number
  avgStartWatchPct: number
  avgEndWatchPct: number
  avgDeltaPctPoints: number
  avgRelativePct: number | null
  totalRewatchSpikes: number
}

export interface TemplateVersionSummary {
  templateVersion: string
  hasMidrollCta: boolean | null
  videoCount: number
  avgViews: number
  avgViewPercentage: number
  avgSubConversionPct: number
  avgCtrPct: number | null
}

export interface VideoCorrelationPoint {
  videoId: string
  title: string
  browseSharePct: number
  searchSharePct: number
  suggestedSharePct: number
  ctrPct: number | null
  engagedRatePct: number | null
  subConversionPct: number
  avgViewPercentage: number
  views: number
  templateVersion: string | null
  hasMidrollCta: boolean | null
}

export interface FormatAggregation {
  videoType: YoutubeVideoType
  label: string
  videoCount: number
  avgViews: number
  medianViews: number
  totalAnalyticsViews: number
  totalSubscribersGained: number
  avgEngagedRatePct: number | null
  avgLikeRatePct: number
  avgShareRatePct: number
  avgDurationSec: number
  avgViewDurationSec: number
  avgViewPercentage: number
  weightedAvgViewPercentage: number
  avgSubConversionPct: number
  weightedSubConversionPct: number
  avgCtrPct: number | null
  ctrCoverageCount: number
  introRetention15sPct: number | null
  introRetention30sPct: number | null
  introRetention60sPct: number | null
  retentionMidpointPct: number | null
  retentionEndPct: number | null
  avgRelativeRetentionPct: number | null
  avgRetentionBuckets: RetentionBucketAvg[]
  recurringDropZones: RecurringDropZone[]
  recurringSpikes: RecurringSpikeZone[]
  chapterHeatmap: ChapterHeatmapRow[]
  deviceBreakdown: DeviceTypeEntry[]
  trafficSourceBreakdown: TrafficSourceEntry[]
  subscribedBreakdown: SubscribedStatusEntry[]
  playbackLocationBreakdown: PlaybackLocationEntry[]
  countryBreakdown: CountryBreakdownEntry[]
  topSearchTerms: SearchTermEntry[]
  templateVersionComparison: TemplateVersionSummary[]
  videoCorrelations: VideoCorrelationPoint[]
}

export interface ExcludedVideoInfo {
  videoId: string
  title: string
  videoType: YoutubeVideoType
  videoAgeHours: number
  views: number
  engagedViews: number | null
  reason: string
}

export interface CrossChannelAggregation {
  generatedAt: string
  config: AnalyticsGuardrailConfig
  videoTypeFilter: YoutubeVideoTypeFilter
  totalVideos: number
  qualifiedCount: number
  excludedCount: number
  excludedVideos: ExcludedVideoInfo[]
  formats: FormatAggregation[]
}

export interface AnalyticsTopPattern {
  titel: string
  format: string
  zeitfenster: string
  kennzahl: string
  betroffeneVideos: string[]
  ursacheHypothese: string
}

export interface AnalyticsProposal {
  ziel: ExperimentZiel
  format: string
  titel: string
  problem: string
  konkreterVorschlag: string
  erwarteterEffekt: string
  messMetrik: string
  prioritaet: 'hoch' | 'mittel' | 'niedrig'
  // v3: Präzise Antigravity-Umsetzungsanweisung & Experiment-Parameter
  zielDateien?: string[]
  istZustand?: string
  sollZustand?: string
  vorgeschlageneTemplateVersion?: string
  primaerMetrik?: ExperimentMetricKey
  zielDelta?: number
  ausfuehrungshinweis?: string
  antigravityPrompt?: string
}

export interface AnalyticsReportSummaryJson {
  datenbasis: string
  brutaleDiagnose?: string
  packagingAudit?: string
  topMuster: AnalyticsTopPattern[]
  aenderungsvorschlaege: AnalyticsProposal[]
  geraeteUndTrafficKontext: string
  kapitelUndHookDiagnose?: string
  seoUndZielgruppenInsights?: string
  fehlendeDaten?: string[]
}

export interface YoutubeAnalyticsReport {
  id: string
  createdAt: string
  reportDate: string
  videoTypeFilter: YoutubeVideoTypeFilter
  configMinViews: number
  configMinAgeHours: number
  qualifiedVideoCount: number
  excludedVideoCount: number
  modelUsed: string | null
  summaryJson: AnalyticsReportSummaryJson
  markdownContent: string
  reportFilePath: string | null
}

export interface YoutubeAnalyticsDashboardData {
  ok: true
  schemaFehlt: boolean
  erweiterteSpaltenFehlen: boolean
  experimenteSchemaFehlt: boolean
  config: AnalyticsGuardrailConfig
  channelSnapshot: YoutubeAnalyticsChannelSnapshot | null
  channelAggregation: CrossChannelAggregation
  videos: VideoWithLatestSnapshot[]
  reports: YoutubeAnalyticsReport[]
  experiments: EvaluatedExperiment[]
  stats: {
    totalVideos: number
    qualifiedVideos: number
    insufficientVideos: number
    byType: Record<YoutubeVideoType, number>
  }
}

export interface YoutubeAnalyticsVideoPatch {
  videoType?: YoutubeVideoType
  templateVersion?: string | null
  promptVersion?: string | null
  hasMidrollCta?: boolean | null
  customNotes?: string | null
  impressions?: number | null
  impressionsCtr?: number | null
}

export interface StudioCtrTrafficSourceRow {
  sourceType: string
  impressions: number | null
  impressionsCtr: number | null
}

export interface StudioCtrImportRow {
  videoId: string
  impressions: number | null
  impressionsCtr: number | null
  views?: number | null
  engagedViews?: number | null
  watchTimeMinutes?: number | null
  averageViewDuration?: number | null
  averageViewPercentage?: number | null
  subscribersGained?: number | null
  byTrafficSource?: StudioCtrTrafficSourceRow[]
}

export interface ChannelLongformSplit {
  longform: {
    videoCount: number
    views: number
    liveViews: number
    engagedViews: number
    engagedRatePct: number | null
    watchTimeMinutes: number
    weightedAvgViewDurationSec: number
    effectiveSecPerView: number
    weightedAvgViewPercentage: number
    likes: number
    comments: number
    shares: number
    subscribersGained: number
    subscribersLost: number
    netSubscribers: number
    trafficSources: TrafficSourceEntry[]
    playbackLocations: PlaybackLocationEntry[]
    deviceTypes: DeviceTypeEntry[]
    countries: CountryBreakdownEntry[]
  }
  shortsInfo: {
    shortsFeedViews: number
    shortsFeedMinutes: number
    shortsFeedSecPerView: number
    shortsTrafficViews: number
    shortsTrafficMinutes: number
    shortsTrafficSecPerView: number
    nonShortsPlaybackViews: number
    nonShortsPlaybackMinutes: number
  }
}
