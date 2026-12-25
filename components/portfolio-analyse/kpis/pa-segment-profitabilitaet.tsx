'use client'

import { useEffect, useMemo, useRef, useState } from 'react'

import { farbeFuerSerieIndex, type KpiZeitModus } from '@/components/portfolio-analyse/kpis/pa-fiscal-kpi-chart'
import type {
  SecCompanyKpiSerie,
  SecKpiWertPunkt,
} from '@/lib/portfolio-analyse/sec-company-kpis-types'

type AnsichtModus = 'kombi' | 'karten' | 'quadrant'

type SubLinieSnapshot = {
  id: string
  name: string
  umsatzMio: number | null
  yoyPct: number | null
  anteilAnParentPct: number | null
}

type SegmentSnapshot = {
  key: string
  name: string
  farbe: string
  istHistorisch: boolean
  revSerie: SecCompanyKpiSerie
  oiSerie: SecCompanyKpiSerie | null
  oiMargeSerie: SecCompanyKpiSerie | null
  grossMargeSerie: SecCompanyKpiSerie | null
  umsatz: number | null
  umsatzYoyPct: number | null
  umsatzPrev: number | null
  cagr5jPct: number | null
  oi: number | null
  oiYoyPct: number | null
  oiPrev: number | null
  oiMarge: number | null
  oiMargeDeltaPp: number | null
  grossMarge: number | null
  grossMargeDeltaPp: number | null
  umsatzAnteilPct: number | null
  oiAnteilPct: number | null
  inkrementelleMargePct: number | null
  qualitaetBadge: { text: string; tone: 'emerald' | 'teal' | 'sky' | 'amber' | 'rose' | 'neutral' }
  revSpark: number[]
  margeSpark: number[]
  subLinien: SubLinieSnapshot[]
}

function normSegMatch(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/&amp;/g, 'and')
    .replace(/\((?:umsatz|operatives\s+ergebnis|oi[- ]marge|bruttomarge|bruttogewinn|loss)\)/gi, ' ')
    .replace(
      /\b(segments?|revenues?|sales|operating\s+income|operating\s+profit|operating\s+margin|gross\s+margin|oi[- ]marge|margin|member|total|loss)\b/g,
      ' ',
    )
    .replace(/[^a-z0-9]+/g, '')
    .trim()
}

function punkteFuerModus(s: SecCompanyKpiSerie, modus: KpiZeitModus): SecKpiWertPunkt[] {
  if (modus === 'jahr') return s.jahre
  if (modus === 'ttm') return s.ttm ?? []
  return s.quartale
}

function formatUsdMioKompakt(v: number | null): string {
  if (v == null || !Number.isFinite(v)) return '–'
  const abs = Math.abs(v)
  const sign = v < 0 ? '−' : ''
  if (abs >= 1_000_000) {
    return `${sign}$${(abs / 1_000_000).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Bio.`
  }
  if (abs >= 1_000) {
    return `${sign}$${(abs / 1_000).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Mrd.`
  }
  return `${sign}$${abs.toLocaleString('de-DE', { maximumFractionDigits: abs >= 100 ? 0 : 1 })} Mio.`
}

function formatPct(v: number | null, mitPlus = false): string {
  if (v == null || !Number.isFinite(v)) return '–'
  const prefix = mitPlus && v > 0 ? '+' : ''
  return `${prefix}${v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`
}

function formatPp(v: number | null): string {
  if (v == null || !Number.isFinite(v)) return '–'
  const prefix = v > 0 ? '+' : ''
  return `${prefix}${v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Pp.`
}

function margenWertFarbe(m: number | null): string {
  if (m == null || !Number.isFinite(m)) return 'text-[var(--app-text-muted)]'
  if (m >= 30) return 'text-emerald-600 dark:text-emerald-400'
  if (m >= 15) return 'text-sky-600 dark:text-sky-400'
  if (m >= 0) return 'text-amber-600 dark:text-amber-400'
  return 'text-rose-600 dark:text-rose-400'
}

function margenBalkenFarbe(m: number | null): string {
  if (m == null || !Number.isFinite(m)) return '#64748b'
  if (m >= 30) return '#10b981'
  if (m >= 15) return '#0ea5e9'
  if (m >= 0) return '#f59e0b'
  return '#f43f5e'
}

function badgeToneClass(tone: SegmentSnapshot['qualitaetBadge']['tone']): string {
  switch (tone) {
    case 'emerald':
      return 'border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
    case 'teal':
      return 'border-teal-500/30 bg-teal-500/12 text-teal-700 dark:text-teal-300'
    case 'sky':
      return 'border-sky-500/30 bg-sky-500/12 text-sky-700 dark:text-sky-300'
    case 'amber':
      return 'border-amber-500/30 bg-amber-500/12 text-amber-700 dark:text-amber-300'
    case 'rose':
      return 'border-rose-500/30 bg-rose-500/12 text-rose-700 dark:text-rose-300'
    default:
      return 'border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[var(--app-text-muted)]'
  }
}

function berechneDeltaPp(pts: SecKpiWertPunkt[], key: string): number | null {
  const cur = pts.find((p) => p.periodenKey === key)
  if (!cur) return null
  if (cur.yoyDeltaPp != null && Number.isFinite(cur.yoyDeltaPp)) return cur.yoyDeltaPp
  const prevKey =
    cur.quartal == null ? `FY${cur.fiskalJahr - 1}` : `FY${cur.fiskalJahr - 1}-Q${cur.quartal}`
  const prev = pts.find((p) => p.periodenKey === prevKey)
  if (!prev) return null
  return Math.round((cur.wert - prev.wert) * 10) / 10
}

function vorjahresWert(pts: SecKpiWertPunkt[], key: string): number | null {
  const cur = pts.find((p) => p.periodenKey === key)
  if (!cur) return null
  const prevKey =
    cur.quartal == null ? `FY${cur.fiskalJahr - 1}` : `FY${cur.fiskalJahr - 1}-Q${cur.quartal}`
  return pts.find((p) => p.periodenKey === prevKey)?.wert ?? null
}

function bewerteWachstumsQualitaet(opts: {
  umsatz: number | null
  umsatzPrev: number | null
  oi: number | null
  oiPrev: number | null
  oiMarge: number | null
  oiMargeDeltaPp: number | null
}): { inkrementelleMargePct: number | null; badge: SegmentSnapshot['qualitaetBadge'] } {
  const { umsatz, umsatzPrev, oi, oiPrev, oiMarge, oiMargeDeltaPp } = opts
  if (oi == null || oiMarge == null) {
    return {
      inkrementelleMargePct: null,
      badge: { text: 'Ohne Segment-OI', tone: 'neutral' },
    }
  }

  let inkr: number | null = null
  if (umsatz != null && umsatzPrev != null && oiPrev != null) {
    const dRev = umsatz - umsatzPrev
    const dOi = oi - oiPrev
    if (Math.abs(dRev) >= Math.max(1, Math.abs(umsatzPrev) * 0.02)) {
      const calc = (dOi / dRev) * 100
      if (Number.isFinite(calc) && Math.abs(calc) <= 300) {
        inkr = Math.round(calc)
      }
    }
  }

  if (oi < 0) {
    if (oiPrev != null && oi > oiPrev) {
      return {
        inkrementelleMargePct: inkr,
        badge: { text: 'Verlust-Reduktion', tone: 'sky' },
      }
    }
    return {
      inkrementelleMargePct: inkr,
      badge: { text: 'Defizitär', tone: 'rose' },
    }
  }

  if (inkr != null && umsatz != null && umsatzPrev != null && umsatz > umsatzPrev) {
    if (inkr >= Math.max(35, oiMarge + 5)) {
      return {
        inkrementelleMargePct: inkr,
        badge: { text: `Inkr. Marge ${inkr} % · Treiber`, tone: 'emerald' },
      }
    }
    if (oiMargeDeltaPp != null && oiMargeDeltaPp >= 1.5) {
      return {
        inkrementelleMargePct: inkr,
        badge: { text: `Inkr. Marge ${inkr} % · Skaliert`, tone: 'teal' },
      }
    }
    if (oiMargeDeltaPp != null && oiMargeDeltaPp <= -2) {
      return {
        inkrementelleMargePct: inkr,
        badge: { text: `Inkr. Marge ${inkr} % · Druck`, tone: 'amber' },
      }
    }
    return {
      inkrementelleMargePct: inkr,
      badge: { text: `Inkr. Marge ${inkr} %`, tone: 'neutral' },
    }
  }

  if (oiMargeDeltaPp != null) {
    if (oiMargeDeltaPp >= 2) {
      return { inkrementelleMargePct: inkr, badge: { text: 'Margen-Expansion', tone: 'emerald' } }
    }
    if (oiMargeDeltaPp <= -2) {
      return { inkrementelleMargePct: inkr, badge: { text: 'Margen-Druck', tone: 'amber' } }
    }
  }

  return {
    inkrementelleMargePct: inkr,
    badge: { text: 'Stabile Marge', tone: 'neutral' },
  }
}

function DualSparkline({
  rev,
  marge,
  farbe,
}: {
  rev: number[]
  marge: number[]
  farbe: string
}) {
  if (rev.length < 2 && marge.length < 2) return null
  const w = 88
  const h = 28
  const toPath = (vals: number[]) => {
    if (vals.length < 2) return ''
    const min = Math.min(...vals)
    const max = Math.max(...vals)
    const span = max - min || 1
    return vals
      .map((v, i) => {
        const x = 2 + (i / (vals.length - 1)) * (w - 4)
        const y = h - 3 - ((v - min) / span) * (h - 6)
        return `${x.toFixed(1)},${y.toFixed(1)}`
      })
      .join(' ')
  }
  const revPts = toPath(rev)
  const mPts = toPath(marge)
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0" aria-hidden>
      {revPts ? (
        <polyline
          fill="none"
          stroke={farbe}
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.85"
          points={revPts}
        />
      ) : null}
      {mPts ? (
        <polyline
          fill="none"
          stroke="#10b981"
          strokeWidth="1.4"
          strokeDasharray="2.5 2"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.9"
          points={mPts}
        />
      ) : null}
    </svg>
  )
}

function SegmentQuadrantChart({
  segmente,
  konzernGrowth,
  konzernMarge,
  onSelectSegment,
}: {
  segmente: SegmentSnapshot[]
  konzernGrowth: number | null
  konzernMarge: number | null
  onSelectSegment: (seg: SegmentSnapshot) => void
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const [width, setWidth] = useState(520)
  const [hoverKey, setHoverKey] = useState<string | null>(null)

  useEffect(() => {
    const el = wrapRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width
      if (w && w > 180) setWidth(Math.round(w))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const plotItems = segmente.filter(
    (s) => s.umsatz != null && s.umsatz > 0 && s.oiMarge != null && s.umsatzYoyPct != null,
  )

  if (plotItems.length === 0) {
    return (
      <div className="flex h-[240px] items-center justify-center rounded-xl border border-dashed border-[var(--app-border-strong)] bg-[var(--app-surface-muted)]/50 px-4 text-center text-xs text-[var(--app-text-muted)]">
        Für den Quadranten fehlen kombinierte Wachstums- &amp; Margen-Daten.
      </div>
    )
  }

  const h = 264
  const padL = 48
  const padR = 24
  const padT = 24
  const padB = 34
  const plotW = Math.max(120, width - padL - padR)
  const plotH = h - padT - padB

  const xs = plotItems.map((s) => s.umsatzYoyPct!)
  const ys = plotItems.map((s) => Math.max(-60, Math.min(95, s.oiMarge!)))
  const rawXMin = Math.min(0, ...(konzernGrowth != null ? [konzernGrowth] : []), ...xs)
  const rawXMax = Math.max(10, ...(konzernGrowth != null ? [konzernGrowth] : []), ...xs)
  const xSpan = rawXMax - rawXMin || 10
  const xLo = rawXMin - xSpan * 0.16
  const xHi = rawXMax + xSpan * 0.18

  const rawYMin = Math.min(0, ...(konzernMarge != null ? [konzernMarge] : []), ...ys)
  const rawYMax = Math.max(20, ...(konzernMarge != null ? [konzernMarge] : []), ...ys)
  const ySpan = rawYMax - rawYMin || 20
  const yLo = rawYMin - ySpan * 0.14
  const yHi = rawYMax + ySpan * 0.16

  const xPos = (v: number) => padL + ((v - xLo) / (xHi - xLo || 1)) * plotW
  const yPos = (v: number) => padT + ((yHi - Math.max(-60, Math.min(95, v))) / (yHi - yLo || 1)) * plotH

  const maxRev = Math.max(...plotItems.map((s) => s.umsatz!), 1)
  const refX = konzernGrowth != null ? xPos(konzernGrowth) : xPos(xs.reduce((a, b) => a + b, 0) / xs.length)
  const refY = konzernMarge != null ? yPos(konzernMarge) : yPos(ys.reduce((a, b) => a + b, 0) / ys.length)

  const hoverItem = plotItems.find((s) => s.key === hoverKey) ?? null

  return (
    <div ref={wrapRef} className="relative w-full overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/60 p-2.5">
      <div className="mb-1 flex items-center justify-between px-1 text-[10px] font-medium uppercase tracking-wide text-[var(--app-text-muted)]">
        <span>Wachstum × OI-Marge</span>
        <span>Blasengröße = Umsatz</span>
      </div>
      <svg width={width - 20} height={h} viewBox={`0 0 ${width} ${h}`} className="block w-full select-none">
        {/* Quadranten-Tönung */}
        <rect x={refX} y={padT} width={Math.max(0, padL + plotW - refX)} height={Math.max(0, refY - padT)} fill="rgba(16,185,129,0.06)" />
        <rect x={padL} y={padT} width={Math.max(0, refX - padL)} height={Math.max(0, refY - padT)} fill="rgba(56,189,248,0.04)" />
        <rect x={refX} y={refY} width={Math.max(0, padL + plotW - refX)} height={Math.max(0, padT + plotH - refY)} fill="rgba(245,158,11,0.04)" />
        <rect x={padL} y={refY} width={Math.max(0, refX - padL)} height={Math.max(0, padT + plotH - refY)} fill="rgba(244,63,94,0.04)" />

        {/* Dezente Quadranten-Labels */}
        <text x={padL + plotW - 6} y={padT + 13} textAnchor="end" className="fill-emerald-600/70 text-[9px] font-medium dark:fill-emerald-300/70">
          Wachstums-Stars
        </text>
        <text x={padL + 6} y={padT + 13} textAnchor="start" className="fill-sky-600/70 text-[9px] font-medium dark:fill-sky-300/70">
          Cash Cows
        </text>
        <text x={padL + plotW - 6} y={padT + plotH - 6} textAnchor="end" className="fill-amber-600/70 text-[9px] font-medium dark:fill-amber-300/70">
          Skaliert
        </text>
        <text x={padL + 6} y={padT + plotH - 6} textAnchor="start" className="fill-rose-600/70 text-[9px] font-medium dark:fill-rose-300/70">
          Margen-Druck
        </text>

        {/* Konzern-Referenzlinien */}
        <line x1={refX} y1={padT} x2={refX} y2={padT + plotH} stroke="var(--app-chart-axis)" strokeWidth="1.2" strokeDasharray="4 4" />
        <line x1={padL} y1={refY} x2={padL + plotW} y2={refY} stroke="var(--app-chart-axis)" strokeWidth="1.2" strokeDasharray="4 4" />

        {/* Y-Achse */}
        {[yLo, (yLo + yHi) / 2, yHi].map((v, idx) => (
          <text key={`y-${idx}`} x={padL - 7} y={yPos(v) + 3} textAnchor="end" className="fill-[var(--app-text-muted)] text-[10px] tabular-nums">
            {v.toFixed(0)} %
          </text>
        ))}

        {/* X-Achse */}
        {[xLo, (xLo + xHi) / 2, xHi].map((v, idx) => (
          <text key={`x-${idx}`} x={xPos(v)} y={h - 10} textAnchor="middle" className="fill-[var(--app-text-muted)] text-[10px] tabular-nums">
            {v > 0 ? `+${v.toFixed(0)}%` : `${v.toFixed(0)}%`}
          </text>
        ))}

        {/* Achsentitel */}
        <text x={padL + plotW / 2} y={h - 22} textAnchor="middle" className="fill-[var(--app-text-muted)] text-[9px]">
          Umsatzwachstum YoY
        </text>

        {/* Blasen */}
        {plotItems.map((s) => {
          const cx = xPos(s.umsatzYoyPct!)
          const cy = yPos(s.oiMarge!)
          const r = Math.max(8, Math.min(28, 8 + Math.sqrt(s.umsatz! / maxRev) * 20))
          const isHover = hoverKey === s.key
          const dimmed = hoverKey != null && !isHover
          return (
            <g
              key={s.key}
              className="cursor-pointer transition-opacity duration-150"
              opacity={dimmed ? 0.25 : 1}
              onMouseEnter={() => setHoverKey(s.key)}
              onMouseLeave={() => setHoverKey(null)}
              onClick={() => onSelectSegment(s)}
            >
              <circle
                cx={cx}
                cy={cy}
                r={isHover ? r + 2.5 : r}
                fill={s.farbe}
                fillOpacity={0.28}
                stroke={s.farbe}
                strokeWidth={isHover ? 2.4 : 1.6}
              />
              <text
                x={cx}
                y={cy - r - 5}
                textAnchor="middle"
                className="fill-[var(--app-text)] text-[10px] font-medium"
              >
                {s.name.length > 20 ? `${s.name.slice(0, 18)}…` : s.name}
              </text>
            </g>
          )
        })}
      </svg>

      {hoverItem ? (
        <div className="pointer-events-none absolute right-3 top-9 min-w-[180px] rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-surface)]/95 px-2.5 py-2 text-[11px] shadow-lg backdrop-blur-md">
          <div className="mb-1 flex items-center gap-1.5 font-semibold text-[var(--app-text)]">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: hoverItem.farbe }} />
            <span className="truncate">{hoverItem.name}</span>
          </div>
          <div className="space-y-0.5 tabular-nums text-[var(--app-text-muted)]">
            <div className="flex justify-between gap-3">
              <span>Umsatz</span>
              <span className="font-medium text-[var(--app-text)]">{formatUsdMioKompakt(hoverItem.umsatz)}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span>YoY Wachstum</span>
              <span className={hoverItem.umsatzYoyPct! >= 0 ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-300'}>
                {formatPct(hoverItem.umsatzYoyPct, true)}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span>OI-Marge</span>
              <span className={`font-semibold ${margenWertFarbe(hoverItem.oiMarge)}`}>
                {formatPct(hoverItem.oiMarge)}
              </span>
            </div>
            {hoverItem.oiMargeDeltaPp != null ? (
              <div className="flex justify-between gap-3">
                <span>Δ Marge YoY</span>
                <span className={hoverItem.oiMargeDeltaPp >= 0 ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-300'}>
                  {formatPp(hoverItem.oiMargeDeltaPp)}
                </span>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  )
}

export function PaSegmentProfitabilitaet({
  kpis,
  zeitModus,
  zeigeHistorisch,
  onToggleHistorisch,
  anzahlHistorisch,
  onFokussiereSegment,
}: {
  kpis: SecCompanyKpiSerie[]
  zeitModus: KpiZeitModus
  zeigeHistorisch: boolean
  onToggleHistorisch: () => void
  anzahlHistorisch: number
  onFokussiereSegment: (ids: string[]) => void
}) {
  const [ansicht, setAnsicht] = useState<AnsichtModus>('kombi')

  const modell = useMemo(() => {
    const revSerien = kpis.filter((k) => (k.sektion ?? 'operativ') === 'segment_umsatz')
    const oiSerien = kpis.filter((k) => (k.sektion ?? 'operativ') === 'segment_ergebnis')
    const margeSerien = kpis.filter((k) => (k.sektion ?? 'operativ') === 'segment_marge')

    const konzernRev = kpis.find((k) => k.id === 'konzern_umsatz') ?? null
    const konzernEbitMarge = kpis.find((k) => k.id === 'konzern_ebit_marge') ?? null

    // Aktuellste Periode über alle Segment-Umsätze ermitteln (Fallback: Konzern-Umsatz)
    const referenzSerien = revSerien.filter((s) => !s.istHistorisch)
    const quelleFuerMax = referenzSerien.length > 0 ? referenzSerien : revSerien
    let periodenKey = ''
    let periodenLabel = ''
    for (const s of quelleFuerMax) {
      const last = punkteFuerModus(s, zeitModus).at(-1)
      if (last && last.periodenKey > periodenKey) {
        periodenKey = last.periodenKey
        periodenLabel = last.label
      }
    }
    if (!periodenKey && konzernRev) {
      const last = punkteFuerModus(konzernRev, zeitModus).at(-1)
      if (last) {
        periodenKey = last.periodenKey
        periodenLabel = last.label
      }
    }

    const kRevPts = konzernRev ? punkteFuerModus(konzernRev, zeitModus) : []
    const kRevPt = periodenKey ? kRevPts.find((p) => p.periodenKey === periodenKey) : kRevPts.at(-1)
    const kMarginPts = konzernEbitMarge ? punkteFuerModus(konzernEbitMarge, zeitModus) : []
    const kMarginPt = periodenKey
      ? kMarginPts.find((p) => p.periodenKey === periodenKey)
      : kMarginPts.at(-1)
    const konzernMargeVal = kMarginPt?.wert ?? null
    const konzernMargeDeltaPp = kMarginPt ? berechneDeltaPp(kMarginPts, kMarginPt.periodenKey) : null
    const konzernGrowthVal = kRevPt?.yoyPct ?? null

    const oiByKey = new Map(oiSerien.map((s) => [normSegMatch(s.segment ?? s.name), s]))
    const oiMargeByKey = new Map<string, SecCompanyKpiSerie>()
    const gmByKey = new Map<string, SecCompanyKpiSerie>()
    for (const m of margeSerien) {
      const key = normSegMatch(m.segment ?? m.name)
      const isGross = m.margenTyp === 'gross' || /\bbruttomarge|gross\s+margin\b/i.test(m.name)
      if (isGross) gmByKey.set(key, m)
      else oiMargeByKey.set(key, m)
    }

    // Sublinien von Reporting-Segmenten trennen
    const hatIrgendeinOi = oiSerien.some((s) => !s.istHistorisch) || oiMargeByKey.size > 0
    const sublinienSerien = revSerien.filter((s) => Boolean(s.parentSegment))
    const hauptRevSerien = revSerien.filter((s) => {
      if (s.parentSegment) return false
      if (!zeigeHistorisch && s.istHistorisch) return false
      return true
    })

    const snapshotsRoh = hauptRevSerien.map((revS, idx) => {
      const key = normSegMatch(revS.segment ?? revS.name)
      const oiS = oiByKey.get(key) ?? null
      const oiMargeS = oiMargeByKey.get(key) ?? null
      const gmS = gmByKey.get(key) ?? null

      const revPts = punkteFuerModus(revS, zeitModus)
      const oiPts = oiS ? punkteFuerModus(oiS, zeitModus) : []
      const oiMPts = oiMargeS ? punkteFuerModus(oiMargeS, zeitModus) : []
      const gmPts = gmS ? punkteFuerModus(gmS, zeitModus) : []

      // Für aktive Segmente bevorzugen wir die globale Zielperiode, sonst deren letzten Punkt
      const rPt = revPts.find((p) => p.periodenKey === periodenKey) ?? revPts.at(-1) ?? null
      const useKey = rPt?.periodenKey ?? periodenKey
      const oPt = oiPts.find((p) => p.periodenKey === useKey) ?? (revS.istHistorisch ? oiPts.at(-1) : null) ?? null
      const mPt = oiMPts.find((p) => p.periodenKey === useKey) ?? (revS.istHistorisch ? oiMPts.at(-1) : null) ?? null
      const gPt = gmPts.find((p) => p.periodenKey === useKey) ?? (revS.istHistorisch ? gmPts.at(-1) : null) ?? null

      const umsatz = rPt?.wert ?? null
      const umsatzPrev = rPt ? vorjahresWert(revPts, rPt.periodenKey) : null
      const oi = oPt?.wert ?? null
      const oiPrev = oPt ? vorjahresWert(oiPts, oPt.periodenKey) : null
      const oiMarge =
        mPt?.wert ??
        (umsatz != null && umsatz > 0 && oi != null ? Math.round((oi / umsatz) * 1000) / 10 : null)
      const oiMargeDeltaPp = mPt ? berechneDeltaPp(oiMPts, mPt.periodenKey) : null
      const grossMarge = gPt?.wert ?? null
      const grossMargeDeltaPp = gPt ? berechneDeltaPp(gmPts, gPt.periodenKey) : null

      const { inkrementelleMargePct, badge } = bewerteWachstumsQualitaet({
        umsatz,
        umsatzPrev,
        oi,
        oiPrev,
        oiMarge,
        oiMargeDeltaPp,
      })

      const myName = revS.segment ?? revS.name.replace(/\s*\(Umsatz\)\s*$/i, '')
      const subs: SubLinieSnapshot[] = sublinienSerien
        .filter((sub) => {
          if (!zeigeHistorisch && sub.istHistorisch) return false
          return normSegMatch(sub.parentSegment ?? '') === key
        })
        .map((sub) => {
          const sp = punkteFuerModus(sub, zeitModus)
          const pt = sp.find((p) => p.periodenKey === useKey) ?? sp.at(-1) ?? null
          const subRev = pt?.wert ?? null
          return {
            id: sub.id,
            name: (sub.segment ?? sub.name).replace(/\s*\(Umsatz\)\s*$/i, ''),
            umsatzMio: subRev,
            yoyPct: pt?.yoyPct ?? null,
            anteilAnParentPct:
              subRev != null && umsatz != null && umsatz > 0
                ? Math.round((subRev / umsatz) * 1000) / 10
                : null,
          }
        })
        .sort((a, b) => (b.umsatzMio ?? 0) - (a.umsatzMio ?? 0))

      return {
        key,
        name: myName,
        farbe: farbeFuerSerieIndex(idx),
        istHistorisch: Boolean(revS.istHistorisch),
        revSerie: revS,
        oiSerie: oiS,
        oiMargeSerie: oiMargeS,
        grossMargeSerie: gmS,
        umsatz,
        umsatzYoyPct: rPt?.yoyPct ?? null,
        umsatzPrev,
        cagr5jPct: revS.cagr5jPct ?? null,
        oi,
        oiYoyPct: oPt?.yoyPct ?? null,
        oiPrev,
        oiMarge,
        oiMargeDeltaPp,
        grossMarge,
        grossMargeDeltaPp,
        umsatzAnteilPct: null as number | null,
        oiAnteilPct: null as number | null,
        inkrementelleMargePct,
        qualitaetBadge: badge,
        revSpark: revPts.slice(-10).map((p) => p.wert),
        margeSpark: oiMPts.slice(-10).map((p) => p.wert),
        subLinien: subs,
      }
    })

    // Sortieren: aktive zuerst, dann nach Umsatz absteigend
    snapshotsRoh.sort((a, b) => {
      if (a.istHistorisch !== b.istHistorisch) return a.istHistorisch ? 1 : -1
      return (b.umsatz ?? -Infinity) - (a.umsatz ?? -Infinity)
    })

    // Neu einfärben nach finaler Reihenfolge für visuelle Konsistenz
    const aktiveListe = snapshotsRoh.filter((s) => !s.istHistorisch)
    const gesamtRev = aktiveListe.reduce(
      (sum, s) => sum + (s.umsatz != null && s.umsatz > 0 ? s.umsatz : 0),
      0,
    )
    const gesamtPosOi = aktiveListe.reduce(
      (sum, s) => sum + (s.oi != null && s.oi > 0 ? s.oi : 0),
      0,
    )

    const snapshots: SegmentSnapshot[] = snapshotsRoh.map((s, idx) => ({
      ...s,
      farbe: farbeFuerSerieIndex(idx),
      umsatzAnteilPct:
        !s.istHistorisch && gesamtRev > 0 && s.umsatz != null && s.umsatz > 0
          ? Math.round((s.umsatz / gesamtRev) * 1000) / 10
          : null,
      oiAnteilPct:
        !s.istHistorisch && gesamtPosOi > 0 && s.oi != null && s.oi > 0
          ? Math.round((s.oi / gesamtPosOi) * 1000) / 10
          : null,
    }))

    const hatMultiSegmentOi = snapshots.some((s) => !s.istHistorisch && s.oiMarge != null)

    return {
      snapshots,
      periodenLabel,
      konzernMargeVal,
      konzernMargeDeltaPp,
      konzernGrowthVal,
      hatIrgendeinOi,
      hatMultiSegmentOi,
    }
  }, [kpis, zeitModus, zeigeHistorisch])

  if (modell.snapshots.length === 0) return null

  const fokusSegment = (s: SegmentSnapshot) => {
    const ids = [s.revSerie.id]
    if (s.oiSerie) ids.push(s.oiSerie.id)
    if (s.oiMargeSerie) ids.push(s.oiMargeSerie.id)
    if (s.grossMargeSerie) ids.push(s.grossMargeSerie.id)
    onFokussiereSegment(ids)
  }

  const maxBarScale = Math.max(
    60,
    modell.konzernMargeVal ?? 0,
    ...modell.snapshots.map((s) => Math.max(0, s.oiMarge ?? 0)),
  )

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold tracking-tight text-[var(--app-text)]">
            Segment-Profitabilität &amp; Wachstumsqualität
          </h3>
          {modell.periodenLabel ? (
            <span className="rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2 py-0.5 text-[10px] font-semibold tabular-nums text-[var(--app-text)]">
              {modell.periodenLabel}
            </span>
          ) : null}
          {modell.konzernMargeVal != null ? (
            <span className="rounded-md border border-teal-500/25 bg-teal-500/10 px-2 py-0.5 text-[10px] font-medium tabular-nums text-teal-700 dark:text-teal-300">
              Konzern-EBIT-Marge: {formatPct(modell.konzernMargeVal)}
              {modell.konzernMargeDeltaPp != null ? ` (${formatPp(modell.konzernMargeDeltaPp)})` : ''}
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {anzahlHistorisch > 0 ? (
            <button
              type="button"
              onClick={onToggleHistorisch}
              className={`rounded-md border px-2 py-1 text-[10px] font-medium transition ${
                zeigeHistorisch
                  ? 'border-amber-400/40 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                  : 'border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
              }`}
            >
              Historische ({anzahlHistorisch})
            </button>
          ) : null}
          {modell.hatMultiSegmentOi ? (
            <div className="inline-flex rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-0.5">
              {(
                [
                  ['kombi', 'Kombi'],
                  ['karten', 'Karten'],
                  ['quadrant', 'Quadrant'],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setAnsicht(id)}
                  className={`rounded-md px-2 py-0.5 text-[10px] font-medium transition ${
                    ansicht === id
                      ? 'bg-[var(--app-surface-hover)] text-[var(--app-text)] shadow-sm'
                      : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {/* Single-Segment-Reporter Hinweis (z. B. MA / V) */}
      {!modell.hatMultiSegmentOi ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/20 bg-sky-500/[0.06] px-3.5 py-2.5 text-xs">
          <div>
            <span className="font-semibold text-sky-700 dark:text-sky-300">
              Single-Segment-Reporter (SEC):
            </span>{' '}
            <span className="text-[var(--app-text-muted)]">
              Dieses Unternehmen weist in seinen SEC-Filings kein separates Operating Income je Umsatzstrom aus. Maßstab ist die{' '}
              <span className="font-medium text-[var(--app-text)]">Konzern-EBIT-Marge</span>.
            </span>
          </div>
          {modell.konzernMargeVal != null ? (
            <span className="rounded-md bg-sky-500/15 px-2.5 py-1 text-xs font-bold tabular-nums text-sky-700 dark:text-sky-200">
              {formatPct(modell.konzernMargeVal)}
              {modell.konzernMargeDeltaPp != null ? (
                <span className="ml-1.5 text-[10px] font-medium opacity-85">
                  {formatPp(modell.konzernMargeDeltaPp)}
                </span>
              ) : null}
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Haupt-Grid: Karten + optional Quadrant */}
      <div
        className={`grid gap-3 ${
          modell.hatMultiSegmentOi && ansicht === 'kombi'
            ? 'grid-cols-1 xl:grid-cols-12'
            : 'grid-cols-1'
        }`}
      >
        {ansicht !== 'quadrant' ? (
          <div
            className={`grid gap-2.5 ${
              modell.hatMultiSegmentOi && ansicht === 'kombi'
                ? 'grid-cols-1 md:grid-cols-2 xl:col-span-7'
                : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
            }`}
          >
            {modell.snapshots.map((s) => {
              const istGewinnTreiber =
                s.oiAnteilPct != null && s.umsatzAnteilPct != null && s.oiAnteilPct > s.umsatzAnteilPct + 2
              const barPct =
                s.oiMarge != null && s.oiMarge > 0 ? Math.min(100, (s.oiMarge / maxBarScale) * 100) : 0
              const refMarkerPct =
                modell.konzernMargeVal != null && modell.konzernMargeVal > 0
                  ? Math.min(100, (modell.konzernMargeVal / maxBarScale) * 100)
                  : null

              return (
                <div
                  key={s.key}
                  role="button"
                  tabIndex={0}
                  onClick={() => fokusSegment(s)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      fokusSegment(s)
                    }
                  }}
                  className="group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5 text-left transition hover:border-[var(--app-accent)]/50 hover:bg-[var(--app-surface-hover)]/70 hover:shadow-md"
                >
                  {/* Farbiger Akzent-Balken oben */}
                  <span
                    className="absolute inset-x-0 top-0 h-[2.5px] opacity-85 transition group-hover:opacity-100"
                    style={{ backgroundColor: s.farbe }}
                    aria-hidden
                  />

                  {/* Titel & Mix-Badges */}
                  <div className="mb-2.5 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: s.farbe }}
                          aria-hidden
                        />
                        <span className="truncate text-xs font-semibold text-[var(--app-text)]" title={s.name}>
                          {s.name}
                        </span>
                        {s.istHistorisch ? (
                          <span className="rounded bg-amber-500/15 px-1 py-0.5 text-[9px] font-medium text-amber-700 dark:text-amber-300">
                            Hist.
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        {s.umsatzAnteilPct != null ? (
                          <span className="rounded bg-[var(--app-surface-muted)] px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-[var(--app-text-muted)]">
                            {s.umsatzAnteilPct.toFixed(0)} % Umsatz
                          </span>
                        ) : null}
                        {s.oiAnteilPct != null ? (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                              istGewinnTreiber
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-[var(--app-surface-muted)] text-[var(--app-text)]'
                            }`}
                          >
                            {s.oiAnteilPct.toFixed(0)} % Gewinn
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <DualSparkline rev={s.revSpark} marge={s.margeSpark} farbe={s.farbe} />
                  </div>

                  {/* 3-Spalten-Kennzahlenblock */}
                  <div className="grid grid-cols-3 gap-2 rounded-lg border border-[var(--app-border)]/70 bg-[var(--app-surface-muted)]/50 p-2">
                    <div className="min-w-0">
                      <div className="text-[9px] font-medium uppercase tracking-wide text-[var(--app-text-muted)]">
                        Umsatz
                      </div>
                      <div className="mt-0.5 truncate text-xs font-semibold tabular-nums text-[var(--app-text)]">
                        {formatUsdMioKompakt(s.umsatz)}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] tabular-nums">
                        <span
                          className={
                            s.umsatzYoyPct == null
                              ? 'text-[var(--app-text-muted)]'
                              : s.umsatzYoyPct >= 0
                                ? 'text-emerald-600 dark:text-emerald-300'
                                : 'text-rose-600 dark:text-rose-300'
                          }
                        >
                          {formatPct(s.umsatzYoyPct, true)}
                        </span>
                      </div>
                      {zeitModus === 'jahr' && s.cagr5jPct != null ? (
                        <div className="text-[9px] tabular-nums text-[var(--app-text-muted)]">
                          5J {formatPct(s.cagr5jPct, true)}
                        </div>
                      ) : null}
                    </div>

                    <div className="min-w-0 border-l border-[var(--app-border)]/60 pl-2">
                      <div className="text-[9px] font-medium uppercase tracking-wide text-[var(--app-text-muted)]">
                        Op. Ergebnis
                      </div>
                      <div
                        className={`mt-0.5 truncate text-xs font-semibold tabular-nums ${
                          s.oi != null && s.oi < 0
                            ? 'text-rose-600 dark:text-rose-300'
                            : 'text-[var(--app-text)]'
                        }`}
                      >
                        {formatUsdMioKompakt(s.oi)}
                      </div>
                      <div
                        className={`mt-0.5 text-[10px] tabular-nums ${
                          s.oiYoyPct == null
                            ? 'text-[var(--app-text-muted)]'
                            : s.oiYoyPct >= 0
                              ? 'text-emerald-600 dark:text-emerald-300'
                              : 'text-rose-600 dark:text-rose-300'
                        }`}
                      >
                        {formatPct(s.oiYoyPct, true)}
                      </div>
                    </div>

                    <div className="min-w-0 border-l border-[var(--app-border)]/60 pl-2">
                      <div className="text-[9px] font-medium uppercase tracking-wide text-[var(--app-text-muted)]">
                        OI-Marge
                      </div>
                      <div className={`mt-0.5 text-sm font-bold leading-tight tabular-nums ${margenWertFarbe(s.oiMarge)}`}>
                        {s.oiMarge != null ? formatPct(s.oiMarge) : '–'}
                      </div>
                      {s.oiMargeDeltaPp != null ? (
                        <div
                          className={`mt-0.5 text-[10px] font-medium tabular-nums ${
                            s.oiMargeDeltaPp >= 0
                              ? 'text-emerald-600 dark:text-emerald-300'
                              : 'text-rose-600 dark:text-rose-300'
                          }`}
                        >
                          {formatPp(s.oiMargeDeltaPp)}
                        </div>
                      ) : null}
                      {s.grossMarge != null ? (
                        <div className="mt-0.5 text-[9px] tabular-nums text-[var(--app-text-muted)]">
                          Brutto {formatPct(s.grossMarge)}
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {/* Margen-Balken vs. Konzern-EBIT-Marge */}
                  {s.oiMarge != null ? (
                    <div className="mt-2.5">
                      <div className="relative h-2 w-full overflow-hidden rounded-full bg-[var(--app-chart-track)]">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${barPct}%`,
                            backgroundColor: margenBalkenFarbe(s.oiMarge),
                          }}
                        />
                        {refMarkerPct != null ? (
                          <div
                            className="absolute inset-y-0 w-[2px] bg-[var(--app-text)]/70"
                            style={{ left: `${refMarkerPct}%` }}
                            title={`Konzern-EBIT-Marge: ${formatPct(modell.konzernMargeVal)}`}
                          />
                        ) : null}
                      </div>
                    </div>
                  ) : null}

                  {/* Footer: Wachstumsqualität-Badge */}
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${badgeToneClass(
                        s.qualitaetBadge.tone,
                      )}`}
                    >
                      {s.qualitaetBadge.text}
                    </span>
                    <span className="text-[10px] font-medium text-[var(--app-text-muted)] opacity-0 transition group-hover:opacity-100">
                      Im Chart fokussieren →
                    </span>
                  </div>

                  {/* Sublinien */}
                  {s.subLinien.length > 0 ? (
                    <div className="mt-2.5 border-t border-[var(--app-border)]/60 pt-2">
                      <div className="mb-1 text-[9px] font-medium uppercase tracking-wide text-[var(--app-text-muted)]">
                        Umsatz-Sublinien (OI-Marge via {s.name})
                      </div>
                      <div className="space-y-1">
                        {s.subLinien.slice(0, 4).map((sub) => (
                          <div key={sub.id} className="flex items-center justify-between gap-2 text-[10px] tabular-nums">
                            <span className="truncate text-[var(--app-text-muted)]">{sub.name}</span>
                            <span className="flex shrink-0 items-center gap-1.5">
                              <span className="font-medium text-[var(--app-text)]">
                                {formatUsdMioKompakt(sub.umsatzMio)}
                              </span>
                              {sub.yoyPct != null ? (
                                <span
                                  className={
                                    sub.yoyPct >= 0
                                      ? 'text-emerald-600 dark:text-emerald-300'
                                      : 'text-rose-600 dark:text-rose-300'
                                  }
                                >
                                  {formatPct(sub.yoyPct, true)}
                                </span>
                              ) : null}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
        ) : null}

        {modell.hatMultiSegmentOi && (ansicht === 'kombi' || ansicht === 'quadrant') ? (
          <div className={ansicht === 'kombi' ? 'xl:col-span-5' : ''}>
            <SegmentQuadrantChart
              segmente={modell.snapshots.filter((s) => !s.istHistorisch)}
              konzernGrowth={modell.konzernGrowthVal}
              konzernMarge={modell.konzernMargeVal}
              onSelectSegment={fokusSegment}
            />
          </div>
        ) : null}
      </div>
    </div>
  )
}
