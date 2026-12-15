/**
 * Server-seitige Clean-Voice-Loudness-Normalisierung für gerenderte MP4-Dateien (nur Node, nicht im Client importieren).
 * Dekodiert Audio als PCM-WAV, misst die echte integrierte Lautheit nach ITU-R BS.1770-4
 * und passt die Spur bei Bedarf über einen einzigen linearen FFmpeg-`volume`-Pass auf -15.0 LUFS an.
 */
import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import {
  computeVoiceNormalizationGainDb,
  measureIntegratedLufs,
  parsePcm16WavToChannels,
  VOICE_MAX_PEAK_DBFS,
  VOICE_TARGET_LUFS,
} from '@/lib/youtube/voice-loudness'

const execFileAsync = promisify(execFile)

async function ersetzeDateiAtomar(tmpPfad: string, zielPfad: string): Promise<void> {
  try {
    await fs.rename(tmpPfad, zielPfad)
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | undefined)?.code
    if (code === 'EPERM' || code === 'EEXIST' || code === 'EXDEV') {
      await fs.copyFile(tmpPfad, zielPfad)
      await fs.rm(tmpPfad, { force: true }).catch(() => undefined)
      return
    }
    throw err
  }
}

/**
 * Normalisiert den Voiceover-Audiostream einer MP4-Datei sauber auf YouTube-Zielwert (-15.0 LUFS, max -1.5 dBFS).
 * Läuft rein linear (`-c:v copy -af volume=XdB`) ohne Musik-Reste oder dynamische Pumpen-Filter.
 * Bei Fehlern (z. B. fehlendes FFmpeg) bleibt die Original-MP4 unbeschädigt.
 */
export async function normalisiereMp4StimmeAufLufs(
  mp4Pfad: string,
  opts?: { ffmpegBin?: string; targetLufs?: number; maxPeakDb?: number },
): Promise<{ applied: boolean; measuredLufs: number | null; gainDb: number }> {
  const ffmpeg = opts?.ffmpegBin?.trim() || 'ffmpeg'
  const targetLufs = opts?.targetLufs ?? VOICE_TARGET_LUFS
  const maxPeakDb = opts?.maxPeakDb ?? VOICE_MAX_PEAK_DBFS

  let tmpDir: string | null = null
  try {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yt-lufs-norm-'))
    const tmpWav = path.join(tmpDir, 'voice.wav')

    await execFileAsync(
      ffmpeg,
      ['-y', '-hide_banner', '-loglevel', 'error', '-vn', '-i', mp4Pfad, '-ar', '48000', '-f', 'wav', tmpWav],
      { maxBuffer: 4 * 1024 * 1024, timeout: 180_000, windowsHide: true },
    )

    const wavBuf = await fs.readFile(tmpWav)
    const parsed = parsePcm16WavToChannels(wavBuf)
    if (!parsed) {
      return { applied: false, measuredLufs: null, gainDb: 0 }
    }

    const measurement = measureIntegratedLufs(parsed.channels, parsed.sampleRate)
    const plan = computeVoiceNormalizationGainDb(measurement, {
      targetLufs,
      maxPeakDb,
      allowSoftLimiter: false,
    })

    if (!plan.needsNormalization || Math.abs(plan.gainDb) < 0.1) {
      return { applied: false, measuredLufs: measurement.lufs, gainDb: 0 }
    }

    const tmpOutMp4 = path.join(tmpDir, 'normalized.mp4')
    await execFileAsync(
      ffmpeg,
      [
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-i',
        mp4Pfad,
        '-c:v',
        'copy',
        '-af',
        `volume=${plan.gainDb.toFixed(2)}dB`,
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-ar',
        '48000',
        '-movflags',
        '+faststart',
        tmpOutMp4,
      ],
      { maxBuffer: 4 * 1024 * 1024, timeout: 300_000, windowsHide: true },
    )

    const st = await fs.stat(tmpOutMp4).catch(() => null)
    if (!st || st.size < 10_000) {
      throw new Error('Normalisierte MP4 ist ungültig/zu klein.')
    }

    await ersetzeDateiAtomar(tmpOutMp4, mp4Pfad)
    return { applied: true, measuredLufs: measurement.lufs, gainDb: plan.gainDb }
  } catch (err) {
    console.warn('[voice-loudness-server] LUFS-Normalisierung übersprungen:', err instanceof Error ? err.message : String(err))
    return { applied: false, measuredLufs: null, gainDb: 0 }
  } finally {
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined)
    }
  }
}
