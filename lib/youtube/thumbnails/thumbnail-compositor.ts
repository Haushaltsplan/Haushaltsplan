/**
 * Programmatischer 1280×720 Thumbnail-Compositor auf Basis von `sharp`.
 * - Legt Text, Akzent-Badge, Logo und minimalistische Grafik-Elemente gestochen scharf
 *   auf den textfreien Hintergrund (niemals KI-gerenderter Text!).
 * - Respektiert streng die YouTube Safe Zone unten rechts (x >= 960, y >= 560 bleibt frei).
 * - Garantiert exakt 1280×720 px und Dateigröße strikt unter 2 MB.
 *
 * Kein `server-only`, damit CLI-Skripte, Agent-Worker, Cloud-Runner und Unit-Tests ihn direkt nutzen können.
 */
import { existsSync } from 'node:fs'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { originaleLogoQuelle } from '@/lib/youtube/moat-short-media-src'
import {
  THUMBNAIL_HEIGHT,
  THUMBNAIL_SAFE_TARGET_BYTES,
  THUMBNAIL_WIDTH,
  type ThumbnailKontext,
  type ThumbnailKonzept,
  type ThumbnailLayout,
  type ThumbnailVisualCue,
} from '@/lib/youtube/thumbnails/thumbnail-types'

function escXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function validHex(raw: string | undefined, fallback: string): string {
  const s = (raw ?? '').trim()
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s : fallback
}

function hexZuRgb(hex: string): { r: number; g: number; b: number } {
  const h = hex.replace('#', '')
  return {
    r: Number.parseInt(h.slice(0, 2), 16) || 16,
    g: Number.parseInt(h.slice(2, 4), 16) || 185,
    b: Number.parseInt(h.slice(4, 6), 16) || 129,
  }
}

/** Teilt eine 1–4-Wort-Headline so auf 1–2 Zeilen auf, dass beide maximal groß und mobil lesbar bleiben. */
function teileHeadlineInZeilen(headline: string): string[] {
  const words = headline.trim().replace(/\s+/g, ' ').split(' ').filter(Boolean).slice(0, 4)
  if (words.length <= 1) return words
  if (words.length === 2) {
    const joined = words.join(' ')
    return joined.length <= 11 ? [joined] : [words[0]!, words[1]!]
  }
  if (words.length === 3) {
    const optA = [words.slice(0, 2).join(' '), words[2]!]
    const optB = [words[0]!, words.slice(1).join(' ')]
    const maxA = Math.max(optA[0]!.length, optA[1]!.length)
    const maxB = Math.max(optB[0]!.length, optB[1]!.length)
    return maxA <= maxB ? optA : optB
  }
  return [words.slice(0, 2).join(' '), words.slice(2).join(' ')]
}

/** Erzeugt ein hochwertiges, dunkles Studio-Hintergrund-SVG als Fallback ohne Gemini Image Gen. */
export function erzeugeEditorialBackdropSvg(accentColor: string, variante: 'A' | 'B' | 'C'): Buffer {
  const accent = validHex(accentColor, variante === 'A' ? '#EF4444' : variante === 'B' ? '#F59E0B' : '#10B981')
  const { r, g, b } = hexZuRgb(accent)
  const glowCx = variante === 'A' ? 980 : variante === 'B' ? 940 : 1010
  const glowCy = variante === 'A' ? 250 : variante === 'B' ? 290 : 240
  const secondary = variante === 'B' ? 'rgba(56,189,248,0.18)' : 'rgba(255,255,255,0.06)'

  const svg = `<svg width="${THUMBNAIL_WIDTH}" height="${THUMBNAIL_HEIGHT}" viewBox="0 0 ${THUMBNAIL_WIDTH} ${THUMBNAIL_HEIGHT}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#07080C"/>
      <stop offset="55%" stop-color="#0E1119"/>
      <stop offset="100%" stop-color="#080A10"/>
    </linearGradient>
    <radialGradient id="glowMain" cx="${glowCx}" cy="${glowCy}" r="490" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="rgba(${r},${g},${b},0.46)"/>
      <stop offset="50%" stop-color="rgba(${r},${g},${b},0.14)"/>
      <stop offset="100%" stop-color="rgba(${r},${g},${b},0)"/>
    </radialGradient>
    <radialGradient id="glowSec" cx="240" cy="600" r="380" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${secondary}"/>
      <stop offset="100%" stop-color="rgba(0,0,0,0)"/>
    </radialGradient>
    <pattern id="grid" width="64" height="64" patternUnits="userSpaceOnUse">
      <path d="M 64 0 L 0 0 0 64" fill="none" stroke="rgba(255,255,255,0.04)" stroke-width="1"/>
    </pattern>
  </defs>
  <rect width="${THUMBNAIL_WIDTH}" height="${THUMBNAIL_HEIGHT}" fill="url(#bg)"/>
  <rect width="${THUMBNAIL_WIDTH}" height="${THUMBNAIL_HEIGHT}" fill="url(#grid)"/>
  <rect width="${THUMBNAIL_WIDTH}" height="${THUMBNAIL_HEIGHT}" fill="url(#glowMain)"/>
  <rect width="${THUMBNAIL_WIDTH}" height="${THUMBNAIL_HEIGHT}" fill="url(#glowSec)"/>
</svg>`
  return Buffer.from(svg, 'utf8')
}

function visualCueSvg(cue: ThumbnailVisualCue, accent: string): string {
  const { r, g, b } = hexZuRgb(accent)
  // Alle geometrischen Elemente liegen bewusst OBERHALB y = 520, damit unten rechts (Safe Zone) leer bleibt.
  switch (cue) {
    case 'crash_arrow':
      return `
      <g opacity="0.96">
        <path d="M 790 155 L 905 235 L 965 190 L 1125 410" fill="none" stroke="rgba(${r},${g},${b},0.28)" stroke-width="34" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M 790 155 L 905 235 L 965 190 L 1125 410" fill="none" stroke="${accent}" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
        <polygon points="1158,452 1084,424 1142,368" fill="${accent}"/>
        <circle cx="965" cy="190" r="14" fill="#FFFFFF" stroke="${accent}" stroke-width="6"/>
      </g>`
    case 'up_breakout':
      return `
      <g opacity="0.96">
        <path d="M 790 420 L 905 330 L 970 370 L 1125 160" fill="none" stroke="rgba(${r},${g},${b},0.28)" stroke-width="34" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M 790 420 L 905 330 L 970 370 L 1125 160" fill="none" stroke="${accent}" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
        <polygon points="1158,120 1086,154 1144,204" fill="${accent}"/>
        <circle cx="970" cy="370" r="14" fill="#FFFFFF" stroke="${accent}" stroke-width="6"/>
      </g>`
    case 'split_question':
      return `
      <g>
        <circle cx="1030" cy="278" r="175" fill="rgba(${r},${g},${b},0.10)" stroke="rgba(${r},${g},${b},0.42)" stroke-width="6"/>
        <circle cx="1030" cy="278" r="122" fill="rgba(10,12,18,0.55)" stroke="rgba(255,255,255,0.16)" stroke-width="2"/>
        <text x="1030" y="346" text-anchor="middle" font-family="Arial Black, Segoe UI, Helvetica Neue, Arial, sans-serif" font-size="210" font-weight="900" fill="${accent}" opacity="0.95">?</text>
      </g>`
    case 'gauge_arc':
      return `
      <g>
        <path d="M 885 370 A 150 150 0 0 1 1185 370" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="26" stroke-linecap="round"/>
        <path d="M 885 370 A 150 150 0 0 1 1085 232" fill="none" stroke="${accent}" stroke-width="26" stroke-linecap="round"/>
        <line x1="1035" y1="370" x2="1115" y2="255" stroke="#FFFFFF" stroke-width="10" stroke-linecap="round"/>
        <circle cx="1035" cy="370" r="16" fill="#FFFFFF"/>
      </g>`
    case 'verdict_bar':
    default:
      return `
      <g>
        <rect x="880" y="138" width="290" height="310" rx="28" fill="rgba(10,13,20,0.68)" stroke="rgba(${r},${g},${b},0.55)" stroke-width="3"/>
        <rect x="920" y="330" width="46" height="80" rx="8" fill="rgba(255,255,255,0.22)"/>
        <rect x="998" y="255" width="46" height="155" rx="8" fill="rgba(255,255,255,0.45)"/>
        <rect x="1076" y="178" width="46" height="232" rx="8" fill="${accent}"/>
      </g>`
  }
}

export function badgeTextColor(hex: string): '#FFFFFF' | '#05070B' {
  const { r, g, b } = hexZuRgb(validHex(hex, '#10B981'))
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  return lum < 0.48 ? '#FFFFFF' : '#05070B'
}

const WARNING_WORDS_RE = /\b(?:TRAP|BURN|CRASH|RISK|RISKY|AVOID|BUBBLE|DEAD|FALL|LOSS|DROP|DANGER|OVERPRICED|WAIT)\b/i
const BULLISH_WORDS_RE = /\b(?:BUY|GIFT|SURGE|BOOM|MOAT|WIN|UP|RICH|KING|UNSTOPPABLE|CHEAP|HIDDEN|ROCKET)\b/i

export function zeilenFarbe(line: string, idx: number, totalLines: number, accent: string): string {
  if (WARNING_WORDS_RE.test(line) && (totalLines === 1 || idx === totalLines - 1)) {
    return '#FF3B30'
  }
  if (totalLines >= 2 && idx === totalLines - 1) {
    if (BULLISH_WORDS_RE.test(line) && accent.toLowerCase() === '#ef4444') return '#22C55E'
    return accent
  }
  return '#FFFFFF'
}

export function resolveThumbnailLayout(konzept: ThumbnailKonzept, hasAiBackground: boolean): ThumbnailLayout {
  if (!hasAiBackground) return 'hero_right'
  if (konzept.layout === 'hero_right' || konzept.layout === 'split_vs' || konzept.layout === 'bottom_monument') {
    return konzept.layout
  }
  if (konzept.variante === 'B') return 'split_vs'
  if (konzept.variante === 'C') return 'bottom_monument'
  return 'hero_right'
}

type LogoTileMode = 'dark' | 'light' | 'dark_glass'
type GeladenesLogo = { buffer: Buffer; tileMode: LogoTileMode; size: number }

async function ladeLogoBuffer(
  src: string | null | undefined,
  ticker?: string | null,
  targetSize = 310,
): Promise<GeladenesLogo | null> {
  const cleanTicker = (ticker ?? '').replace(/[^A-Z0-9]/gi, '').toUpperCase()
  const kandidaten: string[] = []
  if (cleanTicker) {
    // 512px transparentes Logo zuerst (gestochen scharf für riesige 350–390px Medaillons!)
    kandidaten.push(`https://companiesmarketcap.com/img/company-logos/512/${cleanTicker}.png`)
  }
  if (src?.trim()) {
    const rawSrc = src.trim()
    if (rawSrc.startsWith('/api/youtube/logo?')) {
      const upstream = originaleLogoQuelle(rawSrc)
      if (upstream && /^https?:\/\//i.test(upstream)) kandidaten.push(upstream)
    } else if (!rawSrc.startsWith('blob:')) {
      kandidaten.push(rawSrc)
    }
  }
  if (cleanTicker) {
    kandidaten.push(
      `https://static2.finnhub.io/file/publicdatany/finnhubimage/stock_logo/${cleanTicker}.png`,
      path.join(process.cwd(), 'public', 'youtube-logos', `${cleanTicker}.png`),
      path.join(process.cwd(), 'public', 'youtube-logos', `${cleanTicker}.webp`),
      `https://companiesmarketcap.com/img/company-logos/256/${cleanTicker}.png`,
    )
  }

  for (const k of [...new Set(kandidaten)]) {
    try {
      let raw: Buffer | null = null
      if (/^https?:\/\//i.test(k)) {
        const res = await fetch(k, { redirect: 'follow', signal: AbortSignal.timeout(5000) })
        if (!res.ok) continue
        const typ = (res.headers.get('content-type') ?? '').toLowerCase()
        if (typ && !typ.includes('image') && !typ.includes('octet-stream')) continue
        const buf = Buffer.from(await res.arrayBuffer())
        if (buf.length > 500 && buf.length < 4_000_000) raw = buf
      } else if (existsSync(k)) {
        raw = await fs.readFile(k)
      } else {
        const rel = path.resolve(process.cwd(), k)
        if (existsSync(rel)) raw = await fs.readFile(rel)
      }
      if (!raw) continue
      const resized = await sharp(raw)
        .resize(targetSize, targetSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .ensureAlpha()
        .png()
        .toBuffer()
      const stats = await sharp(resized).stats()
      const alphaMean = stats.channels[3]?.mean ?? 255
      const rgbMean = ((stats.channels[0]?.mean ?? 255) + (stats.channels[1]?.mean ?? 255) + (stats.channels[2]?.mean ?? 255)) / 3
      let tileMode: LogoTileMode = 'dark_glass'
      if (alphaMean > 240 && rgbMean < 95) {
        tileMode = 'dark'
      } else if (alphaMean < 245 && rgbMean < 95) {
        tileMode = 'light'
      }
      return { buffer: resized, tileMode, size: targetSize }
    } catch {
      /* nächsten Logo-Kandidaten testen */
    }
  }
  return null
}

function renderMedallionSvg(opts: {
  x: number
  y: number
  size: number
  rx: number
  tileMode: LogoTileMode
  borderHex: string
  auraHex: string
}): string {
  const { x, y, size, rx, tileMode, borderHex, auraHex } = opts
  const cx = x + size / 2
  const cy = y + size / 2
  const { r, g, b } = hexZuRgb(auraHex)
  const bgFill =
    tileMode === 'light'
      ? 'url(#medallionWhite)'
      : tileMode === 'dark'
        ? '#0A0D14'
        : 'rgba(13,18,28,0.92)'

  return `
  <defs>
    <radialGradient id="medallionAura" cx="${cx}" cy="${cy}" r="${Math.round(size * 0.88)}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="rgba(${r},${g},${b},0.68)"/>
      <stop offset="52%" stop-color="rgba(${r},${g},${b},0.22)"/>
      <stop offset="100%" stop-color="rgba(${r},${g},${b},0)"/>
    </radialGradient>
    <linearGradient id="medallionWhite" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="100%" stop-color="#E8EDF5"/>
    </linearGradient>
  </defs>
  <circle cx="${cx}" cy="${cy}" r="${Math.round(size * 0.88)}" fill="url(#medallionAura)"/>
  <rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${rx}" fill="${bgFill}" stroke="${borderHex}" stroke-width="8" filter="url(#logoShadow)"/>
  <rect x="${x + 6}" y="${y + 6}" width="${size - 12}" height="${size - 12}" rx="${Math.max(12, rx - 6)}" fill="none" stroke="rgba(255,255,255,0.26)" stroke-width="2"/>`
}

function renderOutlinedLinesSvg(opts: {
  lines: string[]
  x: number
  startY: number
  fontSize: number
  lineHeight: number
  accent: string
  anchor?: 'start' | 'middle'
  strokeWidth?: number
  customColors?: string[]
}): string {
  const { lines, x, startY, fontSize, lineHeight, accent, anchor = 'start', strokeWidth = 22, customColors } = opts
  return lines
    .map((line, idx) => {
      const y = startY + idx * lineHeight
      const fill = customColors?.[idx] ?? zeilenFarbe(line, idx, lines.length, accent)
      const escaped = escXml(line)
      return [
        `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Arial Black, Segoe UI, Helvetica Neue, Arial, sans-serif" font-size="${fontSize}" font-weight="900" letter-spacing="-3" fill="#04060A" stroke="#04060A" stroke-width="${strokeWidth}" stroke-linejoin="round" filter="url(#txtShadow)">${escaped}</text>`,
        `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Arial Black, Segoe UI, Helvetica Neue, Arial, sans-serif" font-size="${fontSize}" font-weight="900" letter-spacing="-3" fill="${fill}">${escaped}</text>`,
      ].join('\n')
    })
    .join('\n')
}

function baueOverlaySvg(opts: {
  kontext: ThumbnailKontext
  konzept: ThumbnailKonzept
  logo: GeladenesLogo | null
  hasAiBackground: boolean
  layout: ThumbnailLayout
}): string {
  const { kontext, konzept, logo, hasAiBackground, layout } = opts
  const hasLogo = Boolean(logo)
  const tileMode = logo?.tileMode ?? 'light'
  const accent = validHex(
    konzept.accentColor,
    konzept.variante === 'A' ? '#FF3B30' : konzept.variante === 'B' ? '#22C55E' : '#FACC15',
  )
  const subBadge = (konzept.subBadge ?? '').trim().toUpperCase().slice(0, 18)

  const tickerText =
    kontext.modus === 'aktienduell' && kontext.tickerB
      ? `${kontext.ticker} VS ${kontext.tickerB}`
      : kontext.modus === 'quarterly_earnings' && kontext.quarterLabel
        ? `${kontext.ticker} · ${kontext.quarterLabel.toUpperCase()}`
        : `$${kontext.ticker}`

  const lines = teileHeadlineInZeilen(konzept.headline)
  const maxChars = Math.max(...lines.map((l) => l.length), 5)

  // ════════════════════════════════════════════════════════════════════════
  // LAYOUT B: 50/50 ROT-VS-GRÜN SPLIT MIT RIESIGEM LOGO IN DER MITTE!
  // ════════════════════════════════════════════════════════════════════════
  if (layout === 'split_vs' && hasAiBackground) {
    const leftLabel = (konzept.splitLeft || subBadge || 'RISK').trim().toUpperCase().slice(0, 10)
    const rightLabel = (konzept.splitRight || '+GROWTH').trim().toUpperCase().slice(0, 10)
    const medSize = 350
    const medX = Math.round((THUMBNAIL_WIDTH - medSize) / 2) // 465
    const medY = 122
    const leftFont = Math.min(104, Math.max(66, Math.round(350 / (Math.max(leftLabel.length, 4) * 0.62))))
    const rightFont = Math.min(104, Math.max(66, Math.round(350 / (Math.max(rightLabel.length, 4) * 0.62))))
    const bottomText = lines.join(' ')
    const botFont = Math.min(104, Math.max(70, Math.round(760 / (Math.max(bottomText.length, 6) * 0.62))))

    return `<svg width="${THUMBNAIL_WIDTH}" height="${THUMBNAIL_HEIGHT}" viewBox="0 0 ${THUMBNAIL_WIDTH} ${THUMBNAIL_HEIGHT}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="redHalf" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="rgba(220,38,38,0.88)"/>
      <stop offset="58%" stop-color="rgba(127,29,29,0.72)"/>
      <stop offset="100%" stop-color="rgba(24,5,8,0.92)"/>
    </linearGradient>
    <linearGradient id="greenHalf" x1="100%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="rgba(22,163,74,0.88)"/>
      <stop offset="58%" stop-color="rgba(20,83,45,0.68)"/>
      <stop offset="100%" stop-color="rgba(4,18,11,0.94)"/>
    </linearGradient>
    <linearGradient id="safeCorner" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="rgba(0,0,0,0)"/>
      <stop offset="68%" stop-color="rgba(0,0,0,0.08)"/>
      <stop offset="100%" stop-color="rgba(4,6,10,0.88)"/>
    </linearGradient>
    <clipPath id="clipLeft"><polygon points="0,0 676,0 604,720 0,720"/></clipPath>
    <clipPath id="clipRight"><polygon points="676,0 1280,0 1280,720 604,720"/></clipPath>
    <filter id="txtShadow" x="-15%" y="-20%" width="140%" height="150%">
      <feDropShadow dx="0" dy="8" stdDeviation="11" flood-color="rgba(0,0,0,0.92)"/>
    </filter>
    <filter id="logoShadow" x="-22%" y="-22%" width="148%" height="148%">
      <feDropShadow dx="0" dy="14" stdDeviation="18" flood-color="rgba(0,0,0,0.82)"/>
    </filter>
    <filter id="glowLine" x="-50%" y="-10%" width="200%" height="120%">
      <feGaussianBlur stdDeviation="8" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>

  <!-- Starkes 50/50 Rot-vs-Grün Kontrastfeld -->
  <rect width="${THUMBNAIL_WIDTH}" height="${THUMBNAIL_HEIGHT}" fill="url(#redHalf)" clip-path="url(#clipLeft)"/>
  <rect width="${THUMBNAIL_WIDTH}" height="${THUMBNAIL_HEIGHT}" fill="url(#greenHalf)" clip-path="url(#clipRight)"/>

  <!-- Subtile Trendpfeile in beiden Hälften (links abfallend, rechts steigend) -->
  <path d="M 48 115 L 185 215 L 255 180 L 420 390" fill="none" stroke="rgba(255,90,90,0.34)" stroke-width="22" stroke-linecap="round" stroke-linejoin="round" clip-path="url(#clipLeft)"/>
  <path d="M 850 385 L 995 245 L 1060 285 L 1220 95" fill="none" stroke="rgba(74,222,128,0.40)" stroke-width="22" stroke-linecap="round" stroke-linejoin="round" clip-path="url(#clipRight)"/>
  <polygon points="1248,68 1175,92 1226,142" fill="rgba(74,222,128,0.46)" clip-path="url(#clipRight)"/>

  <!-- Leuchtende Diagonale Trennlinie -->
  <line x1="676" y1="0" x2="604" y2="720" stroke="#FACC15" stroke-width="14" opacity="0.65" filter="url(#glowLine)"/>
  <line x1="676" y1="0" x2="604" y2="720" stroke="#FFFFFF" stroke-width="5"/>

  <!-- Unten dunkler machen (Safe Zone unten rechts + Anker für Bottom-Text) -->
  <rect width="${THUMBNAIL_WIDTH}" height="${THUMBNAIL_HEIGHT}" fill="url(#safeCorner)"/>

  <!-- RIESIGES zentrales Firmenlogo-Medaillon -->
  ${
    hasLogo
      ? renderMedallionSvg({ x: medX, y: medY, size: medSize, rx: 58, tileMode, borderHex: '#FACC15', auraHex: '#FACC15' })
      : `<rect x="470" y="195" width="340" height="150" rx="34" fill="rgba(8,11,18,0.92)" stroke="#FACC15" stroke-width="7" filter="url(#logoShadow)"/>
  <text x="640" y="294" text-anchor="middle" font-family="Arial Black, sans-serif" font-size="76" font-weight="900" fill="#FFFFFF">${escXml(tickerText)}</text>`
  }

  <!-- Links: Roter Risiko-Schockwert -->
  <text x="232" y="330" text-anchor="middle" font-family="Arial Black, Segoe UI, Helvetica Neue, Arial, sans-serif" font-size="${leftFont}" font-weight="900" letter-spacing="-2" fill="#04060A" stroke="#04060A" stroke-width="20" stroke-linejoin="round" filter="url(#txtShadow)">${escXml(leftLabel)}</text>
  <text x="232" y="330" text-anchor="middle" font-family="Arial Black, Segoe UI, Helvetica Neue, Arial, sans-serif" font-size="${leftFont}" font-weight="900" letter-spacing="-2" fill="#FFFFFF">${escXml(leftLabel)}</text>

  <!-- Rechts oben: Grüner Wachstums-Katalysator -->
  <text x="1048" y="330" text-anchor="middle" font-family="Arial Black, Segoe UI, Helvetica Neue, Arial, sans-serif" font-size="${rightFont}" font-weight="900" letter-spacing="-2" fill="#04060A" stroke="#04060A" stroke-width="20" stroke-linejoin="round" filter="url(#txtShadow)">${escXml(rightLabel)}</text>
  <text x="1048" y="330" text-anchor="middle" font-family="Arial Black, Segoe UI, Helvetica Neue, Arial, sans-serif" font-size="${rightFont}" font-weight="900" letter-spacing="-2" fill="#FFFFFF">${escXml(rightLabel)}</text>

  <!-- Unten mittig-links: knallige 2–3 Wort Entscheidungsfrage (Safe Zone rechts unten frei!) -->
  ${renderOutlinedLinesSvg({
    lines: [bottomText],
    x: 520,
    startY: 648,
    fontSize: botFont,
    lineHeight: botFont,
    accent: '#FACC15',
    anchor: 'middle',
    strokeWidth: 22,
    customColors: ['#FACC15'],
  })}
</svg>`
  }

  // ════════════════════════════════════════════════════════════════════════
  // LAYOUT C: GOLD & EMERALD BULLISH SPOTLIGHT (Riesiges Logo + Aufwärtspfeil!)
  // ════════════════════════════════════════════════════════════════════════
  if (layout === 'bottom_monument' && hasAiBackground) {
    const medSize = 390
    const medX = 818
    const medY = 122
    const fontSize =
      lines.length === 1
        ? Math.min(148, Math.max(88, Math.round(690 / (maxChars * 0.62))))
        : Math.min(142, Math.max(92, Math.round(690 / (maxChars * 0.62))))
    const lineHeight = Math.round(fontSize * 1.01)
    const blockH = (subBadge ? 84 : 0) + lines.length * lineHeight
    const blockTop = Math.max(110, Math.round(372 - blockH / 2))
    const subPillW = subBadge ? Math.max(200, subBadge.length * 26 + 58) : 0
    const headlineStartY = (subBadge ? blockTop + 82 : blockTop) + fontSize - 10
    const bullAccent = '#FACC15'

    return `<svg width="${THUMBNAIL_WIDTH}" height="${THUMBNAIL_HEIGHT}" viewBox="0 0 ${THUMBNAIL_WIDTH} ${THUMBNAIL_HEIGHT}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="bullGlow" cx="1010" cy="310" r="620" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="rgba(16,185,129,0.62)"/>
      <stop offset="48%" stop-color="rgba(250,204,21,0.20)"/>
      <stop offset="100%" stop-color="rgba(6,10,18,0.0)"/>
    </radialGradient>
    <linearGradient id="leftDark" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="rgba(4,10,16,0.90)"/>
      <stop offset="48%" stop-color="rgba(4,10,16,0.62)"/>
      <stop offset="76%" stop-color="rgba(4,10,16,0.08)"/>
      <stop offset="100%" stop-color="rgba(4,10,16,0.0)"/>
    </linearGradient>
    <linearGradient id="safeBottom" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="rgba(0,0,0,0)"/>
      <stop offset="74%" stop-color="rgba(0,0,0,0)"/>
      <stop offset="100%" stop-color="rgba(4,6,10,0.82)"/>
    </linearGradient>
    <linearGradient id="surgeGrad" x1="0%" y1="100%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#10B981"/>
      <stop offset="100%" stop-color="#FACC15"/>
    </linearGradient>
    <filter id="txtShadow" x="-15%" y="-20%" width="140%" height="150%">
      <feDropShadow dx="0" dy="9" stdDeviation="12" flood-color="rgba(0,0,0,0.92)"/>
    </filter>
    <filter id="logoShadow" x="-22%" y="-22%" width="148%" height="148%">
      <feDropShadow dx="0" dy="14" stdDeviation="20" flood-color="rgba(0,0,0,0.78)"/>
    </filter>
    <filter id="lineGlow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="12" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>

  <rect width="${THUMBNAIL_WIDTH}" height="${THUMBNAIL_HEIGHT}" fill="url(#bullGlow)"/>
  <rect width="${THUMBNAIL_WIDTH}" height="${THUMBNAIL_HEIGHT}" fill="url(#leftDark)"/>
  <rect width="${THUMBNAIL_WIDTH}" height="${THUMBNAIL_HEIGHT}" fill="url(#safeBottom)"/>
  <rect x="0" y="0" width="12" height="${THUMBNAIL_HEIGHT}" fill="#22C55E"/>

  <!-- Steiler leuchtender Aufwärtspfeil hinter dem Riesen-Logo -->
  <path d="M 520 555 L 740 420 L 840 455 L 1185 112" fill="none" stroke="url(#surgeGrad)" stroke-width="26" stroke-linecap="round" stroke-linejoin="round" filter="url(#lineGlow)"/>
  <polygon points="1225,74 1142,102 1196,158" fill="#FACC15" filter="url(#lineGlow)"/>

  <!-- RIESIGES Firmenlogo-Medaillon rechts -->
  ${
    hasLogo
      ? renderMedallionSvg({ x: medX, y: medY, size: medSize, rx: 60, tileMode, borderHex: '#22C55E', auraHex: '#22C55E' })
      : `<rect x="62" y="54" width="210" height="68" rx="16" fill="rgba(8,11,18,0.88)" stroke="#22C55E" stroke-width="3"/>
  <text x="167" y="99" text-anchor="middle" font-family="Arial Black, sans-serif" font-size="32" font-weight="900" fill="#FFFFFF">${escXml(tickerText)}</text>`
  }

  ${
    subBadge
      ? `<rect x="62" y="${blockTop}" width="${subPillW}" height="68" rx="14" fill="#22C55E" filter="url(#txtShadow)"/>
  <text x="${62 + subPillW / 2}" y="${blockTop + 47}" text-anchor="middle" font-family="Arial Black, Segoe UI, Helvetica Neue, Arial, sans-serif" font-size="35" font-weight="900" letter-spacing="0.5" fill="#05070B">${escXml(subBadge)}</text>`
      : ''
  }

  ${renderOutlinedLinesSvg({
    lines,
    x: 62,
    startY: headlineStartY,
    fontSize,
    lineHeight,
    accent: bullAccent,
    strokeWidth: 24,
    customColors: lines.length >= 2 ? ['#FFFFFF', bullAccent] : ['#FFFFFF'],
  })}
</svg>`
  }

  // ════════════════════════════════════════════════════════════════════════
  // LAYOUT A: hero_right (RED SHOCK / LOSS AVERSION — Riesiges Logo rechts!)
  // ════════════════════════════════════════════════════════════════════════
  const medSize = 390
  const medX = 818
  const medY = 122
  const maxHeadlineWidth = hasAiBackground ? 690 : 760
  const fontSize =
    lines.length === 1
      ? Math.min(152, Math.max(88, Math.round(maxHeadlineWidth / (maxChars * 0.62))))
      : Math.min(144, Math.max(92, Math.round(maxHeadlineWidth / (maxChars * 0.62))))
  const lineHeight = Math.round(fontSize * 1.01)
  const blockH = (subBadge ? 84 : 0) + lines.length * lineHeight
  const blockTop = Math.max(110, Math.round(372 - blockH / 2))
  const subPillW = subBadge ? Math.max(200, subBadge.length * 26 + 58) : 0
  const headlineStartY = (subBadge ? blockTop + 82 : blockTop) + fontSize - 10

  // Fallback-Modus (ohne AI-Hintergrund, für Unit-Tests): dunkle ruhige Safe-Zone unten rechts!
  const shockColor = '#FACC15'
  const redAccent = validHex(accent, '#EF4444')
  const { r, g, b } = hexZuRgb(redAccent)

  return `<svg width="${THUMBNAIL_WIDTH}" height="${THUMBNAIL_HEIGHT}" viewBox="0 0 ${THUMBNAIL_WIDTH} ${THUMBNAIL_HEIGHT}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="redBurst" cx="1010" cy="300" r="610" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="rgba(${r},${g},${b},${hasAiBackground ? '0.68' : '0.32'})"/>
      <stop offset="50%" stop-color="rgba(${r},${g},${b},${hasAiBackground ? '0.24' : '0.10'})"/>
      <stop offset="100%" stop-color="rgba(6,8,12,0)"/>
    </radialGradient>
    <linearGradient id="scrimLeft" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="rgba(5,7,11,${hasAiBackground ? '0.90' : '0.92'})"/>
      <stop offset="48%" stop-color="rgba(5,7,11,${hasAiBackground ? '0.62' : '0.78'})"/>
      <stop offset="76%" stop-color="rgba(5,7,11,${hasAiBackground ? '0.08' : '0.34'})"/>
      <stop offset="100%" stop-color="rgba(5,7,11,0.0)"/>
    </linearGradient>
    <linearGradient id="vignetteBottom" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="rgba(0,0,0,0.10)"/>
      <stop offset="72%" stop-color="rgba(0,0,0,0.0)"/>
      <stop offset="100%" stop-color="rgba(4,6,10,0.88)"/>
    </linearGradient>
    <filter id="txtShadow" x="-15%" y="-20%" width="140%" height="150%">
      <feDropShadow dx="0" dy="9" stdDeviation="12" flood-color="rgba(0,0,0,0.92)"/>
    </filter>
    <filter id="logoShadow" x="-22%" y="-22%" width="148%" height="148%">
      <feDropShadow dx="0" dy="14" stdDeviation="20" flood-color="rgba(0,0,0,0.80)"/>
    </filter>
    <filter id="crashGlow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="11" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>

  <rect width="${THUMBNAIL_WIDTH}" height="${THUMBNAIL_HEIGHT}" fill="url(#redBurst)"/>
  <rect width="${THUMBNAIL_WIDTH}" height="${THUMBNAIL_HEIGHT}" fill="url(#scrimLeft)"/>
  <rect width="${THUMBNAIL_WIDTH}" height="${THUMBNAIL_HEIGHT}" fill="url(#vignetteBottom)"/>
  <rect x="0" y="0" width="12" height="${THUMBNAIL_HEIGHT}" fill="${redAccent}"/>

  ${
    hasAiBackground
      ? `<path d="M 555 135 L 775 275 L 860 220 L 1175 478" fill="none" stroke="${redAccent}" stroke-width="24" stroke-linecap="round" stroke-linejoin="round" opacity="0.92" filter="url(#crashGlow)"/>
  <polygon points="1216,515 1134,492 1192,430" fill="${redAccent}" filter="url(#crashGlow)"/>`
      : visualCueSvg(konzept.visualCue, redAccent)
  }

  <!-- RIESIGES Firmenlogo-Medaillon rechts (oder Ticker-Pill falls kein Logo ladbar) -->
  ${
    hasLogo
      ? renderMedallionSvg({ x: medX, y: medY, size: medSize, rx: 60, tileMode, borderHex: redAccent, auraHex: redAccent })
      : `<rect x="62" y="54" width="210" height="68" rx="16" fill="rgba(8,11,18,0.88)" stroke="rgba(255,255,255,0.28)" stroke-width="3"/>
  <text x="167" y="99" text-anchor="middle" font-family="Arial Black, sans-serif" font-size="32" font-weight="900" fill="#FFFFFF">${escXml(tickerText)}</text>`
  }

  ${
    subBadge
      ? `<rect x="62" y="${blockTop}" width="${subPillW}" height="68" rx="14" fill="${redAccent}" filter="url(#txtShadow)"/>
  <text x="${62 + subPillW / 2}" y="${blockTop + 47}" text-anchor="middle" font-family="Arial Black, Segoe UI, Helvetica Neue, Arial, sans-serif" font-size="35" font-weight="900" letter-spacing="0.5" fill="${badgeTextColor(redAccent)}">${escXml(subBadge)}</text>`
      : ''
  }

  ${renderOutlinedLinesSvg({
    lines,
    x: 62,
    startY: headlineStartY,
    fontSize,
    lineHeight,
    accent: shockColor,
    strokeWidth: 24,
    customColors: lines.length >= 2 ? ['#FFFFFF', shockColor] : ['#FFFFFF'],
  })}
</svg>`
}

/**
 * Rendert ein fertiges 1280×720 Thumbnail (PNG, bei Bedarf komprimiertes PNG/JPEG < 2 MB).
 */
export async function rendereThumbnailBild(opts: {
  kontext: ThumbnailKontext
  konzept: ThumbnailKonzept
  backgroundBuffer?: Buffer | null
}): Promise<{ buffer: Buffer; bytes: number; mimeType: 'image/png' | 'image/jpeg'; breite: 1280; hoehe: 720 }> {
  const accent = validHex(
    opts.konzept.accentColor,
    opts.konzept.variante === 'A' ? '#EF4444' : opts.konzept.variante === 'B' ? '#F59E0B' : '#10B981',
  )

  const hasAiBackground = Boolean(opts.backgroundBuffer?.length)
  const layout = resolveThumbnailLayout(opts.konzept, hasAiBackground)
  const cropW = Math.round(THUMBNAIL_WIDTH * 1.07)
  const cropH = Math.round(THUMBNAIL_HEIGHT * 1.07)
  const baseBg = hasAiBackground
    ? await sharp(opts.backgroundBuffer!)
        .resize(cropW, cropH, { fit: 'cover', position: 'centre' })
        .extract({
          left: Math.round((cropW - THUMBNAIL_WIDTH) / 2),
          top: Math.round((cropH - THUMBNAIL_HEIGHT) / 2),
          width: THUMBNAIL_WIDTH,
          height: THUMBNAIL_HEIGHT,
        })
        .toBuffer()
    : await sharp(erzeugeEditorialBackdropSvg(accent, opts.konzept.variante))
        .resize(THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT)
        .png()
        .toBuffer()

  const targetLogoSize = layout === 'split_vs' && hasAiBackground ? 286 : 318
  const logo = hasAiBackground
    ? await ladeLogoBuffer(opts.kontext.logoPathOrUrl, opts.kontext.ticker, targetLogoSize)
    : null
  const overlaySvg = Buffer.from(
    baueOverlaySvg({
      kontext: opts.kontext,
      konzept: opts.konzept,
      logo,
      hasAiBackground,
      layout,
    }),
    'utf8',
  )

  const composites: sharp.OverlayOptions[] = [{ input: overlaySvg, top: 0, left: 0 }]
  if (logo && hasAiBackground) {
    if (layout === 'split_vs') {
      composites.push({ input: logo.buffer, top: 154, left: Math.round((THUMBNAIL_WIDTH - logo.size) / 2) })
    } else {
      composites.push({ input: logo.buffer, top: 158, left: 854 })
    }
  }

  const pipeline = sharp(baseBg).composite(composites)
  let outBuf = await pipeline.clone().png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer()
  let mimeType: 'image/png' | 'image/jpeg' = 'image/png'

  if (outBuf.length > THUMBNAIL_SAFE_TARGET_BYTES) {
    outBuf = await pipeline.clone().png({ palette: true, quality: 92, compressionLevel: 9 }).toBuffer()
  }
  if (outBuf.length > THUMBNAIL_SAFE_TARGET_BYTES) {
    outBuf = await pipeline.clone().jpeg({ quality: 90, mozjpeg: true }).toBuffer()
    mimeType = 'image/jpeg'
  }

  return {
    buffer: outBuf,
    bytes: outBuf.length,
    mimeType,
    breite: THUMBNAIL_WIDTH,
    hoehe: THUMBNAIL_HEIGHT,
  }
}
