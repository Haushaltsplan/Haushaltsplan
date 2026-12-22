/**
 * Automatischer FreeKey → BilledKey Router mit Auto-Recovery-Cooldown für SEC-KPIs.
 *
 * Verhalten:
 *  - Nutzt immer zuerst `GEMINI_API_KEY_FREE` (0 €).
 *  - Wenn der FreeKey erschöpft ist (429 / Quota / RESOURCE_EXHAUSTED) → 30 Min. Cooldown
 *    (persistiert in RAM + Datei), und alle folgenden Calls laufen nahtlos über den Billed Key.
 *  - Bei kurzfristiger Überlast (503 / high demand / timeout) → 3 Min. Cooldown.
 *  - Nach Ablauf des Cooldowns wird automatisch wieder der FreeKey probiert;
 *    sobald er wieder antwortet, wird der Cooldown sofort gelöscht und es läuft wieder kostenlos.
 *  - Paid-Kette nutzt extrem günstige Flash-Lite-Modelle zuerst (~$0.10/1M in, ~$0.40/1M out).
 */

import 'server-only'

import { promises as fs } from 'fs'
import path from 'path'

import { dateiCachePfad } from '@/lib/datei-cache-pfad'
import {
  geminiPaidFlashModelKandidaten,
  istKiKontingentErschoepft,
  resolveCoachProviderFromMode,
  resolveGeminiFreeTierProvider,
  runCoachCompletion,
  type CoachTokenUsage,
} from '@/lib/ki-coach-backend'

const COOLDOWN_FILE = dateiCachePfad('sec-kpis-freekey-cooldown.json')
const COOLDOWN_QUOTA_MS = 30 * 60 * 1000
const COOLDOWN_TEMP_MS = 3 * 60 * 1000

export type FreeKeyCooldownState = {
  freeKeyGesperrtBisMs: number
  grund: string | null
  aktualisiertAm: string | null
}

let memoryState: FreeKeyCooldownState | null = null
let fileGeladen = false

async function ladeCooldownState(): Promise<FreeKeyCooldownState> {
  if (memoryState && fileGeladen) return memoryState
  fileGeladen = true
  try {
    const raw = await fs.readFile(COOLDOWN_FILE, 'utf8')
    const parsed = JSON.parse(raw) as Partial<FreeKeyCooldownState>
    memoryState = {
      freeKeyGesperrtBisMs:
        typeof parsed.freeKeyGesperrtBisMs === 'number' && Number.isFinite(parsed.freeKeyGesperrtBisMs)
          ? parsed.freeKeyGesperrtBisMs
          : 0,
      grund: typeof parsed.grund === 'string' ? parsed.grund : null,
      aktualisiertAm: typeof parsed.aktualisiertAm === 'string' ? parsed.aktualisiertAm : null,
    }
  } catch {
    memoryState = { freeKeyGesperrtBisMs: 0, grund: null, aktualisiertAm: null }
  }
  return memoryState
}

async function speichereCooldownState(next: FreeKeyCooldownState): Promise<void> {
  memoryState = next
  fileGeladen = true
  try {
    await fs.mkdir(path.dirname(COOLDOWN_FILE), { recursive: true })
    await fs.writeFile(COOLDOWN_FILE, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  } catch {
    // Serverless Read-Only FS — RAM-State reicht für den aktuellen Worker
  }
}

export async function getFreeKeyCooldownState(): Promise<FreeKeyCooldownState> {
  return ladeCooldownState()
}

export async function resetFreeKeyCooldownForTest(): Promise<void> {
  await speichereCooldownState({ freeKeyGesperrtBisMs: 0, grund: null, aktualisiertAm: null })
}

export function klassifiziereFreeKeyFehlerMs(hint: string | null | undefined, status?: number): {
  cooldownMs: number
  typ: 'quota' | 'temp'
} | null {
  const h = hint ?? ''
  if (
    status === 429 ||
    istKiKontingentErschoepft(h) ||
    /\b429\b|quota|resource_exhausted|rate.?limit|daily/i.test(h)
  ) {
    return { cooldownMs: COOLDOWN_QUOTA_MS, typ: 'quota' }
  }
  if (
    status === 503 ||
    status === 504 ||
    /\b503\b|\b504\b|high demand|overloaded|unavailable|timeout|timed out|abort/i.test(h)
  ) {
    return { cooldownMs: COOLDOWN_TEMP_MS, typ: 'temp' }
  }
  return null
}

/** Schätzt reale Gemini-Kosten in USD anhand der gemeldeten Token-Counts. */
export function schaetzeGeminiKostenUsd(
  model: string | null | undefined,
  usage: CoachTokenUsage | undefined,
): number {
  if (!usage) return 0
  const m = (model ?? '').toLowerCase()
  const istLite = m.includes('flash-lite')
  // Preise pro 1M Tokens (Input / Output+Thoughts)
  const inPerM = istLite ? 0.1 : 0.3
  const outPerM = istLite ? 0.4 : 2.5
  const inTok = Math.max(0, usage.inputTokens ?? 0)
  const outTok = Math.max(0, (usage.outputTokens ?? 0) + (usage.thoughtsTokens ?? 0))
  const usd = (inTok / 1_000_000) * inPerM + (outTok / 1_000_000) * outPerM
  return Math.round(usd * 1_000_000) / 1_000_000
}

/** Ohne schwaches `gemini-3.1-flash-lite` (lieferte teils halbleere 10-Q-JSONs). */
export function baueKpiFreeModelKette(preferSmartModel = false): string[] {
  return preferSmartModel
    ? ['gemini-3.8-flash', 'gemini-3.5-flash-lite']
    : ['gemini-3.5-flash-lite', 'gemini-3.8-flash']
}

export function baueKpiPaidModelKette(preferSmartModel = false): string[] {
  const candidates = preferSmartModel
    ? ['gemini-2.5-flash', 'gemini-2.5-flash-lite', ...geminiPaidFlashModelKandidaten()]
    : ['gemini-2.5-flash-lite', 'gemini-2.5-flash', ...geminiPaidFlashModelKandidaten()]
  const seen = new Set<string>()
  const out: string[] = []
  for (const c of candidates) {
    const k = c.trim()
    if (!k || seen.has(k)) continue
    seen.add(k)
    out.push(k)
  }
  return out
}

export type KpiRouterCallResult = {
  ok: boolean
  reply: string | null
  model: string | null
  abrechnung: 'free' | 'paid' | 'none'
  kostenUsd: number
  fehler: string | null
  usage?: CoachTokenUsage
}

/**
 * Führt einen strukturierten Gemini-JSON-Call aus:
 * FreeKey zuerst → bei Quota/503 sofortiger Fallback auf BilledKey mit Cooldown & Auto-Recovery.
 */
export async function runKpiGeminiJsonCall(opts: {
  system: string
  user: string
  schema: Record<string, unknown>
  allowPaidFallback?: boolean
  maxOutputTokens?: number
  preferSmartModel?: boolean
  nowMs?: number
}): Promise<KpiRouterCallResult> {
  const now = opts.nowMs ?? Date.now()
  const allowPaid = opts.allowPaidFallback !== false
  const freeProvider = resolveGeminiFreeTierProvider()
  const paidProvider = allowPaid ? resolveCoachProviderFromMode('gemini') : null

  if (!freeProvider && (!paidProvider || paidProvider.provider !== 'gemini')) {
    return {
      ok: false,
      reply: null,
      model: null,
      abrechnung: 'none',
      kostenUsd: 0,
      fehler: 'Kein Gemini-API-Key konfiguriert.',
    }
  }

  const state = await ladeCooldownState()
  const freeImCooldown = state.freeKeyGesperrtBisMs > now

  // 1) FreeKey versuchen, wenn konfiguriert und nicht im Cooldown
  let freeFehler: string | null = null
  if (freeProvider && !freeImCooldown) {
    const resFree = await runCoachCompletion(
      freeProvider.provider,
      freeProvider.apiKey,
      opts.system,
      [{ role: 'user', content: opts.user }],
      {
        temperature: 0.1,
        geminiModels: baueKpiFreeModelKette(Boolean(opts.preferSmartModel)),
        geminiForceFreeApiKey: true,
        jsonResponse: { schema: opts.schema },
        maxOutputTokens: opts.maxOutputTokens ?? 8192,
        thinkingMinimal: true,
        timeoutMs: 65_000,
        geminiTotalBudgetMs: 95_000,
      },
    )

    if (resFree.ok) {
      if (state.freeKeyGesperrtBisMs > 0) {
        console.info('[sec-kpis-ki] FreeKey wieder verfügbar — Cooldown zurückgesetzt.')
        await speichereCooldownState({ freeKeyGesperrtBisMs: 0, grund: null, aktualisiertAm: new Date(now).toISOString() })
      }
      return {
        ok: true,
        reply: resFree.reply,
        model: resFree.model ?? 'gemini-free-flash',
        abrechnung: 'free',
        kostenUsd: 0,
        fehler: null,
        usage: resFree.usage,
      }
    }

    freeFehler = resFree.hint
    const klass = klassifiziereFreeKeyFehlerMs(resFree.hint, resFree.status)
    if (klass) {
      const bis = now + klass.cooldownMs
      const min = Math.round(klass.cooldownMs / 60_000)
      console.warn(
        `[sec-kpis-ki] FreeKey ${klass.typ === 'quota' ? 'erschöpft' : 'überlastet'} — wechsle für ${min} Min. automatisch auf Billed Key.`,
      )
      await speichereCooldownState({
        freeKeyGesperrtBisMs: bis,
        grund: resFree.hint.slice(0, 180),
        aktualisiertAm: new Date(now).toISOString(),
      })
    }
  }

  // 2) Fallback / aktiver Cooldown → Billed Key (günstigste Flash-Lite-Kette)
  if (paidProvider && paidProvider.provider === 'gemini') {
    const resPaid = await runCoachCompletion(
      paidProvider.provider,
      paidProvider.apiKey,
      opts.system,
      [{ role: 'user', content: opts.user }],
      {
        temperature: 0.1,
        geminiModels: baueKpiPaidModelKette(Boolean(opts.preferSmartModel)),
        geminiForcePaidApiKey: true,
        jsonResponse: { schema: opts.schema },
        maxOutputTokens: opts.maxOutputTokens ?? 8192,
        // `gemini-2.5-flash-lite` lehnt `thinkingConfig` mit 400 ab → spart 2 unnötige Retries pro Call!
        thinkingMinimal: Boolean(opts.preferSmartModel),
        timeoutMs: 75_000,
        geminiTotalBudgetMs: 120_000,
      },
    )

    if (resPaid.ok) {
      const model = resPaid.model ?? 'gemini-2.5-flash-lite'
      return {
        ok: true,
        reply: resPaid.reply,
        model,
        abrechnung: 'paid',
        kostenUsd: schaetzeGeminiKostenUsd(model, resPaid.usage),
        fehler: null,
        usage: resPaid.usage,
      }
    }

    return {
      ok: false,
      reply: null,
      model: null,
      abrechnung: 'none',
      kostenUsd: 0,
      fehler: resPaid.hint || freeFehler || 'Gemini-Anfrage (Free & Paid) fehlgeschlagen.',
    }
  }

  return {
    ok: false,
    reply: null,
    model: null,
    abrechnung: 'none',
    kostenUsd: 0,
    fehler: freeFehler ?? 'FreeKey im Cooldown und kein Paid-Key Fallback erlaubt.',
  }
}
