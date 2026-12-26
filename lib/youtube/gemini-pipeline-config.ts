/**
 * Zentrale Gemini-API-Modellkonfiguration & Token-Usage-Telemetrie für alle Video-Produktionspipelines.
 *
 * Kostenoptimiert ohne Qualitätsverlust (austauschbar via Env `MODEL_FAST` / `MODEL_DEEP`):
 *   MODEL_FAST=gemini-3.8-flash        (Aktuelles Flash-Default, Flex-fähig, 90% Implicit Caching
 *                                       — ideal für Forensik, Extraktion, Briefing, Critic,
 *                                       Vision-QA, Übersetzungen & chirurgische Nachkorrekturen)
 *   MODEL_DEEP=gemini-4-carbon         (Flagship Gemini 4 Carbon: $4.00/$20.00 Std., $2.00/$10.00 Flex,
 *                                       Flex-fähig, 95% Implicit Caching — stärkstes Reasoning &
 *                                       Faktentreue für Haupt-Skripte, Fallback: Neon -> Argon -> 3.1 Pro)
 *
 * Bewusst ohne `server-only`, damit CLI-Skripte, Agent-Worker, Cloud-Runner und Tests sie direkt nutzen können.
 */

export const DEFAULT_MODEL_FAST = 'gemini-3.8-flash'
export const DEFAULT_MODEL_DEEP = 'gemini-4-carbon'

export type GeminiModellRolle = 'fast' | 'deep'
export type GeminiThinkingStufe = 'minimal' | 'low' | 'medium' | 'high'
export type GeminiServiceTier = 'flex' | 'standard'

export type GeminiUsageMetadataLike = {
  promptTokenCount?: number
  candidatesTokenCount?: number
  thoughtsTokenCount?: number
  cachedContentTokenCount?: number
  totalTokenCount?: number
}

export type GeminiUsageEintrag = {
  schritt: string
  modell: string
  rolle: GeminiModellRolle
  inputTokens: number
  cachedInputTokens: number
  outputTokens: number
  thoughtsTokens: number
  totalTokens: number
  serviceTier?: GeminiServiceTier
  zeitpunkt: string
}

export type GeminiUsageSchrittSumme = {
  schritt: string
  modell: string
  rolle: GeminiModellRolle
  aufrufe: number
  inputTokens: number
  cachedInputTokens: number
  outputTokens: number
  thoughtsTokens: number
  totalTokens: number
}

export type GeminiUsageModellSumme = {
  modell: string
  aufrufe: number
  inputTokens: number
  cachedInputTokens: number
  outputTokens: number
  thoughtsTokens: number
  totalTokens: number
}

export type GeminiPipelineUsageReport = {
  eintraege: GeminiUsageEintrag[]
  gesamtInputTokens: number
  gesamtCachedInputTokens: number
  gesamtOutputTokens: number
  gesamtThoughtsTokens: number
  gesamtTokens: number
  proSchritt: GeminiUsageSchrittSumme[]
  proModell: GeminiUsageModellSumme[]
}

function splitEnvList(key: string | undefined): string[] {
  if (!key) return []
  return (process.env[key] ?? '')
    .split(/[,;\s]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Zentrale Laufzeit-Modellkonfiguration (Env `MODEL_FAST` / `MODEL_DEEP` mit sicheren Defaults). */
export function lesePipelineModelConfig(): { modelFast: string; modelDeep: string } {
  const modelFast = (process.env.MODEL_FAST ?? '').trim() || DEFAULT_MODEL_FAST
  const modelDeep = (process.env.MODEL_DEEP ?? '').trim() || DEFAULT_MODEL_DEEP
  return { modelFast, modelDeep }
}

/**
 * Zentrale Flex-Tier-Steuerung: Flex spart ~50%, darf aber bei Überlastung nicht ewig hängen.
 * - `GEMINI_DISABLE_FLEX=1` schaltet Flex komplett ab.
 * - `GEMINI_FLEX_TIMEOUT_MS` begrenzt den Flex-Versuch (15–150 s, Standard 95 s), damit Flex bei
 *   längeren Prompts (z. B. Gemini 4 Carbon 7-Kapitel-Skripte) wirklich durchkommt statt vorzeitig
 *   auf den 100%-Standardtarif zurückzufallen.
 */
export function leseGeminiFlexConfig(): { flexDeaktiviert: boolean; flexTimeoutMs: number } {
  const rawDisable = (process.env.GEMINI_DISABLE_FLEX ?? '').trim().toLowerCase()
  const flexDeaktiviert = rawDisable === '1' || rawDisable === 'true'
  const rawMs = Number(process.env.GEMINI_FLEX_TIMEOUT_MS ?? '')
  const flexTimeoutMs = Number.isFinite(rawMs) && rawMs > 0 ? Math.min(150_000, Math.max(15_000, Math.round(rawMs))) : 95_000
  return { flexDeaktiviert, flexTimeoutMs }
}

/**
 * Erzeugt die modellkompatible `thinkingConfig`:
 * - Gemini 2.5 nutzt `thinkingBudget` (lehnt `thinkingLevel` mit HTTP 400 ab und denkt sonst unbegrenzt!).
 * - Gemini 3.x / 4.x / Helium nutzen `thinkingLevel` (Full 3.7+ / Pro / Neon / Carbon ohne `minimal`).
 */
export function baueGeminiThinkingConfig(model: string, level: GeminiThinkingStufe): Record<string, unknown> {
  const m = model.toLowerCase().replace(/^models\//, '')
  if (/gemini-2\.5/.test(m)) {
    const budget =
      level === 'minimal' ? 0 : level === 'low' ? 1024 : level === 'medium' ? 2048 : 4096
    return { thinkingBudget: budget }
  }
  const fullNoMinimal =
    !m.includes('lite') &&
    !m.includes('image') &&
    (m === 'gemini-flash-latest' ||
      /pro|neon|carbon|argon|helium/.test(m) ||
      (() => {
        const match = m.match(/^gemini-(\d+)\.(\d+)-flash(?:-|$)/)
        if (!match) return false
        const major = Number(match[1])
        const minor = Number(match[2])
        return major > 3 || (major === 3 && minor >= 7)
      })())
  if (level === 'minimal' && fullNoMinimal) {
    return { thinkingLevel: 'low' }
  }
  return { thinkingLevel: level }
}

/**
 * Modelle, die `service_tier: 'flex'` unterstützen.
 * Laut Gemini API Doku unterstützen u. a. `gemini-4-carbon`, `gemini-4-argon`, `gemini-4-neon`,
 * `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite`, `gemini-3.1-pro-preview` und `gemini-2.5-*`
 * Flex-Inference (50% günstiger). Nur spezialisierte Endpunkte werden ausgeschlossen.
 */
export function modellUnterstuetztFlex(model: string): boolean {
  const m = model.toLowerCase().replace(/^models\//, '')
  if (/decision|image|tts|embedding|live/.test(m)) {
    return false
  }
  return true
}

/** Modellkette für schnelle, strukturierte Hilfsschritte (`MODEL_FAST=gemini-3.8-flash`). */
export function pipelineFastModelle(extraEnvKey?: string): string[] {
  const { modelFast } = lesePipelineModelConfig()
  return [...new Set([...splitEnvList(extraEnvKey), modelFast, 'gemini-helium', 'gemini-3.5-flash-lite', 'gemini-3-flash-preview'])]
}

/** Modellkette für komplexe Tiefenanalysen & Haupt-Skripte (`MODEL_DEEP=gemini-4-carbon`). */
export function pipelineDeepModelle(extraEnvKey?: string): string[] {
  const { modelDeep } = lesePipelineModelConfig()
  return [...new Set([...splitEnvList(extraEnvKey), modelDeep, 'gemini-4-neon', 'gemini-4-argon', 'gemini-3.1-pro-preview'])]
}

const usageLog: GeminiUsageEintrag[] = []

function safeInt(n: number | undefined | null): number {
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) return 0
  return Math.round(n)
}

/** Setzt den Token-Usage-Zähler vor einem neuen Pipeline-Lauf sauber zurück. */
export function resetGeminiPipelineUsage(): void {
  usageLog.length = 0
}

/** Erfasst einen einzelnen Gemini-API-Aufruf inkl. Input-, Cache-, Output- & Thinking-Tokens. */
export function erfasseGeminiPipelineUsage(input: {
  schritt: string
  modell: string
  rolle: GeminiModellRolle
  usageMetadata?: GeminiUsageMetadataLike | null
  inputTokens?: number
  cachedInputTokens?: number
  outputTokens?: number
  thoughtsTokens?: number
  totalTokens?: number
  serviceTier?: GeminiServiceTier
}): void {
  const meta = input.usageMetadata
  const inputTokens = safeInt(input.inputTokens ?? meta?.promptTokenCount)
  const cachedInputTokens = Math.min(
    inputTokens,
    safeInt(input.cachedInputTokens ?? meta?.cachedContentTokenCount),
  )
  const outputTokens = safeInt(input.outputTokens ?? meta?.candidatesTokenCount)
  const thoughtsTokens = safeInt(input.thoughtsTokens ?? meta?.thoughtsTokenCount)
  const rawTotal = safeInt(input.totalTokens ?? meta?.totalTokenCount)
  const totalTokens = rawTotal > 0 ? rawTotal : inputTokens + outputTokens + thoughtsTokens

  usageLog.push({
    schritt: input.schritt.trim() || 'Gemini-Aufruf',
    modell: input.modell.trim() || (input.rolle === 'deep' ? DEFAULT_MODEL_DEEP : DEFAULT_MODEL_FAST),
    rolle: input.rolle,
    inputTokens,
    cachedInputTokens,
    outputTokens,
    thoughtsTokens,
    totalTokens,
    ...(input.serviceTier ? { serviceTier: input.serviceTier } : {}),
    zeitpunkt: new Date().toISOString(),
  })
}

export function leseGeminiPipelineUsageReport(): GeminiPipelineUsageReport {
  const schrittMap = new Map<string, GeminiUsageSchrittSumme>()
  const modellMap = new Map<string, GeminiUsageModellSumme>()
  let gesamtInputTokens = 0
  let gesamtCachedInputTokens = 0
  let gesamtOutputTokens = 0
  let gesamtThoughtsTokens = 0
  let gesamtTokens = 0

  for (const e of usageLog) {
    gesamtInputTokens += e.inputTokens
    gesamtCachedInputTokens += e.cachedInputTokens
    gesamtOutputTokens += e.outputTokens
    gesamtThoughtsTokens += e.thoughtsTokens
    gesamtTokens += e.totalTokens

    const sKey = `${e.schritt}||${e.modell}||${e.rolle}`
    const curS = schrittMap.get(sKey) ?? {
      schritt: e.schritt,
      modell: e.modell,
      rolle: e.rolle,
      aufrufe: 0,
      inputTokens: 0,
      cachedInputTokens: 0,
      outputTokens: 0,
      thoughtsTokens: 0,
      totalTokens: 0,
    }
    curS.aufrufe += 1
    curS.inputTokens += e.inputTokens
    curS.cachedInputTokens += e.cachedInputTokens
    curS.outputTokens += e.outputTokens
    curS.thoughtsTokens += e.thoughtsTokens
    curS.totalTokens += e.totalTokens
    schrittMap.set(sKey, curS)

    const curM = modellMap.get(e.modell) ?? {
      modell: e.modell,
      aufrufe: 0,
      inputTokens: 0,
      cachedInputTokens: 0,
      outputTokens: 0,
      thoughtsTokens: 0,
      totalTokens: 0,
    }
    curM.aufrufe += 1
    curM.inputTokens += e.inputTokens
    curM.cachedInputTokens += e.cachedInputTokens
    curM.outputTokens += e.outputTokens
    curM.thoughtsTokens += e.thoughtsTokens
    curM.totalTokens += e.totalTokens
    modellMap.set(e.modell, curM)
  }

  return {
    eintraege: usageLog.slice(),
    gesamtInputTokens,
    gesamtCachedInputTokens,
    gesamtOutputTokens,
    gesamtThoughtsTokens,
    gesamtTokens,
    proSchritt: [...schrittMap.values()],
    proModell: [...modellMap.values()],
  }
}

function fmtTok(n: number): string {
  return n.toLocaleString('en-US')
}

function modellTarifUsd(modell: string, rolle: GeminiModellRolle): { inRate: number; outRate: number; cacheMult: number } {
  const low = modell.toLowerCase()
  if (low.includes('decision')) return { inRate: 0.1, outRate: 0, cacheMult: 0.1 }
  if (low.includes('carbon') || low.includes('argon')) return { inRate: 4.0, outRate: 20.0, cacheMult: 0.05 }
  if (low.includes('neon')) return { inRate: 3.0, outRate: 15.0, cacheMult: 0.05 }
  if (low.includes('3.1-pro') || low.includes('3-pro')) return { inRate: 2.0, outRate: 12.0, cacheMult: 0.1 }
  if (low.includes('2.5-pro')) return { inRate: 1.25, outRate: 10.0, cacheMult: 0.1 }
  if (low.includes('helium') || low.includes('3.5-flash')) return { inRate: 1.5, outRate: 7.5, cacheMult: 0.1 }
  if (low.includes('3.8-flash')) return { inRate: 0.75, outRate: 3.75, cacheMult: 0.1 }
  if (low.includes('3-flash')) return { inRate: 0.5, outRate: 3.0, cacheMult: 0.1 }
  if (low.includes('flash-lite')) return { inRate: 0.1, outRate: 0.4, cacheMult: 0.1 }
  if (low.includes('2.5-flash')) return { inRate: 0.3, outRate: 2.5, cacheMult: 0.1 }
  if (rolle === 'deep' || low.includes('pro')) return { inRate: 2.0, outRate: 12.0, cacheMult: 0.1 }
  return { inRate: 0.3, outRate: 2.5, cacheMult: 0.1 }
}

/**
 * Realistische EUR-Kostenschätzung (USD->EUR ~0.92) nach echten 2026-Google-Modelltarifen.
 * Berücksichtigt Input, Implicit-Cache-Read (-90% / -95%), Output, Thinking-Tokens und Flex (-50%).
 */
export function schaetzeGeminiKostenEur(report: GeminiPipelineUsageReport): number {
  const EUR_PER_USD = 0.92
  let usd = 0
  for (const e of report.eintraege) {
    const { inRate, outRate, cacheMult } = modellTarifUsd(e.modell, e.rolle)
    const cached = Math.min(e.inputTokens, e.cachedInputTokens ?? 0)
    const uncached = Math.max(0, e.inputTokens - cached)
    let callUsd =
      (uncached / 1_000_000) * inRate +
      (cached / 1_000_000) * inRate * cacheMult +
      ((e.outputTokens + e.thoughtsTokens) / 1_000_000) * outRate
    if (e.serviceTier === 'flex') {
      callUsd *= 0.5
    }
    usd += callUsd
  }
  return Math.round(usd * EUR_PER_USD * 1000) / 1000
}

export function formatiereGeminiUsageLog(report: GeminiPipelineUsageReport = leseGeminiPipelineUsageReport()): string {
  if (!report.eintraege.length) return ''
  const estEur = schaetzeGeminiKostenEur(report)
  const flexCalls = report.eintraege.filter((e) => e.serviceTier === 'flex').length
  const lines: string[] = [
    '',
    '================ GEMINI MODELL- & TOKEN-REPORT ================',
  ]
  for (const s of report.proSchritt) {
    const extraParts: string[] = []
    if (s.cachedInputTokens > 0) extraParts.push(`Cache: ${fmtTok(s.cachedInputTokens)}`)
    if (s.thoughtsTokens > 0) extraParts.push(`Think: ${fmtTok(s.thoughtsTokens)}`)
    const extra = extraParts.length ? ` | ${extraParts.join(' | ')}` : ''
    lines.push(
      `  [${s.rolle.toUpperCase()}] ${s.schritt.padEnd(32)} | ${s.modell.padEnd(22)} | ${String(s.aufrufe).padStart(2)}x | In: ${fmtTok(s.inputTokens).padStart(8)} | Out: ${fmtTok(s.outputTokens).padStart(7)}${extra}`,
    )
  }
  lines.push('---------------------------------------------------------------')
  for (const m of report.proModell) {
    const extra = m.cachedInputTokens > 0 || m.thoughtsTokens > 0
      ? ` | Cache: ${fmtTok(m.cachedInputTokens)} | Think: ${fmtTok(m.thoughtsTokens)}`
      : ''
    lines.push(
      `  SUMME ${m.modell.padEnd(34)} | ${String(m.aufrufe).padStart(2)}x | In: ${fmtTok(m.inputTokens).padStart(8)} | Out: ${fmtTok(m.outputTokens).padStart(7)}${extra}`,
    )
  }
  lines.push(
    `  GESAMT (${report.eintraege.length} Aufrufe, ${flexCalls}x Flex): In ${fmtTok(report.gesamtInputTokens)} (Cache ${fmtTok(report.gesamtCachedInputTokens)}) | Out ${fmtTok(report.gesamtOutputTokens)} | Think ${fmtTok(report.gesamtThoughtsTokens)} | Total ${fmtTok(report.gesamtTokens)} Tokens`,
  )
  lines.push(`  Geschätzte API-Kosten: ~€${estEur.toFixed(2)} (exakte 2026-Tarife inkl. Cache & Flex)`)
  lines.push('===============================================================')
  return lines.join('\n')
}

export function druckeGeminiUsageLog(log: (msg: string) => void = (m) => process.stdout.write(`${m}\n`)): void {
  const txt = formatiereGeminiUsageLog()
  if (txt) log(txt)
}
