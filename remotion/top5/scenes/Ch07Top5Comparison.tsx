/**
 * Kapitel 7: Vollbild-Vergleichsmatrix aller 5 Aktien (4 dynamische Phasen + Live Speech Sync).
 * - Echte Firmenlogos (`DuelBrandLogo`) in jeder Zeile + im Watchlist-CTA!
 * - Adaptive Spalten: `VS 10Y MED.` + `5Y CAGR` wenn >= 3 Aktien Daten haben, sonst `ROIC` + `OP. MARGIN`.
 * - Live Commentary Pill im Header (synchronized auf activeWindow.label, Disclosure & Watchlist Check).
 * - Portfolio Transparency Bar bei Disclosure + Watchlist Engagement Card mit allen 5 Logos am Ende.
 */
import { useMemo } from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { computeTop5ComparisonSync } from '../../../lib/youtube/top5/top5-scene-sync'
import type { Top5VideoPlan } from '../../../lib/youtube/top5/top5-types'
import { DuelBrandLogo } from '../../duel/components/DuelBrandLogo'
import { mitAlpha } from '../../duel/duel-look'
import { LONG_DISPLAY, LONG_MONO, LONG_MUTED, LONG_SANS, LONG_TEXT } from '../../longform/long-look'
import { Top5CinemaBackdrop, top5BreathScale } from '../components/Top5CinemaBackdrop'
import type { TimedTop5Chapter } from '../top5-timeline'

export const Ch07Top5Comparison: React.FC<{
  plan: Top5VideoPlan
  chapter?: TimedTop5Chapter
  tempo?: number
}> = ({ plan, chapter, tempo = 1 }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const stocks = useMemo(
    () => [...plan.comparison.stocks].sort((a, b) => a.rank - b.rank), // #1 oben!
    [plan.comparison.stocks],
  )
  const duration = chapter?.durationInFrames ?? Math.max(fps * 40, 1200)

  const sync = useMemo(
    () =>
      computeTop5ComparisonSync({
        scriptText: chapter?.scriptText ?? '',
        wordTimings: chapter?.wordTimings ?? [],
        stocks,
        durationInFrames: duration,
        tempo,
      }),
    [chapter?.scriptText, chapter?.wordTimings, stocks, duration, tempo],
  )

  const useValColumns =
    stocks.filter((s) => s.valuation.deltaVsMedianPct != null && s.valuation.implied5yBaseCagrPct != null).length >= 3

  const showDisclosure = frame >= sync.disclosureFrame
  const showCta = frame >= sync.ctaFrame
  const disclosureProg = showDisclosure
    ? spring({ frame: Math.max(0, frame - sync.disclosureFrame), fps, config: { damping: 16 } })
    : 0
  const ctaProg = showCta
    ? spring({ frame: Math.max(0, frame - sync.ctaFrame), fps, config: { damping: 16 } })
    : 0

  const activeWindow = !showDisclosure
    ? sync.rowHighlights.find((w) => frame >= w.from && frame < w.to) ?? null
    : null
  const crownActive = frame >= sync.topPickFrame && !showCta
  const breath = top5BreathScale(frame, duration, 0.01)

  const heldTickers = stocks.filter((s) => s.owned === true).map((s) => s.ticker)
  const notHeldTickers = stocks.filter((s) => s.owned !== true).map((s) => s.ticker)

  const livePill = showCta
    ? { text: 'WATCHLIST CHECK', color: '#38BDF8', bg: 'rgba(56,189,248,0.16)', border: 'rgba(56,189,248,0.52)' }
    : showDisclosure
      ? { text: 'PORTFOLIO DISCLOSURE LIVE', color: '#6EE7B7', bg: 'rgba(16,185,129,0.16)', border: 'rgba(16,185,129,0.52)' }
      : activeWindow
        ? {
            text: activeWindow.label,
            color: activeWindow.isCrown ? '#FCD34D' : '#6EE7B7',
            bg: activeWindow.isCrown ? 'rgba(245,158,11,0.18)' : 'rgba(16,185,129,0.14)',
            border: activeWindow.isCrown ? 'rgba(245,158,11,0.56)' : 'rgba(16,185,129,0.48)',
          }
        : { text: 'OVERVIEW · ALL 5 STOCKS', color: 'rgba(243,241,236,0.78)', bg: 'rgba(255,255,255,0.06)', border: 'rgba(255,255,255,0.14)' }

  const gridTemplate = '76px 1.85fr 0.9fr 0.85fr 0.95fr 0.95fr 1.15fr'

  return (
    <AbsoluteFill style={{ background: '#0A0A0C', overflow: 'hidden' }}>
      <Top5CinemaBackdrop
        primaryColor={crownActive ? '#F59E0B' : '#10B981'}
        secondaryColor={showCta ? '#38BDF8' : '#F59E0B'}
        intensity={1.08}
      />

      <AbsoluteFill
        style={{
          padding: '72px 88px 48px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          transform: `scale(${breath})`,
          transformOrigin: 'center center',
          zIndex: 1,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 24 }}>
          <div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 14, color: '#6EE7B7', letterSpacing: 1.8, fontWeight: 800 }}>
              MASTER COMPARISON MATRIX
            </div>
            <h2 style={{ margin: '6px 0 0', fontFamily: LONG_DISPLAY, fontSize: 54, fontWeight: 800, color: LONG_TEXT, letterSpacing: -1.5 }}>
              All 5 Wide-Moat Stocks Side by Side
            </h2>
          </div>

          <div
            style={{
              padding: '9px 18px',
              borderRadius: 999,
              border: `1px solid ${livePill.border}`,
              background: livePill.bg,
              fontFamily: LONG_MONO,
              fontSize: 13,
              fontWeight: 800,
              color: livePill.color,
              letterSpacing: 1.2,
              whiteSpace: 'nowrap',
            }}
          >
            {livePill.text}
          </div>
        </div>

        <div
          style={{
            background: 'rgba(18,18,22,0.94)',
            borderRadius: 24,
            border: '1px solid rgba(255,255,255,0.1)',
            overflow: 'hidden',
            boxShadow: '0 22px 60px rgba(0,0,0,0.42)',
          }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: gridTemplate,
              padding: '17px 28px',
              borderBottom: '1px solid rgba(255,255,255,0.1)',
              fontFamily: LONG_MONO,
              fontSize: 13,
              fontWeight: 700,
              color: LONG_MUTED,
              letterSpacing: 1.2,
            }}
          >
            <span>RANK</span>
            <span>COMPANY</span>
            <span style={{ textAlign: 'right' }}>DRAWDOWN</span>
            <span style={{ textAlign: 'right' }}>MOAT</span>
            <span style={{ textAlign: 'right' }}>{useValColumns ? 'VS 10Y MED.' : 'ROIC'}</span>
            <span style={{ textAlign: 'right' }}>{useValColumns ? '5Y CAGR' : 'OP. MARGIN'}</span>
            <span style={{ textAlign: 'right' }}>{showDisclosure ? 'PORTFOLIO' : 'STATUS'}</span>
          </div>

          {stocks.map((s, idx) => {
            const prog = spring({ frame: Math.max(0, frame - idx * 5), fps, config: { damping: 16 } })
            const y = interpolate(prog, [0, 1], [16, 0])
            const isTop = s.rank === 1
            const isHighlighted = activeWindow ? activeWindow.ranks.includes(s.rank) : false
            const isDimmed = activeWindow != null && !isHighlighted
            const showCrownOnRow = isTop && crownActive && (activeWindow == null || isHighlighted)
            const accent = showCrownOnRow ? '#F59E0B' : s.brandColor

            return (
              <div
                key={s.ticker}
                style={{
                  opacity: prog * (isDimmed ? 0.44 : 1),
                  transform: `translateY(${y}px) scale(${isHighlighted || showCrownOnRow ? 1.012 : 1})`,
                  display: 'grid',
                  gridTemplateColumns: gridTemplate,
                  alignItems: 'center',
                  padding: '21px 28px',
                  borderBottom: idx < stocks.length - 1 ? '1px solid rgba(255,255,255,0.06)' : 'none',
                  borderLeft: isHighlighted || showCrownOnRow ? `5px solid ${accent}` : '5px solid transparent',
                  background: showCrownOnRow
                    ? 'rgba(245,158,11,0.13)'
                    : isHighlighted
                      ? mitAlpha(s.brandColor, 0.16)
                      : isTop
                        ? 'rgba(16,185,129,0.07)'
                        : 'transparent',
                }}
              >
                <span style={{ fontFamily: LONG_MONO, fontSize: 25, fontWeight: 900, color: showCrownOnRow ? '#FCD34D' : s.brandColor }}>
                  #{s.rank}
                </span>

                <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
                  <DuelBrandLogo
                    ticker={s.ticker}
                    companyName={s.companyName}
                    logoUrl={s.logoUrl}
                    color={s.brandColor}
                    size={38}
                    idSuffix={`mat-${s.rank}`}
                  />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, minWidth: 0 }}>
                      <span
                        style={{
                          fontFamily: LONG_DISPLAY,
                          fontSize: 26,
                          fontWeight: 800,
                          color: LONG_TEXT,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {s.companyName}
                      </span>
                      <span style={{ fontFamily: LONG_MONO, fontSize: 14, fontWeight: 700, color: s.brandColor, flexShrink: 0 }}>
                        {s.ticker}
                      </span>
                    </div>
                  </div>
                </div>

                <span style={{ textAlign: 'right', fontFamily: LONG_MONO, fontSize: 22, fontWeight: 800, color: '#FCA5A5' }}>
                  {s.drawdownPct.toFixed(1)}%
                </span>

                <span style={{ textAlign: 'right', fontFamily: LONG_MONO, fontSize: 22, fontWeight: 700, color: LONG_TEXT }}>
                  {s.moatScore.toFixed(1)}/10
                </span>

                <span
                  style={{
                    textAlign: 'right',
                    fontFamily: LONG_MONO,
                    fontSize: 22,
                    fontWeight: 700,
                    color: useValColumns
                      ? (s.valuation.deltaVsMedianPct ?? 0) <= -10
                        ? '#6EE7B7'
                        : LONG_TEXT
                      : '#6EE7B7',
                  }}
                >
                  {useValColumns
                    ? s.valuation.deltaVsMedianPct != null
                      ? `${s.valuation.deltaVsMedianPct > 0 ? '+' : ''}${s.valuation.deltaVsMedianPct.toFixed(1)}%`
                      : '—'
                    : s.roicPct != null
                      ? `${s.roicPct.toFixed(1)}%`
                      : '—'}
                </span>

                <span style={{ textAlign: 'right', fontFamily: LONG_MONO, fontSize: 22, fontWeight: 800, color: '#38BDF8' }}>
                  {useValColumns
                    ? s.valuation.implied5yBaseCagrPct != null
                      ? `${s.valuation.implied5yBaseCagrPct.toFixed(1)}%`
                      : '—'
                    : s.operatingMarginPct != null
                      ? `${s.operatingMarginPct.toFixed(1)}%`
                      : '—'}
                </span>

                <span style={{ textAlign: 'right' }}>
                  {showDisclosure ? (
                    <span
                      style={{
                        fontFamily: LONG_MONO,
                        fontSize: 13,
                        fontWeight: 800,
                        padding: '6px 12px',
                        borderRadius: 999,
                        background: s.owned === true ? 'rgba(16,185,129,0.2)' : 'rgba(255,255,255,0.08)',
                        border: s.owned === true ? '1px solid rgba(16,185,129,0.52)' : '1px solid rgba(255,255,255,0.16)',
                        color: s.owned === true ? '#6EE7B7' : 'rgba(243,241,236,0.7)',
                        display: 'inline-block',
                        transform: `scale(${interpolate(disclosureProg, [0, 1], [0.85, 1])})`,
                      }}
                    >
                      {s.owned === true ? 'HOLDING' : 'NO POSITION'}
                    </span>
                  ) : (
                    <span
                      style={{
                        fontFamily: LONG_MONO,
                        fontSize: 14,
                        fontWeight: 800,
                        padding: '6px 13px',
                        borderRadius: 999,
                        background: isTop ? 'rgba(16,185,129,0.22)' : 'rgba(255,255,255,0.08)',
                        color: isTop ? '#6EE7B7' : LONG_TEXT,
                      }}
                    >
                      {s.valuation.buyZoneStatus}
                    </span>
                  )}
                </span>
              </div>
            )
          })}
        </div>

        {/* Footer Phase: Default -> Portfolio Transparency Bar -> Watchlist Engagement Card */}
        {showCta ? (
          <div
            style={{
              opacity: ctaProg,
              transform: `translateY(${interpolate(ctaProg, [0, 1], [16, 0])}px)`,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 20,
              padding: '14px 24px',
              borderRadius: 18,
              background: 'rgba(56,189,248,0.12)',
              border: '1.5px solid rgba(56,189,248,0.48)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {stocks.map((s) => (
                <DuelBrandLogo
                  key={s.ticker}
                  ticker={s.ticker}
                  companyName={s.companyName}
                  logoUrl={s.logoUrl}
                  color={s.brandColor}
                  size={28}
                  idSuffix={`cta-${s.rank}`}
                />
              ))}
              <span style={{ marginLeft: 10, fontFamily: LONG_SANS, fontSize: 21, fontWeight: 700, color: LONG_TEXT }}>
                Which of these 5 tops your watchlist? Comment below!
              </span>
            </div>
            <span style={{ fontFamily: LONG_MONO, fontSize: 13, fontWeight: 800, color: '#7DD3FC', whiteSpace: 'nowrap' }}>
              NOT FINANCIAL ADVICE
            </span>
          </div>
        ) : showDisclosure ? (
          <div
            style={{
              opacity: disclosureProg,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '14px 24px',
              borderRadius: 16,
              background: 'rgba(16,185,129,0.11)',
              border: '1px solid rgba(16,185,129,0.4)',
              fontFamily: LONG_MONO,
              fontSize: 14,
              fontWeight: 700,
            }}
          >
            <span style={{ color: '#6EE7B7' }}>
              HOLDING: {heldTickers.length > 0 ? heldTickers.join(' · ') : 'NONE'}
            </span>
            <span style={{ color: 'rgba(243,241,236,0.72)' }}>
              NO POSITION: {notHeldTickers.length > 0 ? notHeldTickers.join(' · ') : 'NONE'}
            </span>
          </div>
        ) : (
          <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_SANS, fontSize: 17, color: LONG_MUTED }}>
            <span>Transparency: Portfolio positions are labeled live during disclosure.</span>
            <span style={{ fontFamily: LONG_MONO, fontSize: 13 }}>EDUCATIONAL ONLY · NOT FINANCIAL ADVICE</span>
          </div>
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  )
}
