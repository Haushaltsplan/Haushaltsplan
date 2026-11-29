import { logoPlaySrc } from '@/lib/youtube/moat-short-media-src'
import { StockRace } from '@/remotion/StockRace'
import { berechneStockRaceTimeline } from '@/remotion/stock-race-timeline'
import {
  STOCK_RACE_DEFAULT_PROPS,
  STOCK_RACE_FPS,
  STOCK_RACE_HEIGHT,
  STOCK_RACE_WIDTH,
  type StockRaceProps,
} from '@/remotion/stock-race-types'

function playSrc(src: string | null): string | null {
  if (!src) return null
  if (/^(https?:|blob:|data:)/i.test(src)) return src
  const pfad = src.startsWith('/') ? src : `/${src.replace(/^\/+/, '')}`
  if (typeof window === 'undefined') return pfad
  return `${window.location.origin}${pfad}`
}

export async function rendereStockRaceImBrowser(
  props: StockRaceProps,
  onProgress?: (fortschritt: number) => void,
): Promise<Blob> {
  const { canRenderMediaOnWeb, renderMediaOnWeb } = await import('@remotion/web-renderer')
  const check = await canRenderMediaOnWeb({
    container: 'mp4',
    width: STOCK_RACE_WIDTH,
    height: STOCK_RACE_HEIGHT,
  })
  if (!check.canRender) {
    const grund = check.issues
      .filter((i) => i.severity === 'error')
      .map((i) => i.message)
      .join(' ')
    throw new Error(grund || 'Dieser Browser kann kein MP4 erzeugen. Bitte Chrome oder Edge.')
  }
  const webProps: StockRaceProps = {
    ...props,
    musicSrc: playSrc(props.musicSrc),
    voiceSrc: playSrc(props.voiceSrc),
    logoA: logoPlaySrc(props.logoA),
    logoB: logoPlaySrc(props.logoB),
    backgroundImageUrl: props.backgroundImageUrl ? logoPlaySrc(props.backgroundImageUrl) : null,
  }
  const dauer = berechneStockRaceTimeline(webProps).durationInFrames
  const { getBlob } = await renderMediaOnWeb({
    composition: {
      id: 'StockRace',
      component: StockRace,
      durationInFrames: dauer,
      fps: STOCK_RACE_FPS,
      width: STOCK_RACE_WIDTH,
      height: STOCK_RACE_HEIGHT,
      defaultProps: STOCK_RACE_DEFAULT_PROPS,
    },
    inputProps: webProps,
    container: 'mp4',
    videoCodec: 'h264',
    muted: false,
    allowHtmlInCanvas: true,
    onProgress: (p) => onProgress?.(p.progress),
  })
  return getBlob()
}
