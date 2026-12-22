/** Wrapper auf das einheitliche institutionelle Dark-Mode Like-&-Subscribe-Overlay. */
import { LONGFORM_KANAL_LOGO, LONGFORM_KANAL_NAME } from '../../lib/youtube/longform/longform-kanal'
import { SilentSubscribeBanner } from './v2/SilentSubscribeBanner'

export const ABO_KLICK_LIKE = 42
export const ABO_KLICK_ABO = 84

export function LongAbo({
  dauer,
  akzent,
  kanalName = LONGFORM_KANAL_NAME,
  kanalLogoUrl = LONGFORM_KANAL_LOGO,
  nextChapterLabel = 'UP NEXT · 04 THE CASH MACHINE',
}: {
  dauer: number
  text?: string
  akzent: string
  kanalName?: string
  kanalLogoUrl?: string | null
  tagline?: string
  nextChapterLabel?: string
}) {
  return (
    <SilentSubscribeBanner
      durationInFrames={dauer}
      kanalName={kanalName}
      kanalLogoUrl={kanalLogoUrl}
      accentColor={akzent}
      nextChapterLabel={nextChapterLabel}
      spokenBridge
    />
  )
}
