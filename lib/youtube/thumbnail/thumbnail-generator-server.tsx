/**
 * Automatisierter 1280×720 Brand-Thumbnail-Generator (`next/og` ImageResponse).
 * Erzeugt 3 kontrastreiche, klickstarke A/B-Varianten (A, B, C) für alle 4 Video-Formate
 * ganz ohne externe Pakete oder AWS-Lambda-Redeploy.
 */
import 'server-only'

import { ImageResponse } from 'next/og'
import type { VidiqThumbnailVariantKey } from '@/lib/youtube/vidiq/vidiq-types'

export type ThumbnailFormat = 'aktienanalyse' | 'aktienduell' | 'quarterly_earnings' | 'top5'

export type ThumbnailSpec = {
  variant: VidiqThumbnailVariantKey
  label: string
  format: ThumbnailFormat
  ticker: string
  tickerB?: string | null
  companyName?: string
  headline: string
  badge: string
  subline: string
}

function cleanTicker(raw: string): string {
  return raw.trim().toUpperCase().slice(0, 12) || 'STOCK'
}

function shortHeadlineFromTitle(title: string | undefined, fallback: string): string {
  if (!title) return fallback
  const t = title.toUpperCase()
  if (/BUY ZONE|ON SALE|DISCOUNT/.test(t)) return 'BUY ZONE?'
  if (/OVERVALUED|EXPENSIVE|TRAP/.test(t)) return 'OVERVALUED?'
  if (/UNDERVALUED|CHEAP|BARGAIN/.test(t)) return 'UNDERVALUED?'
  if (/MONOPOLY|MOAT|UNSTOPPABLE/.test(t)) return 'HIDDEN MOAT'
  if (/CRASH|DROP|FALL|DIP/.test(t)) return 'BUY THE DIP?'
  if (/EARNINGS|BEAT|MISS|Q[1-4]/.test(t)) return 'EARNINGS SHIFT'
  return fallback
}

export function baueThumbnailVariantenSpecs(input: {
  format: ThumbnailFormat
  ticker: string
  tickerB?: string | null
  companyName?: string
  title?: string
}): ThumbnailSpec[] {
  const ticker = cleanTicker(input.ticker)
  const tickerB = input.tickerB ? cleanTicker(input.tickerB) : null
  const company = (input.companyName ?? ticker).slice(0, 26)

  if (input.format === 'aktienduell' && tickerB) {
    return [
      {
        variant: 'A',
        label: 'A · Verdict Duell',
        format: input.format,
        ticker,
        tickerB,
        companyName: company,
        headline: 'BETTER BUY?',
        badge: 'HEAD TO HEAD',
        subline: '10Y RETURN & VALUATION',
      },
      {
        variant: 'B',
        label: 'B · Contrarian Split',
        format: input.format,
        ticker,
        tickerB,
        companyName: company,
        headline: 'ONE CLEAR WINNER',
        badge: 'MOAT SHOWDOWN',
        subline: 'ROIC vs WACC SCORECARD',
      },
      {
        variant: 'C',
        label: 'C · Numbers Audit',
        format: input.format,
        ticker,
        tickerB,
        companyName: company,
        headline: '100-PT VERDICT',
        badge: 'DATA BATTLE',
        subline: 'IMPLIED 5Y CAGR',
      },
    ]
  }

  if (input.format === 'quarterly_earnings') {
    return [
      {
        variant: 'A',
        label: 'A · Verdict / Reaction',
        format: input.format,
        ticker,
        companyName: company,
        headline: shortHeadlineFromTitle(input.title, 'EARNINGS TRUTH'),
        badge: 'RESULTS AUDIT',
        subline: 'BEAT vs EXPECTATIONS',
      },
      {
        variant: 'B',
        label: 'B · Guidance Twist',
        format: input.format,
        ticker,
        companyName: company,
        headline: 'HIDDEN SIGNAL',
        badge: 'Q-UPDATE',
        subline: 'WHAT WALL ST MISSED',
      },
      {
        variant: 'C',
        label: 'C · Institutional Numbers',
        format: input.format,
        ticker,
        companyName: company,
        headline: 'BUY OR WAIT?',
        badge: 'GUIDANCE CHECK',
        subline: 'MARGINS & FCF TREND',
      },
    ]
  }

  if (input.format === 'top5') {
    return [
      {
        variant: 'A',
        label: 'A · Buy Zone Countdown',
        format: input.format,
        ticker: 'TOP 5',
        companyName: ticker,
        headline: 'BUY ZONE NOW',
        badge: 'WIDE MOAT',
        subline: 'RANKED #5 → #1',
      },
      {
        variant: 'B',
        label: 'B · Discount Alert',
        format: input.format,
        ticker: '5 STOCKS',
        companyName: ticker,
        headline: 'ON SALE NOW',
        badge: 'UNDER MEDIAN',
        subline: 'QUALITY COMPOUNDERS',
      },
      {
        variant: 'C',
        label: 'C · Audit Matrix',
        format: input.format,
        ticker: 'TOP 5',
        companyName: ticker,
        headline: 'MOAT AUDIT',
        badge: '10Y CORRIDOR',
        subline: 'BEAR CASE INCLUDED',
      },
    ]
  }

  // Aktienanalyse (Deep Dive)
  return [
    {
      variant: 'A',
      label: 'A · Valuation Verdict',
      format: input.format,
      ticker,
      companyName: company,
      headline: shortHeadlineFromTitle(input.title, 'BUY ZONE?'),
      badge: 'DEEP DIVE',
      subline: 'FAIR VALUE & MOAT',
    },
    {
      variant: 'B',
      label: 'B · Contrarian Curiosity',
      format: input.format,
      ticker,
      companyName: company,
      headline: 'WALL ST WRONG?',
      badge: 'HIDDEN MOAT',
      subline: 'FILINGS DON’T LIE',
    },
    {
      variant: 'C',
      label: 'C · Institutional Audit',
      format: input.format,
      ticker,
      companyName: company,
      headline: '10Y REALITY',
      badge: 'ROIC vs WACC',
      subline: 'FULL SCORECARD',
    },
  ]
}

function getPalette(variant: VidiqThumbnailVariantKey) {
  if (variant === 'B') {
    return {
      bg1: '#1a0b0e',
      bg2: '#090d16',
      accent: '#f59e0b',
      accentSoft: 'rgba(245, 158, 11, 0.18)',
      accentText: '#fde68a',
      pillBg: '#dc2626',
    }
  }
  if (variant === 'C') {
    return {
      bg1: '#071423',
      bg2: '#05080f',
      accent: '#38bdf8',
      accentSoft: 'rgba(56, 189, 248, 0.18)',
      accentText: '#bae6fd',
      pillBg: '#0284c7',
    }
  }
  return {
    bg1: '#071b16',
    bg2: '#060913',
    accent: '#10b981',
    accentSoft: 'rgba(16, 185, 129, 0.2)',
    accentText: '#a7f3d0',
    pillBg: '#059669',
  }
}

export async function rendereBrandThumbnailPng(spec: ThumbnailSpec): Promise<Buffer> {
  const pal = getPalette(spec.variant)
  const isDuel = spec.format === 'aktienduell' && Boolean(spec.tickerB)

  const element = (
    <div
      style={{
        width: '1280px',
        height: '720px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '56px 68px',
        backgroundImage: `linear-gradient(135deg, ${pal.bg1} 0%, ${pal.bg2} 65%, #020617 100%)`,
        color: '#f8fafc',
        fontFamily: 'sans-serif',
        position: 'relative',
      }}
    >
      {/* Akzent-Balken links */}
      <div
        style={{
          position: 'absolute',
          left: '0px',
          top: '0px',
          width: '18px',
          height: '720px',
          backgroundColor: pal.accent,
          display: 'flex',
        }}
      />

      {/* Dekorative Grid-Linie / Chart-Silhouette */}
      <div
        style={{
          position: 'absolute',
          right: '-40px',
          bottom: '-60px',
          width: '480px',
          height: '380px',
          borderRadius: '999px',
          backgroundColor: pal.accentSoft,
          display: 'flex',
        }}
      />

      {/* Top Row: Badge + Ticker */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
        <div
          style={{
            display: 'flex',
            backgroundColor: pal.pillBg,
            color: '#ffffff',
            padding: '12px 26px',
            borderRadius: '999px',
            fontSize: '28px',
            fontWeight: 800,
            letterSpacing: '2px',
          }}
        >
          {spec.badge}
        </div>
        <div
          style={{
            display: 'flex',
            fontSize: '28px',
            fontWeight: 700,
            color: '#94a3b8',
            letterSpacing: '3px',
          }}
        >
          {spec.subline}
        </div>
      </div>

      {/* Center Hero */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', width: '100%' }}>
        {isDuel ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '34px' }}>
            <div
              style={{
                display: 'flex',
                fontSize: '126px',
                fontWeight: 900,
                letterSpacing: '-3px',
                color: '#ffffff',
              }}
            >
              {spec.ticker}
            </div>
            <div
              style={{
                display: 'flex',
                fontSize: '64px',
                fontWeight: 900,
                color: pal.accent,
                padding: '8px 24px',
                borderRadius: '18px',
                border: `4px solid ${pal.accent}`,
              }}
            >
              VS
            </div>
            <div
              style={{
                display: 'flex',
                fontSize: '126px',
                fontWeight: 900,
                letterSpacing: '-3px',
                color: '#e2e8f0',
              }}
            >
              {spec.tickerB}
            </div>
          </div>
        ) : (
          <div
            style={{
              display: 'flex',
              fontSize: '148px',
              fontWeight: 900,
              letterSpacing: '-4px',
              lineHeight: 0.95,
              color: '#ffffff',
            }}
          >
            {spec.ticker}
          </div>
        )}

        <div
          style={{
            display: 'flex',
            fontSize: '86px',
            fontWeight: 900,
            letterSpacing: '-2px',
            lineHeight: 1.0,
            color: pal.accentText,
          }}
        >
          {spec.headline}
        </div>
      </div>

      {/* Bottom Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', width: '100%' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
            fontSize: '30px',
            fontWeight: 700,
            color: '#cbd5e1',
          }}
        >
          <div
            style={{
              display: 'flex',
              width: '18px',
              height: '18px',
              borderRadius: '999px',
              backgroundColor: pal.accent,
            }}
          />
          {spec.companyName || spec.ticker}
        </div>
        <div
          style={{
            display: 'flex',
            fontSize: '26px',
            fontWeight: 800,
            color: pal.accent,
            letterSpacing: '2px',
          }}
        >
          VARIANT {spec.variant}
        </div>
      </div>
    </div>
  )

  const img = new ImageResponse(element, { width: 1280, height: 720 })
  const ab = await img.arrayBuffer()
  return Buffer.from(ab)
}
