/**
 * Client-seitiger MP4-Fallback via `@remotion/web-renderer` (Chrome/Edge) für `QuarterlyEarnings`,
 * falls kein lokaler Remotion-CLI-Server verfügbar ist (z. B. Vercel).
 */
import {
  EARNINGS_FPS,
  EARNINGS_HEIGHT,
  EARNINGS_WIDTH,
  type EarningsVideoPlan,
} from '@/lib/youtube/earnings/earnings-types'
import { musikPlaySrc } from '@/lib/youtube/moat-short-media-src'
import { QuarterlyEarnings } from '@/remotion/earnings/QuarterlyEarnings'
import { DEFAULT_EARNINGS_PLAN } from '@/remotion/earnings/demo-earnings-plan'
import { computeEarningsTimeline } from '@/remotion/earnings/earnings-timeline'

function absolut(src: string | null | undefined): string | null {
  if (!src) return null
  if (/^(https?:|blob:|data:)/i.test(src)) return src
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  if (src.startsWith('/')) return origin ? `${origin}${src}` : src
  return musikPlaySrc(src) ?? (origin ? `${origin}/${src.replace(/^\/+/, '')}` : src)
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

async function alsWavUrl(src: string | null, ctx: AudioContext): Promise<string | null> {
  const url = absolut(src)
  if (!url) return null
  const res = await fetch(url, { credentials: 'omit', cache: 'no-store' })
  if (!res.ok) throw new Error(`Audio HTTP ${res.status}`)
  const buf = await res.arrayBuffer()
  const audio = await ctx.decodeAudioData(buf.slice(0))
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
        const wav = await alsWavUrl(src, ctx)
        if (!wav) throw new Error(`Audio für Kapitel ${ch.nummer} konnte nicht dekodiert werden.`)
        createdUrls.push(wav)
        return { ...ch, audioPath: wav }
      }),
    )

    let bgMusic: string | null = null
    if (plan.backgroundMusicSrc) {
      try {
        bgMusic = await alsWavUrl(plan.backgroundMusicSrc, ctx)
        if (bgMusic) createdUrls.push(bgMusic)
      } catch {
        bgMusic = null
      }
    }

    const webPlan: EarningsVideoPlan = {
      ...plan,
      backgroundMusicSrc: bgMusic,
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
