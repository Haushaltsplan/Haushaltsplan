/**
 * Streamable-HTTP MCP JSON-RPC 2.0 Client für den offiziellen vidIQ MCP-Server (`https://mcp.vidiq.com/mcp`).
 * Ohne externe MCP-SDK-Dependency — nutzt natives `fetch` mit SSE- & JSON-Parsing, Session-Handshake,
 * Tool-Discovery-Cache, schema-adaptivem Argument-Mapping und begrenztem Async-Job-Polling.
 */
import 'server-only'

import type { VidiqToolDescriptor } from '@/lib/youtube/vidiq/vidiq-types'
import { extrahiereJsonAusMcpContent } from '@/lib/youtube/vidiq/vidiq-scoring'

const DEFAULT_VIDIQ_MCP_URL = 'https://mcp.vidiq.com/mcp'
const PROTOCOL_VERSION = '2025-03-26'
const TOOLS_CACHE_TTL_MS = 30 * 60_000
const DEFAULT_TIMEOUT_MS = 30_000
const MAX_JOB_POLLS = 6

type JsonRpcError = {
  code?: number
  message?: string
  data?: unknown
}

type JsonRpcResponse = {
  jsonrpc?: string
  id?: string | number | null
  result?: unknown
  error?: JsonRpcError
}

type SessionState = {
  sessionId: string | null
  initializedAt: number
  apiKeyFingerprint: string
  mcpUrl: string
}

let cachedSession: SessionState | null = null
let cachedTools: { tools: VidiqToolDescriptor[]; fetchedAt: number; key: string } | null = null
let rpcIdCounter = 1

export function getVidiqMcpUrl(): string {
  return process.env.VIDIQ_MCP_URL?.trim() || DEFAULT_VIDIQ_MCP_URL
}

function getVidiqApiKey(): string | null {
  const k = process.env.VIDIQ_API_KEY?.trim()
  return k || null
}

export function istVidiqKonfiguriert(): boolean {
  return Boolean(getVidiqApiKey())
}

function keyFingerprint(apiKey: string, url: string): string {
  return `${url}::${apiKey.slice(0, 6)}..${apiKey.slice(-4)}::${apiKey.length}`
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Parst sowohl direktes `application/json` als auch mehrzeilige `text/event-stream`-Antworten. */
function parseMcpHttpBody(contentType: string, rawText: string, expectedId: number | null): JsonRpcResponse | null {
  const trimmed = rawText.trim()
  if (!trimmed) return null

  const ct = contentType.toLowerCase()
  if (ct.includes('text/event-stream') || trimmed.startsWith('event:') || trimmed.startsWith('data:')) {
    const blocks = trimmed.split(/\r?\n\r?\n/)
    let lastParsed: JsonRpcResponse | null = null
    for (const block of blocks) {
      const dataLines = block
        .split(/\r?\n/)
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trim())
      if (!dataLines.length) continue
      const payload = dataLines.join('\n').trim()
      if (!payload || payload === '[DONE]') continue
      try {
        const parsed = JSON.parse(payload) as JsonRpcResponse
        lastParsed = parsed
        if (expectedId !== null && parsed.id === expectedId) {
          return parsed
        }
      } catch {
        /* ignore non-json SSE keepalive */
      }
    }
    return lastParsed
  }

  try {
    return JSON.parse(trimmed) as JsonRpcResponse
  } catch {
    return null
  }
}

async function sendJsonRpc(opts: {
  mcpUrl: string
  apiKey: string
  sessionId?: string | null
  method: string
  params?: Record<string, unknown>
  isNotification?: boolean
  timeoutMs?: number
}): Promise<{ response: JsonRpcResponse | null; sessionId: string | null; status: number }> {
  const id = opts.isNotification ? null : rpcIdCounter++
  const body: Record<string, unknown> = {
    jsonrpc: '2.0',
    method: opts.method,
  }
  if (id !== null) body.id = id
  if (opts.params !== undefined) body.params = opts.params

  const headers: Record<string, string> = {
    Authorization: `Bearer ${opts.apiKey}`,
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  }
  if (opts.sessionId) {
    headers['Mcp-Session-Id'] = opts.sessionId
  }

  const res = await fetch(opts.mcpUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    cache: 'no-store',
  })

  const newSessionId = res.headers.get('mcp-session-id') ?? opts.sessionId ?? null
  const contentType = res.headers.get('content-type') ?? ''
  const rawText = await res.text()

  if (!res.ok) {
    const errSnippet = rawText.slice(0, 320).replace(/\s+/g, ' ').trim()
    const err = new Error(`vidIQ MCP HTTP ${res.status} (${opts.method}): ${errSnippet || res.statusText}`)
    ;(err as Error & { httpStatus?: number }).httpStatus = res.status
    throw err
  }

  if (opts.isNotification) {
    return { response: null, sessionId: newSessionId, status: res.status }
  }

  const parsed = parseMcpHttpBody(contentType, rawText, id)
  return { response: parsed, sessionId: newSessionId, status: res.status }
}

async function ensureSession(forceReset = false): Promise<SessionState> {
  const apiKey = getVidiqApiKey()
  if (!apiKey) {
    throw new Error('VIDIQ_API_KEY fehlt. Bitte in .env.local bzw. Vercel Environment Variables setzen.')
  }
  const mcpUrl = getVidiqMcpUrl()
  const fp = keyFingerprint(apiKey, mcpUrl)

  if (
    !forceReset &&
    cachedSession &&
    cachedSession.apiKeyFingerprint === fp &&
    cachedSession.mcpUrl === mcpUrl &&
    Date.now() - cachedSession.initializedAt < 25 * 60_000
  ) {
    return cachedSession
  }

  const initRes = await sendJsonRpc({
    mcpUrl,
    apiKey,
    method: 'initialize',
    params: {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: {
        name: 'mein-haushalt-youtube-growth',
        version: '1.0.0',
      },
    },
    timeoutMs: 20_000,
  })

  if (initRes.response?.error) {
    throw new Error(
      `vidIQ MCP initialize Fehler: ${initRes.response.error.message ?? JSON.stringify(initRes.response.error)}`,
    )
  }

  const session: SessionState = {
    sessionId: initRes.sessionId,
    initializedAt: Date.now(),
    apiKeyFingerprint: fp,
    mcpUrl,
  }
  cachedSession = session

  // Best-effort notification (manche Stateless-HTTP-Server ignorieren oder liefern 202/204)
  try {
    await sendJsonRpc({
      mcpUrl,
      apiKey,
      sessionId: session.sessionId,
      method: 'notifications/initialized',
      isNotification: true,
      timeoutMs: 10_000,
    })
  } catch {
    /* ignore */
  }

  return session
}

async function rpcMitRetry(method: string, params?: Record<string, unknown>, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<unknown> {
  const apiKey = getVidiqApiKey()
  if (!apiKey) {
    throw new Error('VIDIQ_API_KEY fehlt.')
  }

  let didReinit = false
  let rateRetries = 0

  for (;;) {
    try {
      const session = await ensureSession(false)
      const { response } = await sendJsonRpc({
        mcpUrl: session.mcpUrl,
        apiKey,
        sessionId: session.sessionId,
        method,
        params,
        timeoutMs,
      })

      if (!response) return null
      if (response.error) {
        const msg = response.error.message ?? JSON.stringify(response.error)
        if (!didReinit && /session|not initialized|expired|invalid session/i.test(msg)) {
          didReinit = true
          cachedSession = null
          await ensureSession(true)
          continue
        }
        throw new Error(`vidIQ MCP Fehler (${method}): ${msg}`)
      }
      return response.result
    } catch (e) {
      const status = (e as Error & { httpStatus?: number }).httpStatus
      const msg = e instanceof Error ? e.message : String(e)
      if (!didReinit && (status === 404 || /session|not initialized/i.test(msg))) {
        didReinit = true
        cachedSession = null
        await ensureSession(true)
        continue
      }
      if ((status === 429 || status === 503 || status === 502) && rateRetries < 2) {
        rateRetries++
        await sleep(rateRetries * 1500)
        continue
      }
      throw e
    }
  }
}

export async function listVidiqTools(forceRefresh = false): Promise<VidiqToolDescriptor[]> {
  const apiKey = getVidiqApiKey()
  if (!apiKey) return []
  const cacheKey = keyFingerprint(apiKey, getVidiqMcpUrl())

  if (!forceRefresh && cachedTools && cachedTools.key === cacheKey && Date.now() - cachedTools.fetchedAt < TOOLS_CACHE_TTL_MS) {
    return cachedTools.tools
  }

  const tools: VidiqToolDescriptor[] = []
  let cursor: string | undefined
  for (let page = 0; page < 5; page++) {
    const res = (await rpcMitRetry('tools/list', cursor ? { cursor } : {}, 20_000)) as {
      tools?: Array<{ name?: string; description?: string; inputSchema?: Record<string, unknown> }>
      nextCursor?: string
    } | null
    if (!res?.tools?.length) break
    for (const t of res.tools) {
      if (!t.name) continue
      tools.push({
        name: t.name,
        description: t.description ?? '',
        inputSchema: t.inputSchema ?? {},
      })
    }
    if (!res.nextCursor) break
    cursor = res.nextCursor
  }

  cachedTools = { tools, fetchedAt: Date.now(), key: cacheKey }
  return tools
}

// ---------------------------------------------------------------------------
// Schema-adaptives Argument-Mapping
// ---------------------------------------------------------------------------

const ALIAS_GROUPS: string[][] = [
  ['query', 'keyword', 'keywords', 'term', 'topic', 'search_query', 'searchQuery', 'q'],
  ['video_id', 'videoId', 'id'],
  ['channel_id', 'channelId'],
  ['title', 'video_title', 'videoTitle'],
  ['thumbnail_url', 'thumbnailUrl', 'image_url', 'imageUrl', 'url'],
  ['limit', 'max_results', 'maxResults', 'count', 'top_k'],
  ['country', 'region', 'region_code', 'regionCode'],
  ['language', 'lang'],
  ['description', 'video_description'],
  ['tags', 'keywords_list'],
  ['mcpJobId', 'job_id', 'jobId', 'id'],
  ['prompt', 'idea', 'brief', 'instructions'],
  ['period', 'timeframe', 'window', 'time_range', 'days'],
]

export function adaptiereArgumenteAnSchema(
  args: Record<string, unknown>,
  inputSchema?: Record<string, unknown>,
): Record<string, unknown> {
  const props =
    inputSchema && typeof inputSchema.properties === 'object' && inputSchema.properties !== null
      ? (inputSchema.properties as Record<string, unknown>)
      : null
  if (!props || Object.keys(props).length === 0) return { ...args }

  const out: Record<string, unknown> = {}
  const propKeys = new Set(Object.keys(props))

  for (const [k, v] of Object.entries(args)) {
    if (v === undefined) continue
    if (propKeys.has(k)) {
      const propSchema = props[k] as { type?: string } | undefined
      if (propSchema?.type === 'array' && typeof v === 'string') {
        out[k] = [v]
      } else if (propSchema?.type === 'string' && Array.isArray(v)) {
        out[k] = v.join(', ')
      } else {
        out[k] = v
      }
      continue
    }

    // Alias-Gruppe suchen
    let mapped = false
    for (const group of ALIAS_GROUPS) {
      if (!group.includes(k)) continue
      for (const candidate of group) {
        if (propKeys.has(candidate) && out[candidate] === undefined) {
          const propSchema = props[candidate] as { type?: string } | undefined
          if (propSchema?.type === 'array' && typeof v === 'string') {
            out[candidate] = [v]
          } else if (propSchema?.type === 'string' && Array.isArray(v)) {
            out[candidate] = v.join(', ')
          } else {
            out[candidate] = v
          }
          mapped = true
          break
        }
      }
      if (mapped) break
    }
  }

  return out
}

function erkennePendingJobId(raw: unknown): string | null {
  const data = extrahiereJsonAusMcpContent(raw)
  const rawRec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null
  const widget =
    rawRec?._meta && typeof rawRec._meta === 'object'
      ? ((rawRec._meta as Record<string, unknown>).widgetData as Record<string, unknown> | undefined)
      : undefined
  const r =
    data && typeof data === 'object' && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : widget ?? null
  if (!r && !widget) return null
  const jobId =
    (typeof r?.mcpJobId === 'string' && r.mcpJobId) ||
    (typeof widget?.mcpJobId === 'string' && widget.mcpJobId) ||
    (typeof r?.job_id === 'string' && r.job_id) ||
    (typeof r?.jobId === 'string' && r.jobId) ||
    null
  if (!jobId) return null
  const status = String(r?.status ?? widget?.status ?? r?.state ?? '').toLowerCase()
  if (/pending|queued|processing|running|in_progress|inprogress/.test(status) || (!r?.result && !r?.data && status !== 'completed' && status !== 'done' && status !== 'failed')) {
    return jobId
  }
  return null
}

/**
 * Ruft ein einzelnes vidIQ-MCP-Tool direkt auf (mit Tool-Schema-Anpassung und optionalem Job-Polling).
 */
export async function callVidiqToolRaw(
  toolName: string,
  args: Record<string, unknown> = {},
  opts?: { timeoutMs?: number; pollAsync?: boolean },
): Promise<unknown> {
  const tools = await listVidiqTools(false).catch(() => [])
  const descriptor = tools.find((t) => t.name === toolName)
  if (tools.length > 0 && !descriptor) {
    throw new Error(`vidIQ-Tool "${toolName}" ist in deinem MCP-Konto nicht verfügbar.`)
  }

  const adaptedArgs = adaptiereArgumenteAnSchema(args, descriptor?.inputSchema)
  const rawResult = await rpcMitRetry(
    'tools/call',
    {
      name: toolName,
      arguments: adaptedArgs,
    },
    opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  )

  // Manche Tools liefern `isError: true` in result
  if (rawResult && typeof rawResult === 'object' && (rawResult as { isError?: boolean }).isError) {
    const data = extrahiereJsonAusMcpContent(rawResult)
    const msg =
      typeof data === 'object' && data !== null && 'text' in data
        ? String((data as { text: unknown }).text)
        : JSON.stringify(data).slice(0, 300)
    throw new Error(`vidIQ-Tool ${toolName} meldet Fehler: ${msg}`)
  }

  // Optionales Async-Job-Polling
  if (opts?.pollAsync !== false && toolName !== 'vidiq_job_poll') {
    const jobId = erkennePendingJobId(rawResult)
    const hasPollTool = tools.length === 0 || tools.some((t) => t.name === 'vidiq_job_poll')
    if (jobId && hasPollTool) {
      let current = rawResult
      for (let attempt = 1; attempt <= MAX_JOB_POLLS; attempt++) {
        await sleep(Math.min(5000, attempt * 1500))
        try {
          const pollDescriptor = tools.find((t) => t.name === 'vidiq_job_poll')
          const pollArgs = adaptiereArgumenteAnSchema({ mcpJobId: jobId, job_id: jobId }, pollDescriptor?.inputSchema)
          const pollRes = await rpcMitRetry(
            'tools/call',
            { name: 'vidiq_job_poll', arguments: pollArgs },
            20_000,
          )
          current = pollRes
          const pollData = extrahiereJsonAusMcpContent(pollRes) as Record<string, unknown> | null
          const status = String(pollData?.status ?? pollData?.state ?? '').toLowerCase()
          if (/complete|done|success|finish/.test(status) || (pollData && !/pending|queued|processing|running|in_progress|inprogress/.test(status))) {
            return pollRes
          }
          if (/fail|error|cancel/.test(status)) {
            throw new Error(`vidIQ Async-Job ${jobId} fehlgeschlagen: ${JSON.stringify(pollData).slice(0, 260)}`)
          }
        } catch (err) {
          if (attempt === MAX_JOB_POLLS) throw err
        }
      }
      return current
    }
  }

  return rawResult
}

/** Setzt die laufende MCP-Session und den Tool-Cache zurück (z. B. für Live-Reconnect-Test). */
export function resetVidiqMcpSession(): void {
  cachedSession = null
  cachedTools = null
}
