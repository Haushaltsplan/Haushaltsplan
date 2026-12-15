/**
 * High-End 6–8 Minuten Quarterly-Earnings-Composition (5 Kapitel + Bumper + 1,1× Export-Tempo).
 * - Einheitliche Dark-UI (#0A0A0C) mit dünnen 1px-Rahmen, echten Markenfarben & Markenlogos,
 *   Vektor-Charts, Stotter-Cut-Bereinigung und auto-geduckter Kapitel-Musikbibliothek.
 */
import { Audio } from '@remotion/media'
import { useMemo } from 'react'
import { AbsoluteFill, Sequence, staticFile, useCurrentFrame } from 'remotion'
import { badgeTextColor } from '../../lib/youtube/duel/duel-colors'
import { resolveEarningsChapterMusicSrc } from '../../lib/youtube/earnings/earnings-music'
import {
  EARNINGS_KAPITEL_SPECS,
  resolveEarningsTempo,
  type EarningsVideoPlan,
} from '../../lib/youtube/earnings/earnings-types'
import { berechneMusikDuckingVolumen, bereinigeFirmenname, planeMusikSegmente } from '../../lib/youtube/longform/longform-sync'
import { DuelBrandLogo } from '../duel/components/DuelBrandLogo'
import { oeffentlichSrc } from '../longform/long-bausteine'
import { LONG_MUSIK_FREI, LONG_MUSIK_UNTER_STIMME } from '../longform/long-look'
import { SilentSubscribeBanner } from '../longform/v2/SilentSubscribeBanner'
import { EarningsChapterBumper } from './components/EarningsChapterBumper'
import { EarningsDisclaimerOutro } from './components/EarningsDisclaimerOutro'
import { EARNINGS_BG, LONG_MONO, LONG_MUTED, LONG_SANS, LONG_TEXT, mitAlpha } from './earnings-look'
import { computeEarningsTimeline, type TimedEarningsChapter } from './earnings-timeline'
import { Ch01VerdictBeatMiss } from './scenes/Ch01VerdictBeatMiss'
import { Ch02GrowthDrivers } from './scenes/Ch02GrowthDrivers'
import { Ch03MarginsCashForensic } from './scenes/Ch03MarginsCashForensic'
import { Ch04CallDecoder } from './scenes/Ch04CallDecoder'
import { Ch05GuidanceThesis } from './scenes/Ch05GuidanceThesis'

function mediaSrc(src: string | null | undefined): string | null {
  if (!src) return null
  if (/^(https?:|blob:|data:)/i.test(src)) return src
  return staticFile(src.replace(/^\/+/, ''))
}

function EarningsChapterScene({ plan, chapter }: { plan: EarningsVideoPlan; chapter: TimedEarningsChapter }) {
  switch (chapter.id) {
    case 'ch01_verdict':
      return <Ch01VerdictBeatMiss plan={plan} beats={chapter.beats} durationInFrames={chapter.durationInFrames} />
    case 'ch02_growth_kpis':
      return <Ch02GrowthDrivers plan={plan} beats={chapter.beats} durationInFrames={chapter.durationInFrames} />
    case 'ch03_margins_cash':
      return <Ch03MarginsCashForensic plan={plan} beats={chapter.beats} durationInFrames={chapter.durationInFrames} />
    case 'ch04_call_decoder':
      return <Ch04CallDecoder plan={plan} beats={chapter.beats} durationInFrames={chapter.durationInFrames} />
    case 'ch05_guidance_thesis':
      return <Ch05GuidanceThesis plan={plan} beats={chapter.beats} durationInFrames={chapter.durationInFrames} />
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
  const inBumper = chapters.some(
    (c) => frame >= c.bumperFrom && frame < c.bumperFrom + c.bumperDurationInFrames,
  )
  if (inBumper) return null

  const isOutro = frame >= outroFrom
  const active =
    chapters.find((c) => frame >= c.bumperFrom && frame < c.from + c.durationInFrames) ?? chapters[chapters.length - 1]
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
          padding: '16px 96px 0',
          opacity: 0.92,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <DuelBrandLogo
            ticker={plan.ticker}
            companyName={plan.companyName}
            color={accent}
            size={24}
            idSuffix="topbar"
          />
          <span
            style={{
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 13,
              color: badgeTextColor(accent),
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
              0{active.nummer} / 05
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

function LivingAmbientBackdrop({ accent }: { accent: string }) {
  const frame = useCurrentFrame()
  const gx = 32 + Math.sin(frame * 0.012) * 8
  const gy = 24 + Math.cos(frame * 0.009) * 6
  const gx2 = 74 + Math.cos(frame * 0.01) * 7
  const gy2 = 76 + Math.sin(frame * 0.011) * 6

  return (
    <>
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse 68% 55% at ${gx.toFixed(1)}% ${gy.toFixed(1)}%, ${mitAlpha(accent, 0.075)} 0%, rgba(10,10,12,0) 70%), radial-gradient(ellipse 52% 45% at ${gx2.toFixed(1)}% ${gy2.toFixed(1)}%, ${mitAlpha(accent, 0.04)} 0%, rgba(10,10,12,0) 68%)`,
        }}
      />
      <AbsoluteFill
        style={{
          opacity: 0.035,
          backgroundImage:
            'linear-gradient(to right, rgba(243,241,236,0.5) 1px, transparent 1px), linear-gradient(to bottom, rgba(243,241,236,0.5) 1px, transparent 1px)',
          backgroundSize: '72px 72px',
          transform: `translate3d(${((frame * 0.12) % 72).toFixed(2)}px, ${((frame * 0.08) % 72).toFixed(2)}px, 0)`,
        }}
      />
      <AbsoluteFill
        style={{
          background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 56%, rgba(0,0,0,0.54) 100%)',
        }}
      />
    </>
  )
}

export const QuarterlyEarnings: React.FC<EarningsVideoPlan> = (plan) => {
  const timeline = useMemo(() => computeEarningsTimeline(plan), [plan])
  const accent = plan.accentColor || '#E9B44C'
  const tempo = resolveEarningsTempo(plan.wiedergabeTempo)

  const speechIntervals = useMemo<[number, number][]>(
    () => timeline.chapters.map((c) => [c.from, c.from + c.durationInFrames]),
    [timeline.chapters],
  )

  const musikTeile = useMemo(() => {
    if (plan.musicEnabled === false) return []
    const abschnitte = timeline.chapters.flatMap((c) => {
      const src = resolveEarningsChapterMusicSrc(plan, c.id)
      return src ? [{ from: c.bumperFrom, bis: c.from + c.durationInFrames, src }] : []
    })
    return planeMusikSegmente({
      abschnitte,
      totalFrames: timeline.durationInFrames,
      maxDauerFrames: 5400,
      crossfadeFrames: 15,
    })
  }, [plan, timeline.chapters, timeline.durationInFrames])
  const musicBasis = Math.max(0, Math.min(2, (plan.musicVolume ?? 50) / 50))

  return (
    <AbsoluteFill style={{ background: EARNINGS_BG }}>
      {/* Lebendiger Dark-UI Ambient-Glow & feines Drift-Grid */}
      <LivingAmbientBackdrop accent={accent} />

      {timeline.chapters.flatMap((ch) => {
        const audioUrl = mediaSrc(ch.audioPath)
        return [
          <Sequence
            key={`${ch.id}-bumper`}
            from={ch.bumperFrom}
            durationInFrames={ch.bumperDurationInFrames}
          >
            <EarningsChapterBumper
              nummer={ch.nummer}
              titel={ch.titel}
              ticker={plan.ticker}
              companyName={plan.companyName}
              quarterLabel={plan.quarterLabel}
              accentColor={accent}
              gesamt={EARNINGS_KAPITEL_SPECS.length}
              dauer={ch.bumperDurationInFrames}
            />
          </Sequence>,
          <Sequence key={ch.id} from={ch.from} durationInFrames={ch.durationInFrames}>
            <EarningsChapterScene plan={plan} chapter={ch} />
            {audioUrl &&
              (ch.audioSegments.length <= 1 ? (
                <Audio
                  src={audioUrl}
                  trimAfter={ch.audioTrimAfterFrames}
                  volume={(f) =>
                    f >= ch.durationInFrames - 4
                      ? Math.max(0, (ch.durationInFrames - f) / 4)
                      : 1
                  }
                  playbackRate={tempo}
                  preservePitch={tempo !== 1}
                />
              ) : (
                ch.audioSegments.map((seg, segIdx) => {
                  const isFirstSeg = segIdx === 0
                  const isLastSeg = segIdx === ch.audioSegments.length - 1
                  return (
                    <Sequence
                      key={`${ch.id}-aud-${segIdx}`}
                      from={seg.localFrom}
                      durationInFrames={seg.durationInFrames}
                      layout="none"
                    >
                      <Audio
                        src={audioUrl}
                        trimBefore={seg.trimBefore}
                        trimAfter={seg.trimAfter}
                        volume={(f) => {
                          if (!isFirstSeg && f < 2) return Math.min(1, (f + 0.5) / 2)
                          if (!isLastSeg && f >= seg.durationInFrames - 2) {
                            return Math.max(0, (seg.durationInFrames - f) / 2)
                          }
                          if (isLastSeg && f >= seg.durationInFrames - 4) {
                            return Math.max(0, (seg.durationInFrames - f) / 4)
                          }
                          return 1
                        }}
                        playbackRate={tempo}
                        preservePitch={tempo !== 1}
                      />
                    </Sequence>
                  )
                })
              ))}
          </Sequence>,
        ]
      })}

      {/* Auto-geducktes Ambient-Bett */}
      {musikTeile.map((m, k) => (
        <Sequence key={`${m.src}-${k}`} from={m.von} durationInFrames={Math.max(1, m.bis - m.von)} layout="none">
          <Audio
            src={oeffentlichSrc(m.src)}
            loop
            playbackRate={tempo}
            preservePitch={tempo !== 1}
            volume={(f) =>
              berechneMusikDuckingVolumen({
                frame: f + m.von,
                sprechen: speechIntervals,
                von: m.von,
                bis: m.bis,
                basis: musicBasis,
                unterStimme: LONG_MUSIK_UNTER_STIMME,
                frei: LONG_MUSIK_FREI,
                fadeFrames: 15,
              })
            }
          />
        </Sequence>
      ))}

      {timeline.disclaimerOutro.durationInFrames > 0 && (
        <Sequence from={timeline.disclaimerOutro.from} durationInFrames={timeline.disclaimerOutro.durationInFrames}>
          <EarningsDisclaimerOutro
            companyName={plan.companyName}
            ticker={plan.ticker}
            owned={plan.owned}
            kanalName={plan.kanalName || 'DailyMoat'}
            accentColor={accent}
          />
        </Sequence>
      )}

      <EarningsTopStatusBar
        plan={plan}
        chapters={timeline.chapters}
        outroFrom={timeline.disclaimerOutro.from}
        totalFrames={timeline.durationInFrames}
      />

      {timeline.silentBanner.durationInFrames > 0 && (
        <Sequence from={timeline.silentBanner.from} durationInFrames={timeline.silentBanner.durationInFrames}>
          <SilentSubscribeBanner
            durationInFrames={timeline.silentBanner.durationInFrames}
            kanalName={plan.kanalName || 'DailyMoat'}
            kanalLogoUrl={plan.kanalLogoUrl}
            accentColor={accent}
          />
        </Sequence>
      )}
    </AbsoluteFill>
  )
}
