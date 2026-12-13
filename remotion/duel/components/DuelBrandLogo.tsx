/**
 * Hochauflösende Inline-SVG-Markenlogos für Stock Duels (`MA`, `V`, `MSFT`, `GOOGL`, usw.)
 * sowie sauberer universeller Fallback für beliebige S&P 500 / Nasdaq 100 Ticker.
 * Keine externen Netzwerk-Requests — 100 % deterministisch in Browser & Remotion-Render.
 */
import { LONG_MONO, badgeTextColor, mitAlpha } from '../duel-look'

export function DuelBrandLogo({
  ticker,
  companyName,
  color,
  size = 44,
  idSuffix = '0',
}: {
  ticker: string
  companyName?: string
  color: string
  size?: number
  idSuffix?: string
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

  // Universeller High-End-Badge für alle übrigen Unternehmen
  return (
    <div
      style={{
        height: size,
        minWidth: Math.round(size * 1.45),
        padding: `0 ${Math.round(size * 0.28)}px`,
        borderRadius: Math.round(size * 0.24),
        background: color,
        border: `1.5px solid ${mitAlpha('#FFFFFF', 0.18)}`,
        color: badgeTextColor(color),
        fontFamily: LONG_MONO,
        fontWeight: 900,
        fontSize: Math.round(size * 0.42),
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
