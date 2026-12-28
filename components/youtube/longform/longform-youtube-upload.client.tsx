'use client'

import { useMemo } from 'react'
import type { LongformMusikTrack } from '@/lib/youtube/longform/longform-musik'
import type { LongformProjektZustand } from '@/lib/youtube/longform/longform-types'
import {
  baueLongformYoutubeBeschreibung,
  baueLongformYoutubeTags,
  baueLongformYoutubeTitel,
} from '@/lib/youtube/longform/longform-youtube-meta'
import { baueSrtAusKapiteln } from '@/lib/youtube/youtube-publish-types'
import { YoutubePublishPanel } from '@/components/youtube/youtube-publish-panel.client'

export function LongformYoutubeUpload({
  projektId,
  zustand,
  katalog,
  gerendertesBlob,
  disabled = false,
}: {
  projektId: string
  zustand: LongformProjektZustand
  katalog: LongformMusikTrack[]
  gerendertesBlob: { blob: Blob; dateiname: string } | null
  disabled?: boolean
}) {
  const initialTitle = useMemo(() => baueLongformYoutubeTitel(zustand), [zustand])
  const initialDescription = useMemo(() => baueLongformYoutubeBeschreibung(zustand, katalog), [zustand, katalog])
  const autoTags = useMemo(() => baueLongformYoutubeTags(zustand), [zustand])

  const autoSrtContent = useMemo(() => {
    let cursorSec = 0
    const entries: Array<{ startSec: number; endSec: number; text: string }> = []
    for (const ab of zustand.skript?.abschnitte ?? []) {
      const text = ab.saetze.map((s) => s.displayText || s.text || '').join(' ').trim()
      const woerter = text.split(/\s+/).filter(Boolean).length
      const dauerSec = Math.max(10, Math.round(woerter / 2.4))
      if (text) {
        entries.push({ startSec: cursorSec, endSec: cursorSec + dauerSec, text })
      }
      cursorSec += dauerSec
    }
    return entries.length ? baueSrtAusKapiteln(entries) : null
  }, [zustand.skript])

  return (
    <YoutubePublishPanel
      heading="Direkt zu YouTube (Publish Center)"
      projectKey={projektId}
      initialTitle={initialTitle}
      initialDescription={initialDescription}
      autoTags={autoTags}
      autoSrtContent={autoSrtContent}
      renderedBlob={gerendertesBlob}
      brandThumbnailContext={{
        format: 'aktienanalyse',
        ticker: zustand.faktenblatt.ticker,
        companyName: zustand.faktenblatt.firmenname,
      }}
      vidiqContext={{
        contextType: 'aktienanalyse',
        ticker: zustand.faktenblatt.ticker,
        companyName: zustand.faktenblatt.firmenname,
      }}
      disabled={disabled}
    />
  )
}
