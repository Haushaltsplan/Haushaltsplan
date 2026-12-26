/**
 * Ein ElevenLabs-Aufruf pro Satz. previous_text/next_text halten die Betonung über Satzgrenzen stimmig,
 * deshalb lässt sich jeder Satz einzeln neu erzeugen, ohne dass er im Video fremd klingt.
 */
import 'server-only'

import { createHash, randomUUID } from 'node:crypto'
import {
  ELEVENLABS_V4_STABILITY_DEFAULT,
  ELEVENLABS_V4_STABILITY_MAX,
  ELEVENLABS_V4_STABILITY_MIN,
  elevenLabsModell,
  elevenLabsVoiceSettings,
  pruefePvcVoiceKompatibilitaet,
} from '@/lib/youtube/elevenlabs-modell'
import { formatiereFuerElevenLabs } from '@/lib/youtube/longform-v2/tts-sanitizer'
import { skaliereWordTimingsNachAtempo, woerterAusZeichen } from '@/lib/youtube/moat-short-voice'
import { ladeHoch, projektPfad } from '@/lib/youtube/longform/longform-db-server'
import type { LongformStimmeEinstellungen, LongformTake } from '@/lib/youtube/longform/longform-types'
import { beschleunigeMp3MitFfmpegAtempo } from '@/lib/youtube/tts-tempo-server'

const TTS_URL = 'https://api.elevenlabs.io/v1/text-to-speech'

const MPEG1_L3_BITRATE = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0]
const MPEG_SAMPLE = [44100, 48000, 32000]

/** Dauer einer CBR-MP3 aus dem ersten Frame und der Dateigröße. */
export function mp3DauerMs(buf: Buffer): number | null {
  let o = 0
  if (buf.length > 10 && buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) {
    const size = ((buf[6]! & 0x7f) << 21) | ((buf[7]! & 0x7f) << 14) | ((buf[8]! & 0x7f) << 7) | (buf[9]! & 0x7f)
    o = 10 + size
  }
  while (o + 4 < buf.length) {
    if (buf[o] === 0xff && (buf[o + 1]! & 0xe0) === 0xe0) {
      const brIndex = (buf[o + 2]! >> 4) & 0xf
      const srIndex = (buf[o + 2]! >> 2) & 3
      const bitrate = MPEG1_L3_BITRATE[brIndex]! * 1000
      const sampleRate = MPEG_SAMPLE[srIndex]
      if (bitrate > 0 && sampleRate) {
        const audioBytes = buf.length - o
        const ms = Math.round((audioBytes * 8 * 1000) / bitrate)
        if (ms > 200 && ms < 120_000) return ms
      }
    }
    o += 1
    if (o > 64_000) break
  }
  return null
}

function klemme(v: number, min: number, max: number, fallback: number): number {
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback
}

export function normiereEinstellungen(
  e: Partial<LongformStimmeEinstellungen> | null | undefined,
  basis: LongformStimmeEinstellungen,
): LongformStimmeEinstellungen {
  return {
    stability: klemme(
      Number(e?.stability),
      ELEVENLABS_V4_STABILITY_MIN,
      ELEVENLABS_V4_STABILITY_MAX,
      klemme(basis.stability, ELEVENLABS_V4_STABILITY_MIN, ELEVENLABS_V4_STABILITY_MAX, ELEVENLABS_V4_STABILITY_DEFAULT),
    ),
    similarity: klemme(Number(e?.similarity), 0, 1, basis.similarity),
    style: 0,
    speed: 1,
  }
}

export function stimmeFingerprint(
  text: string,
  e: LongformStimmeEinstellungen,
  kontext: {
    vorher: string
    nachher: string
    ttsText?: string
    vorherTts?: string
    nachherTts?: string
    ticker?: string
    companyName?: string
    tempo?: number
  },
): string {
  const fmtOpts = { ticker: kontext.ticker, companyName: kontext.companyName }
  const tts = kontext.ttsText?.trim() || formatiereFuerElevenLabs(text, fmtOpts)
  const prevSrc = kontext.vorherTts?.trim() || kontext.vorher.trim()
  const nextSrc = kontext.nachherTts?.trim() || kontext.nachher.trim()
  const prev = prevSrc ? formatiereFuerElevenLabs(prevSrc, fmtOpts).slice(-240) : ''
  const next = nextSrc ? formatiereFuerElevenLabs(nextSrc, fmtOpts).slice(0, 240) : ''
  return createHash('sha1')
    .update(
      JSON.stringify([
        'tts-v4',
        tts,
        { stability: e.stability, similarity: e.similarity },
        prev,
        next,
        kontext.tempo ?? 1,
        elevenLabsModell(),
        process.env.ELEVENLABS_VOICE_ID ?? '',
      ]),
    )
    .digest('hex')
    .slice(0, 16)
}

export async function sprichSatz(opts: {
  projektId: string
  satzId: string
  text: string
  ttsText?: string
  vorher: string
  vorherTts?: string
  nachher: string
  nachherTts?: string
  ticker?: string
  companyName?: string
  tempo?: number
  einstellungen: LongformStimmeEinstellungen
}): Promise<LongformTake> {
  const key = process.env.ELEVENLABS_API_KEY?.trim()
  const voice = process.env.ELEVENLABS_VOICE_ID?.trim()
  if (!key || !voice) throw new Error('ELEVENLABS_API_KEY oder ELEVENLABS_VOICE_ID fehlt.')
  const rawText = opts.text.trim()
  if (rawText.length < 2) throw new Error('Leerer Satz.')

  const fmtOpts = { ticker: opts.ticker, companyName: opts.companyName }
  const ttsText =
    (opts.ttsText?.trim() ? formatiereFuerElevenLabs(opts.ttsText, fmtOpts) : formatiereFuerElevenLabs(rawText, fmtOpts)) ||
    rawText
  const prevRaw = opts.vorherTts?.trim() || opts.vorher.trim()
  const nextRaw = opts.nachherTts?.trim() || opts.nachher.trim()
  const prevTts = prevRaw ? formatiereFuerElevenLabs(prevRaw, fmtOpts).slice(-600) : ''
  const nextTts = nextRaw ? formatiereFuerElevenLabs(nextRaw, fmtOpts).slice(0, 600) : ''

  const cloneStrength = await pruefePvcVoiceKompatibilitaet(voice, key)
  const voiceSettings = elevenLabsVoiceSettings({
    stability: opts.einstellungen.stability,
    similarity: opts.einstellungen.similarity,
    cloneStrength,
  })

  const body: Record<string, unknown> = {
    text: ttsText,
    model_id: elevenLabsModell(),
    voice_settings: voiceSettings,
    language_code: 'en',
  }
  if (prevTts) body.previous_text = prevTts
  if (nextTts) body.next_text = nextTts

  const url = `${TTS_URL}/${encodeURIComponent(voice)}/with-timestamps?output_format=mp3_44100_192`
  const kopf = { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' }
  let res = await fetch(url, { method: 'POST', headers: kopf, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) })
  if (!res.ok && res.status === 400 && 'clone_strength' in voiceSettings) {
    delete voiceSettings.clone_strength
    res = await fetch(url, { method: 'POST', headers: kopf, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) })
  }
  if (!res.ok && res.status === 400) {
    delete body.language_code
    res = await fetch(url.replace('mp3_44100_192', 'mp3_44100_128'), {
      method: 'POST',
      headers: kopf,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    })
  }
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${(await res.text()).slice(0, 220)}`)
  const j = (await res.json()) as {
    audio_base64?: string
    alignment?: { characters?: string[]; character_start_times_seconds?: number[]; character_end_times_seconds?: number[] }
    normalized_alignment?: { characters?: string[]; character_start_times_seconds?: number[]; character_end_times_seconds?: number[] }
  }
  if (!j.audio_base64) throw new Error('ElevenLabs lieferte kein Audio.')
  const a = j.alignment?.characters?.length ? j.alignment : j.normalized_alignment
  const ends = a?.character_end_times_seconds ?? []
  const rawWoerter = woerterAusZeichen(a?.characters ?? [], a?.character_start_times_seconds ?? [], ends)
  const rawAudio: Buffer = Buffer.from(j.audio_base64, 'base64')
  const rawDateiMs = mp3DauerMs(rawAudio)
  const rawAlignmentMs = Math.round((ends.length ? ends[ends.length - 1]! : 0) * 1000) + 40
  const rawDauerMs = Math.max(rawAlignmentMs, rawDateiMs ?? 0)

  // Sprechtempo-Anpassung (FFmpeg atempo ohne Tonhöhenänderung) zwingend VOR den Timestamps für Remotion!
  let finalAudio = rawAudio
  let finalDauerMs = rawDauerMs
  let finalWoerter = rawWoerter
  let tempoApplied: number | undefined

  if (opts.tempo && Number.isFinite(opts.tempo) && opts.tempo > 1.005) {
    const tempoRes = await beschleunigeMp3MitFfmpegAtempo({ mp3: rawAudio, tempo: opts.tempo })
    if (tempoRes.applied) {
      finalAudio = tempoRes.mp3
      const accDateiMs = mp3DauerMs(finalAudio)
      const scaledMs = Math.max(100, Math.round(rawDauerMs / tempoRes.tempo))
      finalDauerMs = accDateiMs ? Math.max(accDateiMs, Math.min(scaledMs + 60, accDateiMs + 40)) : scaledMs
      finalWoerter = skaliereWordTimingsNachAtempo(rawWoerter, rawDauerMs, finalDauerMs)
      tempoApplied = tempoRes.tempo
    }
  }

  const id = randomUUID()
  const pfad = projektPfad(opts.projektId, 'stimme', `${opts.satzId}-${id}.mp3`)
  await ladeHoch(pfad, finalAudio, 'audio/mpeg')
  return {
    id,
    pfad,
    dauerMs: finalDauerMs,
    woerter: finalWoerter,
    tempoApplied,
    fp: stimmeFingerprint(rawText, opts.einstellungen, {
      vorher: opts.vorher,
      nachher: opts.nachher,
      ttsText: opts.ttsText,
      vorherTts: opts.vorherTts,
      nachherTts: opts.nachherTts,
      ticker: opts.ticker,
      companyName: opts.companyName,
      tempo: opts.tempo,
    }),
    erstellt: new Date().toISOString(),
  }
}
