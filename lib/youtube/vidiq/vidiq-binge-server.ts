/**
 * Findet das passendste bereits veröffentlichte Video auf dem eigenen Kanal
 * für die End-Screen-Binge-Brücke (Session-Time-Optimierung, 0 vidIQ-Credits).
 */
import 'server-only'

import { requireOwnerUserId } from '@/lib/request-owner'
import { leseAnalyticsConfig } from '@/lib/youtube/analytics/analytics-config'
import { ladeVideosMitLetztemSnapshot } from '@/lib/youtube/analytics/analytics-store-server'
import { extrahiereTickerAusText } from '@/lib/youtube/vidiq/vidiq-scoring'
import { youtubeWatchUrl } from '@/lib/youtube/youtube-upload-client'

export interface BingeTarget {
  videoId: string
  title: string
  url: string
  views: number
  videoType: string
}

export async function findeBingeNachfolgeVideo(input: {
  currentTicker: string
  currentTickerB?: string | null
  currentFormat: 'aktienanalyse' | 'aktienduell' | 'quarterly_earnings' | 'top5'
}): Promise<BingeTarget | null> {
  try {
    const owner = requireOwnerUserId()
    const { items } = await ladeVideosMitLetztemSnapshot(owner, leseAnalyticsConfig())
    const excl = new Set(
      [input.currentTicker, input.currentTickerB ?? '']
        .map((t) => t.trim().toUpperCase().split('.')[0])
        .filter(Boolean),
    )

    const targetType =
      input.currentFormat === 'aktienduell'
        ? 'duel'
        : input.currentFormat === 'quarterly_earnings'
          ? 'earnings'
          : 'deep_dive'

    const ranked = items
      .filter((it) => it.video.videoType !== 'short' && it.video.privacyStatus !== 'private')
      .map((it) => {
        const tickers = extrahiereTickerAusText(it.video.title, [])
        const sameTicker = tickers.some((tk) => excl.has(tk))
        const views = it.latestSnapshot?.views ?? 0
        const avgViewPct = it.latestSnapshot?.averageViewPercentage ?? 0
        const sameTypeBonus = it.video.videoType === targetType ? 150 : 0
        const score = views + avgViewPct * 8 + sameTypeBonus
        return { it, sameTicker, views, score }
      })
      .filter((x) => !x.sameTicker)
      .sort((a, b) => b.score - a.score)

    const best = ranked[0]
    if (!best) return null
    return {
      videoId: best.it.video.videoId,
      title: best.it.video.title,
      url: youtubeWatchUrl(best.it.video.videoId),
      views: best.views,
      videoType: best.it.video.videoType,
    }
  } catch {
    return null
  }
}

export function haengeBingeUndSeoAnBeschreibung(opts: {
  baseDescription: string
  seoLead?: string | null
  binge?: BingeTarget | null
}): string {
  let desc = opts.baseDescription.trim()
  if (opts.seoLead && opts.seoLead.trim() && !desc.toLowerCase().startsWith(opts.seoLead.trim().slice(0, 30).toLowerCase())) {
    desc = `${opts.seoLead.trim()}\n\n${desc}`
  }
  if (opts.binge && !desc.includes(opts.binge.videoId)) {
    desc = `${desc}\n\nWatch Next:\n${opts.binge.title}\n${opts.binge.url}`
  }
  return desc.slice(0, 4900)
}
