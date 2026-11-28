/** Long-Form-RSS: https://www.youtube.com/feeds/videos.xml?playlist_id=UULF… */

import { decodeXml } from '@/lib/youtube/kommentare/text'
import { ytText } from '@/lib/youtube/kommentare/yt-http'

export type RssVideo = {
  videoId: string
  titel: string
  beschreibung: string
  veroeffentlichtAm: string | null
}

export type RssFeed = {
  kanalName: string | null
  videos: RssVideo[]
}

function tag(block: string, name: string): string {
  const re = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'i')
  const m = block.match(re)
  if (!m?.[1]) return ''
  return decodeXml(m[1]).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
}

export function parseRss(xml: string): RssFeed {
  const kopf = xml.split(/<entry\b/i)[0] ?? xml
  const kanalName = tag(kopf, 'name') || null
  const videos: RssVideo[] = []
  const gesehen = new Set<string>()
  for (const block of xml.split(/<entry\b/i).slice(1)) {
    const videoId = tag(block, 'yt:videoId')
    if (!videoId || gesehen.has(videoId)) continue
    gesehen.add(videoId)
    const published = tag(block, 'published')
    const zeit = published && !Number.isNaN(Date.parse(published)) ? new Date(published).toISOString() : null
    videos.push({
      videoId,
      titel: tag(block, 'title') || 'Ohne Titel',
      beschreibung: tag(block, 'media:description'),
      veroeffentlichtAm: zeit,
    })
  }
  videos.sort((a, b) => (b.veroeffentlichtAm ?? '').localeCompare(a.veroeffentlichtAm ?? ''))
  return { kanalName, videos }
}

export async function ladeLongformFeed(playlistId: string): Promise<RssFeed> {
  const xml = await ytText(`https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(playlistId)}`)
  if (!xml.includes('<feed')) throw new Error('Feed ist kein YouTube-RSS.')
  return parseRss(xml)
}
