/**
 * Audio- & Timing-Gegencheck einer gerenderten MP4 via ffmpeg/ffprobe.
 * Erkennt fehlenden Audio-/Video-Stream, Stille-Lücken (> 1.8s), Übersteuerung und Laufzeit-Fehler.
 */
import 'server-only'

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { bewerteAudioMessung, parseFfmpegAudioAusgabe } from '@/lib/youtube/agent/qa-logik'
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

  let ffmpegStderr = ''
  try {
    const ff = await execFileAsync(
      ffmpeg,
      ['-hide_banner', '-i', mp4Pfad, '-af', 'volumedetect,silencedetect=noise=-42dB:d=1.6', '-f', 'null', '-'],
      { maxBuffer: 8 * 1024 * 1024, timeout: 180_000, windowsHide: true },
    )
    ffmpegStderr = `${ff.stdout}\n${ff.stderr}`
  } catch (e) {
    const err = e as { stderr?: string; stdout?: string; message?: string }
    ffmpegStderr = `${err.stdout ?? ''}\n${err.stderr ?? ''}`
    if (!/mean_volume:/i.test(ffmpegStderr)) {
      throw new Error(`ffmpeg Audio-Prüfung fehlgeschlagen: ${err.message ?? 'unbekannt'}`)
    }
  }

  const messung = parseFfmpegAudioAusgabe(probe.stdout, ffmpegStderr)
  return bewerteAudioMessung(messung, typ)
}
