'use client'

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { appTableScrollClassName } from '@/components/page-shell'
import {
  PaFiscalKpiChart,
  farbeFuerSerieIndex,
  type ChartDisplayMode,
  type ChartTyp,
  type KpiZeitModus,
} from '@/components/portfolio-analyse/kpis/pa-fiscal-kpi-chart'
import { PaSegmentProfitabilitaet } from '@/components/portfolio-analyse/kpis/pa-segment-profitabilitaet'
import { PaCard } from '@/components/portfolio-analyse/pa-ui'
import type {
  SecCompanyKpiSerie,
  SecCompanyKpisPaket,
  SecKpiSektion,
  SecKpiWertPunkt,
} from '@/lib/portfolio-analyse/sec-company-kpis-types'

type Zeitraum = '3j' | '5j' | '10j' | 'max'
type SektionsFilter = 'alle' | 'segmente' | 'margen' | 'konzern' | 'operativ'

const SEKTION_META: { id: SecKpiSektion; titel: string; untertitel: string }[] = [
  { id: 'segment_umsatz', titel: 'Segment-Umsätze', untertitel: 'Umsatz nach Geschäftsbereich (SEC iXBRL / MD&A)' },
  { id: 'segment_ergebnis', titel: 'Segment-Ergebnisse (OI)', untertitel: 'Operatives Segment-Ergebnis inkl. Verluste' },
  { id: 'segment_marge', titel: 'Segment-Margen (%)', untertitel: 'Operative & Brutto-Margen je Segment (dedupliziert)' },
  { id: 'konzern_marge', titel: 'Konzern-Finanzen & Margen (%)', untertitel: 'Brutto, EBIT, EBITDA, Netto & FCF (SEC XBRL)' },
  { id: 'operativ', titel: 'Operative KPIs & Geschäftstreiber', untertitel: 'Volumen, Preise, GDV, Transaktionen, TAC, Issuance …' },
]

function sektionVonSerie(s: SecCompanyKpiSerie): SecKpiSektion {
  if (s.sektion) return s.sektion
  if (s.kategorie === 'segment_umsatz') return 'segment_umsatz'
  if (s.kategorie === 'segment_ergebnis') return 'segment_ergebnis'
  if (s.kategorie === 'segment_marge') return 'segment_marge'
  if (s.kategorie === 'konzern_finanzen' || s.kategorie === 'konzern_marge') return 'konzern_marge'
  return 'operativ'
}

function normSegKeySimple(raw: string): string {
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

function formatZelle(wert: number | null | undefined, s: SecCompanyKpiSerie): string {
  if (wert == null || !Number.isFinite(wert)) return '–'
  if (s.einheit === 'prozent') {
    return `${wert.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`
  }
  if (s.einheit === 'usd_je_einheit') {
    return wert.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  }
  if (s.einheit === 'ratio') {
    return `${wert.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}×`
  }
  const abs = Math.abs(wert)
  if (s.einheit === 'usd_mio' && abs >= 1000) {
    return `${(wert / 1000).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}B`
  }
  if (abs >= 1000) return wert.toLocaleString('de-DE', { maximumFractionDigits: 0 })
  if (abs >= 10) return wert.toLocaleString('de-DE', { maximumFractionDigits: 1 })
  return wert.toLocaleString('de-DE', { maximumFractionDigits: 2 })
}

function formatYoy(pct: number | null | undefined, istProzent = false): string {
  if (pct == null || !Number.isFinite(pct)) return '–'
  if (istProzent) {
    return `${pct > 0 ? '+' : ''}${pct.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Pp.`
  }
  return `${pct > 0 ? '+' : ''}${pct.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`
}

function yoyClass(pct: number | null | undefined, istProzent = false): string {
  if (pct == null || !Number.isFinite(pct)) return 'text-[var(--app-text-muted)]'
  const schwelle = istProzent ? 0.1 : 0.5
  if (pct > schwelle) return 'text-emerald-600 dark:text-emerald-300'
  if (pct < -schwelle) return 'text-rose-600 dark:text-rose-300'
  return 'text-[var(--app-text-muted)]'
}

function MiniSparkline({ punkte, farbe }: { punkte: SecKpiWertPunkt[]; farbe: string }) {
  if (punkte.length < 2) return null
  const werte = punkte.map((p) => p.wert)
  const min = Math.min(...werte)
  const max = Math.max(...werte)
  const span = max - min || 1
  const w = 58
  const h = 18
  const coords = werte.map((v, i) => {
    const x = 2 + (i / (werte.length - 1)) * (w - 4)
    const y = h - 2 - ((v - min) / span) * (h - 4)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0 opacity-85" aria-hidden>
      <polyline fill="none" stroke={farbe} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" points={coords.join(' ')} />
    </svg>
  )
}

function limitFuerZeitraum(modus: KpiZeitModus, zr: Zeitraum): number {
  if (zr === 'max') return 80
  if (modus === 'jahr') return zr === '3j' ? 3 : zr === '5j' ? 5 : 10
  return zr === '3j' ? 12 : zr === '5j' ? 20 : 40
}

function downloadKpiCsv(
  ticker: string,
  serien: SecCompanyKpiSerie[],
  modus: KpiZeitModus,
  perioden: [string, string][],
) {
  const header = ['Sektion', 'KPI', 'Einheit', 'Quelle', ...perioden.map(([, l]) => l)]
  const rows = serien.map((s) => {
    const byKey = new Map(punkteFuerModus(s, modus).map((p) => [p.periodenKey, p.wert]))
    return [
      sektionVonSerie(s),
      s.name,
      s.einheitLabel,
      s.quelle ?? '',
      ...perioden.map(([k]) => (byKey.has(k) ? String(byKey.get(k)) : '')),
    ]
  })
  const csv = [header, ...rows]
    .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
    .join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${ticker}-kpis-${modus}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export function PaFundamentalKpis({
  ticker,
  firmenname,
  isin,
  symbolYahoo,
  selectionKey,
}: {
  ticker: string
  firmenname: string
  isin?: string | null
  symbolYahoo?: string | null
  selectionKey?: string
}) {
  const [paket, setPaket] = useState<SecCompanyKpisPaket | null>(null)
  const [laden, setLaden] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)
  const [zeitModus, setZeitModus] = useState<KpiZeitModus>('jahr')
  const [zeitraum, setZeitraum] = useState<Zeitraum>('10j')
  const [displayMode, setDisplayMode] = useState<ChartDisplayMode>('gestapelt')
  const [chartTyp, setChartTyp] = useState<ChartTyp>('auto')
  const [ausgewaehltIds, setAusgewaehltIds] = useState<string[]>([])
  const [suche, setSuche] = useState('')
  const [sektionsFilter, setSektionsFilter] = useState<SektionsFilter>('alle')
  const [zeigeHistorisch, setZeigeHistorisch] = useState(false)
  const [nurAusgewaehlt, setNurAusgewaehlt] = useState(false)
  const [zeigeYoyZeilen, setZeigeYoyZeilen] = useState(true)
  const [neuesteLinks, setNeuesteLinks] = useState(false)
  const [eingeklappt, setEingeklappt] = useState<Set<SecKpiSektion>>(new Set())
  const [batchLaeuft, setBatchLaeuft] = useState(false)
  const [batchStatus, setBatchStatus] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const chartSectionRef = useRef<HTMLDivElement | null>(null)

  const aktSchluessel = `${selectionKey ?? ''}|${ticker}|${isin ?? ''}`
  const [vorSchluessel, setVorSchluessel] = useState(aktSchluessel)
  if (aktSchluessel !== vorSchluessel) {
    setVorSchluessel(aktSchluessel)
    setAusgewaehltIds([])
    setSuche('')
    setNurAusgewaehlt(false)
    setSektionsFilter('alle')
    setZeigeHistorisch(false)
  }

  const waehleDefaultPreset = useCallback((kpis: SecCompanyKpiSerie[]) => {
    const aktiveSegRev = kpis
      .filter((k) => sektionVonSerie(k) === 'segment_umsatz' && !k.istHistorisch && !k.parentSegment)
      .slice(0, 6)
    if (aktiveSegRev.length >= 2) {
      setAusgewaehltIds(aktiveSegRev.map((k) => k.id))
      setDisplayMode('gestapelt')
      setChartTyp('auto')
      return
    }
    const konzern = kpis.filter((k) => k.id === 'konzern_umsatz' || k.id === 'konzern_ebit_marge')
    if (konzern.length > 0) {
      setAusgewaehltIds(konzern.map((k) => k.id))
      setDisplayMode('absolut')
      setChartTyp('auto')
      return
    }
    setAusgewaehltIds(kpis.slice(0, 4).map((k) => k.id))
    setDisplayMode('absolut')
    setChartTyp('auto')
  }, [])

  const ladeKpis = useCallback(
    async (refresh = false) => {
      abortRef.current?.abort()
      const ac = new AbortController()
      abortRef.current = ac
      setLaden(true)
      setFehler(null)
      try {
        const params = new URLSearchParams()
        if (ticker) params.set('ticker', ticker)
        if (isin) params.set('isin', isin)
        if (symbolYahoo) params.set('symbolYahoo', symbolYahoo)
        if (firmenname) params.set('name', firmenname)
        if (refresh) params.set('refresh', '1')
        const res = await fetch(`/api/portfolio-analyse/sec-kpis?${params.toString()}`, {
          signal: ac.signal,
          cache: 'no-store',
        })
        const json = (await res.json()) as SecCompanyKpisPaket
        if (!ac.signal.aborted) {
          setPaket(json)
          if (json.kpis?.length) {
            setAusgewaehltIds((prev) => {
              const gueltig = prev.filter((id) => json.kpis.some((k) => k.id === id))
              if (gueltig.length > 0) return gueltig
              const aktiveSeg = json.kpis
                .filter((k) => sektionVonSerie(k) === 'segment_umsatz' && !k.istHistorisch && !k.parentSegment)
                .slice(0, 6)
              if (aktiveSeg.length >= 2) {
                setDisplayMode('gestapelt')
                return aktiveSeg.map((k) => k.id)
              }
              const konzern = json.kpis.filter(
                (k) => k.id === 'konzern_umsatz' || k.id === 'konzern_ebit_marge',
              )
              if (konzern.length > 0) {
                setDisplayMode('absolut')
                return konzern.map((k) => k.id)
              }
              setDisplayMode('absolut')
              return json.kpis.slice(0, 4).map((k) => k.id)
            })
          }
        }
      } catch (e) {
        if ((e as Error)?.name !== 'AbortError') {
          setFehler(e instanceof Error ? e.message : 'KPIs konnten nicht geladen werden.')
        }
      } finally {
        if (!ac.signal.aborted) setLaden(false)
      }
    },
    [ticker, isin, symbolYahoo, firmenname],
  )

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void ladeKpis(false)
    }, 0)
    return () => {
      window.clearTimeout(timer)
      abortRef.current?.abort()
    }
  }, [selectionKey, ticker, isin, ladeKpis])

  const syncAlleDepotWatchlist = useCallback(async () => {
    if (batchLaeuft) return
    setBatchLaeuft(true)
    setBatchStatus('Lade US-Kandidaten aus Depot & Watchlist …')
    try {
      const listRes = await fetch('/api/portfolio-analyse/sec-kpis/batch', { cache: 'no-store' })
      const listJson = (await listRes.json()) as {
        kandidaten?: { ticker: string; isin: string; name: string; symbolYahoo: string | null; hatCache: boolean }[]
      }
      const offen = (listJson.kandidaten ?? []).filter((k) => !k.hatCache)
      if (offen.length === 0) {
        setBatchStatus(`Alle ${listJson.kandidaten?.length ?? 0} Depot-/Watchlist-US-Aktien sind aktuell gecacht.`)
        return
      }
      let okCount = 0
      for (let i = 0; i < offen.length; i++) {
        const k = offen[i]!
        setBatchStatus(`Extrahiere ${i + 1}/${offen.length}: ${k.ticker} (${k.name}) …`)
        const r = await fetch('/api/portfolio-analyse/sec-kpis/batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ticker: k.ticker, isin: k.isin, symbolYahoo: k.symbolYahoo, name: k.name }),
        })
        if (((await r.json()) as { ok?: boolean }).ok) okCount++
      }
      setBatchStatus(`Fertig: ${okCount}/${offen.length} US-Aktien aktualisiert.`)
    } catch (e) {
      setBatchStatus(e instanceof Error ? e.message : 'Batch-Sync fehlgeschlagen.')
    } finally {
      setBatchLaeuft(false)
    }
  }, [batchLaeuft])

  const alleKpis = useMemo(() => paket?.kpis ?? [], [paket])

  const anzahlHistorisch = useMemo(
    () => alleKpis.filter((k) => sektionVonSerie(k) === 'segment_umsatz' && k.istHistorisch).length,
    [alleKpis],
  )

  // Map: Segment-Key → letzte OI-Marge (für Inline-Badge direkt in Umsatzzeilen!)
  const segmentOiMargeInfo = useMemo(() => {
    const map = new Map<string, { wert: number; deltaPp: number | null }>()
    for (const k of alleKpis) {
      if (sektionVonSerie(k) !== 'segment_marge') continue
      if (k.margenTyp === 'gross' || /\bbruttomarge|gross\s+margin\b/i.test(k.name)) continue
      const key = normSegKeySimple(k.segment ?? k.name)
      const pts = punkteFuerModus(k, zeitModus)
      const last = pts.at(-1)
      if (!key || !last) continue
      map.set(key, { wert: last.wert, deltaPp: last.yoyDeltaPp ?? null })
    }
    return map
  }, [alleKpis, zeitModus])

  const farbMap = useMemo(() => {
    const m = new Map<string, string>()
    ausgewaehltIds.forEach((id, i) => m.set(id, farbeFuerSerieIndex(i)))
    return m
  }, [ausgewaehltIds])

  const aktiveSerien = useMemo(
    () =>
      ausgewaehltIds
        .map((id) => alleKpis.find((k) => k.id === id))
        .filter((s): s is SecCompanyKpiSerie => Boolean(s)),
    [ausgewaehltIds, alleKpis],
  )

  const toggleSerie = useCallback((id: string) => {
    setAusgewaehltIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    )
  }, [])

  const fokussiereSegment = useCallback((ids: string[]) => {
    if (ids.length === 0) return
    setAusgewaehltIds(ids)
    setDisplayMode('absolut')
    setChartTyp('auto')
    chartSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [])

  const applyPreset = useCallback(
    (preset: 'seg_rev' | 'seg_margin' | 'mix100' | 'konzern_margin' | 'rev_margin' | 'operativ') => {
      let picks: SecCompanyKpiSerie[] = []
      if (preset === 'seg_rev' || preset === 'mix100') {
        const aktive = alleKpis.filter(
          (k) => sektionVonSerie(k) === 'segment_umsatz' && !k.istHistorisch && !k.parentSegment,
        )
        picks = (aktive.length ? aktive : alleKpis.filter((k) => sektionVonSerie(k) === 'segment_umsatz')).slice(0, 8)
        setDisplayMode(preset === 'mix100' ? 'mix100' : 'gestapelt')
        setChartTyp('auto')
      } else if (preset === 'seg_margin') {
        const aktive = alleKpis.filter(
          (k) => sektionVonSerie(k) === 'segment_marge' && !k.istHistorisch,
        )
        picks = (aktive.length ? aktive : alleKpis.filter((k) => sektionVonSerie(k) === 'segment_marge')).slice(0, 8)
        setDisplayMode('absolut')
        setChartTyp('linie')
      } else if (preset === 'konzern_margin') {
        picks = alleKpis.filter((k) => sektionVonSerie(k) === 'konzern_marge' && k.einheit === 'prozent')
        setDisplayMode('absolut')
        setChartTyp('linie')
      } else if (preset === 'rev_margin') {
        picks = alleKpis.filter((k) =>
          [
            'konzern_umsatz',
            'konzern_bruttomarge',
            'konzern_ebit_marge',
            'konzern_nettomarge',
            'konzern_fcf_marge',
          ].includes(k.id),
        )
        setDisplayMode('absolut')
        setChartTyp('auto')
      } else {
        picks = alleKpis.filter((k) => sektionVonSerie(k) === 'operativ').slice(0, 6)
        setDisplayMode('absolut')
        setChartTyp('auto')
      }
      if (picks.length > 0) setAusgewaehltIds(picks.map((k) => k.id))
      else waehleDefaultPreset(alleKpis)
    },
    [alleKpis, waehleDefaultPreset],
  )

  const aktivesLimit = limitFuerZeitraum(zeitModus, zeitraum)

  const alleMatrixPerioden = useMemo(() => {
    const map = new Map<string, string>()
    for (const k of alleKpis) {
      if (!zeigeHistorisch && k.istHistorisch) continue
      for (const p of punkteFuerModus(k, zeitModus)) {
        map.set(p.periodenKey, p.label)
      }
    }
    const sorted = [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-aktivesLimit)
    return neuesteLinks ? [...sorted].reverse() : sorted
  }, [alleKpis, zeitModus, aktivesLimit, neuesteLinks, zeigeHistorisch])

  const gefilterteKpis = useMemo(() => {
    const q = suche.trim().toLowerCase()
    return alleKpis.filter((k) => {
      if (!zeigeHistorisch && k.istHistorisch) return false
      if (nurAusgewaehlt && !ausgewaehltIds.includes(k.id)) return false
      if (punkteFuerModus(k, zeitModus).length === 0) return false
      const sek = sektionVonSerie(k)
      if (sektionsFilter === 'segmente' && sek !== 'segment_umsatz' && sek !== 'segment_ergebnis' && sek !== 'segment_marge') {
        return false
      }
      if (sektionsFilter === 'margen' && sek !== 'segment_marge' && !(sek === 'konzern_marge' && k.einheit === 'prozent')) {
        return false
      }
      if (sektionsFilter === 'konzern' && sek !== 'konzern_marge') return false
      if (sektionsFilter === 'operativ' && sek !== 'operativ') return false
      if (!q) return true
      return (
        k.name.toLowerCase().includes(q) ||
        k.beschreibung.toLowerCase().includes(q) ||
        (k.segment ?? '').toLowerCase().includes(q)
      )
    })
  }, [alleKpis, suche, nurAusgewaehlt, ausgewaehltIds, zeitModus, zeigeHistorisch, sektionsFilter])

  const toggleSektion = (sek: SecKpiSektion) => {
    setEingeklappt((prev) => {
      const next = new Set(prev)
      if (next.has(sek)) next.delete(sek)
      else next.add(sek)
      return next
    })
  }

  if (laden && !paket) {
    return (
      <PaCard className="p-6">
        <div className="flex items-center gap-3 text-sm text-[var(--app-text-muted)]">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-sky-400 border-t-transparent" />
          <span>Lade SEC 10-K/10-Q Historie, Segmentmargen &amp; operative KPIs …</span>
        </div>
      </PaCard>
    )
  }

  if (fehler) {
    return (
      <PaCard className="border-rose-500/30 p-5">
        <p className="text-sm text-rose-600 dark:text-rose-300">{fehler}</p>
        <button
          type="button"
          onClick={() => void ladeKpis(false)}
          className="mt-3 rounded-lg border border-[var(--app-border-strong)] px-3 py-1.5 text-xs text-[var(--app-text)] hover:bg-[var(--app-surface-hover)]"
        >
          Erneut versuchen
        </button>
      </PaCard>
    )
  }

  if (paket && !paket.ok) {
    return (
      <PaCard className="p-6">
        <h3 className="text-sm font-semibold text-[var(--app-text)]">
          {paket.status === 'kein_us_sec_filer'
            ? 'Nur für US-Aktien verfügbar'
            : paket.status === 'nicht_im_universum'
              ? 'Nur für Depot- & Watchlist-Aktien'
              : 'Aktuell keine Unternehmens-KPIs gefunden'}
        </h3>
        <p className="mt-1.5 text-xs text-[var(--app-text-muted)]">{paket.hinweis}</p>
      </PaCard>
    )
  }

  if (!paket) return null

  const qualitaetTooltip = `${paket.anzahl10k}× 10-K · ${paket.anzahl10q}× 10-Q${
    paket.kiAbrechnung && paket.kiAbrechnung !== 'none'
      ? ` · KI: ${paket.kiCallsFree ?? 0} Free / ${paket.kiCallsPaid ?? 0} Billed (~$${(
          paket.geschaetzteKostenUsd ?? 0
        ).toFixed(3)})`
      : ''
  }`

  return (
    <div className="space-y-4">
      {/* 1. Kompakte Haupt-Steuerleiste */}
      <PaCard className="p-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {/* Periodizität */}
            <div className="inline-flex rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-surface-muted)] p-0.5">
              {(
                [
                  ['jahr', 'Jährlich'],
                  ['quartal', 'Quartale'],
                  ['ttm', 'TTM'],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setZeitModus(id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    zeitModus === id
                      ? 'bg-sky-600 text-white shadow-sm'
                      : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {/* Zeitraum */}
            <div className="inline-flex rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-surface-muted)] p-0.5">
              {(
                [
                  ['3j', zeitModus === 'jahr' ? '3J' : '12Q'],
                  ['5j', zeitModus === 'jahr' ? '5J' : '20Q'],
                  ['10j', zeitModus === 'jahr' ? '10J' : '40Q'],
                  ['max', 'Max'],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setZeitraum(id)}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                    zeitraum === id
                      ? 'bg-[var(--app-surface-hover)] text-[var(--app-text)] shadow-sm'
                      : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {/* Konsolidiertes SEC-Qualitäts-Badge */}
            <span
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-300"
              title={qualitaetTooltip}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden />
              <span>
                {paket.verifiziertAnteilPct != null
                  ? `${paket.verifiziertAnteilPct.toLocaleString('de-DE', { maximumFractionDigits: 0 })} % SEC-verifiziert`
                  : 'SEC XBRL/iXBRL'}
              </span>
              <span className="text-[var(--app-text-muted)]">·</span>
              <span className="text-[var(--app-text-muted)]">
                {paket.anzahl10k}× 10-K / {paket.anzahl10q}× 10-Q
              </span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => downloadKpiCsv(paket.ticker, alleKpis, zeitModus, alleMatrixPerioden)}
              className="rounded-lg border border-[var(--app-border-strong)] px-2.5 py-1 text-[11px] font-medium text-[var(--app-text)] hover:bg-[var(--app-surface-hover)]"
            >
              CSV
            </button>
            <button
              type="button"
              disabled={laden}
              onClick={() => void ladeKpis(true)}
              className="rounded-lg border border-[var(--app-border-strong)] px-2.5 py-1 text-[11px] font-medium text-[var(--app-text)] hover:bg-[var(--app-surface-hover)] disabled:opacity-50"
            >
              {laden ? 'Lädt …' : 'Aktualisieren'}
            </button>
            <button
              type="button"
              disabled={batchLaeuft}
              onClick={() => void syncAlleDepotWatchlist()}
              className="rounded-lg border border-sky-500/35 bg-sky-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-700 hover:bg-sky-500/20 disabled:opacity-50 dark:text-sky-200"
            >
              {batchLaeuft ? 'Sync …' : 'Depot & WL sync'}
            </button>
          </div>
        </div>

        {batchStatus ? (
          <p className="mt-2 text-[11px] text-sky-700 dark:text-sky-200/80">{batchStatus}</p>
        ) : paket.hinweis ? (
          <p className="mt-1.5 text-[10px] text-[var(--app-text-muted)]">{paket.hinweis}</p>
        ) : null}
      </PaCard>

      {/* 2. HERO: Segment-Profitabilität & Wachstumsqualität */}
      <PaCard className="p-3.5">
        <PaSegmentProfitabilitaet
          kpis={alleKpis}
          zeitModus={zeitModus}
          zeigeHistorisch={zeigeHistorisch}
          onToggleHistorisch={() => setZeigeHistorisch((v) => !v)}
          anzahlHistorisch={anzahlHistorisch}
          onFokussiereSegment={fokussiereSegment}
        />
      </PaCard>

      {/* 3. Interaktiver Multi-Series-Chart mit 1-Klick-Presets */}
      <div ref={chartSectionRef}>
        <PaCard className="space-y-2.5 p-3">
          <div className="flex flex-wrap items-center gap-1.5 px-1">
            <span className="mr-1 text-[10px] font-medium uppercase tracking-wide text-[var(--app-text-muted)]">
              Presets:
            </span>
            {(
              [
                ['seg_rev', 'Segment-Umsätze'],
                ['seg_margin', 'Segment-Margen'],
                ['mix100', '100 % Mix'],
                ['konzern_margin', 'Konzern-Margen'],
                ['rev_margin', 'Umsatz + Margen'],
                ['operativ', 'Operative KPIs'],
              ] as const
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => applyPreset(id)}
                className="rounded-full border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--app-text)] transition hover:border-sky-500/50 hover:bg-sky-500/12 hover:text-sky-700 dark:hover:text-sky-200"
              >
                {lbl}
              </button>
            ))}
          </div>

          <PaFiscalKpiChart
            serien={aktiveSerien}
            farbMap={farbMap}
            zeitModus={zeitModus}
            limit={aktivesLimit}
            displayMode={displayMode}
            onDisplayModeChange={setDisplayMode}
            chartTyp={chartTyp}
            onChartTypChange={setChartTyp}
            onEntfernen={toggleSerie}
            onAlleAbwaehlen={() => setAusgewaehltIds([])}
          />
        </PaCard>
      </div>

      {/* 4. Aufgeräumte KPI-Matrix-Tabelle mit Sektions-Pills & Inline-Margen */}
      <PaCard className="p-3.5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={suche}
              onChange={(e) => setSuche(e.target.value)}
              placeholder="KPI oder Segment suchen …"
              className="w-52 rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-surface-muted)] px-2.5 py-1 text-xs text-[var(--app-text)] placeholder:text-[var(--app-text-muted)] focus:border-sky-400/60 focus:outline-none"
            />
            <div className="inline-flex flex-wrap rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-0.5">
              {(
                [
                  ['alle', 'Alle'],
                  ['segmente', 'Segmente'],
                  ['margen', 'Margen'],
                  ['konzern', 'Konzern'],
                  ['operativ', 'Operativ'],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSektionsFilter(id)}
                  className={`rounded-md px-2 py-0.5 text-[10px] font-medium transition ${
                    sektionsFilter === id
                      ? 'bg-[var(--app-surface-hover)] text-[var(--app-text)] shadow-sm'
                      : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setNurAusgewaehlt((v) => !v)}
              className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                nurAusgewaehlt
                  ? 'border-sky-500/50 bg-sky-500/12 text-sky-700 dark:text-sky-200'
                  : 'border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
              }`}
            >
              Ausgewählt ({ausgewaehltIds.length})
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {anzahlHistorisch > 0 ? (
              <button
                type="button"
                onClick={() => setZeigeHistorisch((v) => !v)}
                className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                  zeigeHistorisch
                    ? 'border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                    : 'border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                }`}
              >
                Historische ({anzahlHistorisch})
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setZeigeYoyZeilen((v) => !v)}
              className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                zeigeYoyZeilen
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200'
                  : 'border-[var(--app-border)] text-[var(--app-text-muted)]'
              }`}
            >
              YoY-Zeilen
            </button>
            <button
              type="button"
              onClick={() => setNeuesteLinks((v) => !v)}
              className="rounded-md border border-[var(--app-border)] px-2 py-1 text-[11px] font-medium text-[var(--app-text-muted)] hover:text-[var(--app-text)]"
            >
              {neuesteLinks ? 'Neueste links' : 'Neueste rechts'}
            </button>
          </div>
        </div>

        <div className={appTableScrollClassName}>
          <table className="w-full min-w-[780px] border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--app-border)] text-left text-[10px] uppercase tracking-wide text-[var(--app-text-muted)]">
                <th className="sticky left-0 z-20 min-w-[270px] border-r border-[var(--app-border)] bg-[var(--app-surface)] py-2 pr-3 font-medium">
                  Kennzahl (Klick → Chart)
                </th>
                <th className="px-2 py-2 text-center font-medium">Trend</th>
                {zeitModus === 'jahr' ? (
                  <th className="px-2 py-2 text-right font-medium">CAGR 5J</th>
                ) : null}
                {alleMatrixPerioden.map(([key, lbl]) => (
                  <th key={key} className="whitespace-nowrap px-2 py-2 text-right font-medium tabular-nums">
                    {lbl.replace(/^TTM /, '')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {SEKTION_META.map((sek) => {
                const zeilen = gefilterteKpis.filter((k) => sektionVonSerie(k) === sek.id)
                if (zeilen.length === 0) return null
                const offen = !eingeklappt.has(sek.id)
                return (
                  <Fragment key={sek.id}>
                    <tr className="border-y border-[var(--app-border)] bg-[var(--app-surface-muted)]">
                      <td colSpan={alleMatrixPerioden.length + (zeitModus === 'jahr' ? 3 : 2)} className="px-2 py-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => toggleSektion(sek.id)}
                            className="flex items-center gap-2 text-left"
                          >
                            <span className="text-[10px] text-[var(--app-text-muted)]">
                              {offen ? '▾' : '▸'}
                            </span>
                            <span className="text-[11px] font-semibold text-[var(--app-text)]">
                              {sek.titel}
                            </span>
                            <span className="rounded bg-[var(--app-surface-hover)] px-1.5 py-0.5 text-[9px] text-[var(--app-text-muted)]">
                              {zeilen.length}
                            </span>
                            <span className="hidden text-[10px] text-[var(--app-text-muted)] sm:inline">
                              {sek.untertitel}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const ids = zeilen.map((z) => z.id)
                              const alleDrin = ids.every((id) => ausgewaehltIds.includes(id))
                              setAusgewaehltIds((prev) =>
                                alleDrin
                                  ? prev.filter((id) => !ids.includes(id))
                                  : [...new Set([...prev, ...ids])],
                              )
                            }}
                            className="rounded px-2 py-0.5 text-[10px] font-medium text-sky-600 hover:bg-sky-500/12 dark:text-sky-300"
                          >
                            {zeilen.every((z) => ausgewaehltIds.includes(z.id))
                              ? 'Sektion abwählen'
                              : 'Alle in Chart'}
                          </button>
                        </div>
                      </td>
                    </tr>

                    {offen
                      ? zeilen.map((k) => {
                          const aktiv = ausgewaehltIds.includes(k.id)
                          const farbe = farbMap.get(k.id) ?? '#64748b'
                          const liste = punkteFuerModus(k, zeitModus)
                          const byKey = new Map(liste.map((p) => [p.periodenKey, p]))
                          const istPct = k.einheit === 'prozent'
                          const hatYoy =
                            zeigeYoyZeilen &&
                            alleMatrixPerioden.some(([pk]) => {
                              const pt = byKey.get(pk)
                              return istPct ? pt?.yoyDeltaPp != null || pt?.yoyPct != null : pt?.yoyPct != null
                            })

                          // Inline-Segmentmarge für Umsatzzeilen
                          const eigeneMarge =
                            sek.id === 'segment_umsatz'
                              ? segmentOiMargeInfo.get(normSegKeySimple(k.segment ?? k.name))
                              : null
                          const parentMarge =
                            sek.id === 'segment_umsatz' && !eigeneMarge && k.parentSegment
                              ? segmentOiMargeInfo.get(normSegKeySimple(k.parentSegment))
                              : null

                          return (
                            <Fragment key={k.id}>
                              <tr
                                onClick={() => toggleSerie(k.id)}
                                className={`cursor-pointer border-b border-[var(--app-border)]/50 transition ${
                                  aktiv
                                    ? 'bg-sky-500/[0.08]'
                                    : 'bg-[var(--app-surface)] hover:bg-[var(--app-surface-hover)]/60'
                                }`}
                              >
                                <td className="sticky left-0 z-10 border-r border-[var(--app-border)] bg-[var(--app-surface)] py-1.5 pr-3">
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border text-[9px] font-bold ${
                                        aktiv
                                          ? 'border-transparent text-white'
                                          : 'border-[var(--app-border-strong)] bg-transparent'
                                      }`}
                                      style={aktiv ? { backgroundColor: farbe } : undefined}
                                    >
                                      {aktiv ? '✓' : ''}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center gap-1.5">
                                        <span className="truncate font-medium text-[var(--app-text)]" title={k.beschreibung || k.name}>
                                          {k.name}
                                        </span>
                                        {k.istHistorisch ? (
                                          <span className="shrink-0 rounded bg-amber-500/15 px-1 text-[8px] font-medium text-amber-700 dark:text-amber-300">
                                            Hist.
                                          </span>
                                        ) : null}
                                      </div>
                                      <div className="flex flex-wrap items-center gap-1.5 text-[9px] text-[var(--app-text-muted)]">
                                        <span>{k.einheitLabel}</span>
                                        {k.quelle === 'sec_xbrl' ? (
                                          <span className="text-sky-600/80 dark:text-sky-300/75">XBRL</span>
                                        ) : k.quelle === 'sec_ixbrl' ? (
                                          <span className="text-emerald-600/80 dark:text-emerald-300/75">iXBRL</span>
                                        ) : k.quelle === 'abgeleitet' ? (
                                          <span className="text-amber-600/80 dark:text-amber-300/75">Auto</span>
                                        ) : (
                                          <span className="text-violet-600/80 dark:text-violet-300/75">MD&amp;A</span>
                                        )}
                                        {eigeneMarge ? (
                                          <span
                                            className={`rounded px-1 font-semibold tabular-nums ${
                                              eigeneMarge.wert >= 30
                                                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                                : eigeneMarge.wert >= 15
                                                  ? 'bg-sky-500/12 text-sky-700 dark:text-sky-300'
                                                  : eigeneMarge.wert >= 0
                                                    ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                                                    : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                                            }`}
                                          >
                                            OI: {eigeneMarge.wert.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %
                                          </span>
                                        ) : parentMarge && k.parentSegment ? (
                                          <span className="rounded bg-[var(--app-surface-muted)] px-1 tabular-nums text-[var(--app-text-muted)]">
                                            via {k.parentSegment}: {parentMarge.wert.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %
                                          </span>
                                        ) : null}
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-2 py-1.5 text-center">
                                  <MiniSparkline punkte={liste.slice(-12)} farbe={aktiv ? farbe : '#64748b'} />
                                </td>
                                {zeitModus === 'jahr' ? (
                                  <td className={`whitespace-nowrap px-2 py-1.5 text-right text-[10px] tabular-nums ${yoyClass(k.cagr5jPct)}`}>
                                    {k.cagr5jPct != null ? formatYoy(k.cagr5jPct) : '–'}
                                  </td>
                                ) : null}
                                {alleMatrixPerioden.map(([pk]) => {
                                  const pt = byKey.get(pk)
                                  return (
                                    <td
                                      key={pk}
                                      className={`whitespace-nowrap px-2 py-1.5 text-right tabular-nums ${
                                        pt?.abgeleitet
                                          ? 'text-amber-700/90 dark:text-amber-200/90'
                                          : pt && pt.wert < 0
                                            ? 'text-rose-600 dark:text-rose-300'
                                            : pt
                                              ? 'text-[var(--app-text)]'
                                              : 'text-[var(--app-text-muted)]/35'
                                      }`}
                                      title={
                                        pt
                                          ? `${pt.quelleFiling}${pt.quellZitat ? ` — ${pt.quellZitat}` : ''}`
                                          : undefined
                                      }
                                    >
                                      {formatZelle(pt?.wert, k)}
                                    </td>
                                  )
                                })}
                              </tr>
                              {hatYoy ? (
                                <tr className="border-b border-[var(--app-border)]/30 bg-[var(--app-surface-muted)]/40 text-[10px]">
                                  <td className="sticky left-0 z-10 border-r border-[var(--app-border)] bg-[var(--app-surface-muted)] py-0.5 pl-6 pr-3 italic text-[var(--app-text-muted)]/80">
                                    {istPct ? 'Δ YoY (Pp.)' : 'YoY %'}
                                  </td>
                                  <td />
                                  {zeitModus === 'jahr' ? <td /> : null}
                                  {alleMatrixPerioden.map(([pk]) => {
                                    const pt = byKey.get(pk)
                                    const val = istPct ? (pt?.yoyDeltaPp ?? pt?.yoyPct) : pt?.yoyPct
                                    return (
                                      <td
                                        key={`${pk}-y`}
                                        className={`whitespace-nowrap px-2 py-0.5 text-right tabular-nums ${yoyClass(val, istPct)}`}
                                      >
                                        {val != null ? formatYoy(val, istPct) : ''}
                                      </td>
                                    )
                                  })}
                                </tr>
                              ) : null}
                            </Fragment>
                          )
                        })
                      : null}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      </PaCard>
    </div>
  )
}
