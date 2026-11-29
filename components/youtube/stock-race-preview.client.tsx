'use client'

import { Player } from '@remotion/player'
import { useMemo } from 'react'
import { StockRace } from '@/remotion/StockRace'
import { berechneStockRaceTimeline } from '@/remotion/stock-race-timeline'
import { STOCK_RACE_FPS, STOCK_RACE_HEIGHT, STOCK_RACE_WIDTH, type StockRaceProps } from '@/remotion/stock-race-types'

export default function StockRacePreview({ props }: { props: StockRaceProps }) {
  const dauer = useMemo(() => berechneStockRaceTimeline(props).durationInFrames, [props])
  const sekunden = dauer / STOCK_RACE_FPS
  return (
    <div>
      <Player
        key={`${props.spoken.length}-${props.voiceSrc?.length ?? 0}-${props.musicSrc ?? 'stumm'}-${props.punkte.length}-${props.eventLabel}`}
        component={StockRace}
        inputProps={props}
        durationInFrames={dauer}
        fps={STOCK_RACE_FPS}
        compositionWidth={STOCK_RACE_WIDTH}
        compositionHeight={STOCK_RACE_HEIGHT}
        controls
        loop
        clickToPlay
        initiallyMuted={false}
        initialVolume={1}
        showVolumeControls
        numberOfSharedAudioTags={8}
        style={{ width: '100%', aspectRatio: '9 / 16', borderRadius: 18, overflow: 'hidden' }}
      />
      <p className="mt-2 text-center text-xs text-[var(--app-text-muted)]">
        {sekunden.toFixed(1)} Sekunden · Deckel 22 · 60 fps
      </p>
    </div>
  )
}
