/**
 * Dynamisches, kontraststarkes Firmenlogo für Quarterly Earnings:
 * 1. Rendert primär `plan.logoUrl` (kein Frame-0-404 auf leeres `assets/logos/*.svg`!).
 * 2. Fällt auf `youtube-logos/{TICKER}.png` zurück.
 * 3. Fällt auf hochauflösende Inline-Marken-SVGs (`DuelBrandLogo` für MA/V/MSFT/GOOGL)
 *    oder ein edles, kontrastgeprüftes Ticker-Emblem zurück.
 * Varianten:
 *  - `badge`: Kontraststarke frosted Logo-Platte für Header & Statusleisten.
 *  - `hero`: Großes Marken-Emblem mit Halo & Doppelrahmen (Ch1 Hook, Bumper, Outro).
 *  - `watermark`: Ultrafeines Hintergrund-Markenwasserzeichen in freien Karten-Ecken.
 */
import { useState } from 'react'
import { staticFile } from 'remotion'
import { badgeTextColor } from '../../../lib/youtube/duel/duel-colors'
import { bereinigeFirmenname } from '../../../lib/youtube/longform/longform-sync'
import { DuelBrandLogo } from '../../duel/components/DuelBrandLogo'
import { LONG_MONO, mitAlpha } from '../earnings-look'

const KNOWN_INLINE_BRAND_TICKERS = new Set(['MA', 'V', 'MSFT', 'GOOGL', 'GOOG'])

function resolvePlanLogoSrc(logoUrl: string | null | undefined): string | null {
  if (!logoUrl?.trim()) return null
  const trimmed = logoUrl.trim()
  if (/^(https?:|blob:|data:)/i.test(trimmed)) return trimmed
  return staticFile(trimmed.replace(/^\/+/, ''))
}

function hasKnownInlineBrand(ticker: string, companyName?: string): boolean {
  const t = (ticker || '').trim().toUpperCase()
  const low = (companyName || '').toLowerCase()
  if (KNOWN_INLINE_BRAND_TICKERS.has(t)) return true
  return (
    low.includes('mastercard') ||
    low.includes('microsoft') ||
    low.includes('alphabet') ||
    low.includes('google')
  )
}

export type EarningsLogoVariant = 'badge' | 'hero' | 'watermark'

export function EarningsCompanyLogo({
  ticker,
  companyName,
  logoUrl,
  color,
  size = 34,
  variant = 'badge',
}: {
  ticker: string
  companyName?: string
  logoUrl?: string | null
  color: string
  size?: number
  variant?: EarningsLogoVariant
}) {
  const cleanTicker = (ticker || 'TICK').trim().toUpperCase().replace(/[^A-Z0-9.-]/g, '') || 'TICK'
  const altText = bereinigeFirmenname(companyName || cleanTicker)
  const planLogoSrc = resolvePlanLogoSrc(logoUrl)
  const fallbackPngSrc = staticFile(`youtube-logos/${cleanTicker}.png`)
  const inlineBrand = hasKnownInlineBrand(cleanTicker, companyName)

  type Stage = 'planLogo' | 'publicPng' | 'inlineSvg' | 'monogram'
  const initialStage: Stage = planLogoSrc ? 'planLogo' : inlineBrand ? 'inlineSvg' : 'publicPng'

  const [stage, setStage] = useState<Stage>(initialStage)
  const currentKey = `${cleanTicker}|${logoUrl ?? ''}`
  const [trackedKey, setTrackedKey] = useState(currentKey)
  if (trackedKey !== currentKey) {
    setTrackedKey(currentKey)
    setStage(initialStage)
  }

  const advanceOnError = () => {
    if (stage === 'planLogo') {
      if (inlineBrand) {
        setStage('inlineSvg')
      } else if (fallbackPngSrc !== planLogoSrc) {
        setStage('publicPng')
      } else {
        setStage('monogram')
      }
    } else if (stage === 'publicPng') {
      setStage(inlineBrand ? 'inlineSvg' : 'monogram')
    } else {
      setStage('monogram')
    }
  }

  const isHero = variant === 'hero'
  const isWatermark = variant === 'watermark'
  const pad = isHero ? 8 : isWatermark ? 0 : 4
  const radius = isHero ? 16 : isWatermark ? 24 : 10

  const containerStyle: React.CSSProperties = isWatermark
    ? {
        width: size,
        height: size,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: 0.055,
        filter: 'grayscale(25%)',
        pointerEvents: 'none',
        flexShrink: 0,
      }
    : isHero
      ? {
          height: size,
          minWidth: size,
          padding: pad,
          borderRadius: radius,
          background: stage === 'inlineSvg' || stage === 'monogram' ? mitAlpha(color, 0.14) : 'rgba(255,255,255,0.96)',
          border: `1.5px solid ${mitAlpha(color, 0.65)}`,
          boxShadow: `0 0 0 4px ${mitAlpha(color, 0.12)}, 0 12px 32px rgba(0,0,0,0.48)`,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          overflow: 'hidden',
        }
      : {
          height: size,
          minWidth: size,
          padding: pad,
          borderRadius: radius,
          background: stage === 'inlineSvg' || stage === 'monogram' ? mitAlpha(color, 0.16) : 'rgba(255,255,255,0.95)',
          border: `1px solid ${mitAlpha(color, 0.45)}`,
          boxShadow: '0 4px 14px rgba(0,0,0,0.34)',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          overflow: 'hidden',
        }

  const innerImgSize = Math.max(12, size - pad * 2)

  if (stage === 'planLogo' && planLogoSrc) {
    return (
      <div style={containerStyle}>
        <img
          src={planLogoSrc}
          alt={altText}
          onError={advanceOnError}
          style={{
            height: innerImgSize,
            width: isWatermark ? innerImgSize : 'auto',
            maxWidth: isWatermark ? innerImgSize : Math.round(innerImgSize * 2.2),
            objectFit: 'contain',
            display: 'block',
          }}
        />
      </div>
    )
  }

  if (stage === 'publicPng') {
    return (
      <div style={containerStyle}>
        <img
          src={fallbackPngSrc}
          alt={altText}
          onError={advanceOnError}
          style={{
            height: innerImgSize,
            width: innerImgSize,
            objectFit: 'contain',
            display: 'block',
          }}
        />
      </div>
    )
  }

  if (stage === 'inlineSvg') {
    return (
      <div style={containerStyle}>
        <DuelBrandLogo
          ticker={cleanTicker}
          companyName={altText}
          color={color}
          size={Math.max(16, Math.round(innerImgSize * (isWatermark ? 0.92 : 0.88)))}
          idSuffix={`eq-${variant}-${size}`}
        />
      </div>
    )
  }

  if (isWatermark) {
    return (
      <div
        style={{
          ...containerStyle,
          fontFamily: LONG_MONO,
          fontWeight: 900,
          fontSize: Math.round(size * 0.34),
          letterSpacing: 4,
          color,
        }}
      >
        {cleanTicker.slice(0, 5)}
      </div>
    )
  }

  return (
    <div
      style={{
        height: size,
        minWidth: isHero ? Math.round(size * 1.35) : size,
        padding: isHero ? '0 14px' : '0 9px',
        borderRadius: radius,
        background: `linear-gradient(135deg, ${color} 0%, ${mitAlpha(color, 0.78)} 100%)`,
        border: `1.5px solid ${mitAlpha('#FFFFFF', 0.24)}`,
        boxShadow: isHero
          ? `0 0 0 4px ${mitAlpha(color, 0.14)}, 0 12px 32px rgba(0,0,0,0.48)`
          : '0 4px 14px rgba(0,0,0,0.34)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: LONG_MONO,
        fontWeight: 900,
        fontSize: Math.max(11, Math.round(size * (isHero ? 0.36 : 0.4))),
        letterSpacing: 0.8,
        color: badgeTextColor(color),
        flexShrink: 0,
      }}
    >
      {cleanTicker.slice(0, 5)}
    </div>
  )
}
