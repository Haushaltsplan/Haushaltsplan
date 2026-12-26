/**
 * Supabase-Persistenz, Fingerprint-Cache und dynamischer Credit-Guard für die vidIQ Growth Engine.
 * Alle Tabellen sind Service-Role-only (`createSupabaseAdmin()` + `requireOwnerUserId()`).
 */
import 'server-only'

import { createHash } from 'node:crypto'
import { requireOwnerUserId } from '@/lib/request-owner'
import { createSupabaseAdmin } from '@/lib/supabase-admin'
import {
  callVidiqToolRaw,
  getVidiqMcpUrl,
  istVidiqKonfiguriert,
  listVidiqTools,
} from '@/lib/youtube/vidiq/vidiq-mcp-client'
import {
  berechneCreditGuardEntscheidung,
  berechneReserveFloor,
  dedupliziereNachSchluessel,
  dedupliziereVidiqOutliers,
  extrahiereJsonAusMcpContent,
  parseVidiqBalance,
} from '@/lib/youtube/vidiq/vidiq-scoring'
import type {
  VidiqBalanceInfo,
  VidiqBlueprintStatus,
  VidiqCallerContext,
  VidiqCompetitorChannel,
  VidiqCreditLogEntry,
  VidiqOpportunity,
  VidiqOpportunityStatus,
  VidiqOutlierVideo,
  VidiqPackagingResult,
  VidiqStatusSummary,
  VidiqTemplateBlueprint,
} from '@/lib/youtube/vidiq/vidiq-types'

const T_CACHE = 'youtube_vidiq_cache'
const T_LOG = 'youtube_vidiq_credit_log'
const T_OPP = 'youtube_vidiq_opportunities'
const T_COMP = 'youtube_vidiq_competitors'
const T_OUTLIER = 'youtube_vidiq_outliers'
const T_BLUEPRINT = 'youtube_vidiq_template_blueprints'
const T_PACKAGING = 'youtube_vidiq_packaging_runs'

/** Konservative Credit-Schätzung pro vidIQ-Tool (wird nach echtem Balance-Abruf dynamisch gegengeprüft). */
export function schaetzeVidiqCredits(toolName: string): number {
  if (toolName === 'vidiq_balance' || toolName === 'vidiq_user_channels' || toolName === 'vidiq_list_competitors' || toolName === 'vidiq_job_poll') {
    return 0
  }
  if (/generate_thumbnail|refine_thumbnail|video_watch|watch_shortform|channel_audit/.test(toolName)) {
    return 15
  }
  if (/comment_insights|video_transcript|generate_video_chapters/.test(toolName)) {
    return 10
  }
  return 5
}

function canonicalJson(val: unknown): string {
  if (val === null || typeof val !== 'object') return JSON.stringify(val)
  if (Array.isArray(val)) return `[${val.map(canonicalJson).join(',')}]`
  const entries = Object.entries(val as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b))
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`
}

export function buildVidiqCacheKey(toolName: string, args: Record<string, unknown>): string {
  const hash = createHash('sha256').update(`${toolName}::${canonicalJson(args)}`).digest('hex')
  return `${toolName}:${hash.slice(0, 32)}`
}

function isSchemaMissingError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err)
  return /relation .* does not exist|could not find the table|schema cache/i.test(msg)
}

function admin() {
  return createSupabaseAdmin()
}

// ---------------------------------------------------------------------------
// Cache & Credit-Log
// ---------------------------------------------------------------------------

async function getCache(cacheKey: string): Promise<unknown | null> {
  try {
    const owner = requireOwnerUserId()
    const { data, error } = await admin()
      .from(T_CACHE)
      .select('response_json, expires_at')
      .eq('owner_user_id', owner)
      .eq('cache_key', cacheKey)
      .maybeSingle()
    if (error || !data) return null
    const expiresMs = Date.parse(String(data.expires_at))
    if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) return null
    return data.response_json
  } catch {
    return null
  }
}

async function setCache(
  cacheKey: string,
  toolName: string,
  args: Record<string, unknown>,
  response: unknown,
  ttlSeconds: number,
  estimatedCredits: number,
): Promise<void> {
  try {
    const owner = requireOwnerUserId()
    const expiresAt = new Date(Date.now() + Math.max(60, ttlSeconds) * 1000).toISOString()
    await admin()
      .from(T_CACHE)
      .upsert(
        {
          owner_user_id: owner,
          cache_key: cacheKey,
          tool_name: toolName,
          args_json: args,
          response_json: response ?? {},
          estimated_credits: estimatedCredits,
          expires_at: expiresAt,
        },
        { onConflict: 'owner_user_id,cache_key' },
      )
  } catch {
    /* Cache-Fehler dürfen niemals den Flow blockieren */
  }
}

async function writeCreditLog(entry: {
  toolName: string
  callerContext: VidiqCallerContext
  cacheHit: boolean
  estimatedCredits: number
  balanceAfter: number | null
  durationMs: number
  ok: boolean
  errorMessage?: string | null
}): Promise<void> {
  try {
    const owner = requireOwnerUserId()
    await admin().from(T_LOG).insert({
      owner_user_id: owner,
      tool_name: entry.toolName,
      caller_context: entry.callerContext,
      cache_hit: entry.cacheHit,
      estimated_credits: entry.estimatedCredits,
      balance_after: entry.balanceAfter,
      duration_ms: Math.max(0, Math.round(entry.durationMs)),
      ok: entry.ok,
      error_message: entry.errorMessage ? entry.errorMessage.slice(0, 500) : null,
    })
  } catch {
    /* Log-Fehler ignorieren */
  }
}

// ---------------------------------------------------------------------------
// Dynamischer Balance-Abruf & Zentrale Wrapper-Funktion
// ---------------------------------------------------------------------------

const BALANCE_CACHE_KEY = 'vidiq_balance:current'
const BALANCE_TTL_SECONDS = 15 * 60

export async function ladeAktuellenVidiqCreditStatus(forceRefresh = false): Promise<VidiqBalanceInfo | null> {
  if (!istVidiqKonfiguriert()) return null
  if (!forceRefresh) {
    const cached = await getCache(BALANCE_CACHE_KEY)
    if (cached) {
      return parseVidiqBalance(cached)
    }
  }
  const t0 = Date.now()
  try {
    const raw = await callVidiqToolRaw('vidiq_balance', {}, { pollAsync: false, timeoutMs: 15_000 })
    const info = parseVidiqBalance(raw)
    await setCache(BALANCE_CACHE_KEY, 'vidiq_balance', {}, raw, BALANCE_TTL_SECONDS, 0)
    await writeCreditLog({
      toolName: 'vidiq_balance',
      callerContext: 'manual',
      cacheHit: false,
      estimatedCredits: 0,
      balanceAfter: info.remainingCredits,
      durationMs: Date.now() - t0,
      ok: true,
    })
    return info
  } catch (e) {
    await writeCreditLog({
      toolName: 'vidiq_balance',
      callerContext: 'manual',
      cacheHit: false,
      estimatedCredits: 0,
      balanceAfter: null,
      durationMs: Date.now() - t0,
      ok: false,
      errorMessage: e instanceof Error ? e.message : String(e),
    })
    return null
  }
}

export interface VidiqGuardedCallResult<T = unknown> {
  ok: boolean
  cacheHit: boolean
  blockedByGuard: boolean
  reason?: string
  data: T | null
  estimatedCredits: number
}

/**
 * Ruft jedes vidIQ-Tool ausschließlich über Fingerprint-Cache + dynamischen Credit-Guard + Log auf.
 */
export async function rufeVidiqToolMitCacheUndGuard<T = unknown>(opts: {
  toolName: string
  args?: Record<string, unknown>
  ttlSeconds?: number
  callerContext: VidiqCallerContext
  estimatedCredits?: number
  skipCache?: boolean
  pollAsync?: boolean
  timeoutMs?: number
}): Promise<VidiqGuardedCallResult<T>> {
  const args = opts.args ?? {}
  const ttlSeconds = opts.ttlSeconds ?? 24 * 3600
  const estCredits = opts.estimatedCredits ?? schaetzeVidiqCredits(opts.toolName)
  const cacheKey = buildVidiqCacheKey(opts.toolName, args)

  if (!istVidiqKonfiguriert()) {
    return {
      ok: false,
      cacheHit: false,
      blockedByGuard: false,
      reason: 'VIDIQ_API_KEY ist nicht konfiguriert.',
      data: null,
      estimatedCredits: 0,
    }
  }

  // 1) Cache-Check
  if (!opts.skipCache) {
    const hit = await getCache(cacheKey)
    if (hit !== null) {
      await writeCreditLog({
        toolName: opts.toolName,
        callerContext: opts.callerContext,
        cacheHit: true,
        estimatedCredits: 0,
        balanceAfter: null,
        durationMs: 0,
        ok: true,
      })
      return {
        ok: true,
        cacheHit: true,
        blockedByGuard: false,
        data: hit as T,
        estimatedCredits: 0,
      }
    }
  }

  // 2) Dynamischer Credit-Guard
  if (estCredits > 0) {
    const balance = await ladeAktuellenVidiqCreditStatus(false)
    const decision = berechneCreditGuardEntscheidung({
      remainingCredits: balance?.remainingCredits ?? null,
      monthlyLimitHint: balance?.monthlyLimit ?? null,
      estimatedCost: estCredits,
      callerContext: opts.callerContext,
    })
    if (!decision.allowed) {
      await writeCreditLog({
        toolName: opts.toolName,
        callerContext: opts.callerContext,
        cacheHit: false,
        estimatedCredits: 0,
        balanceAfter: balance?.remainingCredits ?? null,
        durationMs: 0,
        ok: false,
        errorMessage: decision.reason,
      })
      return {
        ok: false,
        cacheHit: false,
        blockedByGuard: true,
        reason: decision.reason,
        data: null,
        estimatedCredits: 0,
      }
    }
  }

  // 3) Live-Call
  const t0 = Date.now()
  try {
    const raw = await callVidiqToolRaw(opts.toolName, args, {
      pollAsync: opts.pollAsync,
      timeoutMs: opts.timeoutMs,
    })
    const durationMs = Date.now() - t0
    const parsedData = extrahiereJsonAusMcpContent(raw)
    const rawUsed =
      parsedData && typeof parsedData === 'object' && !Array.isArray(parsedData)
        ? (parsedData as { _credits?: { used?: unknown } })._credits?.used
        : undefined
    const actualCredits =
      typeof rawUsed === 'number' && Number.isFinite(rawUsed) && rawUsed >= 0
        ? Math.round(rawUsed)
        : estCredits
    await setCache(cacheKey, opts.toolName, args, raw, ttlSeconds, actualCredits)
    await writeCreditLog({
      toolName: opts.toolName,
      callerContext: opts.callerContext,
      cacheHit: false,
      estimatedCredits: actualCredits,
      balanceAfter: null,
      durationMs,
      ok: true,
    })
    // Nach größerem Verbrauch Balance-Cache invalidieren, damit nächster Check exakt ist
    if (actualCredits >= 10) {
      await admin()
        .from(T_CACHE)
        .delete()
        .eq('owner_user_id', requireOwnerUserId())
        .eq('cache_key', BALANCE_CACHE_KEY)
        .then(() => undefined, () => undefined)
    }
    return {
      ok: true,
      cacheHit: false,
      blockedByGuard: false,
      data: raw as T,
      estimatedCredits: actualCredits,
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    await writeCreditLog({
      toolName: opts.toolName,
      callerContext: opts.callerContext,
      cacheHit: false,
      estimatedCredits: 0,
      balanceAfter: null,
      durationMs: Date.now() - t0,
      ok: false,
      errorMessage: msg,
    })
    return {
      ok: false,
      cacheHit: false,
      blockedByGuard: false,
      reason: msg,
      data: null,
      estimatedCredits: 0,
    }
  }
}

// ---------------------------------------------------------------------------
// Status-Summary für das Cockpit
// ---------------------------------------------------------------------------

export async function ladeVidiqStatusSummary(opts?: { liveRefresh?: boolean }): Promise<VidiqStatusSummary> {
  const configured = istVidiqKonfiguriert()
  const mcpUrl = getVidiqMcpUrl()
  if (!configured) {
    return {
      configured: false,
      mcpUrl,
      reachable: false,
      error: null,
      balance: null,
      reserveFloor: 100,
      backgroundAllowed: false,
      toolCount: 0,
      tools: [],
      cacheEntries: 0,
      cacheHits7d: 0,
      totalCalls7d: 0,
      cacheHitRatePct: 0,
      estimatedCredits7d: 0,
      recentLogs: [],
    }
  }

  let tools = [] as Awaited<ReturnType<typeof listVidiqTools>>
  let balance: VidiqBalanceInfo | null = null
  let reachable = false
  let error: string | null = null

  try {
    tools = await listVidiqTools(Boolean(opts?.liveRefresh))
    reachable = true
  } catch (e) {
    error = e instanceof Error ? e.message : String(e)
  }

  if (reachable) {
    balance = await ladeAktuellenVidiqCreditStatus(Boolean(opts?.liveRefresh))
  }

  const reserveFloor = berechneReserveFloor(balance?.monthlyLimit ?? null, balance?.remainingCredits ?? null)
  const backgroundAllowed =
    balance?.remainingCredits === null || balance?.remainingCredits === undefined
      ? reachable
      : balance.remainingCredits - 5 >= reserveFloor

  let cacheEntries = 0
  let cacheHits7d = 0
  let totalCalls7d = 0
  let estimatedCredits7d = 0
  let recentLogs: VidiqCreditLogEntry[] = []

  try {
    const owner = requireOwnerUserId()
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString()
    const [cacheRes, logsRes] = await Promise.all([
      admin().from(T_CACHE).select('cache_key', { count: 'exact', head: true }).eq('owner_user_id', owner),
      admin()
        .from(T_LOG)
        .select('*')
        .eq('owner_user_id', owner)
        .gte('created_at', sevenDaysAgo)
        .order('created_at', { ascending: false })
        .limit(100),
    ])
    if (!cacheRes.error) cacheEntries = cacheRes.count ?? 0
    if (!logsRes.error && logsRes.data) {
      totalCalls7d = logsRes.data.length
      for (const row of logsRes.data as Record<string, unknown>[]) {
        if (row.cache_hit) cacheHits7d++
        estimatedCredits7d += Number(row.estimated_credits ?? 0)
      }
      recentLogs = (logsRes.data as Record<string, unknown>[]).slice(0, 25).map((r) => ({
        id: String(r.id),
        toolName: String(r.tool_name),
        callerContext: String(r.caller_context),
        cacheHit: Boolean(r.cache_hit),
        estimatedCredits: Number(r.estimated_credits ?? 0),
        balanceAfter: r.balance_after === null || r.balance_after === undefined ? null : Number(r.balance_after),
        durationMs: Number(r.duration_ms ?? 0),
        ok: Boolean(r.ok),
        errorMessage: r.error_message ? String(r.error_message) : null,
        createdAt: String(r.created_at),
      }))
    }
  } catch (e) {
    if (!isSchemaMissingError(e)) {
      console.warn('[vidiq-store] Status-Statistik:', e)
    }
  }

  return {
    configured: true,
    mcpUrl,
    reachable,
    error,
    balance,
    reserveFloor,
    backgroundAllowed,
    toolCount: tools.length,
    tools,
    cacheEntries,
    cacheHits7d,
    totalCalls7d,
    cacheHitRatePct: totalCalls7d > 0 ? Math.round((cacheHits7d / totalCalls7d) * 100) : 0,
    estimatedCredits7d,
    recentLogs,
  }
}

// ---------------------------------------------------------------------------
// Opportunities CRUD
// ---------------------------------------------------------------------------

function mapOpportunity(r: Record<string, unknown>): VidiqOpportunity {
  return {
    id: String(r.id),
    opportunityKey: String(r.opportunity_key),
    recommendedTemplate: r.recommended_template as VidiqOpportunity['recommendedTemplate'],
    ticker: String(r.ticker),
    tickerB: r.ticker_b ? String(r.ticker_b) : null,
    tickersExtra: Array.isArray(r.tickers_extra) ? (r.tickers_extra as string[]) : [],
    companyName: String(r.company_name ?? ''),
    topicTitle: String(r.topic_title ?? ''),
    angleSummary: String(r.angle_summary ?? ''),
    targetKeywords: Array.isArray(r.target_keywords) ? (r.target_keywords as string[]) : [],
    viralScore: Number(r.viral_score ?? 0),
    scoreBreakdown: (r.score_breakdown ?? {}) as VidiqOpportunity['scoreBreakdown'],
    searchVolume: r.search_volume === null || r.search_volume === undefined ? null : Number(r.search_volume),
    competitionScore: r.competition_score === null || r.competition_score === undefined ? null : Number(r.competition_score),
    estimatedRpmUsd: r.estimated_rpm_usd === null || r.estimated_rpm_usd === undefined ? null : Number(r.estimated_rpm_usd),
    fundamentalContext: (r.fundamental_context ?? {}) as Record<string, unknown>,
    evidenceJson: (r.evidence_json ?? {}) as Record<string, unknown>,
    status: r.status as VidiqOpportunityStatus,
    agentAuftragId: r.agent_auftrag_id ? String(r.agent_auftrag_id) : null,
    scannedAt: String(r.scanned_at),
    updatedAt: String(r.updated_at),
  }
}

export async function listeVidiqOpportunities(statusFilter?: VidiqOpportunityStatus): Promise<VidiqOpportunity[]> {
  const owner = requireOwnerUserId()
  let q = admin()
    .from(T_OPP)
    .select('*')
    .eq('owner_user_id', owner)
    .order('viral_score', { ascending: false })
    .limit(100)
  if (statusFilter) q = q.eq('status', statusFilter)
  const { data, error } = await q
  if (error) {
    if (isSchemaMissingError(error)) return []
    throw new Error(`Opportunities laden: ${error.message}`)
  }
  return ((data ?? []) as Record<string, unknown>[]).map(mapOpportunity)
}

export async function holeVidiqOpportunity(id: string): Promise<VidiqOpportunity | null> {
  const owner = requireOwnerUserId()
  const { data, error } = await admin()
    .from(T_OPP)
    .select('*')
    .eq('owner_user_id', owner)
    .eq('id', id)
    .maybeSingle()
  if (error) {
    if (isSchemaMissingError(error)) return null
    throw new Error(`Opportunity laden: ${error.message}`)
  }
  return data ? mapOpportunity(data as Record<string, unknown>) : null
}

export async function upsertVidiqOpportunities(
  items: Omit<VidiqOpportunity, 'id' | 'status' | 'agentAuftragId' | 'scannedAt' | 'updatedAt'>[],
): Promise<number> {
  const uniqueItems = dedupliziereNachSchluessel(items, (i) => i.opportunityKey)
  if (!uniqueItems.length) return 0
  const owner = requireOwnerUserId()
  const now = new Date().toISOString()
  // Bestehende Status (queued/dismissed/produced) nicht überschreiben
  const { data: existing } = await admin()
    .from(T_OPP)
    .select('opportunity_key, status, agent_auftrag_id')
    .eq('owner_user_id', owner)
    .in(
      'opportunity_key',
      uniqueItems.map((i) => i.opportunityKey),
    )
  const existingMap = new Map<string, { status: string; agentAuftragId: string | null }>()
  for (const row of (existing ?? []) as Record<string, unknown>[]) {
    existingMap.set(String(row.opportunity_key), {
      status: String(row.status),
      agentAuftragId: row.agent_auftrag_id ? String(row.agent_auftrag_id) : null,
    })
  }

  const rows = uniqueItems.map((i) => {
    const prev = existingMap.get(i.opportunityKey)
    return {
      owner_user_id: owner,
      opportunity_key: i.opportunityKey,
      recommended_template: i.recommendedTemplate,
      ticker: i.ticker,
      ticker_b: i.tickerB,
      tickers_extra: i.tickersExtra,
      company_name: i.companyName,
      topic_title: i.topicTitle,
      angle_summary: i.angleSummary,
      target_keywords: i.targetKeywords,
      viral_score: i.viralScore,
      score_breakdown: i.scoreBreakdown,
      search_volume: i.searchVolume,
      competition_score: i.competitionScore,
      estimated_rpm_usd: i.estimatedRpmUsd,
      fundamental_context: i.fundamentalContext,
      evidence_json: i.evidenceJson,
      status: prev?.status ?? 'open',
      agent_auftrag_id: prev?.agentAuftragId ?? null,
      scanned_at: now,
      updated_at: now,
    }
  })

  const { error } = await admin().from(T_OPP).upsert(rows, { onConflict: 'owner_user_id,opportunity_key' })
  if (error) {
    if (isSchemaMissingError(error)) {
      console.warn('[vidiq-store] Tabelle youtube_vidiq_opportunities fehlt — Migration ausführen.')
      return 0
    }
    throw new Error(`Opportunities speichern: ${error.message}`)
  }
  return rows.length
}

export async function aktualisiereVidiqOpportunityStatus(
  id: string,
  status: VidiqOpportunityStatus,
  agentAuftragId?: string | null,
): Promise<VidiqOpportunity | null> {
  const owner = requireOwnerUserId()
  const patch: Record<string, unknown> = { status, updated_at: new Date().toISOString() }
  if (agentAuftragId !== undefined) patch.agent_auftrag_id = agentAuftragId
  const { data, error } = await admin()
    .from(T_OPP)
    .update(patch)
    .eq('owner_user_id', owner)
    .eq('id', id)
    .select('*')
    .maybeSingle()
  if (error) throw new Error(`Opportunity-Status ändern: ${error.message}`)
  return data ? mapOpportunity(data as Record<string, unknown>) : null
}

// ---------------------------------------------------------------------------
// Competitors, Outliers & Template Blueprints
// ---------------------------------------------------------------------------

function mapCompetitor(r: Record<string, unknown>): VidiqCompetitorChannel {
  return {
    channelId: String(r.channel_id),
    channelTitle: String(r.channel_title ?? ''),
    channelHandle: r.channel_handle ? String(r.channel_handle) : null,
    subscriberCount: r.subscriber_count === null || r.subscriber_count === undefined ? null : Number(r.subscriber_count),
    avgViews: r.avg_views === null || r.avg_views === undefined ? null : Number(r.avg_views),
    nicheTag: r.niche_tag ? String(r.niche_tag) : null,
    active: Boolean(r.active),
    lastScannedAt: r.last_scanned_at ? String(r.last_scanned_at) : null,
    metaJson: (r.meta_json ?? {}) as Record<string, unknown>,
    createdAt: String(r.created_at),
  }
}

export async function listeVidiqCompetitors(): Promise<VidiqCompetitorChannel[]> {
  const owner = requireOwnerUserId()
  const { data, error } = await admin()
    .from(T_COMP)
    .select('*')
    .eq('owner_user_id', owner)
    .order('subscriber_count', { ascending: false, nullsFirst: false })
  if (error) {
    if (isSchemaMissingError(error)) return []
    throw new Error(`Konkurrenten laden: ${error.message}`)
  }
  return ((data ?? []) as Record<string, unknown>[]).map(mapCompetitor)
}

export async function upsertVidiqCompetitors(channels: VidiqCompetitorChannel[]): Promise<number> {
  const uniqueChannels = dedupliziereNachSchluessel(channels, (c) => c.channelId)
  if (!uniqueChannels.length) return 0
  const owner = requireOwnerUserId()
  const rows = uniqueChannels.map((c) => ({
    owner_user_id: owner,
    channel_id: c.channelId,
    channel_title: c.channelTitle,
    channel_handle: c.channelHandle,
    subscriber_count: c.subscriberCount ? Math.round(c.subscriberCount) : null,
    avg_views: c.avgViews ? Math.round(c.avgViews) : null,
    niche_tag: c.nicheTag,
    active: c.active,
    last_scanned_at: c.lastScannedAt,
    meta_json: c.metaJson,
  }))
  const { error } = await admin().from(T_COMP).upsert(rows, { onConflict: 'owner_user_id,channel_id' })
  if (error) {
    if (isSchemaMissingError(error)) return 0
    throw new Error(`Konkurrenten speichern: ${error.message}`)
  }
  return rows.length
}

export async function setzeVidiqCompetitorAktiv(channelId: string, active: boolean): Promise<void> {
  const owner = requireOwnerUserId()
  const { error } = await admin()
    .from(T_COMP)
    .update({ active })
    .eq('owner_user_id', owner)
    .eq('channel_id', channelId)
  if (error) throw new Error(`Konkurrent aktualisieren: ${error.message}`)
}

function mapOutlier(r: Record<string, unknown>): VidiqOutlierVideo {
  return {
    videoId: String(r.video_id),
    channelId: r.channel_id ? String(r.channel_id) : null,
    channelTitle: String(r.channel_title ?? ''),
    title: String(r.title ?? ''),
    thumbnailUrl: r.thumbnail_url ? String(r.thumbnail_url) : null,
    publishedAt: r.published_at ? String(r.published_at) : null,
    views: Number(r.views ?? 0),
    channelAvgViews: r.channel_avg_views === null || r.channel_avg_views === undefined ? null : Number(r.channel_avg_views),
    outlierMultiplier: r.outlier_multiplier === null || r.outlier_multiplier === undefined ? null : Number(r.outlier_multiplier),
    detectedTickers: Array.isArray(r.detected_tickers) ? (r.detected_tickers as string[]) : [],
    formatCluster: (r.format_cluster ?? 'other') as VidiqOutlierVideo['formatCluster'],
    matchesExistingTemplate: r.matches_existing_template ? String(r.matches_existing_template) : null,
    transcriptSummary: r.transcript_summary ? String(r.transcript_summary) : null,
    commentPainPoints: Array.isArray(r.comment_pain_points) ? (r.comment_pain_points as string[]) : [],
    changeHistory: Array.isArray(r.change_history) ? (r.change_history as Record<string, unknown>[]) : [],
    rawJson: (r.raw_json ?? {}) as Record<string, unknown>,
    firstSeenAt: String(r.first_seen_at),
    updatedAt: String(r.updated_at),
  }
}

export async function listeVidiqOutliers(limit = 60): Promise<VidiqOutlierVideo[]> {
  const owner = requireOwnerUserId()
  const { data, error } = await admin()
    .from(T_OUTLIER)
    .select('*')
    .eq('owner_user_id', owner)
    .order('outlier_multiplier', { ascending: false, nullsFirst: false })
    .order('views', { ascending: false })
    .limit(limit)
  if (error) {
    if (isSchemaMissingError(error)) return []
    throw new Error(`Outliers laden: ${error.message}`)
  }
  return ((data ?? []) as Record<string, unknown>[]).map(mapOutlier)
}

export async function upsertVidiqOutliers(outliers: VidiqOutlierVideo[]): Promise<number> {
  const uniqueOutliers = dedupliziereVidiqOutliers(outliers)
  if (!uniqueOutliers.length) return 0
  const owner = requireOwnerUserId()
  const now = new Date().toISOString()
  const rows = uniqueOutliers.map((o) => ({
    owner_user_id: owner,
    video_id: o.videoId,
    channel_id: o.channelId,
    channel_title: o.channelTitle,
    title: o.title,
    thumbnail_url: o.thumbnailUrl,
    published_at: o.publishedAt,
    views: Math.round(o.views),
    channel_avg_views: o.channelAvgViews ? Math.round(o.channelAvgViews) : null,
    outlier_multiplier: o.outlierMultiplier,
    detected_tickers: o.detectedTickers,
    format_cluster: o.formatCluster,
    matches_existing_template: o.matchesExistingTemplate,
    raw_json: o.rawJson,
    updated_at: now,
  }))
  const { error } = await admin().from(T_OUTLIER).upsert(rows, { onConflict: 'owner_user_id,video_id' })
  if (error) {
    if (isSchemaMissingError(error)) return 0
    throw new Error(`Outliers speichern: ${error.message}`)
  }
  return rows.length
}

export async function aktualisiereVidiqOutlierDeepDive(
  videoId: string,
  patch: { transcriptSummary?: string | null; commentPainPoints?: string[]; changeHistory?: Record<string, unknown>[] },
): Promise<void> {
  const owner = requireOwnerUserId()
  const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (patch.transcriptSummary !== undefined) dbPatch.transcript_summary = patch.transcriptSummary
  if (patch.commentPainPoints !== undefined) dbPatch.comment_pain_points = patch.commentPainPoints
  if (patch.changeHistory !== undefined) dbPatch.change_history = patch.changeHistory
  const { error } = await admin()
    .from(T_OUTLIER)
    .update(dbPatch)
    .eq('owner_user_id', owner)
    .eq('video_id', videoId)
  if (error) throw new Error(`Outlier Deep-Dive speichern: ${error.message}`)
}

function mapBlueprint(r: Record<string, unknown>): VidiqTemplateBlueprint {
  return {
    id: String(r.id),
    blueprintKey: String(r.blueprint_key),
    name: String(r.name),
    hookPattern: String(r.hook_pattern ?? ''),
    targetLengthMinutes: Number(r.target_length_minutes ?? 12),
    evidenceCount: Number(r.evidence_count ?? 0),
    avgOutlierMultiplier: Number(r.avg_outlier_multiplier ?? 1),
    estimatedRpmUsd: Number(r.estimated_rpm_usd ?? 12),
    exampleVideoIds: Array.isArray(r.example_video_ids) ? (r.example_video_ids as string[]) : [],
    dataRequirements: Array.isArray(r.data_requirements) ? (r.data_requirements as string[]) : [],
    chapterOutline: Array.isArray(r.chapter_outline) ? (r.chapter_outline as string[]) : [],
    remotionVisualIdeas: Array.isArray(r.remotion_visual_ideas) ? (r.remotion_visual_ideas as string[]) : [],
    status: r.status as VidiqBlueprintStatus,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }
}

export async function listeVidiqTemplateBlueprints(): Promise<VidiqTemplateBlueprint[]> {
  const owner = requireOwnerUserId()
  const { data, error } = await admin()
    .from(T_BLUEPRINT)
    .select('*')
    .eq('owner_user_id', owner)
    .order('avg_outlier_multiplier', { ascending: false })
  if (error) {
    if (isSchemaMissingError(error)) return []
    throw new Error(`Blueprints laden: ${error.message}`)
  }
  return ((data ?? []) as Record<string, unknown>[]).map(mapBlueprint)
}

export async function upsertVidiqTemplateBlueprints(
  items: Omit<VidiqTemplateBlueprint, 'id' | 'status' | 'createdAt' | 'updatedAt'>[],
): Promise<number> {
  const uniqueItems = dedupliziereNachSchluessel(items, (i) => i.blueprintKey)
  if (!uniqueItems.length) return 0
  const owner = requireOwnerUserId()
  const now = new Date().toISOString()
  const { data: existing } = await admin()
    .from(T_BLUEPRINT)
    .select('blueprint_key, status')
    .eq('owner_user_id', owner)
  const statusMap = new Map<string, string>()
  for (const row of (existing ?? []) as Record<string, unknown>[]) {
    statusMap.set(String(row.blueprint_key), String(row.status))
  }
  const rows = uniqueItems.map((i) => ({
    owner_user_id: owner,
    blueprint_key: i.blueprintKey,
    name: i.name,
    hook_pattern: i.hookPattern,
    target_length_minutes: i.targetLengthMinutes,
    evidence_count: i.evidenceCount,
    avg_outlier_multiplier: i.avgOutlierMultiplier,
    estimated_rpm_usd: i.estimatedRpmUsd,
    example_video_ids: i.exampleVideoIds,
    data_requirements: i.dataRequirements,
    chapter_outline: i.chapterOutline,
    remotion_visual_ideas: i.remotionVisualIdeas,
    status: statusMap.get(i.blueprintKey) ?? 'idea',
    updated_at: now,
  }))
  const { error } = await admin().from(T_BLUEPRINT).upsert(rows, { onConflict: 'owner_user_id,blueprint_key' })
  if (error) {
    if (isSchemaMissingError(error)) return 0
    throw new Error(`Blueprints speichern: ${error.message}`)
  }
  return rows.length
}

export async function aktualisiereVidiqBlueprintStatus(id: string, status: VidiqBlueprintStatus): Promise<void> {
  const owner = requireOwnerUserId()
  const { error } = await admin()
    .from(T_BLUEPRINT)
    .update({ status, updated_at: new Date().toISOString() })
    .eq('owner_user_id', owner)
    .eq('id', id)
  if (error) throw new Error(`Blueprint-Status aktualisieren: ${error.message}`)
}

// ---------------------------------------------------------------------------
// Packaging Runs
// ---------------------------------------------------------------------------

export async function speichereVidiqPackagingRun(
  res: VidiqPackagingResult,
  meta?: { agentAuftragId?: string | null; youtubeVideoId?: string | null },
): Promise<string | null> {
  try {
    const owner = requireOwnerUserId()
    const { data, error } = await admin()
      .from(T_PACKAGING)
      .insert({
        owner_user_id: owner,
        context_type: res.contextType,
        ticker: res.ticker,
        ticker_b: res.tickerB,
        agent_auftrag_id: meta?.agentAuftragId ?? null,
        youtube_video_id: meta?.youtubeVideoId ?? null,
        primary_keyword: res.primaryKeyword,
        keywords_json: res.keywords,
        title_candidates: res.titleCandidates,
        selected_title: res.selectedTitle,
        optimized_tags: res.optimizedTags,
        seo_description_lead: res.seoDescriptionLead,
        thumbnail_benchmarks: res.thumbnailBenchmarks,
        thumbnail_score: res.thumbnailScore,
        generated_thumbnail_url: res.generatedThumbnailUrl,
        comment_pain_points: res.commentPainPoints,
      })
      .select('id')
      .single()
    if (error) {
      if (!isSchemaMissingError(error)) console.warn('[vidiq-store] Packaging-Run speichern:', error.message)
      return null
    }
    return data?.id ? String(data.id) : null
  } catch {
    return null
  }
}

export async function listeVidiqPackagingRuns(limit = 30): Promise<Record<string, unknown>[]> {
  const owner = requireOwnerUserId()
  const { data, error } = await admin()
    .from(T_PACKAGING)
    .select('*')
    .eq('owner_user_id', owner)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) {
    if (isSchemaMissingError(error)) return []
    throw new Error(`Packaging-Runs laden: ${error.message}`)
  }
  return (data ?? []) as Record<string, unknown>[]
}
