import type { Metadata } from 'next'
import { YoutubeHubClient } from '@/components/youtube/youtube-hub.client'

export const metadata: Metadata = {
  title: 'YouTube Studio',
  description: 'Autonomer KI-Agent und Longform-Studios für Aktienanalysen, Aktienduelle, Quarterly Earnings und YouTube-Kommentare.',
}

export default function YoutubePage() {
  return <YoutubeHubClient />
}
