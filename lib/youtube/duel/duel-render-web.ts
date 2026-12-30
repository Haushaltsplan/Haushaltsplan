/**
 * Client-seitiger MP4-Fallback via `@remotion/web-renderer` (Chrome/Edge) für `StockDuel`,
 * falls kein lokaler Remotion-CLI-Server verfügbar ist (z. B. Vercel). 100 % Clean Voice (-15 LUFS).
 */
import { DUEL_FPS, DUEL_HEIGHT, DUEL_WIDTH, type DuelKapitelId, type DuelVideoPlan } from '@/lib/youtube/duel/duel-types'
import { absolutWebMediaUrl, istBrowserAudioUrl } from '@/lib/youtube/moat-short-media-src'
import { bereinigeKonkateniertesMp3, toCleanArrayBuffer } from '@/lib/youtube/mp3-concat'
import { normalizeVoiceChannelsToLufs } from '@/lib/youtube/voice-loudness'
import { StockDuel } from '@/remotion/duel/StockDuel'
import { DEFAULT_DUEL_PLAN } from '@/remotion/duel/demo-duel-plan'
import { computeDuelTimeline } from '@/remotion/duel/duel-timeline'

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

export async function rendereStockDuelImBrowser(
  plan: DuelVideoPlan,
  chapterBlobUrls: Record<string, string>,
  onProgress?: (fortschritt: number) => void,
): Promise<Blob> {
  const { canRenderMediaOnWeb, renderMediaOnWeb } = await import('@remotion/web-renderer')
  const check = await canRenderMediaOnWeb({
    container: 'mp4',
    width: DUEL_WIDTH,
    height: DUEL_HEIGHT,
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
            `Kapitel ${ch.nummer} (${ch.titel}): Audiodatei nach dem Neuladen nicht im Cloud-Speicher gefunden. Bitte Kapitel ${ch.nummer} einmal in Schritt 4 (Stimme) sprechen — ab sofort bleibt die Stimme dauerhaft in der Cloud gespeichert.`,
          )
        }
        const wav = await alsWavUrl(src, ctx, `Kapitel ${ch.nummer}`)
        if (!wav) throw new Error(`Audio für Kapitel ${ch.nummer} konnte nicht dekodiert werden.`)
        createdUrls.push(wav)
        return { ...ch, audioPath: wav }
      }),
    )

    const webPlan: DuelVideoPlan = {
      ...plan,
      musicEnabled: false,
      musicVolume: 0,
      backgroundMusicSrc: null,
      musicTracks: undefined,
      kanalLogoUrl: absolut(plan.kanalLogoUrl),
      chapters,
    }

    const durationInFrames = computeDuelTimeline(webPlan).durationInFrames
    const res = await renderMediaOnWeb({
      composition: {
        id: 'StockDuel',
        component: StockDuel,
        durationInFrames,
        fps: DUEL_FPS,
        width: DUEL_WIDTH,
        height: DUEL_HEIGHT,
        defaultProps: DEFAULT_DUEL_PLAN,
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

export async function rendereDuelEinzelKapitelImBrowser(
  plan: DuelVideoPlan,
  chapterId: DuelKapitelId,
  chapterBlobUrl: string | null,
  onProgress?: (fortschritt: number) => void,
): Promise<Blob> {
  const ch = plan.chapters.find((c) => c.id === chapterId)
  if (!ch) throw new Error(`Kapitel ${chapterId} nicht gefunden.`)
  const src = chapterBlobUrl ?? ch.audioPath
  if (!src) throw new Error(`Kapitel ${ch.nummer} (${ch.titel}) hat noch keine Stimme.`)

  const singlePlan: DuelVideoPlan = {
    ...plan,
    singleChapterPreview: chapterId !== 'ch07_scorecard_verdict',
    chapters: [{ ...ch, audioPath: src }],
  }
  const urls: Record<string, string> = chapterBlobUrl ? { [chapterId]: chapterBlobUrl } : {}
  return rendereStockDuelImBrowser(singlePlan, urls, onProgress)
}
