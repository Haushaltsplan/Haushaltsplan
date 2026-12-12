/**
 * Echter visueller Gegencheck (Multimodal Vision-QA) über Schlüssel-Frames der finalen MP4.
 * Extrahiert Keyframes via ffmpeg direkt aus der gerenderten MP4 und prüft sie mit Gemini Pro.
 */
import 'server-only'

import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { bundle } from '@remotion/bundler'
import { openBrowser, renderStill, selectComposition } from '@remotion/renderer'
import { resolveCoachProviderFromMode, runCoachCompletion, type CoachImagePart } from '@/lib/ki-coach-backend'
import type {
  AgentQaZeitpunkt,
  AgentVideoTyp,
  AgentVisionBefund,
  AgentVisionQaBericht,
} from '@/lib/youtube/agent/types'
import { findeFfmpegBinaries } from '@/lib/youtube/moat-short-render-server'

const execFileAsync = promisify(execFile)
const BATCH_GROESSE = 5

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

function visionModelle(): string[] {
  const env = process.env.AGENT_VISION_MODELLE?.split(/[,;\s]+/).filter(Boolean) ?? []
  return [...new Set([...env, 'gemini-4-carbon', 'gemini-3.1-pro-preview', 'gemini-2.5-pro'])]
}

async function extrahiereFrame(ffmpeg: string, mp4Pfad: string, sekunden: number, zielDatei: string): Promise<void> {
  await execFileAsync(
    ffmpeg,
    ['-y', '-hide_banner', '-loglevel', 'error', '-ss', sekunden.toFixed(2), '-i', mp4Pfad, '-frames:v', '1', '-vf', 'scale=1280:-1', '-q:v', '3', zielDatei],
    { maxBuffer: 2 * 1024 * 1024, timeout: 30_000, windowsHide: true },
  )
}

async function bewerteGeladeneFrames(opts: {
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
1. Overlapping chart labels, values, gridlines, or badges ("ueberlappung").
2. Truncated/clipped text ("..." where full sentences should appear or text cut off at edges) ("abgeschnitten").
3. Empty/black/broken scenes or missing charts/cards ("leerer_frame").
4. Duplicate axis/year labels, broken placeholders like "NaN", "undefined", or "?" where an actual score/number is expected, or crushed chart axes from outliers ("doppeltes_label").
5. Clear contradiction between the spoken text shown for that timestamp and the numbers/verdict displayed on screen ("zahlen_widerspruch").

Be strict on real visual defects (status "fehler"), use "warnung" only for minor polish issues, and "ok" when crisp, legible and high-end. Respond in concise German.`

  for (let i = 0; i < opts.geladen.length; i += BATCH_GROESSE) {
    const batch = opts.geladen.slice(i, i + BATCH_GROESSE)
    const beschreibung = batch
      .map(
        ({ zp }, idx) =>
          `Bild ${idx + 1} -> frameId="${zp.id}", Zeitpunkt=${zp.sekunden}s, Bereich="${zp.label}", Gesprochener Text="${zp.erwarteterText.slice(0, 220)}"`,
      )
      .join('\n')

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
        jsonResponse: { schema: VISION_SCHEMA },
        skipMessageTrim: true,
        thinkingLevel: 'medium',
        timeoutMs: 90_000,
        geminiTotalBudgetMs: 180_000,
        maxOutputTokens: 4096,
      },
    )

    if (!res.ok) {
      throw new Error(`Vision-QA fehlgeschlagen: ${res.hint}`)
    }

    const parsed = JSON.parse(res.reply) as {
      zusammenfassung: string
      befunde: {
        frameId: string
        status: 'ok' | 'warnung' | 'fehler'
        problemtyp: AgentVisionBefund['problemtyp']
        beschreibung: string
      }[]
    }

    if (parsed.zusammenfassung) batchZusammenfassungen.push(parsed.zusammenfassung)

    for (const { zp } of batch) {
      const treffer = parsed.befunde.find((b) => b.frameId === zp.id)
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

export async function pruefeCompositionVorabVisuell(opts: {
  composition: string
  inputProps: Record<string, unknown>
  typ: AgentVideoTyp
  zeitpunkte: AgentQaZeitpunkt[]
  ticker: string
  firmenname: string
}): Promise<AgentVisionQaBericht> {
  if (!opts.zeitpunkte.length) {
    return bewerteGeladeneFrames({ geladen: [], typ: opts.typ, ticker: opts.ticker, firmenname: opts.firmenname })
  }

  const provider = resolveCoachProviderFromMode('gemini')
  if (!provider || provider.provider !== 'gemini') {
    throw new Error('GEMINI_API_KEY fehlt für den visuellen Vision-QA-Check.')
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yt-vision-preqa-'))
  const bundleDir = path.join(tmpDir, 'bundle')
  let browser: Awaited<ReturnType<typeof openBrowser>> | null = null

  try {
    const serveUrl = await bundle({
      entryPoint: path.join(process.cwd(), 'remotion', 'index.ts'),
      publicDir: path.join(process.cwd(), 'public'),
      outDir: bundleDir,
      webpackOverride: (cfg) => ({
        ...cfg,
        resolve: {
          ...cfg.resolve,
          alias: {
            ...(cfg.resolve?.alias ?? {}),
            '@': path.resolve(process.cwd()),
          },
        },
      }),
    })

    browser = await openBrowser('chrome')
    const composition = await selectComposition({
      serveUrl,
      id: opts.composition,
      inputProps: opts.inputProps,
      puppeteerInstance: browser,
    })

    const geladen: { zp: AgentQaZeitpunkt; image: CoachImagePart }[] = []
    const scale = 1280 / Math.max(1, composition.width)
    for (let i = 0; i < opts.zeitpunkte.length; i++) {
      const zp = opts.zeitpunkte[i]!
      const datei = path.join(tmpDir, `still-${String(i + 1).padStart(2, '0')}.jpg`)
      const targetFrame = Math.max(0, Math.min(composition.durationInFrames - 1, Math.round(zp.frame)))
      await renderStill({
        composition,
        serveUrl,
        inputProps: opts.inputProps,
        frame: targetFrame,
        output: datei,
        imageFormat: 'jpeg',
        jpegQuality: 85,
        scale,
        puppeteerInstance: browser,
        overwrite: true,
      })
      const buf = await fs.readFile(datei)
      geladen.push({ zp, image: { mimeType: 'image/jpeg', base64: buf.toString('base64') } })
    }

    return await bewerteGeladeneFrames({
      geladen,
      typ: opts.typ,
      ticker: opts.ticker,
      firmenname: opts.firmenname,
    })
  } finally {
    if (browser) {
      await browser.close({ silent: true }).catch(() => undefined)
    }
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined)
  }
}

export async function pruefeVideoVisuell(opts: {
  mp4Pfad: string
  typ: AgentVideoTyp
  zeitpunkte: AgentQaZeitpunkt[]
  ticker: string
  firmenname: string
}): Promise<AgentVisionQaBericht> {
  if (!opts.zeitpunkte.length) {
    return bewerteGeladeneFrames({ geladen: [], typ: opts.typ, ticker: opts.ticker, firmenname: opts.firmenname })
  }

  const provider = resolveCoachProviderFromMode('gemini')
  if (!provider || provider.provider !== 'gemini') {
    throw new Error('GEMINI_API_KEY fehlt für den visuellen Vision-QA-Check.')
  }

  const { ffmpeg } = findeFfmpegBinaries()
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yt-vision-qa-'))

  try {
    const geladen: { zp: AgentQaZeitpunkt; image: CoachImagePart }[] = []
    for (let i = 0; i < opts.zeitpunkte.length; i++) {
      const zp = opts.zeitpunkte[i]!
      const datei = path.join(tmpDir, `frame-${String(i + 1).padStart(2, '0')}.jpg`)
      await extrahiereFrame(ffmpeg, opts.mp4Pfad, zp.sekunden, datei)
      const buf = await fs.readFile(datei)
      geladen.push({ zp, image: { mimeType: 'image/jpeg', base64: buf.toString('base64') } })
    }

    return await bewerteGeladeneFrames({
      geladen,
      typ: opts.typ,
      ticker: opts.ticker,
      firmenname: opts.firmenname,
    })
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined)
  }
}
