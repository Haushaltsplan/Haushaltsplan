/**
 * High-End 6–8 Minuten Quarterly-Earnings-Composition.
 * - Einheitliche Dark-UI (#0A0A0C) mit dünnen 1px-Rahmen, Vektor-Grafiken und auto-geduckter Hintergrundmusik.
 * - Startet exakt bei Frame 0 mit Kapitel 1 ("The Verdict: Beat or Miss?").
 */
import { Audio } from '@remotion/media'
import { useMemo } from 'react'
import { AbsoluteFill, Sequence, staticFile, useCurrentFrame } from 'remotion'
import type { EarningsVideoPlan } from '../../lib/youtube/earnings/earnings-types'
import { berechneMusikDuckingVolumen, bereinigeFirmenname, planeMusikSegmente } from '../../lib/youtube/longform/longform-sync'
import { oeffentlichSrc } from '../longform/long-bausteine'
import { LONG_MUSIK_FREI, LONG_MUSIK_UNTER_STIMME } from '../longform/long-look'
import { SilentSubscribeBanner } from '../longform/v2/SilentSubscribeBanner'
import { EarningsDisclaimerOutro } from './components/EarningsDisclaimerOutro'
import { EARNINGS_BG, LONG_MONO, LONG_SANS, LONG_TEXT, LONG_MUTED, mitAlpha } from './earnings-look'
import { computeEarningsTimeline, type TimedEarningsChapter } from './earnings-timeline'
import { Ch01VerdictBeatMiss } from './scenes/Ch01VerdictBeatMiss'
import { Ch02BehindTheNumbers } from './scenes/Ch02BehindTheNumbers'
import { Ch03CallDecoder } from './scenes/Ch03CallDecoder'
import { Ch04GuidanceThesis } from './scenes/Ch04GuidanceThesis'

function mediaSrc(src: string | null | undefined): string | null {
  if (!src) return null
  if (/^(https?:|blob:|data:)/i.test(src)) return src
  return staticFile(src.replace(/^\/+/, ''))
}

function EarningsChapterScene({ plan, chapter }: { plan: EarningsVideoPlan; chapter: TimedEarningsChapter }) {
  switch (chapter.id) {
    case 'ch01_verdict':
      return <Ch01VerdictBeatMiss plan={plan} beats={chapter.beats} durationInFrames={chapter.durationInFrames} />
    case 'ch02_kpis_margins':
      return <Ch02BehindTheNumbers plan={plan} beats={chapter.beats} durationInFrames={chapter.durationInFrames} />
    case 'ch03_call_decoder':
      return <Ch03CallDecoder plan={plan} beats={chapter.beats} durationInFrames={chapter.durationInFrames} />
    case 'ch04_guidance_thesis':
      return <Ch04GuidanceThesis plan={plan} beats={chapter.beats} durationInFrames={chapter.durationInFrames} />
  }
}

function EarningsTopStatusBar({
  plan,
  chapters,
  outroFrom,
  totalFrames,
}: {
  plan: EarningsVideoPlan
  chapters: TimedEarningsChapter[]
  outroFrom: number
  totalFrames: number
}) {
  const frame = useCurrentFrame()
  const accent = plan.accentColor || '#E9B44C'
  const isOutro = frame >= outroFrom
  const active =
    chapters.find((c) => frame >= c.from && frame < c.from + c.durationInFrames) ?? chapters[chapters.length - 1]
  const pct = Math.max(0, Math.min(100, (frame / Math.max(1, totalFrames - 1)) * 100))

  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, pointerEvents: 'none' }}>
      <div style={{ height: 3, width: '100%', background: 'rgba(243,241,236,0.06)' }}>
        <div style={{ height: '100%', width: `${pct}%`, background: accent }} />
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '18px 96px 0',
          opacity: 0.9,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span
            style={{
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 14,
              color: '#0A0A0C',
              background: accent,
              padding: '3px 9px',
              borderRadius: 6,
              letterSpacing: 1,
            }}
          >
            {plan.ticker}
          </span>
          <span style={{ fontFamily: LONG_SANS, fontWeight: 600, fontSize: 15, color: LONG_TEXT }}>
            {bereinigeFirmenname(plan.companyName)}
          </span>
          <span
            style={{
              fontFamily: LONG_MONO,
              fontSize: 12,
              color: LONG_MUTED,
              border: '1px solid rgba(243,241,236,0.12)',
              padding: '2px 8px',
              borderRadius: 6,
              letterSpacing: 0.8,
            }}
          >
            {plan.quarterLabel.toUpperCase()}
          </span>
        </div>

        {isOutro ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: mitAlpha(accent, 0.92), letterSpacing: 1.5 }}>
              OUTRO
            </span>
            <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED, letterSpacing: 1.2 }}>
              DISCLAIMER
            </span>
          </div>
        ) : active ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: mitAlpha(accent, 0.92), letterSpacing: 1.5 }}>
              0{active.nummer} / 04
            </span>
            <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED, letterSpacing: 1.2 }}>
              {active.titel.toUpperCase()}
            </span>
          </div>
        ) : null}
      </div>
    </div>
  )
}

export const QuarterlyEarnings: React.FC<EarningsVideoPlan> = (plan) => {
  const timeline = useMemo(() => computeEarningsTimeline(plan), [plan])
  const accent = plan.accentColor || '#E9B44C'

  const speechIntervals = useMemo<[number, number][]>(
    () => timeline.chapters.map((c) => [c.from, c.from + c.durationInFrames]),
    [timeline.chapters],
  )

  const musikTeile = useMemo(() => {
    if (!plan.backgroundMusicSrc) return []
    return planeMusikSegmente({
      abschnitte: timeline.chapters.map((c) => ({
        from: c.from,
        bis: c.from + c.durationInFrames,
        src: plan.backgroundMusicSrc!,
      })),
      totalFrames: timeline.durationInFrames,
      maxDauerFrames: 5400,
      crossfadeFrames: 15,
    })
  }, [plan.backgroundMusicSrc, timeline.chapters, timeline.durationInFrames])

  return (
    <AbsoluteFill style={{ background: EARNINGS_BG }}>
      {/* Subtiler Dark-UI Radial-Glow */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse 68% 55% at 32% 24%, ${mitAlpha(accent, 0.065)} 0%, rgba(10,10,12,0) 70%)`,
        }}
      />
      <AbsoluteFill
        style={{
          background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 56%, rgba(0,0,0,0.52) 100%)',
        }}
      />

      {timeline.chapters.map((ch) => {
        const audioUrl = mediaSrc(ch.audioPath)
        return (
          <Sequence key={ch.id} from={ch.from} durationInFrames={ch.durationInFrames}>
            <EarningsChapterScene plan={plan} chapter={ch} />
            {audioUrl && <Audio src={audioUrl} volume={1} />}
          </Sequence>
        )
      })}

      {/* Auto-geducktes Ambient-Bett (0.07 unter Stimme -> 0.14 in Übergängen) */}
      {musikTeile.map((m, k) => (
        <Sequence key={`${m.src}-${k}`} from={m.von} durationInFrames={Math.max(1, m.bis - m.von)} layout="none">
          <Audio
            src={oeffentlichSrc(m.src)}
            loop
            volume={(f) =>
              berechneMusikDuckingVolumen({
                frame: f + m.von,
                sprechen: speechIntervals,
                von: m.von,
                bis: m.bis,
                basis: 1,
                unterStimme: LONG_MUSIK_UNTER_STIMME,
                frei: LONG_MUSIK_FREI,
                fadeFrames: 15,
              })
            }
          />
        </Sequence>
      ))}

      <Sequence from={timeline.disclaimerOutro.from} durationInFrames={timeline.disclaimerOutro.durationInFrames}>
        <EarningsDisclaimerOutro
          companyName={plan.companyName}
          ticker={plan.ticker}
          owned={plan.owned}
          kanalName={plan.kanalName || 'DailyMoat'}
          accentColor={accent}
        />
      </Sequence>

      <EarningsTopStatusBar
        plan={plan}
        chapters={timeline.chapters}
        outroFrom={timeline.disclaimerOutro.from}
        totalFrames={timeline.durationInFrames}
      />

      <Sequence from={timeline.silentBanner.from} durationInFrames={timeline.silentBanner.durationInFrames}>
        <SilentSubscribeBanner
          durationInFrames={timeline.silentBanner.durationInFrames}
          kanalName={plan.kanalName || 'DailyMoat'}
          kanalLogoUrl={plan.kanalLogoUrl}
          accentColor={accent}
        />
      </Sequence>
    </AbsoluteFill>
  )
}
