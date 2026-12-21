'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { appTableScrollClassName } from '@/components/page-shell'
import { PaCard } from '@/components/portfolio-analyse/pa-ui'
import type {
  SecCompanyKpiSerie,
  SecCompanyKpisPaket,
  SecKpiKategorie,
  SecKpiWertPunkt,
  SecSegmentProfitabilitaetPeriode,
} from '@/lib/portfolio-analyse/sec-company-kpis-types'

type Modus = 'jahr' | 'quartal'
type Ansicht = 'karten' | 'matrix'
type JahrFenster = 5 | 10
type QuartalFenster = 8 | 16 | 40

const KATEGORIE_LABELS: Record<'alle' | SecKpiKategorie, string> = {
  alle: 'Alle',
  volumen_aktivitaet: 'Volumen & Aktivität',
  preis_yield: 'Preis & Yield',
  wachstum_retention: 'Wachstum & Retention',
  kunden_netzwerk: 'Kunden & Netzwerk',
  profitabilitaet: 'Profitabilität',
  segment_umsatz: 'Segment-Umsatz',
  segment_ergebnis: 'Segment-Gewinn',
  segment_marge: 'Segment-Marge',
}

function formatKpiWert(wert: number | null | undefined, einheit: SecCompanyKpiSerie['einheit']): string {
  if (wert == null || !Number.isFinite(wert)) return '–'
  if (einheit === 'prozent') {
    return `${wert.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`
  }
  if (einheit === 'usd_je_einheit') {
    return wert.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  }
  if (einheit === 'ratio') {
    return `${wert.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}×`
  }
  const abs = Math.abs(wert)
  if (abs >= 1000) {
    return wert.toLocaleString('de-DE', { maximumFractionDigits: 0 })
  }
  if (abs >= 10) {
    return wert.toLocaleString('de-DE', { maximumFractionDigits: 1 })
  }
  return wert.toLocaleString('de-DE', { maximumFractionDigits: 2 })
}

function formatMio(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '–'
  const abs = Math.abs(v)
  if (abs >= 1000) {
    return `${(v / 1000).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Mrd.`
  }
  return `${v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Mio.`
}

function formatYoy(pct: number | null | undefined): string {
  if (pct == null || !Number.isFinite(pct)) return '–'
  const sign = pct > 0 ? '+' : ''
  return `${sign}${pct.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`
}

function yoyBadgeClass(pct: number | null | undefined): string {
  if (pct == null || !Number.isFinite(pct)) return 'bg-white/5 text-[var(--app-text-muted)]'
  if (pct > 0.5) return 'bg-emerald-500/15 text-emerald-300'
  if (pct < -0.5) return 'bg-rose-500/15 text-rose-300'
  return 'bg-white/5 text-[var(--app-text-muted)]'
}

function MiniSparkline({ punkte }: { punkte: SecKpiWertPunkt[] }) {
  if (punkte.length < 2) return null
  const werte = punkte.map((p) => p.wert)
  const min = Math.min(...werte)
  const max = Math.max(...werte)
  const range = max - min || 1
  const w = 88
  const h = 28
  const pad = 3
  const coords = werte.map((v, i) => {
    const x = pad + (i / (werte.length - 1)) * (w - pad * 2)
    const y = h - pad - ((v - min) / range) * (h - pad * 2)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
  const trendUp = werte[werte.length - 1]! >= werte[0]!
  const color = trendUp ? '#34d399' : '#fb7185'
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0" aria-hidden>
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords.join(' ')}
      />
      {coords.length > 0 ? (() => {
        const last = coords[coords.length - 1]!.split(',')
        return <circle cx={last[0]} cy={last[1]} r="2.2" fill={color} />
      })() : null}
    </svg>
  )
}

function KpiDetailChart({
  serie,
  punkte,
}: {
  serie: SecCompanyKpiSerie
  punkte: SecKpiWertPunkt[]
}) {
  if (punkte.length === 0) return null
  const werte = punkte.map((p) => p.wert)
  const min = Math.min(0, ...werte)
  const max = Math.max(0, ...werte)
  const span = max - min || 1
  const n = punkte.length
  const kompakt = n > 16
  const schritt = kompakt ? 34 : n > 10 ? 52 : 64
  const w = Math.max(420, n * schritt)
  const h = 205
  const padL = 12
  const padR = 12
  const padT = 26
  const padB = 38
  const plotW = w - padL - padR
  const plotH = h - padT - padB
  const zeroY = padT + (max / span) * plotH
  const barW = kompakt
    ? Math.max(12, Math.min(22, plotW / Math.max(n, 1) - 8))
    : Math.min(38, Math.max(18, plotW / Math.max(n, 1) - 14))
  const labelStride = n > 24 ? 2 : 1

  const istLinie = serie.einheit === 'prozent' || serie.einheit === 'ratio' || serie.einheit === 'usd_je_einheit'

  return (
    <div className={appTableScrollClassName}>
      <svg
        width={kompakt ? w : '100%'}
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        className="block min-w-[360px]"
        role="img"
        aria-label={`Verlauf ${serie.name}`}
      >
        <line
          x1={padL}
          y1={zeroY}
          x2={w - padR}
          y2={zeroY}
          stroke="rgba(148,163,184,0.28)"
          strokeWidth="1"
        />

        {istLinie ? (
          <>
            <polyline
              fill="none"
              stroke="#38bdf8"
              strokeWidth="2.25"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={punkte
                .map((p, i) => {
                  const x = padL + ((i + 0.5) / n) * plotW
                  const y = padT + ((max - p.wert) / span) * plotH
                  return `${x.toFixed(1)},${y.toFixed(1)}`
                })
                .join(' ')}
            />
            {punkte.map((p, i) => {
              const x = padL + ((i + 0.5) / n) * plotW
              const y = padT + ((max - p.wert) / span) * plotH
              const zeigeText = i === 0 || i === n - 1 || i % labelStride === 0
              return (
                <g key={p.periodenKey}>
                  <title>{`${p.label}: ${formatKpiWert(p.wert, serie.einheit)} (${p.quelleFiling})`}</title>
                  <circle
                    cx={x}
                    cy={y}
                    r={kompakt ? '3' : '4'}
                    fill={p.abgeleitet ? '#f59e0b' : '#38bdf8'}
                    stroke="#0b1120"
                    strokeWidth="1.5"
                  />
                  {zeigeText ? (
                    <text
                      x={x}
                      y={Math.max(12, y - 8)}
                      textAnchor="middle"
                      className={`fill-[var(--app-text)] ${kompakt ? 'text-[9px]' : 'text-[10px]'} font-medium`}
                    >
                      {formatKpiWert(p.wert, serie.einheit)}
                    </text>
                  ) : null}
                  {zeigeText ? (
                    <text
                      x={x}
                      y={h - 14}
                      textAnchor="middle"
                      className={`fill-[var(--app-text-muted)] ${kompakt ? 'text-[9px]' : 'text-[10px]'}`}
                    >
                      {p.label}
                    </text>
                  ) : null}
                </g>
              )
            })}
          </>
        ) : (
          punkte.map((p, i) => {
            const cx = padL + ((i + 0.5) / n) * plotW
            const valY = padT + ((max - p.wert) / span) * plotH
            const y = Math.min(valY, zeroY)
            const bh = Math.max(2, Math.abs(zeroY - valY))
            const fill = p.wert < 0 ? '#f43f5e' : p.abgeleitet ? '#f59e0b' : '#38bdf8'
            const zeigeText = i === 0 || i === n - 1 || i % labelStride === 0
            return (
              <g key={p.periodenKey}>
                <title>{`${p.label}: ${formatKpiWert(p.wert, serie.einheit)} (${p.quelleFiling})`}</title>
                <rect x={cx - barW / 2} y={y} width={barW} height={bh} rx={kompakt ? '3' : '4'} fill={fill} opacity="0.88" />
                {zeigeText ? (
                  <text
                    x={cx}
                    y={p.wert < 0 ? Math.min(h - 24, y + bh + 12) : Math.max(12, y - 7)}
                    textAnchor="middle"
                    className={`fill-[var(--app-text)] ${kompakt ? 'text-[9px]' : 'text-[10px]'} font-medium`}
                  >
                    {formatKpiWert(p.wert, serie.einheit)}
                  </text>
                ) : null}
                {zeigeText ? (
                  <text
                    x={cx}
                    y={h - 14}
                    textAnchor="middle"
                    className={`fill-[var(--app-text-muted)] ${kompakt ? 'text-[9px]' : 'text-[10px]'}`}
                  >
                    {p.label}
                  </text>
                ) : null}
              </g>
            )
          })
        )}
      </svg>
    </div>
  )
}

function SegmentProfitabilitaetBlock({
  perioden,
  modus,
  limit,
}: {
  perioden: SecSegmentProfitabilitaetPeriode[]
  modus: Modus
  limit: number
}) {
  const [metrik, setMetrik] = useState<'umsatz' | 'oi' | 'marge'>('umsatz')

  const segmentNamen = useMemo(() => {
    const set = new Set<string>()
    for (const p of perioden) {
      for (const s of p.segmente) set.add(s.name)
    }
    // Neueste Periode zuerst sortieren
    const latest = perioden.at(-1)?.segmente ?? []
    const order = new Map(latest.map((s, i) => [s.name, i]))
    return [...set].sort((a, b) => (order.get(a) ?? 99) - (order.get(b) ?? 99))
  }, [perioden])

  const sichtbarePerioden = useMemo(() => perioden.slice(-limit), [perioden, limit])
  const hatOi = useMemo(
    () => sichtbarePerioden.some((p) => p.segmente.some((s) => s.operatingIncomeMio != null)),
    [sichtbarePerioden],
  )

  if (sichtbarePerioden.length === 0 || segmentNamen.length === 0) return null

  return (
    <PaCard className="p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--app-text)]">
            Segment-Finanzen (Umsatz · Gewinn · Marge)
          </h3>
          <p className="text-[11px] text-[var(--app-text-muted)]">
            Deterministisch aus SEC {modus === 'jahr' ? '10-K' : '10-Q'} iXBRL &amp; Segment-Fußnoten · 0 € KI-Kosten
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-bg)] p-0.5">
          {[
            { id: 'umsatz' as const, label: 'Umsatz' },
            { id: 'oi' as const, label: 'Gewinn (OI)', disabled: !hatOi },
            { id: 'marge' as const, label: 'Marge %', disabled: !hatOi },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              disabled={opt.disabled}
              onClick={() => setMetrik(opt.id)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                metrik === opt.id
                  ? 'bg-sky-600/90 text-white'
                  : opt.disabled
                    ? 'cursor-not-allowed text-[var(--app-text-muted)]/40'
                    : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className={appTableScrollClassName}>
        <table className="w-full min-w-[540px] border-collapse text-xs">
          <thead>
            <tr className="border-b border-[var(--app-border)] text-left text-[10px] uppercase tracking-wide text-[var(--app-text-muted)]">
              <th className="py-2 pr-3 font-medium">Segment</th>
              {sichtbarePerioden.map((p) => (
                <th key={p.periodenKey} className="px-2 py-2 text-right font-medium">
                  {p.label}
                  {p.segmente.some((s) => s.abgeleitet) ? (
                    <span className="ml-1 text-[9px] text-amber-300" title="Q4 = FY − (Q1+Q2+Q3)">
                      *
                    </span>
                  ) : null}
                </th>
              ))}
              <th className="py-2 pl-2 text-right font-medium">YoY</th>
            </tr>
          </thead>
          <tbody>
            {segmentNamen.map((name) => {
              const latestSeg = sichtbarePerioden.at(-1)?.segmente.find((s) => s.name === name)
              const yoy =
                metrik === 'oi'
                  ? latestSeg?.yoyOiPct
                  : metrik === 'umsatz'
                    ? latestSeg?.yoyUmsatzPct
                    : null
              return (
                <tr key={name} className="border-b border-[var(--app-border)]/50 hover:bg-white/[0.02]">
                  <td className="py-2 pr-3 font-medium text-[var(--app-text)]">{name}</td>
                  {sichtbarePerioden.map((p) => {
                    const seg = p.segmente.find((s) => s.name === name)
                    let text = '–'
                    let cls = 'text-[var(--app-text-muted)]'
                    if (seg) {
                      if (metrik === 'umsatz') {
                        text = formatMio(seg.umsatzMio)
                        if (seg.umsatzMio != null) cls = 'text-[var(--app-text)]'
                      } else if (metrik === 'oi') {
                        text = formatMio(seg.operatingIncomeMio)
                        if (seg.operatingIncomeMio != null) {
                          cls = seg.operatingIncomeMio < 0 ? 'text-rose-300' : 'text-[var(--app-text)]'
                        }
                      } else {
                        text =
                          seg.margePct != null
                            ? `${seg.margePct.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`
                            : '–'
                        if (seg.margePct != null) {
                          cls =
                            seg.margePct < 0
                              ? 'text-rose-300'
                              : seg.margePct >= 30
                                ? 'text-emerald-300'
                                : 'text-[var(--app-text)]'
                        }
                      }
                    }
                    return (
                      <td key={p.periodenKey} className={`px-2 py-2 text-right tabular-nums ${cls}`}>
                        {text}
                      </td>
                    )
                  })}
                  <td className="py-2 pl-2 text-right tabular-nums">
                    {yoy != null ? (
                      <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${yoyBadgeClass(yoy)}`}>
                        {formatYoy(yoy)}
                      </span>
                    ) : (
                      <span className="text-[var(--app-text-muted)]">–</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {sichtbarePerioden.some((p) => p.segmente.some((s) => s.abgeleitet)) ? (
        <p className="mt-2 text-[10px] text-amber-200/75">
          * Q4 deterministisch aus 10-K Jahreswert minus Q1–Q3 berechnet.
        </p>
      ) : null}
    </PaCard>
  )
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
  const [modus, setModus] = useState<Modus>('jahr')
  const [jahrFenster, setJahrFenster] = useState<JahrFenster>(10)
  const [quartalFenster, setQuartalFenster] = useState<QuartalFenster>(16)
  const [ansicht, setAnsicht] = useState<Ansicht>('karten')
  const [kategorie, setKategorie] = useState<'alle' | SecKpiKategorie>('alle')
  const [aktiveKpiId, setAktiveKpiId] = useState<string | null>(null)
  const [batchLaeuft, setBatchLaeuft] = useState(false)
  const [batchStatus, setBatchStatus] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)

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
          if (json.kpis?.length && !aktiveKpiId) {
            setAktiveKpiId(json.kpis[0]!.id)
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
    [ticker, isin, symbolYahoo, firmenname, aktiveKpiId],
  )

  useEffect(() => {
    setAktiveKpiId(null)
    setKategorie('alle')
    void ladeKpis(false)
    return () => {
      abortRef.current?.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectionKey, ticker, isin])

  const syncAlleDepotWatchlist = useCallback(async () => {
    if (batchLaeuft) return
    setBatchLaeuft(true)
    setBatchStatus('Lade US-Kandidaten aus Depot & Watchlist …')
    try {
      const listRes = await fetch('/api/portfolio-analyse/sec-kpis/batch', { cache: 'no-store' })
      const listJson = (await listRes.json()) as {
        ok: boolean
        kandidaten: { ticker: string; isin: string; name: string; symbolYahoo: string | null; hatCache: boolean }[]
      }
      const offen = (listJson.kandidaten ?? []).filter((k) => !k.hatCache)
      if (offen.length === 0) {
        setBatchStatus(`Alle ${listJson.kandidaten?.length ?? 0} Depot-/Watchlist-US-Aktien sind bereits aktuell gecacht.`)
        return
      }
      let okCount = 0
      for (let i = 0; i < offen.length; i++) {
        const k = offen[i]!
        setBatchStatus(`Extrahiere ${i + 1}/${offen.length}: ${k.ticker} (${k.name}) …`)
        const r = await fetch('/api/portfolio-analyse/sec-kpis/batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ticker: k.ticker,
            isin: k.isin,
            symbolYahoo: k.symbolYahoo,
            name: k.name,
          }),
        })
        const j = (await r.json()) as { ok?: boolean }
        if (j.ok) okCount++
      }
      setBatchStatus(`Fertig: ${okCount}/${offen.length} neue US-Aktien aktualisiert.`)
    } catch (e) {
      setBatchStatus(e instanceof Error ? e.message : 'Batch-Sync fehlgeschlagen.')
    } finally {
      setBatchLaeuft(false)
    }
  }, [batchLaeuft])

  const verfuegbareKategorien = useMemo(() => {
    const set = new Set<SecKpiKategorie>()
    for (const k of paket?.kpis ?? []) set.add(k.kategorie)
    return ['alle' as const, ...set]
  }, [paket])

  const gefilterteKpis = useMemo(() => {
    const all = paket?.kpis ?? []
    const byKat = kategorie === 'alle' ? all : all.filter((k) => k.kategorie === kategorie)
    return byKat.filter((k) => (modus === 'jahr' ? k.jahre.length > 0 : k.quartale.length > 0))
  }, [paket, kategorie, modus])

  const aktiveKpi = useMemo(() => {
    if (!gefilterteKpis.length) return null
    return gefilterteKpis.find((k) => k.id === aktiveKpiId) ?? gefilterteKpis[0]!
  }, [gefilterteKpis, aktiveKpiId])

  const aktivesLimit = modus === 'jahr' ? (jahrFenster === 10 ? 12 : 5) : quartalFenster

  const alleMatrixPerioden = useMemo(() => {
    const map = new Map<string, string>()
    for (const k of gefilterteKpis) {
      const list = modus === 'jahr' ? k.jahre : k.quartale
      for (const p of list) map.set(p.periodenKey, p.label)
    }
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-aktivesLimit)
  }, [gefilterteKpis, modus, aktivesLimit])

  if (laden && !paket) {
    return (
      <PaCard className="p-6">
        <div className="flex items-center gap-3 text-sm text-[var(--app-text-muted)]">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-sky-400 border-t-transparent" />
          <span>Lade SEC-Filings (10-K / 10-Q) &amp; extrahiere verifizierte Unternehmens-KPIs …</span>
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

  const segmentPerioden = modus === 'jahr' ? paket.segmenteJahr : paket.segmenteQuartal

  return (
    <div className="space-y-4">
      {/* Steuerleiste */}
      <PaCard className="p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-bg)] p-0.5">
              <button
                type="button"
                onClick={() => setModus('jahr')}
                className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                  modus === 'jahr'
                    ? 'bg-sky-600/90 text-white'
                    : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                }`}
              >
                Jährlich
              </button>
              <button
                type="button"
                onClick={() => setModus('quartal')}
                className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                  modus === 'quartal'
                    ? 'bg-sky-600/90 text-white'
                    : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                }`}
              >
                Quartalsweise
              </button>
            </div>

            <div className="inline-flex rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-bg)] p-0.5">
              {modus === 'jahr'
                ? ([5, 10] as const).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setJahrFenster(n)}
                      className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                        jahrFenster === n
                          ? 'bg-white/15 text-[var(--app-text)]'
                          : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                      }`}
                    >
                      {n}J
                    </button>
                  ))
                : ([8, 16, 40] as const).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setQuartalFenster(n)}
                      className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                        quartalFenster === n
                          ? 'bg-white/15 text-[var(--app-text)]'
                          : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                      }`}
                    >
                      {n}Q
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
            {paket.ausCache ? (
              <span className="rounded-md bg-sky-500/10 px-2 py-1 text-[10px] font-medium text-sky-300">
                Cache
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
              {batchLaeuft ? 'Synchronisiere …' : 'Depot & Watchlist sync'}
            </button>
          </div>
        </div>
        {batchStatus ? (
          <p className="mt-2 text-[11px] text-sky-200/80">{batchStatus}</p>
        ) : paket.hinweis ? (
          <p className="mt-2 text-[11px] text-[var(--app-text-muted)]">{paket.hinweis}</p>
        ) : null}
      </PaCard>

      {/* Ebene A: Segment-Profitabilität */}
      <SegmentProfitabilitaetBlock perioden={segmentPerioden} modus={modus} limit={aktivesLimit} />

      {/* Ebene B: Unternehmensspezifische operative KPIs */}
      <PaCard className="p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[var(--app-text)]">
              Operative Unternehmens-KPIs
            </h3>
            <p className="text-[11px] text-[var(--app-text-muted)]">
              Aus MD&amp;A-Tabellen der {modus === 'jahr' ? '10-K Jahresberichte' : '10-Q Quartalsberichte'} · jede Zahl wörtlich verifiziert
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-bg)] p-0.5">
            <button
              type="button"
              onClick={() => setAnsicht('karten')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                ansicht === 'karten' ? 'bg-sky-600/90 text-white' : 'text-[var(--app-text-muted)]'
              }`}
            >
              Karten &amp; Chart
            </button>
            <button
              type="button"
              onClick={() => setAnsicht('matrix')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                ansicht === 'matrix' ? 'bg-sky-600/90 text-white' : 'text-[var(--app-text-muted)]'
              }`}
            >
              Gesamt-Matrix
            </button>
          </div>
        </div>

        {/* Kategorie-Filter */}
        <div className="mb-3 flex flex-wrap gap-1.5">
          {verfuegbareKategorien.map((kat) => (
            <button
              key={kat}
              type="button"
              onClick={() => setKategorie(kat)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                kategorie === kat
                  ? 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/40'
                  : 'bg-white/5 text-[var(--app-text-muted)] hover:bg-white/10'
              }`}
            >
              {KATEGORIE_LABELS[kat] ?? kat}
            </button>
          ))}
        </div>

        {gefilterteKpis.length === 0 ? (
          <p className="py-6 text-center text-xs text-[var(--app-text-muted)]">
            Für den Zeitraum „{modus === 'jahr' ? 'Jährlich' : 'Quartalsweise'}“ in dieser Kategorie keine verifizierten KPIs vorhanden.
          </p>
        ) : ansicht === 'matrix' ? (
          <div className={appTableScrollClassName}>
            <table className="w-full min-w-[600px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--app-border)] text-left text-[10px] uppercase tracking-wide text-[var(--app-text-muted)]">
                  <th className="py-2 pr-3 font-medium">KPI</th>
                  <th className="px-2 py-2 font-medium">Einheit</th>
                  {alleMatrixPerioden.map(([key, label]) => (
                    <th key={key} className="px-2 py-2 text-right font-medium">
                      {label}
                    </th>
                  ))}
                  <th className="py-2 pl-2 text-right font-medium">YoY</th>
                </tr>
              </thead>
              <tbody>
                {gefilterteKpis.map((k) => {
                  const list = modus === 'jahr' ? k.jahre : k.quartale
                  const byKey = new Map(list.map((p) => [p.periodenKey, p]))
                  const latest = list.at(-1)
                  return (
                    <tr key={k.id} className="border-b border-[var(--app-border)]/50 hover:bg-white/[0.02]">
                      <td className="py-2 pr-3">
                        <div className="font-medium text-[var(--app-text)]">{k.name}</div>
                        {k.beschreibung ? (
                          <div className="text-[10px] text-[var(--app-text-muted)]">{k.beschreibung}</div>
                        ) : null}
                      </td>
                      <td className="px-2 py-2 text-[10px] text-[var(--app-text-muted)]">{k.einheitLabel}</td>
                      {alleMatrixPerioden.map(([key]) => {
                        const p = byKey.get(key)
                        return (
                          <td
                            key={key}
                            className={`px-2 py-2 text-right tabular-nums ${
                              p?.abgeleitet ? 'text-amber-200' : 'text-[var(--app-text)]'
                            }`}
                            title={p ? `${p.quelleFiling}${p.quellZitat ? ` — ${p.quellZitat}` : ''}` : undefined}
                          >
                            {p ? formatKpiWert(p.wert, k.einheit) : '–'}
                          </td>
                        )
                      })}
                      <td className="py-2 pl-2 text-right tabular-nums">
                        {latest?.yoyPct != null ? (
                          <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${yoyBadgeClass(latest.yoyPct)}`}>
                            {formatYoy(latest.yoyPct)}
                          </span>
                        ) : (
                          <span className="text-[var(--app-text-muted)]">–</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {gefilterteKpis.map((k) => {
                const list = modus === 'jahr' ? k.jahre : k.quartale
                const latest = list.at(-1)
                const isActive = aktiveKpi?.id === k.id
                return (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => setAktiveKpiId(k.id)}
                    className={`flex flex-col rounded-xl border p-3 text-left transition ${
                      isActive
                        ? 'border-sky-400/50 bg-sky-500/10 ring-1 ring-sky-400/20'
                        : 'border-[var(--app-border)] bg-[var(--app-bg)]/70 hover:border-[var(--app-border-strong)] hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="line-clamp-2 text-[11px] font-medium text-[var(--app-text)]">
                        {k.name}
                      </span>
                      <span className="shrink-0 rounded bg-emerald-500/10 px-1 py-0.5 text-[9px] text-emerald-300" title="Wörtlich in SEC-Filing verifiziert">
                        ✓
                      </span>
                    </div>
                    <div className="mt-2 flex items-end justify-between gap-2">
                      <div>
                        <div className="text-lg font-semibold tabular-nums text-[var(--app-text)]">
                          {latest ? formatKpiWert(latest.wert, k.einheit) : '–'}
                        </div>
                        <div className="text-[10px] text-[var(--app-text-muted)]">
                          {k.einheitLabel} · {latest?.label ?? ''}
                        </div>
                      </div>
                      <MiniSparkline punkte={list.slice(-8)} />
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-[10px] text-[var(--app-text-muted)]">
                        {latest?.quelleFiling ?? ''}
                      </span>
                      {latest?.yoyPct != null ? (
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium tabular-nums ${yoyBadgeClass(latest.yoyPct)}`}>
                          {formatYoy(latest.yoyPct)} YoY
                        </span>
                      ) : null}
                    </div>
                  </button>
                )
              })}
            </div>

            {aktiveKpi ? (
              <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-bg)]/60 p-4">
                <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-[var(--app-text)]">{aktiveKpi.name}</h4>
                    <p className="text-[11px] text-[var(--app-text-muted)]">
                      {aktiveKpi.beschreibung || KATEGORIE_LABELS[aktiveKpi.kategorie]} · Einheit: {aktiveKpi.einheitLabel}
                    </p>
                  </div>
                  <span className="rounded bg-white/5 px-2 py-0.5 text-[10px] text-[var(--app-text-muted)]">
                    {KATEGORIE_LABELS[aktiveKpi.kategorie]}
                  </span>
                </div>

                <KpiDetailChart
                  serie={aktiveKpi}
                  punkte={(modus === 'jahr' ? aktiveKpi.jahre : aktiveKpi.quartale).slice(-aktivesLimit)}
                />

                <div className={`mt-3 ${appTableScrollClassName}`}>
                  <table className="w-full min-w-[440px] border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[var(--app-border)] text-left text-[10px] uppercase tracking-wide text-[var(--app-text-muted)]">
                        <th className="py-1.5 pr-3 font-medium">Periode</th>
                        <th className="px-2 py-1.5 text-right font-medium">Wert ({aktiveKpi.einheitLabel})</th>
                        <th className="px-2 py-1.5 text-right font-medium">YoY</th>
                        <th className="py-1.5 pl-3 font-medium">Quelle</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(modus === 'jahr' ? aktiveKpi.jahre : aktiveKpi.quartale).slice(-aktivesLimit).map((p) => (
                        <tr key={p.periodenKey} className="border-b border-[var(--app-border)]/40">
                          <td className="py-1.5 pr-3 font-medium text-[var(--app-text)]">
                            {p.label}
                            <span className="ml-1.5 text-[10px] text-[var(--app-text-muted)]">
                              ({p.endDate})
                            </span>
                          </td>
                          <td className={`px-2 py-1.5 text-right tabular-nums ${p.abgeleitet ? 'text-amber-200' : 'text-[var(--app-text)]'}`}>
                            {formatKpiWert(p.wert, aktiveKpi.einheit)}
                          </td>
                          <td className="px-2 py-1.5 text-right tabular-nums">
                            {p.yoyPct != null ? (
                              <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${yoyBadgeClass(p.yoyPct)}`}>
                                {formatYoy(p.yoyPct)}
                              </span>
                            ) : (
                              '–'
                            )}
                          </td>
                          <td className="py-1.5 pl-3 text-[10px] text-[var(--app-text-muted)]">
                            {p.quelleFiling}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </PaCard>
    </div>
  )
}
