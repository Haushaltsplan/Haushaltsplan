/**
 * 48h Post-Publish Rescue Engine:
 * Erkennt unterperformende Videos aus deinen eigenen Analytics-Snapshots (`< 65%` Kanal-Median oder CTR `< 3,5%`),
 * erzeugt ein Rescue-Paket (gescorte Titel-Varianten, View-Forecast, Title/Thumbnail-Win-Inspiration &
 * korrekter Pinned Comment). KEIN A/B/C-Zwang und KEINE hässlichen CSS-Kacheln mehr:
 * - Standard: Aktuelles YouTube-Thumbnail unangetastet lassen (nur Titel retten)
 * - Optional auf Klick: 1 echtes KI-Thumbnail via `vidiq_generate_thumbnail` (+ `vidiq_refine_thumbnail`)
 * - Optional: Eigenes Thumbnail (PNG/JPG, max. 2 MB) hochladen und live auf YouTube setzen.
 */
import 'server-only'

import { requireOwnerUserId } from '@/lib/request-owner'
import { leseAnalyticsConfig } from '@/lib/youtube/analytics/analytics-config'
import { ladeVideosMitLetztemSnapshot } from '@/lib/youtube/analytics/analytics-store-server'
import { ladeThumbnailBytesAusStorage } from '@/lib/youtube/thumbnail/thumbnail-pipeline-server'
import type { ThumbnailFormat } from '@/lib/youtube/thumbnail/thumbnail-generator-server'
import { alleMarktTicker, findeMarktAktie } from '@/lib/youtube/vidiq/vidiq-market-universe'
import { istVidiqKonfiguriert } from '@/lib/youtube/vidiq/vidiq-mcp-client'
import {
  baueOptimierteVidiqSeoTags,
  baueSmartPinnedComment,
  extrahiereTickerAusText,
  parseVidiqGeneratedThumbnail,
  parseVidiqKeywords,
  parseVidiqSearchSuggestions,
  parseVidiqTitleCandidates,
  parseVidiqTitleScore,
} from '@/lib/youtube/vidiq/vidiq-scoring'
import {
  holeTitleThumbnailWinsMitVidiq,
  prognostiziereViewsMitVidiq,
} from '@/lib/youtube/vidiq/vidiq-slot-pitcher-server'
import { rufeVidiqToolMitCacheUndGuard } from '@/lib/youtube/vidiq/vidiq-store-server'
import type {
  VidiqAiThumbnailResult,
  VidiqRescueCandidate,
  VidiqRescuePackage,
  VidiqTitleCandidate,
} from '@/lib/youtube/vidiq/vidiq-types'
import {
  aktualisiereYoutubeVideoMetadaten,
  posteYoutubeKommentar,
  setzeYoutubeThumbnail,
} from '@/lib/youtube/youtube-upload-server'

const MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024

function median(nums: number[]): number {
  const s = nums.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b)
  if (!s.length) return 0
  const m = Math.floor(s.length / 2)
  return s.length % 2 === 0 ? (s[m - 1] + s[m]) / 2 : s[m]
}

function mapFormat(videoType: string, title: string): ThumbnailFormat {
  if (/\b(top\s*5|5\s+stocks|five stocks|buy zone)\b/i.test(title)) return 'top5'
  if (videoType === 'duel' || /\b(vs\.?|versus|head to head)\b/i.test(title)) return 'aktienduell'
  if (videoType === 'earnings' || /\b(earnings|q[1-4]\s*20\d{2}|quarterly results)\b/i.test(title)) {
    return 'quarterly_earnings'
  }
  return 'aktienanalyse'
}

function buildThumbnailCreativeQuery(input: {
  title: string
  format?: string
  ticker?: string
  tickerB?: string | null
  companyName?: string
  companyNameB?: string | null
  creativeDirection?: string
}): string {
  const nameA = input.companyName || input.ticker || 'the company'
  const nameB = input.companyNameB || input.tickerB || ''
  const parts: string[] = []

  if (input.format === 'aktienduell' && nameB) {
    parts.push(
      `High-contrast YouTube finance thumbnail split-screen showdown: ${nameA} (${input.ticker ?? ''}) vs ${nameB} (${input.tickerB ?? ''}).`,
      `Editorial, cinematic dark lighting with bold left-vs-right color contrast (emerald/gold vs crimson/blue), clean iconic visual motifs representing both brands, dramatic glowing divider line.`,
      `Maximum 2 to 3 bold ultra-legible words only (e.g. "BETTER BUY?" or "CLEAR WINNER"), zero small text, zero clutter, designed for mobile YouTube CTR.`,
    )
  } else if (input.format === 'quarterly_earnings') {
    parts.push(
      `High-contrast YouTube finance thumbnail for ${nameA} (${input.ticker ?? ''}) quarterly earnings analysis.`,
      `Cinematic editorial style, dramatic rising or falling glowing chart backdrop, crisp corporate visual identity, sharp depth of field.`,
      `Maximum 2 to 3 bold ultra-legible words only, zero small text, zero clutter, strong curiosity gap for mobile CTR.`,
    )
  } else if (input.format === 'top5') {
    parts.push(
      `High-contrast YouTube investing thumbnail for "${input.title}".`,
      `Editorial dark studio composition featuring crisp glowing financial chart visuals and a striking #1 focal spotlight, dramatic color contrast.`,
      `Maximum 2 to 3 bold ultra-legible words only, zero clutter, engineered for high mobile YouTube CTR.`,
    )
  } else {
    parts.push(
      `High-contrast YouTube stock analysis thumbnail for ${nameA} (${input.ticker ?? ''}) matching the title "${input.title}".`,
      `Cinematic editorial financial magazine style, dramatic lighting, crisp focal subject representing ${nameA}, dynamic glowing stock chart depth in background.`,
      `Maximum 2 to 3 bold ultra-legible words only, zero small text, zero clutter, engineered for high mobile YouTube CTR.`,
    )
  }

  if (input.creativeDirection?.trim()) {
    parts.push(`User direction: ${input.creativeDirection.trim().slice(0, 600)}`)
  }
  return parts.join(' ').slice(0, 1900)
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
        reason = `Leicht unter Median (${ratioPct}%) — beobachten oder neuen Titel testen.`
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
  const tickers = extrahiereTickerAusText(currentTitle, alleMarktTicker())
  const ticker = tickers[0] ?? 'STOCK'
  const tickerB = tickers[1] ?? null
  const companyName = findeMarktAktie(ticker)?.name ?? ticker
  const companyNameB = tickerB ? (findeMarktAktie(tickerB)?.name ?? tickerB) : null
  const format = mapFormat(found.video.videoType, currentTitle)
  const currentThumbnailUrl =
    found.video.thumbnailUrl || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
  const currentTags = found.video.tags ?? []

  const primaryQuery =
    format === 'aktienduell' && tickerB
      ? `${ticker} vs ${tickerB} stock`
      : format === 'quarterly_earnings'
        ? `${companyName} earnings`
        : format === 'top5'
          ? 'best stocks to buy now'
          : `${companyName} stock analysis`

  let titleCandidates: VidiqTitleCandidate[] = [{ title: currentTitle, score: null, source: 'base' }]
  let winInspiration = [] as Awaited<ReturnType<typeof holeTitleThumbnailWinsMitVidiq>>['wins']
  let keywords = [] as ReturnType<typeof parseVidiqKeywords>
  let autocompleteSuggestions: string[] = []

  if (istVidiqKonfiguriert()) {
    const [genRes, winsRes, kwRes, suggestRes] = await Promise.all([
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
      rufeVidiqToolMitCacheUndGuard({
        toolName: 'vidiq_keyword_research',
        args: {
          mode: 'research',
          keyword: primaryQuery,
          includeRelated: true,
          language: 'en',
          country: 'US',
          limit: 15,
        },
        ttlSeconds: 48 * 3600,
        callerContext: 'manual',
        estimatedCredits: 5,
      }),
      rufeVidiqToolMitCacheUndGuard({
        toolName: 'vidiq_channel_analytics_extended',
        args: {
          report: 'search_suggestions',
          query: primaryQuery,
          language: 'en',
          country: 'US',
        },
        ttlSeconds: 48 * 3600,
        callerContext: 'manual',
        estimatedCredits: 5,
      }),
    ])

    if (genRes.ok && genRes.data) {
      titleCandidates.push(...parseVidiqTitleCandidates(genRes.data))
    }
    winInspiration = winsRes.wins.slice(0, 4)
    if (kwRes.ok && kwRes.data) {
      keywords = parseVidiqKeywords(kwRes.data, primaryQuery)
    }
    if (suggestRes.ok && suggestRes.data) {
      autocompleteSuggestions = parseVidiqSearchSuggestions(suggestRes.data)
    }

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
  const forecast = await prognostiziereViewsMitVidiq({
    title: bestTitle,
    contextType: format,
    caption: found.video.description.slice(0, 400),
  }).catch(() => null)

  const optimizedTags = baueOptimierteVidiqSeoTags({
    ticker,
    tickerB,
    companyName,
    companyNameB,
    contextType: format,
    primaryKeyword: keywords[0]?.keyword ?? primaryQuery,
    keywords,
    autocompleteSuggestions,
    baseTags: currentTags,
  })

  const pinnedComment = baueSmartPinnedComment({
    ticker,
    tickerB,
    companyName,
    template: format,
  })

  return {
    videoId,
    currentTitle,
    currentThumbnailUrl,
    currentTags,
    optimizedTags,
    detectedFormat: format,
    ticker,
    tickerB,
    companyName,
    companyNameB,
    titleCandidates,
    topTitleForecast: forecast,
    thumbnailPack: null,
    winInspiration,
    pinnedComment,
  }
}

export async function generiereVidiqAiThumbnailFuerVideo(input: {
  videoId: string
  title: string
  creativeDirection?: string
  description?: string
  format?: string
  ticker?: string
  tickerB?: string | null
}): Promise<VidiqAiThumbnailResult> {
  if (!istVidiqKonfiguriert()) {
    throw new Error('VIDIQ_API_KEY ist nicht konfiguriert.')
  }

  const tickers =
    input.ticker
      ? [input.ticker, ...(input.tickerB ? [input.tickerB] : [])]
      : extrahiereTickerAusText(input.title, alleMarktTicker())
  const ticker = tickers[0] ?? 'STOCK'
  const tickerB = input.tickerB ?? tickers[1] ?? null
  const format = input.format || mapFormat('', input.title)
  const companyName = findeMarktAktie(ticker)?.name ?? ticker
  const companyNameB = tickerB ? (findeMarktAktie(tickerB)?.name ?? tickerB) : null

  const userQuery = buildThumbnailCreativeQuery({
    title: input.title,
    format,
    ticker,
    tickerB,
    companyName,
    companyNameB,
    creativeDirection: input.creativeDirection,
  })

  const res = await rufeVidiqToolMitCacheUndGuard({
    toolName: 'vidiq_generate_thumbnail',
    args: {
      videoId: input.videoId,
      title: input.title.slice(0, 100),
      description: input.description?.slice(0, 1500) || undefined,
      userQuery,
      purpose: 'thumbnail',
      orientation: 'landscape',
    },
    ttlSeconds: 24 * 3600,
    callerContext: 'manual',
    estimatedCredits: 22,
    pollAsync: true,
    timeoutMs: 90_000,
    skipCache: Boolean(input.creativeDirection?.trim()),
  })

  if (!res.ok || !res.data) {
    throw new Error(res.reason || 'vidIQ Thumbnail-Generierung fehlgeschlagen.')
  }
  const parsed = parseVidiqGeneratedThumbnail(res.data)
  if (!parsed) {
    throw new Error('vidIQ hat keine gültige Thumbnail-Bild-URL zurückgegeben.')
  }
  return parsed
}

export async function verfeinereVidiqAiThumbnail(input: {
  videoId: string
  title: string
  sourceThumbnailUrl: string
  instructions: string
}): Promise<VidiqAiThumbnailResult> {
  if (!istVidiqKonfiguriert()) {
    throw new Error('VIDIQ_API_KEY ist nicht konfiguriert.')
  }
  if (!/^https:\/\//i.test(input.sourceThumbnailUrl.trim())) {
    throw new Error('Ungültige Quell-Thumbnail-URL.')
  }
  if (!input.instructions.trim()) {
    throw new Error('Bitte beschreibe kurz, was geändert werden soll.')
  }

  const res = await rufeVidiqToolMitCacheUndGuard({
    toolName: 'vidiq_refine_thumbnail',
    args: {
      sourceThumbnail: input.sourceThumbnailUrl.trim(),
      instructions: input.instructions.trim().slice(0, 1000),
      videoId: input.videoId,
      title: input.title.slice(0, 100),
      orientation: 'landscape',
    },
    ttlSeconds: 24 * 3600,
    callerContext: 'manual',
    estimatedCredits: 22,
    pollAsync: true,
    timeoutMs: 90_000,
    skipCache: true,
  })

  if (!res.ok || !res.data) {
    throw new Error(res.reason || 'vidIQ Thumbnail-Nachbesserung fehlgeschlagen.')
  }
  const parsed = parseVidiqGeneratedThumbnail(res.data)
  if (!parsed) {
    throw new Error('vidIQ hat nach dem Nachbessern keine gültige Bild-URL zurückgegeben.')
  }
  return parsed
}

function decodeThumbnailDataUrl(dataUrl: string): { bytes: Buffer; contentType: 'image/png' | 'image/jpeg' } {
  const m = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg));base64,([A-Za-z0-9+/=\s]+)$/i)
  if (!m) {
    throw new Error('Ungültiges Bildformat — bitte PNG oder JPG verwenden.')
  }
  const rawType = m[1].toLowerCase()
  const contentType: 'image/png' | 'image/jpeg' = rawType === 'image/png' ? 'image/png' : 'image/jpeg'
  const bytes = Buffer.from(m[2].replace(/\s+/g, ''), 'base64')
  if (bytes.length === 0) throw new Error('Leere Bilddatei.')
  if (bytes.length > MAX_THUMBNAIL_BYTES) {
    throw new Error(`Thumbnail ist zu groß (${(bytes.length / 1024 / 1024).toFixed(2)} MB). YouTube erlaubt maximal 2 MB.`)
  }
  return { bytes, contentType }
}

async function fetchRemoteThumbnail(imageUrl: string): Promise<{ bytes: Buffer; contentType: 'image/png' | 'image/jpeg' }> {
  if (!/^https:\/\//i.test(imageUrl)) {
    throw new Error('Nur HTTPS-Thumbnail-URLs sind erlaubt.')
  }
  const res = await fetch(imageUrl, { cache: 'no-store' })
  if (!res.ok) {
    throw new Error(`Thumbnail konnte nicht geladen werden (HTTP ${res.status}).`)
  }
  const ctHeader = (res.headers.get('content-type') || '').toLowerCase()
  let contentType: 'image/png' | 'image/jpeg' = ctHeader.includes('jpeg') || ctHeader.includes('jpg') ? 'image/jpeg' : 'image/png'
  const ab = await res.arrayBuffer()
  const bytes = Buffer.from(ab)
  if (bytes.length > MAX_THUMBNAIL_BYTES) {
    throw new Error(`Thumbnail ist zu groß (${(bytes.length / 1024 / 1024).toFixed(2)} MB). YouTube erlaubt maximal 2 MB.`)
  }
  // Magic-Byte Check für JPEG/PNG als zusätzliche Sicherheit
  if (bytes[0] === 0xff && bytes[1] === 0xd8) contentType = 'image/jpeg'
  else if (bytes[0] === 0x89 && bytes[1] === 0x50) contentType = 'image/png'
  return { bytes, contentType }
}

export async function wendeRescueAufYoutubeAn(input: {
  videoId: string
  newTitle?: string | null
  newTags?: string[] | null
  thumbnailStoragePath?: string | null
  thumbnailImageUrl?: string | null
  thumbnailDataUrl?: string | null
  pinnedCommentText?: string | null
  postPinnedComment?: boolean
}): Promise<{
  ok: boolean
  updatedTitle?: string
  tagsUpdated: boolean
  thumbnailUpdated: boolean
  commentPosted: boolean
  warnings: string[]
  error?: string
}> {
  const owner = requireOwnerUserId()
  const warnings: string[] = []
  let updatedTitle: string | undefined
  let tagsUpdated = false
  let thumbnailUpdated = false
  let commentPosted = false
  let attemptedUpdate = false

  const cleanNewTitle = input.newTitle?.trim() || null
  const cleanNewTags = Array.isArray(input.newTags) && input.newTags.length > 0 ? input.newTags : null

  if (cleanNewTitle || cleanNewTags) {
    attemptedUpdate = true
    try {
      const res = await aktualisiereYoutubeVideoMetadaten({
        ownerUserId: owner,
        videoId: input.videoId,
        title: cleanNewTitle ?? undefined,
        tags: cleanNewTags ?? undefined,
      })
      if (cleanNewTitle) updatedTitle = res.title
      if (cleanNewTags && res.tagsUpdated) tagsUpdated = true
    } catch (e) {
      const rawMsg = e instanceof Error ? e.message : String(e)
      if (/UPDATE_TITLE_NOT_ALLOWED_DURING_TEST_AND_COMPARE|TEST_AND_COMPARE/i.test(rawMsg)) {
        warnings.push(
          'Titel konnte nicht geändert werden: Auf diesem Video läuft in YouTube Studio gerade ein aktiver „Test & Compare“ (A/B-Test). Bitte beende den Test zuerst in YouTube Studio → Video-Details → Testen & Vergleichen.',
        )
        // Falls zusätzlich neue SEO-Tags gewünscht sind, diese getrennt OHNE Titeländerung setzen!
        if (cleanNewTags) {
          try {
            const tagOnly = await aktualisiereYoutubeVideoMetadaten({
              ownerUserId: owner,
              videoId: input.videoId,
              tags: cleanNewTags,
            })
            if (tagOnly.tagsUpdated) tagsUpdated = true
          } catch (tagErr) {
            const tagMsg = tagErr instanceof Error ? tagErr.message : String(tagErr)
            warnings.push(`SEO-Tags-Update fehlgeschlagen: ${tagMsg}`)
          }
        }
      } else {
        warnings.push(`${cleanNewTitle ? 'Titel-' : ''}Metadaten-Update fehlgeschlagen: ${rawMsg}`)
      }
    }
  }

  if (input.thumbnailDataUrl?.trim()) {
    attemptedUpdate = true
    try {
      const { bytes, contentType } = decodeThumbnailDataUrl(input.thumbnailDataUrl.trim())
      await setzeYoutubeThumbnail({ ownerUserId: owner, videoId: input.videoId, pngBytes: bytes, contentType })
      thumbnailUpdated = true
    } catch (e) {
      const rawMsg = e instanceof Error ? e.message : String(e)
      if (/TEST_AND_COMPARE/i.test(rawMsg)) {
        warnings.push(
          'Thumbnail konnte nicht geändert werden: Auf diesem Video läuft in YouTube Studio gerade ein aktiver „Test & Compare“ (A/B-Test). Bitte beende den Test zuerst.',
        )
      } else {
        warnings.push(`Thumbnail-Update fehlgeschlagen: ${rawMsg}`)
      }
    }
  } else if (input.thumbnailImageUrl?.trim()) {
    attemptedUpdate = true
    try {
      const { bytes, contentType } = await fetchRemoteThumbnail(input.thumbnailImageUrl.trim())
      await setzeYoutubeThumbnail({ ownerUserId: owner, videoId: input.videoId, pngBytes: bytes, contentType })
      thumbnailUpdated = true
    } catch (e) {
      const rawMsg = e instanceof Error ? e.message : String(e)
      if (/TEST_AND_COMPARE/i.test(rawMsg)) {
        warnings.push(
          'Thumbnail konnte nicht geändert werden: Auf diesem Video läuft in YouTube Studio gerade ein aktiver „Test & Compare“ (A/B-Test). Bitte beende den Test zuerst.',
        )
      } else {
        warnings.push(`Thumbnail-Update fehlgeschlagen: ${rawMsg}`)
      }
    }
  } else if (input.thumbnailStoragePath?.trim()) {
    attemptedUpdate = true
    try {
      const pngBytes = await ladeThumbnailBytesAusStorage(input.thumbnailStoragePath.trim())
      if (pngBytes) {
        await setzeYoutubeThumbnail({ ownerUserId: owner, videoId: input.videoId, pngBytes, contentType: 'image/png' })
        thumbnailUpdated = true
      } else {
        warnings.push('Thumbnail-Datei konnte nicht aus Storage geladen werden.')
      }
    } catch (e) {
      const rawMsg = e instanceof Error ? e.message : String(e)
      if (/TEST_AND_COMPARE/i.test(rawMsg)) {
        warnings.push(
          'Thumbnail konnte nicht geändert werden: Auf diesem Video läuft in YouTube Studio gerade ein aktiver „Test & Compare“ (A/B-Test). Bitte beende den Test zuerst.',
        )
      } else {
        warnings.push(`Thumbnail-Update fehlgeschlagen: ${rawMsg}`)
      }
    }
  }

  if (input.postPinnedComment && input.pinnedCommentText?.trim()) {
    attemptedUpdate = true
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

  const anySuccess = Boolean(updatedTitle) || tagsUpdated || thumbnailUpdated || commentPosted
  if (attemptedUpdate && !anySuccess) {
    return {
      ok: false,
      updatedTitle,
      tagsUpdated,
      thumbnailUpdated,
      commentPosted,
      warnings,
      error: warnings[0] ?? 'YouTube-Update konnte nicht durchgeführt werden.',
    }
  }

  return { ok: true, updatedTitle, tagsUpdated, thumbnailUpdated, commentPosted, warnings }
}
