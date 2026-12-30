/**
 * Haupt-Composition „Top5BuyZone“ (1920×1080 @ 30fps, 7 Kapitel, ~12 Min.).
 * 100 % Clean Voice — KEINE Hintergrundmusik!
 * Editorial-Cinema Bumper, Countdown-Breadcrumb ProgressBar, Logo-Outro & Banner zIndex 50.
 */
import { Audio } from '@remotion/media'
import { useMemo } from 'react'
import { AbsoluteFill, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion'
import { sanitiereVideoTextEnglisch, sektorEnglischSicher } from '../../lib/youtube/longform/longform-en'
import { erzeugeUiSfxDataUri, uiSfxVolumenFuerTyp } from '../../lib/youtube/longform-v2/ui-sfx'
import { resolveTop5Tempo, type Top5StockData, type Top5VideoPlan } from '../../lib/youtube/top5/top5-types'
import { DuelBrandLogo } from '../duel/components/DuelBrandLogo'
import { mitAlpha } from '../duel/duel-look'
import { LONG_DISPLAY, LONG_MONO, LONG_MUTED, LONG_SANS, LONG_TEXT } from '../longform/long-look'
import { SilentSubscribeBanner } from '../longform/v2/SilentSubscribeBanner'
import { Top5CinemaBackdrop } from './components/Top5CinemaBackdrop'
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
  stock,
  titel,
  accent,
  dauer,
}: {
  rank: number | null
  stock?: Top5StockData
  titel: string
  accent: string
  dauer: number
}) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const op = interpolate(frame, [0, 7, dauer - 7, dauer], [0, 1, 1, 0], { extrapolateRight: 'clamp' })
  const pop = spring({ frame, fps, config: { damping: 14, stiffness: 150 } })
  const barW = interpolate(frame, [2, Math.max(10, dauer - 10)], [0, 320], { extrapolateRight: 'clamp' })
  const isTop1 = rank === 1
  const displayAccent = isTop1 ? '#F59E0B' : accent

  return (
    <AbsoluteFill style={{ background: '#0A0A0C', opacity: op, overflow: 'hidden' }}>
      <Top5CinemaBackdrop primaryColor={displayAccent} secondaryColor="#10B981" intensity={1.2} />
      <AbsoluteFill
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          transform: `scale(${interpolate(pop, [0, 1], [0.94, 1])})`,
          zIndex: 1,
        }}
      >
        {stock ? (
          <div style={{ marginBottom: 22 }}>
            <DuelBrandLogo
              ticker={stock.ticker}
              companyName={stock.companyName}
              logoUrl={stock.logoUrl}
              color={stock.brandColor}
              size={88}
              idSuffix={`bumper-${stock.rank}`}
            />
          </div>
        ) : (
          <div
            style={{
              width: 82,
              height: 82,
              borderRadius: 22,
              background: 'rgba(16,185,129,0.16)',
              border: '2px solid rgba(16,185,129,0.58)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 22,
              fontFamily: LONG_MONO,
              fontSize: 28,
              fontWeight: 900,
              color: '#6EE7B7',
            }}
          >
            5×
          </div>
        )}

        <div style={{ fontFamily: LONG_MONO, fontSize: 20, color: displayAccent, letterSpacing: 4, fontWeight: 800 }}>
          {rank != null ? (isTop1 ? 'TOP CONVICTION · #1' : `COUNTDOWN · #${rank}`) : 'FINAL MATRIX'}
        </div>

        <div style={{ marginTop: 12, fontFamily: LONG_DISPLAY, fontSize: 64, fontWeight: 800, color: LONG_TEXT, letterSpacing: -1.5 }}>
          {stock ? stock.companyName : sanitiereVideoTextEnglisch(titel, 'FINAL MATRIX')}
        </div>

        {stock ? (
          <div
            style={{
              marginTop: 12,
              padding: '5px 16px',
              borderRadius: 999,
              border: `1px solid ${mitAlpha(displayAccent, 0.42)}`,
              background: mitAlpha(displayAccent, 0.12),
              fontFamily: LONG_MONO,
              fontSize: 14,
              fontWeight: 700,
              color: 'rgba(243,241,236,0.82)',
              letterSpacing: 1.4,
            }}
          >
            {sektorEnglischSicher(stock.sector, 'Global Equity').toUpperCase()}
          </div>
        ) : null}

        <div
          style={{
            marginTop: 26,
            height: 4,
            width: barW,
            borderRadius: 99,
            background: `linear-gradient(90deg, ${displayAccent}, #10B981)`,
          }}
        />
      </AbsoluteFill>
    </AbsoluteFill>
  )
}

function Top5Outro({ plan }: { plan: Top5VideoPlan }) {
  const held = plan.comparison.stocks.filter((s) => s.owned === true)
  const notHeld = plan.comparison.stocks.filter((s) => s.owned === false)
  const kanalLogo = mediaSrc(plan.kanalLogoUrl)

  return (
    <AbsoluteFill style={{ background: '#0A0A0C', overflow: 'hidden' }}>
      <Top5CinemaBackdrop primaryColor="#10B981" secondaryColor="#38BDF8" intensity={0.95} />
      <AbsoluteFill
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 96,
          textAlign: 'center',
          zIndex: 1,
        }}
      >
        {kanalLogo ? (
          <Img
            src={kanalLogo}
            style={{
              width: 72,
              height: 72,
              borderRadius: 18,
              objectFit: 'cover',
              marginBottom: 20,
              border: '1.5px solid rgba(255,255,255,0.18)',
            }}
          />
        ) : null}

        <div style={{ fontFamily: LONG_MONO, fontSize: 15, color: '#6EE7B7', letterSpacing: 3, fontWeight: 800 }}>
          DISCLOSURE &amp; DISCLAIMER
        </div>
        <h3 style={{ margin: '14px 0 0', fontFamily: LONG_DISPLAY, fontSize: 44, fontWeight: 800, color: LONG_TEXT }}>
          Educational &amp; Informational Purposes Only
        </h3>
        <p style={{ margin: '14px 0 0', maxWidth: 1000, fontFamily: LONG_SANS, fontSize: 22, lineHeight: 1.5, color: LONG_MUTED }}>
          This analysis does not constitute financial or investment advice.
        </p>

        {/* Visuelle Holding / No-Position Logo-Pills */}
        <div style={{ marginTop: 28, display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'center' }}>
          {held.length > 0 ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
              <span style={{ fontFamily: LONG_MONO, fontSize: 13, fontWeight: 800, color: '#6EE7B7', letterSpacing: 1.2 }}>
                HOLDING:
              </span>
              {held.map((s) => (
                <div
                  key={s.ticker}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 12px',
                    borderRadius: 999,
                    background: 'rgba(16,185,129,0.14)',
                    border: '1px solid rgba(16,185,129,0.42)',
                  }}
                >
                  <DuelBrandLogo ticker={s.ticker} companyName={s.companyName} logoUrl={s.logoUrl} color={s.brandColor} size={22} idSuffix={`out-h-${s.rank}`} />
                  <span style={{ fontFamily: LONG_MONO, fontSize: 14, fontWeight: 700, color: LONG_TEXT }}>{s.ticker}</span>
                </div>
              ))}
            </div>
          ) : null}

          {notHeld.length > 0 ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
              <span style={{ fontFamily: LONG_MONO, fontSize: 13, fontWeight: 800, color: 'rgba(243,241,236,0.58)', letterSpacing: 1.2 }}>
                NO POSITION:
              </span>
              {notHeld.map((s) => (
                <div
                  key={s.ticker}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 12px',
                    borderRadius: 999,
                    background: 'rgba(255,255,255,0.06)',
                    border: '1px solid rgba(255,255,255,0.14)',
                  }}
                >
                  <DuelBrandLogo ticker={s.ticker} companyName={s.companyName} logoUrl={s.logoUrl} color={s.brandColor} size={22} idSuffix={`out-n-${s.rank}`} />
                  <span style={{ fontFamily: LONG_MONO, fontSize: 14, fontWeight: 700, color: 'rgba(243,241,236,0.82)' }}>{s.ticker}</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        <div style={{ marginTop: 28, fontFamily: LONG_MONO, fontSize: 16, color: 'rgba(243,241,236,0.5)', letterSpacing: 1.2 }}>
          {plan.kanalName || 'DailyMoat'}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  )
}

const BREADCRUMBS: Array<{ label: string; id: string }> = [
  { label: '#5', id: 'ch02_stock5' },
  { label: '#4', id: 'ch03_stock4' },
  { label: '#3', id: 'ch04_stock3' },
  { label: '#2', id: 'ch05_stock2' },
  { label: '#1', id: 'ch06_stock1' },
  { label: 'MATRIX', id: 'ch07_comparison' },
]

function Top5ProgressBar({
  chapters,
  totalFrames,
}: {
  chapters: TimedTop5Chapter[]
  totalFrames: number
}) {
  const frame = useCurrentFrame()
  const inBumper = chapters.some(
    (c) => c.bumperDurationInFrames > 0 && frame >= c.bumperFrom && frame < c.bumperFrom + c.bumperDurationInFrames,
  )
  if (inBumper) return null

  const pct = Math.max(0, Math.min(100, (frame / Math.max(1, totalFrames - 1)) * 100))
  const active = chapters.find((c) => frame >= c.bumperFrom && frame < c.from + c.durationInFrames)

  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, pointerEvents: 'none', zIndex: 40 }}>
      <div style={{ height: 4, width: '100%', background: 'rgba(255,255,255,0.06)' }}>
        <div
          style={{
            height: '100%',
            width: `${pct}%`,
            background: 'linear-gradient(90deg, #10B981, #38BDF8, #F59E0B)',
          }}
        />
      </div>
      {active && active.id !== 'ch01_hook' ? (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 92px 0', fontFamily: LONG_MONO, fontSize: 12 }}>
          <span style={{ color: 'rgba(243,241,236,0.58)', letterSpacing: 1.4, fontWeight: 700 }}>
            TOP 5 BUY ZONE
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {BREADCRUMBS.map((bc) => {
              const isAct = active.id === bc.id
              return (
                <span
                  key={bc.id}
                  style={{
                    padding: isAct ? '2px 8px' : '2px 4px',
                    borderRadius: 6,
                    background: isAct ? 'rgba(16,185,129,0.2)' : 'transparent',
                    color: isAct ? '#6EE7B7' : 'rgba(243,241,236,0.34)',
                    fontWeight: isAct ? 800 : 600,
                    letterSpacing: 0.8,
                  }}
                >
                  {bc.label}
                </span>
              )
            })}
          </div>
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

        const bannerOverlap =
          timeline.silentBanner.durationInFrames > 0 &&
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

        if (ch.bumperDurationInFrames > 0) {
          nodes.push(
            <Sequence key={`${ch.id}-b`} from={ch.bumperFrom} durationInFrames={ch.bumperDurationInFrames}>
              <Top5Bumper
                rank={ch.rank}
                stock={stock}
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
              <Ch01Top5Hook plan={plan} chapter={ch} tempo={chTempo} />
            ) : ch.id === 'ch07_comparison' ? (
              <Ch07Top5Comparison plan={plan} chapter={ch} tempo={chTempo} />
            ) : stock ? (
              <Top5StockScene
                stock={stock}
                nextStock={nextStock}
                beats={ch.beats}
                chapter={ch}
                tempo={chTempo}
                bannerRange={bannerOverlap}
              />
            ) : (
              <Ch07Top5Comparison plan={plan} chapter={ch} tempo={chTempo} />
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
          <div style={{ position: 'absolute', inset: 0, zIndex: 50, pointerEvents: 'none' }}>
            <SilentSubscribeBanner
              durationInFrames={timeline.silentBanner.durationInFrames}
              kanalName={plan.kanalName || 'DailyMoat'}
              kanalLogoUrl={plan.kanalLogoUrl}
              accentColor="#10B981"
              nextChapterLabel={timeline.silentBanner.nextChapterLabel}
            />
          </div>
        </Sequence>
      ) : null}
    </AbsoluteFill>
  )
}
