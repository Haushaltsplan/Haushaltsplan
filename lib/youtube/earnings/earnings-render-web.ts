/**
 * Client-seitiger MP4-Fallback via `@remotion/web-renderer` (Chrome/Edge) für `QuarterlyEarnings`,
 * falls kein lokaler Remotion-CLI-Server verfügbar ist (z. B. Vercel).
 * Unterstützt 1,1× Tempo, 100 % Clean Voice (-15 LUFS) und Einzelkapitel-MP4-Export.
 */
import {
  EARNINGS_FPS,
  EARNINGS_HEIGHT,
  EARNINGS_WIDTH,
  type EarningsKapitelId,
  type EarningsVideoPlan,
} from '@/lib/youtube/earnings/earnings-types'
import { absolutWebMediaUrl, istBrowserAudioUrl } from '@/lib/youtube/moat-short-media-src'
import { bereinigeKonkateniertesMp3, toCleanArrayBuffer } from '@/lib/youtube/mp3-concat'
import { normalizeVoiceChannelsToLufs } from '@/lib/youtube/voice-loudness'
import { QuarterlyEarnings } from '@/remotion/earnings/QuarterlyEarnings'
import { DEFAULT_EARNINGS_PLAN } from '@/remotion/earnings/demo-earnings-plan'
import { computeEarningsTimeline } from '@/remotion/earnings/earnings-timeline'

function absolut(src: string | null | undefined): string | null {
  return absolutWebMediaUrl(src)
}

async function alsDataUriOderAbsolut(src: string | null | undefined): Promise<string | null> {
  const url = absolut(src)
  if (!url) return null
  if (/^(data:|blob:)/i.test(url)) return url
  try {
    const res = await fetch(url, { credentials: 'same-origin', cache: 'force-cache' })
    if (!res.ok) return url
    const blob = await res.blob()
    if (!blob.type.startsWith('image/') && blob.size < 100) return url
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : url)
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(blob)
    })
  } catch {
    return url
  }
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

function kanteAufNull(audio: AudioBuffer): void {
  const n = audio.length
  if (n < 1) return
  const ein = Math.min(Math.floor(n / 2), Math.max(1, Math.round(0.008 * audio.sampleRate)))
  const aus = Math.min(n - ein, Math.max(1, Math.round(0.012 * audio.sampleRate)))
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const data = audio.getChannelData(c)
    for (let i = 0; i < ein; i++) {
      const t = i / Math.max(1, ein - 1)
      data[i] = (data[i] ?? 0) * 0.5 * (1 - Math.cos(Math.PI * t))
    }
    if (aus <= 1) {
      data[n - 1] = 0
    } else {
      for (let j = 0; j < aus; j++) {
        const idx = n - aus + j
        data[idx] = (data[idx] ?? 0) * (1 - 0.5 * (1 - Math.cos(Math.PI * (j / (aus - 1)))))
      }
    }
    data[0] = 0
    data[n - 1] = 0
  }
}

async function alsWavUrl(src: string | null, ctx: AudioContext, label?: string): Promise<string | null> {
  const url = absolut(src)
  if (!url) return null
  const res = await fetch(url, { credentials: 'omit', cache: 'no-store' })
  if (!res.ok) throw new Error(`${label ? `${label}: ` : ''}Audio HTTP ${res.status}`)
  const rawBytes = new Uint8Array(await res.arrayBuffer())
  const cleanBytes = bereinigeKonkateniertesMp3(rawBytes)
  const audio = await ctx.decodeAudioData(toCleanArrayBuffer(cleanBytes))
  const channels = Array.from({ length: audio.numberOfChannels }, (_, c) => audio.getChannelData(c))
  normalizeVoiceChannelsToLufs(channels, audio.sampleRate)
  kanteAufNull(audio)
  return URL.createObjectURL(new Blob([pcmWav(audio)], { type: 'audio/wav' }))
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

    const [resolvedLogoUrl, resolvedKanalLogoUrl] = await Promise.all([
      alsDataUriOderAbsolut(plan.logoUrl),
      alsDataUriOderAbsolut(plan.kanalLogoUrl),
    ])

    const webPlan: EarningsVideoPlan = {
      ...plan,
      musicEnabled: false,
      musicVolume: 0,
      backgroundMusicSrc: null,
      musicTracks: undefined,
      logoUrl: resolvedLogoUrl,
      kanalLogoUrl: resolvedKanalLogoUrl,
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
