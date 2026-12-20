/**
 * Modulare Remotion Musterunterbrechungen & Quellen-Transparenz (Anti-"Schema F").
 * - SourceBadge: dezenter Quellenhinweis unten links (Safe Zone unten rechts bleibt komplett frei).
 * - QuoteCard: nur bei verifiziertem wörtlichen Zitat inkl. Quelle.
 * - BearVsBullSplit: Vollbild-Kontrast ohne Chart (Stärkste Verteidigung vs. Größter Angriffspunkt).
 * - MetricSpotlight: ruhige, isolierte 5–8s Vollbild-Hervorhebung einer entscheidenden Kennzahl.
 * - ThesisBreakerCard: autoritative Abschlusskarte mit 1–2 messbaren "What breaks the thesis"-Kriterien.
 */
import { AbsoluteFill, interpolate, spring } from 'remotion'
import {
  SAFE_ZONE,
  SMOOTH_SPRING_CONFIG,
  antiDeadAirCameraTransform,
  berechneQuoteFontSize,
  berechneSpotlightValueFontSize,
  formatiereSpotlightLabel,
  kuerzeQuoteText,
} from '../motion-safe'
import {
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_MONO,
  LONG_MUTED,
  LONG_PANEL,
  LONG_ROT,
  LONG_SANS,
  LONG_SERIF,
  LONG_TEXT,
  mitAlpha,
} from '../../long-look'

export function SourceBadge({
  source,
  accent = '#E9B44C',
  bottom = SAFE_ZONE.sourceBadgeBottom,
  left = SAFE_ZONE.marginX,
}: {
  source?: string | null
  accent?: string
  bottom?: number
  left?: number
}) {
  const clean = source?.trim()
  if (!clean) return null
  const text = /^source:/i.test(clean) ? clean : `Source: ${clean}`
  return (
    <div
      style={{
        position: 'absolute',
        left,
        bottom,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        padding: '6px 14px',
        borderRadius: 999,
        background: 'rgba(12, 12, 14, 0.82)',
        border: `1px solid ${mitAlpha(accent, 0.28)}`,
        fontFamily: LONG_MONO,
        fontSize: 13,
        letterSpacing: 1.1,
        color: 'rgba(243, 241, 236, 0.68)',
        pointerEvents: 'none',
        zIndex: 20,
      }}
    >
      <span style={{ width: 6, height: 6, borderRadius: 3, background: accent, opacity: 0.85 }} />
      <span>{text}</span>
    </div>
  )
}

export function QuoteCard({
  quote,
  speaker,
  source,
  accent = '#E9B44C',
  frame,
  fps,
  durationInFrames = 180,
}: {
  quote: string
  speaker?: string | null
  source: string
  accent?: string
  frame: number
  fps: number
  durationInFrames?: number
}) {
  const anim = spring({ frame: Math.max(0, frame), fps, config: SMOOTH_SPRING_CONFIG })
  const yShift = interpolate(anim, [0, 1], [18, 0])
  const clampedQuote = kuerzeQuoteText(quote, 22)
  const quoteFontSize = berechneQuoteFontSize(clampedQuote)
  const drift = antiDeadAirCameraTransform(frame, 0, Math.max(90, durationInFrames))

  return (
    <AbsoluteFill
      style={{
        padding: `${SAFE_ZONE.marginTop}px ${SAFE_ZONE.marginX}px ${SAFE_ZONE.captionReserveBottom}px`,
        justifyContent: 'center',
        alignItems: 'center',
        background: `radial-gradient(circle at 50% 42%, ${mitAlpha(accent, 0.08)} 0%, rgba(12,12,14,0) 64%)`,
      }}
    >
      <div
        style={{
          maxWidth: 1380,
          width: '100%',
          background: LONG_PANEL,
          border: `1.5px solid ${mitAlpha(accent, 0.45)}`,
          borderRadius: 28,
          padding: '60px 72px',
          boxShadow: '0 28px 90px rgba(0, 0, 0, 0.55)',
          opacity: anim,
          transform: `translateY(${yShift}px) ${drift}`,
          overflow: 'hidden',
        }}
      >
        <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.8, color: accent, marginBottom: 22 }}>
          VERIFIED FILING / CALL EXCERPT
        </div>
        <div style={{ fontFamily: LONG_SERIF, fontSize: 108, lineHeight: 0.55, color: mitAlpha(accent, 0.55), marginBottom: 18 }}>
          “
        </div>
        <div style={{ fontFamily: LONG_SERIF, fontSize: quoteFontSize, lineHeight: 1.26, color: LONG_TEXT, fontWeight: 500 }}>
          {clampedQuote}
        </div>
        <div
          style={{
            marginTop: 42,
            paddingTop: 22,
            borderTop: '1px solid rgba(243,241,236,0.1)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 22, color: LONG_TEXT }}>
            {speaker?.trim() || 'Primary Disclosure'}
          </span>
          <span style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 1.5, color: accent }}>
            {source}
          </span>
        </div>
      </div>
      <SourceBadge source={source} accent={accent} />
    </AbsoluteFill>
  )
}

export function BearVsBullSplit({
  eyebrow = 'MOAT STRESS TEST · NO-CHART VIEW',
  title = 'Strongest Defense vs. Biggest Attack Point',
  bullLabel = 'STRONGEST DEFENSE',
  bullTitle,
  bullDetail,
  bearLabel = 'BIGGEST ATTACK POINT',
  bearTitle,
  bearDetail,
  source,
  accent = '#E9B44C',
  frame,
  fps,
}: {
  eyebrow?: string
  title?: string
  bullLabel?: string
  bullTitle: string
  bullDetail: string
  bearLabel?: string
  bearTitle: string
  bearDetail: string
  source?: string | null
  accent?: string
  frame: number
  fps: number
}) {
  const leftAnim = spring({ frame: Math.max(0, frame), fps, config: SMOOTH_SPRING_CONFIG })
  const rightAnim = spring({ frame: Math.max(0, frame - 8), fps, config: SMOOTH_SPRING_CONFIG })

  return (
    <AbsoluteFill style={{ padding: `${SAFE_ZONE.marginTop}px ${SAFE_ZONE.marginX}px ${SAFE_ZONE.captionReserveBottom + 36}px`, justifyContent: 'space-between' }}>
      <div>
        <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2.5, color: accent }}>{eyebrow}</div>
        <div style={{ fontFamily: LONG_SERIF, fontSize: 60, color: LONG_TEXT, marginTop: 6 }}>{title}</div>
      </div>

      <div style={{ display: 'flex', gap: 40, flex: 1, marginTop: 42, marginBottom: 24, alignItems: 'stretch' }}>
        {/* LINKS: Stärkster Burggraben / Verteidigung */}
        <div
          style={{
            flex: 1,
            background: `linear-gradient(160deg, ${mitAlpha(LONG_GRUEN, 0.10)} 0%, rgba(18,18,22,0.96) 62%)`,
            border: `2px solid ${mitAlpha(LONG_GRUEN, 0.55)}`,
            borderRadius: 28,
            padding: '48px 46px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            opacity: leftAnim,
            transform: `translateX(${interpolate(leftAnim, [0, 1], [-18, 0])}px)`,
          }}
        >
          <div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 16, fontWeight: 700, letterSpacing: 2.4, color: LONG_GRUEN }}>
              ✓ {bullLabel}
            </div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 44, color: LONG_TEXT, marginTop: 22, lineHeight: 1.12 }}>
              {bullTitle}
            </div>
            <div style={{ fontFamily: LONG_SANS, fontSize: 28, color: 'rgba(243,241,236,0.84)', marginTop: 24, lineHeight: 1.42 }}>
              {bullDetail}
            </div>
          </div>
          <div style={{ height: 5, width: 120, borderRadius: 3, background: LONG_GRUEN, opacity: 0.7 }} />
        </div>

        {/* RECHTS: Größter Angriffspunkt / Steelman Bear */}
        <div
          style={{
            flex: 1,
            background: `linear-gradient(160deg, ${mitAlpha(LONG_ROT, 0.11)} 0%, rgba(18,18,22,0.96) 62%)`,
            border: `2px solid ${mitAlpha(LONG_ROT, 0.58)}`,
            borderRadius: 28,
            padding: '48px 46px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            opacity: rightAnim,
            transform: `translateX(${interpolate(rightAnim, [0, 1], [18, 0])}px)`,
          }}
        >
          <div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 16, fontWeight: 700, letterSpacing: 2.4, color: LONG_ROT }}>
              ▲ {bearLabel}
            </div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 44, color: LONG_TEXT, marginTop: 22, lineHeight: 1.12 }}>
              {bearTitle}
            </div>
            <div style={{ fontFamily: LONG_SANS, fontSize: 28, color: 'rgba(243,241,236,0.84)', marginTop: 24, lineHeight: 1.42 }}>
              {bearDetail}
            </div>
          </div>
          <div style={{ height: 5, width: 120, borderRadius: 3, background: LONG_ROT, opacity: 0.7 }} />
        </div>
      </div>

      <SourceBadge source={source} accent={accent} />
    </AbsoluteFill>
  )
}

export function MetricSpotlight({
  label,
  primaryValue,
  secondaryLabel,
  secondaryValue,
  caption,
  source,
  accent = '#E9B44C',
  tone = 'accent',
  eyebrow = 'KEY METRIC SPOTLIGHT',
  frame,
  fps,
  durationInFrames = 180,
}: {
  label: string
  primaryValue: string
  secondaryLabel?: string | null
  secondaryValue?: string | null
  caption: string
  source?: string | null
  accent?: string
  tone?: 'accent' | 'green' | 'red'
  eyebrow?: string
  frame: number
  fps: number
  durationInFrames?: number
}) {
  const anim = spring({ frame: Math.max(0, frame), fps, config: SMOOTH_SPRING_CONFIG })
  const color = tone === 'green' ? LONG_GRUEN : tone === 'red' ? LONG_ROT : accent
  const scale = interpolate(anim, [0, 1], [0.96, 1])
  const safeLabel = formatiereSpotlightLabel(label, 5)
  const valFontSize = berechneSpotlightValueFontSize(primaryValue)
  const drift = antiDeadAirCameraTransform(frame, 0, Math.max(90, durationInFrames))

  return (
    <AbsoluteFill
      style={{
        padding: `${SAFE_ZONE.marginTop}px ${SAFE_ZONE.marginX}px ${SAFE_ZONE.captionReserveBottom + 24}px`,
        justifyContent: 'center',
        alignItems: 'center',
        background: `radial-gradient(circle at 50% 48%, ${mitAlpha(color, 0.14)} 0%, rgba(12,12,14,0) 62%)`,
      }}
    >
      <div
        style={{
          maxWidth: 1320,
          width: '100%',
          textAlign: 'center',
          opacity: anim,
          transform: `scale(${scale}) ${drift}`,
        }}
      >
        <div
          style={{
            display: 'inline-block',
            padding: '8px 20px',
            borderRadius: 999,
            background: mitAlpha(color, 0.12),
            border: `1px solid ${mitAlpha(color, 0.45)}`,
            fontFamily: LONG_MONO,
            fontSize: 15,
            letterSpacing: 2.6,
            color,
            marginBottom: 24,
          }}
        >
          {eyebrow}
        </div>
        <div style={{ fontFamily: LONG_MONO, fontSize: 22, letterSpacing: 2.5, color: LONG_MUTED }}>
          {safeLabel.toUpperCase()}
        </div>
        <div
          style={{
            fontFamily: LONG_DISPLAY,
            fontWeight: 900,
            fontSize: valFontSize,
            lineHeight: 1.04,
            letterSpacing: -2.5,
            color,
            marginTop: 12,
            textShadow: `0 18px 60px ${mitAlpha(color, 0.25)}`,
          }}
        >
          {primaryValue}
        </div>

        {secondaryValue && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 16,
              marginTop: 28,
              padding: '14px 28px',
              borderRadius: 16,
              background: LONG_PANEL,
              border: '1px solid rgba(243,241,236,0.12)',
            }}
          >
            {secondaryLabel && (
              <span style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 1.8, color: LONG_MUTED }}>
                {secondaryLabel.toUpperCase()}
              </span>
            )}
            <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 28, color: LONG_TEXT }}>
              {secondaryValue}
            </span>
          </div>
        )}

        <div
          style={{
            fontFamily: LONG_SERIF,
            fontSize: 36,
            lineHeight: 1.3,
            color: 'rgba(243,241,236,0.88)',
            maxWidth: 980,
            margin: '38px auto 0',
          }}
        >
          {caption}
        </div>
      </div>
      <SourceBadge source={source} accent={color} />
    </AbsoluteFill>
  )
}

export function ThesisBreakerCard({
  companyName,
  verdict,
  verdictColor,
  targetZoneText,
  breakers,
  source,
  accent = '#E9B44C',
  frame,
  fps,
}: {
  companyName: string
  verdict: string
  verdictColor: string
  targetZoneText: string
  breakers: string[]
  source?: string | null
  accent?: string
  frame: number
  fps: number
}) {
  const anim = spring({ frame: Math.max(0, frame), fps, config: SMOOTH_SPRING_CONFIG })
  const items = breakers.filter((b) => b.trim()).slice(0, 2)

  return (
    <AbsoluteFill style={{ padding: `${SAFE_ZONE.marginTop}px ${SAFE_ZONE.marginX}px ${SAFE_ZONE.captionReserveBottom + 36}px`, justifyContent: 'space-between' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2.5, color: LONG_ROT }}>
            DISCIPLINED EXIT CRITERIA · {companyName.toUpperCase()}
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 60, color: LONG_TEXT, marginTop: 6 }}>
            What Breaks the Thesis
          </div>
        </div>
        <div
          style={{
            padding: '16px 30px',
            borderRadius: 18,
            background: mitAlpha(verdictColor, 0.16),
            border: `2px solid ${verdictColor}`,
          }}
        >
          <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 2, color: LONG_MUTED }}>VERDICT</div>
          <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 32, color: verdictColor }}>{verdict}</div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 28, marginTop: 34, marginBottom: 20, flex: 1, justifyContent: 'center' }}>
        {items.map((item, idx) => {
          const cardAnim = spring({ frame: Math.max(0, frame - idx * 8), fps, config: { damping: 20, mass: 0.85 } })
          return (
            <div
              key={`${idx}-${item.slice(0, 18)}`}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 32,
                background: LONG_PANEL,
                border: `1.5px solid ${mitAlpha(LONG_ROT, 0.45)}`,
                borderRadius: 24,
                padding: '38px 42px',
                opacity: cardAnim,
                transform: `translateY(${interpolate(cardAnim, [0, 1], [16, 0])}px)`,
              }}
            >
              <div
                style={{
                  width: 72,
                  height: 72,
                  borderRadius: 18,
                  background: mitAlpha(LONG_ROT, 0.15),
                  border: `1.5px solid ${LONG_ROT}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontFamily: LONG_DISPLAY,
                  fontWeight: 900,
                  fontSize: 32,
                  color: LONG_ROT,
                  flexShrink: 0,
                }}
              >
                0{idx + 1}
              </div>
              <div style={{ fontFamily: LONG_SANS, fontSize: 30, lineHeight: 1.35, color: LONG_TEXT, fontWeight: 600 }}>
                {item}
              </div>
            </div>
          )
        })}
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '18px 28px',
          borderRadius: 16,
          background: 'rgba(243,241,236,0.04)',
          border: `1px solid ${mitAlpha(accent, 0.3)}`,
          opacity: anim,
        }}
      >
        <span style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2, color: LONG_MUTED }}>
          TARGET ACCUMULATION ZONE
        </span>
        <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 30, color: LONG_GRUEN }}>
          {targetZoneText}
        </span>
      </div>

      <SourceBadge source={source} accent={accent} />
    </AbsoluteFill>
  )
}
