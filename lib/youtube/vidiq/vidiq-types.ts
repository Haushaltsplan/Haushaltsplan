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
  relatedKeywords: string[]
  estimatedCpmUsd?: number | null
}

export interface VidiqScoreBreakdown {
  searchVolumeScore: number // 0..25
  momentumScore: number // 0..20
  competitionScore: number // 0..20
  outlierScore: number // 0..15
  fundamentalCatalystScore: number // 0..15
  rpmScore: number // 0..5
  freshnessPenalty: number // -20..0
  total: number // 0..100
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
