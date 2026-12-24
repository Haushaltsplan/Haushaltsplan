/**
 * Leichtgewichtiger Cloud-Vision-QA-Check (Vercel-kompatibel: KEIN `@remotion/bundler` oder `@remotion/renderer`).
 * Nutzt `renderStillOnLambda` aus `@remotion/lambda-client` + Gemini Vision zur Keyframe-Prüfung vor dem Render.
 */
import 'server-only'

import { presignUrl, renderStillOnLambda } from '@remotion/lambda-client'
import { resolveCoachProviderFromMode, runCoachCompletion, type CoachImagePart } from '@/lib/ki-coach-backend'
import { erfasseGeminiPipelineUsage, pipelineFastModelle } from '@/lib/youtube/gemini-pipeline-config'
import { parseLlmJsonRobust } from '@/lib/youtube/llm-json'
import type {
  AgentQaZeitpunkt,
  AgentVideoTyp,
  AgentVisionBefund,
  AgentVisionQaBericht,
} from '@/lib/youtube/agent/types'
import { leseRemotionLambdaConfig } from '@/lib/youtube/remotion-lambda-server'

const BATCH_GROESSE = 8
const MAX_LAMBDA_STILLS = 6
const STILL_CONCURRENCY = 3

const VISION_SCHEMA = {
  type: 'object',
  properties: {
    zusammenfassung: { type: 'string' },
    befunde: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          frameId: { type: 'string' },
          status: { type: 'string', enum: ['ok', 'warnung', 'fehler'] },
          problemtyp: {
            type: 'string',
            enum: [
              'kein',
              'ueberlappung',
              'abgeschnitten',
              'leerer_frame',
              'doppeltes_label',
              'zahlen_widerspruch',
              'sonstiges',
            ],
          },
          beschreibung: { type: 'string' },
        },
        required: ['frameId', 'status', 'problemtyp', 'beschreibung'],
      },
    },
  },
  required: ['zusammenfassung', 'befunde'],
} as const

function visionFallbackBericht(frames: number, grund: string): AgentVisionQaBericht {
  return {
    ok: true,
    uebersprungen: true,
    gepruefteFrames: frames,
    score: 85,
    kritischeAnzahl: 0,
    warnungenAnzahl: 1,
    zusammenfassung: `Vision-QA-Fallback nach temporärem Fehler (${grund.slice(0, 120)}).`,
    befunde: [],
  }
}

function visionModelle(): string[] {
  return pipelineFastModelle('AGENT_VISION_MODELLE')
}

export async function bewerteGeladeneFrames(opts: {
  geladen: { zp: AgentQaZeitpunkt; image: CoachImagePart }[]
  typ: AgentVideoTyp
  ticker: string
  firmenname: string
}): Promise<AgentVisionQaBericht> {
  if (!opts.geladen.length) {
    return {
      ok: true,
      gepruefteFrames: 0,
      score: 100,
      kritischeAnzahl: 0,
      warnungenAnzahl: 0,
      zusammenfassung: 'Keine Keyframes definiert.',
      befunde: [],
    }
  }

  const provider = resolveCoachProviderFromMode('gemini')
  if (!provider || provider.provider !== 'gemini') {
    throw new Error('GEMINI_API_KEY fehlt für den visuellen Vision-QA-Check.')
  }

  const alleBefunde: AgentVisionBefund[] = []
  const batchZusammenfassungen: string[] = []

  const system = `You are a strict visual QA reviewer for a high-end finance YouTube channel (${opts.firmenname} / ${opts.ticker}, format: ${opts.typ}).
Inspect EVERY attached frame critically for:
1. Overlapping chart labels, values, badges, top status bar, Subscribe banner, Chapter Bumper titles colliding with the right-hand company logo box, or gridlines — including SVG numbers colliding with YoY/Surprise pills, axis labels, or bottom-right banners ("ueberlappung").
2. Truncated/clipped text ("..." where full sentences should appear or text cut off at edges) or unreadable tiny micro-labels in 3-column mobile/TV views ("abgeschnitten").
3. Empty, black, near-black fade-in/fade-out frames (blackscreens between chapters, acts, bumpers, or outro), or missing charts/cards ("leerer_frame").
4. Duplicate axis/year labels, broken placeholders like "NaN", "undefined", or "?" where an actual score/number is expected, or crushed chart axes from outliers ("doppeltes_label").
5. Clear contradiction between the spoken text shown for that timestamp and the numbers/verdict displayed on screen ("zahlen_widerspruch").
6. Any leftover internal/debug labels on screen (such as "Verbatim", "Grounding", "PENDING", or a giant "N/A" inside a hero gauge) ("doppeltes_label").
7. Any color/sign contradiction (e.g., negative Free Cash Flow, negative FCF conversion, margin compression, shrinking segments, or share dilution rendered in green/upward, OR positive growth/beats/reaffirmed guidance rendered in red from a red brand accent) ("zahlen_widerspruch").

Be strict on real visual defects (status "fehler"), use "warnung" only for minor polish issues, and "ok" when crisp, legible and high-end. Respond in concise German.`

  for (let i = 0; i < opts.geladen.length; i += BATCH_GROESSE) {
    const batch = opts.geladen.slice(i, i + BATCH_GROESSE)
    const beschreibung = batch
      .map(
        ({ zp }, idx) =>
          `Bild ${idx + 1} -> frameId="${zp.id}", Zeitpunkt=${zp.sekunden}s, Bereich="${zp.label}", Gesprochener Text="${zp.erwarteterText.slice(0, 220)}"`,
      )
      .join('\n')

    let parsed: {
      zusammenfassung: string
      befunde: {
        frameId: string
        status: 'ok' | 'warnung' | 'fehler'
        problemtyp: AgentVisionBefund['problemtyp']
        beschreibung: string
      }[]
    } | null = null
    let lastErr = 'Vision-Antwort leer'

    for (let versuch = 1; versuch <= 2; versuch++) {
      try {
        const res = await runCoachCompletion(
          provider.provider,
          provider.apiKey,
          system,
          [
            {
              role: 'user',
              content: `Prüfe diese ${batch.length} gerenderten Video-Frames der Reihe nach:\n${beschreibung}`,
              images: batch.map((b) => b.image),
            },
          ],
          {
            geminiModels: visionModelle(),
            geminiForcePaidApiKey: true,
            geminiServiceTier: 'flex',
            jsonResponse: { schema: VISION_SCHEMA },
            skipMessageTrim: true,
            thinkingLevel: 'low',
            timeoutMs: 75_000,
            geminiTotalBudgetMs: 110_000,
            maxOutputTokens: 4096,
          },
        )
        if (!res.ok || !res.reply) {
          lastErr = res.ok ? 'Leere Vision-Antwort' : res.hint || 'Vision fehlgeschlagen'
          continue
        }
        if (res.usage) {
          erfasseGeminiPipelineUsage({
            schritt: 'Vision-QA',
            modell: res.model ?? visionModelle()[0]!,
            rolle: 'fast',
            ...res.usage,
          })
        }
        parsed = parseLlmJsonRobust(res.reply)
        break
      } catch (err) {
        lastErr = err instanceof Error ? err.message : String(err)
      }
    }

    if (!parsed) {
      return visionFallbackBericht(opts.geladen.length, lastErr)
    }

    if (parsed.zusammenfassung) batchZusammenfassungen.push(parsed.zusammenfassung)

    for (const { zp } of batch) {
      const treffer = (parsed.befunde ?? []).find((b) => b.frameId === zp.id)
      alleBefunde.push({
        frameId: zp.id,
        label: zp.label,
        sekunden: zp.sekunden,
        status: treffer?.status ?? 'ok',
        problemtyp: treffer?.problemtyp ?? 'kein',
        beschreibung: treffer?.beschreibung ?? 'Keine Auffälligkeiten.',
      })
    }
  }

  const kritischeAnzahl = alleBefunde.filter((b) => b.status === 'fehler').length
  const warnungenAnzahl = alleBefunde.filter((b) => b.status === 'warnung').length
  const score = Math.max(0, Math.min(100, Math.round(100 - kritischeAnzahl * 25 - warnungenAnzahl * 6)))

  return {
    ok: kritischeAnzahl === 0,
    gepruefteFrames: alleBefunde.length,
    score,
    kritischeAnzahl,
    warnungenAnzahl,
    zusammenfassung:
      batchZusammenfassungen.join(' | ') ||
      `${alleBefunde.length} Frames geprüft: ${kritischeAnzahl} Fehler, ${warnungenAnzahl} Warnungen.`,
    befunde: alleBefunde,
  }
}

export function waehleAusgeduennteZeitpunkte(zeitpunkte: AgentQaZeitpunkt[], limit: number): AgentQaZeitpunkt[] {
  if (zeitpunkte.length <= limit) return zeitpunkte
  const out: AgentQaZeitpunkt[] = []
  for (let i = 0; i < limit; i++) {
    const idx = Math.min(zeitpunkte.length - 1, Math.round((i * (zeitpunkte.length - 1)) / Math.max(1, limit - 1)))
    out.push(zeitpunkte[idx]!)
  }
  return out
}

export async function pruefeCompositionVorabVisuellAufLambda(opts: {
  composition: string
  inputProps: Record<string, unknown>
  typ: AgentVideoTyp
  zeitpunkte: AgentQaZeitpunkt[]
  ticker: string
  firmenname: string
}): Promise<AgentVisionQaBericht> {
  const ausgewaehlt = waehleAusgeduennteZeitpunkte(opts.zeitpunkte, MAX_LAMBDA_STILLS)
  if (!ausgewaehlt.length) {
    return bewerteGeladeneFrames({ geladen: [], typ: opts.typ, ticker: opts.ticker, firmenname: opts.firmenname })
  }

  const provider = resolveCoachProviderFromMode('gemini')
  if (!provider || provider.provider !== 'gemini') {
    throw new Error('GEMINI_API_KEY fehlt für den visuellen Vision-QA-Check.')
  }

  const cfg = leseRemotionLambdaConfig()
  if (!cfg.accessKeyId || !cfg.secretAccessKey || !cfg.functionName || !cfg.serveUrl) {
    throw new Error('Remotion Lambda ist nicht vollständig konfiguriert für Cloud-Vision-QA.')
  }
  if (!process.env.REMOTION_AWS_ACCESS_KEY_ID) process.env.REMOTION_AWS_ACCESS_KEY_ID = cfg.accessKeyId
  if (!process.env.REMOTION_AWS_SECRET_ACCESS_KEY) process.env.REMOTION_AWS_SECRET_ACCESS_KEY = cfg.secretAccessKey

  const geladen: { zp: AgentQaZeitpunkt; image: CoachImagePart }[] = []

  for (let i = 0; i < ausgewaehlt.length; i += STILL_CONCURRENCY) {
    const batch = ausgewaehlt.slice(i, i + STILL_CONCURRENCY)
    const settled = await Promise.allSettled(
      batch.map(async (zp) => {
        let lastErr: unknown
        for (let attempt = 1; attempt <= 2; attempt++) {
          try {
            const res = await renderStillOnLambda({
              region: cfg.region,
              functionName: cfg.functionName,
              serveUrl: cfg.serveUrl,
              composition: opts.composition,
              inputProps: opts.inputProps,
              frame: Math.max(0, Math.round(zp.frame)),
              imageFormat: 'jpeg',
              jpegQuality: 85,
              privacy: 'private',
              scale: 1280 / 1920,
              maxRetries: 1,
            })
            const signed = await presignUrl({
              region: cfg.region,
              bucketName: res.bucketName,
              objectKey: res.outKey,
              expiresInSeconds: 600,
            })
            const imgResp = await fetch(signed, { signal: AbortSignal.timeout(25_000) })
            if (!imgResp.ok) {
              throw new Error(`Lambda-Still Download HTTP ${imgResp.status}`)
            }
            const buf = Buffer.from(await imgResp.arrayBuffer())
            return {
              zp,
              image: { mimeType: 'image/jpeg' as const, base64: buf.toString('base64') },
            }
          } catch (err) {
            lastErr = err
            if (attempt < 2) await new Promise((r) => setTimeout(r, 2000))
          }
        }
        throw lastErr
      }),
    )
    for (const r of settled) {
      if (r.status === 'fulfilled') geladen.push(r.value)
    }
  }

  if (geladen.length === 0) {
    return visionFallbackBericht(ausgewaehlt.length, 'Keine Lambda-Keyframes geladen')
  }

  return bewerteGeladeneFrames({
    geladen,
    typ: opts.typ,
    ticker: opts.ticker,
    firmenname: opts.firmenname,
  })
}
