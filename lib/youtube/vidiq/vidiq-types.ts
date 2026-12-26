/**
 * Reine Typen für die vidIQ Growth Engine.
 * Bewusst ohne `server-only`, damit Client-UI, CLI-Skripte und Tests sie direkt importieren können.
 */

export type VidiqCallerContext =
  | 'radar'
  | 'packaging'
  | 'outliers'
  | 'competitors'
  | 'agent'
  | 'studio'
  | 'manual'

export type VidiqTemplateKey =
  | 'aktienanalyse'
  | 'aktienduell'
  | 'quarterly_earnings'
  | 'top5'
  | 'new_template'

export type VidiqOpportunityStatus = 'open' | 'queued' | 'dismissed' | 'produced'
export type VidiqBlueprintStatus = 'idea' | 'planned' | 'built' | 'dismissed'

export type VidiqFormatCluster =
  | 'aktienanalyse'
  | 'aktienduell'
  | 'quarterly_earnings'
  | 'top5'
  | 'ten_k_backtest'
  | 'wall_street_wrong'
  | 'hidden_monopoly'
  | 'dividend_snowball'
  | 'bull_vs_bear'
  | 'crash_opportunity'
  | 'portfolio_audit'
  | 'other'

export interface VidiqToolDescriptor {
  name: string
  description: string
  inputSchema: Record<string, unknown>
}

export interface VidiqBalanceInfo {
  remainingCredits: number | null
  monthlyLimit: number | null
  usedCredits: number | null
  planName: string | null
  resetsAt: string | null
  raw?: unknown
  fetchedAt: string
}

export interface VidiqCreditGuardDecision {
  allowed: boolean
  reason: string
  remainingCredits: number | null
  reserveFloor: number
  hardFloor: number
  estimatedCost: number
  callerContext: VidiqCallerContext
}

export interface VidiqKeywordMetric {
  keyword: string
  searchVolume: number | null
  competitionScore: number | null // 0..100 (niedriger = besser)
  overallScore: number | null
  trendDirection: 'rising' | 'breakout' | 'stable' | 'declining' | 'unknown'
  searchDemandGrowthPct?: number | null
  relatedKeywords: string[]
  estimatedCpmUsd?: number | null
}

export interface VidiqScoreBreakdown {
  searchVolumeScore: number // 0..30
  momentumScore: number // 0..25
  competitionScore: number // 0..20
  outlierScore: number // 0..15
  /** Live Demand & Social Catalyst (0..10): Rising-Keywords + Reddit/X-Buzz + Earnings-Spike (DB-Key aus Kompatibilität beibehalten). */
  fundamentalCatalystScore: number // 0..10
  rpmScore: number // 0..5
  freshnessPenalty: number // -20..0
  channelFitDelta?: number // -5..+10 (adaptive eigene Analytics)
  total: number // 0..100
}

export interface VidiqFormatChannelStats {
  template: VidiqTemplateKey
  sampleSize: number
  qualified: boolean
  medianViews: number
  medianAvgViewPct: number
  medianSubConversionRate: number
  medianBrowseSuggestedPct: number
  formatDelta: number
  watchtimeLiftPct: number
}

export interface VidiqTickerHistoryEntry {
  ticker: string
  lastVideoId: string
  lastTitle: string
  daysAgo: number
  views: number
  avgViewPct: number
  isTopPerformer: boolean
}

export interface VidiqChannelFitProfile {
  totalVideos: number
  qualifiedVideos: number
  channelMedianViews: number
  channelMedianAvgViewPct: number
  channelMedianSubConversionRate: number
  channelMedianBrowseSuggestedPct: number
  byFormat: Record<string, VidiqFormatChannelStats>
  tickerHistory: Record<string, VidiqTickerHistoryEntry>
}

export interface VidiqChannelFitDecision {
  totalDelta: number
  formatDelta: number
  sequelBonus: number
  mode: 'active' | 'explore' | 'neutral'
  sampleSize: number
  reason: string
}

export interface VidiqOpportunity {
  id: string
  opportunityKey: string
  recommendedTemplate: VidiqTemplateKey
  ticker: string
  tickerB: string | null
  tickersExtra: string[]
  companyName: string
  topicTitle: string
  angleSummary: string
  targetKeywords: string[]
  viralScore: number
  scoreBreakdown: VidiqScoreBreakdown
  searchVolume: number | null
  competitionScore: number | null
  estimatedRpmUsd: number | null
  fundamentalContext: Record<string, unknown>
  evidenceJson: Record<string, unknown>
  status: VidiqOpportunityStatus
  agentAuftragId: string | null
  scannedAt: string
  updatedAt: string
}

export interface VidiqTitleCandidate {
  title: string
  score: number | null
  source: 'base' | 'vidiq_generated' | 'template'
  verdict?: string
  reasons?: string[]
}

export interface VidiqThumbnailBenchmark {
  videoId: string
  title: string
  thumbnailUrl: string
  channelTitle?: string
  views?: number | null
  outlierMultiplier?: number | null
}

export interface VidiqThumbnailScore {
  score: number | null
  summary: string
  strengths: string[]
  improvements: string[]
  raw?: unknown
}

export interface VidiqPackagingResult {
  runId: string | null
  usedVidiq: boolean
  fallbackReason?: string
  contextType: string
  ticker: string
  tickerB: string | null
  primaryKeyword: string
  keywords: VidiqKeywordMetric[]
  baseTitle: string
  baseTitleScore: number | null
  titleCandidates: VidiqTitleCandidate[]
  selectedTitle: string
  selectedTitleScore: number | null
  optimizedTags: string[]
  seoDescriptionLead: string
  thumbnailBenchmarks: VidiqThumbnailBenchmark[]
  thumbnailScore: VidiqThumbnailScore | null
  generatedThumbnailUrl: string | null
  commentPainPoints: string[]
  creditsEstimated: number
  viewForecast?: VidiqViewForecast | null
}

export interface VidiqViewForecast {
  medianViews: number | null
  lowViews: number | null
  highViews: number | null
  confidence: string | null
  summary: string
  recommendations: string[]
  raw?: unknown
}

export interface VidiqBestTimeSlot {
  day: string
  wochentagDe: string
  hour: number
  timeLabel: string
  score: number | null
}

export interface VidiqBestTimesResult {
  timezoneOffsetMinutes: number
  topSlots: VidiqBestTimeSlot[]
  recommendedByDay: Record<string, string>
  summary: string
  raw?: unknown
}

export interface VidiqSocialTrendPost {
  platform: 'reddit' | 'x'
  id: string
  title: string
  url: string | null
  communityOrAuthor: string
  scoreOrViews: number
  commentsOrReplies: number
  detectedTickers: string[]
  publishedAt: string | null
}

export interface VidiqSocialBuzzSummary {
  posts: VidiqSocialTrendPost[]
  tickerCounts: Record<string, { mentions: number; engagement: number; sampleTitle: string }>
}

export interface VidiqTitleThumbnailWin {
  videoId: string
  title: string
  oldTitle: string | null
  channelTitle: string
  thumbnailUrl: string | null
  viewsRatio: number | null
  vphBefore: number | null
  vphAfter: number | null
  changeType: string | null
  takeaway?: string | null
}

export type VidiqThumbnailVariantKey = 'A' | 'B' | 'C'

export interface VidiqGeneratedThumbnailVariant {
  variant: VidiqThumbnailVariantKey
  label: string
  headline: string
  badge: string
  previewUrl: string
  storageUrl: string | null
  storagePath: string | null
  score: number | null
  summary: string
}

export interface VidiqThumbnailPack {
  winnerVariant: VidiqThumbnailVariantKey
  winnerUrl: string | null
  variants: VidiqGeneratedThumbnailVariant[]
}

export interface VidiqEarningsDemandItem {
  ticker: string
  companyName: string
  attentionScore: number
  earningsSearchVolume: number | null
  competitionScore: number | null
  growthPct: number | null
  topQuestions: string[]
  relatedTerms: string[]
  matchingOutliers: { videoId: string; title: string; views: number; breakoutScore: number | null }[]
  recommendedTitle: string
}

export interface VidiqRescueCandidate {
  videoId: string
  title: string
  publishedAt: string
  ageHours: number
  views: number
  channelMedianViews: number
  performanceRatioPct: number
  avgViewPercentage: number
  impressionsCtr: number | null
  needsRescue: boolean
  severity: 'ok' | 'watch' | 'rescue'
  reason: string
}

export interface VidiqAiThumbnailResult {
  imageUrl: string
  score: number | null
  feedback: string
}

export interface VidiqRescuePackage {
  videoId: string
  currentTitle: string
  currentThumbnailUrl: string | null
  currentTags: string[]
  optimizedTags: string[]
  detectedFormat: 'aktienanalyse' | 'aktienduell' | 'quarterly_earnings' | 'top5'
  ticker: string
  tickerB: string | null
  companyName: string
  companyNameB: string | null
  titleCandidates: VidiqTitleCandidate[]
  topTitleForecast: VidiqViewForecast | null
  thumbnailPack: VidiqThumbnailPack | null
  winInspiration: VidiqTitleThumbnailWin[]
  pinnedComment: string
}

export interface VidiqSlotPitch {
  pitchId: string
  template: 'aktienanalyse' | 'aktienduell' | 'quarterly_earnings' | 'top5'
  ticker: string
  tickerB: string | null
  tickersExtra: string[]
  companyName: string
  recommendedTitle: string
  titleScore: number | null
  alternativeTitles: VidiqTitleCandidate[]
  viralScore: number
  targetKeywords: string[]
  optimizedTags: string[]
  angleSummary: string
  whyNow: string[]
  wochentag: string
  recommendedTime: string
  viewForecast: VidiqViewForecast | null
  socialMentions: number
  socialExamples: string[]
  estimatedRpmUsd: number | null
  channelFit?: VidiqChannelFitDecision | null
}

export interface VidiqCompetitorChannel {
  channelId: string
  channelTitle: string
  channelHandle: string | null
  subscriberCount: number | null
  avgViews: number | null
  nicheTag: string | null
  active: boolean
  lastScannedAt: string | null
  metaJson: Record<string, unknown>
  createdAt: string
}

export interface VidiqOutlierVideo {
  videoId: string
  channelId: string | null
  channelTitle: string
  title: string
  thumbnailUrl: string | null
  publishedAt: string | null
  views: number
  channelAvgViews: number | null
  outlierMultiplier: number | null
  detectedTickers: string[]
  formatCluster: VidiqFormatCluster
  matchesExistingTemplate: string | null
  transcriptSummary: string | null
  commentPainPoints: string[]
  changeHistory: Record<string, unknown>[]
  rawJson: Record<string, unknown>
  firstSeenAt: string
  updatedAt: string
}

export interface VidiqTemplateBlueprint {
  id: string
  blueprintKey: string
  name: string
  hookPattern: string
  targetLengthMinutes: number
  evidenceCount: number
  avgOutlierMultiplier: number
  estimatedRpmUsd: number
  exampleVideoIds: string[]
  dataRequirements: string[]
  chapterOutline: string[]
  remotionVisualIdeas: string[]
  status: VidiqBlueprintStatus
  createdAt: string
  updatedAt: string
}

export interface VidiqCreditLogEntry {
  id: string
  toolName: string
  callerContext: string
  cacheHit: boolean
  estimatedCredits: number
  balanceAfter: number | null
  durationMs: number
  ok: boolean
  errorMessage: string | null
  createdAt: string
}

export interface VidiqStatusSummary {
  configured: boolean
  mcpUrl: string
  reachable: boolean
  error: string | null
  balance: VidiqBalanceInfo | null
  reserveFloor: number
  backgroundAllowed: boolean
  toolCount: number
  tools: VidiqToolDescriptor[]
  cacheEntries: number
  cacheHits7d: number
  totalCalls7d: number
  cacheHitRatePct: number
  estimatedCredits7d: number
  recentLogs: VidiqCreditLogEntry[]
}
