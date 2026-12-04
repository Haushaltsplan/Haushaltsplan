/**
 * Kapitelweises ElevenLabs Hash-Caching für die 15-Minuten-Pipeline (GEMINI.md).
 *
 * - Nutzt `eleven_v4` (Stability + Similarity) über `/with-timestamps`.
 * - Berechnet SHA-256 über `ttsText` + Voice-ID + Modell + Settings.
 * - Unveränderte Kapitel werden 100 % aus dem lokalen Cache (`out/longform/<TICKER>/audio/`) wiederverwendet.
 * - Kapitel > 4.200 Zeichen werden automatisch satzsauber gechunkt und nahtlos mit korrigierten Timestamps zusammengefügt.
 */
import { existsSync } from 'node:fs'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { elevenLabsModell, elevenLabsVoiceSettings } from '@/lib/youtube/elevenlabs-modell'
import { woerterAusZeichen } from '@/lib/youtube/moat-short-voice'
import { berechneKapitelHash, formatiereFuerElevenLabs, pruefeTtsSanity } from '@/lib/youtube/longform-v2/tts-sanitizer'
import { CHAPTER_GAP_MS, type KapitelPlan, type VideoPlan, type WordTiming } from '@/lib/youtube/longform-v2/types'

const MPEG1_L3_BITRATE = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0]
const MPEG_SAMPLE = [44100, 48000, 32000]

/** Dauer einer CBR-MP3 aus dem ersten Frame und der Dateigröße (ohne server-only Import). */
function mp3DauerMs(buf: Buffer): number | null {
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
        if (ms > 200 && ms < 600_000) return ms
      }
    }
    o += 1
    if (o > 64_000) break
  }
  return null
}

const TTS_URL = 'https://api.elevenlabs.io/v1/text-to-speech'
const MAX_CHUNK_CHARS = 4200
const DEFAULT_STABILITY = 0.42
const DEFAULT_SIMILARITY = 0.8

/** Teilt sehr lange Kapitel (> 4.200 Zeichen) sauber an Satzgrenzen. */
export function teileInTtsChunks(text: string, maxChars = MAX_CHUNK_CHARS): string[] {
  const clean = text.trim()
  if (clean.length <= maxChars) return [clean]
  const sentences = clean.split(/(?<=[.!?])\s+/).filter(Boolean)
  const chunks: string[] = []
  let current = ''
  for (const s of sentences) {
    if (!current) {
      current = s
    } else if (current.length + 1 + s.length <= maxChars) {
      current += ` ${s}`
    } else {
      chunks.push(current)
      current = s
    }
  }
  if (current) chunks.push(current)
  return chunks
}

/** Entfernt einen führenden ID3v2-Tag beim Konkatenieren mehrerer MP3-Chunks. */
function ohneId3Header(buf: Buffer): Buffer {
  if (buf.length > 10 && buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) {
    const size = ((buf[6]! & 0x7f) << 21) | ((buf[7]! & 0x7f) << 14) | ((buf[8]! & 0x7f) << 7) | (buf[9]! & 0x7f)
    return buf.subarray(Math.min(buf.length, 10 + size))
  }
  return buf
}

async function rufeElevenLabsChunk(opts: {
  text: string
  previousText?: string
  nextText?: string
  apiKey: string
  voiceId: string
  modelId: string
  stability: number
  similarity: number
}): Promise<{ mp3: Buffer; durationMs: number; wordTimings: WordTiming[] }> {
  const body: Record<string, unknown> = {
    text: opts.text,
    model_id: opts.modelId,
    voice_settings: elevenLabsVoiceSettings({
      stability: opts.stability,
      similarity: opts.similarity,
    }),
    language_code: 'en',
  }
  if (opts.previousText?.trim()) body.previous_text = opts.previousText.trim().slice(-600)
  if (opts.nextText?.trim()) body.next_text = opts.nextText.trim().slice(0, 600)

  const url = `${TTS_URL}/${encodeURIComponent(opts.voiceId)}/with-timestamps?output_format=mp3_44100_192`
  const headers = { 'xi-api-key': opts.apiKey, 'Content-Type': 'application/json', Accept: 'application/json' }

  let res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(120_000) })
  if (!res.ok && res.status === 400) {
    delete body.language_code
    res = await fetch(url.replace('mp3_44100_192', 'mp3_44100_128'), {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    })
  }
  if (!res.ok) {
    throw new Error(`ElevenLabs ${res.status}: ${(await res.text()).slice(0, 260)}`)
  }
  const j = (await res.json()) as {
    audio_base64?: string
    alignment?: { characters?: string[]; character_start_times_seconds?: number[]; character_end_times_seconds?: number[] }
    normalized_alignment?: { characters?: string[]; character_start_times_seconds?: number[]; character_end_times_seconds?: number[] }
  }
  if (!j.audio_base64) throw new Error('ElevenLabs lieferte kein Audio.')

  const align = j.alignment?.characters?.length ? j.alignment : j.normalized_alignment
  const ends = align?.character_end_times_seconds ?? []
  const wordTimings = woerterAusZeichen(align?.characters ?? [], align?.character_start_times_seconds ?? [], ends)
  const mp3 = Buffer.from(j.audio_base64, 'base64')
  const fileMs = mp3DauerMs(mp3)
  const alignMs = Math.round((ends.length ? ends[ends.length - 1]! : 0) * 1000) + 60
  const durationMs = Math.max(alignMs, fileMs ?? 0)
  return { mp3, durationMs, wordTimings }
}

export type VertonungErgebnis = {
  generated: number
  reused: number
  totalDurationMs: number
}

/**
 * Vertont alle Kapitel im `VideoPlan` mit kapitelweisem Hash-Caching.
 * Aktualisiert `ttsText`, `textHash`, `audioPath`, `durationMs`, `wordTimings` und `youtubeChapters`.
 */
export async function vertoneVideoPlanMitCache(opts: {
  plan: VideoPlan
  projectDir: string
  stability?: number
  similarity?: number
  force?: boolean
}): Promise<VertonungErgebnis> {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim()
  const voiceId = process.env.ELEVENLABS_VOICE_ID?.trim()
  if (!apiKey || !voiceId) {
    throw new Error('ELEVENLABS_API_KEY oder ELEVENLABS_VOICE_ID fehlt in .env.local.')
  }
  const modelId = elevenLabsModell()
  const stability = opts.stability ?? DEFAULT_STABILITY
  const similarity = opts.similarity ?? DEFAULT_SIMILARITY

  const audioDir = path.join(opts.projectDir, 'audio')
  await fs.mkdir(audioDir, { recursive: true })

  let generated = 0
  let reused = 0

  for (let i = 0; i < opts.plan.chapters.length; i++) {
    const ch = opts.plan.chapters[i]!
    const prevCh = opts.plan.chapters[i - 1]
    const nextCh = opts.plan.chapters[i + 1]

    // Immer frischen ElevenLabs-Sanity-Check aus aktuellem (evtl. manuell editiertem) scriptText berechnen
    ch.ttsText = formatiereFuerElevenLabs(ch.scriptText)
    const sanityIssues = pruefeTtsSanity(ch.ttsText)
    if (sanityIssues.length) {
      ch.warnings = [
        ...(ch.warnings ?? []).filter((w) => !w.startsWith('[TTS]')),
        ...sanityIssues.map((x) => `[TTS] ${x.reason}: "${x.token}"`),
      ]
    }

    const hash = berechneKapitelHash({ ttsText: ch.ttsText, voiceId, modelId, stability, similarity })
    const relAudio = `audio/ch0${ch.nummer}-${hash}.mp3`
    const absAudio = path.join(opts.projectDir, relAudio)

    const cacheHit =
      !opts.force &&
      ch.textHash === hash &&
      ch.audioPath === relAudio &&
      ch.durationMs != null &&
      ch.durationMs > 500 &&
      ch.wordTimings.length > 0 &&
      existsSync(absAudio)

    if (cacheHit) {
      reused += 1
      process.stdout.write(`  [Cache HIT]  Kapitel ${ch.nummer} (${ch.titel}) -> ${relAudio} (${(ch.durationMs! / 1000).toFixed(1)}s)\n`)
      continue
    }

    process.stdout.write(`  [ElevenLabs] Kapitel ${ch.nummer} (${ch.titel}) [${ch.ttsText.length} Zeichen]...\n`)
    const chunks = teileInTtsChunks(ch.ttsText)
    const buffers: Buffer[] = []
    const allWords: WordTiming[] = []
    let offsetMs = 0

    for (let c = 0; c < chunks.length; c++) {
      const chunkText = chunks[c]!
      const prevContext = c > 0 ? chunks[c - 1] : prevCh?.ttsText
      const nextContext = c < chunks.length - 1 ? chunks[c + 1] : nextCh?.ttsText
      const res = await rufeElevenLabsChunk({
        text: chunkText,
        previousText: prevContext,
        nextText: nextContext,
        apiKey,
        voiceId,
        modelId,
        stability,
        similarity,
      })
      buffers.push(c === 0 ? res.mp3 : ohneId3Header(res.mp3))
      for (const w of res.wordTimings) {
        allWords.push({
          text: w.text,
          startMs: w.startMs + offsetMs,
          endMs: w.endMs + offsetMs,
        })
      }
      offsetMs += res.durationMs
    }

    const combined = Buffer.concat(buffers)
    await fs.writeFile(absAudio, combined)

    ch.textHash = hash
    ch.audioPath = relAudio
    ch.durationMs = offsetMs
    ch.wordTimings = allWords
    generated += 1
    process.stdout.write(`               -> gespeichert: ${relAudio} (${(offsetMs / 1000).toFixed(1)}s, ${allWords.length} Wörter)\n`)
  }

  // Exakte YouTube-Kapitel-Timestamps aus echten Audio-Dauern berechnen
  const timestamps = berechneYoutubeKapitelTimestamps(opts.plan.chapters)
  opts.plan.youtubeChapters = timestamps
  opts.plan.youtubeMeta.description = aktualisiereBeschreibungMitKapiteln(opts.plan)
  opts.plan.updatedAt = new Date().toISOString()

  const totalDurationMs = opts.plan.chapters.reduce((sum, ch) => sum + (ch.durationMs ?? 0), 0)
  return { generated, reused, totalDurationMs }
}

export function formatiereTimestamp(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  const m = Math.floor(s / 60)
  const rem = s % 60
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
}

/**
 * Berechnet die YouTube-Kapitel-Timestamps (immer startend bei 00:00).
 * Berücksichtigt die kurze Atempause zwischen Kapiteln (GAP_MS = 400ms, konsistent zur Remotion-Timeline).
 */
export { CHAPTER_GAP_MS }

export function berechneYoutubeKapitelTimestamps(chapters: KapitelPlan[]): { timestamp: string; title: string }[] {
  let cursorMs = 0
  return chapters.map((ch, idx) => {
    const ts = idx === 0 ? '00:00' : formatiereTimestamp(cursorMs / 1000)
    const dur = ch.durationMs ?? Math.round((ch.wordCount / 2.55) * 1000)
    cursorMs += dur + CHAPTER_GAP_MS
    return { timestamp: ts, title: ch.titel }
  })
}

export function aktualisiereBeschreibungMitKapiteln(plan: VideoPlan): string {
  const chapterLines = plan.youtubeChapters.map((c) => `${c.timestamp} ${c.title}`).join('\n')
  const disclosure =
    plan.owned === true
      ? `Disclosure: I currently own shares of ${plan.companyName} (${plan.ticker}).`
      : plan.owned === false
        ? `Disclosure: I do not currently own shares of ${plan.companyName} (${plan.ticker}).`
        : ''

  return [
    `${plan.companyName} (${plan.ticker}) — Complete 10-Year Fundamental Stock Analysis.`,
    '',
    plan.openLoopQuestion,
    '',
    'Chapters:',
    chapterLines,
    '',
    'Data Sources: SEC EDGAR 10-K/10-Q filings (edgartools) & historical market data.',
    disclosure,
    'Disclaimer: This video is for informational and educational purposes only and does not constitute financial advice.',
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n')
}
