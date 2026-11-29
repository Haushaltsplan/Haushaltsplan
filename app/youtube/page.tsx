import type { Metadata } from 'next'
import { YoutubeShortsClient } from '@/components/youtube/youtube-shorts.client'

export const metadata: Metadata = {
  title: 'YouTube',
  description: 'Moat Check Shorts, Aktienkursentwicklung, Long-Form-Aktienanalysen und Kommentar-Entwürfe für YouTube.',
}

export default function YoutubePage() {
  return <YoutubeShortsClient />
}
