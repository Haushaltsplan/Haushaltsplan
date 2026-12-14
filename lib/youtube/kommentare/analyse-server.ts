/**
 * Kommentar-Entwürfe über den Free-Tier-Key.
 * gemini-3.8-flash hat nur ein kleines Tageskontingent; danach gemini-3.5-flash-lite.
 * Der Billing-Key (GEMINI_API_KEY) wird hier nicht benutzt.
 */
import 'server-only'

import { resolveGeminiFreeTierProvider, runCoachCompletion } from '@/lib/ki-coach-backend'
import { KOMMENTAR_SCHEMA, KOMMENTAR_SYSTEM, normalisiereEntwuerfe, userPrompt } from '@/lib/youtube/kommentare/entwurf'
import type { KommentarEntwurfKey, KommentarEntwuerfe } from '@/lib/youtube/kommentare/types'

const MODELLE = ['gemini-3.8-flash', 'gemini-3.5-flash-lite'] as const
export const GEMINI_PAUSE_MS = 3_000

export type AnalyseErgebnis =
  | { ok: true; entwuerfe: KommentarEntwuerfe; modell: string }
  | { ok: false; fehler: string; keyFehlt?: boolean }

export function geminiFreeKeyVorhanden(): boolean {
  return resolveGeminiFreeTierProvider() != null
}

export async function warteGeminiPause(letzterAufruf: number): Promise<void> {
  if (!letzterAufruf) return
  const rest = GEMINI_PAUSE_MS - (Date.now() - letzterAufruf)
  if (rest > 0) await new Promise((r) => setTimeout(r, rest))
}

export async function analysiereVideo(input: {
  kanal: string
  titel: string
  quelle: 'transkript' | 'rss'
  text: string
  letzterAufruf: number
  zuletztGenutzt?: KommentarEntwurfKey[]
}): Promise<{ ergebnis: AnalyseErgebnis; letzterAufruf: number }> {
  const provider = resolveGeminiFreeTierProvider()
  if (!provider) {
    return {
      ergebnis: { ok: false, keyFehlt: true, fehler: 'GEMINI_API_KEY_FREE fehlt — Kommentare nutzen den Free-Tier-Key.' },
      letzterAufruf: input.letzterAufruf,
    }
  }
  let letzter = input.letzterAufruf
  let letzterFehler = 'Keine Antwort.'
  for (const modell of MODELLE) {
    await warteGeminiPause(letzter)
    const result = await runCoachCompletion(
      provider.provider,
      provider.apiKey,
      KOMMENTAR_SYSTEM,
      [{ role: 'user', content: userPrompt(input) }],
      {
        geminiModels: [modell],
        geminiForceFreeApiKey: true,
        jsonResponse: { schema: KOMMENTAR_SCHEMA },
        thinkingMinimal: true,
        skipMessageTrim: true,
        maxOutputTokens: 6144,
        timeoutMs: 35_000,
        geminiTotalBudgetMs: 40_000,
      },
    )
    letzter = Date.now()
    if (result.ok) {
      const entwuerfe = normalisiereEntwuerfe(result.reply)
      if (entwuerfe) return { ergebnis: { ok: true, entwuerfe, modell: result.model || modell }, letzterAufruf: letzter }
      letzterFehler = 'Die Antwort enthielt keine drei brauchbaren Entwürfe.'
      continue
    }
    letzterFehler = result.hint || letzterFehler
    if (result.status === 501) break
  }
  return { ergebnis: { ok: false, fehler: letzterFehler }, letzterAufruf: letzter }
}
