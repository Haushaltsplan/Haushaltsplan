/**
 * Kapitelweise ElevenLabs-Vertonung mit SHA-256 Hash-Caching (`server-only`) für Quarterly Earnings.
 * Speichert MP3 + Word-Timing-Metadaten lokal unter `out/earnings/<projectId>/audio/`,
 * damit sowohl Remotion CLI (via `audioPath`) als auch der Browser-Player (`audioBase64`) exakt synchron laufen.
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
import { beschleunigeMp3MitFfmpegAtempo } from '@/lib/youtube/tts-tempo-server'
import { earningsKapitelStabilityV4, formatiereEarningsFuerElevenLabs } from '@/lib/youtube/earnings/earnings-tts'
import type { EarningsChapterPlan, EarningsWordTiming } from '@/lib/youtube/earnings/earnings-types'

const TTS_URL = 'https://api.elevenlabs.io/v1/text-to-speech'
const DEFAULT_SIMILARITY = ELEVENLABS_V4_SIMILARITY_DEFAULT

export { earningsKapitelStabilityV4 }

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

function ohneId3Header(buf: Buffer): Buffer {
  if (buf.length > 10 && buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) {
    const size = ((buf[6]! & 0x7f) << 21) | ((buf[7]! & 0x7f) << 14) | ((buf[8]! & 0x7f) << 7) | (buf[9]! & 0x7f)
    return buf.subarray(Math.min(buf.length, 10 + size))
  }
  return buf
}

export function safeEarningsProjectSlug(projectId: string): string {
  return projectId.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 64) || 'earnings-default'
}

export function safeEarningsProjectDir(projectId: string): string {
  return path.join(process.cwd(), 'out', 'earnings', safeEarningsProjectSlug(projectId))
}

function safeOwnerId(): string | null {
  try {
    return requireOwnerUserId()
  } catch {
    return null
  }
}

function earningsCloudFolder(owner: string, projectId: string): string {
  return `${owner}/earnings/${safeEarningsProjectSlug(projectId)}/audio`
}

function earningsCloudPaths(owner: string, projectId: string, nummer: number, hash: string) {
  const dir = earningsCloudFolder(owner, projectId)
  return {
    audioPath: `${dir}/ch0${nummer}-${hash}.mp3`,
    metaPath: `${dir}/ch0${nummer}-${hash}.meta.json`,
  }
}

async function signiereSingleAudio(pfad: string | null): Promise<string | null> {
  if (!pfad) return null
  try {
    const urls = await signiereUrls([pfad])
    return urls[pfad] ?? null
  } catch {
    return null
  }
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
  cloneStrength?: number | null
}): Promise<{ mp3: Buffer; durationMs: number; wordTimings: EarningsWordTiming[] }> {
  const voiceSettings = elevenLabsVoiceSettings({
    stability: opts.stability,
    similarity: opts.similarity,
    cloneStrength: opts.cloneStrength,
  })
  const body: Record<string, unknown> = {
    text: opts.text,
    model_id: opts.modelId,
    voice_settings: voiceSettings,
    language_code: 'en',
  }
  if (opts.previousText?.trim()) body.previous_text = opts.previousText.trim().slice(-600)
  if (opts.nextText?.trim()) body.next_text = opts.nextText.trim().slice(0, 600)

  const url = `${TTS_URL}/${encodeURIComponent(opts.voiceId)}/with-timestamps?output_format=mp3_44100_192`
  const headers = { 'xi-api-key': opts.apiKey, 'Content-Type': 'application/json', Accept: 'application/json' }

  let res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(120_000) })
  if (!res.ok && res.status === 400 && 'clone_strength' in voiceSettings) {
    delete voiceSettings.clone_strength
    res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(120_000) })
  }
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
  let wordTimings = woerterAusZeichen(align?.characters ?? [], align?.character_start_times_seconds ?? [], ends)
  const mp3 = Buffer.from(j.audio_base64, 'base64')
  const fileMs = mp3DauerMs(mp3)
  const rawAlignMs = Math.round((ends.length ? ends[ends.length - 1]! : 0) * 1000) + 60

  // Falls ElevenLabs am Chunk-Ende über den letzten Text-Token hinaus spricht, Timing sauber kappen
  const normTok = (w: string) => w.toLowerCase().replace(/[^a-z0-9]/g, '')
  const inputWords = opts.text.split(/\s+/).map(normTok).filter(Boolean)
  let cleanDurationMs = Math.max(rawAlignMs, fileMs ?? 0)
  if (wordTimings.length >= 6 && inputWords.length >= 4) {
    const lastTwo = inputWords.slice(-2)
    for (let i = wordTimings.length - 1; i >= Math.max(1, wordTimings.length - 12); i--) {
      if (normTok(wordTimings[i]!.text) === lastTwo[1] && normTok(wordTimings[i - 1]!.text) === lastTwo[0]) {
        if (i < wordTimings.length - 1) {
          wordTimings = wordTimings.slice(0, i + 1)
          cleanDurationMs = Math.round(wordTimings[i]!.endMs + 120)
        }
        break
      }
    }
  }
  return { mp3, durationMs: cleanDurationMs, wordTimings }
}

export async function vertoneEarningsKapitelMitCache(opts: {
  projectId: string
  chapter: EarningsChapterPlan
  prevTtsText?: string
  nextTtsText?: string
  stability?: number
  similarity?: number
  atempo?: number
  hookTest?: boolean
  tickerMap?: Record<string, string>
  force?: boolean
}): Promise<{
  chapter: EarningsChapterPlan
  audioBase64: string
  audioUrl?: string | null
  cacheHit: boolean
}> {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim()
  const voiceId = process.env.ELEVENLABS_VOICE_ID?.trim()
  if (!apiKey || !voiceId) {
    throw new Error('ELEVENLABS_API_KEY oder ELEVENLABS_VOICE_ID fehlt in .env.local.')
  }

  const modelId = elevenLabsModell()
  const stability = earningsKapitelStabilityV4(opts.chapter.id, opts.stability)
  const similarity = opts.similarity ?? DEFAULT_SIMILARITY
  const cloneStrength = await pruefePvcVoiceKompatibilitaet(voiceId, apiKey)
  const requestedAtempo =
    opts.atempo != null && Number.isFinite(opts.atempo) && opts.atempo > 1.01
      ? Math.round(Math.min(1.25, opts.atempo) * 100) / 100
      : 1

  const baseDisplay = bereinigeDisplayText(opts.chapter.displayText ?? opts.chapter.scriptText)
  const candidateTts = opts.chapter.ttsText?.trim() ?? ''
  const useExistingTtsTags =
    candidateTts.length > 0 &&
    /\[[^\]]{1,32}\]/.test(candidateTts) &&
    Math.abs(bereinigeDisplayText(candidateTts).length - baseDisplay.length) <= Math.max(40, baseDisplay.length * 0.25)
  const rawForTts = useExistingTtsTags ? candidateTts : opts.chapter.scriptText

  const fullTtsText = formatiereEarningsFuerElevenLabs(rawForTts, {
    tickerMap: opts.tickerMap,
    preserveAudioTags: true,
  })
  const ttsText = opts.hookTest
    ? formatiereEarningsFuerElevenLabs(extrahiereHookTestText(fullTtsText, { targetSeconds: 30 }).tts_text, {
        tickerMap: opts.tickerMap,
        preserveAudioTags: true,
      })
    : fullTtsText
  const hash = berechneKapitelHash({
    ttsText,
    voiceId,
    modelId,
    stability,
    similarity,
    tempo: requestedAtempo > 1 ? requestedAtempo : 1,
  })
  const filePrefix = opts.hookTest ? `hook-test-ch0${opts.chapter.nummer}` : `ch0${opts.chapter.nummer}`
  const relAudio = `audio/${filePrefix}-${hash}.mp3`
  const projectDir = safeEarningsProjectDir(opts.projectId)
  const absAudio = path.join(projectDir, relAudio)
  const absMeta = path.join(projectDir, `audio/${filePrefix}-${hash}.meta.json`)

  const owner = safeOwnerId()
  const cloud = !opts.hookTest && owner ? earningsCloudPaths(owner, opts.projectId, opts.chapter.nummer, hash) : null

  if (!opts.force && existsSync(absAudio) && existsSync(absMeta)) {
    try {
      const [mp3Buf, metaRaw] = await Promise.all([fs.readFile(absAudio), fs.readFile(absMeta, 'utf8')])
      const meta = JSON.parse(metaRaw) as {
        durationMs: number
        wordTimings: EarningsWordTiming[]
        tempoApplied?: number
      }
      if (mp3Buf.length > 500 && meta.durationMs > 500) {
        let storagePath: string | null = opts.chapter.audioStoragePath ?? null
        if (cloud) {
          try {
            const existingCloud = await ladeHerunter(cloud.audioPath)
            if (!existingCloud || existingCloud.length < 500) {
              await Promise.all([
                ladeHoch(cloud.audioPath, mp3Buf, 'audio/mpeg'),
                ladeHoch(cloud.metaPath, metaRaw, 'application/json'),
              ])
            }
            storagePath = cloud.audioPath
          } catch {
            /* Offline-Fallback */
          }
        }
        const audioUrl = await signiereSingleAudio(storagePath)
        return {
          chapter: {
            ...opts.chapter,
            ttsText,
            textHash: hash,
            audioPath: relAudio,
            audioStoragePath: storagePath,
            audioUrl,
            tempoApplied: meta.tempoApplied ?? (requestedAtempo > 1 ? requestedAtempo : undefined),
            durationMs: meta.durationMs,
            wordTimings: meta.wordTimings ?? [],
          },
          audioBase64: mp3Buf.toString('base64'),
          audioUrl,
          cacheHit: true,
        }
      }
    } catch {
      /* Cache defekt -> Cloud oder ElevenLabs nutzen */
    }
  }

  // Supabase-Cloud-Cache ($0, überlebt Reload & Vercel-Serverless)
  if (!opts.force && cloud) {
    try {
      const [mp3Buf, metaBuf] = await Promise.all([ladeHerunter(cloud.audioPath), ladeHerunter(cloud.metaPath)])
      if (mp3Buf && mp3Buf.length > 500 && metaBuf && metaBuf.length > 2) {
        const meta = JSON.parse(metaBuf.toString('utf8')) as {
          durationMs: number
          wordTimings: EarningsWordTiming[]
          tempoApplied?: number
        }
        if (meta.durationMs > 500) {
          await fs
            .mkdir(path.dirname(absAudio), { recursive: true })
            .then(() => Promise.all([fs.writeFile(absAudio, mp3Buf), fs.writeFile(absMeta, metaBuf)]))
            .catch(() => undefined)
          const audioUrl = await signiereSingleAudio(cloud.audioPath)
          return {
            chapter: {
              ...opts.chapter,
              ttsText,
              textHash: hash,
              audioPath: relAudio,
              audioStoragePath: cloud.audioPath,
              audioUrl,
              tempoApplied: meta.tempoApplied ?? (requestedAtempo > 1 ? requestedAtempo : undefined),
              durationMs: meta.durationMs,
              wordTimings: meta.wordTimings ?? [],
            },
            audioBase64: mp3Buf.toString('base64'),
            audioUrl,
            cacheHit: true,
          }
        }
      }
    } catch {
      /* Cloud-Cache nicht gefunden -> neu vertonen */
    }
  }

  const chunks = teileInTtsChunks(ttsText)
  const buffers: Buffer[] = []
  let allWords: EarningsWordTiming[] = []
  let offsetMs = 0

  for (let c = 0; c < chunks.length; c++) {
    const chunkText = chunks[c]!
    // Nur innerhalb desselben Kapitels kontextualisieren, damit ElevenLabs nie Sätze des Folgekapitels einspricht
    const prevContext = c > 0 ? chunks[c - 1] : undefined
    const nextContext = c < chunks.length - 1 ? chunks[c + 1] : undefined
    const res = await rufeElevenLabsChunk({
      text: chunkText,
      previousText: prevContext,
      nextText: nextContext,
      apiKey,
      voiceId,
      modelId,
      stability,
      similarity,
      cloneStrength,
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

  let combined = Buffer.concat(buffers)
  let tempoApplied: number | undefined
  if (requestedAtempo > 1.01) {
    const accelerated = await beschleunigeMp3MitFfmpegAtempo({ mp3: combined, tempo: requestedAtempo })
    if (accelerated.applied && accelerated.tempo > 1.01) {
      const rawMs = offsetMs
      combined = Buffer.from(accelerated.mp3)
      tempoApplied = accelerated.tempo
      const actualMs = mp3DauerMs(combined) ?? Math.max(100, Math.round(rawMs / accelerated.tempo))
      allWords = skaliereWordTimingsNachAtempo(allWords, rawMs, actualMs)
      offsetMs = actualMs
    }
  }
  const metaJson = JSON.stringify({ durationMs: offsetMs, wordTimings: allWords, tempoApplied })

  // Lokal cachen, wenn Dateisystem beschreibbar ist (auf Vercel schreibgeschützt -> kein Abbruch)
  try {
    await fs.mkdir(path.dirname(absAudio), { recursive: true })
    await fs.writeFile(absAudio, combined)
    await fs.writeFile(absMeta, metaJson, 'utf8')
  } catch (e) {
    console.warn('[earnings-voice] Lokaler Audio-Cache nicht beschreibbar:', e)
  }

  let storagePath: string | null = null
  if (cloud) {
    try {
      await Promise.all([
        ladeHoch(cloud.audioPath, combined, 'audio/mpeg'),
        ladeHoch(cloud.metaPath, metaJson, 'application/json'),
      ])
      storagePath = cloud.audioPath
    } catch (e) {
      console.warn('[earnings-voice] Cloud-Audio-Cache Upload fehlgeschlagen:', e)
    }
  }
  const audioUrl = await signiereSingleAudio(storagePath)

  return {
    chapter: {
      ...opts.chapter,
      ttsText,
      textHash: hash,
      audioPath: relAudio,
      audioStoragePath: storagePath,
      audioUrl,
      tempoApplied,
      durationMs: offsetMs,
      wordTimings: allWords,
    },
    audioBase64: combined.toString('base64'),
    audioUrl,
    cacheHit: false,
  }
}

export type RestoredEarningsVoice = {
  available: boolean
  url?: string
  audioBase64?: string
  audioStoragePath?: string
}

/**
 * Stellt vorhandene Kapitel-Stimmen nach Page-Reload oder Vercel-Redeploy aus Supabase Storage
 * (oder lokalem Disk-Cache) ohne ElevenLabs-Kosten wieder her.
 */
export async function ladeGecachteEarningsStimmen(opts: {
  projectId: string
  chapters: EarningsChapterPlan[]
}): Promise<Record<string, RestoredEarningsVoice>> {
  const out: Record<string, RestoredEarningsVoice> = {}
  const owner = safeOwnerId()
  const cloudFolder = owner ? earningsCloudFolder(owner, opts.projectId) : null

  const availableCloudFiles = new Set<string>()
  if (cloudFolder) {
    try {
      const { data } = await createSupabaseAdmin()
        .storage.from(LONGFORM_BUCKET)
        .list(cloudFolder, { limit: 200 })
      for (const item of (data ?? []) as { name: string; metadata?: { size?: number } | null }[]) {
        if (!item.name.endsWith('.mp3')) continue
        if (item.metadata?.size != null && item.metadata.size < 500) continue
        availableCloudFiles.add(`${cloudFolder}/${item.name}`)
      }
    } catch {
      /* Cloud-Liste nicht verfügbar */
    }
  }

  const matchedCloudPaths: Record<string, string> = {}
  for (const ch of opts.chapters) {
    const candidates: string[] = []
    if (owner && ch.audioStoragePath && ch.audioStoragePath.startsWith(`${owner}/`)) {
      candidates.push(ch.audioStoragePath)
    }
    if (owner && ch.textHash) {
      candidates.push(earningsCloudPaths(owner, opts.projectId, ch.nummer, ch.textHash).audioPath)
    }
    if (cloudFolder && ch.audioPath && /^audio\/[A-Za-z0-9._-]+\.mp3$/i.test(ch.audioPath)) {
      const file = ch.audioPath.replace(/^audio\//i, '')
      candidates.push(`${cloudFolder}/${file}`)
    }

    const hit = candidates.find((c) => availableCloudFiles.has(c))
    if (hit) {
      matchedCloudPaths[ch.id] = hit
    }
  }

  const pathsToSign = [...new Set(Object.values(matchedCloudPaths))]
  let signed: Record<string, string> = {}
  if (pathsToSign.length) {
    try {
      signed = await signiereUrls(pathsToSign)
    } catch {
      signed = {}
    }
  }

  const projectDir = safeEarningsProjectDir(opts.projectId)
  for (const ch of opts.chapters) {
    const cloudPath = matchedCloudPaths[ch.id]
    const url = cloudPath ? signed[cloudPath] : undefined
    if (cloudPath && url) {
      out[ch.id] = { available: true, url, audioStoragePath: cloudPath }
      continue
    }

    const rel = ch.audioPath
    if (rel && !/^(https?:|blob:|data:)/i.test(rel) && !rel.includes('..')) {
      const abs = path.join(projectDir, rel.replace(/^\/+/, ''))
      if (existsSync(abs)) {
        try {
          const buf = await fs.readFile(abs)
          if (buf.length > 500) {
            out[ch.id] = { available: true, audioBase64: buf.toString('base64') }
            continue
          }
        } catch {
          /* ignorieren */
        }
      }
    }

    out[ch.id] = { available: false }
  }

  return out
}
