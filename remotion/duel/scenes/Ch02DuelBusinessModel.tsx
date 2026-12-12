/**
 * Kapitel 2: How They Make Money (01:45 – 04:15)
 * - Zwei nebeneinanderliegende Segment-Donut-Charts (50% / 50% Split)
 * - Ticker A links (Cyan-Palette), Ticker B rechts (Amber-Palette)
 * - Recurring vs. Transactional Badges & synchron einblendende FILING INSIGHT-Footer
 */
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import type { DuelSegmentSlice, DuelVideoPlan } from '../../../lib/youtube/duel/duel-types'
import {
  DUEL_BORDER,
  DUEL_CARD,
  DUEL_CARD_ELEVATED,
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_MONO,
  LONG_MUTED,
  LONG_SANS,
  LONG_SERIF,
  LONG_TEXT,
  badgeTextColor,
  buildColorPalette,
  duelColorsOf,
  fmtPct,
  mitAlpha,
} from '../duel-look'
import { activeDuelBeatAt, type TimedDuelBeat } from '../duel-timeline'

function SegmentDonut({
  segments,
  palette,
  progress,
  centerLabel,
}: {
  segments: DuelSegmentSlice[]
  palette: string[]
  progress: number
  centerLabel: string
}) {
  const cx = 135
  const cy = 135
  const r = 98
  const strokeW = 36
  const circ = 2 * Math.PI * r
  const total = Math.max(1, segments.reduce((s, x) => s + x.sharePct, 0))

  let accOffset = 0
  return (
    <svg width={270} height={270}>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(243,241,236,0.06)" strokeWidth={strokeW} />
      {segments.map((seg, idx) => {
        const frac = (seg.sharePct / total) * progress
        const dash = frac * circ
        const offset = -accOffset * circ
        accOffset += seg.sharePct / total
        return (
          <circle
            key={seg.name}
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke={palette[idx % palette.length]!}
            strokeWidth={strokeW}
            strokeDasharray={`${dash} ${circ}`}
            strokeDashoffset={offset}
            transform={`rotate(-90 ${cx} ${cy})`}
          />
        )
      })}
      <text x={cx} y={cy - 4} textAnchor="middle" fill={LONG_TEXT} fontFamily={LONG_DISPLAY} fontWeight={800} fontSize={26}>
        {centerLabel}
      </text>
      <text x={cx} y={cy + 20} textAnchor="middle" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={12}>
        REVENUE MIX
      </text>
    </svg>
  )
}

export function Ch02DuelBusinessModel({
  plan,
  beats,
  durationInFrames,
}: {
  plan: DuelVideoPlan
  beats: TimedDuelBeat[]
  durationInFrames: number
}) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const { colorA, colorB } = duelColorsOf(plan)
  const paletteA = buildColorPalette(colorA, 5)
  const paletteB = buildColorPalette(colorB, 5)
  const a = plan.comparison.companyA
  const b = plan.comparison.companyB
  const { beat } = activeDuelBeatAt(beats, frame)
  const focus = beat?.focusTarget ?? ''

  const donutAnim = spring({ frame, fps, config: { damping: 18, mass: 0.9 } })
  const showFooter =
    beat?.visualType === 'filing_insight_footer' ||
    focus.includes('filing') ||
    frame >= Math.round(durationInFrames * 0.45)
  const footerSpring = spring({
    frame: Math.max(0, frame - (beats.find((x) => x.visualType === 'filing_insight_footer')?.localFrom ?? Math.round(durationInFrames * 0.45))),
    fps,
    config: { damping: 16, mass: 0.8 },
  })

  const dimA = focus.includes('ticker_b') || focus.includes('filing_b')
  const dimB = focus.includes('ticker_a') || focus.includes('filing_a')

  const panels = [
    { co: a, color: colorA, palette: paletteA, dimmed: dimA },
    { co: b, color: colorB, palette: paletteB, dimmed: dimB },
  ]

  return (
    <AbsoluteFill style={{ padding: '74px 96px 52px' }}>
      <div style={{ marginBottom: 24 }}>
        <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.5, color: LONG_MUTED }}>
          HOW THEY MAKE MONEY · SEGMENT MIX &amp; SEC FILINGS
        </div>
        <div style={{ fontFamily: LONG_SERIF, fontSize: 52, color: LONG_TEXT, marginTop: 4 }}>
          Business Model &amp; Revenue Engines
        </div>
      </div>

      {/* 50% / 50% Split Donut Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 28, flex: 1 }}>
        {panels.map(({ co, color, palette, dimmed }) => (
          <div
            key={co.ticker}
            style={{
              background: DUEL_CARD,
              border: `1.5px solid ${dimmed ? DUEL_BORDER : mitAlpha(color, 0.55)}`,
              borderRadius: 22,
              padding: '24px 28px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              opacity: dimmed ? 0.35 : 1,
            }}
          >
            <div>
              {/* Card Header */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span
                    style={{
                      fontFamily: LONG_MONO,
                      fontWeight: 800,
                      fontSize: 16,
                      color: badgeTextColor(color),
                      background: color,
                      padding: '4px 11px',
                      borderRadius: 8,
                    }}
                  >
                    {co.ticker}
                  </span>
                  <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 700, fontSize: 24, color: LONG_TEXT }}>
                    {co.companyName}
                  </span>
                </div>
                <span
                  style={{
                    fontFamily: LONG_MONO,
                    fontSize: 13,
                    color,
                    border: `1px solid ${mitAlpha(color, 0.45)}`,
                    background: mitAlpha(color, 0.1),
                    padding: '4px 10px',
                    borderRadius: 999,
                  }}
                >
                  {co.businessModel.revenueModelTag.toUpperCase()}
                </span>
              </div>

              {/* Donut + Legend */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 24, marginTop: 8 }}>
                <SegmentDonut
                  segments={co.businessModel.segments}
                  palette={palette}
                  progress={donutAnim}
                  centerLabel={co.ticker}
                />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: 1 }}>
                  {co.businessModel.segments.slice(0, 5).map((seg, idx) => (
                    <div key={seg.name} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span
                            style={{
                              width: 10,
                              height: 10,
                              borderRadius: 3,
                              background: palette[idx % palette.length]!,
                              display: 'inline-block',
                            }}
                          />
                          <span style={{ fontFamily: LONG_SANS, fontWeight: 600, fontSize: 18, color: LONG_TEXT }}>
                            {seg.name}
                          </span>
                        </div>
                        <span style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 18, color }}>
                          {seg.sharePct.toFixed(1)}%
                        </span>
                      </div>
                      {(seg.growthPct != null || seg.operatingMarginPct != null) && (
                        <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED, paddingLeft: 18 }}>
                          {seg.growthPct != null ? `YoY ${fmtPct(seg.growthPct, 1, true)}` : ''}
                          {seg.growthPct != null && seg.operatingMarginPct != null ? ' · ' : ''}
                          {seg.operatingMarginPct != null ? `OpM ${fmtPct(seg.operatingMarginPct)}` : ''}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Synchron einblendender FILING INSIGHT-Footer */}
            <div
              style={{
                background: DUEL_CARD_ELEVATED,
                border: `1px solid ${mitAlpha(color, 0.45)}`,
                borderRadius: 16,
                padding: '16px 20px',
                marginTop: 18,
                opacity: showFooter ? footerSpring : 0,
                transform: `translateY(${showFooter ? (1 - footerSpring) * 14 : 14}px)`,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 12, letterSpacing: 1.5, color }}>
                  FILING INSIGHT · {co.businessModel.filingInsight.sourceLabel.toUpperCase()}
                </span>
                <span
                  style={{
                    fontFamily: LONG_MONO,
                    fontSize: 11,
                    color: co.businessModel.filingInsight.groundingStatus === 'verified' ? LONG_GRUEN : LONG_MUTED,
                  }}
                >
                  {co.businessModel.filingInsight.groundingStatus === 'verified' ? '✓ VERIFIED QUOTE' : 'KPI GROUNDED'}
                </span>
              </div>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 700, fontSize: 20, color: LONG_TEXT }}>
                {co.businessModel.filingInsight.headline}
              </div>
              <div style={{ fontFamily: LONG_SANS, fontSize: 15, color: LONG_MUTED, marginTop: 4, lineHeight: 1.35 }}>
                {co.businessModel.filingInsight.detail}
              </div>
            </div>
          </div>
        ))}
      </div>
    </AbsoluteFill>
  )
}
