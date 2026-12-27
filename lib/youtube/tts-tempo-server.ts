/**
 * Tonhöhenneutrale Sprechtempo-Anpassung per FFmpeg `atempo` (z. B. 1.12x) VOR der
 * Timestamp-/Alignment-Berechnung. Kein `server-only`, damit CLI & Server ihn gemeinsam nutzen.
 */
import { execFile } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

function sucheFfmpegBinary(customBin?: string): string {
  if (customBin?.trim()) return customBin.trim()
  if (process.env.FFMPEG_PATH?.trim()) return process.env.FFMPEG_PATH.trim()
  if (process.env.VERCEL) return 'ffmpeg'
  try {
    const scope = path.join(/*turbopackIgnore: true*/ process.cwd(), 'node_modules', '@remotion')
    if (existsSync(scope)) {
      const exe = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
      for (const entry of readdirSync(scope)) {
        if (!entry.startsWith('compositor-')) continue
        const cand = path.join(scope, entry, exe)
        if (existsSync(cand)) return cand
      }
    }
  } catch {
    /* ignore */
  }
  return 'ffmpeg'
}

/** Baut eine gültige FFmpeg-`atempo`-Filterkette (jeder Einzel-Filter 0.5–2.0). */
export function baueAtempoFilter(tempo: number): string {
  if (!Number.isFinite(tempo) || tempo <= 0) return 'atempo=1.0'
  const clamped = Math.max(0.5, Math.min(4.0, tempo))
  const parts: string[] = []
  let rest = clamped
  while (rest > 2.0) {
    parts.push('atempo=2.0')
    rest /= 2.0
  }
  while (rest < 0.5) {
    parts.push('atempo=0.5')
    rest /= 0.5
  }
  parts.push(`atempo=${rest.toFixed(4)}`)
  return parts.join(',')
}

/**
 * Beschleunigt eine MP3-Datei mit FFmpeg `atempo` ohne Tonhöhenänderung.
 * MUSS zwingend VOR den Remotion-Timestamps ausgeführt werden, wenn `atempo` verwendet wird.
 */
export async function beschleunigeMp3MitFfmpegAtempo(opts: {
  mp3: Buffer
  tempo: number
  ffmpegBin?: string
}): Promise<{ mp3: Buffer; applied: boolean; tempo: number }> {
  const tempo = Number(opts.tempo)
  if (!Number.isFinite(tempo) || Math.abs(tempo - 1) < 0.005) {
    return { mp3: opts.mp3, applied: false, tempo: 1 }
  }
  const safeTempo = Math.round(Math.max(0.7, Math.min(1.5, tempo)) * 100) / 100
  const ffmpeg = sucheFfmpegBinary(opts.ffmpegBin)
  let tmpDir: string | null = null
  try {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yt-tts-atempo-'))
    const inFile = path.join(tmpDir, 'in.mp3')
    const outFile = path.join(tmpDir, 'out.mp3')
    await fs.writeFile(inFile, opts.mp3)
    await execFileAsync(
      ffmpeg,
      [
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-i',
        inFile,
        '-filter:a',
        baueAtempoFilter(safeTempo),
        '-c:a',
        'libmp3lame',
        '-b:a',
        '192k',
        '-ar',
        '44100',
        outFile,
      ],
      { maxBuffer: 4 * 1024 * 1024, timeout: 60_000, windowsHide: true },
    )
    const accelerated = await fs.readFile(outFile)
    if (accelerated.length < 400) {
      return { mp3: opts.mp3, applied: false, tempo: 1 }
    }
    return { mp3: accelerated, applied: true, tempo: safeTempo }
  } catch (err) {
    console.warn('[tts-tempo] FFmpeg atempo übersprungen (Remotion fallback):', err instanceof Error ? err.message : String(err))
    return { mp3: opts.mp3, applied: false, tempo: 1 }
  } finally {
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined)
    }
  }
}
