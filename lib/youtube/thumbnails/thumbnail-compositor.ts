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
import {
  THUMBNAIL_HEIGHT,
  THUMBNAIL_SAFE_TARGET_BYTES,
  THUMBNAIL_WIDTH,
  type ThumbnailKontext,
  type ThumbnailKonzept,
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

async function ladeLogoBuffer(src: string | null | undefined): Promise<Buffer | null> {
  if (!src) return null
  const clean = src.trim()
  if (!clean || clean.startsWith('blob:')) return null
  try {
    let raw: Buffer | null = null
    if (/^https?:\/\//i.test(clean)) {
      const res = await fetch(clean, { signal: AbortSignal.timeout(4500) })
      if (!res.ok) return null
      const buf = Buffer.from(await res.arrayBuffer())
      if (buf.length > 0 && buf.length < 4_000_000) raw = buf
    } else if (existsSync(clean)) {
      raw = await fs.readFile(clean)
    } else {
      const rel = path.resolve(process.cwd(), clean)
      if (existsSync(rel)) raw = await fs.readFile(rel)
    }
    if (!raw) return null
    return await sharp(raw)
      .resize(44, 44, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer()
  } catch {
    return null
  }
}

function baueOverlaySvg(opts: {
  kontext: ThumbnailKontext
  konzept: ThumbnailKonzept
  hasLogo: boolean
}): string {
  const { kontext, konzept, hasLogo } = opts
  const accent = validHex(
    konzept.accentColor,
    konzept.variante === 'A' ? '#EF4444' : konzept.variante === 'B' ? '#F59E0B' : '#10B981',
  )
  const { r, g, b } = hexZuRgb(accent)

  const tickerText =
    kontext.modus === 'aktienduell' && kontext.tickerB
      ? `${kontext.ticker} VS ${kontext.tickerB}`
      : kontext.modus === 'quarterly_earnings' && kontext.quarterLabel
        ? `${kontext.ticker} · ${kontext.quarterLabel.toUpperCase()}`
        : `$${kontext.ticker}`

  const lines = teileHeadlineInZeilen(konzept.headline)
  const maxChars = Math.max(...lines.map((l) => l.length), 6)
  // Dynamische Schriftgröße: maximal groß für 160x90 px Mobile-Lesbarkeit ohne Überlauf über x=840
  const baseFontSize =
    lines.length === 1
      ? Math.min(148, Math.max(88, Math.round(780 / (maxChars * 0.66))))
      : Math.min(132, Math.max(84, Math.round(770 / (maxChars * 0.66))))
  const lineHeight = Math.round(baseFontSize * 1.06)

  const subBadge = (konzept.subBadge ?? '').trim().toUpperCase().slice(0, 18)
  const pillWidth = Math.max(150, tickerText.length * 16 + (hasLogo ? 82 : 42))
  const subPillWidth = subBadge ? Math.max(150, subBadge.length * 22 + 48) : 0

  const headlineStartY = subBadge ? (lines.length === 1 ? 430 : 375) : lines.length === 1 ? 410 : 340
  const tickerTextX = hasLogo ? 128 : 90

  const lineSvg = lines
    .map((line, idx) => {
      const y = headlineStartY + idx * lineHeight
      // Bei 2 Zeilen: 1. Zeile strahlendes Weiß, 2. Zeile knallige Akzentfarbe (maximaler Kontrast).
      const fill = lines.length >= 2 && idx === lines.length - 1 ? accent : '#FFFFFF'
      return `<text x="72" y="${y}" font-family="Arial Black, Segoe UI, Helvetica Neue, Arial, sans-serif" font-size="${baseFontSize}" font-weight="900" letter-spacing="-2" fill="${fill}" filter="url(#txtShadow)">${escXml(line)}</text>`
    })
    .join('\n')

  return `<svg width="${THUMBNAIL_WIDTH}" height="${THUMBNAIL_HEIGHT}" viewBox="0 0 ${THUMBNAIL_WIDTH} ${THUMBNAIL_HEIGHT}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="scrimLeft" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="rgba(6,8,12,0.93)"/>
      <stop offset="52%" stop-color="rgba(6,8,12,0.78)"/>
      <stop offset="78%" stop-color="rgba(6,8,12,0.34)"/>
      <stop offset="100%" stop-color="rgba(6,8,12,0.22)"/>
    </linearGradient>
    <linearGradient id="vignetteBottom" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="rgba(0,0,0,0.28)"/>
      <stop offset="30%" stop-color="rgba(0,0,0,0)"/>
      <stop offset="76%" stop-color="rgba(0,0,0,0)"/>
      <stop offset="100%" stop-color="rgba(0,0,0,0.58)"/>
    </linearGradient>
    <filter id="txtShadow" x="-10%" y="-15%" width="130%" height="145%">
      <feDropShadow dx="0" dy="8" stdDeviation="10" flood-color="rgba(0,0,0,0.88)"/>
    </filter>
  </defs>

  <rect width="${THUMBNAIL_WIDTH}" height="${THUMBNAIL_HEIGHT}" fill="url(#scrimLeft)"/>
  <rect width="${THUMBNAIL_WIDTH}" height="${THUMBNAIL_HEIGHT}" fill="url(#vignetteBottom)"/>

  <!-- Vertikaler Kanal-Akzentstreifen links -->
  <rect x="0" y="0" width="14" height="${THUMBNAIL_HEIGHT}" fill="${accent}"/>

  <!-- Rechts oben: stark vereinfachtes Visual-Cue (Safe Zone unten rechts bleibt komplett frei!) -->
  ${visualCueSvg(konzept.visualCue, accent)}

  <!-- Top-Left Brand-Pill (Ticker / Logo) -->
  <rect x="68" y="54" width="${pillWidth}" height="64" rx="16" fill="rgba(12,15,24,0.86)" stroke="rgba(255,255,255,0.20)" stroke-width="2"/>
  <text x="${tickerTextX}" y="96" font-family="Segoe UI, Helvetica Neue, Arial, sans-serif" font-size="28" font-weight="800" letter-spacing="1" fill="#F8FAFC">${escXml(tickerText)}</text>

  <!-- Optionales Anker-Badge (z. B. -49.6% oder 7/10 MOAT) -->
  ${
    subBadge
      ? `<rect x="72" y="${headlineStartY - baseFontSize - 56}" width="${subPillWidth}" height="58" rx="12" fill="rgba(${r},${g},${b},0.96)"/>
  <text x="${72 + subPillWidth / 2}" y="${headlineStartY - baseFontSize - 16}" text-anchor="middle" font-family="Arial Black, Segoe UI, Helvetica Neue, Arial, sans-serif" font-size="30" font-weight="900" letter-spacing="0.5" fill="#07090D">${escXml(subBadge)}</text>`
      : ''
  }

  <!-- Gestochen scharfe 2–4 Wort Headline -->
  ${lineSvg}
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

  const baseBg = opts.backgroundBuffer?.length
    ? await sharp(opts.backgroundBuffer)
        .resize(THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT, { fit: 'cover', position: 'centre' })
        .toBuffer()
    : await sharp(erzeugeEditorialBackdropSvg(accent, opts.konzept.variante))
        .resize(THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT)
        .png()
        .toBuffer()

  const logoBuf = await ladeLogoBuffer(opts.kontext.logoPathOrUrl)
  const overlaySvg = Buffer.from(
    baueOverlaySvg({
      kontext: opts.kontext,
      konzept: opts.konzept,
      hasLogo: Boolean(logoBuf),
    }),
    'utf8',
  )

  const composites: sharp.OverlayOptions[] = [{ input: overlaySvg, top: 0, left: 0 }]
  if (logoBuf) {
    composites.push({ input: logoBuf, top: 64, left: 78 })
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
