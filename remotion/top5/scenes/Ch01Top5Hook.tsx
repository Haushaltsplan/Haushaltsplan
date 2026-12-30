/**
 * Kapitel 1: Autoplay-optimierter 3-Phasen Kinetic-Hook für „Top 5 Buy Zone“ (Editorial-Cinema).
 * - Phase A: Drawdown Range Meter + sequenzielle Puls-Welle über alle 5 Drawdown-Badges.
 * - Phase B: Exakt auf den gesprochenen Firmennamen abgestimmtes Spotlight-Lift & Live-Callout-Strip.
 * - Phase C: #1 Mystery Vault Spotlight (Gold-Ring-Puls, #5..#2 sanft abgedimmt).
 * - Frame 0 ist sofort stumm lesbar (>= 0.9 Opacity).
 * - STRIKT ANTI-SPOILER: KEIN Moat-Score und KEIN Buy-Zone-Status!
 */
import { useMemo } from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { sektorEnglischSicher } from '../../../lib/youtube/longform/longform-en'
import { computeTop5HookSync } from '../../../lib/youtube/top5/top5-scene-sync'
import type { Top5VideoPlan } from '../../../lib/youtube/top5/top5-types'
import { DuelBrandLogo } from '../../duel/components/DuelBrandLogo'
import { mitAlpha } from '../../duel/duel-look'
import { LONG_DISPLAY, LONG_MONO, LONG_SANS, LONG_TEXT } from '../../longform/long-look'
import { Top5CinemaBackdrop, top5BreathScale } from '../components/Top5CinemaBackdrop'
import type { TimedTop5Chapter } from '../top5-timeline'

export const Ch01Top5Hook: React.FC<{
  plan: Top5VideoPlan
  chapter?: TimedTop5Chapter
  tempo?: number
}> = ({ plan, chapter, tempo = 1 }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const stocks = useMemo(
    () => [...plan.comparison.stocks].sort((a, b) => b.rank - a.rank),
    [plan.comparison.stocks],
  )
  const duration = chapter?.durationInFrames ?? Math.max(fps * 30, 900)
  const minAbs = Math.abs(Math.round(plan.comparison.minDrawdownPct))
  const maxAbs = Math.abs(Math.round(plan.comparison.maxDrawdownPct))

  const sync = useMemo(
    () =>
      computeTop5HookSync({
        scriptText: chapter?.scriptText ?? '',
        wordTimings: chapter?.wordTimings ?? [],
        stocks,
        durationInFrames: duration,
        tempo,
      }),
    [chapter?.scriptText, chapter?.wordTimings, stocks, duration, tempo],
  )

  const titleOp = interpolate(frame, [0, 10], [0.92, 1], { extrapolateRight: 'clamp' })
  const titleY = interpolate(spring({ frame, fps, config: { damping: 16 } }), [0, 1], [10, 0])
  const breath = top5BreathScale(frame, duration, 0.012)

  // Phase A / B / C Steuerung
  const inRangePhase = frame < sync.rangeEndFrame
  const mysteryActive = frame >= sync.mysteryFrom
  const activeSpotlight = !mysteryActive && !inRangePhase
    ? sync.cardSpotlights.find((sp) => frame >= sp.from && frame < sp.to) ?? null
    : null
  const activeRank = mysteryActive ? 1 : activeSpotlight?.rank ?? null
  const activeStock = activeRank != null ? stocks.find((s) => s.rank === activeRank) ?? null : null
  const activeColor = activeRank === 1 ? '#F59E0B' : activeStock?.brandColor ?? '#10B981'

  // Drawdown-Range-Meter Fortschritt in Phase A
  const meterProg = interpolate(frame, [4, Math.max(24, sync.rangeEndFrame - 10)], [0.22, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })

  // Live Callout Strip Spring
  const calloutStart = mysteryActive
    ? sync.mysteryFrom
    : activeSpotlight?.from ?? 0
  const calloutProg = activeStock
    ? spring({ frame: Math.max(0, frame - calloutStart), fps, config: { damping: 16, stiffness: 160 } })
    : 0

  return (
    <AbsoluteFill style={{ background: '#0A0A0C', overflow: 'hidden' }}>
      <Top5CinemaBackdrop primaryColor="#10B981" secondaryColor={activeColor} intensity={mysteryActive ? 1.25 : 1.08} />

      <AbsoluteFill
        style={{
          padding: '68px 92px 48px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          transform: `scale(${breath})`,
          transformOrigin: 'center center',
          zIndex: 1,
        }}
      >
        {/* Top Row: Headline + Phase-A Drawdown Range Meter */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 32, opacity: titleOp, transform: `translateY(${titleY}px)` }}>
          <div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 10,
                padding: '7px 16px',
                borderRadius: 999,
                border: '1px solid rgba(16,185,129,0.48)',
                background: 'rgba(16,185,129,0.14)',
                marginBottom: 16,
              }}
            >
              <span style={{ fontFamily: LONG_MONO, fontSize: 15, fontWeight: 800, color: '#6EE7B7', letterSpacing: 1.6 }}>
                5 QUALITY COMPOUNDERS · DOWN {minAbs}%–{maxAbs}%
              </span>
            </div>

            <h1
              style={{
                margin: 0,
                fontFamily: LONG_DISPLAY,
                fontSize: 78,
                lineHeight: 1.02,
                fontWeight: 800,
                color: LONG_TEXT,
                letterSpacing: -2,
              }}
            >
              Wide-Moat Stocks{' '}
              <span style={{ color: '#10B981' }}>in the Pullback Zone</span>
            </h1>
            <p
              style={{
                margin: '12px 0 0',
                fontFamily: LONG_SANS,
                fontSize: 26,
                color: 'rgba(243,241,236,0.74)',
              }}
            >
              52-Week Reset · Bear Case · Moat Audit · Valuation Verdict
            </p>
          </div>

          {/* Animated Drawdown Range Meter */}
          <div
            style={{
              minWidth: 300,
              padding: '16px 20px',
              borderRadius: 18,
              background: 'rgba(18,18,22,0.9)',
              border: inRangePhase ? '1.5px solid rgba(239,68,68,0.58)' : '1px solid rgba(255,255,255,0.1)',
              boxShadow: inRangePhase ? '0 0 28px rgba(239,68,68,0.16)' : 'none',
            }}
          >
            <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: '#FCA5A5', letterSpacing: 1.4, fontWeight: 800 }}>
              52-WEEK DRAWDOWN RANGE
            </div>
            <div style={{ marginTop: 8, display: 'flex', justifyContent: 'space-between', fontFamily: LONG_DISPLAY, fontSize: 30, fontWeight: 900 }}>
              <span style={{ color: LONG_TEXT }}>-{minAbs}%</span>
              <span style={{ color: '#EF4444' }}>→</span>
              <span style={{ color: '#FCA5A5' }}>-{maxAbs}%</span>
            </div>
            <div style={{ marginTop: 10, height: 8, borderRadius: 99, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  width: `${meterProg * 100}%`,
                  borderRadius: 99,
                  background: 'linear-gradient(90deg, #F59E0B, #EF4444)',
                }}
              />
            </div>
          </div>
        </div>

        {/* 5-Card Countdown Grid (#5..#2 offen mit Logos, #1 geheimer Gold-Vault, KEINE Spoiler!) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 22, marginTop: 16 }}>
          {stocks.map((s, idx) => {
            const isMystery = s.rank === 1
            const isSpotlit = activeRank === s.rank
            const hasAnySpotlight = activeRank != null
            const isDimmed = hasAnySpotlight && !isSpotlit

            const delay = idx * 4
            const intro = spring({ frame: Math.max(0, frame - delay), fps, config: { damping: 16, stiffness: 140 } })
            const cardYBase = interpolate(intro, [0, 1], [14, 0])
            const cardOpBase = interpolate(intro, [0, 1], [0.9, 1])

            // Phase A: Sequenzielle Puls-Welle auf den Drawdown-Badges
            const wavePhase = inRangePhase ? Math.sin(frame / 6 - idx * 0.9) : -1
            const badgePulse = inRangePhase ? Math.max(0, wavePhase) : 0

            const spotFrom = isMystery ? sync.mysteryFrom : activeSpotlight?.from ?? 0
            const spotSpring = isSpotlit
              ? spring({ frame: Math.max(0, frame - spotFrom), fps, config: { damping: 14, stiffness: 165 } })
              : 0
            const scale = isSpotlit
              ? interpolate(spotSpring, [0, 1], [1, isMystery ? 1.075 : 1.055])
              : isDimmed
                ? mysteryActive
                  ? 0.955
                  : 0.98
                : 1
            const liftY = isSpotlit ? interpolate(spotSpring, [0, 1], [0, -12]) : 0
            const opacity = cardOpBase * (isDimmed ? (mysteryActive ? 0.36 : 0.54) : 1)

            const accent = isMystery ? '#F59E0B' : s.brandColor
            const pulse = isMystery && mysteryActive ? 0.5 + 0.5 * Math.sin((frame - sync.mysteryFrom) / 7) : 0
            const roicTeaser =
              isMystery && s.roicPct != null && s.roicPct >= 20
                ? Math.floor(s.roicPct / 5) * 5
                : null

            return (
              <div
                key={s.ticker}
                style={{
                  opacity,
                  transform: `translateY(${cardYBase + liftY}px) scale(${scale})`,
                  borderRadius: 24,
                  padding: '26px 22px',
                  background: isMystery
                    ? `linear-gradient(160deg, rgba(245,158,11,${0.18 + pulse * 0.1}), rgba(15,15,19,0.96))`
                    : isSpotlit
                      ? `linear-gradient(165deg, ${mitAlpha(accent, 0.22)}, rgba(16,16,20,0.96))`
                      : 'rgba(18,18,22,0.92)',
                  border: isSpotlit
                    ? `2.2px solid ${accent}`
                    : isMystery
                      ? '2px solid rgba(245,158,11,0.62)'
                      : `1px solid ${mitAlpha(accent, 0.34)}`,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  minHeight: 344,
                  boxShadow: isSpotlit
                    ? `0 22px 52px ${mitAlpha(accent, 0.32)}, 0 0 0 1px ${mitAlpha(accent, 0.25)}`
                    : isMystery
                      ? '0 0 38px rgba(245,158,11,0.16)'
                      : '0 10px 26px rgba(0,0,0,0.28)',
                  position: 'relative',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    top: 0,
                    height: isSpotlit ? 4.5 : 3,
                    background: `linear-gradient(90deg, ${accent}, ${mitAlpha(accent, 0.2)})`,
                  }}
                />

                {/* Top Row: Rank + Drawdown Badge */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span
                    style={{
                      fontFamily: LONG_MONO,
                      fontSize: 22,
                      fontWeight: 800,
                      color: isMystery ? '#FCD34D' : accent,
                    }}
                  >
                    #{s.rank}
                  </span>
                  <span
                    style={{
                      fontFamily: LONG_MONO,
                      fontSize: 16,
                      fontWeight: 800,
                      padding: '5px 11px',
                      borderRadius: 9,
                      background: `rgba(239,68,68,${0.18 + badgePulse * 0.26})`,
                      border: `1px solid rgba(239,68,68,${0.4 + badgePulse * 0.45})`,
                      color: '#FCA5A5',
                      transform: `scale(${1 + badgePulse * 0.08})`,
                    }}
                  >
                    {s.drawdownPct.toFixed(1)}%
                  </span>
                </div>

                {/* Center Hero */}
                {isMystery ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 12, margin: '8px 0' }}>
                    <div
                      style={{
                        width: 78,
                        height: 78,
                        borderRadius: 999,
                        border: `2.5px solid rgba(252,211,77,${0.72 + pulse * 0.28})`,
                        background: `radial-gradient(circle, rgba(245,158,11,${0.26 + pulse * 0.14}), rgba(10,10,12,0.92))`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        boxShadow: `0 0 ${24 + pulse * 18}px rgba(245,158,11,0.36)`,
                      }}
                    >
                      <span style={{ fontFamily: LONG_DISPLAY, fontSize: 44, fontWeight: 900, color: '#FCD34D', lineHeight: 1 }}>
                        ?
                      </span>
                    </div>
                    <div>
                      <div style={{ fontFamily: LONG_DISPLAY, fontSize: 28, fontWeight: 800, color: '#FCD34D', letterSpacing: -0.5 }}>
                        TOP CONVICTION
                      </div>
                      <div style={{ marginTop: 4, fontFamily: LONG_MONO, fontSize: 13, color: 'rgba(243,241,236,0.68)' }}>
                        NAME &amp; MOAT HIDDEN
                      </div>
                    </div>
                    {roicTeaser != null ? (
                      <div
                        style={{
                          padding: '4px 12px',
                          borderRadius: 999,
                          border: '1px solid rgba(252,211,77,0.45)',
                          background: 'rgba(245,158,11,0.16)',
                          fontFamily: LONG_MONO,
                          fontSize: 14,
                          fontWeight: 700,
                          color: '#FDE68A',
                        }}
                      >
                        ROIC &gt;{roicTeaser}%
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 12, margin: '8px 0' }}>
                    <DuelBrandLogo
                      ticker={s.ticker}
                      companyName={s.companyName}
                      logoUrl={s.logoUrl}
                      color={s.brandColor}
                      size={58}
                      idSuffix={`hook-${s.rank}`}
                    />
                    <div>
                      <div
                        style={{
                          fontFamily: LONG_DISPLAY,
                          fontSize: 34,
                          fontWeight: 800,
                          color: LONG_TEXT,
                          letterSpacing: -0.8,
                          lineHeight: 1.05,
                        }}
                      >
                        {s.ticker}
                      </div>
                      <div
                        style={{
                          marginTop: 4,
                          fontFamily: LONG_SANS,
                          fontSize: 19,
                          color: 'rgba(243,241,236,0.78)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          maxWidth: 270,
                        }}
                      >
                        {s.companyName}
                      </div>
                      <div
                        style={{
                          marginTop: 3,
                          fontFamily: LONG_MONO,
                          fontSize: 12,
                          color: 'rgba(243,241,236,0.48)',
                          textTransform: 'uppercase',
                          letterSpacing: 0.8,
                        }}
                      >
                        {sektorEnglischSicher(s.sector, 'Global Equity')}
                      </div>
                    </div>
                  </div>
                )}

                {/* Bottom Footer: STRIKT ANTI-SPOILER */}
                <div
                  style={{
                    borderTop: '1px solid rgba(255,255,255,0.09)',
                    paddingTop: 14,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontFamily: LONG_MONO,
                    fontSize: 13,
                    fontWeight: 700,
                    letterSpacing: 0.8,
                  }}
                >
                  <span style={{ color: isMystery ? '#FCD34D' : 'rgba(243,241,236,0.62)' }}>
                    {isMystery ? 'REVEAL AT #1' : 'MOAT AUDIT'}
                  </span>
                  <span
                    style={{
                      padding: '3px 9px',
                      borderRadius: 6,
                      background: isMystery ? 'rgba(245,158,11,0.18)' : 'rgba(255,255,255,0.07)',
                      color: isMystery ? '#FDE68A' : 'rgba(243,241,236,0.66)',
                      fontSize: 12,
                    }}
                  >
                    LOCKED
                  </span>
                </div>
              </div>
            )
          })}
        </div>

        {/* Live Spoken Callout Strip (Phase B & C) */}
        <div style={{ minHeight: 54, display: 'flex', alignItems: 'center' }}>
          {activeStock ? (
            <div
              style={{
                width: '100%',
                opacity: calloutProg,
                transform: `translateY(${interpolate(calloutProg, [0, 1], [12, 0])}px)`,
                padding: '12px 24px',
                borderRadius: 16,
                background: activeRank === 1 ? 'rgba(245,158,11,0.14)' : mitAlpha(activeColor, 0.14),
                border: `1px solid ${mitAlpha(activeColor, 0.52)}`,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontFamily: LONG_MONO,
                fontSize: 15,
                fontWeight: 800,
                letterSpacing: 1,
              }}
            >
              <span style={{ color: activeRank === 1 ? '#FCD34D' : LONG_TEXT }}>
                {activeRank === 1
                  ? `TOP CONVICTION #1 · DOWN ${Math.abs(activeStock.drawdownPct).toFixed(1)}% · REVEALED AT THE END`
                  : `#${activeStock.rank} · ${activeStock.companyName.toUpperCase()} · ${activeStock.drawdownPct.toFixed(1)}% FROM 52W HIGH`}
              </span>
              <span style={{ color: 'rgba(243,241,236,0.72)' }}>
                {activeRank === 1
                  ? 'HIGH RETURN ON CAPITAL · LOCKED'
                  : sektorEnglischSicher(activeStock.sector, 'Global Equity').toUpperCase()}
              </span>
            </div>
          ) : (
            <div
              style={{
                width: '100%',
                fontFamily: LONG_MONO,
                fontSize: 14,
                color: 'rgba(243,241,236,0.46)',
                display: 'flex',
                justifyContent: 'space-between',
                letterSpacing: 0.8,
              }}
            >
              <span>EDUCATIONAL ANALYSIS · NOT FINANCIAL ADVICE</span>
              <span>{plan.kanalName?.toUpperCase() || 'DAILY MOAT'}</span>
            </div>
          )}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  )
}
