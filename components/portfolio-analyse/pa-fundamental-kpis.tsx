'use client'

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { appTableScrollClassName } from '@/components/page-shell'
import {
  PaFiscalKpiChart,
  farbeFuerSerieIndex,
  type KpiZeitModus,
} from '@/components/portfolio-analyse/kpis/pa-fiscal-kpi-chart'
import { PaCard } from '@/components/portfolio-analyse/pa-ui'
import type {
  SecCompanyKpiSerie,
  SecCompanyKpisPaket,
  SecKpiSektion,
  SecKpiWertPunkt,
} from '@/lib/portfolio-analyse/sec-company-kpis-types'

type Zeitraum = '3j' | '5j' | '10j' | 'max'

const SEKTION_META: { id: SecKpiSektion; titel: string; untertitel: string }[] = [
  { id: 'segment_umsatz', titel: 'Segment-Umsätze', untertitel: 'Umsatz nach Geschäftsbereich (SEC iXBRL / MD&A)' },
  { id: 'segment_ergebnis', titel: 'Segment-Ergebnisse (OI)', untertitel: 'Operatives Segment-Ergebnis inkl. Verluste' },
  { id: 'segment_marge', titel: 'Segment-Margen (%)', untertitel: 'Operative & Brutto-Margen je Segment' },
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

function formatYoy(pct: number | null | undefined): string {
  if (pct == null || !Number.isFinite(pct)) return '–'
  return `${pct > 0 ? '+' : ''}${pct.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`
}

function yoyClass(pct: number | null | undefined): string {
  if (pct == null || !Number.isFinite(pct)) return 'text-[var(--app-text-muted)]'
  if (pct > 0.5) return 'text-emerald-300'
  if (pct < -0.5) return 'text-rose-300'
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

function downloadKpiCsv(ticker: string, serien: SecCompanyKpiSerie[], modus: KpiZeitModus, perioden: [string, string][]) {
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
  const [ausgewaehltIds, setAusgewaehltIds] = useState<string[]>([])
  const [suche, setSuche] = useState('')
  const [nurAusgewaehlt, setNurAusgewaehlt] = useState(false)
  const [zeigeYoyZeilen, setZeigeYoyZeilen] = useState(true)
  const [neuesteLinks, setNeuesteLinks] = useState(false)
  const [eingeklappt, setEingeklappt] = useState<Set<SecKpiSektion>>(new Set())
  const [batchLaeuft, setBatchLaeuft] = useState(false)
  const [batchStatus, setBatchStatus] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const waehleDefaultPreset = useCallback((kpis: SecCompanyKpiSerie[]) => {
    const segRev = kpis.filter((k) => sektionVonSerie(k) === 'segment_umsatz').slice(0, 6)
    if (segRev.length > 0) {
      setAusgewaehltIds(segRev.map((k) => k.id))
      return
    }
    const konzern = kpis.filter((k) => k.id === 'konzern_umsatz' || k.id === 'konzern_ebit_marge')
    if (konzern.length > 0) {
      setAusgewaehltIds(konzern.map((k) => k.id))
      return
    }
    setAusgewaehltIds(kpis.slice(0, 4).map((k) => k.id))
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
              const segRev = json.kpis.filter((k) => sektionVonSerie(k) === 'segment_umsatz').slice(0, 6)
              return (segRev.length ? segRev : json.kpis.slice(0, 4)).map((k) => k.id)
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
    setAusgewaehltIds([])
    setSuche('')
    setNurAusgewaehlt(false)
    void ladeKpis(false)
    return () => {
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

  const applyPreset = useCallback(
    (preset: 'seg_rev' | 'seg_margin' | 'konzern_margin' | 'rev_margin' | 'operativ') => {
      let picks: SecCompanyKpiSerie[] = []
      if (preset === 'seg_rev') {
        picks = alleKpis.filter((k) => sektionVonSerie(k) === 'segment_umsatz').slice(0, 8)
      } else if (preset === 'seg_margin') {
        picks = alleKpis.filter((k) => sektionVonSerie(k) === 'segment_marge').slice(0, 8)
      } else if (preset === 'konzern_margin') {
        picks = alleKpis.filter((k) => sektionVonSerie(k) === 'konzern_marge' && k.einheit === 'prozent')
      } else if (preset === 'rev_margin') {
        picks = alleKpis.filter((k) =>
          ['konzern_umsatz', 'konzern_bruttomarge', 'konzern_ebit_marge', 'konzern_nettomarge', 'konzern_fcf_marge'].includes(k.id),
        )
      } else {
        picks = alleKpis.filter((k) => sektionVonSerie(k) === 'operativ').slice(0, 6)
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
      for (const p of punkteFuerModus(k, zeitModus)) {
        map.set(p.periodenKey, p.label)
      }
    }
    const sorted = [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-aktivesLimit)
    return neuesteLinks ? [...sorted].reverse() : sorted
  }, [alleKpis, zeitModus, aktivesLimit, neuesteLinks])

  const gefilterteKpis = useMemo(() => {
    const q = suche.trim().toLowerCase()
    return alleKpis.filter((k) => {
      if (nurAusgewaehlt && !ausgewaehltIds.includes(k.id)) return false
      if (punkteFuerModus(k, zeitModus).length === 0) return false
      if (!q) return true
      return (
        k.name.toLowerCase().includes(q) ||
        k.beschreibung.toLowerCase().includes(q) ||
        (k.segment ?? '').toLowerCase().includes(q)
      )
    })
  }, [alleKpis, suche, nurAusgewaehlt, ausgewaehltIds, zeitModus])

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
          <span>Lade SEC 10-K/10-Q Historie, Konzern-/Segment-Margen &amp; operative KPIs …</span>
        </div>
      </PaCard>
    )
  }

  if (fehler) {
    return (
      <PaCard className="border-rose-500/30 p-5">
        <p className="text-sm text-rose-300">{fehler}</p>
        <button
          type="button"
          onClick={() => void ladeKpis(false)}
          className="mt-3 rounded-lg border border-[var(--app-border-strong)] px-3 py-1.5 text-xs text-[var(--app-text)] hover:bg-white/5"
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

  return (
    <div className="space-y-4">
      {/* Haupt-Steuerleiste */}
      <PaCard className="p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {/* Periodizität */}
            <div className="inline-flex rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-bg)] p-0.5">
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
                      ? 'bg-sky-600/90 text-white'
                      : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {/* Zeitraum */}
            <div className="inline-flex rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-bg)] p-0.5">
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
                      ? 'bg-white/15 text-[var(--app-text)]'
                      : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <span className="rounded-md bg-white/5 px-2 py-1 text-[10px] font-medium text-[var(--app-text-muted)]">
              {paket.anzahl10k}× 10-K · {paket.anzahl10q}× 10-Q
            </span>
            {paket.kiAbrechnung && paket.kiAbrechnung !== 'none' ? (
              <span
                className={`rounded-md px-2 py-1 text-[10px] font-medium ${
                  paket.kiAbrechnung === 'free'
                    ? 'bg-emerald-500/10 text-emerald-300'
                    : 'bg-amber-500/10 text-amber-200'
                }`}
                title={`KI-Calls: ${paket.kiCallsFree ?? 0} Free / ${paket.kiCallsPaid ?? 0} Billed`}
              >
                {paket.kiAbrechnung === 'free'
                  ? 'Free-Key · 0 €'
                  : paket.kiAbrechnung === 'paid'
                    ? `Billed · ~$${(paket.geschaetzteKostenUsd ?? 0).toFixed(3).replace('.', ',')}`
                    : `Free+Paid · ~$${(paket.geschaetzteKostenUsd ?? 0).toFixed(3).replace('.', ',')}`}
              </span>
            ) : null}
            {paket.verifiziertAnteilPct != null ? (
              <span className="rounded-md bg-emerald-500/15 px-2 py-1 text-[10px] font-medium text-emerald-300">
                {paket.verifiziertAnteilPct.toLocaleString('de-DE', { maximumFractionDigits: 0 })} % SEC-verifiziert
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => downloadKpiCsv(paket.ticker, alleKpis, zeitModus, alleMatrixPerioden)}
              className="rounded-lg border border-[var(--app-border-strong)] px-2.5 py-1 text-[11px] font-medium text-[var(--app-text)] hover:bg-white/5"
            >
              CSV
            </button>
            <button
              type="button"
              disabled={laden}
              onClick={() => void ladeKpis(true)}
              className="rounded-lg border border-[var(--app-border-strong)] px-2.5 py-1 text-[11px] font-medium text-[var(--app-text)] hover:bg-white/5 disabled:opacity-50"
            >
              {laden ? 'Lädt …' : 'Aktualisieren'}
            </button>
            <button
              type="button"
              disabled={batchLaeuft}
              onClick={() => void syncAlleDepotWatchlist()}
              className="rounded-lg border border-sky-500/35 bg-sky-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:bg-sky-500/20 disabled:opacity-50"
            >
              {batchLaeuft ? 'Sync …' : 'Depot & WL sync'}
            </button>
          </div>
        </div>

        {/* 1-Klick Fiscal.ai Presets */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[var(--app-border)]/60 pt-2.5">
          <span className="mr-1 text-[10px] font-medium uppercase tracking-wide text-[var(--app-text-muted)]">
            Presets:
          </span>
          {(
            [
              ['seg_rev', 'Segment-Umsätze'],
              ['seg_margin', 'Segment-Margen'],
              ['konzern_margin', 'Konzern-Margen'],
              ['rev_margin', 'Umsatz + Margen'],
              ['operativ', 'Operative KPIs'],
            ] as const
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => applyPreset(id)}
              className="rounded-full border border-[var(--app-border)] bg-white/[0.03] px-2.5 py-0.5 text-[11px] font-medium text-[var(--app-text)] transition hover:border-sky-400/50 hover:bg-sky-500/15 hover:text-sky-200"
            >
              {lbl}
            </button>
          ))}
        </div>

        {batchStatus ? (
          <p className="mt-2 text-[11px] text-sky-200/80">{batchStatus}</p>
        ) : paket.hinweis ? (
          <p className="mt-2 text-[11px] text-[var(--app-text-muted)]">{paket.hinweis}</p>
        ) : null}
      </PaCard>

      {/* Einheitliches interaktives Multi-Series-Chart (Fiscal.ai Style) */}
      <PaCard className="p-3">
        <PaFiscalKpiChart
          serien={aktiveSerien}
          farbMap={farbMap}
          zeitModus={zeitModus}
          limit={aktivesLimit}
          onEntfernen={toggleSerie}
          onAlleAbwaehlen={() => setAusgewaehltIds([])}
        />
      </PaCard>

      {/* Einheitliche aufklappbare Fiscal.ai KPI-Tabelle */}
      <PaCard className="p-3.5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={suche}
              onChange={(e) => setSuche(e.target.value)}
              placeholder="KPI oder Segment suchen …"
              className="w-52 rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-bg)] px-2.5 py-1 text-xs text-[var(--app-text)] placeholder:text-[var(--app-text-muted)] focus:border-sky-400/60 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setNurAusgewaehlt((v) => !v)}
              className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                nurAusgewaehlt
                  ? 'border-sky-400/50 bg-sky-500/15 text-sky-200'
                  : 'border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
              }`}
            >
              Ausgewählt ({ausgewaehltIds.length})
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setZeigeYoyZeilen((v) => !v)}
              className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                zeigeYoyZeilen
                  ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-200'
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
          <table className="w-full min-w-[760px] border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--app-border)] text-left text-[10px] uppercase tracking-wide text-[var(--app-text-muted)]">
                <th className="sticky left-0 z-10 min-w-[240px] bg-[var(--app-surface-muted)] py-2 pr-3 font-medium">
                  Kennzahl (Klick → Chart)
                </th>
                <th className="px-2 py-2 text-center font-medium">Trend</th>
                {zeitModus === 'jahr' ? (
                  <th className="px-2 py-2 text-right font-medium">CAGR 5J</th>
                ) : null}
                {alleMatrixPerioden.map(([key, lbl]) => (
                  <th key={key} className="whitespace-nowrap px-2 py-2 text-right font-medium">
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
                    <tr className="border-y border-[var(--app-border)] bg-white/[0.03]">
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
                            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] text-[var(--app-text-muted)]">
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
                            className="rounded px-2 py-0.5 text-[10px] font-medium text-sky-300 hover:bg-sky-500/15"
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
                          const hatYoy =
                            zeigeYoyZeilen &&
                            alleMatrixPerioden.some(([pk]) => byKey.get(pk)?.yoyPct != null)
                          return (
                            <Fragment key={k.id}>
                              <tr
                                onClick={() => toggleSerie(k.id)}
                                className={`cursor-pointer border-b border-[var(--app-border)]/40 transition ${
                                  aktiv ? 'bg-sky-500/[0.07]' : 'hover:bg-white/[0.025]'
                                }`}
                              >
                                <td className="sticky left-0 z-10 bg-inherit py-1.5 pr-3">
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border text-[9px] ${
                                        aktiv
                                          ? 'border-transparent text-[#0b1120]'
                                          : 'border-[var(--app-border-strong)] bg-transparent'
                                      }`}
                                      style={aktiv ? { backgroundColor: farbe } : undefined}
                                    >
                                      {aktiv ? '✓' : ''}
                                    </span>
                                    <div className="min-w-0">
                                      <div className="truncate font-medium text-[var(--app-text)]" title={k.beschreibung || k.name}>
                                        {k.name}
                                      </div>
                                      <div className="flex items-center gap-1.5 text-[9px] text-[var(--app-text-muted)]">
                                        <span>{k.einheitLabel}</span>
                                        {k.quelle === 'sec_xbrl' ? (
                                          <span className="text-sky-300/70">XBRL</span>
                                        ) : k.quelle === 'sec_ixbrl' ? (
                                          <span className="text-emerald-300/70">iXBRL</span>
                                        ) : k.quelle === 'abgeleitet' ? (
                                          <span className="text-amber-300/70">Auto</span>
                                        ) : (
                                          <span className="text-violet-300/70">MD&amp;A</span>
                                        )}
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
                                          ? 'text-amber-200/90'
                                          : pt && pt.wert < 0
                                            ? 'text-rose-300'
                                            : pt
                                              ? 'text-[var(--app-text)]'
                                              : 'text-[var(--app-text-muted)]/40'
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
                                <tr className="border-b border-[var(--app-border)]/25 bg-white/[0.01] text-[10px]">
                                  <td className="sticky left-0 z-10 bg-inherit py-0.5 pl-6 pr-3 italic text-[var(--app-text-muted)]/75">
                                    YoY %
                                  </td>
                                  <td />
                                  {zeitModus === 'jahr' ? <td /> : null}
                                  {alleMatrixPerioden.map(([pk]) => {
                                    const y = byKey.get(pk)?.yoyPct
                                    return (
                                      <td
                                        key={`${pk}-y`}
                                        className={`whitespace-nowrap px-2 py-0.5 text-right tabular-nums ${yoyClass(y)}`}
                                      >
                                        {y != null ? formatYoy(y) : ''}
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
