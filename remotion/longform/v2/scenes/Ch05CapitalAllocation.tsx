/**
 * Kapitel 5: Kapitalallokation, Bilanz & Eigentümer (GEMINI.md).
 * - Share-Count-Flächendiagramm mit großem Callout-Badge (-X.X% / yr Grün oder +X.X% / yr Rot)
 * - Kompakte Balance-Sheet-Pill (Total Debt vs. Cash & Net Debt / EBITDA Ampel + Zinsdeckung)
 * - 2-Satz-Faktencheck zur Eigentümerstruktur (Institutionelle vs. Insider)
 */
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { SourceBadge } from '../components/PatternInterrupts'
import { SAFE_ZONE, SMOOTH_SPRING_CONFIG, antiDeadAirCameraTransform } from '../motion-safe'
import { activeBeatAt, fmtMoneyM, type TimedBeat } from '../timeline-v2'
import type { VideoPlan } from '../../../../lib/youtube/longform-v2/types'
import {
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_LINIE,
  LONG_MONO,
  LONG_MUTED,
  LONG_PANEL,
  LONG_ROT,
  LONG_SANS,
  LONG_SERIF,
  LONG_TEXT,
  mitAlpha,
} from '../../long-look'

export function Ch05CapitalAllocation({
  plan,
  beats,
  durationInFrames,
}: {
  plan: VideoPlan
  beats: TimedBeat[]
  durationInFrames: number
}) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const d = plan.data.chapter5
  const ccy = plan.data.currency
  const accent = plan.accentColor || '#E9B44C'
  const { beat } = activeBeatAt(beats, frame)

  const focusType =
    beat?.visualType ??
    (frame < durationInFrames * 0.45 ? 'share_count_area' : frame < durationInFrames * 0.8 ? 'balance_sheet_pill' : 'ownership_split')

  const grow = spring({ frame: frame + 2, fps, config: SMOOTH_SPRING_CONFIG })
  const drift = antiDeadAirCameraTransform(frame, beat?.localFrom ?? 0, beat?.localTo ?? durationInFrames)

  // Share Count Area Chart Koordinaten (linke große Karte)
  const pts = d.shareCountSeries
  const n = pts.length
  const sx0 = 150
  const sx1 = 1040
  const sy0 = 330
  const sy1 = 710
  const vals = pts.map((p) => p.sharesM)
  const sMax = Math.max(...vals, 10) * 1.08
  const sMin = Math.min(...vals, sMax) * 0.86
  const sx = (i: number) => sx0 + ((sx1 - sx0) * i) / Math.max(1, n - 1)
  const sy = (v: number) => sy1 - ((sy1 - sy0) * (v - sMin)) / Math.max(1, sMax - sMin)

  const shareLine = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${sx(i).toFixed(1)} ${sy(p.sharesM).toFixed(1)}`).join(' ')
  const shareArea = n >= 2 ? `${shareLine} L ${sx(n - 1).toFixed(1)} ${sy1} L ${sx(0).toFixed(1)} ${sy1} Z` : ''

  const shrinking = (d.shareCountCagrPct ?? 0) <= 0
  const shareColor = shrinking ? LONG_GRUEN : LONG_ROT
  const shareBadgeText =
    d.shareCountCagrPct != null ? `${d.shareCountCagrPct > 0 ? '+' : ''}${d.shareCountCagrPct.toFixed(1)}% / yr` : 'Flat'

  const ndColor = d.netDebtStatus === 'green' ? LONG_GRUEN : d.netDebtStatus === 'red' ? LONG_ROT : accent
  const ndLabel = d.netDebtUsdM <= 0 ? 'NET CASH' : d.netDebtStatus === 'green' ? 'FORTRESS' : d.netDebtStatus === 'red' ? 'HIGH LEVERAGE' : 'MODERATE'
  const instPct = Math.max(0, Math.min(100, d.ownership.institutionalPct ?? 0))
  const insiderPct = Math.max(0, Math.min(100 - instPct, d.ownership.insiderPct ?? 0))
  const publicPct = Math.max(0, 100 - instPct - insiderPct)

  const maxDebtCash = Math.max(d.totalDebtUsdM, d.cashUsdM, 1)
  const dimShares = focusType !== 'share_count_area'
  const dimBalance = focusType !== 'balance_sheet_pill'
  const dimOwner = focusType !== 'ownership_split'

  return (
    <AbsoluteFill style={{ padding: `${SAFE_ZONE.marginTop}px ${SAFE_ZONE.marginX}px ${SAFE_ZONE.captionReserveBottom + 24}px`, transform: drift }}>
      <div style={{ marginBottom: 28 }}>
        <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2.5, color: accent }}>
          CAPITAL ALLOCATION · BALANCE SHEET · OWNERSHIP
        </div>
        <div style={{ fontFamily: LONG_SERIF, fontSize: 58, color: LONG_TEXT, marginTop: 6 }}>
          Where the Free Cash Flow Goes
        </div>
      </div>

      {/* LINKS: Share-Count-Flächendiagramm + Großes Callout-Badge */}
      <div
        style={{
          position: 'absolute',
          left: 96,
          top: 225,
          width: 1000,
          height: 690,
          background: LONG_PANEL,
          border: `1.5px solid ${dimShares ? 'rgba(243,241,236,0.08)' : mitAlpha(shareColor, 0.55)}`,
          borderRadius: 24,
          padding: '28px 32px',
          opacity: dimShares ? 0.32 : 1,
          transition: 'opacity 0.25s',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2, color: LONG_MUTED }}>
              DILUTED SHARE COUNT (MILLIONS)
            </div>
            <div style={{ fontFamily: LONG_SANS, fontSize: 22, color: LONG_TEXT, marginTop: 6 }}>
              {shrinking ? 'Net Share Buybacks Shrinking Float' : 'Net Share Dilution Expanding Float'}
            </div>
          </div>

          {/* Großes Callout-Badge (-X.X% / yr in Grün oder +X.X% / yr in Rot) */}
          <div
            style={{
              padding: '14px 24px',
              borderRadius: 16,
              background: mitAlpha(shareColor, 0.16),
              border: `2px solid ${shareColor}`,
            }}
          >
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 42, color: shareColor, lineHeight: 1 }}>
              {shareBadgeText}
            </div>
          </div>
        </div>

        {/* Buybacks vs. SBC Fußleiste */}
        <div style={{ position: 'absolute', left: 32, right: 32, bottom: 26, display: 'flex', gap: 20 }}>
          <div style={{ flex: 1, background: 'rgba(243,241,236,0.04)', borderRadius: 14, padding: '14px 20px' }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>ANNUAL BUYBACKS</div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 28, color: LONG_GRUEN, marginTop: 4 }}>
              {fmtMoneyM(d.buybacksTtmUsdM, ccy)}
            </div>
          </div>
          <div style={{ flex: 1, background: 'rgba(243,241,236,0.04)', borderRadius: 14, padding: '14px 20px' }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>STOCK-BASED COMP (SBC)</div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 28, color: LONG_ROT, marginTop: 4 }}>
              {fmtMoneyM(d.sbcTtmUsdM, ccy)}
            </div>
          </div>
          <div style={{ flex: 1, background: 'rgba(243,241,236,0.04)', borderRadius: 14, padding: '14px 20px' }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>DIVIDENDS PAID</div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 28, color: accent, marginTop: 4 }}>
              {fmtMoneyM(d.dividendsPaidTtmUsdM, ccy)}
            </div>
          </div>
        </div>
      </div>

      {/* Share-Count SVG Overlay */}
      <svg width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none', opacity: dimShares ? 0.32 : 1 }}>
        <defs>
          <linearGradient id="shareAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={shareColor} stopOpacity="0.34" />
            <stop offset="100%" stopColor={shareColor} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <line x1={sx0} y1={sy1} x2={sx1} y2={sy1} stroke={LONG_LINIE} strokeWidth={1.5} />
        {shareArea && <path d={shareArea} fill="url(#shareAreaGrad)" opacity={grow} />}
        {shareLine && <path d={shareLine} fill="none" stroke={shareColor} strokeWidth={5} strokeLinejoin="round" opacity={grow} />}
        {pts.map((p, i) => (
          <g key={p.year}>
            <circle cx={sx(i)} cy={sy(p.sharesM)} r={6} fill={shareColor} stroke="#0C0C0E" strokeWidth={2.5} opacity={grow} />
            {(i === 0 || i === n - 1 || i % 2 === 0) && (
              <text x={sx(i)} y={sy1 + 28} textAnchor="middle" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={15}>
                {p.year}
              </text>
            )}
          </g>
        ))}
      </svg>

      {/* RECHTS OBEN: Kompakte Balance-Sheet-Pill (Total Debt vs. Cash & Net Debt / EBITDA Ampel) */}
      <div
        style={{
          position: 'absolute',
          right: 96,
          top: 225,
          width: 690,
          background: LONG_PANEL,
          border: `1.5px solid ${dimBalance ? 'rgba(243,241,236,0.08)' : mitAlpha(ndColor, 0.6)}`,
          borderRadius: 24,
          padding: '28px 32px',
          opacity: dimBalance ? 0.32 : 1,
          transition: 'opacity 0.25s',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22 }}>
          <span style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2, color: LONG_MUTED }}>BALANCE SHEET HEALTH</span>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 14px',
              borderRadius: 999,
              background: mitAlpha(ndColor, 0.16),
              border: `1px solid ${ndColor}`,
              fontFamily: LONG_MONO,
              fontWeight: 700,
              fontSize: 14,
              color: ndColor,
            }}
          >
            <span style={{ width: 10, height: 10, borderRadius: 5, background: ndColor }} />
            {ndLabel}
          </span>
        </div>

        {/* Debt vs Cash Bars */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 16, marginBottom: 6 }}>
              <span style={{ color: LONG_MUTED }}>TOTAL DEBT</span>
              <span style={{ color: LONG_ROT, fontWeight: 700 }}>{fmtMoneyM(d.totalDebtUsdM, ccy)}</span>
            </div>
            <div style={{ height: 22, borderRadius: 11, background: 'rgba(243,241,236,0.06)', overflow: 'hidden' }}>
              <div style={{ width: `${(d.totalDebtUsdM / maxDebtCash) * 100 * grow}%`, height: '100%', background: LONG_ROT, borderRadius: 11 }} />
            </div>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 16, marginBottom: 6 }}>
              <span style={{ color: LONG_MUTED }}>CASH & SHORT-TERM INV.</span>
              <span style={{ color: LONG_GRUEN, fontWeight: 700 }}>{fmtMoneyM(d.cashUsdM, ccy)}</span>
            </div>
            <div style={{ height: 22, borderRadius: 11, background: 'rgba(243,241,236,0.06)', overflow: 'hidden' }}>
              <div style={{ width: `${(d.cashUsdM / maxDebtCash) * 100 * grow}%`, height: '100%', background: LONG_GRUEN, borderRadius: 11 }} />
            </div>
          </div>
        </div>

        {/* Net Debt / EBITDA & Zinsdeckung */}
        <div style={{ display: 'flex', gap: 18, marginTop: 26 }}>
          <div style={{ flex: 1, background: 'rgba(243,241,236,0.04)', borderRadius: 14, padding: '16px 20px' }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>NET DEBT / EBITDA</div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 36, color: ndColor, marginTop: 4 }}>
              {d.netDebtToEbitda != null ? `${d.netDebtToEbitda.toFixed(1)}x` : '—'}
            </div>
          </div>
          <div style={{ flex: 1, background: 'rgba(243,241,236,0.04)', borderRadius: 14, padding: '16px 20px' }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>INTEREST COVERAGE</div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 36, color: LONG_TEXT, marginTop: 4 }}>
              {d.interestCoverage != null ? `${d.interestCoverage.toFixed(1)}x` : '—'}
            </div>
          </div>
        </div>
      </div>

      {/* RECHTS UNTEN: Skin-in-the-Game Eigentümer-Struktur (Donut / Progress-Bar) */}
      <div
        style={{
          position: 'absolute',
          right: 96,
          top: 612,
          width: 690,
          height: 304,
          background: LONG_PANEL,
          border: `1.5px solid ${dimOwner ? 'rgba(243,241,236,0.08)' : mitAlpha(accent, 0.55)}`,
          borderRadius: 24,
          padding: '24px 32px',
          opacity: dimOwner ? 0.32 : 1,
          transition: 'opacity 0.25s',
        }}
      >
        <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2, color: LONG_MUTED, marginBottom: 14 }}>
          SKIN IN THE GAME · OWNERSHIP SPLIT
        </div>

        {/* Horizontale Stacked Progress-Bar */}
        <div style={{ display: 'flex', height: 26, borderRadius: 13, overflow: 'hidden', background: 'rgba(243,241,236,0.06)', marginBottom: 18 }}>
          <div style={{ width: `${instPct * grow}%`, height: '100%', background: '#7FB3FF' }} />
          <div style={{ width: `${insiderPct * grow}%`, height: '100%', background: accent }} />
          <div style={{ width: `${publicPct * grow}%`, height: '100%', background: 'rgba(243,241,236,0.18)' }} />
        </div>

        <div style={{ display: 'flex', gap: 16, marginBottom: 18 }}>
          <div style={{ flex: 1, background: 'rgba(243,241,236,0.04)', borderRadius: 14, padding: '12px 18px' }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: '#7FB3FF' }}>INSTITUTIONAL</div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 34, color: '#7FB3FF', marginTop: 2 }}>
              {d.ownership.institutionalPct != null ? `${d.ownership.institutionalPct.toFixed(1)}%` : '—'}
            </div>
          </div>
          <div style={{ flex: 1, background: 'rgba(243,241,236,0.04)', borderRadius: 14, padding: '12px 18px' }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: accent }}>INSIDERS</div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 34, color: accent, marginTop: 2 }}>
              {d.ownership.insiderPct != null ? `${d.ownership.insiderPct.toFixed(1)}%` : '—'}
            </div>
          </div>
          <div style={{ flex: 1, background: 'rgba(243,241,236,0.04)', borderRadius: 14, padding: '12px 18px' }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>PUBLIC FLOAT</div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 34, color: LONG_TEXT, marginTop: 2 }}>
              {d.ownership.institutionalPct != null ? `${publicPct.toFixed(1)}%` : '—'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {d.ownership.topInstitutions.slice(0, 3).map((h) => (
            <div key={h.name} style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_SANS, fontSize: 18, color: LONG_TEXT }}>
              <span style={{ color: LONG_MUTED }}>{h.name}</span>
              <span style={{ fontFamily: LONG_MONO, fontWeight: 700 }}>{h.pct != null ? `${h.pct.toFixed(1)}%` : ''}</span>
            </div>
          ))}
        </div>
      </div>
      {frame > Math.round(14 * fps) && (
        <div
          style={{
            position: 'absolute',
            right: SAFE_ZONE.marginX,
            bottom: SAFE_ZONE.captionReserveBottom + 10,
            padding: '6px 14px',
            borderRadius: 999,
            background: 'rgba(18,20,26,0.92)',
            border: `1px solid ${mitAlpha(shareColor, 0.5)}`,
            fontFamily: LONG_MONO,
            fontWeight: 700,
            fontSize: 13,
            color: shareColor,
          }}
        >
          FLOAT Δ {shareBadgeText}{d.netDebtToEbitda != null ? ` · ND/EBITDA ${d.netDebtToEbitda.toFixed(1)}x` : ''}
        </div>
      )}
      <SourceBadge source={beat?.source ?? beat?.sourceLabel ?? plan.deepResearch?.capitalAllocationProof?.source ?? 'SEC 10-K & Proxy Filing'} accent={accent} />
    </AbsoluteFill>
  )
}
