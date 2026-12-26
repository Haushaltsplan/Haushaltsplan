/**
 * Kontraststarkes, hochauflösendes Firmenlogo für `AktienAnalyseStudio` (Longform).
 * - Primär: gestochen scharfe Inline-SVG-Markenlogos für Kern-Titel (NVDA, MA, V, MSFT, GOOGL)
 *   — 100 % crisp auf Dark Mode ohne unschöne weiße Boxen, auch offline & auf Lambda.
 * - Sekundär: `logoUrl` (HTTPS, data URI, `/api/youtube/logo?u=...` oder `public/youtube-logos/{TICKER}.png`).
 * - Fallback: edles Ticker-Emblem.
 *
 * Varianten:
 *  - `badge`: Kompaktes Marken-Icon für Header, Chart-Titel, Footer & Scorecards.
 *  - `hero`: Prominentes gerahmtes Emblem mit dezenter Akzent-Halo (Bumper, Value Flow, Ownership Center).
 *  - `medallion`: Rundes Badge mit Akzentring zum Verankern direkt auf Chart-Kurven.
 *  - `watermark`: Ultrafeines Wasserzeichen im Hintergrund (Chapter Bumper).
 */
import { useState } from 'react'
import { Img, staticFile } from 'remotion'
import { badgeTextColor } from '../../lib/youtube/duel/duel-colors'
import { bereinigeFirmenname } from '../../lib/youtube/longform/longform-sync'
import { originaleLogoQuelle } from '../../lib/youtube/moat-short-media-src'
import { DuelBrandLogo } from '../duel/components/DuelBrandLogo'
import { LONG_MONO, mitAlpha } from './long-look'

const KNOWN_INLINE_BRAND_TICKERS = new Set(['NVDA', 'MA', 'V', 'MSFT', 'GOOGL', 'GOOG'])

function hasInlineBrand(ticker: string, companyName?: string): boolean {
  const t = (ticker || '').trim().toUpperCase()
  const low = (companyName || '').toLowerCase()
  if (KNOWN_INLINE_BRAND_TICKERS.has(t)) return true
  return (
    low.includes('nvidia') ||
    low.includes('mastercard') ||
    low.includes('microsoft') ||
    low.includes('alphabet') ||
    low.includes('google')
  )
}

function resolveLogoSrc(logoUrl: string | null | undefined): string | null {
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

/** Authentisches NVIDIA-Auge-Emblem (#76B900) als gestochen scharfes Vektor-SVG. */
function NvidiaEyeMark({ size }: { size: number }) {
  const w = Math.round(size * 1.32)
  return (
    <svg width={w} height={size} viewBox="0 0 120 90" style={{ display: 'block', flexShrink: 0 }}>
      <g fill="#76B900">
        {/* Rechtes charakteristisches Grün-Rechteck mit ausgespartem Auge */}
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M52 10H110V80H52V66.8C61.8 66.2 71.7 61.5 81.4 53.2L89.2 58.6C76.7 68.5 64.2 73.5 52 74.1V80ZM52 24.4C64.8 24.9 77.7 32.1 89.2 44.1C79.8 52.8 68.4 58.2 56.6 58.6C55.1 58.7 53.5 58.6 52 58.4V51.1C53.6 51.4 55.3 51.5 57 51.3C64.8 50.6 72.1 46.8 78.6 40.9C70.9 33.4 61.8 29.8 52 29.9V24.4ZM52 35.8C58.6 35.7 65 38.2 70.6 42.9C65.7 46.8 60.4 48.9 54.8 49.1C53.9 49.1 52.9 49.1 52 48.9V41.9C55.3 42.2 58.6 41.3 61.8 39.2C58.6 37.9 55.3 37.4 52 37.6V35.8Z"
        />
        {/* Linke äußere & innere geschwungene Augenhälfte */}
        <path d="M52 24.4V29.9C41.8 30.1 31.8 35.5 22.8 45.2C31.2 54.3 41.2 59.1 52 58.4V65.2C37.8 66.2 23.8 59.5 11.4 45.2C23.8 30.4 37.8 24 52 24.4Z" />
        <path d="M52 35.8V37.6C45.3 38.1 38.9 41.1 33.2 46.1C38.6 50.4 45.2 52.3 52 51.1V54.6C42.9 56.1 34.1 52.8 26.8 45.4C34.2 38.4 42.9 35.3 52 35.8Z" />
        <path d="M52 41.9V48.9C47.7 48.4 43.8 46.9 40.5 44.3C44 42.2 47.9 41.4 52 41.9Z" />
      </g>
    </svg>
  )
}

function InlineBrandMark({
  ticker,
  companyName,
  color,
  size,
  idSuffix,
}: {
  ticker: string
  companyName?: string
  color: string
  size: number
  idSuffix: string
}) {
  const t = ticker.trim().toUpperCase()
  const low = (companyName || '').toLowerCase()
  if (t === 'NVDA' || low.includes('nvidia')) {
    return <NvidiaEyeMark size={size} />
  }
  return <DuelBrandLogo ticker={t} companyName={companyName} color={color} size={size} idSuffix={idSuffix} />
}

export type LongCompanyLogoVariant = 'badge' | 'hero' | 'medallion' | 'watermark'

export function LongCompanyLogo({
  ticker,
  companyName,
  logoUrl,
  color = '#E8C36A',
  size = 40,
  variant = 'badge',
}: {
  ticker: string
  companyName?: string
  logoUrl?: string | null
  color?: string
  size?: number
  variant?: LongCompanyLogoVariant
}) {
  const cleanTicker = (ticker || 'TICK').trim().toUpperCase().replace(/[^A-Z0-9.-]/g, '') || 'TICK'
  const altText = bereinigeFirmenname(companyName || cleanTicker)
  const isNvda = cleanTicker === 'NVDA' || altText.toLowerCase().includes('nvidia')
  const planSrc = resolveLogoSrc(logoUrl)
  const staticPngSrc = staticFile(`youtube-logos/${cleanTicker}.png`)
  const inline = hasInlineBrand(cleanTicker, altText)

  // NVDA: Das offizielle hochauflösende Finnhub-PNG in public/youtube-logos/NVDA.png
  // (schwarzer Grund + scharfes #76B900 Auge) sieht gestochen scharf aus; Fallback: Inline-SVG.
  type Stage = 'planLogo' | 'staticPng' | 'inlineSvg' | 'monogram'
  const initialStage: Stage =
    isNvda && planSrc
      ? 'planLogo'
      : isNvda
        ? 'staticPng'
        : planSrc
          ? 'planLogo'
          : inline
            ? 'inlineSvg'
            : 'monogram'

  const [stage, setStage] = useState<Stage>(initialStage)
  const key = `${cleanTicker}|${logoUrl ?? ''}|${variant}|${size}`
  const [trackedKey, setTrackedKey] = useState(key)
  if (trackedKey !== key) {
    setTrackedKey(key)
    setStage(initialStage)
  }

  const onError = () => {
    if (stage === 'planLogo') {
      setStage(inline ? 'inlineSvg' : 'staticPng')
    } else if (stage === 'staticPng') {
      setStage(inline ? 'inlineSvg' : 'monogram')
    } else {
      setStage('monogram')
    }
  }

  const isHero = variant === 'hero'
  const isWatermark = variant === 'watermark'
  const isMedallion = variant === 'medallion'
  const isDarkBgLogo = isNvda

  const boxBg = isWatermark
    ? 'transparent'
    : isDarkBgLogo
      ? '#121518'
      : stage === 'inlineSvg' || stage === 'monogram'
        ? mitAlpha(color, 0.14)
        : 'rgba(255,255,255,0.95)'

  const borderCol = isNvda
    ? mitAlpha('#76B900', isHero ? 0.65 : isMedallion ? 0.85 : 0.45)
    : mitAlpha(color, isHero ? 0.6 : isMedallion ? 0.85 : 0.42)

  const radius = isMedallion ? 999 : isHero ? Math.round(size * 0.24) : Math.round(size * 0.24)
  const pad = isWatermark ? 0 : isMedallion ? Math.max(2, Math.round(size * 0.06)) : isDarkBgLogo ? 0 : Math.max(3, Math.round(size * 0.12))
  const innerSize = Math.max(12, size - pad * 2)

  if (isWatermark) {
    return (
      <div
        style={{
          width: size,
          height: size,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          opacity: 0.075,
          pointerEvents: 'none',
          flexShrink: 0,
        }}
      >
        {stage === 'planLogo' && planSrc ? (
          <Img
            src={planSrc}
            alt={altText}
            onError={onError}
            style={{ width: size, height: size, objectFit: 'contain', filter: isDarkBgLogo ? 'none' : 'grayscale(40%)' }}
          />
        ) : stage === 'staticPng' ? (
          <Img
            src={staticPngSrc}
            alt={altText}
            onError={onError}
            style={{ width: size, height: size, objectFit: 'contain' }}
          />
        ) : inline ? (
          <InlineBrandMark
            ticker={cleanTicker}
            companyName={altText}
            color={color}
            size={Math.round(size * 0.82)}
            idSuffix={`wm-${cleanTicker}-${size}`}
          />
        ) : (
          <span
            style={{
              fontFamily: LONG_MONO,
              fontWeight: 900,
              fontSize: Math.round(size * 0.34),
              letterSpacing: 4,
              color,
            }}
          >
            {cleanTicker.slice(0, 5)}
          </span>
        )}
      </div>
    )
  }

  const containerStyle: React.CSSProperties = {
    width: stage === 'planLogo' || stage === 'staticPng' ? size : isMedallion ? size : undefined,
    minWidth: size,
    height: size,
    padding: stage === 'planLogo' || stage === 'staticPng' ? (isDarkBgLogo ? 0 : pad) : `0 ${Math.max(6, pad)}px`,
    borderRadius: radius,
    background: boxBg,
    border: `${isMedallion || isHero ? 2 : 1.5}px solid ${borderCol}`,
    boxShadow: isHero
      ? `0 0 0 5px ${mitAlpha(isNvda ? '#76B900' : color, 0.12)}, 0 14px 36px rgba(0,0,0,0.52)`
      : isMedallion
        ? `0 0 18px ${mitAlpha(isNvda ? '#76B900' : color, 0.35)}, 0 6px 20px rgba(0,0,0,0.55)`
        : '0 4px 14px rgba(0,0,0,0.34)',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    flexShrink: 0,
    boxSizing: 'border-box',
  }

  if (stage === 'planLogo' && planSrc) {
    return (
      <div style={containerStyle}>
        <Img
          src={planSrc}
          alt={altText}
          onError={onError}
          style={{
            width: isDarkBgLogo ? '100%' : innerSize,
            height: isDarkBgLogo ? '100%' : innerSize,
            objectFit: isDarkBgLogo ? 'cover' : 'contain',
            display: 'block',
          }}
        />
      </div>
    )
  }

  if (stage === 'staticPng') {
    return (
      <div style={containerStyle}>
        <Img
          src={staticPngSrc}
          alt={altText}
          onError={onError}
          style={{
            width: isDarkBgLogo ? '100%' : innerSize,
            height: isDarkBgLogo ? '100%' : innerSize,
            objectFit: isDarkBgLogo ? 'cover' : 'contain',
            display: 'block',
          }}
        />
      </div>
    )
  }

  if (stage === 'inlineSvg' && inline) {
    return (
      <div style={containerStyle}>
        <InlineBrandMark
          ticker={cleanTicker}
          companyName={altText}
          color={color}
          size={Math.max(14, Math.round(innerSize * 0.78))}
          idSuffix={`lf-${variant}-${cleanTicker}-${size}`}
        />
      </div>
    )
  }

  return (
    <div
      style={{
        height: size,
        minWidth: isHero ? Math.round(size * 1.32) : size,
        padding: isHero ? '0 14px' : '0 8px',
        borderRadius: radius,
        background: `linear-gradient(135deg, ${color} 0%, ${mitAlpha(color, 0.8)} 100%)`,
        border: `1.5px solid ${mitAlpha('#FFFFFF', 0.22)}`,
        boxShadow: isHero
          ? `0 0 0 5px ${mitAlpha(color, 0.12)}, 0 14px 36px rgba(0,0,0,0.52)`
          : '0 4px 14px rgba(0,0,0,0.34)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: LONG_MONO,
        fontWeight: 900,
        fontSize: Math.max(11, Math.round(size * (isHero ? 0.34 : 0.38))),
        letterSpacing: 0.8,
        color: badgeTextColor(color),
        flexShrink: 0,
      }}
    >
      {cleanTicker.slice(0, 5)}
    </div>
  )
}
