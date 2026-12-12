/**
 * High-End 15-Minuten Aktienanalyse-Composition (GEMINI.md).
 * - 100 % dynamisch & schablonenfähig für jede beliebige S&P 500 / Nasdaq 100 Aktie.
 * - Startet exakt bei Frame 0 mit Kapitel 1 (kein separates Intro, kein künstlicher Hook).
 * - 7 Kapitel-Szenen mit Clean Dark High-End Motion Graphics & Anti-Monotonie-Pacing.
 * - Stumme, dezente Bauchbinde bei ~06:30 (ohne Unterbrechung des Flows).
 */
import { Audio } from '@remotion/media'
import { useMemo } from 'react'
import { AbsoluteFill, Sequence, staticFile, useCurrentFrame } from 'remotion'
import type { VideoPlan } from '../../lib/youtube/longform-v2/types'
import { berechneMusikDuckingVolumen, bereinigeFirmenname, planeMusikSegmente } from '../../lib/youtube/longform/longform-sync'
import { Hintergrund, oeffentlichSrc } from './long-bausteine'
import { LONG_MONO, LONG_MUSIK_FREI, LONG_MUSIK_UNTER_STIMME, LONG_MUTED, LONG_SANS, LONG_TEXT, mitAlpha } from './long-look'
import { Ch01RealityCheck } from './v2/scenes/Ch01RealityCheck'
import { Ch02BusinessModel } from './v2/scenes/Ch02BusinessModel'
import { Ch03EconomicMoat } from './v2/scenes/Ch03EconomicMoat'
import { Ch04CashMachine } from './v2/scenes/Ch04CashMachine'
import { Ch05CapitalAllocation } from './v2/scenes/Ch05CapitalAllocation'
import { Ch06ValuationCorridor } from './v2/scenes/Ch06ValuationCorridor'
import { Ch07RisksScorecardAction } from './v2/scenes/Ch07RisksScorecardAction'
import { SilentSubscribeBanner } from './v2/SilentSubscribeBanner'
import { computeHighEndTimeline, type TimedChapter } from './v2/timeline-v2'

function mediaSrc(src: string | null | undefined): string | null {
  if (!src) return null
  if (/^(https?:|blob:|data:)/i.test(src)) return src
  return staticFile(src.replace(/^\/+/, ''))
}

function ChapterScene({ plan, chapter }: { plan: VideoPlan; chapter: TimedChapter }) {
  switch (chapter.id) {
    case 'ch01_reality_check':
      return <Ch01RealityCheck plan={plan} beats={chapter.beats} durationInFrames={chapter.durationInFrames} />
    case 'ch02_business_model':
      return <Ch02BusinessModel plan={plan} beats={chapter.beats} durationInFrames={chapter.durationInFrames} />
    case 'ch03_economic_moat':
      return <Ch03EconomicMoat plan={plan} beats={chapter.beats} durationInFrames={chapter.durationInFrames} />
    case 'ch04_cash_machine':
      return <Ch04CashMachine plan={plan} beats={chapter.beats} durationInFrames={chapter.durationInFrames} />
    case 'ch05_capital_allocation':
      return <Ch05CapitalAllocation plan={plan} beats={chapter.beats} durationInFrames={chapter.durationInFrames} />
    case 'ch06_valuation_corridor':
      return <Ch06ValuationCorridor plan={plan} beats={chapter.beats} durationInFrames={chapter.durationInFrames} />
    case 'ch07_risks_scorecard_action':
      return <Ch07RisksScorecardAction plan={plan} beats={chapter.beats} durationInFrames={chapter.durationInFrames} />
  }
}

function TopStatusBar({
  plan,
  chapters,
  totalFrames,
}: {
  plan: VideoPlan
  chapters: TimedChapter[]
  totalFrames: number
}) {
  const frame = useCurrentFrame()
  const accent = plan.accentColor || '#E9B44C'
  const active =
    chapters.find((c) => frame >= c.from && frame < c.from + c.durationInFrames) ?? chapters[chapters.length - 1]
  const pct = Math.max(0, Math.min(100, (frame / Math.max(1, totalFrames - 1)) * 100))

  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, pointerEvents: 'none' }}>
      {/* Dezenter Gesamt-Fortschrittsbalken ganz oben */}
      <div style={{ height: 3, width: '100%', background: 'rgba(243,241,236,0.06)' }}>
        <div style={{ height: '100%', width: `${pct}%`, background: accent }} />
      </div>

      {/* Minimalistische Statuszeile */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '18px 96px 0',
          opacity: 0.85,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span
            style={{
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 14,
              color: '#0C0C0E',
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
        </div>

        {active && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: mitAlpha(accent, 0.9), letterSpacing: 1.5 }}>
              0{active.nummer} / 07
            </span>
            <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED, letterSpacing: 1.2 }}>
              {active.titel.toUpperCase()}
            </span>
          </div>
        )}
      </div>
    </div>
  )
}

export const AktienAnalyse: React.FC<VideoPlan> = (plan) => {
  const timeline = useMemo(() => computeHighEndTimeline(plan), [plan])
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
    <AbsoluteFill style={{ background: '#0C0C0E' }}>
      <Hintergrund akzent={plan.accentColor || '#E9B44C'} seed={1} />

      {/* 7 Kapitel ab Frame 0 */}
      {timeline.chapters.map((ch) => {
        const audioUrl = mediaSrc(ch.audioPath)
        return (
          <Sequence key={ch.id} from={ch.from} durationInFrames={ch.durationInFrames}>
            <ChapterScene plan={plan} chapter={ch} />
            {audioUrl && <Audio src={audioUrl} volume={1} />}
          </Sequence>
        )
      })}

      {/* Ruhiges Ambient-Bett mit 15-Frame Auto-Ducking (0.045 -> 0.09) & Track-Variation über 15 Min */}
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

      {/* Minimalistischer Header + Fortschrittsbalken */}
      <TopStatusBar plan={plan} chapters={timeline.chapters} totalFrames={timeline.durationInFrames} />

      {/* Stumme, dezente Bauchbinde bei ca. 06:30 */}
      <Sequence from={timeline.silentBanner.from} durationInFrames={timeline.silentBanner.durationInFrames}>
        <SilentSubscribeBanner
          durationInFrames={timeline.silentBanner.durationInFrames}
          kanalName={plan.kanalName || 'DailyMoat'}
          kanalLogoUrl={plan.kanalLogoUrl}
          accentColor={plan.accentColor || '#E9B44C'}
        />
      </Sequence>
    </AbsoluteFill>
  )
}
