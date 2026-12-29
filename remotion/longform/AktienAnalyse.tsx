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
import { bereinigeFirmenname } from '../../lib/youtube/longform/longform-sync'
import { erzeugeUiSfxDataUri, uiSfxVolumenFuerTyp } from '../../lib/youtube/longform-v2/ui-sfx'
import { Hintergrund } from './long-bausteine'
import { LONG_MONO, LONG_MUTED, LONG_SANS, LONG_TEXT, mitAlpha } from './long-look'
import { SAFE_ZONE } from './v2/motion-safe'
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

function CaptionsLane({
  wordTimings,
  accent,
}: {
  wordTimings: VideoPlan['chapters'][number]['wordTimings']
  accent: string
}) {
  const frame = useCurrentFrame()
  const nowMs = (frame / 30) * 1000
  if (!wordTimings.length) return null
  const activeIdx = wordTimings.findIndex((w) => nowMs >= w.startMs && nowMs <= w.endMs)
  const nearIdx =
    activeIdx >= 0
      ? activeIdx
      : wordTimings.reduce((best, w, i) => (w.startMs <= nowMs ? i : best), 0)
  const chunkSize = 7
  const chunkStart = Math.floor(Math.max(0, nearIdx) / chunkSize) * chunkSize
  const slice = wordTimings.slice(chunkStart, chunkStart + chunkSize)
  if (!slice.length) return null

  return (
    <div
      style={{
        position: 'absolute',
        left: SAFE_ZONE.marginX,
        right: SAFE_ZONE.marginX,
        bottom: 24,
        height: 92,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          display: 'inline-flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: '4px 12px',
          padding: '12px 24px',
          borderRadius: 14,
          background: 'rgba(12, 12, 14, 0.86)',
          border: '1px solid rgba(243, 241, 236, 0.10)',
          fontFamily: LONG_SANS,
          fontWeight: 700,
          fontSize: 30,
          lineHeight: 1.2,
          color: LONG_TEXT,
        }}
      >
        {slice.map((w, idx) => {
          const isCurrent = chunkStart + idx === nearIdx
          return (
            <span key={`${chunkStart + idx}-${w.startMs}`} style={{ color: isCurrent ? accent : LONG_TEXT }}>
              {w.text}
            </span>
          )
        })}
      </div>
    </div>
  )
}

export const AktienAnalyse: React.FC<VideoPlan> = (plan) => {
  const timeline = useMemo(() => computeHighEndTimeline(plan), [plan])
  const sfxEnabled = plan.uiSfxEnabled !== false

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
            {plan.showCaptions && (
              <CaptionsLane wordTimings={ch.wordTimings} accent={plan.accentColor || '#E9B44C'} />
            )}
            {/* Dezente, optionale UI-Soundeffekte (-26 bis -20 dB) exakt auf Trigger-Timestamps */}
            {sfxEnabled &&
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
          </Sequence>
        )
      })}

      {/* Minimalistischer Header + Fortschrittsbalken */}
      <TopStatusBar plan={plan} chapters={timeline.chapters} totalFrames={timeline.durationInFrames} />

      {/* Like-&-Subscribe-Animation synchron zum Mid-Roll-Übergang (bzw. 06:30 Fallback) */}
      <Sequence from={timeline.silentBanner.from} durationInFrames={timeline.silentBanner.durationInFrames}>
        <SilentSubscribeBanner
          durationInFrames={timeline.silentBanner.durationInFrames}
          kanalName={plan.kanalName || 'DailyMoat'}
          kanalLogoUrl={plan.kanalLogoUrl}
          accentColor={plan.accentColor || '#E9B44C'}
          nextChapterLabel={timeline.silentBanner.nextChapterLabel}
          spokenBridge={timeline.silentBanner.spokenBridge}
        />
      </Sequence>
      {timeline.ch06Banner && timeline.ch06Banner.durationInFrames > 0 && (
        <Sequence from={timeline.ch06Banner.from} durationInFrames={timeline.ch06Banner.durationInFrames}>
          <SilentSubscribeBanner
            durationInFrames={timeline.ch06Banner.durationInFrames}
            kanalName={plan.kanalName || 'DailyMoat'}
            kanalLogoUrl={plan.kanalLogoUrl}
            accentColor={plan.accentColor || '#E9B44C'}
            nextChapterLabel={timeline.ch06Banner.nextChapterLabel}
            spokenBridge={timeline.ch06Banner.spokenBridge}
          />
        </Sequence>
      )}
    </AbsoluteFill>
  )
}
