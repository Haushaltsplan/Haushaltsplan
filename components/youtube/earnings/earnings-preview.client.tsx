'use client'

import { Player } from '@remotion/player'
import { useMemo } from 'react'
import {
  EARNINGS_FPS,
  EARNINGS_HEIGHT,
  EARNINGS_WIDTH,
  type EarningsVideoPlan,
} from '@/lib/youtube/earnings/earnings-types'
import { QuarterlyEarnings } from '@/remotion/earnings/QuarterlyEarnings'
import { computeEarningsTimeline } from '@/remotion/earnings/earnings-timeline'

export default function EarningsPreview({
  plan,
  chapterBlobUrls,
}: {
  plan: EarningsVideoPlan
  chapterBlobUrls: Record<string, string>
}) {
  const browserPlan = useMemo<EarningsVideoPlan>(
    () => ({
      ...plan,
      backgroundMusicSrc: plan.backgroundMusicSrc
        ? plan.backgroundMusicSrc.startsWith('/')
          ? plan.backgroundMusicSrc
          : `/${plan.backgroundMusicSrc}`
        : null,
      kanalLogoUrl: plan.kanalLogoUrl
        ? plan.kanalLogoUrl.startsWith('/')
          ? plan.kanalLogoUrl
          : `/${plan.kanalLogoUrl}`
        : null,
      chapters: plan.chapters.map((ch) => ({
        ...ch,
        audioPath: chapterBlobUrls[ch.id] ?? null,
      })),
    }),
    [plan, chapterBlobUrls],
  )

  const timeline = useMemo(() => computeEarningsTimeline(browserPlan), [browserPlan])
  const sek = Math.round(timeline.durationInFrames / EARNINGS_FPS)
  const vertont = browserPlan.chapters.filter((c) => Boolean(c.audioPath)).length

  return (
    <div>
      <Player
        component={QuarterlyEarnings}
        inputProps={browserPlan}
        durationInFrames={timeline.durationInFrames}
        fps={EARNINGS_FPS}
        compositionWidth={EARNINGS_WIDTH}
        compositionHeight={EARNINGS_HEIGHT}
        controls
        clickToPlay
        initiallyMuted={false}
        showVolumeControls
        numberOfSharedAudioTags={10}
        style={{ width: '100%', aspectRatio: '16 / 9', borderRadius: 14, overflow: 'hidden', border: '1px solid rgba(243,241,236,0.09)' }}
      />
      <p className="mt-2 text-xs text-[var(--app-text-muted)]">
        Laufzeit: {Math.floor(sek / 60)}:{String(sek % 60).padStart(2, '0')} Min. · {vertont}/4 Kapitel vertont
      </p>
    </div>
  )
}
