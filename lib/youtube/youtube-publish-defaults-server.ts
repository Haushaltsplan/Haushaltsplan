/**
 * Persistente Kanal-Upload-Defaults in Supabase (`youtube_publish_defaults`).
 * Fail-Open auf `DEFAULT_YOUTUBE_PUBLISH_SETTINGS`, falls Tabelle/Zeile noch nicht existiert.
 */
import 'server-only'

import { requireOwnerUserId } from '@/lib/request-owner'
import { createSupabaseAdmin } from '@/lib/supabase-admin'
import {
  DEFAULT_YOUTUBE_PUBLISH_SETTINGS,
  normalisierePublishSettings,
  type YoutubePublishSettings,
} from '@/lib/youtube/youtube-publish-types'

const TABELLE = 'youtube_publish_defaults'

export async function leseYoutubePublishDefaults(ownerUserId?: string): Promise<YoutubePublishSettings> {
  let owner: string
  try {
    owner = requireOwnerUserId(ownerUserId)
  } catch {
    return { ...DEFAULT_YOUTUBE_PUBLISH_SETTINGS }
  }
  try {
    const { data, error } = await createSupabaseAdmin()
      .from(TABELLE)
      .select('defaults')
      .eq('owner_user_id', owner)
      .maybeSingle()
    if (error || !data?.defaults) {
      return { ...DEFAULT_YOUTUBE_PUBLISH_SETTINGS }
    }
    return normalisierePublishSettings(data.defaults, DEFAULT_YOUTUBE_PUBLISH_SETTINGS)
  } catch {
    return { ...DEFAULT_YOUTUBE_PUBLISH_SETTINGS }
  }
}

export async function speichereYoutubePublishDefaults(
  settings: Partial<YoutubePublishSettings>,
  ownerUserId?: string,
): Promise<YoutubePublishSettings> {
  const owner = requireOwnerUserId(ownerUserId)
  const aktuell = await leseYoutubePublishDefaults(owner)
  const merged = normalisierePublishSettings(
    {
      ...aktuell,
      ...settings,
      // Defaults speichern niemals einen einmaligen Zukunfts-Termin oder Video-spezifischen Kommentar
      publishAt: null,
      recordingDate: null,
      pinnedCommentText: '',
    },
    DEFAULT_YOUTUBE_PUBLISH_SETTINGS,
  )

  const { error } = await createSupabaseAdmin().from(TABELLE).upsert({
    owner_user_id: owner,
    defaults: merged,
    updated_at: new Date().toISOString(),
  })

  if (error) {
    if (/relation .* does not exist|could not find the table/i.test(error.message)) {
      throw new Error(
        'Tabelle youtube_publish_defaults fehlt noch. Bitte `npm run db:youtube-agent` ausführen (Migration 20261228200000_youtube_publish_studio.sql).',
      )
    }
    throw new Error(`Upload-Defaults speichern fehlgeschlagen: ${error.message}`)
  }

  return merged
}
