/**
 * Hochauflösende Inline-SVG-Markenlogos für Stock Duels (`MA`, `V`, `MSFT`, `GOOGL`, `NVDA`, `MU`, usw.)
 * sowie echte `logoUrl`-Unterstützung und sauberer universeller Fallback für beliebige S&P 500 / Nasdaq 100 Ticker.
 * Keine externen Netzwerk-Requests für Kern-Ticker — 100 % deterministisch in Browser & Remotion-Render.
 */
import { useState } from 'react'
import { Img, staticFile } from 'remotion'
import { originaleLogoQuelle } from '../../../lib/youtube/moat-short-media-src'
import { LONG_MONO, badgeTextColor, mitAlpha } from '../duel-look'

function resolveDuelLogoSrc(logoUrl: string | null | undefined): string | null {
  if (!logoUrl?.trim()) return null
  const trimmed = logoUrl.trim()
  if (/^(https?:|blob:|data:)/i.test(trimmed)) return trimmed

  const inBrowserPreview =
    typeof window !== 'undefined' &&
    !('remotion_staticBase' in window && Boolean((window as { remotion_staticBase?: unknown }).remotion_staticBase))

  if (trimmed.startsWith('/api/youtube/logo')) {
    if (inBrowserPreview) return `${window.location.origin}${trimmed}`
    const unwrapped = originaleLogoQuelle(trimmed)
    return /^https?:\/\//i.test(unwrapped) ? unwrapped : null
  }
  if (trimmed.startsWith('/')) {
    return inBrowserPreview ? `${window.location.origin}${trimmed}` : staticFile(trimmed.replace(/^\/+/, ''))
  }
  return staticFile(trimmed.replace(/^\/+/, ''))
}

function DuelImageLogo({
  src,
  alt,
  color,
  size,
  variant,
}: {
  src: string
  alt: string
  color: string
  size: number
  variant: 'clean' | 'donut'
}) {
  const [failed, setFailed] = useState(false)
  const [trackedSrc, setTrackedSrc] = useState(src)
  if (trackedSrc !== src) {
    setTrackedSrc(src)
    setFailed(false)
  }

  if (failed) {
    return (
      <div
        style={{
          height: size,
          minWidth: variant === 'donut' ? size : Math.round(size * 1.45),
          padding: `0 ${Math.round(size * 0.24)}px`,
          borderRadius: variant === 'donut' ? 999 : Math.round(size * 0.24),
          background: color,
          border: `1.5px solid ${mitAlpha('#FFFFFF', 0.2)}`,
          color: badgeTextColor(color),
          fontFamily: LONG_MONO,
          fontWeight: 900,
          fontSize: Math.round(size * (variant === 'donut' ? 0.34 : 0.42)),
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          letterSpacing: 0.6,
          flexShrink: 0,
        }}
      >
        {alt.slice(0, 5)}
      </div>
    )
  }

  const pad = Math.max(3, Math.round(size * 0.12))
  const boxSize = Math.round(size * (variant === 'donut' ? 1.08 : 1.0))
  return (
    <div
      style={{
        width: boxSize,
        height: boxSize,
        borderRadius: variant === 'donut' ? 999 : Math.round(boxSize * 0.24),
        background: 'rgba(255,255,255,0.95)',
        border: `1.5px solid ${mitAlpha(color, 0.55)}`,
        padding: pad,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        flexShrink: 0,
        boxSizing: 'border-box',
        boxShadow: '0 4px 14px rgba(0,0,0,0.34)',
      }}
    >
      <Img
        src={src}
        alt={alt}
        onError={() => setFailed(true)}
        style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
      />
    </div>
  )
}

export function DuelBrandLogo({
  ticker,
  companyName,
  logoUrl,
  color,
  size = 44,
  idSuffix = '0',
  variant = 'clean',
}: {
  ticker: string
  companyName?: string
  logoUrl?: string | null
  color: string
  size?: number
  idSuffix?: string
  variant?: 'clean' | 'donut'
}) {
  const t = (ticker || '').trim().toUpperCase()
  const lowName = (companyName || '').toLowerCase()

  // Mastercard (MA): authentische ineinander greifende rote/amber Kreise + orangefarbene Schnittlinse
  if (t === 'MA' || lowName.includes('mastercard')) {
    const w = Math.round(size * 1.48)
    const h = size
    const r = h * 0.42
    const cx1 = w * 0.36
    const cx2 = w * 0.64
    const cy = h * 0.5
    const clipId = `mc-lens-${idSuffix}-${Math.round(size)}`
    return (
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ display: 'block', flexShrink: 0 }}>
        <defs>
          <clipPath id={clipId}>
            <circle cx={cx1} cy={cy} r={r} />
          </clipPath>
        </defs>
        <circle cx={cx1} cy={cy} r={r} fill="#EB001B" />
        <circle cx={cx2} cy={cy} r={r} fill="#F79E1B" />
        <circle cx={cx2} cy={cy} r={r} fill="#FF5F00" clipPath={`url(#${clipId})`} />
      </svg>
    )
  }

  // Visa (V): scharfer geometrischer VISA-Schriftzug mit charakteristischem Gold-Flügel am V
  if (t === 'V' || lowName.includes('visa')) {
    const w = Math.round(size * 2.15)
    const h = size
    return (
      <svg width={w} height={h} viewBox="0 0 130 48" style={{ display: 'block', flexShrink: 0 }}>
        {/* Goldener Spitzen-Akzent links am V */}
        <path d="M 4 11 L 17.5 11 L 14.2 19.2 L 10.2 14.6 C 9.3 13.5 7.4 12.1 4 11 Z" fill="#F7B600" />
        {/* V */}
        <path d="M 15.8 11 L 24.4 11 L 31.2 33.4 L 38.6 11 L 47.0 11 L 34.4 40 L 26.2 40 L 15.8 11 Z" fill="#FFFFFF" />
        {/* I */}
        <path d="M 52.8 11 L 60.8 11 L 55.2 40 L 47.2 40 Z" fill="#FFFFFF" />
        {/* S */}
        <path
          d="M 85.4 12.6 L 83.8 19.2 C 81.4 18.0 78.6 17.3 75.9 17.3 C 73.0 17.3 71.1 18.4 70.9 19.8 C 70.6 21.5 73.2 22.3 76.7 23.8 C 82.0 26.1 84.5 28.6 83.8 33.1 C 82.9 38.4 77.7 41.2 70.6 41.2 C 66.2 41.2 62.2 40.3 59.8 39.0 L 61.5 32.1 C 64.4 33.6 67.5 34.5 70.9 34.5 C 73.9 34.5 75.8 33.4 76.1 31.8 C 76.4 30.1 74.7 29.2 70.7 27.6 C 65.4 25.4 62.6 22.8 63.4 18.4 C 64.3 13.1 69.5 10.2 76.4 10.2 C 80.1 10.2 83.2 11.0 85.4 12.6 Z"
          fill="#FFFFFF"
        />
        {/* A */}
        <path
          d="M 103.8 11 L 111.4 11 L 117.2 40 L 109.7 40 L 108.7 34.4 L 97.6 34.4 L 95.3 40 L 86.9 40 L 100.3 13.4 C 101.2 11.7 102.4 11 103.8 11 Z M 100.0 28.6 L 107.6 28.6 L 105.7 18.5 L 100.0 28.6 Z"
          fill="#FFFFFF"
        />
      </svg>
    )
  }

  // NVIDIA (NVDA): scharfes grünes Auge-Emblem (#76B900) ohne weiße Box
  if (t === 'NVDA' || lowName.includes('nvidia')) {
    const w = Math.round(size * 1.28)
    const h = size
    return (
      <svg width={w} height={h} viewBox="0 0 64 48" style={{ display: 'block', flexShrink: 0 }}>
        <rect x="2" y="2" width="60" height="44" rx="10" fill="#101808" stroke="#76B900" strokeWidth="2.4" />
        <path
          d="M30 14.5c8.4-.7 15.8 4.4 19 10.2-3.5 5.4-10.4 10.1-19 9.5V29c5.1.4 9.5-2.1 11.8-5-2.4-2.8-6.4-4.7-11.8-4.3v-5.2z"
          fill="#76B900"
        />
        <path
          d="M30 9.5v5.2C20.2 15.4 13.4 20.6 10.2 26c3.8 6.5 11.4 11.3 19.8 12v-3.8c-6.8-.6-12.7-4.1-15.4-8.2 2.9-3.9 8.3-7.3 15.4-7.9v4.1c-4.5.5-8.1 2.5-9.8 5 1.8 2.4 5.2 4.2 9.8 4.6v3.7c-10-.8-17.8-6.3-21.6-12.3 3.7-6.7 11.4-12.8 21.6-13.7z"
          fill="#8CD400"
        />
        <circle cx="30" cy="24.2" r="3.4" fill="#E8F9C4" />
      </svg>
    )
  }

  // Micron (MU): modernes orbitales M-Emblem für Dark-Mode & Donut-Zentrum
  if (t === 'MU' || lowName.includes('micron')) {
    const gradId = `mu-ring-${idSuffix}-${Math.round(size)}`
    const accent = color || '#00AEEF'
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" style={{ display: 'block', flexShrink: 0 }}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={accent} />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
        </defs>
        <circle cx="32" cy="32" r="29" fill="#0B1620" stroke={`url(#${gradId})`} strokeWidth="2.6" />
        <ellipse
          cx="32"
          cy="32"
          rx="25"
          ry="11"
          fill="none"
          stroke={accent}
          strokeWidth="2.2"
          opacity="0.72"
          transform="rotate(-24 32 32)"
        />
        <path
          d="M18 42V22h6.2l7.8 12.6L39.8 22H46v20h-5.6V30.8L33.8 41.2h-3.6l-6.6-10.4V42H18z"
          fill="#F4F8FB"
        />
      </svg>
    )
  }

  // Microsoft (MSFT): klassisches 4-Farben-Quadrat
  if (t === 'MSFT' || lowName.includes('microsoft')) {
    const pad = 2
    const box = (size - pad * 3) / 2
    return (
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ display: 'block', flexShrink: 0 }}>
        <rect x={pad} y={pad} width={box} height={box} rx={2} fill="#F25022" />
        <rect x={pad * 2 + box} y={pad} width={box} height={box} rx={2} fill="#7FBA00" />
        <rect x={pad} y={pad * 2 + box} width={box} height={box} rx={2} fill="#00A4EF" />
        <rect x={pad * 2 + box} y={pad * 2 + box} width={box} height={box} rx={2} fill="#FFB900" />
      </svg>
    )
  }

  // Alphabet / Google (GOOGL / GOOG): geometrisches 4-Farben-G
  if (t === 'GOOGL' || t === 'GOOG' || lowName.includes('alphabet') || lowName.includes('google')) {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" style={{ display: 'block', flexShrink: 0 }}>
        <path
          fill="#EA4335"
          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
        />
        <path
          fill="#4285F4"
          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
        />
        <path
          fill="#FBBC05"
          d="M10.53 28.59a14.5 14.5 0 0 1 0-9.18l-7.98-6.19a24.01 24.01 0 0 0 0 21.56l7.98-6.19z"
        />
        <path
          fill="#34A853"
          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
        />
      </svg>
    )
  }

  // ASML: scharfes Deep-Blue-Emblem (#0F238C / #38BDF8) mit prägnantem ASML-Schriftzug
  if (t === 'ASML' || lowName.includes('asml')) {
    const w = Math.round(size * 1.42)
    const h = size
    const gradId = `asml-grad-${idSuffix}-${Math.round(size)}`
    return (
      <svg width={w} height={h} viewBox="0 0 92 64" style={{ display: 'block', flexShrink: 0 }}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#0F238C" />
            <stop offset="100%" stopColor="#0B1966" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="88" height="60" rx="14" fill={`url(#${gradId})`} stroke="#38BDF8" strokeWidth="2.2" />
        <path d="M10 10 H82" stroke="#38BDF8" strokeWidth="1.5" opacity="0.4" />
        <text
          x="46"
          y="40"
          textAnchor="middle"
          fill="#FFFFFF"
          fontFamily="ui-sans-serif, system-ui, -apple-system, sans-serif"
          fontWeight="900"
          fontSize="24"
          letterSpacing="1.6"
        >
          ASML
        </text>
      </svg>
    )
  }

  // Echte Unternehmenslogos aus logoUrl für alle übrigen S&P 500 / Nasdaq 100 / EU-Aktien
  const resolvedSrc = resolveDuelLogoSrc(logoUrl)
  if (resolvedSrc) {
    return <DuelImageLogo src={resolvedSrc} alt={t || companyName || '?'} color={color} size={size} variant={variant} />
  }

  // Universeller High-End-Badge als letzter Fallback
  return (
    <div
      style={{
        height: size,
        minWidth: variant === 'donut' ? size : Math.round(size * 1.45),
        padding: `0 ${Math.round(size * 0.28)}px`,
        borderRadius: variant === 'donut' ? 999 : Math.round(size * 0.24),
        background: color,
        border: `1.5px solid ${mitAlpha('#FFFFFF', 0.18)}`,
        color: badgeTextColor(color),
        fontFamily: LONG_MONO,
        fontWeight: 900,
        fontSize: Math.round(size * (variant === 'donut' ? 0.34 : 0.42)),
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        letterSpacing: 0.6,
        flexShrink: 0,
      }}
    >
      {t.slice(0, 5)}
    </div>
  )
}
