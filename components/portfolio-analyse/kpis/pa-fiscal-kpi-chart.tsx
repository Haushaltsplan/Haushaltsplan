'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'

import { appTableScrollClassName } from '@/components/page-shell'
import type {
  SecCompanyKpiSerie,
  SecKpiWertPunkt,
} from '@/lib/portfolio-analyse/sec-company-kpis-types'

export type ChartDisplayMode = 'absolut' | 'gestapelt' | 'mix100' | 'yoy' | 'index100'
export type ChartTyp = 'auto' | 'balken' | 'linie' | 'flaeche'
export type KpiZeitModus = 'jahr' | 'quartal' | 'ttm'

export const KPI_SERIES_FARBEN = [
  '#0ea5e9', // sky-500
  '#10b981', // emerald-500
  '#f59e0b', // amber-500
  '#8b5cf6', // violet-500
  '#f43f5e', // rose-500
  '#14b8a6', // teal-500
  '#f97316', // orange-500
  '#3b82f6', // blue-500
  '#d946ef', // fuchsia-500
  '#eab308', // yellow-500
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
    if (serie.einheit === 'prozent') {
      const sign = v > 0 ? '+' : ''
      return `${sign}${v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Pp.`
    }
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
  if (!mitNull) lo -= span * 0.1
  hi += span * 0.12
  return [lo, hi]
}

export function PaFiscalKpiChart({
  serien,
  farbMap,
  zeitModus,
  limit,
  displayMode: controlledDisplayMode,
  onDisplayModeChange,
  chartTyp: controlledChartTyp,
  onChartTypChange,
  onEntfernen,
  onAlleAbwaehlen,
}: {
  serien: SecCompanyKpiSerie[]
  farbMap: Map<string, string>
  zeitModus: KpiZeitModus
  limit: number
  displayMode?: ChartDisplayMode
  onDisplayModeChange?: (mode: ChartDisplayMode) => void
  chartTyp?: ChartTyp
  onChartTypChange?: (typ: ChartTyp) => void
  onEntfernen: (id: string) => void
  onAlleAbwaehlen: () => void
}) {
  const gradPrefix = useId().replace(/:/g, '')
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const [containerW, setContainerW] = useState(900)
  const [innerDisplayMode, setInnerDisplayMode] = useState<ChartDisplayMode>('absolut')
  const [innerChartTyp, setInnerChartTyp] = useState<ChartTyp>('auto')
  const [zeigeLabels, setZeigeLabels] = useState(false)
  const [zeigeGitter, setZeigeGitter] = useState(true)
  const [zeigeSchnitt, setZeigeSchnitt] = useState(false)
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const [hoverSerieId, setHoverSerieId] = useState<string | null>(null)
  const [stummIds, setStummIds] = useState<Set<string>>(new Set())
  const [pinStartIdx, setPinStartIdx] = useState<number | null>(null)
  const [pinEndIdx, setPinEndIdx] = useState<number | null>(null)

  const displayMode = controlledDisplayMode ?? innerDisplayMode
  const setDisplayMode = (m: ChartDisplayMode) => {
    setInnerDisplayMode(m)
    onDisplayModeChange?.(m)
  }
  const chartTyp = controlledChartTyp ?? innerChartTyp
  const setChartTyp = (t: ChartTyp) => {
    setInnerChartTyp(t)
    onChartTypChange?.(t)
  }

  useEffect(() => {
    const el = wrapRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width
      if (w && w > 240) setContainerW(Math.round(w))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Escape löst Perioden-Delta-Pin
  useEffect(() => {
    if (pinStartIdx == null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPinStartIdx(null)
        setPinEndIdx(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pinStartIdx])

  // Aktive sichtbare Serien (Mute entfernt sie nur temporär aus dem Plot)
  const sichtbareSerien = useMemo(
    () => serien.filter((s) => !stummIds.has(s.id)),
    [serien, stummIds],
  )

  const daten = useMemo(() => {
    const periodenMap = new Map<string, { label: string; endDate: string; fiskalJahr: number; quartal: number | null }>()
    const werteBySerie = new Map<string, Map<string, SecKpiWertPunkt>>()

    for (const s of sichtbareSerien) {
      const m = new Map<string, SecKpiWertPunkt>()
      for (const p of punkteFuerModus(s, zeitModus)) {
        m.set(p.periodenKey, p)
        if (!periodenMap.has(p.periodenKey)) {
          periodenMap.set(p.periodenKey, {
            label: p.label,
            endDate: p.endDate,
            fiskalJahr: p.fiskalJahr,
            quartal: p.quartal,
          })
        }
      }
      werteBySerie.set(s.id, m)
    }

    const perioden = [...periodenMap.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-limit)
      .map(([key, meta]) => ({ key, ...meta }))

    // Basiswerte für Index = 100
    const baseBySerie = new Map<string, number>()
    if (displayMode === 'index100') {
      for (const s of sichtbareSerien) {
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
      if (displayMode === 'yoy') {
        return s.einheit === 'prozent' ? (pt.yoyDeltaPp ?? pt.yoyPct) : pt.yoyPct
      }
      if (displayMode === 'index100') {
        const base = baseBySerie.get(s.id)
        if (!base || Math.abs(base) < 0.0001) return null
        return (pt.wert / base) * 100
      }
      return pt.wert
    }

    const linksSerien =
      displayMode === 'absolut'
        ? sichtbareSerien.filter((s) => !istRechteAchseSerie(s))
        : sichtbareSerien
    const rechtsSerien =
      displayMode === 'absolut'
        ? sichtbareSerien.filter((s) => istRechteAchseSerie(s))
        : []
    const hatDual = linksSerien.length > 0 && rechtsSerien.length > 0

    const istGestapelt = displayMode === 'gestapelt' || displayMode === 'mix100'
    const stackPosTotals = perioden.map((p) => {
      let sum = 0
      for (const s of sichtbareSerien) {
        const v = getPlotVal(s, p.key)
        if (v != null && v > 0) sum += v
      }
      return sum
    })
    const stackNegTotals = perioden.map((p) => {
      let sum = 0
      for (const s of sichtbareSerien) {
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

    // Ø-Durchschnitt der ersten (oder gehoverten) Serie auf passender Achse
    let avgInfo: { wert: number; serie: SecCompanyKpiSerie; useRight: boolean } | null = null
    if (sichtbareSerien.length > 0 && !istGestapelt && displayMode !== 'index100') {
      const target =
        (hoverSerieId ? sichtbareSerien.find((s) => s.id === hoverSerieId) : null) ??
        (rechtsSerien.length === 1 ? rechtsSerien[0]! : sichtbareSerien[0]!)
      const vals = perioden
        .map((p) => getPlotVal(target, p.key))
        .filter((v): v is number => v != null && Number.isFinite(v))
      if (vals.length >= 2) {
        avgInfo = {
          wert: vals.reduce((a, b) => a + b, 0) / vals.length,
          serie: target,
          useRight: hatDual && istRechteAchseSerie(target),
        }
      }
    }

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
      stackNegTotals,
      leftDomain,
      rightDomain,
      avgInfo,
    }
  }, [sichtbareSerien, zeitModus, limit, displayMode, hoverSerieId])

  const deltaVergleich = useMemo(() => {
    if (pinStartIdx == null) return null
    const endIdx = pinEndIdx ?? hoverIdx
    if (endIdx == null || endIdx === pinStartIdx) return null
    const i1 = Math.min(pinStartIdx, endIdx)
    const i2 = Math.max(pinStartIdx, endIdx)
    const p1 = daten.perioden[i1]
    const p2 = daten.perioden[i2]
    if (!p1 || !p2) return null

    const jahreDiff =
      zeitModus === 'jahr'
        ? Math.max(0, p2.fiskalJahr - p1.fiskalJahr)
        : Math.max(
            0,
            (Date.parse(p2.endDate) - Date.parse(p1.endDate)) / (365.25 * 86_400_000),
          )

    const items = sichtbareSerien
      .map((s) => {
        const v1 = daten.werteBySerie.get(s.id)?.get(p1.key)?.wert
        const v2 = daten.werteBySerie.get(s.id)?.get(p2.key)?.wert
        if (v1 == null || v2 == null) return null
        if (s.einheit === 'prozent') {
          return {
            serie: s,
            label: `${v2 - v1 > 0 ? '+' : ''}${(v2 - v1).toLocaleString('de-DE', {
              minimumFractionDigits: 1,
              maximumFractionDigits: 1,
            })} Pp.`,
            pos: v2 - v1 >= 0,
          }
        }
        if (v1 <= 0 || v2 <= 0) {
          const diff = v2 - v1
          return {
            serie: s,
            label: `${diff > 0 ? '+' : ''}${formatAchseZahl(diff, false, s.einheitLabel)}`,
            pos: diff >= 0,
          }
        }
        const totalPct = ((v2 - v1) / Math.abs(v1)) * 100
        const cagr = jahreDiff >= 0.9 ? (Math.pow(v2 / v1, 1 / jahreDiff) - 1) * 100 : null
        return {
          serie: s,
          label: `${totalPct > 0 ? '+' : ''}${totalPct.toLocaleString('de-DE', {
            maximumFractionDigits: 1,
          })} %${cagr != null && Number.isFinite(cagr) ? ` (${cagr > 0 ? '+' : ''}${cagr.toLocaleString('de-DE', { maximumFractionDigits: 1 })} % p.a.)` : ''}`,
          pos: totalPct >= 0,
        }
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))

    return { i1, i2, p1, p2, jahreDiff, items }
  }, [pinStartIdx, pinEndIdx, hoverIdx, daten, sichtbareSerien, zeitModus])

  if (serien.length === 0) {
    return (
      <div className="flex h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-[var(--app-border-strong)] bg-[var(--app-surface-muted)]/40 px-4 text-center">
        <p className="text-sm font-medium text-[var(--app-text)]">Keine KPIs ausgewählt</p>
        <p className="mt-1 text-xs text-[var(--app-text-muted)]">
          Klicke oben auf eine <span className="text-teal-600 dark:text-teal-300">Segment-Karte</span>,
          wähle ein Preset oder klicke unten Zeilen in der Tabelle an.
        </p>
      </div>
    )
  }

  const n = daten.perioden.length
  const minBarSpace = n > 18 ? 44 : 0
  const scrollNeeded = n > 18 && n * minBarSpace > containerW
  const svgW = scrollNeeded ? n * minBarSpace : Math.max(460, containerW)
  const svgH = 330
  const padL = 66
  const padR = daten.hatDual ? 64 : 24
  const padT = 24
  const padB = 40
  const plotW = Math.max(120, svgW - padL - padR)
  const plotH = svgH - padT - padB

  const yLeft = (v: number) => {
    const [lo, hi] = daten.leftDomain
    return padT + ((hi - v) / (hi - lo || 1)) * plotH
  }
  const yRight = (v: number) => {
    const [lo, hi] = daten.rightDomain ?? daten.leftDomain
    return padT + ((hi - v) / (hi - lo || 1)) * plotH
  }
  const slotW = plotW / Math.max(n, 1)
  const xCenter = (i: number) => padL + (i + 0.5) * slotW
  const zeroYLeft = yLeft(0)
  const labelStride = n > 30 ? 4 : n > 18 ? 3 : n > 12 ? 2 : 1

  const serienAlsBalken = (s: SecCompanyKpiSerie): boolean => {
    if (daten.istGestapelt) return true
    if (chartTyp === 'balken') return true
    if (chartTyp === 'linie' || chartTyp === 'flaeche') return false
    if (displayMode === 'index100') return false
    if (displayMode === 'yoy') return true
    return !istRechteAchseSerie(s)
  }

  const barSeriesList = sichtbareSerien.filter(serienAlsBalken)
  const barCount = Math.max(1, barSeriesList.length)
  const groupSlotW = slotW * 0.74
  const singleBarW = daten.istGestapelt
    ? Math.max(10, Math.min(48, groupSlotW))
    : Math.max(5, Math.min(36, (groupSlotW - (barCount - 1) * 3) / barCount))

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
    (daten.useRightOnly && sichtbareSerien.every((s) => s.einheit === 'prozent'))

  const leftAxisUnitLabel =
    displayMode === 'mix100'
      ? 'Anteil %'
      : displayMode === 'index100'
        ? 'Index = 100'
        : displayMode === 'yoy'
          ? 'Δ YoY'
          : (daten.linksSerien[0]?.einheitLabel ?? sichtbareSerien[0]?.einheitLabel ?? '')
  const rightAxisUnitLabel = daten.rechtsSerien[0]?.einheitLabel ?? '%'

  const handleToggleMute = (id: string) => {
    setStummIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleSolo = (id: string) => {
    setStummIds((prev) => {
      const alleAnderenStumm = serien.filter((s) => s.id !== id).every((s) => prev.has(s.id))
      if (alleAnderenStumm) return new Set()
      return new Set(serien.filter((s) => s.id !== id).map((s) => s.id))
    })
  }

  const handlePeriodeClick = (i: number) => {
    if (pinStartIdx == null) {
      setPinStartIdx(i)
      setPinEndIdx(null)
    } else if (pinStartIdx === i) {
      setPinStartIdx(null)
      setPinEndIdx(null)
    } else if (pinEndIdx == null) {
      setPinEndIdx(i)
    } else {
      setPinStartIdx(i)
      setPinEndIdx(null)
    }
  }

  // Dynamische Tooltip-Positionierung: links oder rechts neben der gehoverten Spalte
  const tooltipAufLinks = hoverIdx != null && xCenter(hoverIdx) > svgW * 0.56

  return (
    <div ref={wrapRef} className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5">
      {/* Interaktive Serien-Chips */}
      <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
        {serien.map((s) => {
          const farbe = farbMap.get(s.id) ?? '#0ea5e9'
          const istStumm = stummIds.has(s.id)
          const rechts = daten.hatDual && istRechteAchseSerie(s)
          const isolated = hoverSerieId === s.id
          return (
            <div
              key={s.id}
              onMouseEnter={() => !istStumm && setHoverSerieId(s.id)}
              onMouseLeave={() => setHoverSerieId(null)}
              className={`group inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition ${
                istStumm
                  ? 'border-[var(--app-border)] bg-transparent text-[var(--app-text-muted)] line-through opacity-55'
                  : isolated
                    ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] text-[var(--app-text)]'
                    : 'border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[var(--app-text)] hover:border-[var(--app-border-strong)]'
              }`}
            >
              <button
                type="button"
                onClick={() => handleToggleMute(s.id)}
                className="flex items-center gap-1.5"
                title={istStumm ? 'Einblenden' : 'Ausblenden (Hover isoliert)'}
              >
                <span
                  className="h-2 w-2 rounded-full transition"
                  style={{ backgroundColor: istStumm ? '#64748b' : farbe }}
                  aria-hidden
                />
                <span className="max-w-[190px] truncate">{s.name}</span>
                {rechts ? (
                  <span className="text-[9px] text-[var(--app-text-muted)]">(R)</span>
                ) : null}
              </button>
              {serien.length > 1 ? (
                <button
                  type="button"
                  onClick={() => handleSolo(s.id)}
                  className="rounded px-1 text-[9px] text-[var(--app-text-muted)] opacity-0 transition hover:bg-black/10 hover:text-[var(--app-text)] group-hover:opacity-100 dark:hover:bg-white/10"
                  title="Nur diese Serie (Solo)"
                >
                  Solo
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setStummIds((prev) => {
                    const next = new Set(prev)
                    next.delete(s.id)
                    return next
                  })
                  onEntfernen(s.id)
                }}
                className="rounded-full px-1 text-[11px] leading-none text-[var(--app-text-muted)] hover:bg-black/10 hover:text-[var(--app-text)] dark:hover:bg-white/10"
                title={`${s.name} entfernen`}
                aria-label={`${s.name} entfernen`}
              >
                ×
              </button>
            </div>
          )
        })}
        {serien.length > 1 ? (
          <button
            type="button"
            onClick={() => {
              setStummIds(new Set())
              onAlleAbwaehlen()
            }}
            className="rounded-full px-2 py-0.5 text-[10px] font-medium text-[var(--app-text-muted)] hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)]"
          >
            Alle abwählen
          </button>
        ) : null}
      </div>

      {/* Chart-Toolbar */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-y border-[var(--app-border)] py-2">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              ['absolut', 'Absolut'],
              ['gestapelt', 'Gestapelt'],
              ['mix100', '100 % Mix'],
              ['yoy', 'YoY'],
              ['index100', 'Index = 100'],
            ] as const
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => setDisplayMode(id)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                displayMode === id
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'bg-[var(--app-surface-muted)] text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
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
                      ? 'bg-[var(--app-surface-hover)] text-[var(--app-text)] shadow-sm'
                      : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          ) : null}
          {!daten.istGestapelt && displayMode !== 'index100' ? (
            <button
              type="button"
              onClick={() => setZeigeSchnitt((v) => !v)}
              className={`rounded-md border px-2 py-1 text-[10px] font-medium transition ${
                zeigeSchnitt
                  ? 'border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                  : 'border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
              }`}
              title="Durchschnittslinie ein-/ausblenden"
            >
              Ø Linie
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setZeigeLabels((v) => !v)}
            className={`rounded-md border px-2 py-1 text-[10px] font-medium transition ${
              zeigeLabels
                ? 'border-sky-500/40 bg-sky-500/12 text-sky-700 dark:text-sky-300'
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
                ? 'border-sky-500/40 bg-sky-500/12 text-sky-700 dark:text-sky-300'
                : 'border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
            }`}
          >
            Gitter
          </button>
        </div>
      </div>

      {/* Perioden-Delta-Messleiste (Click-to-Compare) */}
      {deltaVergleich ? (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-500/30 bg-sky-500/[0.07] px-3 py-1.5 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[var(--app-text)]">
              {deltaVergleich.p1.label.replace(/^TTM /, '')} → {deltaVergleich.p2.label.replace(/^TTM /, '')}
              {deltaVergleich.jahreDiff >= 0.8
                ? ` (${deltaVergleich.jahreDiff.toFixed(deltaVergleich.jahreDiff % 1 === 0 ? 0 : 1)}J)`
                : ''}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {deltaVergleich.items.slice(0, 4).map((it) => (
                <span key={it.serie.id} className="inline-flex items-center gap-1 tabular-nums">
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: farbMap.get(it.serie.id) ?? '#0ea5e9' }}
                  />
                  <span className="max-w-[120px] truncate text-[var(--app-text-muted)]">{it.serie.name}:</span>
                  <span
                    className={`font-semibold ${
                      it.pos ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-300'
                    }`}
                  >
                    {it.label}
                  </span>
                </span>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setPinStartIdx(null)
              setPinEndIdx(null)
            }}
            className="rounded px-1.5 py-0.5 text-[10px] font-medium text-[var(--app-text-muted)] hover:bg-black/10 hover:text-[var(--app-text)] dark:hover:bg-white/10"
          >
            Lösen (Esc)
          </button>
        </div>
      ) : pinStartIdx != null && daten.perioden[pinStartIdx] ? (
        <div className="mb-2 flex items-center justify-between rounded-lg border border-sky-500/25 bg-sky-500/[0.05] px-3 py-1 text-[10px] text-[var(--app-text-muted)]">
          <span>
            Startpunkt fixiert: <strong className="text-[var(--app-text)]">{daten.perioden[pinStartIdx]!.label}</strong> — über zweite Periode fahren oder klicken zum Messen.
          </span>
          <button
            type="button"
            onClick={() => {
              setPinStartIdx(null)
              setPinEndIdx(null)
            }}
            className="hover:text-[var(--app-text)]"
          >
            Abbrechen
          </button>
        </div>
      ) : (
        <div className="mb-1.5 flex items-center justify-end text-[10px] text-[var(--app-text-muted)]/75">
          <span>Tipp: Klick auf zwei Perioden misst Delta &amp; CAGR</span>
        </div>
      )}

      {/* SVG + dynamischer Tooltip */}
      <div className="relative">
        <div
          className={scrollNeeded ? appTableScrollClassName : 'w-full overflow-hidden'}
          onMouseLeave={() => setHoverIdx(null)}
        >
          <svg
            width={scrollNeeded ? svgW : '100%'}
            height={svgH}
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="block select-none"
            role="img"
            aria-label="Interaktiver KPI-Multi-Series-Chart"
          >
            <defs>
              {serien.map((s) => {
                const farbe = farbMap.get(s.id) ?? '#0ea5e9'
                return (
                  <g key={`grad-${s.id}`}>
                    <linearGradient id={`${gradPrefix}-bar-${s.id}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={farbe} stopOpacity="0.96" />
                      <stop offset="100%" stopColor={farbe} stopOpacity="0.62" />
                    </linearGradient>
                    <linearGradient id={`${gradPrefix}-area-${s.id}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={farbe} stopOpacity="0.28" />
                      <stop offset="100%" stopColor={farbe} stopOpacity="0.02" />
                    </linearGradient>
                  </g>
                )
              })}
            </defs>

            {/* Achsen-Einheiten-Überschriften */}
            <text x={padL - 8} y={12} textAnchor="end" className="fill-[var(--app-text-muted)] text-[9px] font-medium uppercase tracking-wide">
              {leftAxisUnitLabel}
            </text>
            {daten.hatDual ? (
              <text x={svgW - padR + 8} y={12} textAnchor="start" className="fill-sky-600/80 text-[9px] font-medium uppercase tracking-wide dark:fill-sky-300/80">
                {rightAxisUnitLabel}
              </text>
            ) : null}

            {/* Delta-Auswahlband */}
            {deltaVergleich ? (
              <rect
                x={xCenter(deltaVergleich.i1) - slotW / 2}
                y={padT}
                width={(deltaVergleich.i2 - deltaVergleich.i1 + 1) * slotW}
                height={plotH}
                fill="rgba(14,165,233,0.08)"
              />
            ) : null}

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
                      stroke="var(--app-chart-grid)"
                      strokeWidth="1"
                      strokeDasharray={i === 0 ? undefined : '3 3'}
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
                      daten.linksSerien[0]?.einheitLabel ?? sichtbareSerien[0]?.einheitLabel,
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
                      className="fill-sky-600/85 text-[10px] tabular-nums dark:fill-sky-300/85"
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
                stroke="var(--app-chart-axis)"
                strokeWidth="1.2"
              />
            ) : null}

            {/* Pin-Markierung */}
            {pinStartIdx != null && daten.perioden[pinStartIdx] ? (
              <line
                x1={xCenter(pinStartIdx)}
                y1={padT}
                x2={xCenter(pinStartIdx)}
                y2={padT + plotH}
                stroke="#0ea5e9"
                strokeWidth="1.5"
                strokeDasharray="3 3"
              />
            ) : null}

            {/* Hover-Fadenkreuz & Streifen */}
            {hoverIdx != null ? (
              <g>
                <rect
                  x={xCenter(hoverIdx) - slotW / 2}
                  y={padT}
                  width={slotW}
                  height={plotH}
                  fill="var(--app-accent-soft)"
                  opacity="0.5"
                />
                <line
                  x1={xCenter(hoverIdx)}
                  y1={padT}
                  x2={xCenter(hoverIdx)}
                  y2={padT + plotH}
                  stroke="var(--app-chart-axis)"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
              </g>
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
                      {sichtbareSerien.map((s) => {
                        const raw = daten.getPlotVal(s, p.key)
                        if (raw == null || raw === 0) return null
                        if (displayMode === 'mix100' && raw < 0) return null
                        const val = displayMode === 'mix100' ? (raw / totalPos) * 100 : raw
                        const dimmedSerie = hoverSerieId != null && hoverSerieId !== s.id
                        const dimmedCol = hoverIdx != null && hoverIdx !== pi
                        const opacity = dimmedSerie ? 0.18 : dimmedCol ? 0.52 : 0.96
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
                              fill={`url(#${gradPrefix}-bar-${s.id})`}
                              opacity={opacity}
                              className="transition-opacity duration-150"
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
                              fill={`url(#${gradPrefix}-bar-${s.id})`}
                              opacity={opacity}
                              className="transition-opacity duration-150"
                            />
                          )
                        }
                      })}
                      {/* Gesamt-Label über Stapel */}
                      {zeigeLabels && displayMode === 'gestapelt' && daten.stackPosTotals[pi]! > 0 && (pi === 0 || pi === n - 1 || pi % labelStride === 0) ? (
                        <text
                          x={cx}
                          y={Math.max(11, yLeft(posAcc) - 5)}
                          textAnchor="middle"
                          className="fill-[var(--app-text)] text-[9px] font-medium tabular-nums"
                        >
                          {formatAchseZahl(posAcc, false, sichtbareSerien[0]?.einheitLabel)}
                        </text>
                      ) : null}
                    </g>
                  )
                })
              : null}

            {/* Gruppierte Balken */}
            {!daten.istGestapelt && barSeriesList.length > 0
              ? daten.perioden.map((p, pi) => {
                  const cx = xCenter(pi)
                  const totalW = barCount * singleBarW + (barCount - 1) * 3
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
                        const x = startX + bi * (singleBarW + 3)
                        const dimmedSerie = hoverSerieId != null && hoverSerieId !== s.id
                        const dimmedCol = hoverIdx != null && hoverIdx !== pi
                        const opacity = dimmedSerie ? 0.16 : dimmedCol ? 0.5 : 0.96
                        return (
                          <g key={s.id}>
                            <rect
                              x={x}
                              y={y}
                              width={singleBarW}
                              height={h}
                              rx="3"
                              fill={`url(#${gradPrefix}-bar-${s.id})`}
                              opacity={opacity}
                              className="transition-opacity duration-150"
                            />
                            {zeigeLabels && barCount <= 2 && (pi === 0 || pi === n - 1 || pi % labelStride === 0) ? (
                              <text
                                x={x + singleBarW / 2}
                                y={v < 0 ? y + h + 11 : Math.max(11, y - 5)}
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
              ? sichtbareSerien
                  .filter((s) => !serienAlsBalken(s))
                  .map((s) => {
                    const farbe = farbMap.get(s.id) ?? '#10b981'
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
                    const baseLine = yFn(Math.max((useR ? daten.rightDomain! : daten.leftDomain)[0], 0))
                    const areaPath = `${linePath} L${pts.at(-1)!.x.toFixed(1)},${baseLine.toFixed(1)} L${pts[0]!.x.toFixed(1)},${baseLine.toFixed(1)} Z`
                    const dimmedSerie = hoverSerieId != null && hoverSerieId !== s.id

                    return (
                      <g
                        key={`ln-${s.id}`}
                        opacity={dimmedSerie ? 0.18 : 1}
                        className="transition-opacity duration-150"
                      >
                        {chartTyp === 'flaeche' && pts.length > 1 ? (
                          <path d={areaPath} fill={`url(#${gradPrefix}-area-${s.id})`} />
                        ) : null}
                        {pts.length > 1 ? (
                          <path
                            d={linePath}
                            fill="none"
                            stroke={farbe}
                            strokeWidth={hoverSerieId === s.id ? 2.8 : 2.2}
                            strokeLinejoin="round"
                            strokeLinecap="round"
                          />
                        ) : null}
                        {pts.map((pt) => (
                          <g key={pt.i}>
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r={hoverIdx === pt.i ? 5.2 : n > 24 ? 2.3 : 3.2}
                              fill={farbe}
                              stroke="var(--app-surface)"
                              strokeWidth="1.4"
                            />
                            {zeigeLabels && (pt.i === 0 || pt.i === n - 1 || pt.i % labelStride === 0) ? (
                              <text
                                x={pt.x}
                                y={Math.max(11, pt.y - 8)}
                                textAnchor="middle"
                                className="fill-[var(--app-text)] text-[9px] font-semibold tabular-nums"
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

            {/* Durchschnitts-Referenzlinie */}
            {zeigeSchnitt && daten.avgInfo ? (() => {
              const yAvg = daten.avgInfo.useRight
                ? yRight(daten.avgInfo.wert)
                : yLeft(daten.avgInfo.wert)
              const avgTxt = formatKpiTooltipWert(daten.avgInfo.wert, daten.avgInfo.serie, displayMode)
              return (
                <g pointerEvents="none">
                  <line
                    x1={padL}
                    y1={yAvg}
                    x2={svgW - padR}
                    y2={yAvg}
                    stroke="#f59e0b"
                    strokeWidth="1.4"
                    strokeDasharray="5 4"
                    opacity="0.85"
                  />
                  <rect
                    x={padL + 6}
                    y={yAvg - 17}
                    width={Math.min(130, avgTxt.length * 6.5 + 26)}
                    height={16}
                    rx="4"
                    fill="#f59e0b"
                    opacity="0.92"
                  />
                  <text
                    x={padL + 11}
                    y={yAvg - 6}
                    className="fill-slate-950 text-[9px] font-bold tabular-nums"
                  >
                    Ø {avgTxt}
                  </text>
                </g>
              )
            })() : null}

            {/* X-Achsen-Labels */}
            {daten.perioden.map((p, i) => {
              if (i !== 0 && i !== n - 1 && i % labelStride !== 0) return null
              const isHover = hoverIdx === i
              const isPinned = pinStartIdx === i || pinEndIdx === i
              return (
                <text
                  key={`xl-${p.key}`}
                  x={xCenter(i)}
                  y={svgH - 13}
                  textAnchor="middle"
                  className={`text-[10px] tabular-nums transition ${
                    isPinned
                      ? 'fill-sky-600 font-bold dark:fill-sky-300'
                      : isHover
                        ? 'fill-[var(--app-text)] font-semibold'
                        : 'fill-[var(--app-text-muted)]'
                  }`}
                >
                  {p.label.replace(/^TTM /, '')}
                </text>
              )
            })}

            {/* Interaktive Hover-/Klick-Zonen */}
            {daten.perioden.map((p, i) => (
              <rect
                key={`hz-${p.key}`}
                x={padL + i * slotW}
                y={padT}
                width={slotW}
                height={plotH}
                fill="transparent"
                className="cursor-crosshair"
                onMouseEnter={() => setHoverIdx(i)}
                onClick={() => handlePeriodeClick(i)}
              />
            ))}
          </svg>
        </div>

        {/* Cursor-folgender Glass-Tooltip (wechselt automatisch Seite) */}
        {hoverPeriode && hoverIdx != null ? (
          <div
            className={`pointer-events-none z-20 mt-2 rounded-xl border border-[var(--app-border-strong)] bg-[var(--app-surface)]/95 px-3 py-2.5 shadow-xl backdrop-blur-md sm:absolute sm:top-4 sm:mt-0 sm:min-w-[248px] sm:max-w-[300px] ${
              tooltipAufLinks ? 'sm:left-[74px]' : 'sm:right-4'
            }`}
          >
            <div className="mb-1.5 flex items-baseline justify-between gap-2 border-b border-[var(--app-border)] pb-1">
              <div>
                <div className="text-[11px] font-semibold text-[var(--app-text)]">
                  {hoverPeriode.label}
                </div>
                <div className="text-[9px] text-[var(--app-text-muted)]">
                  {hoverPeriode.endDate}
                </div>
              </div>
              <span className="rounded bg-[var(--app-surface-muted)] px-1.5 py-0.5 text-[9px] font-medium text-[var(--app-text-muted)]">
                {displayMode === 'yoy'
                  ? 'Δ YoY'
                  : displayMode === 'mix100'
                    ? 'Mix %'
                    : displayMode === 'index100'
                      ? 'Index'
                      : zeitModus === 'ttm'
                        ? 'TTM'
                        : 'Wert'}
              </span>
            </div>
            <div className="space-y-1">
              {sichtbareSerien
                .map((s) => ({
                  s,
                  pt: daten.werteBySerie.get(s.id)?.get(hoverPeriode.key),
                  plotV: daten.getPlotVal(s, hoverPeriode.key),
                }))
                .filter((row) => row.plotV != null || row.pt)
                .sort((a, b) => Math.abs(b.plotV ?? 0) - Math.abs(a.plotV ?? 0))
                .map(({ s, pt, plotV }) => {
                  const farbe = farbMap.get(s.id) ?? '#0ea5e9'
                  const mixAnteil =
                    daten.istGestapelt && plotV != null && plotV > 0 && daten.stackPosTotals[hoverIdx]
                      ? (plotV / daten.stackPosTotals[hoverIdx]!) * 100
                      : null
                  const istPct = s.einheit === 'prozent'
                  return (
                    <div key={s.id} className="flex items-center justify-between gap-3 text-[11px]">
                      <span className="flex min-w-0 items-center gap-1.5 text-[var(--app-text-muted)]">
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: farbe }} />
                        <span className="max-w-[140px] truncate">{s.name}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5 tabular-nums text-[var(--app-text)]">
                        <span className="font-semibold">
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
                        {displayMode === 'absolut' && istPct && pt?.yoyDeltaPp != null ? (
                          <span
                            className={`text-[9px] font-medium ${
                              pt.yoyDeltaPp > 0.1
                                ? 'text-emerald-600 dark:text-emerald-300'
                                : pt.yoyDeltaPp < -0.1
                                  ? 'text-rose-600 dark:text-rose-300'
                                  : 'text-[var(--app-text-muted)]'
                            }`}
                          >
                            {pt.yoyDeltaPp > 0 ? '+' : ''}
                            {pt.yoyDeltaPp.toFixed(1)} Pp.
                          </span>
                        ) : displayMode === 'absolut' && !istPct && pt?.yoyPct != null ? (
                          <span
                            className={`text-[9px] font-medium ${
                              pt.yoyPct > 0.5
                                ? 'text-emerald-600 dark:text-emerald-300'
                                : pt.yoyPct < -0.5
                                  ? 'text-rose-600 dark:text-rose-300'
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
            {displayMode === 'gestapelt' && daten.stackPosTotals[hoverIdx]! > 0 ? (
              <div className="mt-1.5 flex items-center justify-between border-t border-[var(--app-border)] pt-1 text-[10px] font-semibold tabular-nums text-[var(--app-text)]">
                <span>Gesamt</span>
                <span>
                  {formatAchseZahl(
                    daten.stackPosTotals[hoverIdx]! + daten.stackNegTotals[hoverIdx]!,
                    false,
                    sichtbareSerien[0]?.einheitLabel,
                  )}
                </span>
              </div>
            ) : null}
            {(() => {
              const firstSrc = sichtbareSerien
                .map((s) => daten.werteBySerie.get(s.id)?.get(hoverPeriode.key)?.quelleFiling)
                .find(Boolean)
              return firstSrc ? (
                <div className="mt-1 truncate text-[9px] text-[var(--app-text-muted)]/80">
                  Quelle: {firstSrc}
                </div>
              ) : null
            })()}
          </div>
        ) : null}
      </div>
    </div>
  )
}
