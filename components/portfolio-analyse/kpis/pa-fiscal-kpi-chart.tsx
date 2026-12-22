'use client'

import { useMemo, useState } from 'react'

import { appTableScrollClassName } from '@/components/page-shell'
import type {
  SecCompanyKpiSerie,
  SecKpiWertPunkt,
} from '@/lib/portfolio-analyse/sec-company-kpis-types'

export type ChartDisplayMode = 'absolut' | 'gestapelt' | 'mix100' | 'yoy' | 'index100'
export type ChartTyp = 'auto' | 'balken' | 'linie' | 'flaeche'
export type KpiZeitModus = 'jahr' | 'quartal' | 'ttm'

export const KPI_SERIES_FARBEN = [
  '#38bdf8', // sky-400
  '#34d399', // emerald-400
  '#f59e0b', // amber-400
  '#a78bfa', // violet-400
  '#fb7185', // rose-400
  '#2dd4bf', // teal-400
  '#fb923c', // orange-400
  '#60a5fa', // blue-400
  '#e879f9', // fuchsia-400
  '#facc15', // yellow-400
] as const

export function farbeFuerSerieIndex(idx: number): string {
  return KPI_SERIES_FARBEN[idx % KPI_SERIES_FARBEN.length]!
}

function punkteFuerModus(serie: SecCompanyKpiSerie, modus: KpiZeitModus): SecKpiWertPunkt[] {
  if (modus === 'jahr') return serie.jahre
  if (modus === 'ttm') return serie.ttm ?? []
  return serie.quartale
}

function istRechteAchseSerie(s: SecCompanyKpiSerie): boolean {
  return s.einheit === 'prozent' || s.einheit === 'ratio' || s.einheit === 'usd_je_einheit'
}

export function formatAchseZahl(v: number, istProzent: boolean, einheitLabel?: string): string {
  if (!Number.isFinite(v)) return '–'
  if (istProzent) return `${v.toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`
  const abs = Math.abs(v)
  if (abs >= 1_000_000) return `${(v / 1_000_000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Bio.`
  if (abs >= 1_000 && (!einheitLabel || /mio/i.test(einheitLabel))) {
    return `${(v / 1_000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Mrd.`
  }
  if (abs >= 10_000) return `${(v / 1_000).toLocaleString('de-DE', { maximumFractionDigits: 1 })}k`
  if (abs >= 100) return v.toLocaleString('de-DE', { maximumFractionDigits: 0 })
  return v.toLocaleString('de-DE', { maximumFractionDigits: 1 })
}

export function formatKpiTooltipWert(
  v: number | null | undefined,
  serie: SecCompanyKpiSerie,
  displayMode: ChartDisplayMode,
): string {
  if (v == null || !Number.isFinite(v)) return '–'
  if (displayMode === 'yoy') {
    const sign = v > 0 ? '+' : ''
    return `${sign}${v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`
  }
  if (displayMode === 'mix100') {
    return `${v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`
  }
  if (displayMode === 'index100') {
    return v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  }
  if (serie.einheit === 'prozent') {
    return `${v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`
  }
  if (serie.einheit === 'usd_je_einheit') {
    return `${v.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${serie.einheitLabel}`
  }
  if (serie.einheit === 'ratio') {
    return `${v.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}×`
  }
  const abs = Math.abs(v)
  if (serie.einheit === 'usd_mio' && abs >= 1000) {
    return `${(v / 1000).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Mrd. USD`
  }
  return `${v.toLocaleString('de-DE', { maximumFractionDigits: abs >= 100 ? 0 : 1 })} ${serie.einheitLabel}`
}

function niceDomain(minRaw: number, maxRaw: number, mitNull: boolean): [number, number] {
  let lo = mitNull ? Math.min(0, minRaw) : minRaw
  let hi = mitNull ? Math.max(0, maxRaw) : maxRaw
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [0, 1]
  if (lo === hi) {
    if (lo === 0) return [0, 10]
    return lo > 0 ? [0, lo * 1.2] : [lo * 1.2, 0]
  }
  const span = hi - lo
  if (!mitNull) {
    lo -= span * 0.08
  }
  hi += span * 0.1
  return [lo, hi]
}

export function PaFiscalKpiChart({
  serien,
  farbMap,
  zeitModus,
  limit,
  onEntfernen,
  onAlleAbwaehlen,
}: {
  serien: SecCompanyKpiSerie[]
  farbMap: Map<string, string>
  zeitModus: KpiZeitModus
  limit: number
  onEntfernen: (id: string) => void
  onAlleAbwaehlen: () => void
}) {
  const [displayMode, setDisplayMode] = useState<ChartDisplayMode>('absolut')
  const [chartTyp, setChartTyp] = useState<ChartTyp>('auto')
  const [zeigeLabels, setZeigeLabels] = useState(false)
  const [zeigeGitter, setZeigeGitter] = useState(true)
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)

  const daten = useMemo(() => {
    const periodenMap = new Map<string, string>()
    const werteBySerie = new Map<string, Map<string, SecKpiWertPunkt>>()

    for (const s of serien) {
      const m = new Map<string, SecKpiWertPunkt>()
      for (const p of punkteFuerModus(s, zeitModus)) {
        m.set(p.periodenKey, p)
        periodenMap.set(p.periodenKey, p.label)
      }
      werteBySerie.set(s.id, m)
    }

    const perioden = [...periodenMap.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-limit)
      .map(([key, label]) => ({ key, label }))

    // Basiswerte für Index = 100
    const baseBySerie = new Map<string, number>()
    if (displayMode === 'index100') {
      for (const s of serien) {
        const m = werteBySerie.get(s.id)!
        for (const p of perioden) {
          const val = m.get(p.key)?.wert
          if (val != null && Math.abs(val) > 0.0001) {
            baseBySerie.set(s.id, val)
            break
          }
        }
      }
    }

    const getPlotVal = (s: SecCompanyKpiSerie, key: string): number | null => {
      const pt = werteBySerie.get(s.id)?.get(key)
      if (!pt) return null
      if (displayMode === 'yoy') return pt.yoyPct
      if (displayMode === 'index100') {
        const base = baseBySerie.get(s.id)
        if (!base || Math.abs(base) < 0.0001) return null
        return (pt.wert / base) * 100
      }
      return pt.wert
    }

    const linksSerien =
      displayMode === 'absolut' ? serien.filter((s) => !istRechteAchseSerie(s)) : serien
    const rechtsSerien =
      displayMode === 'absolut' ? serien.filter((s) => istRechteAchseSerie(s)) : []
    const hatDual = linksSerien.length > 0 && rechtsSerien.length > 0

    // Gestapelt / 100% Mix Summen
    const istGestapelt = displayMode === 'gestapelt' || displayMode === 'mix100'
    const stackPosTotals = perioden.map((p) => {
      let sum = 0
      for (const s of serien) {
        const v = getPlotVal(s, p.key)
        if (v != null && v > 0) sum += v
      }
      return sum
    })
    const stackNegTotals = perioden.map((p) => {
      let sum = 0
      for (const s of serien) {
        const v = getPlotVal(s, p.key)
        if (v != null && v < 0) sum += v
      }
      return sum
    })

    const calcDomain = (list: SecCompanyKpiSerie[], forcePct = false): [number, number] => {
      if (displayMode === 'mix100') return [0, 100]
      if (istGestapelt) {
        return niceDomain(Math.min(0, ...stackNegTotals), Math.max(0, ...stackPosTotals), true)
      }
      let minV = Infinity
      let maxV = -Infinity
      for (const s of list) {
        for (const p of perioden) {
          const v = getPlotVal(s, p.key)
          if (v == null || !Number.isFinite(v)) continue
          if (v < minV) minV = v
          if (v > maxV) maxV = v
        }
      }
      if (!Number.isFinite(minV)) return [0, forcePct ? 100 : 10]
      return niceDomain(minV, maxV, displayMode === 'absolut' ? !forcePct : true)
    }

    const useRightOnly = linksSerien.length === 0 && rechtsSerien.length > 0
    const leftDomain = useRightOnly
      ? calcDomain(rechtsSerien, true)
      : calcDomain(linksSerien, displayMode === 'yoy' || displayMode === 'mix100')
    const rightDomain = hatDual ? calcDomain(rechtsSerien, true) : null

    return {
      perioden,
      werteBySerie,
      getPlotVal,
      linksSerien: useRightOnly ? [] : linksSerien,
      rechtsSerien: useRightOnly ? [] : rechtsSerien,
      useRightOnly,
      hatDual,
      istGestapelt,
      stackPosTotals,
      leftDomain,
      rightDomain,
    }
  }, [serien, zeitModus, limit, displayMode])

  if (serien.length === 0) {
    return (
      <div className="flex h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-[var(--app-border-strong)] bg-[var(--app-bg)]/40 px-4 text-center">
        <p className="text-sm font-medium text-[var(--app-text)]">
          Keine KPIs ausgewählt
        </p>
        <p className="mt-1 text-xs text-[var(--app-text-muted)]">
          Wähle oben ein Preset (z. B. <span className="text-sky-300">Segment-Umsätze</span> oder{' '}
          <span className="text-emerald-300">Konzern-Margen</span>) oder klicke unten Zeilen in der Tabelle an.
        </p>
      </div>
    )
  }

  const n = daten.perioden.length
  const scrollNeeded = n > 18
  const svgW = scrollNeeded ? Math.max(820, n * 44) : 920
  const svgH = 310
  const padL = 62
  const padR = daten.hatDual ? 60 : 20
  const padT = 20
  const padB = 38
  const plotW = svgW - padL - padR
  const plotH = svgH - padT - padB

  const yLeft = (v: number) => {
    const [lo, hi] = daten.leftDomain
    return padT + ((hi - v) / (hi - lo || 1)) * plotH
  }
  const yRight = (v: number) => {
    const [lo, hi] = daten.rightDomain ?? daten.leftDomain
    return padT + ((hi - v) / (hi - lo || 1)) * plotH
  }
  const xCenter = (i: number) => padL + ((i + 0.5) / Math.max(n, 1)) * plotW
  const zeroYLeft = yLeft(0)
  const labelStride = n > 28 ? 3 : n > 14 ? 2 : 1

  // Balkenserien ermitteln (für Gruppierung nebeneinander im Modus 'absolut'/'yoy')
  const serienAlsBalken = (s: SecCompanyKpiSerie): boolean => {
    if (daten.istGestapelt) return true
    if (chartTyp === 'balken') return true
    if (chartTyp === 'linie' || chartTyp === 'flaeche') return false
    if (displayMode === 'index100') return false
    if (displayMode === 'yoy') return true
    return !istRechteAchseSerie(s)
  }

  const barSeriesList = serien.filter(serienAlsBalken)
  const barCount = Math.max(1, barSeriesList.length)
  const groupSlotW = (plotW / Math.max(n, 1)) * 0.76
  const singleBarW = daten.istGestapelt
    ? Math.max(10, Math.min(44, groupSlotW))
    : Math.max(5, Math.min(34, (groupSlotW - (barCount - 1) * 2) / barCount))

  const ticks = 4
  const leftTicks = Array.from({ length: ticks + 1 }, (_, i) => {
    const [lo, hi] = daten.leftDomain
    return lo + ((hi - lo) / ticks) * i
  })
  const rightTicks = daten.rightDomain
    ? Array.from({ length: ticks + 1 }, (_, i) => {
        const [lo, hi] = daten.rightDomain!
        return lo + ((hi - lo) / ticks) * i
      })
    : []

  const hoverPeriode = hoverIdx != null ? daten.perioden[hoverIdx] : null
  const leftIsPct =
    displayMode === 'yoy' ||
    displayMode === 'mix100' ||
    (daten.useRightOnly && serien.every((s) => s.einheit === 'prozent'))

  return (
    <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-bg)]/60 p-3.5">
      {/* Aktive Serien-Chips */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {serien.map((s) => {
            const farbe = farbMap.get(s.id) ?? '#38bdf8'
            const rechts = daten.hatDual && istRechteAchseSerie(s)
            return (
              <span
                key={s.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--app-border)] bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-[var(--app-text)]"
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: farbe }}
                  aria-hidden
                />
                <span className="max-w-[190px] truncate">{s.name}</span>
                {rechts ? (
                  <span className="text-[9px] text-[var(--app-text-muted)]">(R)</span>
                ) : null}
                <button
                  type="button"
                  onClick={() => onEntfernen(s.id)}
                  className="ml-0.5 rounded-full px-1 text-[11px] leading-none text-[var(--app-text-muted)] hover:bg-white/10 hover:text-[var(--app-text)]"
                  title={`${s.name} aus Chart entfernen`}
                  aria-label={`${s.name} entfernen`}
                >
                  ×
                </button>
              </span>
            )
          })}
          {serien.length > 1 ? (
            <button
              type="button"
              onClick={onAlleAbwaehlen}
              className="rounded-full px-2 py-1 text-[10px] font-medium text-[var(--app-text-muted)] hover:bg-white/10 hover:text-[var(--app-text)]"
            >
              Alle abwählen
            </button>
          ) : null}
        </div>
      </div>

      {/* Chart-Toolbar */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-y border-[var(--app-border)]/60 py-2">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              ['absolut', 'Absolut'],
              ['gestapelt', 'Gestapelt'],
              ['mix100', '100 % Mix'],
              ['yoy', 'YoY %'],
              ['index100', 'Index = 100'],
            ] as const
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => setDisplayMode(id)}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                displayMode === id
                  ? 'bg-sky-600/90 text-white'
                  : 'bg-white/[0.04] text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!daten.istGestapelt ? (
            <div className="inline-flex rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-0.5">
              {(
                [
                  ['auto', 'Auto'],
                  ['balken', 'Balken'],
                  ['linie', 'Linie'],
                  ['flaeche', 'Fläche'],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setChartTyp(id)}
                  className={`rounded px-2 py-0.5 text-[10px] font-medium transition ${
                    chartTyp === id
                      ? 'bg-white/15 text-[var(--app-text)]'
                      : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          ) : null}
          <button
            type="button"
            onClick={() => setZeigeLabels((v) => !v)}
            className={`rounded-md border px-2 py-1 text-[10px] font-medium transition ${
              zeigeLabels
                ? 'border-sky-400/50 bg-sky-500/15 text-sky-200'
                : 'border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
            }`}
          >
            Labels
          </button>
          <button
            type="button"
            onClick={() => setZeigeGitter((v) => !v)}
            className={`rounded-md border px-2 py-1 text-[10px] font-medium transition ${
              zeigeGitter
                ? 'border-sky-400/50 bg-sky-500/15 text-sky-200'
                : 'border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
            }`}
          >
            Gitter
          </button>
        </div>
      </div>

      {/* SVG + Hover-Tooltip */}
      <div className="relative">
        <div className={appTableScrollClassName} onMouseLeave={() => setHoverIdx(null)}>
          <svg
            width={scrollNeeded ? svgW : '100%'}
            height={svgH}
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="block min-w-[460px] select-none"
            role="img"
            aria-label="Interaktiver KPI-Multi-Series-Chart"
          >
            {/* Gitter & Y-Achsen */}
            {leftTicks.map((tv, i) => {
              const y = yLeft(tv)
              return (
                <g key={`lt-${i}`}>
                  {zeigeGitter ? (
                    <line
                      x1={padL}
                      y1={y}
                      x2={svgW - padR}
                      y2={y}
                      stroke="rgba(148,163,184,0.12)"
                      strokeWidth="1"
                    />
                  ) : null}
                  <text
                    x={padL - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    className="fill-[var(--app-text-muted)] text-[10px] tabular-nums"
                  >
                    {formatAchseZahl(
                      tv,
                      leftIsPct,
                      daten.linksSerien[0]?.einheitLabel ?? serien[0]?.einheitLabel,
                    )}
                  </text>
                </g>
              )
            })}

            {daten.hatDual
              ? rightTicks.map((tv, i) => {
                  const y = yRight(tv)
                  return (
                    <text
                      key={`rt-${i}`}
                      x={svgW - padR + 8}
                      y={y + 3.5}
                      textAnchor="start"
                      className="fill-sky-300/80 text-[10px] tabular-nums"
                    >
                      {formatAchseZahl(
                        tv,
                        daten.rechtsSerien.every((s) => s.einheit === 'prozent'),
                        daten.rechtsSerien[0]?.einheitLabel,
                      )}
                    </text>
                  )
                })
              : null}

            {/* Nulllinie */}
            {daten.leftDomain[0] < 0 && daten.leftDomain[1] > 0 ? (
              <line
                x1={padL}
                y1={zeroYLeft}
                x2={svgW - padR}
                y2={zeroYLeft}
                stroke="rgba(148,163,184,0.38)"
                strokeWidth="1"
              />
            ) : null}

            {/* Hover-Highlight-Streifen */}
            {hoverIdx != null ? (
              <rect
                x={xCenter(hoverIdx) - plotW / Math.max(n, 1) / 2}
                y={padT}
                width={plotW / Math.max(n, 1)}
                height={plotH}
                fill="rgba(56,189,248,0.06)"
              />
            ) : null}

            {/* Gestapelt / 100 % Mix */}
            {daten.istGestapelt
              ? daten.perioden.map((p, pi) => {
                  const cx = xCenter(pi)
                  let posAcc = 0
                  let negAcc = 0
                  const totalPos = daten.stackPosTotals[pi] || 1
                  return (
                    <g key={`stk-${p.key}`}>
                      {serien.map((s) => {
                        const raw = daten.getPlotVal(s, p.key)
                        if (raw == null || raw === 0) return null
                        if (displayMode === 'mix100' && raw < 0) return null
                        const val = displayMode === 'mix100' ? (raw / totalPos) * 100 : raw
                        const farbe = farbMap.get(s.id) ?? '#38bdf8'
                        if (val >= 0) {
                          const yTop = yLeft(posAcc + val)
                          const yBot = yLeft(posAcc)
                          posAcc += val
                          return (
                            <rect
                              key={s.id}
                              x={cx - singleBarW / 2}
                              y={yTop}
                              width={singleBarW}
                              height={Math.max(1, yBot - yTop)}
                              fill={farbe}
                              opacity={hoverIdx == null || hoverIdx === pi ? 0.9 : 0.45}
                            />
                          )
                        } else {
                          const yTop = yLeft(negAcc)
                          const yBot = yLeft(negAcc + val)
                          negAcc += val
                          return (
                            <rect
                              key={s.id}
                              x={cx - singleBarW / 2}
                              y={yTop}
                              width={singleBarW}
                              height={Math.max(1, yBot - yTop)}
                              fill={farbe}
                              opacity={hoverIdx == null || hoverIdx === pi ? 0.9 : 0.45}
                            />
                          )
                        }
                      })}
                    </g>
                  )
                })
              : null}

            {/* Gruppierte Balken */}
            {!daten.istGestapelt && barSeriesList.length > 0
              ? daten.perioden.map((p, pi) => {
                  const cx = xCenter(pi)
                  const totalW = barCount * singleBarW + (barCount - 1) * 2
                  const startX = cx - totalW / 2
                  return (
                    <g key={`bg-${p.key}`}>
                      {barSeriesList.map((s, bi) => {
                        const v = daten.getPlotVal(s, p.key)
                        if (v == null) return null
                        const useR = daten.hatDual && istRechteAchseSerie(s)
                        const yFn = useR ? yRight : yLeft
                        const yZero = yFn(0)
                        const yVal = yFn(v)
                        const y = Math.min(yVal, yZero)
                        const h = Math.max(1.5, Math.abs(yZero - yVal))
                        const x = startX + bi * (singleBarW + 2)
                        const farbe = farbMap.get(s.id) ?? '#38bdf8'
                        return (
                          <g key={s.id}>
                            <rect
                              x={x}
                              y={y}
                              width={singleBarW}
                              height={h}
                              rx="2.5"
                              fill={farbe}
                              opacity={hoverIdx == null || hoverIdx === pi ? 0.88 : 0.4}
                            />
                            {zeigeLabels && barCount <= 2 && (pi === 0 || pi === n - 1 || pi % labelStride === 0) ? (
                              <text
                                x={x + singleBarW / 2}
                                y={v < 0 ? y + h + 10 : Math.max(11, y - 4)}
                                textAnchor="middle"
                                className="fill-[var(--app-text)] text-[9px] tabular-nums"
                              >
                                {formatAchseZahl(v, displayMode === 'yoy' || s.einheit === 'prozent', s.einheitLabel)}
                              </text>
                            ) : null}
                          </g>
                        )
                      })}
                    </g>
                  )
                })
              : null}

            {/* Linien / Flächen */}
            {!daten.istGestapelt
              ? serien
                  .filter((s) => !serienAlsBalken(s))
                  .map((s) => {
                    const farbe = farbMap.get(s.id) ?? '#34d399'
                    const useR = daten.hatDual && istRechteAchseSerie(s)
                    const yFn = useR ? yRight : yLeft
                    const pts: { x: number; y: number; v: number; i: number }[] = []
                    daten.perioden.forEach((p, i) => {
                      const v = daten.getPlotVal(s, p.key)
                      if (v == null) return
                      pts.push({ x: xCenter(i), y: yFn(v), v, i })
                    })
                    if (pts.length === 0) return null
                    const linePath = pts
                      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
                      .join(' ')
                    const baseLine = yFn(0)
                    const areaPath = `${linePath} L${pts.at(-1)!.x.toFixed(1)},${baseLine.toFixed(1)} L${pts[0]!.x.toFixed(1)},${baseLine.toFixed(1)} Z`

                    return (
                      <g key={`ln-${s.id}`}>
                        {chartTyp === 'flaeche' && pts.length > 1 ? (
                          <path d={areaPath} fill={farbe} opacity="0.14" />
                        ) : null}
                        {pts.length > 1 ? (
                          <path
                            d={linePath}
                            fill="none"
                            stroke={farbe}
                            strokeWidth="2.2"
                            strokeLinejoin="round"
                            strokeLinecap="round"
                          />
                        ) : null}
                        {pts.map((pt) => (
                          <g key={pt.i}>
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r={hoverIdx === pt.i ? 5 : n > 24 ? 2.5 : 3.5}
                              fill={farbe}
                              stroke="#0b1120"
                              strokeWidth="1.2"
                            />
                            {zeigeLabels && (pt.i === 0 || pt.i === n - 1 || pt.i % labelStride === 0) ? (
                              <text
                                x={pt.x}
                                y={Math.max(11, pt.y - 7)}
                                textAnchor="middle"
                                className="fill-[var(--app-text)] text-[9px] font-medium tabular-nums"
                              >
                                {formatAchseZahl(
                                  pt.v,
                                  displayMode === 'yoy' || s.einheit === 'prozent',
                                  s.einheitLabel,
                                )}
                              </text>
                            ) : null}
                          </g>
                        ))}
                      </g>
                    )
                  })
              : null}

            {/* X-Achsen-Labels */}
            {daten.perioden.map((p, i) => {
              if (i !== 0 && i !== n - 1 && i % labelStride !== 0) return null
              return (
                <text
                  key={`xl-${p.key}`}
                  x={xCenter(i)}
                  y={svgH - 12}
                  textAnchor="middle"
                  className="fill-[var(--app-text-muted)] text-[10px]"
                >
                  {p.label.replace(/^TTM /, '')}
                </text>
              )
            })}

            {/* Unsichtbare Hover-Zonen */}
            {daten.perioden.map((p, i) => (
              <rect
                key={`hz-${p.key}`}
                x={padL + (i / Math.max(n, 1)) * plotW}
                y={padT}
                width={plotW / Math.max(n, 1)}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(i)}
              />
            ))}
          </svg>
        </div>

        {/* Schwebender Tooltip */}
        {hoverPeriode && hoverIdx != null ? (
          <div className="pointer-events-none mt-2 rounded-lg border border-[var(--app-border-strong)] bg-[#0b1120]/95 px-3 py-2 shadow-xl sm:absolute sm:right-3 sm:top-2 sm:mt-0 sm:min-w-[230px]">
            <div className="mb-1.5 flex items-center justify-between border-b border-white/10 pb-1 text-[11px] font-semibold text-[var(--app-text)]">
              <span>{hoverPeriode.label}</span>
              <span className="text-[10px] font-normal text-[var(--app-text-muted)]">
                {displayMode === 'yoy'
                  ? 'YoY %'
                  : displayMode === 'mix100'
                    ? 'Mix %'
                    : displayMode === 'index100'
                      ? 'Index = 100'
                      : zeitModus === 'ttm'
                        ? 'TTM'
                        : ''}
              </span>
            </div>
            <div className="space-y-1">
              {serien.map((s) => {
                const pt = daten.werteBySerie.get(s.id)?.get(hoverPeriode.key)
                const plotV = daten.getPlotVal(s, hoverPeriode.key)
                if (plotV == null && !pt) return null
                const farbe = farbMap.get(s.id) ?? '#38bdf8'
                const mixAnteil =
                  daten.istGestapelt && plotV != null && plotV > 0 && daten.stackPosTotals[hoverIdx]
                    ? (plotV / daten.stackPosTotals[hoverIdx]!) * 100
                    : null
                return (
                  <div key={s.id} className="flex items-center justify-between gap-3 text-[11px]">
                    <span className="flex min-w-0 items-center gap-1.5 text-[var(--app-text-muted)]">
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: farbe }} />
                      <span className="max-w-[140px] truncate">{s.name}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5 tabular-nums text-[var(--app-text)]">
                      <span className="font-medium">
                        {formatKpiTooltipWert(
                          displayMode === 'mix100' ? mixAnteil : plotV,
                          s,
                          displayMode,
                        )}
                      </span>
                      {displayMode === 'gestapelt' && mixAnteil != null ? (
                        <span className="text-[9px] text-[var(--app-text-muted)]">
                          ({mixAnteil.toFixed(0)} %)
                        </span>
                      ) : null}
                      {displayMode === 'absolut' && pt?.yoyPct != null ? (
                        <span
                          className={`text-[9px] ${
                            pt.yoyPct > 0.5
                              ? 'text-emerald-300'
                              : pt.yoyPct < -0.5
                                ? 'text-rose-300'
                                : 'text-[var(--app-text-muted)]'
                          }`}
                        >
                          {pt.yoyPct > 0 ? '+' : ''}
                          {pt.yoyPct.toFixed(1)}%
                        </span>
                      ) : null}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}
