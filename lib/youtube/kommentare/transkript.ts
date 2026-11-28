/** Englische Untertitel, sonst Titel + Beschreibung. Hart auf 12.000 Zeichen gekürzt. */

import { kuerze, textAusUntertitel } from '@/lib/youtube/kommentare/text'
import { ytJson, ytText } from '@/lib/youtube/kommentare/yt-http'

const MAX_ZEICHEN = 12_000
const MIN_TRANSKRIPT = 400
const ANDROID = { clientName: 'ANDROID', clientVersion: '20.10.38' }

type CaptionTrack = { baseUrl?: string; languageCode?: string; kind?: string }

type PlayerAntwort = {
  captions?: { playerCaptionsTracklistRenderer?: { captionTracks?: CaptionTrack[] } }
}

export type AnalyseText = { text: string; quelle: 'transkript' | 'rss' }

function englischeSpur(tracks: CaptionTrack[]): CaptionTrack | null {
  const en = tracks.filter((t) => (t.languageCode ?? '').toLowerCase().startsWith('en') && t.baseUrl)
  return en.find((t) => t.kind !== 'asr') ?? en[0] ?? null
}

async function englischesTranskript(videoId: string): Promise<string | null> {
  try {
    const data = await ytJson<PlayerAntwort>('player', { videoId }, ANDROID)
    const spur = englischeSpur(data.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [])
    if (!spur?.baseUrl) return null
    const url = new URL(spur.baseUrl)
    url.searchParams.delete('fmt')
    const roh = await ytText(url.toString())
    const text = kuerze(textAusUntertitel(roh), MAX_ZEICHEN)
    return text.length >= MIN_TRANSKRIPT ? text : null
  } catch {
    return null
  }
}

export async function textFuerVideo(video: {
  videoId: string
  titel: string
  beschreibung: string
}): Promise<AnalyseText> {
  const transkript = await englischesTranskript(video.videoId)
  if (transkript) return { text: transkript, quelle: 'transkript' }
  const rss = kuerze(
    [`Title: ${video.titel}`, video.beschreibung ? `Description: ${video.beschreibung}` : '']
      .filter(Boolean)
      .join('\n\n'),
    MAX_ZEICHEN,
  )
  return { text: rss, quelle: 'rss' }
}
