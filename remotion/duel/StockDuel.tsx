/**
 * High-End 13–15 Minuten „Head-to-Head Stock Duels“-Composition (`Ticker A` vs. `Ticker B`).
 * - Einheitliche Dark-UI (#0A0A0C) mit Cyan/Blau (#38BDF8) für Ticker A und Amber/Gold (#F59E0B) für Ticker B
 * - 100 % Clean Voice (ohne Hintergrundmusik), Duel-Top-Statuszeile, SilentSubscribeBanner & 3s-Disclaimer-Outro
 */
import { Audio } from '@remotion/media'
import { useMemo } from 'react'
import { AbsoluteFill, Sequence, staticFile, useCurrentFrame } from 'remotion'
import { DUEL_KAPITEL_SPECS, resolveDuelTempo, type DuelVideoPlan } from '../../lib/youtube/duel/duel-types'
import { erzeugeUiSfxDataUri, uiSfxVolumenFuerTyp } from '../../lib/youtube/longform-v2/ui-sfx'
import { SilentSubscribeBanner } from '../longform/v2/SilentSubscribeBanner'
import { DuelChapterBumper } from './components/DuelChapterBumper'
import { DuelDisclaimerOutro } from './components/DuelDisclaimerOutro'
import { DUEL_BG, LONG_MONO, LONG_MUTED, badgeTextColor, duelColorsOf, mitAlpha } from './duel-look'
import { computeDuelTimeline, type TimedDuelChapter } from './duel-timeline'
import { Ch01DuelRealityCheck } from './scenes/Ch01DuelRealityCheck'
import { Ch02DuelBusinessModel } from './scenes/Ch02DuelBusinessModel'
import { Ch03DuelMoatEdge } from './scenes/Ch03DuelMoatEdge'
import { Ch04DuelGrowthProfitability } from './scenes/Ch04DuelGrowthProfitability'
import { Ch05DuelCapitalBalance } from './scenes/Ch05DuelCapitalBalance'
import { Ch06DuelValuationCorridor } from './scenes/Ch06DuelValuationCorridor'
import { Ch07DuelScorecardVerdict } from './scenes/Ch07DuelScorecardVerdict'

function mediaSrc(src: string | null | undefined): string | null {
  if (!src) return null
  if (/^(https?:|blob:|data:)/i.test(src)) return src
  return staticFile(src.replace(/^\/+/, ''))
}

function DuelChapterScene({
  plan,
  chapter,
  bannerRange,
}: {
  plan: DuelVideoPlan
  chapter: TimedDuelChapter
  bannerRange?: { localFrom: number; localTo: number } | null
}) {
  switch (chapter.id) {
    case 'ch01_reality_check':
      return <Ch01DuelRealityCheck plan={plan} beats={chapter.beats} durationInFrames={chapter.durationInFrames} />
    case 'ch02_business_model':
      return <Ch02DuelBusinessModel plan={plan} beats={chapter.beats} durationInFrames={chapter.durationInFrames} />
    case 'ch03_moat_edge':
      return (
        <Ch03DuelMoatEdge
          plan={plan}
          beats={chapter.beats}
          durationInFrames={chapter.durationInFrames}
          bannerRange={bannerRange}
        />
      )
    case 'ch04_growth_profitability':
      return <Ch04DuelGrowthProfitability plan={plan} beats={chapter.beats} durationInFrames={chapter.durationInFrames} />
    case 'ch05_capital_balance':
      return <Ch05DuelCapitalBalance plan={plan} beats={chapter.beats} durationInFrames={chapter.durationInFrames} />
    case 'ch06_valuation_corridor':
      return (
        <Ch06DuelValuationCorridor
          plan={plan}
          beats={chapter.beats}
          durationInFrames={chapter.durationInFrames}
          bannerRange={bannerRange}
        />
      )
    case 'ch07_scorecard_verdict':
      return <Ch07DuelScorecardVerdict plan={plan} beats={chapter.beats} durationInFrames={chapter.durationInFrames} />
  }
}

function DuelTopStatusBar({
  plan,
  chapters,
  outroFrom,
  totalFrames,
}: {
  plan: DuelVideoPlan
  chapters: TimedDuelChapter[]
  outroFrom: number
  totalFrames: number
}) {
  const frame = useCurrentFrame()
  const { colorA, colorB } = duelColorsOf(plan)
  const inBumper = chapters.some(
    (c) => frame >= c.bumperFrom && frame < c.bumperFrom + c.bumperDurationInFrames,
  )
  if (inBumper) return null
  const isOutro = frame >= outroFrom
  const active =
    chapters.find((c) => frame >= c.bumperFrom && frame < c.from + c.durationInFrames) ?? chapters[chapters.length - 1]
  const pct = Math.max(0, Math.min(100, (frame / Math.max(1, totalFrames - 1)) * 100))

  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, pointerEvents: 'none', zIndex: 40 }}>
      <div style={{ height: 3, width: '100%', background: 'rgba(243,241,236,0.06)' }}>
        <div
          style={{
            height: '100%',
            width: `${pct}%`,
            background: `linear-gradient(90deg, ${colorA}, ${colorB})`,
          }}
        />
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span
            style={{
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 13,
              color: badgeTextColor(colorA),
              background: colorA,
              padding: '3px 9px',
              borderRadius: 6,
            }}
          >
            {plan.tickerA}
          </span>
          <span style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>VS</span>
          <span
            style={{
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 13,
              color: badgeTextColor(colorB),
              background: colorB,
              padding: '3px 9px',
              borderRadius: 6,
            }}
          >
            {plan.tickerB}
          </span>
        </div>

        {isOutro ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED, letterSpacing: 1.2 }}>
              OUTRO · DISCLAIMER
            </span>
          </div>
        ) : active ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: colorA, letterSpacing: 1.5 }}>
              0{active.nummer} / 07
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

export const StockDuel: React.FC<DuelVideoPlan> = (plan) => {
  const timeline = useMemo(() => computeDuelTimeline(plan), [plan])
  const { colorA, colorB } = duelColorsOf(plan)
  const tempo = resolveDuelTempo(plan.wiedergabeTempo)

  return (
    <AbsoluteFill style={{ background: DUEL_BG }}>
      {/* Zweifarbiger dezenter Dark-UI Glow (Firmenfarbe A links / Firmenfarbe B rechts) */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse 52% 48% at 24% 25%, ${mitAlpha(colorA, 0.055)} 0%, rgba(10,10,12,0) 70%), radial-gradient(ellipse 52% 48% at 76% 25%, ${mitAlpha(colorB, 0.055)} 0%, rgba(10,10,12,0) 70%)`,
        }}
      />

      {timeline.chapters.flatMap((ch) => {
        const audioUrl = mediaSrc(ch.audioPath)
        const chTempo = ch.tempoApplied && ch.tempoApplied > 1 ? 1 : tempo
        const chBannerLocal =
          ch.id === 'ch06_valuation_corridor' && timeline.ch06Banner && timeline.ch06Banner.durationInFrames > 0
            ? {
                localFrom: Math.max(0, timeline.ch06Banner.from - ch.from),
                localTo: Math.min(
                  ch.durationInFrames,
                  timeline.ch06Banner.from + timeline.ch06Banner.durationInFrames - ch.from,
                ),
              }
            : timeline.silentBanner.durationInFrames > 0 &&
                timeline.silentBanner.from < ch.from + ch.durationInFrames &&
                timeline.silentBanner.from + timeline.silentBanner.durationInFrames > ch.from
              ? {
                  localFrom: Math.max(0, timeline.silentBanner.from - ch.from),
                  localTo: Math.min(
                    ch.durationInFrames,
                    timeline.silentBanner.from + timeline.silentBanner.durationInFrames - ch.from,
                  ),
                }
              : null
        return [
          ch.bumperDurationInFrames > 0 ? (
            <Sequence
              key={`${ch.id}-bumper`}
              from={ch.bumperFrom}
              durationInFrames={ch.bumperDurationInFrames}
            >
              <DuelChapterBumper
                nummer={ch.nummer}
                titel={ch.titel}
                tickerA={plan.tickerA}
                tickerB={plan.tickerB}
                companyNameA={plan.comparison.companyA.companyName}
                companyNameB={plan.comparison.companyB.companyName}
                logoUrlA={plan.comparison.companyA.logoUrl}
                logoUrlB={plan.comparison.companyB.logoUrl}
                colorA={colorA}
                colorB={colorB}
                gesamt={DUEL_KAPITEL_SPECS.length}
                dauer={ch.bumperDurationInFrames}
              />
            </Sequence>
          ) : null,
          <Sequence key={ch.id} from={ch.from} durationInFrames={ch.durationInFrames}>
            <DuelChapterScene plan={plan} chapter={ch} bannerRange={chBannerLocal} />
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
          <DuelDisclaimerOutro
            tickerA={plan.tickerA}
            tickerB={plan.tickerB}
            companyNameA={plan.comparison.companyA.companyName}
            companyNameB={plan.comparison.companyB.companyName}
            logoUrlA={plan.comparison.companyA.logoUrl}
            logoUrlB={plan.comparison.companyB.logoUrl}
            colorA={colorA}
            colorB={colorB}
            ownedA={plan.comparison.companyA.owned}
            ownedB={plan.comparison.companyB.owned}
            kanalName={plan.kanalName || 'DailyMoat'}
            ch07ScriptText={plan.chapters.find((c) => c.id === 'ch07_scorecard_verdict')?.scriptText}
          />
        </Sequence>
      )}

      <DuelTopStatusBar
        plan={plan}
        chapters={timeline.chapters}
        outroFrom={timeline.disclaimerOutro.from}
        totalFrames={timeline.durationInFrames}
      />

      {timeline.silentBanner.durationInFrames > 0 && (
        <Sequence
          from={timeline.silentBanner.from}
          durationInFrames={timeline.silentBanner.durationInFrames}
          style={{ zIndex: 50 }}
        >
          <SilentSubscribeBanner
            durationInFrames={timeline.silentBanner.durationInFrames}
            kanalName={plan.kanalName || 'DailyMoat'}
            kanalLogoUrl={plan.kanalLogoUrl}
            accentColor={colorA}
            nextChapterLabel={timeline.silentBanner.nextChapterLabel}
            spokenBridge={timeline.silentBanner.spokenBridge}
          />
        </Sequence>
      )}
      {timeline.ch06Banner && timeline.ch06Banner.durationInFrames > 0 && (
        <Sequence
          from={timeline.ch06Banner.from}
          durationInFrames={timeline.ch06Banner.durationInFrames}
          style={{ zIndex: 50 }}
        >
          <SilentSubscribeBanner
            durationInFrames={timeline.ch06Banner.durationInFrames}
            kanalName={plan.kanalName || 'DailyMoat'}
            kanalLogoUrl={plan.kanalLogoUrl}
            accentColor={colorA}
            nextChapterLabel={timeline.ch06Banner.nextChapterLabel}
            spokenBridge={timeline.ch06Banner.spokenBridge}
          />
        </Sequence>
      )}
    </AbsoluteFill>
  )
}
