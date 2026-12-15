/**
 * Dynamisches Firmenlogo für Quarterly Earnings:
 * 1. Lädt automatisch `/assets/logos/{TICKER}.svg` über Remotion `staticFile`.
 * 2. Fällt optional auf `plan.logoUrl` (z. B. `youtube-logos/{TICKER}.png`) zurück.
 * 3. Rendert bei fehlendem Asset ein sauberes, institutionelles Ticker-Badge ohne Fehlerabbruch.
 */
import { useState } from 'react'
import { staticFile } from 'remotion'
import { badgeTextColor } from '../../../lib/youtube/duel/duel-colors'
import { bereinigeFirmenname } from '../../../lib/youtube/longform/longform-sync'
import { LONG_MONO, mitAlpha } from '../earnings-look'

function resolvePlanLogoSrc(logoUrl: string | null | undefined): string | null {
  if (!logoUrl?.trim()) return null
  const trimmed = logoUrl.trim()
  if (/^(https?:|blob:|data:)/i.test(trimmed)) return trimmed
  return staticFile(trimmed.replace(/^\/+/, ''))
}

export function EarningsCompanyLogo({
  ticker,
  companyName,
  logoUrl,
  color,
  size = 30,
}: {
  ticker: string
  companyName?: string
  logoUrl?: string | null
  color: string
  size?: number
}) {
  const cleanTicker = (ticker || 'TICK').trim().toUpperCase().replace(/[^A-Z0-9.-]/g, '') || 'TICK'
  const altText = bereinigeFirmenname(companyName || cleanTicker)
  const primarySvgSrc = staticFile(`assets/logos/${cleanTicker}.svg`)
  const secondarySrc = resolvePlanLogoSrc(logoUrl)
  const initialStage = 'svg' as const

  const [stage, setStage] = useState<'svg' | 'planLogo' | 'badge'>(initialStage)
  const [trackedKey, setTrackedKey] = useState(`${cleanTicker}|${logoUrl ?? ''}`)
  const currentKey = `${cleanTicker}|${logoUrl ?? ''}`
  if (trackedKey !== currentKey) {
    setTrackedKey(currentKey)
    setStage('svg')
  }

  if (stage === 'svg') {
    return (
      <img
        src={primarySvgSrc}
        alt={altText}
        onError={() => setStage(secondarySrc ? 'planLogo' : 'badge')}
        style={{
          height: size,
          width: 'auto',
          maxWidth: Math.round(size * 3.2),
          objectFit: 'contain',
          display: 'block',
          flexShrink: 0,
        }}
      />
    )
  }

  if (stage === 'planLogo' && secondarySrc) {
    return (
      <img
        src={secondarySrc}
        alt={altText}
        onError={() => setStage('badge')}
        style={{
          height: size,
          width: size,
          borderRadius: 7,
          objectFit: 'contain',
          background: 'rgba(243,241,236,0.06)',
          padding: 3,
          display: 'block',
          flexShrink: 0,
        }}
      />
    )
  }

  return (
    <div
      style={{
        height: size,
        minWidth: size,
        padding: '0 8px',
        borderRadius: 7,
        background: color,
        border: `1px solid ${mitAlpha(color, 0.85)}`,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: LONG_MONO,
        fontWeight: 900,
        fontSize: Math.max(11, Math.round(size * 0.42)),
        letterSpacing: 0.6,
        color: badgeTextColor(color),
        flexShrink: 0,
      }}
    >
      {cleanTicker.slice(0, 5)}
    </div>
  )
}
