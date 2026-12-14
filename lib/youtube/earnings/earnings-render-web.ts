/**
 * Client-seitiger MP4-Fallback via `@remotion/web-renderer` (Chrome/Edge) für `QuarterlyEarnings`,
 * falls kein lokaler Remotion-CLI-Server verfügbar ist (z. B. Vercel).
 * Unterstützt 1,1× Tempo, Kapitel-Musikbibliothek und Einzelkapitel-MP4-Export.
 */
import { resolveEarningsChapterMusicSrc } from '@/lib/youtube/earnings/earnings-music'
import {
  EARNINGS_FPS,
  EARNINGS_HEIGHT,
  EARNINGS_WIDTH,
  type EarningsKapitelId,
  type EarningsMusicTrackEntry,
  type EarningsVideoPlan,
} from '@/lib/youtube/earnings/earnings-types'
import { absolutWebMediaUrl, istBrowserAudioUrl } from '@/lib/youtube/moat-short-media-src'
import { QuarterlyEarnings } from '@/remotion/earnings/QuarterlyEarnings'
import { DEFAULT_EARNINGS_PLAN } from '@/remotion/earnings/demo-earnings-plan'
import { computeEarningsTimeline } from '@/remotion/earnings/earnings-timeline'

function absolut(src: string | null | undefined): string | null {
  return absolutWebMediaUrl(src)
}

function pcmWav(audio: AudioBuffer): ArrayBuffer {
  const channels = audio.numberOfChannels
  const rate = audio.sampleRate
  const length = audio.length
  const block = channels * 2
  const dataSize = length * block
  const buffer = new ArrayBuffer(44 + dataSize)
  const view = new DataView(buffer)
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i))
  }
  text(0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, channels, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * block, true)
  view.setUint16(32, block, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, dataSize, true)
  const daten = Array.from({ length: channels }, (_, i) => audio.getChannelData(i))
  let offset = 44
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < channels; c++) {
      const sample = Math.max(-1, Math.min(1, daten[c]![i] ?? 0))
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true)
      offset += 2
    }
  }
  return buffer
}

async function alsWavUrl(src: string | null, ctx: AudioContext, label?: string): Promise<string | null> {
  const url = absolut(src)
  if (!url) return null
  const res = await fetch(url, { credentials: 'omit', cache: 'no-store' })
  if (!res.ok) throw new Error(`${label ? `${label}: ` : ''}Audio HTTP ${res.status}`)
  const buf = await res.arrayBuffer()
  const audio = await ctx.decodeAudioData(buf.slice(0))
  return URL.createObjectURL(new Blob([pcmWav(audio)], { type: 'audio/wav' }))
}

async function alsMusikWavUrl(
  src: string | null,
  ctx: AudioContext,
  cache: Map<string, string>,
): Promise<string | null> {
  const kandidaten = [src, '/youtube-music/brain-trust.mp3', '/youtube-music/know-myself.mp3'].filter(
    (k, idx, arr): k is string => Boolean(k) && arr.indexOf(k) === idx,
  )
  for (const k of kandidaten) {
    const url = /^(blob:|data:)/i.test(k) ? k : absolut(k)
    if (!url) continue
    const hit = cache.get(url)
    if (hit) return hit
    try {
      const res = await fetch(url, { credentials: 'omit', cache: 'no-store' })
      if (!res.ok) continue
      const buf = await res.arrayBuffer()
      if (buf.byteLength < 64) continue
      const audio = await ctx.decodeAudioData(buf.slice(0))
      if (audio.duration < 0.25) continue
      const wavUrl = URL.createObjectURL(new Blob([pcmWav(audio)], { type: 'audio/wav' }))
      cache.set(url, wavUrl)
      return wavUrl
    } catch {
      // Nächsten Fallback probieren
    }
  }
  return null
}

export async function rendereQuarterlyEarningsImBrowser(
  plan: EarningsVideoPlan,
  chapterBlobUrls: Record<string, string>,
  onProgress?: (fortschritt: number) => void,
): Promise<Blob> {
  const { canRenderMediaOnWeb, renderMediaOnWeb } = await import('@remotion/web-renderer')
  const check = await canRenderMediaOnWeb({
    container: 'mp4',
    width: EARNINGS_WIDTH,
    height: EARNINGS_HEIGHT,
  })
  if (!check.canRender) {
    const grund = check.issues
      .filter((i) => i.severity === 'error')
      .map((i) => i.message)
      .join(' ')
    throw new Error(grund || 'Dieser Browser kann kein MP4 erzeugen. Bitte Chrome oder Edge.')
  }

  const ctx = new AudioContext()
  const createdUrls: string[] = []
  const musicCache = new Map<string, string>()
  try {
    const chapters = await Promise.all(
      plan.chapters.map(async (ch) => {
        const src = chapterBlobUrls[ch.id] ?? ch.audioPath
        if (!src) throw new Error(`Kapitel ${ch.nummer} hat noch keine Stimme.`)
        if (!istBrowserAudioUrl(src)) {
          throw new Error(
            `Kapitel ${ch.nummer} (${ch.titel}): Audiodatei nach dem Neuladen nicht im Cloud-Speicher gefunden. Bitte Kapitel ${ch.nummer} in Schritt 4 (Stimme) sprechen.`,
          )
        }
        const wav = await alsWavUrl(src, ctx, `Kapitel ${ch.nummer}`)
        if (!wav) throw new Error(`Audio für Kapitel ${ch.nummer} konnte nicht dekodiert werden.`)
        createdUrls.push(wav)
        return { ...ch, audioPath: wav }
      }),
    )

    let bgMusic: string | null = null
    let webMusicTracks: Partial<Record<EarningsKapitelId, EarningsMusicTrackEntry>> | undefined = undefined
    if (plan.musicEnabled !== false) {
      bgMusic = await alsMusikWavUrl(plan.backgroundMusicSrc ?? null, ctx, musicCache)
      const resolvedTracks: Partial<Record<EarningsKapitelId, EarningsMusicTrackEntry>> = {}
      for (const ch of plan.chapters) {
        const src = resolveEarningsChapterMusicSrc(plan, ch.id)
        const wavUrl = await alsMusikWavUrl(src, ctx, musicCache)
        if (wavUrl) {
          const prev = plan.musicTracks?.[ch.id]
          resolvedTracks[ch.id] = {
            trackId: prev?.trackId ?? 'fallback',
            stimmung: prev?.stimmung ?? 'warm',
            pfad: prev?.pfad ?? '',
            url: wavUrl,
          }
        }
      }
      webMusicTracks = resolvedTracks
      for (const u of musicCache.values()) createdUrls.push(u)
    }

    const webPlan: EarningsVideoPlan = {
      ...plan,
      backgroundMusicSrc: bgMusic,
      musicTracks: webMusicTracks,
      kanalLogoUrl: absolut(plan.kanalLogoUrl),
      chapters,
    }

    const durationInFrames = computeEarningsTimeline(webPlan).durationInFrames
    const res = await renderMediaOnWeb({
      composition: {
        id: 'QuarterlyEarnings',
        component: QuarterlyEarnings,
        durationInFrames,
        fps: EARNINGS_FPS,
        width: EARNINGS_WIDTH,
        height: EARNINGS_HEIGHT,
        defaultProps: DEFAULT_EARNINGS_PLAN,
      },
      inputProps: webPlan,
      container: 'mp4',
      videoCodec: 'h264',
      muted: false,
      allowHtmlInCanvas: true,
      onProgress: (p) => onProgress?.(p.progress),
    })
    return await res.getBlob()
  } finally {
    await ctx.close().catch(() => undefined)
    for (const u of createdUrls) URL.revokeObjectURL(u)
  }
}

export async function rendereEarningsEinzelKapitelImBrowser(
  plan: EarningsVideoPlan,
  chapterId: EarningsKapitelId,
  chapterBlobUrl: string | null,
  onProgress?: (fortschritt: number) => void,
): Promise<Blob> {
  const ch = plan.chapters.find((c) => c.id === chapterId)
  if (!ch) throw new Error(`Kapitel ${chapterId} nicht gefunden.`)
  const src = chapterBlobUrl ?? ch.audioPath
  if (!src) throw new Error(`Kapitel ${ch.nummer} (${ch.titel}) hat noch keine Stimme.`)

  const singlePlan: EarningsVideoPlan = {
    ...plan,
    singleChapterPreview: chapterId !== 'ch05_guidance_thesis',
    chapters: [{ ...ch, audioPath: src }],
  }
  const urls: Record<string, string> = chapterBlobUrl ? { [chapterId]: chapterBlobUrl } : {}
  return rendereQuarterlyEarningsImBrowser(singlePlan, urls, onProgress)
}
