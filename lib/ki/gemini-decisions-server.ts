/**
 * Schlanker REST-Client für die Gemini Decisions API (`POST /v1beta/decisions`).
 *
 * Bewusst ohne `server-only`, damit CLI-Skripte, Agent-Worker und Offline-Tests
 * das Modul direkt importieren können.
 */

export const DEFAULT_GEMINI_DECISION_MODEL = 'gemini-decision-2'
const DECISIONS_API_URL = 'https://generativelanguage.googleapis.com/v1beta/decisions'
const DEFAULT_TIMEOUT_MS = 20_000

export type DecisionInputBlock =
  | {
      type: 'text'
      text: string
    }
  | {
      type: 'image'
      mime_type: string
      data: string
      resolution?: 'low' | 'medium' | 'high' | 'ultra_high'
    }

export type DecisionNoulQuestion = {
  type: 'noul'
  instructions: string
  criteria?: {
    true_description?: string
    false_description?: string
  }
}

export type DecisionNoulAnswer = {
  type: 'noul'
  noul: number
  confidence: number
}

export type DecisionApiResponse = {
  answers?: Record<string, DecisionNoulAnswer | Record<string, unknown>>
  usage?: {
    total_input_tokens?: number
    total_cached_tokens?: number
    total_output_tokens?: number
  }
}

export type DecisionApiResult =
  | {
      ok: true
      model: string
      answers: Record<string, DecisionNoulAnswer>
      usage?: {
        inputTokens: number
        cachedInputTokens: number
        outputTokens: number
      }
    }
  | {
      ok: false
      error: string
    }

function safeNonNegativeInt(n: unknown): number {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.round(n) : 0
}

function isNoulAnswer(val: unknown): val is DecisionNoulAnswer {
  if (!val || typeof val !== 'object') return false
  const rec = val as Record<string, unknown>
  return (
    rec.type === 'noul' &&
    typeof rec.noul === 'number' &&
    Number.isFinite(rec.noul) &&
    typeof rec.confidence === 'number' &&
    Number.isFinite(rec.confidence)
  )
}

/**
 * Wertet einen Batch binärer `noul`-Fragen gegen gemeinsamen Text-/Bild-Input aus.
 * Wirft niemals uncaught Errors — bei HTTP-/Netzwerk-/Parse-Fehlern kommt `{ ok: false, error }`.
 */
export async function rufeGeminiDecisionsApi(opts: {
  apiKey: string
  model?: string
  input: DecisionInputBlock[] | string
  questions: Record<string, DecisionNoulQuestion>
  timeoutMs?: number
  fetchImpl?: typeof fetch
}): Promise<DecisionApiResult> {
  const apiKey = opts.apiKey.trim()
  if (!apiKey) {
    return { ok: false, error: 'GEMINI_API_KEY fehlt für Decisions API.' }
  }
  const model = (opts.model ?? '').trim() || DEFAULT_GEMINI_DECISION_MODEL
  const timeoutMs =
    typeof opts.timeoutMs === 'number' && Number.isFinite(opts.timeoutMs) && opts.timeoutMs > 0
      ? Math.round(opts.timeoutMs)
      : DEFAULT_TIMEOUT_MS
  const fetchFn = opts.fetchImpl ?? fetch

  try {
    const resp = await fetchFn(DECISIONS_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        model,
        input: opts.input,
        questions: opts.questions,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    })

    const rawText = await resp.text()
    if (!resp.ok) {
      return {
        ok: false,
        error: `Decisions API HTTP ${resp.status}: ${rawText.slice(0, 200)}`,
      }
    }

    let parsed: DecisionApiResponse
    try {
      parsed = JSON.parse(rawText) as DecisionApiResponse
    } catch {
      return { ok: false, error: 'Decisions API lieferte ungültiges JSON.' }
    }

    const rawAnswers = parsed.answers
    if (!rawAnswers || typeof rawAnswers !== 'object') {
      return { ok: false, error: 'Decisions API lieferte kein answers-Objekt.' }
    }

    const answers: Record<string, DecisionNoulAnswer> = {}
    for (const [k, v] of Object.entries(rawAnswers)) {
      if (isNoulAnswer(v)) {
        answers[k] = v
      }
    }

    const usage = parsed.usage
      ? {
          inputTokens: safeNonNegativeInt(parsed.usage.total_input_tokens),
          cachedInputTokens: safeNonNegativeInt(parsed.usage.total_cached_tokens),
          outputTokens: safeNonNegativeInt(parsed.usage.total_output_tokens),
        }
      : undefined

    return {
      ok: true,
      model,
      answers,
      ...(usage ? { usage } : {}),
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    }
  }
}
