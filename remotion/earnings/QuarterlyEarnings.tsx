/**
 * High-End 6–8 Minuten Quarterly-Earnings-Composition (5 Kapitel + Bumper + 1,1× Export-Tempo).
 * - Einheitliche Dark-UI (#0A0A0C) mit dünnen 1px-Rahmen, echten Markenfarben & Markenlogos,
 *   Vektor-Charts, Stotter-Cut-Bereinigung und 100 % Clean Voice (ohne Hintergrundmusik).
 */
import { Audio } from '@remotion/media'
import { useMemo } from 'react'
import { AbsoluteFill, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion'
import { badgeTextColor } from '../../lib/youtube/duel/duel-colors'
import {
  EARNINGS_KAPITEL_SPECS,
  resolveEarningsTempo,
  type EarningsVideoPlan,
} from '../../lib/youtube/earnings/earnings-types'
import { bereinigeFirmenname } from '../../lib/youtube/longform/longform-sync'
import { erzeugeUiSfxDataUri, uiSfxVolumenFuerTyp } from '../../lib/youtube/longform-v2/ui-sfx'
import { EarningsCompanyLogo } from './components/EarningsCompanyLogo'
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
    (c) => c.bumperDurationInFrames > 0 && frame >= c.bumperFrom && frame < c.bumperFrom + c.bumperDurationInFrames,
  )
  if (inBumper) return null

  const isOutro = frame >= outroFrom
  const active =
    chapters.find((c) => frame >= c.bumperFrom && frame < c.from + c.durationInFrames) ?? chapters[chapters.length - 1]
  const safeTotal = Math.max(1, totalFrames - 1)

  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, pointerEvents: 'none' }}>
      {/* 5-Segment Kapitel-Fortschrittsleiste */}
      <div style={{ display: 'flex', gap: 4, padding: '0 4px', height: 4, width: '100%', background: 'rgba(10,10,12,0.5)' }}>
        {chapters.map((c) => {
          const segStart = c.bumperFrom
          const segEnd = c.from + c.durationInFrames
          const segSpan = Math.max(1, segEnd - segStart)
          const segWeight = Math.max(0.4, segSpan / safeTotal)
          const segPct =
            frame >= segEnd
              ? 100
              : frame <= segStart
                ? 0
                : Math.max(0, Math.min(100, ((frame - segStart) / segSpan) * 100))
          const isCurrent = frame >= segStart && frame < segEnd
          return (
            <div
              key={c.id}
              style={{
                flex: segWeight,
                height: '100%',
                borderRadius: 2,
                background: 'rgba(243,241,236,0.1)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${segPct}%`,
                  background: isCurrent ? accent : mitAlpha(accent, 0.72),
                }}
              />
            </div>
          )
        })}
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '12px 96px 0',
          opacity: 0.94,
          gap: 20,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          <EarningsCompanyLogo
            ticker={plan.ticker}
            companyName={plan.companyName}
            logoUrl={plan.logoUrl}
            color={accent}
            size={38}
            variant="badge"
          />
          <span
            style={{
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 16,
              color: badgeTextColor(accent),
              background: accent,
              padding: '3px 10px',
              borderRadius: 6,
              letterSpacing: 0.8,
              flexShrink: 0,
            }}
          >
            {plan.ticker}
          </span>
          <span style={{ fontFamily: LONG_SANS, fontWeight: 600, fontSize: 18, color: LONG_TEXT, whiteSpace: 'nowrap' }}>
            {bereinigeFirmenname(plan.companyName)}
          </span>
          <span
            style={{
              fontFamily: LONG_MONO,
              fontSize: 16,
              color: LONG_MUTED,
              border: '1px solid rgba(243,241,236,0.14)',
              padding: '2px 10px',
              borderRadius: 6,
              letterSpacing: 0.6,
              flexShrink: 0,
            }}
          >
            {plan.quarterLabel.toUpperCase()}
          </span>
        </div>

        {isOutro ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
            <span style={{ fontFamily: LONG_MONO, fontSize: 16, color: mitAlpha(accent, 0.92), letterSpacing: 1.2 }}>
              OUTRO
            </span>
            <span style={{ fontFamily: LONG_MONO, fontSize: 16, color: LONG_MUTED, letterSpacing: 1 }}>
              DISCLAIMER
            </span>
          </div>
        ) : active ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flexShrink: 1 }}>
            <span style={{ fontFamily: LONG_MONO, fontSize: 16, color: mitAlpha(accent, 0.92), letterSpacing: 1.2, flexShrink: 0 }}>
              0{active.nummer} / 05
            </span>
            <span
              style={{
                fontFamily: LONG_MONO,
                fontSize: 16,
                color: LONG_MUTED,
                letterSpacing: 0.8,
                maxWidth: 620,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {active.titel.toUpperCase()}
            </span>
          </div>
        ) : null}
      </div>
    </div>
  )
}

function LivingAmbientBackdrop({ accent, totalFrames }: { accent: string; totalFrames: number }) {
  const frame = useCurrentFrame()
  const safeTotal = Math.max(1, totalFrames)
  const driftX1 = interpolate(frame, [0, safeTotal], [24, 42], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const driftY1 = interpolate(frame, [0, safeTotal], [18, 34], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const driftX2 = interpolate(frame, [0, safeTotal], [78, 62], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const gridShift = interpolate(frame, [0, safeTotal], [0, 72], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  return (
    <>
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse 68% 55% at ${driftX1.toFixed(1)}% ${driftY1.toFixed(1)}%, ${mitAlpha(accent, 0.085)} 0%, rgba(10,10,12,0) 70%), radial-gradient(ellipse 52% 45% at ${driftX2.toFixed(1)}% 76%, ${mitAlpha(accent, 0.045)} 0%, rgba(10,10,12,0) 68%)`,
        }}
      />
      <AbsoluteFill
        style={{
          opacity: 0.032,
          backgroundImage:
            'linear-gradient(to right, rgba(243,241,236,0.5) 1px, transparent 1px), linear-gradient(to bottom, rgba(243,241,236,0.5) 1px, transparent 1px)',
          backgroundSize: '72px 72px',
          backgroundPosition: `${gridShift.toFixed(1)}px ${Math.round(gridShift * 0.5)}px`,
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

  return (
    <AbsoluteFill style={{ background: EARNINGS_BG }}>
      {/* Lebendiger Dark-UI Ambient-Glow & feines Drift-Grid (linear, kein Math.sin-Jitter) */}
      <LivingAmbientBackdrop accent={accent} totalFrames={timeline.durationInFrames} />

      {timeline.chapters.flatMap((ch) => {
        const audioUrl = mediaSrc(ch.audioPath)
        const chTempo = ch.tempoApplied && ch.tempoApplied > 1 ? 1 : tempo
        const bumperSeq =
          ch.bumperDurationInFrames > 0
            ? [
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
                    logoUrl={plan.logoUrl}
                    quarterLabel={plan.quarterLabel}
                    accentColor={accent}
                    gesamt={EARNINGS_KAPITEL_SPECS.length}
                    dauer={ch.bumperDurationInFrames}
                  />
                </Sequence>,
              ]
            : []
        return [
          ...bumperSeq,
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
                  playbackRate={chTempo}
                  preservePitch={chTempo !== 1}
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
                        playbackRate={chTempo}
                        preservePitch={chTempo !== 1}
                      />
                    </Sequence>
                  )
                })
              ))}
            {plan.uiSfxEnabled &&
              ch.beats.map((b) =>
                b.sfxType ? (
                  <Sequence key={`sfx-${b.id}`} from={b.localFrom} durationInFrames={9}>
                    <Audio
                      src={erzeugeUiSfxDataUri(b.sfxType)}
                      volume={uiSfxVolumenFuerTyp(b.sfxType, plan.uiSfxGainDb)}
                    />
                  </Sequence>
                ) : null,
              )}
          </Sequence>,
        ]
      })}

      {timeline.disclaimerOutro.durationInFrames > 0 && (
        <Sequence from={timeline.disclaimerOutro.from} durationInFrames={timeline.disclaimerOutro.durationInFrames}>
          <EarningsDisclaimerOutro
            companyName={plan.companyName}
            ticker={plan.ticker}
            logoUrl={plan.logoUrl}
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
            nextChapterLabel={timeline.silentBanner.nextChapterLabel}
            spokenBridge={timeline.silentBanner.spokenBridge}
          />
          {plan.uiSfxEnabled !== false && (
            <>
              <Sequence from={Math.round(Math.max(90, timeline.silentBanner.durationInFrames) * 0.28)} durationInFrames={8}>
                <Audio
                  src={erzeugeUiSfxDataUri('subtle-tick')}
                  volume={uiSfxVolumenFuerTyp('subtle-tick', plan.uiSfxGainDb)}
                />
              </Sequence>
              <Sequence from={Math.round(Math.max(90, timeline.silentBanner.durationInFrames) * 0.56)} durationInFrames={9}>
                <Audio
                  src={erzeugeUiSfxDataUri('soft-pop')}
                  volume={uiSfxVolumenFuerTyp('soft-pop', plan.uiSfxGainDb)}
                />
              </Sequence>
            </>
          )}
        </Sequence>
      )}
    </AbsoluteFill>
  )
}
