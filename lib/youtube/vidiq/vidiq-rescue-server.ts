/**
 * 48h Post-Publish Rescue Engine:
 * Erkennt unterperformende Videos aus deinen eigenen Analytics-Snapshots (`< 65%` Kanal-Median oder CTR `< 3,5%`),
 * erzeugt ein komplettes Rescue-Paket (3 neue gescorte Titel, View-Forecast, 3 Brand-Thumbnails A/B/C,
 * Title/Thumbnail-Win-Inspiration & Pinned Comment) und aktualisiert auf expliziten Klick live auf YouTube.
 */
import 'server-only'

import { requireOwnerUserId } from '@/lib/request-owner'
import { leseAnalyticsConfig } from '@/lib/youtube/analytics/analytics-config'
import { ladeVideosMitLetztemSnapshot } from '@/lib/youtube/analytics/analytics-store-server'
import {
  generiereUndScoreBrandThumbnails,
  ladeThumbnailBytesAusStorage,
} from '@/lib/youtube/thumbnail/thumbnail-pipeline-server'
import type { ThumbnailFormat } from '@/lib/youtube/thumbnail/thumbnail-generator-server'
import { istVidiqKonfiguriert } from '@/lib/youtube/vidiq/vidiq-mcp-client'
import {
  baueSmartPinnedComment,
  extrahiereTickerAusText,
  parseVidiqTitleCandidates,
  parseVidiqTitleScore,
} from '@/lib/youtube/vidiq/vidiq-scoring'
import {
  holeTitleThumbnailWinsMitVidiq,
  prognostiziereViewsMitVidiq,
} from '@/lib/youtube/vidiq/vidiq-slot-pitcher-server'
import { rufeVidiqToolMitCacheUndGuard } from '@/lib/youtube/vidiq/vidiq-store-server'
import type {
  VidiqRescueCandidate,
  VidiqRescuePackage,
  VidiqTitleCandidate,
} from '@/lib/youtube/vidiq/vidiq-types'
import {
  aktualisiereYoutubeVideoMetadaten,
  posteYoutubeKommentar,
  setzeYoutubeThumbnail,
} from '@/lib/youtube/youtube-upload-server'

function median(nums: number[]): number {
  const s = nums.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b)
  if (!s.length) return 0
  const m = Math.floor(s.length / 2)
  return s.length % 2 === 0 ? (s[m - 1] + s[m]) / 2 : s[m]
}

function mapFormat(videoType: string, title: string): ThumbnailFormat {
  if (/\b(top\s*5|5\s+stocks|five stocks|buy zone)\b/i.test(title)) return 'top5'
  if (videoType === 'duel') return 'aktienduell'
  if (videoType === 'earnings') return 'quarterly_earnings'
  return 'aktienanalyse'
}

export async function ermittleRescueKandidaten(): Promise<{
  channelMedianViews: number
  candidates: VidiqRescueCandidate[]
}> {
  const owner = requireOwnerUserId()
  const { items } = await ladeVideosMitLetztemSnapshot(owner, leseAnalyticsConfig())
  const nowMs = Date.now()
  const longform = items.filter((it) => it.video.videoType !== 'short')
  const channelMedianViews = Math.round(median(longform.map((it) => it.latestSnapshot?.views ?? 0)))

  const candidates: VidiqRescueCandidate[] = longform
    .map((it) => {
      const snap = it.latestSnapshot
      const pubMs = Date.parse(it.video.publishedAt)
      const ageHours = Number.isFinite(pubMs) ? Math.max(0, Math.round((nowMs - pubMs) / 3_600_000)) : 0
      const views = snap?.views ?? 0
      const avgViewPercentage = snap?.averageViewPercentage ?? 0
      const impressionsCtr = snap?.impressionsCtr ?? null
      const ratioPct =
        channelMedianViews > 0 ? Math.round((views / channelMedianViews) * 100) : 100

      let severity: VidiqRescueCandidate['severity'] = 'ok'
      let reason = 'Performance liegt im oder über deinem Kanal-Median.'

      if (ageHours >= 24 && ((channelMedianViews > 0 && ratioPct < 65) || (impressionsCtr !== null && impressionsCtr < 3.5))) {
        severity = 'rescue'
        reason =
          impressionsCtr !== null && impressionsCtr < 3.5
            ? `Niedrige CTR (${impressionsCtr.toFixed(1)}%) — neues Packaging & Thumbnail empfohlen.`
            : `Liegt bei ${ratioPct}% deines Kanal-Medians (${views} vs. ${channelMedianViews} Views).`
      } else if (ageHours >= 24 && channelMedianViews > 0 && ratioPct < 85) {
        severity = 'watch'
        reason = `Leicht unter Median (${ratioPct}%) — beobachten oder A/B-Titel testen.`
      }

      return {
        videoId: it.video.videoId,
        title: it.video.title,
        publishedAt: it.video.publishedAt,
        ageHours,
        views,
        channelMedianViews,
        performanceRatioPct: ratioPct,
        avgViewPercentage,
        impressionsCtr,
        needsRescue: severity === 'rescue',
        severity,
        reason,
      }
    })
    .sort((a, b) => {
      const order = { rescue: 0, watch: 1, ok: 2 }
      if (order[a.severity] !== order[b.severity]) return order[a.severity] - order[b.severity]
      return a.ageHours - b.ageHours
    })

  return { channelMedianViews, candidates }
}

export async function generiereRescuePaketMitVidiq(videoId: string): Promise<VidiqRescuePackage> {
  const owner = requireOwnerUserId()
  const { items } = await ladeVideosMitLetztemSnapshot(owner, leseAnalyticsConfig())
  const found = items.find((it) => it.video.videoId === videoId)
  if (!found) {
    throw new Error(`Video ${videoId} wurde nicht in deinen Analytics gefunden.`)
  }

  const currentTitle = found.video.title
  const tickers = extrahiereTickerAusText(currentTitle, [])
  const ticker = tickers[0] ?? 'STOCK'
  const tickerB = tickers[1] ?? null
  const format = mapFormat(found.video.videoType, currentTitle)

  let titleCandidates: VidiqTitleCandidate[] = [{ title: currentTitle, score: null, source: 'base' }]
  let winInspiration = [] as Awaited<ReturnType<typeof holeTitleThumbnailWinsMitVidiq>>['wins']

  if (istVidiqKonfiguriert()) {
    const [genRes, winsRes] = await Promise.all([
      rufeVidiqToolMitCacheUndGuard({
        toolName: 'vidiq_generate_titles',
        args: {
          title: currentTitle,
          description: found.video.description.slice(0, 500) || currentTitle,
          numTitles: 5,
          type: 'long',
          language: 'en',
          regionCode: 'US',
        },
        ttlSeconds: 12 * 3600,
        callerContext: 'manual',
        estimatedCredits: 5,
      }),
      holeTitleThumbnailWinsMitVidiq('stock market investing analysis', false),
    ])

    if (genRes.ok && genRes.data) {
      titleCandidates.push(...parseVidiqTitleCandidates(genRes.data))
    }
    winInspiration = winsRes.wins.slice(0, 4)

    const unique = titleCandidates.slice(0, 4)
    const scored: VidiqTitleCandidate[] = []
    for (const tc of unique) {
      if (tc.score !== null) {
        scored.push(tc)
        continue
      }
      const scRes = await rufeVidiqToolMitCacheUndGuard({
        toolName: 'vidiq_score_title',
        args: { title: tc.title, type: 'long' },
        ttlSeconds: 24 * 3600,
        callerContext: 'manual',
        estimatedCredits: 5,
      })
      if (scRes.ok && scRes.data) {
        const parsed = parseVidiqTitleScore(scRes.data)
        scored.push({ ...tc, score: parsed.score, verdict: parsed.verdict, reasons: parsed.reasons })
      } else {
        scored.push(tc)
      }
    }
    scored.sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
    titleCandidates = scored
  }

  const bestTitle = titleCandidates[0]?.title ?? currentTitle
  const [forecast, thumbRes] = await Promise.all([
    prognostiziereViewsMitVidiq({
      title: bestTitle,
      contextType: format,
      caption: found.video.description.slice(0, 400),
    }).catch(() => null),
    generiereUndScoreBrandThumbnails({
      format,
      ticker,
      tickerB,
      companyName: ticker,
      title: bestTitle,
      callerContext: 'manual',
    }).catch(() => null),
  ])

  const pinnedComment = baueSmartPinnedComment({
    ticker,
    tickerB,
    companyName: ticker,
    template: format,
  })

  return {
    videoId,
    currentTitle,
    titleCandidates,
    topTitleForecast: forecast,
    thumbnailPack: thumbRes?.pack ?? null,
    winInspiration,
    pinnedComment,
  }
}

export async function wendeRescueAufYoutubeAn(input: {
  videoId: string
  newTitle?: string | null
  thumbnailStoragePath?: string | null
  pinnedCommentText?: string | null
  postPinnedComment?: boolean
}): Promise<{ ok: boolean; updatedTitle?: string; thumbnailUpdated: boolean; commentPosted: boolean; warnings: string[] }> {
  const owner = requireOwnerUserId()
  const warnings: string[] = []
  let updatedTitle: string | undefined
  let thumbnailUpdated = false
  let commentPosted = false

  if (input.newTitle?.trim()) {
    const res = await aktualisiereYoutubeVideoMetadaten({
      ownerUserId: owner,
      videoId: input.videoId,
      title: input.newTitle.trim(),
    })
    updatedTitle = res.title
  }

  if (input.thumbnailStoragePath?.trim()) {
    const pngBytes = await ladeThumbnailBytesAusStorage(input.thumbnailStoragePath.trim())
    if (pngBytes) {
      await setzeYoutubeThumbnail({ ownerUserId: owner, videoId: input.videoId, pngBytes })
      thumbnailUpdated = true
    } else {
      warnings.push('Thumbnail-Datei konnte nicht aus Storage geladen werden.')
    }
  }

  if (input.postPinnedComment && input.pinnedCommentText?.trim()) {
    try {
      await posteYoutubeKommentar({
        ownerUserId: owner,
        videoId: input.videoId,
        text: input.pinnedCommentText.trim(),
      })
      commentPosted = true
    } catch (e) {
      warnings.push(e instanceof Error ? e.message : 'Kommentar konnte nicht gepostet werden.')
    }
  }

  return { ok: true, updatedTitle, thumbnailUpdated, commentPosted, warnings }
}
