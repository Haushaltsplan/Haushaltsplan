/** @Handle → channel_id (UC…) → Long-Form-Playlist (UULF…). */

import { handleOhneAt } from '@/lib/youtube/kommentare/handles'
import { ytJson } from '@/lib/youtube/kommentare/yt-http'

const WEB = { clientName: 'WEB', clientVersion: '2.20241126.01.00' }

type ResolveAntwort = {
  endpoint?: { browseEndpoint?: { browseId?: string } }
  error?: { message?: string; status?: string }
}

export function playlistIdAusChannelId(channelId: string): string {
  const id = channelId.trim()
  if (!/^UC[\w-]{10,}$/.test(id)) throw new Error(`Keine Channel-ID: ${id}`)
  return `UULF${id.slice(2)}`
}

export async function channelIdAusHandle(handle: string): Promise<string> {
  const name = handleOhneAt(handle)
  if (!name) throw new Error('Handle fehlt.')
  const data = await ytJson<ResolveAntwort>('navigation/resolve_url', {
    url: `https://www.youtube.com/@${name}`,
  }, WEB)
  const id = data.endpoint?.browseEndpoint?.browseId?.trim() ?? ''
  if (!/^UC[\w-]{10,}$/.test(id)) {
    const grund = data.error?.message || data.error?.status || 'kein Kanal'
    throw new Error(`@${name} ließ sich nicht auflösen (${grund}).`)
  }
  return id
}
