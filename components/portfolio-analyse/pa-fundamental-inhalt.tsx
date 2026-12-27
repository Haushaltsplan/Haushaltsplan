'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { PaFundamentalQuartalszahlen } from '@/components/portfolio-analyse/pa-fundamental-quartalszahlen'
import { PaFundamentalMantra } from '@/components/portfolio-analyse/pa-fundamental-mantra'
import { PaFundamentalNews } from '@/components/portfolio-analyse/pa-fundamental-news'
import { PaFundamentalAktienanalyse } from '@/components/portfolio-analyse/pa-fundamental-aktienanalyse'
import { PaFundamentalUebersicht } from '@/components/portfolio-analyse/pa-fundamental-uebersicht'
import { PaFundamentalYoutubeLeiste } from '@/components/portfolio-analyse/pa-fundamental-youtube-leiste'
import { PaFundamentalStruktur } from '@/components/portfolio-analyse/pa-fundamental-struktur'
import { PaFundamentalKpis } from '@/components/portfolio-analyse/pa-fundamental-kpis'
import { PaFundamentalUnternehmenHeader } from '@/components/portfolio-analyse/pa-fundamental-unternehmen-header'
import { PaFundamentalMetrikTabelle } from '@/components/portfolio-analyse/pa-fundamental-metrik-tabelle'
import { PaFundamentalMetrikChart } from '@/components/portfolio-analyse/pa-fundamental-metrik-chart'
import { PaFundamentalInvestmenthuerde } from '@/components/portfolio-analyse/pa-fundamental-investmenthuerde'
import { PaFundamentalScorecard } from '@/components/portfolio-analyse/pa-fundamental-scorecard'
import { PaFundamentalGewinnfluss } from '@/components/portfolio-analyse/pa-fundamental-gewinnfluss'
import {
  PaFundamentalChartWahl,
  PaFundamentalQualitaetsCharts,
  QUALITAET_CHART_INFO,
  alleChartWahlIds,
  CHART_WAHL_EIGEN,
  leseSichtbareCharts,
  qualitaetPanelIdFuerZeile,
  qualitaetPanelWahlIdFuerZeile,
  schreibeSichtbareCharts,
  type FundamentalChartWahlId,
} from '@/components/portfolio-analyse/pa-fundamental-qualitaets-charts'
import { PaCard } from '@/components/portfolio-analyse/pa-ui'
import { usePortfolioAnalyse } from '@/components/portfolio-analyse/pa-data-provider'
import { chartAnalyseSchluessel } from '@/lib/portfolio-analyse/chart-analyse-store'
import {
  berechnePersoenlicheDivRenditeProzent,
  dividendenTtmJeIsin,
} from '@/lib/portfolio-analyse/dividenden-yoc'
import type { FundamentalKeyMetric } from '@/lib/portfolio-analyse/fundamentaldaten-types'
import { bewerteChartInfoFuerAktie } from '@/lib/portfolio-analyse/fundamental-chart-info-check'
import {
  baueFundamentaldatenExportVollstaendig,
  downloadFundamentaldatenJson,
  downloadFundamentaldatenKennzahlenCsv,
} from '@/lib/portfolio-analyse/fundamentaldaten-export-client'
import {
  aktualisiereAlleFundamentaldaten,
  erneuereFundamentaldatenClient,
  ladeFundamentaldatenAusLocalCache,
  ladeFundamentaldatenCacheZieleDetailed,
  ladeFundamentaldatenClient,
  type FundamentalScrapeUmfang,
  type AlleAktualisierenFortschritt,
} from '@/lib/portfolio-analyse/fundamentaldaten-client'
import { keyMetricNavZiel } from '@/lib/portfolio-analyse/fundamentaldaten-key-metric-nav'
import {
  FUNDAMENTAL_NTM_KEY,
  type FundamentaldatenAnfrage,
  type FundamentaldatenPaket,
} from '@/lib/portfolio-analyse/fundamentaldaten-types'
import { fundamentalQuellenZeile } from '@/lib/portfolio-analyse/fundamentaldaten-quellen'
import {
  bereinigeSchaetzungsniveausInZeilen,
  periodenOhneLeereSchaetzungen,
} from '@/lib/portfolio-analyse/fundamentaldaten-format'
import { ergaenzeFcfRenditeZeilen } from '@/lib/portfolio-analyse/fundamentaldaten-fcf-rendite-zeilen'
import {
  analyseTickerFuerPosition,
  isinKenntnis,
  loesePortfolioIsin,
} from '@/lib/portfolio-analyse/isin-kenntnisse'

const UNTER_TABS = [
  { id: 'uebersicht' as const, label: 'Übersicht', shortLabel: 'Übers.' },
  { id: 'investmenthuerde' as const, label: "Andi's Investmenthürde", shortLabel: 'Hürde' },
  { id: 'scorecard' as const, label: 'Scorecard', shortLabel: 'Score' },
  { id: 'kennzahlen' as const, label: 'Kennzahlen', shortLabel: 'Kennz.' },
  { id: 'gewinnfluss' as const, label: 'Gewinnfluss', shortLabel: 'Fluss' },
  { id: 'mantra' as const, label: 'Mantra' },
  { id: 'struktur' as const, label: 'Struktur' },
  { id: 'kpis' as const, label: 'KPIs', shortLabel: 'KPIs' },
  { id: 'quartalszahlen' as const, label: 'Quartalszahlen', shortLabel: 'Quartal' },
  { id: 'news' as const, label: 'News' },
  { id: 'aktienanalyse' as const, label: 'Aktienanalyse', shortLabel: 'Analyse' },
]

function tickerKern(s: string | null | undefined): string {
  return (s ?? '').trim().toUpperCase().split('.')[0] ?? ''
}

function fuegeTickerVariantenHinzu(ziel: Set<string>, roh: string | null | undefined): void {
  const kern = tickerKern(roh)
  if (!kern) return
  ziel.add(kern)
  const ohneBindestrich = kern.replace(/-/g, '')
  if (ohneBindestrich) ziel.add(ohneBindestrich)
  // Alphabet A/C: GOOGL ↔ GOOG
  if (kern === 'GOOGL' || kern === 'GOOG') {
    ziel.add('GOOGL')
    ziel.add('GOOG')
  }
}

/** Verhindert Anzeige von Firma A, während Auswahl bereits Firma B ist. */
function fundamentalPaketPasstZurAnfrage(
  paket: FundamentaldatenPaket | null | undefined,
  anfrage: FundamentaldatenAnfrage | null | undefined,
): boolean {
  if (!paket?.ok || !anfrage) return false

  const erwarteteTicker = new Set<string>()
  fuegeTickerVariantenHinzu(erwarteteTicker, anfrage.tickerOverride)
  fuegeTickerVariantenHinzu(erwarteteTicker, anfrage.symbolYahoo)
  for (const cand of anfrage.symbolCandidates ?? []) {
    fuegeTickerVariantenHinzu(erwarteteTicker, cand)
  }

  const isinNorm = anfrage.isin?.trim().toUpperCase() || null
  if (isinNorm) {
    fuegeTickerVariantenHinzu(erwarteteTicker, analyseTickerFuerPosition(isinNorm, anfrage.symbolYahoo))
    const k = isinKenntnis(isinNorm)
    if (k) {
      fuegeTickerVariantenHinzu(erwarteteTicker, k.symbolYahoo)
      fuegeTickerVariantenHinzu(erwarteteTicker, k.kursNurSymbol)
      fuegeTickerVariantenHinzu(erwarteteTicker, k.macrotrendsTicker)
      fuegeTickerVariantenHinzu(erwarteteTicker, k.logoSymbol)
      for (const cand of k.symbolCandidates ?? []) {
        fuegeTickerVariantenHinzu(erwarteteTicker, cand)
      }
    }
  }

  const paketTicker = new Set<string>()
  fuegeTickerVariantenHinzu(paketTicker, paket.symbolYahoo)
  fuegeTickerVariantenHinzu(paketTicker, paket.ticker)

  for (const t of paketTicker) {
    if (erwarteteTicker.has(t)) return true
  }

  if (isinNorm) {
    const paketIsin = loesePortfolioIsin({
      symbolYahoo: paket.symbolYahoo,
      ticker: paket.ticker,
      firmenname: paket.firmenname,
    })
    if (paketIsin && paketIsin.trim().toUpperCase() === isinNorm) return true
  }

  // Name nur exakt — nie weiches includes (sonst Bleed zwischen Titeln)
  const aName = anfrage.name?.trim().toLowerCase()
  const pName = paket.firmenname?.trim().toLowerCase()
  if (aName && pName && aName === pName) return true

  // ISIN-only Anfrage ohne bekannten Ticker zulassen
  if (erwarteteTicker.size === 0) return true

  return false
}

export function PaFundamentalInhalt({
  anfrage,
  selectionKey,
  scrapeUmfang = 'depot',
}: {
  anfrage: FundamentaldatenAnfrage | null
  selectionKey?: string
  /** Batch „Alle aktualisieren“ und Umsatzmix: nur dieses Universum. */
  scrapeUmfang?: FundamentalScrapeUmfang
}) {
  const { live, buchungen } = usePortfolioAnalyse()
  const [unterTab, setUnterTab] = useState<(typeof UNTER_TABS)[number]['id']>('uebersicht')
  const [datenRoh, setDaten] = useState<FundamentaldatenPaket | null>(null)
  const [laden, setLaden] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)
  const [tickerOverride, setTickerOverride] = useState('')
  const [chartAktiv, setChartAktiv] = useState<Set<string>>(new Set())
  const [chartLabels, setChartLabels] = useState(false)
  const [sichtbareCharts, setSichtbareCharts] = useState<Set<FundamentalChartWahlId>>(
    () => new Set(alleChartWahlIds()),
  )
  const [chartWahlBereit, setChartWahlBereit] = useState(false)
  const [frequenz, setFrequenz] = useState<'jahr' | 'quartal'>('jahr')

  const effektiveAnfrage = useMemo(
    () =>
      anfrage
        ? {
            ...anfrage,
            tickerOverride: tickerOverride.trim() || anfrage.tickerOverride || null,
            frequenz,
          }
        : null,
    [anfrage, tickerOverride, frequenz],
  )

  // Auswahl gewechselt → sofort Local-Cache der neuen Firma (kein Bleed, kein Warten).
  const [datenKey, setDatenKey] = useState(selectionKey ?? '')
  const [datenGebundenAn, setDatenGebundenAn] = useState(selectionKey ?? '')
  const [datenQuelleFrisch, setDatenQuelleFrisch] = useState(false)
  if ((selectionKey ?? '') !== datenKey) {
    const key = selectionKey ?? ''
    setDatenKey(key)
    setTickerOverride('')
    setUnterTab('uebersicht')
    setFrequenz('jahr')
    const frisch = anfrage
      ? { ...anfrage, tickerOverride: anfrage.tickerOverride ?? null, frequenz: 'jahr' as const }
      : null
    const cached = frisch ? ladeFundamentaldatenAusLocalCache(frisch) : null
    // Nur übernehmen wenn Paket wirklich zur Anfrage passt (nie MA unter GOOGL).
    const okCache = Boolean(cached?.ok && fundamentalPaketPasstZurAnfrage(cached, frisch))
    setDaten(okCache ? cached : null)
    setDatenGebundenAn(key)
    setDatenQuelleFrisch(false)
    setFehler(null)
    setLaden(!okCache)
  }

  // HARD: Auswahl-Key UND (frische Server-Antwort ODER Firmen-Match) — sonst Bleed (Mastercard unter Alphabet).
  const daten =
    datenRoh &&
    datenRoh.ok &&
    datenGebundenAn === (selectionKey ?? '') &&
    (datenQuelleFrisch || fundamentalPaketPasstZurAnfrage(datenRoh, effektiveAnfrage))
      ? datenRoh
      : null

  useEffect(() => {
    setUnterTab('uebersicht')
    setTickerOverride('')
    setFrequenz('jahr')
  }, [selectionKey])

  useEffect(() => {
    setChartAktiv(new Set())
    setChartLabels(false)
  }, [selectionKey, tickerOverride])

  useEffect(() => {
    setSichtbareCharts(leseSichtbareCharts())
    setChartWahlBereit(true)
  }, [])

  useEffect(() => {
    if (!chartWahlBereit) return
    schreibeSichtbareCharts(sichtbareCharts)
  }, [sichtbareCharts, chartWahlBereit])

  /** Während Einzel-/Batch-Scrape — Hintergrund-„immer“-Fetch darf Ergebnis nicht überschreiben. */
  const scrapeAktivRef = useRef(false)
  /** Invalidiert in-flight Einzel-Scrape bei Firmenwechsel. */
  const scrapeGenRef = useRef(0)
  const alleLaeuftRef = useRef(false)

  useEffect(() => {
    // Firmenwechsel: laufenden Einzel-Scrape verwerfen (Batch bleibt geschützt).
    scrapeGenRef.current += 1
    if (!alleLaeuftRef.current) scrapeAktivRef.current = false
  }, [selectionKey])

  useEffect(() => {
    if (!effektiveAnfrage) {
      setDaten(null)
      return
    }
    // Während Einzel-/Batch-Scrape keinen Cache-Reload — sonst überschreibt „immer“ den Frisch-Scrape.
    if (scrapeAktivRef.current) return

    const cached = ladeFundamentaldatenAusLocalCache(effektiveAnfrage)
    if (cached?.ok) {
      setDaten(cached)
      setDatenQuelleFrisch(false)
    } else {
      setDaten(null)
      setDatenQuelleFrisch(false)
    }

    const anfrageSnapshot = effektiveAnfrage
    const keySnapshot = selectionKey ?? ''
    const ac = new AbortController()
    async function run() {
      setLaden(!cached?.ok)
      setFehler(null)
      try {
        const res = await ladeFundamentaldatenClient(anfrageSnapshot, { signal: ac.signal })
        if (ac.signal.aborted) return
        if ((selectionKey ?? '') !== keySnapshot) return
        if (scrapeAktivRef.current) return
        setDaten(res)
        setDatenGebundenAn(keySnapshot)
        setDatenQuelleFrisch(true)
      } catch (e) {
        if (ac.signal.aborted || (e instanceof DOMException && e.name === 'AbortError')) return
        if ((selectionKey ?? '') !== keySnapshot) return
        if (scrapeAktivRef.current) return
        if (cached?.ok) {
          setDaten(cached)
          setDatenGebundenAn(keySnapshot)
          setDatenQuelleFrisch(false)
        } else {
          setDaten(null)
          setDatenQuelleFrisch(false)
        }
        setFehler(e instanceof Error ? e.message : 'Abruf fehlgeschlagen')
      } finally {
        if (!ac.signal.aborted) setLaden(false)
      }
    }
    void run()
    return () => {
      ac.abort()
    }
  }, [effektiveAnfrage, selectionKey])

  const toggleChartZeile = useCallback((id: string) => {
    setChartAktiv((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
        setSichtbareCharts((s) => {
          if (s.has(CHART_WAHL_EIGEN)) return s
          const n = new Set(s)
          n.add(CHART_WAHL_EIGEN)
          return n
        })
      }
      return next
    })
  }, [])

  const toggleSichtbarenChart = useCallback((id: FundamentalChartWahlId) => {
    setSichtbareCharts((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const zeigeAlleCharts = useCallback(() => {
    setSichtbareCharts(new Set(alleChartWahlIds()))
  }, [])

  const navigiereZuMetrik = useCallback((metricId: string) => {
    const ziel = keyMetricNavZiel(metricId)
    if (!ziel) return
    setUnterTab(ziel.tab)
    setChartAktiv(new Set([ziel.zeileId]))
    const panel = qualitaetPanelWahlIdFuerZeile(ziel.zeileId)
    setSichtbareCharts((prev) => {
      const next = new Set(prev)
      if (panel) next.add(panel)
      next.add(CHART_WAHL_EIGEN)
      return next
    })
    requestAnimationFrame(() => {
      const anker = qualitaetPanelIdFuerZeile(ziel.zeileId)
      document.getElementById(anker)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }, [])

  const [exportLaeuft, setExportLaeuft] = useState(false)
  const [aktualisiere, setAktualisiere] = useState(false)
  const [alleLaeuft, setAlleLaeuft] = useState(false)
  const [alleFortschritt, setAlleFortschritt] = useState<AlleAktualisierenFortschritt | null>(null)
  const alleAbortRef = useRef<AbortController | null>(null)
  const effektiveAnfrageRef = useRef(effektiveAnfrage)
  effektiveAnfrageRef.current = effektiveAnfrage

  const [scrapeHinweis, setScrapeHinweis] = useState<string | null>(null)

  const aktualisierePaket = useCallback(async () => {
    if (!effektiveAnfrage || aktualisiere || alleLaeuft) return
    const gen = ++scrapeGenRef.current
    const keySnapshot = selectionKey ?? ''
    scrapeAktivRef.current = true
    setAktualisiere(true)
    setFehler(null)
    setScrapeHinweis(null)
    try {
      const paket = await erneuereFundamentaldatenClient(effektiveAnfrage, {
        frequenz: effektiveAnfrage.frequenz === 'quartal' ? 'quartal' : 'jahr',
        onHinweis: setScrapeHinweis,
      })
      if (gen !== scrapeGenRef.current) return
      setDaten(paket)
      setDatenGebundenAn(keySnapshot)
      setDatenQuelleFrisch(true)
      setFehler(paket.fehler ?? null)
    } catch (e) {
      if (gen !== scrapeGenRef.current) return
      setFehler(e instanceof Error ? e.message : 'Aktualisieren fehlgeschlagen')
    } finally {
      if (gen === scrapeGenRef.current) scrapeAktivRef.current = false
      setAktualisiere(false)
      setScrapeHinweis(null)
    }
  }, [effektiveAnfrage, aktualisiere, alleLaeuft, selectionKey])

  const brichAlleAb = useCallback(() => {
    alleAbortRef.current?.abort()
  }, [])

  useEffect(() => {
    return () => {
      alleAbortRef.current?.abort()
    }
  }, [])

  const aktualisiereAllePakete = useCallback(async () => {
    if (alleLaeuft || aktualisiere) return
    const istWatchlist = scrapeUmfang === 'watchlist'
    let ziele: FundamentaldatenAnfrage[] = []
    let depotN = 0
    let watchlistN = 0
    try {
      const meta = await ladeFundamentaldatenCacheZieleDetailed({ umfang: scrapeUmfang })
      ziele = meta.ziele
      depotN = meta.depot
      watchlistN = meta.watchlist
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Cache-Ziele fehlgeschlagen')
      return
    }
    if (ziele.length === 0) {
      setFehler(
        istWatchlist
          ? 'Keine Watchlist-Titel zum Aktualisieren (leer oder schon im Depot).'
          : 'Keine Depot-Titel zum Aktualisieren.',
      )
      return
    }
    const umfangZeile = istWatchlist ? `Watchlist ${watchlistN}` : `Depot ${depotN}`
    const okStart = window.confirm(
      `${ziele.length} Titel neu scrapen und den Cloud-Cache überschreiben?\n\n` +
        `${umfangZeile}\n` +
        'Langsamer Batch mit Retries — Seite offen lassen.',
    )
    if (!okStart) return

    const ac = new AbortController()
    alleAbortRef.current = ac
    scrapeAktivRef.current = true
    alleLaeuftRef.current = true
    setAlleLaeuft(true)
    setFehler(null)
    setAlleFortschritt({
      index: 0,
      gesamt: ziele.length,
      name: 'Starte …',
      ok: true,
      fehlgeschlagen: 0,
      erfolgreich: 0,
      fehlende: [],
    })
    try {
      const res = await aktualisiereAlleFundamentaldaten(ziele, {
        signal: ac.signal,
        onFortschritt: setAlleFortschritt,
        onPaket: (ziel, paket) => {
          const aktuell = effektiveAnfrageRef.current
          const gleicheIsin =
            aktuell?.isin &&
            ziel.isin &&
            aktuell.isin.trim().toUpperCase() === ziel.isin.trim().toUpperCase()
          const gleichesSymbol =
            !gleicheIsin &&
            aktuell?.symbolYahoo &&
            ziel.symbolYahoo &&
            aktuell.symbolYahoo.trim().toUpperCase() === ziel.symbolYahoo.trim().toUpperCase()
          if ((gleicheIsin || gleichesSymbol) && (aktuell?.frequenz ?? 'jahr') === 'jahr') {
            setDaten(paket)
          }
        },
      })
      if (res.abgebrochen) {
        setAlleFortschritt((prev) =>
          prev ? { ...prev, abgebrochen: true, name: 'Abgebrochen' } : prev,
        )
      } else if (res.fehlgeschlagen > 0) {
        const liste = res.fehlende.slice(0, 8).join(', ')
        const mehr = res.fehlende.length > 8 ? ` (+${res.fehlende.length - 8})` : ''
        setFehler(
          `${res.ok} aktualisiert, ${res.fehlgeschlagen} weiterhin fehlgeschlagen` +
            (liste ? `: ${liste}${mehr}` : '') +
            '. Später erneut starten — oft nach Pause ok.',
        )
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) {
        setFehler(e instanceof Error ? e.message : 'Alle aktualisieren fehlgeschlagen')
      }
    } finally {
      scrapeAktivRef.current = false
      alleLaeuftRef.current = false
      setAlleLaeuft(false)
      alleAbortRef.current = null
    }
  }, [alleLaeuft, aktualisiere, scrapeUmfang])

  const router = useRouter()
  const [youtubeUebergabeLaeuft, setYoutubeUebergabeLaeuft] = useState(false)

  const starteJsonExport = useCallback(async () => {
    if (!daten?.ok || exportLaeuft) return
    setExportLaeuft(true)
    try {
      await downloadFundamentaldatenJson(daten, anfrage)
    } catch (e) {
      console.error('[fundamentaldaten-export]', e)
      window.alert(
        e instanceof Error
          ? `Export fehlgeschlagen: ${e.message}`
          : 'Export fehlgeschlagen.',
      )
    } finally {
      setExportLaeuft(false)
    }
  }, [daten, anfrage, exportLaeuft])

  const uebergebeAnYoutubeLongform = useCallback(async () => {
    if (!daten?.ok || exportLaeuft || youtubeUebergabeLaeuft) return
    setYoutubeUebergabeLaeuft(true)
    try {
      const exportPayload = await baueFundamentaldatenExportVollstaendig(daten, anfrage)
      const res = await fetch('/api/youtube/longform', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ export: exportPayload, thema: '' }),
      })
      const j = (await res.json()) as { ok?: boolean; projekt?: { id: string }; fehler?: string }
      if (!res.ok || !j.ok || !j.projekt?.id) {
        throw new Error(j.fehler || `Übergabe fehlgeschlagen (HTTP ${res.status})`)
      }
      router.push(`/youtube?modus=analyse&projekt=${encodeURIComponent(j.projekt.id)}`)
    } catch (e) {
      console.error('[youtube-longform-handoff]', e)
      window.alert(
        e instanceof Error
          ? `Übergabe an YouTube-Longform fehlgeschlagen: ${e.message}`
          : 'Übergabe an YouTube-Longform fehlgeschlagen.',
      )
    } finally {
      setYoutubeUebergabeLaeuft(false)
    }
  }, [daten, anfrage, exportLaeuft, youtubeUebergabeLaeuft, router])

  const zeilenBereinigt = useMemo(() => {
    if (!daten?.ok) return daten?.zeilen ?? []
    const z = bereinigeSchaetzungsniveausInZeilen(daten.perioden, daten.zeilen)
    ergaenzeFcfRenditeZeilen(daten.perioden, z)
    return z
  }, [daten])
  const periodenBereinigt = useMemo(
    () => (daten?.ok ? periodenOhneLeereSchaetzungen(daten.perioden, zeilenBereinigt) : (daten?.perioden ?? [])),
    [daten, zeilenBereinigt],
  )
  const verfuegbareZeilenIds = useMemo(() => {
    const s = new Set<string>()
    for (const z of zeilenBereinigt) {
      if (Object.values(z.werte).some((v) => v != null && Number.isFinite(v))) s.add(z.id)
    }
    return s
  }, [zeilenBereinigt])

  const divTtmMap = useMemo(() => dividendenTtmJeIsin(buchungen), [buchungen])

  const metrikenMitYoC = useMemo((): FundamentalKeyMetric[] => {
    const base = daten?.keyMetrics ?? []
    if (!daten?.ok || !anfrage?.isin) return base
    const isin = anfrage.isin.toUpperCase()
    const pos = live?.positionen.find((p) => p.isin?.toUpperCase() === isin)
    if (!pos || pos.stueck <= 0 || !(pos.einstandEur > 0)) return base
    if (base.some((m) => m.id === 'pers_div_yield')) return base
    const divKm = base.find((m) => m.id === 'div_yield')
    let yieldPct: number | null =
      divKm?.zahl != null && Number.isFinite(divKm.zahl) ? divKm.zahl : null
    // Alte Cache-Pakete: div_yield hatte oft nur `wert`, kein `zahl` → sonst TTM-Fallback.
    if (yieldPct == null && divKm?.wert) {
      const n = Number(
        divKm.wert
          .replace(/%/g, '')
          .trim()
          .replace(/\./g, '')
          .replace(',', '.'),
      )
      if (Number.isFinite(n) && n > 0) yieldPct = n
    }
    const kurs = pos.kursLiveEur ?? pos.kursEur
    const pers = berechnePersoenlicheDivRenditeProzent({
      einstandEur: pos.einstandEur,
      stueck: pos.stueck,
      kursLiveEur: kurs,
      dividendYieldPct: yieldPct,
      ttmDividendenEur: divTtmMap.get(isin) ?? null,
    })
    if (pers == null) return base
    const persMetric: FundamentalKeyMetric = {
      id: 'pers_div_yield',
      label: 'Pers. Div-Rendite',
      wert: `${pers.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`,
      zahl: pers,
      ton: 'positiv',
      gruppe: 'bewertung_ltm',
    }
    const idx = base.findIndex((m) => m.id === 'div_yield')
    if (idx < 0) return [...base, persMetric]
    const next = [...base]
    next.splice(idx + 1, 0, persMetric)
    return next
  }, [daten, anfrage?.isin, live?.positionen, divTtmMap])

  if (!anfrage) {
    return (
      <PaCard className="flex min-h-[28rem] items-center justify-center p-8 text-center text-sm text-[var(--app-text-muted)]">
        Wähle ein Unternehmen, um Fundamentaldaten anzuzeigen.
      </PaCard>
    )
  }

  const rentabilitaet = zeilenBereinigt.filter((z) => z.gruppe === 'rentabilitaet')
  const margen = zeilenBereinigt.filter((z) => z.gruppe === 'margen')
  const umschlag = zeilenBereinigt.filter((z) => z.gruppe === 'umschlag')
  const finanzdaten = zeilenBereinigt.filter((z) => z.gruppe === 'finanzdaten')
  const bilanz = zeilenBereinigt.filter((z) => z.gruppe === 'bilanz')
  const cashflow = zeilenBereinigt.filter((z) => z.gruppe === 'cashflow')
  const bewertungLtm = zeilenBereinigt.filter((z) => z.gruppe === 'bewertung_trailing')
  const bewertungForward = zeilenBereinigt.filter((z) => z.gruppe === 'bewertung_forward')
  // Neue Pakete: Forward steckt in Trailing-Zeilen (FY-Keys). Alte Caches: separate Forward-Zeilen.
  const trailingHatForward = bewertungLtm.some((z) =>
    Object.keys(z.werte).some((k) => k.startsWith('__fy') && z.werte[k] != null),
  )
  const bewertungZeilen = (trailingHatForward
    ? bewertungLtm
    : [...bewertungLtm, ...bewertungForward]
  ).map((z) => {
    if (!(FUNDAMENTAL_NTM_KEY in z.werte)) return z
    const { [FUNDAMENTAL_NTM_KEY]: _ntm, ...werte } = z.werte
    return { ...z, werte }
  })
  const bewertungPerioden =
    periodenBereinigt.filter((p) => !p.istNtm && p.iso !== FUNDAMENTAL_NTM_KEY)
  const kennzahlenGruppen = [
    { id: 'guv', titel: `GuV (Mio. ${daten?.waehrung ?? 'USD'})`, zeilen: finanzdaten },
    { id: 'cashflow', titel: 'Cashflow', zeilen: cashflow },
    { id: 'bilanz', titel: 'Bilanz', zeilen: bilanz },
    { id: 'rentabilitaet', titel: 'Rentabilität & Margen', zeilen: [...rentabilitaet, ...margen, ...umschlag] },
    { id: 'bewertung', titel: 'Bewertung', zeilen: bewertungZeilen },
  ]
  return (
    <div className="space-y-4">
      {laden && !daten?.ok ? (
        <div className="space-y-3" aria-busy="true" aria-label="Fundamentaldaten werden geladen">
          <div className="flex items-center justify-between gap-3">
            <div className="h-5 w-48 animate-pulse rounded bg-white/[0.06]" />
            <div className="h-8 w-64 max-w-[50%] animate-pulse rounded-lg bg-white/[0.06]" />
          </div>
          <div className="overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] ring-1 ring-white/[0.03]">
            <div className="grid min-h-[320px] lg:grid-cols-[1.05fr_0.95fr]">
              <div className="flex items-center justify-center border-b border-[var(--app-border)] p-8 lg:border-b-0 lg:border-r">
                <p className="text-sm text-[var(--app-text-muted)]">Lade Kurs &amp; Kennzahlen …</p>
              </div>
              <div className="grid grid-cols-2 gap-3 p-4">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="space-y-2">
                    <div className="h-3 w-20 animate-pulse rounded bg-amber-500/20" />
                    <div className="h-2.5 w-full animate-pulse rounded bg-white/[0.05]" />
                    <div className="h-2.5 w-4/5 animate-pulse rounded bg-white/[0.05]" />
                    <div className="h-2.5 w-3/5 animate-pulse rounded bg-white/[0.05]" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {fehler && !daten?.ok ? (
        <PaCard className="space-y-4 p-6">
          <p className="text-sm text-amber-200/90">
            {/SEC Ticker-Liste \(429\)/i.test(fehler)
              ? 'SEC.gov ist gerade rate-limitiert (429). Bitte in 1–2 Minuten erneut laden — SEC/Yahoo-Daten sollten dann wieder verfügbar sein.'
              : fehler}
          </p>
          <div>
            <label className="mb-1 block text-xs text-[var(--app-text-muted)]">Ticker manuell (z. B. AAPL, ASML)</label>
            <div className="flex gap-2">
              <input
                value={tickerOverride}
                onChange={(e) => setTickerOverride(e.target.value.toUpperCase())}
                placeholder="Ticker"
                className="flex-1 rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-surface-muted)] px-3 py-2 text-sm text-[var(--app-text)]"
              />
              <button
                type="button"
                onClick={() => setTickerOverride((t) => t.trim())}
                className="rounded-lg bg-amber-600/90 px-4 py-2 text-sm font-medium text-white hover:bg-amber-500"
              >
                Laden
              </button>
            </div>
          </div>
        </PaCard>
      ) : null}

      {(scrapeHinweis || (fehler && daten?.ok)) && (
        <PaCard className="border-amber-500/25 bg-amber-500/10 px-3 py-2">
          <p className="text-[12px] text-amber-100/95">{scrapeHinweis ?? fehler}</p>
        </PaCard>
      )}

      {daten?.ok ? (
        <>
          <PaFundamentalUnternehmenHeader
            firmenname={daten.firmenname}
            ticker={daten.ticker}
            branche={unterTab === 'uebersicht' ? null : daten.branche}
            sektor={unterTab === 'uebersicht' ? null : daten.sektor}
            website={unterTab === 'uebersicht' ? null : daten.website}
            beschreibung={daten.beschreibung}
            tabs={UNTER_TABS}
            activeTab={unterTab}
            onTabChange={setUnterTab}
            kompakt={
              unterTab === 'uebersicht' ||
              unterTab === 'investmenthuerde' ||
              unterTab === 'scorecard' ||
              unterTab === 'gewinnfluss'
            }
            aktionen={
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void aktualisierePaket()}
                  disabled={aktualisiere || alleLaeuft || laden}
                  className="rounded-md border border-amber-500/25 bg-amber-500/10 px-2 py-1 text-[11px] font-medium text-amber-200 transition hover:bg-amber-500/20 disabled:opacity-50"
                  title="Nur dieses Unternehmen neu scrapen und Cloud-Cache überschreiben"
                >
                  {aktualisiere
                    ? scrapeHinweis
                      ? 'Retry …'
                      : 'Aktualisiere …'
                    : 'Aktualisieren'}
                </button>
                {alleLaeuft ? (
                  <button
                    type="button"
                    onClick={brichAlleAb}
                    className="rounded-md border border-red-500/30 bg-red-500/10 px-2 py-1 text-[11px] font-medium text-red-200 transition hover:bg-red-500/20"
                    title="Laufenden Komplett-Scrape abbrechen"
                  >
                    Abbrechen
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void aktualisiereAllePakete()}
                    disabled={aktualisiere || laden}
                    className="rounded-md border border-amber-500/40 bg-amber-500/20 px-2 py-1 text-[11px] font-medium text-amber-100 transition hover:bg-amber-500/30 disabled:opacity-50"
                    title={
                      scrapeUmfang === 'watchlist'
                        ? 'Nur die Watchlist neu scrapen — Cache überschreiben'
                        : 'Nur das Depot neu scrapen — Cache überschreiben'
                    }
                  >
                    {scrapeUmfang === 'watchlist' ? 'Watchlist aktualisieren' : 'Depot aktualisieren'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void starteJsonExport()}
                  disabled={exportLaeuft || youtubeUebergabeLaeuft}
                  className="rounded-md border border-teal-500/25 bg-teal-500/10 px-2 py-1 text-[11px] font-medium text-teal-300 transition hover:bg-teal-500/20 disabled:opacity-50"
                  title="Alle Tabs: Mantra, Kennzahlen, Struktur, Quartalszahlen, Scorecard, Moat-KI, Aktienanalyse, Schätzungen & Dividenden"
                >
                  {exportLaeuft ? 'Export …' : 'Export JSON'}
                </button>
                <button
                  type="button"
                  onClick={() => void uebergebeAnYoutubeLongform()}
                  disabled={exportLaeuft || youtubeUebergabeLaeuft}
                  className="rounded-md border border-red-500/35 bg-red-500/15 px-2 py-1 text-[11px] font-medium text-red-200 transition hover:bg-red-500/25 disabled:opacity-50"
                  title="Erstellt direkt ein neues YouTube-Longform-Projekt mit allen vollständigen Fundamentaldaten"
                >
                  {youtubeUebergabeLaeuft ? 'Übergebe …' : '→ YouTube Longform'}
                </button>
                <button
                  type="button"
                  onClick={() => downloadFundamentaldatenKennzahlenCsv(daten)}
                  disabled={exportLaeuft}
                  className="rounded-md border border-white/[0.08] bg-[var(--app-surface-muted)] px-2 py-1 text-[11px] font-medium text-[var(--app-text-muted)] transition hover:text-[var(--app-text)] disabled:opacity-50"
                  title="Nur Finanz-Kennzahlen-Matrix als CSV"
                >
                  CSV
                </button>
              </div>
            }
          />

          {alleFortschritt ? (
            <p className="text-[11px] text-amber-200/80" aria-live="polite">
              {alleLaeuft
                ? `Scrape ${alleFortschritt.index}/${alleFortschritt.gesamt}: ${alleFortschritt.name}` +
                  (alleFortschritt.hinweis ? ` · ${alleFortschritt.hinweis}` : '') +
                  ` · ok ${alleFortschritt.erfolgreich ?? alleFortschritt.gesamt - alleFortschritt.fehlgeschlagen}`
                : alleFortschritt.abgebrochen
                  ? `Abgebrochen bei ${alleFortschritt.index}/${alleFortschritt.gesamt}`
                  : `Fertig: ${alleFortschritt.erfolgreich ?? alleFortschritt.gesamt - alleFortschritt.fehlgeschlagen}/${alleFortschritt.gesamt} aktualisiert`}
              {alleFortschritt.fehlgeschlagen > 0 && !alleLaeuft
                ? ` · ${alleFortschritt.fehlgeschlagen} fehlgeschlagen` +
                  (alleFortschritt.fehlende?.length
                    ? ` (${alleFortschritt.fehlende.slice(0, 6).join(', ')}${alleFortschritt.fehlende.length > 6 ? '…' : ''})`
                    : '')
                : ''}
            </p>
          ) : null}

          {unterTab === 'uebersicht' ? (
            <>
              <PaFundamentalUebersicht
                symbolYahoo={daten.symbolYahoo}
                ticker={daten.ticker}
                firmenname={daten.firmenname}
                isin={anfrage?.isin}
                metriken={metrikenMitYoC}
                onMetricClick={navigiereZuMetrik}
                verfuegbareZeilenIds={verfuegbareZeilenIds}
                guvQuelle={daten.guvQuelle}
                schaetzungQuelle={daten.schaetzungQuelle}
                fallbackPaketQuelle={daten.quelle}
              />
              <PaFundamentalYoutubeLeiste
                key={selectionKey ?? daten.ticker}
                ticker={daten.ticker}
                firmenname={daten.firmenname}
                symbolYahoo={daten.symbolYahoo}
                selectionKey={selectionKey}
              />
            </>
          ) : null}

          {unterTab === 'investmenthuerde' ? (
            <PaFundamentalInvestmenthuerde
              key={selectionKey ?? daten.ticker}
              paket={daten}
              isin={anfrage.isin}
            />
          ) : null}

          {unterTab === 'scorecard' ? <PaFundamentalScorecard paket={daten} isin={anfrage.isin} /> : null}

          {unterTab === 'gewinnfluss' ? <PaFundamentalGewinnfluss paket={daten} /> : null}

          {unterTab === 'mantra' && daten.mantra ? (
            <PaFundamentalMantra audit={daten.mantra} ticker={daten.ticker} />
          ) : null}

          {unterTab === 'quartalszahlen' ? (
            <PaFundamentalQuartalszahlen
              ticker={daten.ticker}
              firmenname={daten.firmenname}
              isin={anfrage.isin ?? null}
              symbolYahoo={daten.symbolYahoo}
              selectionKey={selectionKey}
            />
          ) : null}

          {unterTab === 'struktur' ? (
            <PaFundamentalStruktur
              key={selectionKey ?? daten.ticker}
              paket={daten}
              ticker={daten.ticker}
              symbolYahoo={daten.symbolYahoo}
              isin={anfrage.isin ?? null}
              selectionKey={selectionKey}
              scrapeUmfang={scrapeUmfang}
            />
          ) : null}

          {unterTab === 'kpis' ? (
            <PaFundamentalKpis
              key={selectionKey ?? daten.ticker}
              ticker={daten.ticker}
              firmenname={daten.firmenname}
              isin={anfrage.isin ?? null}
              symbolYahoo={daten.symbolYahoo}
              selectionKey={selectionKey}
            />
          ) : null}

          {unterTab === 'news' ? <PaFundamentalNews artikel={daten.news} /> : null}

          {unterTab === 'aktienanalyse' ? (
            <PaFundamentalAktienanalyse paket={daten} anfrage={anfrage} />
          ) : null}

          {unterTab === 'kennzahlen' ? (
            <div className="overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] ring-1 ring-white/[0.03]">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[var(--app-border)] px-4 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-medium uppercase tracking-wide text-[var(--app-text-muted)]">
                  Periode
                </span>
                <div className="inline-flex rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-bg)] p-0.5">
                  <button
                    type="button"
                    onClick={() => setFrequenz('jahr')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                      frequenz === 'jahr'
                        ? 'bg-sky-600/90 text-white'
                        : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                    }`}
                  >
                    Jahr
                  </button>
                  <button
                    type="button"
                    onClick={() => setFrequenz('quartal')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                      frequenz === 'quartal'
                        ? 'bg-sky-600/90 text-white'
                        : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                    }`}
                  >
                    Quartal
                  </button>
                </div>
                {laden && daten.frequenz !== frequenz ? (
                  <span className="text-[11px] text-[var(--app-text-muted)]">
                    Lade {frequenz === 'quartal' ? 'Quartals' : 'Jahres'}daten …
                  </span>
                ) : frequenz === 'quartal' ? (
                  <span className="text-[11px] text-[var(--app-text-muted)]">
                    GuV · Cashflow · Bilanz je Quartal (EU oft Halbjahr) · Δ vs. Vorjahr
                  </span>
                ) : null}
                </div>
                <PaFundamentalChartWahl
                  sichtbar={sichtbareCharts}
                  onToggle={toggleSichtbarenChart}
                  onAlle={zeigeAlleCharts}
                />
              </div>
              <PaFundamentalQualitaetsCharts
                perioden={periodenBereinigt}
                bewertungPerioden={bewertungPerioden}
                zeilen={zeilenBereinigt}
                bewertungZeilen={bewertungZeilen}
                ticker={daten.ticker}
                sichtbarIds={sichtbareCharts}
              />
              {sichtbareCharts.has(CHART_WAHL_EIGEN) ? (
              <div className="border-t border-[var(--app-border)]">
                <PaFundamentalMetrikChart
                  chartId="fundamental-eigenes-chart"
                  titel="Eigene Auswahl"
                  eingebettet
                  variant={
                    chartAktiv.size > 0 &&
                    [...chartAktiv].every((id) => bewertungZeilen.some((z) => z.id === id))
                      ? 'bewertung'
                      : 'standard'
                  }
                  perioden={frequenz === 'jahr' ? bewertungPerioden : periodenBereinigt}
                  zeilen={[
                    ...zeilenBereinigt.filter((z) => !bewertungZeilen.some((b) => b.id === z.id)),
                    ...bewertungZeilen,
                  ]}
                  aktivIds={chartAktiv}
                  labelsAnzeigen={chartLabels}
                  onClear={() => setChartAktiv(new Set())}
                  onToggleSerie={toggleChartZeile}
                  onToggleLabels={() => setChartLabels((v) => !v)}
                  serieKlickModus="entfernen"
                  leerHinweis="Klicke eine Zeile in der Tabelle, um sie hier im Chart zu sehen. Nochmal klicken entfernt sie. Mehrere Zeilen = Vergleich."
                  analyseSchluessel={chartAnalyseSchluessel(daten.ticker, 'eigen')}
                  analyseTitel={`${daten.ticker} · Eigene Auswahl`}
                  info={{
                    ...QUALITAET_CHART_INFO.eigen,
                    urteil: bewerteChartInfoFuerAktie(
                      'eigen',
                      [
                        ...zeilenBereinigt.filter((z) => !bewertungZeilen.some((b) => b.id === z.id)),
                        ...bewertungZeilen,
                      ].filter((z) => chartAktiv.has(z.id)),
                      frequenz === 'jahr' ? bewertungPerioden : periodenBereinigt,
                    ),
                  }}
                />
              </div>
              ) : null}
              <div id="fundamental-metrik-tabelle" className="border-t border-[var(--app-border)]">
                <PaFundamentalMetrikTabelle
                  gruppen={kennzahlenGruppen}
                  perioden={frequenz === 'jahr' ? bewertungPerioden : periodenBereinigt}
                  aktivIds={chartAktiv}
                  onToggleZeile={toggleChartZeile}
                  labelModus={frequenz === 'jahr' ? 'jahr' : 'datum'}
                  yoyVergleich={frequenz === 'quartal' ? 'vorjahr' : 'vorperiode'}
                  eingebettet
                />
              </div>
            </div>
          ) : null}

          <p className="text-[10px] text-[var(--app-text-muted)]">
            {fundamentalQuellenZeile({
              guvQuelle: daten.guvQuelle,
              schaetzungQuelle: daten.schaetzungQuelle,
              fallbackPaketQuelle: daten.quelle,
            }) ??
              (daten.quelle === 'yahoo'
                ? 'GuV: Yahoo'
                : daten.quelle === 'marketscreener'
                  ? 'GuV: MarketScreener'
                  : daten.quelle === 'sec'
                    ? 'GuV: SEC EDGAR'
                    : 'GuV: SEC EDGAR')}{' '}
            · {daten.frequenz === 'quartal' ? 'Quartalsdaten' : 'Jahresdaten'} · Stand{' '}
            {new Date(daten.geladenAm).toLocaleString('de-DE')}
          </p>
        </>
      ) : null}
    </div>
  )
}
