/**
 * Zentrierter Dark-Terminal Endcard- & Disclosure-Screen nach Kapitel 7 im #0A0A0C Design-System.
 * - Sauberes DailyMoat-Branding + Subscribe-Pill oben
 * - Zwei 16:9 YouTube-Endcard-Rahmen in der Mitte
 * - Dezente, zentrierte Portfolio-Disclosure- & Disclaimer-Leiste unten
 */
import { AbsoluteFill, useCurrentFrame } from 'remotion'
import { resolvePortfolioDisclosureLine } from '../../../lib/youtube/duel/duel-scene-sync'
import { ein } from '../../longform/long-bausteine'
import {
  DUEL_BG,
  DUEL_BORDER,
  DUEL_BORDER_STRONG,
  DUEL_CARD,
  DUEL_CARD_ELEVATED,
  DUEL_COLOR_A,
  DUEL_COLOR_B,
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_MONO,
  LONG_MUTED,
  LONG_SANS,
  LONG_SERIF,
  LONG_TEXT,
  mitAlpha,
} from '../duel-look'
import { DuelBrandLogo } from './DuelBrandLogo'

export function DuelDisclaimerOutro({
  tickerA,
  tickerB,
  companyNameA,
  companyNameB,
  colorA = DUEL_COLOR_A,
  colorB = DUEL_COLOR_B,
  ownedA,
  ownedB,
  kanalName,
  ch07ScriptText,
}: {
  tickerA: string
  tickerB: string
  companyNameA?: string
  companyNameB?: string
  colorA?: string
  colorB?: string
  ownedA: boolean | null
  ownedB: boolean | null
  kanalName: string
  ch07ScriptText?: string
}) {
  const frame = useCurrentFrame()
  const topOpacity = ein(frame, 0, 10)
  const cardsOpacity = ein(frame, 4, 12)
  const footOpacity = ein(frame, 8, 12)

  const channelLabel = kanalName || 'DailyMoat'
  const disclosureLine = resolvePortfolioDisclosureLine({
    tickerA,
    tickerB,
    ownedA,
    ownedB,
    ch07ScriptText,
  })

  return (
    <AbsoluteFill
      style={{
        background: DUEL_BG,
        padding: '74px 110px 48px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}
    >
      {/* Dezenter zweifarbiger Ambient-Glow */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse 46% 42% at 28% 36%, ${mitAlpha(colorA, 0.08)} 0%, rgba(10,10,12,0) 70%), radial-gradient(ellipse 46% 42% at 72% 36%, ${mitAlpha(colorB, 0.08)} 0%, rgba(10,10,12,0) 70%)`,
          pointerEvents: 'none',
        }}
      />

      {/* Oben: Zentriertes Duell- & Kanal-Branding + Subscribe-Button */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 14,
          opacity: topOpacity,
          zIndex: 1,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 18,
            background: DUEL_CARD,
            border: `1px solid ${DUEL_BORDER_STRONG}`,
            borderRadius: 999,
            padding: '10px 26px',
          }}
        >
          <DuelBrandLogo ticker={tickerA} companyName={companyNameA} color={colorA} size={22} idSuffix="outro-a" />
          <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 15, color: colorA }}>
            {tickerA}
          </span>
          <span style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>VS</span>
          <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 15, color: colorB }}>
            {tickerB}
          </span>
          <DuelBrandLogo ticker={tickerB} companyName={companyNameB} color={colorB} size={22} idSuffix="outro-b" />
          <span style={{ width: 1, height: 18, background: DUEL_BORDER }} />
          <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 14, letterSpacing: 1.5, color: LONG_TEXT }}>
            {channelLabel}
          </span>
          <span
            style={{
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 12,
              letterSpacing: 1.4,
              color: LONG_GRUEN,
              background: mitAlpha(LONG_GRUEN, 0.14),
              border: `1px solid ${mitAlpha(LONG_GRUEN, 0.45)}`,
              borderRadius: 999,
              padding: '4px 12px',
            }}
          >
            ● SUBSCRIBE
          </span>
        </div>

        <div style={{ fontFamily: LONG_SERIF, fontSize: 40, color: LONG_TEXT, textAlign: 'center' }}>
          Thanks for Watching · Continue the Deep Dive
        </div>
      </div>

      {/* Mitte: Zwei elegante 16:9 YouTube Endcard-Platzhalter */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 38,
          width: '100%',
          maxWidth: 1080,
          opacity: cardsOpacity,
          zIndex: 1,
        }}
      >
        {[
          { tag: 'NEXT DEEP DIVE', sub: 'Full 14-Minute Fundamental Breakdown', accent: colorA },
          { tag: 'MORE STOCK DUELS', sub: 'Head-to-Head Compounders & Moats', accent: colorB },
        ].map((slot) => (
          <div
            key={slot.tag}
            style={{
              aspectRatio: '16 / 9',
              background: DUEL_CARD_ELEVATED,
              border: `1.5px solid ${mitAlpha(slot.accent, 0.38)}`,
              borderRadius: 20,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 12,
              boxShadow: `0 18px 46px rgba(0, 0, 0, 0.45)`,
            }}
          >
            <div
              style={{
                width: 54,
                height: 54,
                borderRadius: 999,
                background: mitAlpha(slot.accent, 0.14),
                border: `1.5px solid ${mitAlpha(slot.accent, 0.55)}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <svg width={20} height={20} viewBox="0 0 24 24">
                <polygon points="7,4 20,12 7,20" fill={slot.accent} />
              </svg>
            </div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 18, letterSpacing: 2, color: LONG_TEXT }}>
              {slot.tag}
            </div>
            <div style={{ fontFamily: LONG_SANS, fontSize: 14, color: LONG_MUTED }}>
              {slot.sub}
            </div>
          </div>
        ))}
      </div>

      {/* Unten: Kompakter, zentrierter Dark-Terminal Disclaimer & Portfolio Disclosure */}
      <div
        style={{
          width: '100%',
          maxWidth: 1180,
          background: DUEL_CARD,
          border: `1px solid ${DUEL_BORDER_STRONG}`,
          borderRadius: 16,
          padding: '16px 28px',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 6,
          opacity: footOpacity,
          zIndex: 1,
        }}
      >
        <div style={{ fontFamily: LONG_MONO, fontSize: 11, fontWeight: 800, letterSpacing: 2, color: LONG_GRUEN }}>
          PORTFOLIO DISCLOSURE &amp; DISCLAIMER · NOT FINANCIAL ADVICE
        </div>
        <div style={{ fontFamily: LONG_SANS, fontSize: 16, color: LONG_TEXT, lineHeight: 1.4 }}>
          {disclosureLine}
        </div>
      </div>
    </AbsoluteFill>
  )
}
