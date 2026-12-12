/**
 * Dynamische Unternehmensfarben (Corporate Brand Colors) für „Head-to-Head Stock Duels“.
 * Browser- & Remotion-sicher (kein `server-only`, kein `node:*`).
 *
 * Garantiert:
 *  - Authentische Primär-/Sekundärfarben für bekannte Ticker + Sektor-/Hash-Fallback
 *  - Ausreichender Kontrast auf Clean Dark Background (#0A0A0C)
 *  - Automatische Kollisionsvermeidung, damit Ticker A und Ticker B im Duell immer klar unterscheidbar bleiben
 */

export const DUEL_DARK_BG = '#0A0A0C'

export const BRAND_COLOR_REGISTRY: Record<string, readonly string[]> = {
  // Big Tech & Cloud
  MSFT: ['#00A4EF', '#7FBA00', '#F25022'],
  GOOGL: ['#4285F4', '#34A853', '#FABB05'],
  GOOG: ['#4285F4', '#34A853', '#FABB05'],
  AAPL: ['#D8DEE9', '#94A3B8'],
  AMZN: ['#FF9900', '#38BDF8'],
  META: ['#3B82F6', '#06B6D4'],
  NVDA: ['#76B900', '#84CC16'],
  AMD: ['#ED1C24', '#F97316'],
  TSLA: ['#E82127', '#D8DEE9'],
  NFLX: ['#E50914', '#FB7185'],
  ORCL: ['#F80000', '#FB7185'],
  CRM: ['#00A1E0', '#38BDF8'],
  ADBE: ['#FF2B2B', '#F97316'],
  INTC: ['#0071C5', '#38BDF8'],
  AVGO: ['#CC092F', '#FB7185'],
  TSM: ['#E11D48', '#F43F5E'],
  ASML: ['#3B82F6', '#38BDF8'],
  SAP: ['#0FAAFF', '#F59E0B'],
  NOW: ['#62D84E', '#34D399'],
  INTU: ['#2CA01C', '#38BDF8'],
  QCOM: ['#3253DC', '#38BDF8'],
  TXN: ['#DC2626', '#F87171'],
  MU: ['#00A3E0', '#38BDF8'],
  AMAT: ['#38BDF8', '#22C55E'],
  LRCX: ['#22C55E', '#38BDF8'],
  KLAC: ['#38BDF8', '#60A5FA'],
  ANET: ['#38BDF8', '#F59E0B'],
  SNOW: ['#29B5E8', '#38BDF8'],
  CRWD: ['#F43F5E', '#FB7185'],
  PANW: ['#FA582D', '#FB923C'],
  FTNT: ['#EF4444', '#38BDF8'],
  PLTR: ['#CBD5E1', '#60A5FA'],
  ADSK: ['#22C55E', '#38BDF8'],
  SHOP: ['#95BF47', '#4ADE80'],
  SPOT: ['#1DB954', '#4ADE80'],
  UBER: ['#E2E8F0', '#94A3B8'],
  LYFT: ['#EC4899', '#F472B6'],
  ABNB: ['#FF5A5F', '#FB7185'],
  BKNG: ['#3B82F6', '#FACC15'],
  MELI: ['#FFE600', '#3B82F6'],
  BABA: ['#FF6A00', '#FB923C'],
  PDD: ['#EF4444', '#F97316'],
  SE: ['#F97316', '#EF4444'],

  // Payments, Financials & Data
  V: ['#2563EB', '#F7B600'],
  MA: ['#FF5F00', '#EB001B'],
  PYPL: ['#0070BA', '#38BDF8'],
  AXP: ['#2E77BC', '#38BDF8'],
  JPM: ['#3B82F6', '#A88B5A'],
  BAC: ['#E31837', '#2563EB'],
  GS: ['#7399C6', '#38BDF8'],
  'BRK.B': ['#C2A46D', '#60A5FA'],
  'BRK-B': ['#C2A46D', '#60A5FA'],
  'BRK.A': ['#C2A46D', '#60A5FA'],
  SPGI: ['#E11D48', '#FB7185'],
  MCO: ['#2563EB', '#38BDF8'],
  FICO: ['#2563EB', '#38BDF8'],
  MSCI: ['#38BDF8', '#22C55E'],
  BLK: ['#D8DEE9', '#F59E0B'],
  COIN: ['#3B82F6', '#38BDF8'],
  SQ: ['#22C55E', '#E2E8F0'],
  XYZ: ['#22C55E', '#E2E8F0'],
  HOOD: ['#22C55E', '#84CC16'],
  SOFI: ['#22D3EE', '#3B82F6'],
  NU: ['#A855F7', '#C084FC'],

  // Consumer, Retail & Luxury
  KO: ['#F40009', '#FB7185'],
  PEP: ['#2563EB', '#EF4444'],
  COST: ['#E31837', '#2563EB'],
  WMT: ['#0071CE', '#FFC220'],
  HD: ['#F96302', '#FB923C'],
  LOW: ['#2563EB', '#38BDF8'],
  SBUX: ['#00A862', '#34D399'],
  MCD: ['#FFC72C', '#DA291C'],
  DIS: ['#38BDF8', '#6366F1'],
  CMCSA: ['#F59E0B', '#38BDF8'],
  NKE: ['#F97316', '#E2E8F0'],
  CMG: ['#DC2626', '#F59E0B'],
  TGT: ['#EF4444', '#FB7185'],
  PG: ['#2563EB', '#38BDF8'],
  PM: ['#38BDF8', '#A88B5A'],
  MO: ['#E11D48', '#38BDF8'],
  LVMH: ['#D4AF37', '#F59E0B'],
  MC: ['#D4AF37', '#F59E0B'],
  RMS: ['#F37021', '#FB923C'],
  RACE: ['#DC2626', '#FACC15'],

  // Healthcare
  LLY: ['#E11D48', '#FB7185'],
  NVO: ['#2563EB', '#38BDF8'],
  UNH: ['#2563EB', '#38BDF8'],
  JNJ: ['#E11D48', '#FB7185'],
  ISRG: ['#3B82F6', '#38BDF8'],
  SYK: ['#F59E0B', '#38BDF8'],
  TMO: ['#EF4444', '#38BDF8'],
  DHR: ['#2563EB', '#38BDF8'],

  // Industrials, Energy & Telecom
  SIE: ['#00B8B8', '#2DD4BF'],
  ALV: ['#2563EB', '#38BDF8'],
  DTE: ['#E20074', '#F472B6'],
  TMUS: ['#E20074', '#F472B6'],
  XOM: ['#E11D48', '#FB7185'],
  CVX: ['#0095D9', '#E11D48'],
  DE: ['#367C2B', '#FACC15'],
  CAT: ['#FFCD11', '#F59E0B'],
  UPS: ['#FFB500', '#F59E0B'],
  FDX: ['#A855F7', '#F97316'],
  T: ['#00A8E0', '#38BDF8'],
  VZ: ['#EE0000', '#F87171'],
}

const SECTOR_FALLBACK_COLORS: Record<string, string> = {
  technology: '#38BDF8',
  'information technology': '#38BDF8',
  'communication services': '#60A5FA',
  healthcare: '#F43F5E',
  'health care': '#F43F5E',
  financials: '#3B82F6',
  'financial services': '#3B82F6',
  'consumer discretionary': '#F97316',
  'consumer cyclical': '#F97316',
  'consumer staples': '#22C55E',
  'consumer defensive': '#22C55E',
  industrials: '#F59E0B',
  energy: '#FB7185',
  materials: '#14B8A6',
  'basic materials': '#14B8A6',
  utilities: '#EAB308',
  'real estate': '#A855F7',
}

const HASH_FALLBACK_POOL = [
  '#38BDF8',
  '#F59E0B',
  '#22C55E',
  '#FB7185',
  '#A855F7',
  '#2DD4BF',
  '#F97316',
  '#60A5FA',
] as const

export function isValidHexColor(v: string | null | undefined): string | null {
  if (!v) return null
  const clean = v.trim()
  const m3 = clean.match(/^#?([0-9a-f]{3})$/i)
  if (m3) {
    const [r, g, b] = m3[1]!.split('')
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase()
  }
  const m6 = clean.match(/^#?([0-9a-f]{6})$/i)
  if (m6) return `#${m6[1]!.toUpperCase()}`
  return null
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const norm = isValidHexColor(hex) ?? '#38BDF8'
  return {
    r: parseInt(norm.slice(1, 3), 16),
    g: parseInt(norm.slice(3, 5), 16),
    b: parseInt(norm.slice(5, 7), 16),
  }
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clampByte = (x: number) => Math.max(0, Math.min(255, Math.round(x)))
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((v) => v.toString(16).padStart(2, '0').toUpperCase())
      .join('')
  )
}

export function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  if (max === min) return { h: 0, s: 0, l }
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = 0
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0)
  else if (max === gn) h = (bn - rn) / d + 2
  else h = (rn - gn) / d + 4
  return { h: (h * 60 + 360) % 360, s, l }
}

export function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  const hn = ((h % 360) + 360) % 360
  const sn = Math.max(0, Math.min(1, s))
  const ln = Math.max(0, Math.min(1, l))
  if (sn === 0) {
    const v = Math.round(ln * 255)
    return { r: v, g: v, b: v }
  }
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn
  const p = 2 * ln - q
  const hue2rgb = (tRaw: number) => {
    let t = tRaw
    if (t < 0) t += 1
    if (t > 1) t -= 1
    if (t < 1 / 6) return p + (q - p) * 6 * t
    if (t < 1 / 2) return q
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
    return p
  }
  return {
    r: Math.round(hue2rgb(hn / 360 + 1 / 3) * 255),
    g: Math.round(hue2rgb(hn / 360) * 255),
    b: Math.round(hue2rgb(hn / 360 - 1 / 3) * 255),
  }
}

/**
 * Stellt sicher, dass jede Markenfarbe auf Clean Dark (#0A0A0C) brillant und lesbar bleibt.
 */
export function ensureDarkBgContrast(hex: string): string {
  const norm = isValidHexColor(hex)
  if (!norm) return '#38BDF8'
  const { r, g, b } = hexToRgb(norm)
  const hsl = rgbToHsl(r, g, b)

  if (hsl.s < 0.14) {
    const l = Math.max(0.76, Math.min(0.88, hsl.l))
    const out = hslToRgb(hsl.h, hsl.s, l)
    return rgbToHex(out.r, out.g, out.b)
  }

  const s = Math.max(0.52, hsl.s)
  let lMin = 0.52
  let lMax = 0.68
  if (hsl.h >= 210 && hsl.h <= 285) {
    lMin = 0.56
    lMax = 0.72
  } else if (hsl.h >= 45 && hsl.h <= 195) {
    lMin = 0.46
    lMax = 0.66
  }
  const l = Math.max(lMin, Math.min(lMax, hsl.l))
  const out = hslToRgb(hsl.h, s, l)
  return rgbToHex(out.r, out.g, out.b)
}

/**
 * WCAG relative Luminanz -> wählt automatisch dunkle oder helle Schrift auf einem Farb-Badge.
 */
export function badgeTextColor(bgHex: string): '#0A0A0C' | '#F8FAFC' {
  const { r, g, b } = hexToRgb(bgHex)
  const lin = (c: number) => {
    const v = c / 255
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  }
  const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
  return lum > 0.32 ? '#0A0A0C' : '#F8FAFC'
}

function circularHueDistance(h1: number, h2: number): number {
  const d = Math.abs(h1 - h2) % 360
  return d > 180 ? 360 - d : d
}

/**
 * Prüft, ob zwei Farben im Video-Overlay zu ähnlich sind (Kollisionsschutz).
 */
export function colorsTooClose(hexA: string, hexB: string): boolean {
  const rgbA = hexToRgb(hexA)
  const rgbB = hexToRgb(hexB)
  const hslA = rgbToHsl(rgbA.r, rgbA.g, rgbA.b)
  const hslB = rgbToHsl(rgbB.r, rgbB.g, rgbB.b)

  const achroA = hslA.s < 0.16
  const achroB = hslB.s < 0.16
  if (achroA && achroB) return true
  if ((achroA && hslB.s >= 0.35) || (achroB && hslA.s >= 0.35)) return false

  const dr = rgbA.r - rgbB.r
  const dg = rgbA.g - rgbB.g
  const db = rgbA.b - rgbB.b
  const rgbDist = Math.sqrt(dr * dr + dg * dg + db * db)
  const hueDist = circularHueDistance(hslA.h, hslB.h)

  if (rgbDist < 85) return true
  if (hueDist < 38 && rgbDist < 115) return true
  return false
}

function lookupCuratedBrandColors(ticker: string): readonly string[] | null {
  const t = ticker.trim().toUpperCase()
  if (!t) return null
  if (BRAND_COLOR_REGISTRY[t]) return BRAND_COLOR_REGISTRY[t]!
  const dotToDash = t.replace('.', '-')
  if (BRAND_COLOR_REGISTRY[dotToDash]) return BRAND_COLOR_REGISTRY[dotToDash]!
  const dashToDot = t.replace('-', '.')
  if (BRAND_COLOR_REGISTRY[dashToDot]) return BRAND_COLOR_REGISTRY[dashToDot]!
  const base = t.split('.')[0]!
  if (base && BRAND_COLOR_REGISTRY[base]) return BRAND_COLOR_REGISTRY[base]!
  return null
}

function hashTickerFallback(ticker: string): string {
  let h = 2166136261
  for (let i = 0; i < ticker.length; i++) {
    h ^= ticker.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return HASH_FALLBACK_POOL[Math.abs(h) % HASH_FALLBACK_POOL.length]!
}

function buildCandidates(opts: {
  ticker: string
  sector?: string
  suggested?: string | null
  suggestedAlt?: string | null
}): string[] {
  const curated = lookupCuratedBrandColors(opts.ticker)
  const sug1 = isValidHexColor(opts.suggested)
  const sug2 = isValidHexColor(opts.suggestedAlt)
  const sectorHex = opts.sector ? SECTOR_FALLBACK_COLORS[opts.sector.trim().toLowerCase()] : undefined
  const hashHex = hashTickerFallback(opts.ticker.trim().toUpperCase() || 'STOCK')

  const rawList: (string | null | undefined)[] = curated
    ? [curated[0], sug1, ...curated.slice(1), sug2, sectorHex, hashHex]
    : [sug1, sug2, sectorHex, hashHex, ...HASH_FALLBACK_POOL]

  const out: string[] = []
  for (const item of rawList) {
    if (!item) continue
    const norm = ensureDarkBgContrast(item)
    if (!out.includes(norm)) out.push(norm)
  }
  return out.length ? out : ['#38BDF8', '#F59E0B']
}

function rotateHueForDarkBg(hex: string, deg: number): string {
  const { r, g, b } = hexToRgb(hex)
  const hsl = rgbToHsl(r, g, b)
  const s = hsl.s < 0.16 ? 0.72 : Math.max(0.58, hsl.s)
  const l = hsl.s < 0.16 ? 0.6 : hsl.l
  const rotated = hslToRgb((hsl.h + deg + 360) % 360, s, l)
  return ensureDarkBgContrast(rgbToHex(rotated.r, rotated.g, rotated.b))
}

/**
 * Bestimmt für beide Unternehmen passende, kontraststarke Unternehmensfarben ohne Kollision.
 */
export function resolveDuelBrandColors(opts: {
  tickerA: string
  tickerB: string
  companyNameA?: string
  companyNameB?: string
  sectorA?: string
  sectorB?: string
  suggestedA?: string | null
  suggestedAltA?: string | null
  suggestedB?: string | null
  suggestedAltB?: string | null
}): { colorA: string; colorB: string } {
  const candsA = buildCandidates({
    ticker: opts.tickerA,
    sector: opts.sectorA,
    suggested: opts.suggestedA,
    suggestedAlt: opts.suggestedAltA,
  })
  const candsB = buildCandidates({
    ticker: opts.tickerB,
    sector: opts.sectorB,
    suggested: opts.suggestedB,
    suggestedAlt: opts.suggestedAltB,
  })

  const colorA = candsA[0]!
  for (const candB of candsB) {
    if (!colorsTooClose(colorA, candB)) {
      return { colorA, colorB: candB }
    }
  }

  // Fallback 1: Prüfe Sekundärfarbe für A gegen Primärfarbe von B
  const primaryB = candsB[0]!
  for (const altA of candsA.slice(1)) {
    if (!colorsTooClose(altA, primaryB)) {
      return { colorA: altA, colorB: primaryB }
    }
  }

  // Fallback 2: Hue-Rotation auf B bis kein Konflikt mehr besteht
  for (const deg of [135, 160, -135, 95]) {
    const rotated = rotateHueForDarkBg(primaryB, deg)
    if (!colorsTooClose(colorA, rotated)) {
      return { colorA, colorB: rotated }
    }
  }

  return { colorA, colorB: colorsTooClose(colorA, '#F59E0B') ? '#22C55E' : '#F59E0B' }
}

/**
 * Erzeugt eine 5-stufige harmonische Farbpalette rund um eine Markenfarbe (z. B. für Segment-Donuts).
 */
export function buildColorPalette(baseHex: string, count = 5): string[] {
  const base = ensureDarkBgContrast(baseHex)
  const { r, g, b } = hexToRgb(base)
  const hsl = rgbToHsl(r, g, b)

  const offsets: { dh: number; ds: number; dl: number }[] = [
    { dh: 0, ds: 0, dl: 0 },
    { dh: -14, ds: 0.04, dl: -0.1 },
    { dh: 12, ds: -0.04, dl: 0.1 },
    { dh: -20, ds: 0.06, dl: -0.16 },
    { dh: 18, ds: -0.06, dl: 0.16 },
  ]

  const palette: string[] = []
  for (let i = 0; i < count; i++) {
    const o = offsets[i % offsets.length]!
    if (hsl.s < 0.14) {
      const l = Math.max(0.42, Math.min(0.9, hsl.l + o.dl * 0.9))
      const rgb = hslToRgb(hsl.h, hsl.s, l)
      palette.push(rgbToHex(rgb.r, rgb.g, rgb.b))
    } else {
      const h = (hsl.h + o.dh + 360) % 360
      const s = Math.max(0.45, Math.min(0.95, hsl.s + o.ds))
      const l = Math.max(0.36, Math.min(0.78, hsl.l + o.dl))
      const rgb = hslToRgb(h, s, l)
      palette.push(rgbToHex(rgb.r, rgb.g, rgb.b))
    }
  }
  return palette
}
