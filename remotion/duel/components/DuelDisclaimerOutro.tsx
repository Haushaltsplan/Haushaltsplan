/**
 * Zentrierter Dark-Terminal End- & Disclosure-Screen nach Kapitel 7 im #0A0A0C Design-System.
 * - Zentriertes DailyMoat-Branding + Subscribe-Pill & großes "Thanks for Watching"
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
  DUEL_COLOR_A,
  DUEL_COLOR_B,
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
  const heroOpacity = ein(frame, 0, 10)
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
        padding: '84px 110px 52px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}
    >
      {/* Dezenter zweifarbiger Ambient-Glow */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse 46% 42% at 28% 42%, ${mitAlpha(colorA, 0.08)} 0%, rgba(10,10,12,0) 70%), radial-gradient(ellipse 46% 42% at 72% 42%, ${mitAlpha(colorB, 0.08)} 0%, rgba(10,10,12,0) 70%)`,
          pointerEvents: 'none',
        }}
      />

      {/* Spacer oben für saubere vertikale Zentrierung des Hero-Blocks */}
      <div style={{ height: 18 }} />

      {/* Mitte: Zentriertes Duell- & Kanal-Branding + großes "Thanks for Watching" */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 24,
          opacity: heroOpacity,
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
            padding: '11px 28px',
          }}
        >
          <DuelBrandLogo ticker={tickerA} companyName={companyNameA} color={colorA} size={24} idSuffix="outro-a" />
          <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 16, color: colorA }}>
            {tickerA}
          </span>
          <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>VS</span>
          <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 16, color: colorB }}>
            {tickerB}
          </span>
          <DuelBrandLogo ticker={tickerB} companyName={companyNameB} color={colorB} size={24} idSuffix="outro-b" />
          <span style={{ width: 1, height: 18, background: DUEL_BORDER }} />
          <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 15, letterSpacing: 1.5, color: LONG_TEXT }}>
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

        <div
          style={{
            fontFamily: LONG_SERIF,
            fontSize: 82,
            lineHeight: 1.12,
            color: LONG_TEXT,
            textAlign: 'center',
            letterSpacing: -0.5,
          }}
        >
          Thanks for Watching
        </div>

        <div
          style={{
            fontFamily: LONG_MONO,
            fontSize: 22,
            letterSpacing: 2.2,
            color: LONG_MUTED,
            textAlign: 'center',
          }}
        >
          Continue the Deep Dive
        </div>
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
