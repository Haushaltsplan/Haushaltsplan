'use client'

import { Player } from '@remotion/player'
import { useMemo } from 'react'
import { TOP5_FPS, TOP5_HEIGHT, TOP5_WIDTH, type Top5VideoPlan } from '@/lib/youtube/top5/top5-types'
import { Top5BuyZone } from '@/remotion/top5/Top5BuyZone'
import { computeTop5Timeline } from '@/remotion/top5/top5-timeline'

export default function Top5Preview({ plan }: { plan: Top5VideoPlan }) {
  const durationInFrames = useMemo(
    () => Math.max(TOP5_FPS * 3, computeTop5Timeline(plan).durationInFrames),
    [plan],
  )
  return (
    <div className="overflow-hidden rounded-[14px] border border-[var(--app-border)] bg-black">
      <Player
        component={Top5BuyZone}
        inputProps={plan}
        durationInFrames={durationInFrames}
        compositionWidth={TOP5_WIDTH}
        compositionHeight={TOP5_HEIGHT}
        fps={TOP5_FPS}
        controls
        acknowledgeRemotionLicense
        style={{ width: '100%', aspectRatio: '16 / 9' }}
      />
    </div>
  )
}
