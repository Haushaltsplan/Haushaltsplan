/**
 * Zentrale Gemini-API-Modellkonfiguration & Token-Usage-Telemetrie für alle Video-Produktionspipelines.
 *
 * Austauschbar an einer einzigen Stelle oder über Umgebungsvariablen:
 *   MODEL_FAST=gemini-helium     (schnelle, strukturierte Hilfsschritte: TTS-Aufbereitung, JSON,
 *                                 Thumbnails, SEO-Titel, Bewertung, Critic, Forensik, Vision-QA)
 *   MODEL_DEEP=gemini-4-carbon   (komplexe Kernaufgaben: Tiefenanalyse / Investment-Konflikt &
 *                                 Haupt-Skripte mit 1.550–1.750-Wörter-Budget & „So What?“-Prinzip)
 *
 * Bewusst ohne `server-only`, damit CLI-Skripte, Agent-Worker, Cloud-Runner und Tests sie direkt nutzen können.
 */

export const DEFAULT_MODEL_FAST = 'gemini-helium'
export const DEFAULT_MODEL_DEEP = 'gemini-4-carbon'

export type GeminiModellRolle = 'fast' | 'deep'

export type GeminiUsageMetadataLike = {
  promptTokenCount?: number
  candidatesTokenCount?: number
  thoughtsTokenCount?: number
  totalTokenCount?: number
}

export type GeminiUsageEintrag = {
  schritt: string
  modell: string
  rolle: GeminiModellRolle
  inputTokens: number
  outputTokens: number
  thoughtsTokens: number
  totalTokens: number
  zeitpunkt: string
}

export type GeminiUsageSchrittSumme = {
  schritt: string
  modell: string
  rolle: GeminiModellRolle
  aufrufe: number
  inputTokens: number
  outputTokens: number
  thoughtsTokens: number
  totalTokens: number
}

export type GeminiUsageModellSumme = {
  modell: string
  aufrufe: number
  inputTokens: number
  outputTokens: number
  thoughtsTokens: number
  totalTokens: number
}

export type GeminiPipelineUsageReport = {
  eintraege: GeminiUsageEintrag[]
  gesamtInputTokens: number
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
 * Zentrale Flex-Tier-Steuerung: Flex spart ~50%, darf aber bei Überlastung niemals Minuten hängen.
 * - `GEMINI_DISABLE_FLEX=1` schaltet Flex komplett ab.
 * - `GEMINI_FLEX_TIMEOUT_MS` begrenzt den Flex-Versuch (15–90 s, Standard 35 s), danach sofortiger Fallback auf Standard-Tier.
 */
export function leseGeminiFlexConfig(): { flexDeaktiviert: boolean; flexTimeoutMs: number } {
  const rawDisable = (process.env.GEMINI_DISABLE_FLEX ?? '').trim().toLowerCase()
  const flexDeaktiviert = rawDisable === '1' || rawDisable === 'true'
  const rawMs = Number(process.env.GEMINI_FLEX_TIMEOUT_MS ?? '')
  const flexTimeoutMs = Number.isFinite(rawMs) && rawMs > 0 ? Math.min(90_000, Math.max(15_000, Math.round(rawMs))) : 35_000
  return { flexDeaktiviert, flexTimeoutMs }
}

/** Modellkette für schnelle, strukturierte Hilfsschritte (`MODEL_FAST=gemini-helium`). */
export function pipelineFastModelle(extraEnvKey?: string): string[] {
  const { modelFast } = lesePipelineModelConfig()
  return [...new Set([...splitEnvList(extraEnvKey), modelFast, 'gemini-3.8-flash', 'gemini-2.5-flash'])]
}

/** Modellkette für komplexe Tiefenanalysen & Haupt-Skripte (`MODEL_DEEP=gemini-4-carbon`). */
export function pipelineDeepModelle(extraEnvKey?: string): string[] {
  const { modelDeep } = lesePipelineModelConfig()
  return [...new Set([...splitEnvList(extraEnvKey), modelDeep, 'gemini-4-argon', 'gemini-3.1-pro-preview', 'gemini-2.5-pro'])]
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

/** Erfasst einen einzelnen Gemini-API-Aufruf inkl. Input-/Output-/Thinking-Tokens. */
export function erfasseGeminiPipelineUsage(input: {
  schritt: string
  modell: string
  rolle: GeminiModellRolle
  usageMetadata?: GeminiUsageMetadataLike | null
  inputTokens?: number
  outputTokens?: number
  thoughtsTokens?: number
  totalTokens?: number
}): void {
  const meta = input.usageMetadata
  const inputTokens = safeInt(input.inputTokens ?? meta?.promptTokenCount)
  const outputTokens = safeInt(input.outputTokens ?? meta?.candidatesTokenCount)
  const thoughtsTokens = safeInt(input.thoughtsTokens ?? meta?.thoughtsTokenCount)
  const rawTotal = safeInt(input.totalTokens ?? meta?.totalTokenCount)
  const totalTokens = rawTotal > 0 ? rawTotal : inputTokens + outputTokens + thoughtsTokens

  usageLog.push({
    schritt: input.schritt.trim() || 'Gemini-Aufruf',
    modell: input.modell.trim() || (input.rolle === 'deep' ? DEFAULT_MODEL_DEEP : DEFAULT_MODEL_FAST),
    rolle: input.rolle,
    inputTokens,
    outputTokens,
    thoughtsTokens,
    totalTokens,
    zeitpunkt: new Date().toISOString(),
  })
}

export function leseGeminiPipelineUsageReport(): GeminiPipelineUsageReport {
  const schrittMap = new Map<string, GeminiUsageSchrittSumme>()
  const modellMap = new Map<string, GeminiUsageModellSumme>()
  let gesamtInputTokens = 0
  let gesamtOutputTokens = 0
  let gesamtThoughtsTokens = 0
  let gesamtTokens = 0

  for (const e of usageLog) {
    gesamtInputTokens += e.inputTokens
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
      outputTokens: 0,
      thoughtsTokens: 0,
      totalTokens: 0,
    }
    curS.aufrufe += 1
    curS.inputTokens += e.inputTokens
    curS.outputTokens += e.outputTokens
    curS.thoughtsTokens += e.thoughtsTokens
    curS.totalTokens += e.totalTokens
    schrittMap.set(sKey, curS)

    const curM = modellMap.get(e.modell) ?? {
      modell: e.modell,
      aufrufe: 0,
      inputTokens: 0,
      outputTokens: 0,
      thoughtsTokens: 0,
      totalTokens: 0,
    }
    curM.aufrufe += 1
    curM.inputTokens += e.inputTokens
    curM.outputTokens += e.outputTokens
    curM.thoughtsTokens += e.thoughtsTokens
    curM.totalTokens += e.totalTokens
    modellMap.set(e.modell, curM)
  }

  return {
    eintraege: usageLog.slice(),
    gesamtInputTokens,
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

/**
 * Grobe EUR-Kostenschätzung (USD->EUR ~0.92) für Transparenz im Token-Log.
 * Berücksichtigt Fast- vs. Deep-Modelltarife inkl. Input, Output & Thinking-Tokens.
 */
export function schaetzeGeminiKostenEur(report: GeminiPipelineUsageReport): number {
  const EUR_PER_USD = 0.92
  let usd = 0
  for (const e of report.eintraege) {
    const low = e.modell.toLowerCase()
    const isDeep =
      e.rolle === 'deep' ||
      low.includes('carbon') ||
      low.includes('argon') ||
      low.includes('pro')
    // Konservative Richtwerte pro 1M Tokens (Input / Output+Thinking)
    const inRate = isDeep ? 2.5 : 0.3
    const outRate = isDeep ? 15.0 : 2.5
    usd += (e.inputTokens / 1_000_000) * inRate
    usd += ((e.outputTokens + e.thoughtsTokens) / 1_000_000) * outRate
  }
  return Math.round(usd * EUR_PER_USD * 1000) / 1000
}

export function formatiereGeminiUsageLog(report: GeminiPipelineUsageReport = leseGeminiPipelineUsageReport()): string {
  if (!report.eintraege.length) return ''
  const estEur = schaetzeGeminiKostenEur(report)
  const lines: string[] = [
    '',
    '================ GEMINI MODELL- & TOKEN-REPORT ================',
  ]
  for (const s of report.proSchritt) {
    lines.push(
      `  [${s.rolle.toUpperCase()}] ${s.schritt.padEnd(32)} | ${s.modell.padEnd(18)} | ${String(s.aufrufe).padStart(2)}x | In: ${fmtTok(s.inputTokens).padStart(8)} | Out: ${fmtTok(s.outputTokens).padStart(7)}`,
    )
  }
  lines.push('---------------------------------------------------------------')
  for (const m of report.proModell) {
    lines.push(
      `  SUMME ${m.modell.padEnd(34)} | ${String(m.aufrufe).padStart(2)}x | In: ${fmtTok(m.inputTokens).padStart(8)} | Out: ${fmtTok(m.outputTokens).padStart(7)}`,
    )
  }
  lines.push(
    `  GESAMT (${report.eintraege.length} Aufrufe): In ${fmtTok(report.gesamtInputTokens)} | Out ${fmtTok(report.gesamtOutputTokens)} | Total ${fmtTok(report.gesamtTokens)} Tokens`,
  )
  lines.push(`  Geschätzte API-Kosten: ~€${estEur.toFixed(2)} (Richtwert vor Flex-Rabatt)`)
  lines.push('===============================================================')
  return lines.join('\n')
}

export function druckeGeminiUsageLog(log: (msg: string) => void = (m) => process.stdout.write(`${m}\n`)): void {
  const txt = formatiereGeminiUsageLog()
  if (txt) log(txt)
}
