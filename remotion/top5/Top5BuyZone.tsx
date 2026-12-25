/**
 * Haupt-Composition „Top5BuyZone“ (1920×1080 @ 30fps, 7 Kapitel, ~12 Min.).
 * 100 % Clean Voice — KEINE Hintergrundmusik!
 */
import { Audio } from '@remotion/media'
import { useMemo } from 'react'
import { AbsoluteFill, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion'
import { erzeugeUiSfxDataUri, uiSfxVolumenFuerTyp } from '../../lib/youtube/longform-v2/ui-sfx'
import { resolveTop5Tempo, type Top5VideoPlan } from '../../lib/youtube/top5/top5-types'
import { LONG_DISPLAY, LONG_MONO, LONG_MUTED, LONG_SANS, LONG_TEXT } from '../longform/long-look'
import { SilentSubscribeBanner } from '../longform/v2/SilentSubscribeBanner'
import { Ch01Top5Hook } from './scenes/Ch01Top5Hook'
import { Top5StockScene } from './scenes/Ch02Top5StockScene'
import { Ch07Top5Comparison } from './scenes/Ch07Top5Comparison'
import { computeTop5Timeline, type TimedTop5Chapter } from './top5-timeline'

function mediaSrc(src: string | null | undefined): string | null {
  if (!src) return null
  if (/^(https?:|blob:|data:)/i.test(src)) return src
  return staticFile(src.replace(/^\/+/, ''))
}

function Top5Bumper({
  rank,
  titel,
  accent,
  dauer,
}: {
  rank: number | null
  titel: string
  accent: string
  dauer: number
}) {
  const frame = useCurrentFrame()
  const op = interpolate(frame, [0, 8, dauer - 8, dauer], [0, 1, 1, 0], { extrapolateRight: 'clamp' })
  return (
    <AbsoluteFill
      style={{
        background: '#0A0A0C',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: op,
      }}
    >
      <div style={{ fontFamily: LONG_MONO, fontSize: 22, color: accent, letterSpacing: 4, fontWeight: 700 }}>
        {rank != null ? `COUNTDOWN · #${rank}` : 'FINAL MATRIX'}
      </div>
      <div style={{ marginTop: 14, fontFamily: LONG_DISPLAY, fontSize: 64, fontWeight: 800, color: LONG_TEXT, letterSpacing: -1.5 }}>
        {titel}
      </div>
    </AbsoluteFill>
  )
}

function Top5Outro({ plan }: { plan: Top5VideoPlan }) {
  const held = plan.comparison.stocks.filter((s) => s.owned === true).map((s) => s.ticker)
  const notHeld = plan.comparison.stocks.filter((s) => s.owned === false).map((s) => s.ticker)
  return (
    <AbsoluteFill
      style={{
        background: '#0A0A0C',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 96,
        textAlign: 'center',
      }}
    >
      <div style={{ fontFamily: LONG_MONO, fontSize: 16, color: '#6EE7B7', letterSpacing: 3 }}>
        DISCLOSURE &amp; DISCLAIMER
      </div>
      <h3 style={{ margin: '18px 0 0', fontFamily: LONG_DISPLAY, fontSize: 44, fontWeight: 700, color: LONG_TEXT }}>
        Educational &amp; Informational Purposes Only
      </h3>
      <p style={{ margin: '18px 0 0', maxWidth: 1100, fontFamily: LONG_SANS, fontSize: 24, lineHeight: 1.5, color: LONG_MUTED }}>
        This video does not constitute financial or investment advice.{' '}
        {held.length > 0 ? `Creator holds: ${held.join(', ')}. ` : ''}
        {notHeld.length > 0 ? `No position in: ${notHeld.join(', ')}.` : ''}
      </p>
      <div style={{ marginTop: 28, fontFamily: LONG_MONO, fontSize: 18, color: 'rgba(243,241,236,0.5)' }}>
        {plan.kanalName || 'DailyMoat'}
      </div>
    </AbsoluteFill>
  )
}

function Top5ProgressBar({
  chapters,
  totalFrames,
}: {
  chapters: TimedTop5Chapter[]
  totalFrames: number
}) {
  const frame = useCurrentFrame()
  const pct = Math.max(0, Math.min(100, (frame / Math.max(1, totalFrames - 1)) * 100))
  const active = chapters.find((c) => frame >= c.bumperFrom && frame < c.from + c.durationInFrames)
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, pointerEvents: 'none' }}>
      <div style={{ height: 4, width: '100%', background: 'rgba(255,255,255,0.06)' }}>
        <div style={{ height: '100%', width: `${pct}%`, background: '#10B981' }} />
      </div>
      {active && active.id !== 'ch01_hook' ? (
        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '14px 96px 0', fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>
          <span>TOP 5 BUY ZONE</span>
          <span>{active.titel.toUpperCase()}</span>
        </div>
      ) : null}
    </div>
  )
}

export const Top5BuyZone: React.FC<Top5VideoPlan> = (plan) => {
  const timeline = useMemo(() => computeTop5Timeline(plan), [plan])
  const tempo = resolveTop5Tempo(plan.wiedergabeTempo)
  const stockByRank = useMemo(
    () => new Map(plan.comparison.stocks.map((s) => [s.rank, s])),
    [plan.comparison.stocks],
  )

  return (
    <AbsoluteFill style={{ background: '#0A0A0C' }}>
      {timeline.chapters.flatMap((ch) => {
        const audioUrl = mediaSrc(ch.audioPath)
        const chTempo = ch.tempoApplied && ch.tempoApplied > 1 ? 1 : tempo
        const stock = ch.rank != null ? stockByRank.get(ch.rank) : undefined
        const nextStock = ch.rank != null && ch.rank > 1 ? stockByRank.get((ch.rank - 1) as 4 | 3 | 2 | 1) : null
        const nodes = []

        if (ch.bumperDurationInFrames > 0) {
          nodes.push(
            <Sequence key={`${ch.id}-b`} from={ch.bumperFrom} durationInFrames={ch.bumperDurationInFrames}>
              <Top5Bumper
                rank={ch.rank}
                titel={ch.titel}
                accent={stock?.brandColor ?? '#10B981'}
                dauer={ch.bumperDurationInFrames}
              />
            </Sequence>,
          )
        }

        nodes.push(
          <Sequence key={ch.id} from={ch.from} durationInFrames={ch.durationInFrames}>
            {ch.id === 'ch01_hook' ? (
              <Ch01Top5Hook plan={plan} />
            ) : ch.id === 'ch07_comparison' ? (
              <Ch07Top5Comparison plan={plan} />
            ) : stock ? (
              <Top5StockScene stock={stock} nextStock={nextStock} beats={ch.beats} />
            ) : (
              <Ch07Top5Comparison plan={plan} />
            )}

            {audioUrl ? (
              <Audio
                src={audioUrl}
                playbackRate={chTempo}
                preservePitch={chTempo !== 1}
                volume={(f) => (f >= ch.durationInFrames - 4 ? Math.max(0, (ch.durationInFrames - f) / 4) : 1)}
              />
            ) : null}

            {plan.uiSfxEnabled
              ? ch.beats.map((b) =>
                  b.sfxType ? (
                    <Sequence key={`sfx-${b.id}`} from={b.localFrom} durationInFrames={9}>
                      <Audio
                        src={erzeugeUiSfxDataUri(b.sfxType)}
                        volume={uiSfxVolumenFuerTyp(b.sfxType, plan.uiSfxGainDb)}
                      />
                    </Sequence>
                  ) : null,
                )
              : null}
          </Sequence>,
        )
        return nodes
      })}

      {timeline.disclaimerOutro.durationInFrames > 0 ? (
        <Sequence from={timeline.disclaimerOutro.from} durationInFrames={timeline.disclaimerOutro.durationInFrames}>
          <Top5Outro plan={plan} />
        </Sequence>
      ) : null}

      <Top5ProgressBar chapters={timeline.chapters} totalFrames={timeline.durationInFrames} />

      {timeline.silentBanner.durationInFrames > 0 ? (
        <Sequence from={timeline.silentBanner.from} durationInFrames={timeline.silentBanner.durationInFrames}>
          <SilentSubscribeBanner
            durationInFrames={timeline.silentBanner.durationInFrames}
            kanalName={plan.kanalName || 'DailyMoat'}
            kanalLogoUrl={plan.kanalLogoUrl}
            accentColor="#10B981"
            nextChapterLabel={timeline.silentBanner.nextChapterLabel}
          />
        </Sequence>
      ) : null}
    </AbsoluteFill>
  )
}
