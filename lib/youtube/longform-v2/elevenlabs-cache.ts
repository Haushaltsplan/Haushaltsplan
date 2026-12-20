/**
 * Kapitelweises ElevenLabs-v4 Hash-Caching für die 15-Minuten-Pipeline (GEMINI.md).
 *
 * - Nutzt `eleven_v4` (`stability: 0.35`, `similarity_boost: 0.72`, `use_speaker_boost: true`,
 *   und optional `clone_strength: 0.2` bei PVC; kein `style`/`speed`/SSML).
 * - Hält `displayText`/`scriptText` (sauber für Remotion) getrennt von `ttsText` (inkl. Audio-Tags & Aussprache-Dictionary).
 * - Wendet optionale Tempo-Beschleunigung (`atempo`, z. B. `1.12x`) ZWINGEND VOR Alignment/Timestamps an.
 * - Übergibt `previous_text` & `next_text` aus `ttsText` über Chunk- und Kapitelgrenzen hinweg.
 * - Unterstützt `--hook-test` (~30 Sekunden Hook vorab generieren & anhören).
 */
import { existsSync } from 'node:fs'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import {
  elevenLabsModell,
  elevenLabsVoiceSettings,
  klemmeV4Stability,
  pruefePvcVoiceKompatibilitaet,
} from '@/lib/youtube/elevenlabs-modell'
import { skaliereWordTimingsNachAtempo, woerterAusZeichen } from '@/lib/youtube/moat-short-voice'
import {
  berechneKapitelHash,
  bereinigeDisplayText,
  extrahiereHookTestText,
  formatiereFuerElevenLabs,
  pruefeTtsSanity,
} from '@/lib/youtube/longform-v2/tts-sanitizer'
import { CHAPTER_GAP_MS, HIGHEND_FPS, type KapitelId, type KapitelPlan, type VideoPlan, type WordTiming } from '@/lib/youtube/longform-v2/types'

export type KapitelAlignmentWord = {
  index: number
  word: string
  startMs: number
  endMs: number
  startFrame: number
  endFrame: number
}

export type KapitelAlignmentArtefakt = {
  schemaVersion: 1
  kapitelId: KapitelId
  audioPath: string
  durationMs: number
  tempoApplied: number
  fps: number
  words: KapitelAlignmentWord[]
}

/**
 * Erzeugt das Single-Source-of-Truth Word-Alignment-Artefakt NACH einer eventuellen `atempo`-Beschleunigung.
 * Alle Zeiten sind streng monoton und in [0, durationMs] geklemmt.
 */
export function baueKapitelAlignmentArtefakt(opts: {
  kapitelId: KapitelId
  audioPath: string
  durationMs: number
  tempoApplied?: number
  wordTimings: WordTiming[]
  fps?: number
}): KapitelAlignmentArtefakt {
  const fps = opts.fps ?? HIGHEND_FPS
  const durMs = Math.max(1, Math.round(opts.durationMs))
  let prevEnd = 0
  const words: KapitelAlignmentWord[] = []
  for (let i = 0; i < opts.wordTimings.length; i++) {
    const w = opts.wordTimings[i]!
    const text = (w.text ?? '').trim()
    if (!text) continue
    const startMs = Math.max(prevEnd, Math.min(durMs, Math.round(w.startMs)))
    const endMs = Math.max(startMs, Math.min(durMs, Math.round(w.endMs)))
    prevEnd = endMs
    const startFrame = Math.max(0, Math.round((startMs / 1000) * fps))
    const endFrame = Math.max(startFrame, Math.round((endMs / 1000) * fps))
    words.push({
      index: words.length,
      word: text,
      startMs,
      endMs,
      startFrame,
      endFrame,
    })
  }
  return {
    schemaVersion: 1,
    kapitelId: opts.kapitelId,
    audioPath: opts.audioPath,
    durationMs: durMs,
    tempoApplied: opts.tempoApplied ?? 1,
    fps,
    words,
  }
}

/**
 * Dynamische ElevenLabs-v4-Stability pro Kapitel:
 * - Hook (Ch1), Moat-Spannung (Ch3) und Risiken/Fazit (Ch7) -> 0.32 (ausdrucksstark, 0.30–0.34)
 * - Sachliche Zahlen-Kapitel (Ch2, Ch4, Ch5, Ch6) -> 0.40 (ruhig, stabil, souverän)
 * Ein explizites CLI-Override (`--stability=...`) überschreibt beide Werte (geklemmt auf 0.30–0.42).
 */
export function kapitelStabilityV4(kapitelId: KapitelId, override?: number): number {
  if (override != null && Number.isFinite(override)) {
    return klemmeV4Stability(override, DEFAULT_STABILITY)
  }
  if (
    kapitelId === 'ch01_reality_check' ||
    kapitelId === 'ch03_economic_moat' ||
    kapitelId === 'ch07_risks_scorecard_action'
  ) {
    return 0.32
  }
  return 0.4
}
import { beschleunigeMp3MitFfmpegAtempo } from '@/lib/youtube/tts-tempo-server'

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
const DEFAULT_STABILITY = 0.35
const DEFAULT_SIMILARITY = 0.72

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
  cloneStrength?: number | null
}): Promise<{ mp3: Buffer; durationMs: number; wordTimings: WordTiming[] }> {
  const voiceSettings = elevenLabsVoiceSettings({
    stability: opts.stability,
    similarity: opts.similarity,
    cloneStrength: opts.cloneStrength,
    modell: opts.modelId,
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

function berechneKapitelTtsText(ch: KapitelPlan, plan: VideoPlan): string {
  const sourceRaw = ch.ttsText?.trim() || ch.scriptText
  ch.displayText = bereinigeDisplayText(ch.scriptText)
  ch.scriptText = ch.displayText
  return formatiereFuerElevenLabs(sourceRaw, {
    ticker: plan.ticker,
    companyName: plan.companyName,
    preserveAudioTags: true,
    maxTagsPerParagraph: 2,
  })
}

/**
 * Vertont alle Kapitel im `VideoPlan` mit kapitelweisem Hash-Caching.
 * Aktualisiert `displayText`, `ttsText`, `textHash`, `audioPath`, `durationMs`, `wordTimings` und `youtubeChapters`.
 * Ist `tempo > 1` (z. B. `1.12`), wird FFmpeg `atempo` ZWINGEND VOR den Remotion-Timestamps ausgeführt.
 */
export async function vertoneVideoPlanMitCache(opts: {
  plan: VideoPlan
  projectDir: string
  stability?: number
  similarity?: number
  tempo?: number
  force?: boolean
}): Promise<VertonungErgebnis> {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim()
  const voiceId = process.env.ELEVENLABS_VOICE_ID?.trim()
  if (!apiKey || !voiceId) {
    throw new Error('ELEVENLABS_API_KEY oder ELEVENLABS_VOICE_ID fehlt in .env.local.')
  }
  const modelId = elevenLabsModell()
  const similarity = opts.similarity ?? DEFAULT_SIMILARITY
  const tempo = opts.tempo && Number.isFinite(opts.tempo) && opts.tempo > 1.005 ? Math.round(opts.tempo * 100) / 100 : 1
  const cloneStrength = await pruefePvcVoiceKompatibilitaet(voiceId, apiKey)

  const audioDir = path.join(opts.projectDir, 'audio')
  await fs.mkdir(audioDir, { recursive: true })

  // Erst alle ttsText-Versionen berechnen, damit previous_text/next_text sauber aus tts_text kommen!
  const chapterTtsTexts = opts.plan.chapters.map((ch) => berechneKapitelTtsText(ch, opts.plan))

  let generated = 0
  let reused = 0

  for (let i = 0; i < opts.plan.chapters.length; i++) {
    const ch = opts.plan.chapters[i]!
    const prevTts = chapterTtsTexts[i - 1]
    const nextTts = chapterTtsTexts[i + 1]

    ch.ttsText = chapterTtsTexts[i]!
    const sanityIssues = pruefeTtsSanity(ch.ttsText)
    if (sanityIssues.length) {
      ch.warnings = [
        ...(ch.warnings ?? []).filter((w) => !w.startsWith('[TTS]')),
        ...sanityIssues.map((x) => `[TTS] ${x.reason}: "${x.token}"`),
      ]
    }

    const chStability = kapitelStabilityV4(ch.id, opts.stability)
    const hash = berechneKapitelHash({ ttsText: ch.ttsText, voiceId, modelId, stability: chStability, similarity, tempo })
    const relAudio = `audio/ch0${ch.nummer}-${hash}.mp3`
    const relAlignment = `audio/ch0${ch.nummer}-${hash}.alignment.json`
    const absAudio = path.join(opts.projectDir, relAudio)
    const absAlignment = path.join(opts.projectDir, relAlignment)

    const cacheHit =
      !opts.force &&
      ch.textHash === hash &&
      ch.audioPath === relAudio &&
      ch.durationMs != null &&
      ch.durationMs > 500 &&
      ch.wordTimings.length > 0 &&
      existsSync(absAudio)

    if (cacheHit) {
      if (!ch.alignmentPath || !existsSync(absAlignment)) {
        const art = baueKapitelAlignmentArtefakt({
          kapitelId: ch.id,
          audioPath: relAudio,
          durationMs: ch.durationMs!,
          tempoApplied: ch.tempoApplied,
          wordTimings: ch.wordTimings,
        })
        await fs.writeFile(absAlignment, JSON.stringify(art, null, 2), 'utf8')
        ch.alignmentPath = relAlignment
      }
      reused += 1
      process.stdout.write(`  [Cache HIT]  Kapitel ${ch.nummer} (${ch.titel}) -> ${relAudio} (${(ch.durationMs! / 1000).toFixed(1)}s, stab=${chStability.toFixed(2)})\n`)
      continue
    }

    process.stdout.write(`  [ElevenLabs] Kapitel ${ch.nummer} (${ch.titel}) [${ch.ttsText.length} Zeichen, stab=${chStability.toFixed(2)}]...\n`)
    const chunks = teileInTtsChunks(ch.ttsText)
    const buffers: Buffer[] = []
    const allWords: WordTiming[] = []
    let offsetMs = 0

    for (let c = 0; c < chunks.length; c++) {
      const chunkText = chunks[c]!
      const prevContext = c > 0 ? chunks[c - 1] : prevTts
      const nextContext = c < chunks.length - 1 ? chunks[c + 1] : nextTts
      const res = await rufeElevenLabsChunk({
        text: chunkText,
        previousText: prevContext,
        nextText: nextContext,
        apiKey,
        voiceId,
        modelId,
        stability: chStability,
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

    let finalMp3: Buffer = Buffer.concat(buffers)
    let finalDurationMs = offsetMs
    let finalWords = allWords
    let tempoApplied: number | undefined

    // Tempo (z. B. 1.12x via FFmpeg atempo) ZWINGEND VOR den Remotion-Timestamps ausführen!
    if (tempo > 1) {
      const atempoRes = await beschleunigeMp3MitFfmpegAtempo({ mp3: finalMp3, tempo })
      if (atempoRes.applied) {
        finalMp3 = atempoRes.mp3
        const accMs = mp3DauerMs(finalMp3)
        finalDurationMs = accMs ?? Math.max(100, Math.round(offsetMs / atempoRes.tempo))
        finalWords = skaliereWordTimingsNachAtempo(allWords, offsetMs, finalDurationMs)
        tempoApplied = atempoRes.tempo
      }
    }

    await fs.writeFile(absAudio, finalMp3)
    const alignmentArtefakt = baueKapitelAlignmentArtefakt({
      kapitelId: ch.id,
      audioPath: relAudio,
      durationMs: finalDurationMs,
      tempoApplied,
      wordTimings: finalWords,
    })
    await fs.writeFile(absAlignment, JSON.stringify(alignmentArtefakt, null, 2), 'utf8')

    ch.textHash = hash
    ch.audioPath = relAudio
    ch.alignmentPath = relAlignment
    ch.durationMs = finalDurationMs
    ch.tempoApplied = tempoApplied
    ch.wordTimings = alignmentArtefakt.words.map((w) => ({ text: w.word, startMs: w.startMs, endMs: w.endMs }))
    generated += 1
    process.stdout.write(
      `               -> gespeichert: ${relAudio} (${(finalDurationMs / 1000).toFixed(1)}s, ${finalWords.length} Wörter${tempoApplied ? `, ${tempoApplied}× atempo` : ''})\n`,
    )
  }

  // Exakte YouTube-Kapitel-Timestamps aus (ggf. bereits atempo-beschleunigten) Audio-Dauern berechnen
  const timestamps = berechneYoutubeKapitelTimestamps(opts.plan.chapters)
  opts.plan.youtubeChapters = timestamps
  opts.plan.youtubeMeta.description = aktualisiereBeschreibungMitKapiteln(opts.plan)
  opts.plan.updatedAt = new Date().toISOString()

  const totalDurationMs = opts.plan.chapters.reduce((sum, ch) => sum + (ch.durationMs ?? 0), 0)
  return { generated, reused, totalDurationMs }
}

export type HookTestErgebnis = {
  audioPath: string
  displayText: string
  ttsText: string
  durationMs: number
  wordCount: number
  voiceSettings: Record<string, number | boolean>
  tempoApplied: number | null
}

/**
 * Test-Modus: Generiert NUR den Hook (die ersten ~30 Sekunden aus Kapitel 1) zur Stimm-/Prosodie-Prüfung,
 * bevor der volle 15-Minuten-Render startet.
 */
export async function vertoneHookTestMitCache(opts: {
  plan: VideoPlan
  projectDir: string
  stability?: number
  similarity?: number
  tempo?: number
  targetSeconds?: number
}): Promise<HookTestErgebnis> {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim()
  const voiceId = process.env.ELEVENLABS_VOICE_ID?.trim()
  if (!apiKey || !voiceId) {
    throw new Error('ELEVENLABS_API_KEY oder ELEVENLABS_VOICE_ID fehlt in .env.local.')
  }
  const ch1 = opts.plan.chapters[0]
  if (!ch1) throw new Error('Kein Kapitel 1 für den Hook-Test vorhanden.')

  const modelId = elevenLabsModell()
  const stability = kapitelStabilityV4('ch01_reality_check', opts.stability)
  const similarity = opts.similarity ?? DEFAULT_SIMILARITY
  const tempo = opts.tempo && Number.isFinite(opts.tempo) && opts.tempo > 1.005 ? Math.round(opts.tempo * 100) / 100 : 1
  const cloneStrength = await pruefePvcVoiceKompatibilitaet(voiceId, apiKey)

  const snippet = extrahiereHookTestText(ch1.ttsText?.trim() || ch1.scriptText, {
    ticker: opts.plan.ticker,
    companyName: opts.plan.companyName,
    targetSeconds: opts.targetSeconds ?? 30,
  })
  const fullTts = berechneKapitelTtsText(ch1, opts.plan)
  const restNext = fullTts.slice(snippet.tts_text.length).trim().slice(0, 600) || undefined

  const res = await rufeElevenLabsChunk({
    text: snippet.tts_text,
    nextText: restNext,
    apiKey,
    voiceId,
    modelId,
    stability,
    similarity,
    cloneStrength,
  })

  let finalMp3: Buffer = res.mp3
  let durationMs = res.durationMs
  let tempoApplied: number | null = null
  if (tempo > 1) {
    const atempoRes = await beschleunigeMp3MitFfmpegAtempo({ mp3: finalMp3, tempo })
    if (atempoRes.applied) {
      finalMp3 = atempoRes.mp3
      durationMs = mp3DauerMs(finalMp3) ?? Math.max(100, Math.round(res.durationMs / atempoRes.tempo))
      tempoApplied = atempoRes.tempo
    }
  }

  await fs.mkdir(opts.projectDir, { recursive: true })
  const outPath = path.join(opts.projectDir, 'hook-test.mp3')
  await fs.writeFile(outPath, finalMp3)

  return {
    audioPath: outPath,
    displayText: snippet.display_text,
    ttsText: snippet.tts_text,
    durationMs,
    wordCount: snippet.display_text.split(/\s+/).filter(Boolean).length,
    voiceSettings: elevenLabsVoiceSettings({ stability, similarity, cloneStrength, modell: modelId }),
    tempoApplied,
  }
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
