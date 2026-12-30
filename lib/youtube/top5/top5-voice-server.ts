/**
 * Kapitelweise ElevenLabs-v4-Vertonung mit SHA-256 Hash-Caching (`server-only`) für „Top 5 Buy Zone“.
 * 100 % Clean Voice (keine Hintergrundmusik). Speichert lokal + dauerhaft in Supabase Storage.
 */
import 'server-only'

import { existsSync } from 'node:fs'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { requireOwnerUserId } from '@/lib/request-owner'
import { createSupabaseAdmin } from '@/lib/supabase-admin'
import {
  ELEVENLABS_V4_SIMILARITY_DEFAULT,
  elevenLabsModell,
  elevenLabsVoiceSettings,
  pruefePvcVoiceKompatibilitaet,
} from '@/lib/youtube/elevenlabs-modell'
import { bereinigeDisplayText } from '@/lib/youtube/longform-v2/display-text'
import { teileInTtsChunks } from '@/lib/youtube/longform-v2/elevenlabs-cache'
import { berechneKapitelHash, extrahiereHookTestText } from '@/lib/youtube/longform-v2/tts-sanitizer'
import {
  ladeHerunter,
  ladeHoch,
  LONGFORM_BUCKET,
  signiereUrls,
} from '@/lib/youtube/longform/longform-db-server'
import { skaliereWordTimingsNachAtempo, woerterAusZeichen } from '@/lib/youtube/moat-short-voice'
import { bereinigeKonkateniertesMp3, verbindeMp3ChunksSauber } from '@/lib/youtube/mp3-concat'
import { formatiereTop5FuerElevenLabs, top5KapitelStabilityV4 } from '@/lib/youtube/top5/top5-tts'
import type { Top5ChapterPlan, Top5WordTiming } from '@/lib/youtube/top5/top5-types'
import { beschleunigeMp3MitFfmpegAtempo } from '@/lib/youtube/tts-tempo-server'

const TTS_URL = 'https://api.elevenlabs.io/v1/text-to-speech'
const MPEG1_L3_BITRATE = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0]
const MPEG_SAMPLE = [44100, 48000, 32000]

function mp3DauerMs(buf: Buffer): number | null {
  let o = 0
  if (buf.length > 10 && buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) {
    const size = ((buf[6]! & 0x7f) << 21) | ((buf[7]! & 0x7f) << 14) | ((buf[8]! & 0x7f) << 7) | (buf[9]! & 0x7f)
    o = 10 + size
  }
  while (o + 4 < buf.length) {
    if (buf[o] === 0xff && (buf[o + 1]! & 0xe0) === 0xe0) {
      const bitrate = MPEG1_L3_BITRATE[(buf[o + 2]! >> 4) & 0xf]! * 1000
      const sampleRate = MPEG_SAMPLE[(buf[o + 2]! >> 2) & 3]
      if (bitrate > 0 && sampleRate) {
        const ms = Math.round(((buf.length - o) * 8 * 1000) / bitrate)
        if (ms > 200 && ms < 600_000) return ms
      }
    }
    o += 1
    if (o > 64_000) break
  }
  return null
}

export function safeTop5ProjectSlug(projectId: string): string {
  return projectId.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 64) || 'top5-default'
}

export function safeTop5ProjectDir(projectId: string): string {
  return path.join(process.cwd(), 'out', 'top5', safeTop5ProjectSlug(projectId))
}

function safeOwnerId(): string | null {
  try {
    return requireOwnerUserId()
  } catch {
    return null
  }
}

function cloudPaths(owner: string, projectId: string, nummer: number, hash: string) {
  const dir = `${owner}/top5/${safeTop5ProjectSlug(projectId)}/audio`
  return {
    audioPath: `${dir}/ch0${nummer}-${hash}.mp3`,
    metaPath: `${dir}/ch0${nummer}-${hash}.meta.json`,
  }
}

async function synthChunk(opts: {
  text: string
  previousText?: string
  nextText?: string
  apiKey: string
  voiceId: string
  modelId: string
  stability: number
  similarity: number
}): Promise<{ audio: Buffer; words: Top5WordTiming[]; durationMs: number }> {
  const url = `${TTS_URL}/${encodeURIComponent(opts.voiceId)}/with-timestamps?output_format=mp3_44100_128`
  const payload = {
    text: opts.text,
    model_id: opts.modelId,
    voice_settings: elevenLabsVoiceSettings({
      stability: opts.stability,
      similarity: opts.similarity,
      modell: opts.modelId,
    }),
    ...(opts.previousText ? { previous_text: opts.previousText.slice(-260) } : {}),
    ...(opts.nextText ? { next_text: opts.nextText.slice(0, 260) } : {}),
  }

  let lastErr = ''
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'xi-api-key': opts.apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(90_000),
    })
    if (res.ok) {
      const json = (await res.json()) as {
        audio_base64?: string
        alignment?: {
          characters?: string[]
          character_start_times_seconds?: number[]
          character_end_times_seconds?: number[]
        }
      }
      if (!json.audio_base64) throw new Error('ElevenLabs lieferte kein audio_base64.')
      const rawBuf = Buffer.from(json.audio_base64, 'base64')
      const chars = json.alignment?.characters ?? []
      const starts = json.alignment?.character_start_times_seconds ?? []
      const ends = json.alignment?.character_end_times_seconds ?? []
      const words = woerterAusZeichen(chars, starts, ends)
      const alignEndMs = ends.length > 0 ? Math.round((ends[ends.length - 1] ?? 0) * 1000) : 0
      const durationMs = Math.max(mp3DauerMs(rawBuf) ?? 0, alignEndMs, 500)
      return { audio: rawBuf, words, durationMs }
    }
    lastErr = `HTTP ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`
    if (attempt < 2 && (res.status === 429 || res.status >= 500)) {
      await new Promise((r) => setTimeout(r, 1500))
      continue
    }
    break
  }
  throw new Error(`ElevenLabs TTS fehlgeschlagen (${lastErr})`)
}

export async function generiereTop5KapitelStimme(opts: {
  projectId: string
  chapter: Top5ChapterPlan
  previousChapterText?: string
  nextChapterText?: string
  stability?: number
  similarity?: number
  tempo?: 1 | 1.1 | 1.12
  forceRegenerate?: boolean
  hookTestOnly?: boolean
}): Promise<{
  audioBase64: string
  audioPath: string
  audioStoragePath: string | null
  durationMs: number
  wordTimings: Top5WordTiming[]
  textHash: string
  tempoApplied: number
  fromCache: boolean
}> {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim()
  const voiceId = process.env.ELEVENLABS_VOICE_ID?.trim()
  if (!apiKey || !voiceId) {
    throw new Error('ELEVENLABS_API_KEY oder ELEVENLABS_VOICE_ID fehlt in .env.local.')
  }
  const modelId = elevenLabsModell()
  pruefePvcVoiceKompatibilitaet(modelId, voiceId)

  const stability = opts.stability ?? top5KapitelStabilityV4(opts.chapter.id)
  const similarity = opts.similarity ?? ELEVENLABS_V4_SIMILARITY_DEFAULT
  const baseText = opts.hookTestOnly
    ? extrahiereHookTestText(opts.chapter.scriptText).display_text
    : opts.chapter.scriptText
  const ttsText = formatiereTop5FuerElevenLabs(baseText)
  if (!ttsText) throw new Error('Kapiteltext ist leer.')

  const textHash = berechneKapitelHash({
    ttsText,
    voiceId,
    modelId,
    stability,
    similarity,
  })
  const projectDir = safeTop5ProjectDir(opts.projectId)
  const audioDir = path.join(projectDir, 'audio')
  const fileName = `ch0${opts.chapter.nummer}-${textHash}.mp3`
  const metaName = `ch0${opts.chapter.nummer}-${textHash}.meta.json`
  const localAudio = path.join(audioDir, fileName)
  const localMeta = path.join(audioDir, metaName)
  const relAudioPath = `audio/${fileName}`
  const owner = safeOwnerId()
  const cloud = owner ? cloudPaths(owner, opts.projectId, opts.chapter.nummer, textHash) : null

  // Lokaler Cache-Treffer
  if (!opts.forceRegenerate && !opts.hookTestOnly && existsSync(localAudio) && existsSync(localMeta)) {
    const [mp3, metaRaw] = await Promise.all([fs.readFile(localAudio), fs.readFile(localMeta, 'utf8')])
    const cleanMp3 = Buffer.from(bereinigeKonkateniertesMp3(mp3))
    const meta = JSON.parse(metaRaw) as {
      durationMs: number
      wordTimings: Top5WordTiming[]
      tempoApplied?: number
    }
    return {
      audioBase64: cleanMp3.toString('base64'),
      audioPath: relAudioPath,
      audioStoragePath: cloud?.audioPath ?? null,
      durationMs: meta.durationMs,
      wordTimings: meta.wordTimings,
      textHash,
      tempoApplied: meta.tempoApplied ?? 1,
      fromCache: true,
    }
  }

  // Chunkweise synthetisieren (nur innerhalb desselben Kapitels kontextualisieren)
  const chunks = teileInTtsChunks(ttsText, 1200)
  const parts: Buffer[] = []
  const allWords: Top5WordTiming[] = []
  let offsetMs = 0

  for (let i = 0; i < chunks.length; i++) {
    const chunkText = chunks[i]!
    const prev = i > 0 ? chunks[i - 1] : undefined
    const next = i < chunks.length - 1 ? chunks[i + 1] : undefined
    const out = await synthChunk({
      text: chunkText,
      previousText: prev,
      nextText: next,
      apiKey,
      voiceId,
      modelId,
      stability,
      similarity,
    })
    parts.push(out.audio)
    for (const w of out.words) {
      allWords.push({
        text: w.text,
        startMs: w.startMs + offsetMs,
        endMs: w.endMs + offsetMs,
      })
    }
    offsetMs += out.durationMs
  }

  let finalMp3: Buffer = Buffer.from(verbindeMp3ChunksSauber(parts))
  let finalDurationMs = Math.max(mp3DauerMs(finalMp3) ?? 0, offsetMs, 500)
  let finalWords = allWords
  let tempoApplied = 1

  const desiredTempo = opts.tempo ?? 1
  if (desiredTempo > 1.01) {
    try {
      const faster = await beschleunigeMp3MitFfmpegAtempo({ mp3: finalMp3, tempo: desiredTempo })
      if (faster.applied && faster.mp3.length > 500) {
        const rawDurationMs = finalDurationMs
        finalMp3 = Buffer.from(faster.mp3)
        finalDurationMs = Math.round(rawDurationMs / faster.tempo)
        finalWords = skaliereWordTimingsNachAtempo(finalWords, rawDurationMs, finalDurationMs)
        tempoApplied = faster.tempo
      }
    } catch {
      /* Fallback: Remotion skaliert via playbackRate */
    }
  }

  if (!opts.hookTestOnly) {
    await fs.mkdir(audioDir, { recursive: true }).catch(() => undefined)
    await fs.writeFile(localAudio, finalMp3).catch(() => undefined)
    await fs
      .writeFile(
        localMeta,
        JSON.stringify({
          durationMs: finalDurationMs,
          wordTimings: finalWords,
          displayText: bereinigeDisplayText(opts.chapter.scriptText),
          tempoApplied,
        }),
        'utf8',
      )
      .catch(() => undefined)

    if (cloud) {
      await Promise.all([
        ladeHoch(cloud.audioPath, finalMp3, 'audio/mpeg').catch(() => undefined),
        ladeHoch(
          cloud.metaPath,
          Buffer.from(
            JSON.stringify({
              durationMs: finalDurationMs,
              wordTimings: finalWords,
              tempoApplied,
            }),
            'utf8',
          ),
          'application/json',
        ).catch(() => undefined),
      ])
    }
  }

  return {
    audioBase64: finalMp3.toString('base64'),
    audioPath: relAudioPath,
    audioStoragePath: opts.hookTestOnly ? null : cloud?.audioPath ?? null,
    durationMs: finalDurationMs,
    wordTimings: finalWords,
    textHash,
    tempoApplied,
    fromCache: false,
  }
}

export async function ladeGecachteTop5Stimmen(opts: {
  projectId: string
  chapters: Top5ChapterPlan[]
}): Promise<
  Record<
    string,
    {
      available: boolean
      url: string | null
      audioStoragePath: string | null
      durationMs: number | null
      wordTimings: Top5WordTiming[]
      tempoApplied: number | null
    }
  >
> {
  const out: Record<
    string,
    {
      available: boolean
      url: string | null
      audioStoragePath: string | null
      durationMs: number | null
      wordTimings: Top5WordTiming[]
      tempoApplied: number | null
    }
  > = {}
  const owner = safeOwnerId()
  const storagePaths = opts.chapters
    .map((c) => c.audioStoragePath)
    .filter((p): p is string => Boolean(p))

  const signed: Record<string, string> =
    owner && storagePaths.length > 0 ? await signiereUrls(storagePaths).catch(() => ({})) : {}

  for (const ch of opts.chapters) {
    const sp = ch.audioStoragePath
    if (sp && signed[sp]) {
      let dur = ch.durationMs
      let wt = ch.wordTimings
      let tempoApplied: number | null = ch.tempoApplied ?? null
      const metaPath = sp.replace(/\.mp3$/i, '.meta.json')
      if ((!dur || tempoApplied == null) && owner) {
        try {
          const metaBuf = await ladeHerunter(metaPath)
          if (metaBuf) {
            const parsed = JSON.parse(metaBuf.toString('utf8')) as {
              durationMs?: number
              wordTimings?: Top5WordTiming[]
              tempoApplied?: number
            }
            if (!dur && parsed.durationMs) dur = parsed.durationMs
            if ((!wt || wt.length === 0) && Array.isArray(parsed.wordTimings)) wt = parsed.wordTimings
            if (tempoApplied == null && typeof parsed.tempoApplied === 'number') {
              tempoApplied = parsed.tempoApplied
            }
          }
        } catch {
          /* ignore */
        }
      }
      out[ch.id] = {
        available: true,
        url: signed[sp] ?? null,
        audioStoragePath: sp,
        durationMs: dur,
        wordTimings: wt,
        tempoApplied,
      }
      continue
    }

    if (ch.audioPath && !/^(https?:|blob:|data:)/i.test(ch.audioPath)) {
      const full = path.join(safeTop5ProjectDir(opts.projectId), ch.audioPath)
      if (existsSync(full)) {
        out[ch.id] = {
          available: true,
          url: null,
          audioStoragePath: ch.audioStoragePath ?? null,
          durationMs: ch.durationMs,
          wordTimings: ch.wordTimings,
          tempoApplied: ch.tempoApplied ?? null,
        }
        continue
      }
    }
    out[ch.id] = {
      available: false,
      url: null,
      audioStoragePath: null,
      durationMs: null,
      wordTimings: [],
      tempoApplied: null,
    }
  }

  // Sicherstellen, dass Supabase-Bucket erreichbar bleibt (kein unused import)
  void createSupabaseAdmin
  void LONGFORM_BUCKET
  return out
}
