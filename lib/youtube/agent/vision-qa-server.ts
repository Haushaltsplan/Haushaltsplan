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
import { resolveCoachProviderFromMode, type CoachImagePart } from '@/lib/ki-coach-backend'
import { bewerteGeladeneFrames, waehleAusgeduennteZeitpunkte } from '@/lib/youtube/agent/vision-qa-cloud-server'

const MAX_LOCAL_VISION_FRAMES = 8
import type {
  AgentQaZeitpunkt,
  AgentVideoTyp,
  AgentVisionQaBericht,
} from '@/lib/youtube/agent/types'
import { findeFfmpegBinaries } from '@/lib/youtube/moat-short-render-server'

export { bewerteGeladeneFrames }

const execFileAsync = promisify(execFile)

async function extrahiereFrame(ffmpeg: string, mp4Pfad: string, sekunden: number, zielDatei: string): Promise<void> {
  await execFileAsync(
    ffmpeg,
    ['-y', '-hide_banner', '-loglevel', 'error', '-ss', sekunden.toFixed(2), '-i', mp4Pfad, '-frames:v', '1', '-vf', 'scale=1280:-1', '-q:v', '3', zielDatei],
    { maxBuffer: 2 * 1024 * 1024, timeout: 30_000, windowsHide: true },
  )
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

    const ausgewaehlt = waehleAusgeduennteZeitpunkte(opts.zeitpunkte, MAX_LOCAL_VISION_FRAMES)
    const geladen: { zp: AgentQaZeitpunkt; image: CoachImagePart }[] = []
    const scale = 1280 / Math.max(1, composition.width)
    for (let i = 0; i < ausgewaehlt.length; i++) {
      const zp = ausgewaehlt[i]!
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
    const ausgewaehlt = waehleAusgeduennteZeitpunkte(opts.zeitpunkte, MAX_LOCAL_VISION_FRAMES)
    const geladen: { zp: AgentQaZeitpunkt; image: CoachImagePart }[] = []
    for (let i = 0; i < ausgewaehlt.length; i++) {
      const zp = ausgewaehlt[i]!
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
