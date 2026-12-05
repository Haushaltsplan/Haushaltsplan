/**
 * Audio- & Timing-Gegencheck einer gerenderten MP4 via ffmpeg/ffprobe.
 * Erkennt fehlenden Audio-/Video-Stream, Stille-Lücken (> 1.8s), Übersteuerung und Laufzeit-Fehler.
 */
import 'server-only'

import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import {
  berechnePcmLautstaerkeAusWav,
  bewerteAudioMessung,
  parseFfmpegAudioAusgabe,
} from '@/lib/youtube/agent/qa-logik'
import type { AgentAudioQaBericht, AgentVideoTyp } from '@/lib/youtube/agent/types'
import { findeFfmpegBinaries } from '@/lib/youtube/moat-short-render-server'

const execFileAsync = promisify(execFile)

export async function pruefeVideoAudio(mp4Pfad: string, typ: AgentVideoTyp): Promise<AgentAudioQaBericht> {
  const { ffmpeg, ffprobe } = findeFfmpegBinaries()

  const probe = await execFileAsync(
    ffprobe,
    ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,sample_rate,channels', '-of', 'json', mp4Pfad],
    { maxBuffer: 2 * 1024 * 1024, timeout: 60_000, windowsHide: true },
  )

  let silenceOut = ''
  try {
    const ff = await execFileAsync(
      ffmpeg,
      ['-hide_banner', '-vn', '-i', mp4Pfad, '-af', 'silencedetect=noise=-42dB:d=1.6', '-f', 'null', '-'],
      { maxBuffer: 8 * 1024 * 1024, timeout: 180_000, windowsHide: true },
    )
    silenceOut = `${ff.stdout}\n${ff.stderr}`
  } catch (e) {
    const err = e as { stderr?: string; stdout?: string; message?: string }
    silenceOut = `${err.stdout ?? ''}\n${err.stderr ?? ''}`
    if (!/Output #0, null|silence_/i.test(silenceOut)) {
      throw new Error(`ffmpeg Audio-Prüfung fehlgeschlagen: ${err.message ?? 'unbekannt'}`)
    }
  }

  const basisMessung = parseFfmpegAudioAusgabe(probe.stdout, silenceOut)

  if (basisMessung.hatAudio) {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yt-audio-qa-'))
    const wavPfad = path.join(tmpDir, 'audio.wav')
    try {
      await execFileAsync(
        ffmpeg,
        ['-y', '-hide_banner', '-loglevel', 'error', '-vn', '-i', mp4Pfad, '-ac', '1', '-ar', '8000', '-f', 'wav', wavPfad],
        { maxBuffer: 2 * 1024 * 1024, timeout: 180_000, windowsHide: true },
      )
      const wavBuf = await fs.readFile(wavPfad)
      const pegel = berechnePcmLautstaerkeAusWav(wavBuf)
      if (pegel.meanVolumeDb != null) basisMessung.meanVolumeDb = pegel.meanVolumeDb
      if (pegel.maxVolumeDb != null) basisMessung.maxVolumeDb = pegel.maxVolumeDb
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined)
    }
  }

  return bewerteAudioMessung(basisMessung, typ)
}
