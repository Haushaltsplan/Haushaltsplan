/**
 * Ein ElevenLabs-Aufruf pro Satz. previous_text/next_text halten die Betonung über Satzgrenzen stimmig,
 * deshalb lässt sich jeder Satz einzeln neu erzeugen, ohne dass er im Video fremd klingt.
 */
import 'server-only'

import { createHash, randomUUID } from 'node:crypto'
import { elevenLabsModell, elevenLabsVoiceSettings } from '@/lib/youtube/elevenlabs-modell'
import { formatiereFuerElevenLabs } from '@/lib/youtube/longform-v2/tts-sanitizer'
import { woerterAusZeichen } from '@/lib/youtube/moat-short-voice'
import { ladeHoch, projektPfad } from '@/lib/youtube/longform/longform-db-server'
import type { LongformStimmeEinstellungen, LongformTake } from '@/lib/youtube/longform/longform-types'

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

export function normiereEinstellungen(e: Partial<LongformStimmeEinstellungen> | null | undefined, basis: LongformStimmeEinstellungen): LongformStimmeEinstellungen {
  return {
    stability: klemme(Number(e?.stability), 0, 1, basis.stability),
    similarity: klemme(Number(e?.similarity), 0, 1, basis.similarity),
    style: klemme(Number(e?.style), 0, 1, basis.style),
    speed: klemme(Number(e?.speed), 0.7, 1.2, basis.speed),
  }
}

export function stimmeFingerprint(text: string, e: LongformStimmeEinstellungen, kontext: { vorher: string; nachher: string }): string {
  const tts = formatiereFuerElevenLabs(text)
  const prev = kontext.vorher.trim() ? formatiereFuerElevenLabs(kontext.vorher.trim()).slice(-200) : ''
  const next = kontext.nachher.trim() ? formatiereFuerElevenLabs(kontext.nachher.trim()).slice(0, 200) : ''
  return createHash('sha1')
    .update(JSON.stringify(['tts-v2', tts, e, prev, next, elevenLabsModell(), process.env.ELEVENLABS_VOICE_ID ?? '']))
    .digest('hex')
    .slice(0, 16)
}

export async function sprichSatz(opts: {
  projektId: string
  satzId: string
  text: string
  vorher: string
  nachher: string
  einstellungen: LongformStimmeEinstellungen
}): Promise<LongformTake> {
  const key = process.env.ELEVENLABS_API_KEY?.trim()
  const voice = process.env.ELEVENLABS_VOICE_ID?.trim()
  if (!key || !voice) throw new Error('ELEVENLABS_API_KEY oder ELEVENLABS_VOICE_ID fehlt.')
  const rawText = opts.text.trim()
  if (rawText.length < 2) throw new Error('Leerer Satz.')
  const ttsText = formatiereFuerElevenLabs(rawText) || rawText
  const prevTts = opts.vorher.trim() ? formatiereFuerElevenLabs(opts.vorher.trim()).slice(-600) : ''
  const nextTts = opts.nachher.trim() ? formatiereFuerElevenLabs(opts.nachher.trim()).slice(0, 600) : ''

  const body: Record<string, unknown> = {
    text: ttsText,
    model_id: elevenLabsModell(),
    voice_settings: elevenLabsVoiceSettings({
      stability: opts.einstellungen.stability,
      similarity: opts.einstellungen.similarity,
      style: opts.einstellungen.style,
      speed: opts.einstellungen.speed,
    }),
    language_code: 'en',
  }
  if (prevTts) body.previous_text = prevTts
  if (nextTts) body.next_text = nextTts

  const url = `${TTS_URL}/${encodeURIComponent(voice)}/with-timestamps?output_format=mp3_44100_192`
  const kopf = { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' }
  let res = await fetch(url, { method: 'POST', headers: kopf, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) })
  if (!res.ok && res.status === 400) {
    // Fallback: ohne language_code / mit 128 kbps (manche Modelle/Plan-Kombi).
    delete body.language_code
    res = await fetch(url.replace('mp3_44100_192', 'mp3_44100_128'), { method: 'POST', headers: kopf, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) })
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
  const woerter = woerterAusZeichen(a?.characters ?? [], a?.character_start_times_seconds ?? [], ends)
  const audio = Buffer.from(j.audio_base64, 'base64')
  const dateiMs = mp3DauerMs(audio)
  const alignmentMs = Math.round((ends.length ? ends[ends.length - 1]! : 0) * 1000) + 40
  const dauerMs = Math.max(alignmentMs, dateiMs ?? 0)

  const id = randomUUID()
  const pfad = projektPfad(opts.projektId, 'stimme', `${opts.satzId}-${id}.mp3`)
  await ladeHoch(pfad, audio, 'audio/mpeg')
  return {
    id,
    pfad,
    dauerMs,
    woerter,
    fp: stimmeFingerprint(rawText, opts.einstellungen, { vorher: opts.vorher, nachher: opts.nachher }),
    erstellt: new Date().toISOString(),
  }
}
