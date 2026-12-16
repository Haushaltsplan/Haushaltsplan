/**
 * Robuster JSON-Parser für LLM-Antworten (Gemini Structured Outputs & Freeform).
 * Entfernt Markdown-Codefences, extrahiert äußerste JSON-Objekte/-Arrays und repariert Trailing-Commas.
 * Browser- und Node-kompatibel (kein `server-only`), damit Tests ihn direkt importieren können.
 */

export function parseLlmJsonRobust<T>(raw: string): T {
  const trimmed = raw.trim()
  if (!trimmed) {
    throw new Error('Ungültiges JSON in KI-Antwort: leere Antwort')
  }

  let firstErrorMsg = 'Unbekannter JSON-Parse-Fehler'
  try {
    return JSON.parse(trimmed) as T
  } catch (err) {
    firstErrorMsg = err instanceof Error ? err.message : String(err)
  }

  const candidates: string[] = []

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)
  if (fenced?.[1]) {
    candidates.push(fenced[1].trim())
  }

  const firstBrace = trimmed.indexOf('{')
  const lastBrace = trimmed.lastIndexOf('}')
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1))
  }

  const firstBracket = trimmed.indexOf('[')
  const lastBracket = trimmed.lastIndexOf(']')
  if (firstBracket >= 0 && lastBracket > firstBracket) {
    candidates.push(trimmed.slice(firstBracket, lastBracket + 1))
  }

  for (const cand of [trimmed, ...candidates]) {
    const cleaned = cand.trim()
    if (!cleaned) continue
    try {
      return JSON.parse(cleaned) as T
    } catch {
      // Trailing-Commas vor } oder ] bereinigen
      const withoutTrailingCommas = cleaned.replace(/,\s*([}\]])/g, '$1')
      if (withoutTrailingCommas !== cleaned) {
        try {
          return JSON.parse(withoutTrailingCommas) as T
        } catch {
          /* nächster Kandidat */
        }
      }
    }
  }

  throw new Error(`Ungültiges JSON in KI-Antwort: ${firstErrorMsg} (${trimmed.slice(0, 80)})`)
}
