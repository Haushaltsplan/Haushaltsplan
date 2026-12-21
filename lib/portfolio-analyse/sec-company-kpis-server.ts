/**
 * Haupt-Orchestrator für US-SEC Unternehmens-KPIs (10-K / 10-Q, 10+ Jahre & 40 Quartale).
 *
 * Ablauf:
 *  1. US-SEC-Filer-Prüfung (nur 10-K/10-Q-Emittenten, inkl. Archiv-Submissions-JSONs)
 *  2. Persistenter Cache-Check (+ inkrementeller Update-Pfad für neue Filings!)
 *  3. Hartes Depot/Watchlist-Gate (Kostenkontrolle; Bypass nur explizit für CLI-Tests)
 *  4. Smart-Strided Filing-Auswahl: bis 5× 10-K (10–12 J.) + bis 16× 10-Q (~30 Einzel-Q + Q4 ≈ 40 Q)
 *  5. Ebene A (0 €): Deterministische Segment-Profitabilität (Umsatz, OI, Marge %)
 *  6. Ebene B (Hybrid): HTML-Tabellenfilter → FreeKey → automatischer BilledKey Cooldown-Router
 *     → Deterministische Null-Halluzinations-Verifikation + Q4-Ableitung + YoY
 *  7. Persistiert Ergebnis in Supabase + lokalem Datei-Cache.
 */

import 'server-only'

import {
  SEC_COMPANY_KPIS_CACHE_VERSION,
  ladeSecCompanyKpisAusCache,
  speichereSecCompanyKpisInCache,
} from '@/lib/portfolio-analyse/sec-company-kpis-cloud-server'
import {
  baueQuellZahlenIndex,
  extrahiereKpiKandidatenAusSecHtml,
} from '@/lib/portfolio-analyse/sec-company-kpis-html-extraktor'
import { runKpiGeminiJsonCall } from '@/lib/portfolio-analyse/sec-company-kpis-ki-router-server'
import {
  baueSegmentProfitabilitaetAusFilings,
  erkenneFyEndMonth,
  type SecFilingHtmlEintrag,
} from '@/lib/portfolio-analyse/sec-company-kpis-segment-server'
import type {
  SecCompanyKpiSerie,
  SecCompanyKpisPaket,
  SecKpiEinheit,
  SecKpiKategorie,
  SecSegmentProfitabilitaetPeriode,
} from '@/lib/portfolio-analyse/sec-company-kpis-types'
import {
  ladeUsSecFilerInfo,
  loeseUsTickerAusAnfrage,
  pruefeDepotWatchlistZugehoerigkeit,
  type SecUsFilingMeta,
} from '@/lib/portfolio-analyse/sec-company-kpis-universum-server'
import {
  verifiziereUndBereinigeKpiSerien,
  type RohKpiSerieInput,
} from '@/lib/portfolio-analyse/sec-company-kpis-verifikation'
import { dokumentUrl, secFetch } from '@/lib/portfolio-analyse/sec-edgar-common-server'

const KPI_KATEGORIEN: SecKpiKategorie[] = [
  'segment_umsatz',
  'segment_ergebnis',
  'segment_marge',
  'volumen_aktivitaet',
  'preis_yield',
  'wachstum_retention',
  'kunden_netzwerk',
  'profitabilitaet',
]

const KPI_EINHEITEN: SecKpiEinheit[] = [
  'usd_mio',
  'usd_mrd',
  'prozent',
  'usd_je_einheit',
  'anzahl',
  'volumen',
  'ratio',
]

const KPI_ANNUAL_JSON_SCHEMA = {
  type: 'object',
  properties: {
    kpis: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          beschreibung: { type: 'string' },
          kategorie: { type: 'string', enum: KPI_KATEGORIEN },
          einheit: { type: 'string', enum: KPI_EINHEITEN },
          einheitLabel: { type: 'string' },
          additiv: { type: 'boolean' },
          segment: { type: 'string' },
          punkte: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                endDate: { type: 'string' },
                wert: { type: 'number' },
                quelleFiling: { type: 'string' },
                quellZitat: { type: 'string' },
              },
              required: ['endDate', 'wert', 'quelleFiling', 'quellZitat'],
            },
          },
        },
        required: [
          'id',
          'name',
          'beschreibung',
          'kategorie',
          'einheit',
          'einheitLabel',
          'additiv',
          'punkte',
        ],
      },
    },
  },
  required: ['kpis'],
} as const

type KiRawKpiResponse = {
  kpis?: Array<{
    id?: string
    name?: string
    beschreibung?: string
    kategorie?: string
    einheit?: string
    einheitLabel?: string
    additiv?: boolean
    segment?: string | null
    punkte?: Array<{
      endDate?: string
      wert?: number
      quelleFiling?: string
      quellZitat?: string
    }>
  }>
}

function parseJsonObject(raw: string): KiRawKpiResponse | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  try {
    return JSON.parse(cleaned) as KiRawKpiResponse
  } catch {
    const start = cleaned.indexOf('{')
    const end = cleaned.lastIndexOf('}')
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as KiRawKpiResponse
      } catch {
        return null
      }
    }
    return null
  }
}

async function ladeFilingHtml(cik: number, meta: SecUsFilingMeta): Promise<string> {
  const url = dokumentUrl(cik, meta.accession, meta.primaryDocument)
  const res = await secFetch(url).catch(() => null)
  if (!res?.ok) return ''
  return res.text().catch(() => '')
}

/**
 * Smart-Strided Filing-Auswahl für volle 10+ Jahre (10-K) & 40 Quartale (10-Q):
 * - Jeder 10-K deckt 3 Jahre ab → max. 5× 10-K für ≥ 10 Jahre.
 * - Jeder 10-Q deckt aktuelles + Vorjahresquartal ab → max. 16× 10-Q für ≥ 30 Einzelquartale
 *   (+ bis zu 10 abgeleitete Q4 ≈ 40 Quartale!).
 */
export function waehleRelevanteFilings(
  filings10k: SecUsFilingMeta[],
  filings10q: SecUsFilingMeta[],
): SecUsFilingMeta[] {
  const chosen: SecUsFilingMeta[] = []
  const byNewest = (a: SecUsFilingMeta, b: SecUsFilingMeta) =>
    (b.reportDate ?? b.filingDate ?? '').localeCompare(a.reportDate ?? a.filingDate ?? '')

  // 10-K: Ziel ≥ 10 Jahre (max. 5 Filings)
  const kSorted = [...filings10k].sort(byNewest)
  const abgedeckteJahre = new Set<number>()
  let kCount = 0
  for (const f of kSorted) {
    if (kCount >= 5 || abgedeckteJahre.size >= 12) break
    const y = parseInt((f.reportDate ?? f.filingDate ?? '').slice(0, 4), 10)
    if (!Number.isFinite(y) || y < 2000) continue
    if (abgedeckteJahre.has(y)) continue
    chosen.push(f)
    kCount++
    abgedeckteJahre.add(y)
    abgedeckteJahre.add(y - 1)
    abgedeckteJahre.add(y - 2)
  }

  // 10-Q: Ziel ≥ 30 Q1–Q3 Einzelquartale (+ bis 10× Q4 ≈ 40 Quartale, max. 16 Filings)
  const qSorted = [...filings10q].sort(byNewest)
  const abgedeckteQuartale = new Set<string>()
  let qCount = 0
  for (const f of qSorted) {
    if (qCount >= 16 || abgedeckteQuartale.size >= 30) break
    const iso = f.reportDate ?? f.filingDate ?? ''
    const y = parseInt(iso.slice(0, 4), 10)
    const m = parseInt(iso.slice(5, 7), 10)
    if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) continue
    const calQ = Math.ceil(m / 3)
    const keyCur = `${y}-Q${calQ}`
    if (abgedeckteQuartale.has(keyCur)) continue
    chosen.push(f)
    qCount++
    abgedeckteQuartale.add(keyCur)
    abgedeckteQuartale.add(`${y - 1}-Q${calQ}`)
  }

  return chosen
}

function filingLabel(m: SecUsFilingMeta): string {
  const jahr = (m.reportDate ?? m.filingDate ?? '').slice(0, 4)
  if (m.formular === '10-K') return `10-K ${jahr || 'FY'}`
  const monat = parseInt((m.reportDate ?? '').slice(5, 7) || '0', 10)
  const q = monat >= 1 && monat <= 12 ? `Q${Math.ceil(monat / 3)}` : 'Q'
  return `10-Q ${q} ${jahr}`.trim()
}

function mergeSegmentPerioden(
  alt: SecSegmentProfitabilitaetPeriode[],
  neu: SecSegmentProfitabilitaetPeriode[],
): SecSegmentProfitabilitaetPeriode[] {
  const map = new Map<string, SecSegmentProfitabilitaetPeriode>()
  for (const p of alt) map.set(p.periodenKey, p)
  for (const p of neu) map.set(p.periodenKey, p)
  return [...map.values()].sort((a, b) => a.periodenKey.localeCompare(b.periodenKey))
}

function kpiSerienZuRohInput(serien: SecCompanyKpiSerie[]): RohKpiSerieInput[] {
  const out: RohKpiSerieInput[] = []
  for (const s of serien) {
    const punkte: RohKpiSerieInput['punkte'] = []
    for (const p of s.jahre) {
      punkte.push({
        endDate: p.endDate,
        wert: p.wert,
        quelleFiling: p.quelleFiling,
        quellZitat: p.quellZitat,
        modus: 'jahr',
      })
    }
    for (const p of s.quartale) {
      if (p.abgeleitet) continue
      punkte.push({
        endDate: p.endDate,
        wert: p.wert,
        quelleFiling: p.quelleFiling,
        quellZitat: p.quellZitat,
        modus: 'quartal',
      })
    }
    if (punkte.length > 0) {
      out.push({
        id: s.id,
        name: s.name,
        beschreibung: s.beschreibung,
        kategorie: s.kategorie,
        einheit: s.einheit,
        einheitLabel: s.einheitLabel,
        additiv: s.additiv,
        segment: s.segment,
        punkte,
      })
    }
  }
  return out
}

function abrechnungAusCounts(
  freeCount: number,
  paidCount: number,
): 'free' | 'paid' | 'mixed' | 'none' {
  if (freeCount > 0 && paidCount > 0) return 'mixed'
  if (freeCount > 0) return 'free'
  if (paidCount > 0) return 'paid'
  return 'none'
}

function normalisiereKategorie(raw: string | undefined): SecKpiKategorie {
  return KPI_KATEGORIEN.includes(raw as SecKpiKategorie)
    ? (raw as SecKpiKategorie)
    : 'volumen_aktivitaet'
}

function normalisiereEinheit(raw: string | undefined): SecKpiEinheit {
  return KPI_EINHEITEN.includes(raw as SecKpiEinheit) ? (raw as SecKpiEinheit) : 'usd_mio'
}

function kiAntwortZuRohSerien(
  resp: KiRawKpiResponse | null,
  modus: 'jahr' | 'quartal',
): RohKpiSerieInput[] {
  const out: RohKpiSerieInput[] = []
  for (const k of resp?.kpis ?? []) {
    if (!k?.name?.trim() || !Array.isArray(k.punkte) || k.punkte.length === 0) continue
    const punkte: RohKpiSerieInput['punkte'] = []
    for (const p of k.punkte) {
      if (!p?.endDate || typeof p.wert !== 'number' || !Number.isFinite(p.wert)) continue
      if (!/^\d{4}-\d{2}-\d{2}$/.test(p.endDate.trim())) continue
      punkte.push({
        endDate: p.endDate.trim(),
        wert: p.wert,
        quelleFiling: p.quelleFiling?.trim() || (modus === 'jahr' ? '10-K' : '10-Q'),
        quellZitat: p.quellZitat?.trim() || null,
        modus,
      })
    }
    if (punkte.length === 0) continue
    out.push({
      id: k.id?.trim() || k.name.trim(),
      name: k.name.trim(),
      beschreibung: k.beschreibung?.trim() || '',
      kategorie: normalisiereKategorie(k.kategorie),
      einheit: normalisiereEinheit(k.einheit),
      einheitLabel: k.einheitLabel?.trim() || normalisiereEinheit(k.einheit),
      additiv: Boolean(k.additiv),
      segment: k.segment?.trim() || null,
      punkte,
    })
  }
  return out
}

function leerPaket(opts: {
  ticker: string
  isin?: string | null
  cik?: number
  firmenname?: string | null
  status: SecCompanyKpisPaket['status']
  hinweis: string
}): SecCompanyKpisPaket {
  return {
    ok: false,
    ticker: opts.ticker,
    isin: opts.isin ?? null,
    cik: opts.cik ?? 0,
    firmenname: opts.firmenname ?? opts.ticker,
    waehrung: 'USD',
    geschaeftsjahrEndeMonat: 12,
    segmenteJahr: [],
    segmenteQuartal: [],
    kpis: [],
    verarbeiteteAccessions: [],
    anzahl10k: 0,
    anzahl10q: 0,
    verifiziertAnteilPct: null,
    kiModell: null,
    kiAbrechnung: 'none',
    kiCallsFree: 0,
    kiCallsPaid: 0,
    geschaetzteKostenUsd: 0,
    ausCache: false,
    geladenAm: new Date().toISOString(),
    cacheVersion: SEC_COMPANY_KPIS_CACHE_VERSION,
    status: opts.status,
    hinweis: opts.hinweis,
  }
}

export async function ladeSecCompanyKpis(opts: {
  ticker?: string | null
  isin?: string | null
  symbolYahoo?: string | null
  firmenname?: string | null
  forceRefresh?: boolean
  allowBypassForTest?: boolean
  allowPaidFallback?: boolean
}): Promise<SecCompanyKpisPaket> {
  const ticker = loeseUsTickerAusAnfrage(opts)
  if (!ticker) {
    return leerPaket({
      ticker: '',
      isin: opts.isin,
      firmenname: opts.firmenname,
      status: 'kein_us_sec_filer',
      hinweis: 'Kein gültiger US-Ticker vorhanden.',
    })
  }

  // 1) US-SEC-Filer prüfen (reine 20-F-Foreign-Filer werden ausgeschlossen)
  const filer = await ladeUsSecFilerInfo(ticker)
  if (!filer) {
    return leerPaket({
      ticker,
      isin: opts.isin,
      firmenname: opts.firmenname,
      status: 'kein_us_sec_filer',
      hinweis: 'Unternehmens-KPIs sind nur für US-Aktien mit SEC 10-K/10-Q-Filings verfügbar.',
    })
  }

  const relevanteFilings = waehleRelevanteFilings(filer.filings10k, filer.filings10q)
  const neueste10kAcc = filer.filings10k[0]?.accession ?? ''
  const neueste10qAcc = filer.filings10q[0]?.accession ?? ''

  // 2) Persistenter Cache-Check (+ inkrementeller Update-Pfad für neue Filings!)
  let cachedPaket: SecCompanyKpisPaket | null = null
  if (!opts.forceRefresh) {
    const cached = await ladeSecCompanyKpisAusCache(ticker)
    if (cached && cached.ok && cached.cacheVersion === SEC_COMPANY_KPIS_CACHE_VERSION) {
      if (
        (!neueste10kAcc || cached.verarbeiteteAccessions.includes(neueste10kAcc)) &&
        (!neueste10qAcc || cached.verarbeiteteAccessions.includes(neueste10qAcc))
      ) {
        return { ...cached, ausCache: true }
      }
      cachedPaket = cached
    }
  }

  // 3) Hartes Depot-/Watchlist-Gate (Kostenkontrolle)
  const gate = await pruefeDepotWatchlistZugehoerigkeit({
    ticker,
    isin: opts.isin,
    symbolYahoo: opts.symbolYahoo,
    allowBypassForTest: opts.allowBypassForTest,
  })
  if (!gate.erlaubt) {
    return leerPaket({
      ticker,
      isin: opts.isin,
      cik: filer.cik,
      firmenname: opts.firmenname,
      status: 'nicht_im_universum',
      hinweis:
        'Zur Kostenkontrolle werden Unternehmens-KPIs nur für US-Aktien im Depot oder auf der Watchlist extrahiert.',
    })
  }

  // Inkrementeller Modus: nur neue Filings nachladen, wenn bereits ein gültiger v2-Cache existiert
  const bereitsVerarbeitet = new Set(cachedPaket?.verarbeiteteAccessions ?? [])
  const zielFilings = cachedPaket
    ? relevanteFilings.filter((m) => !bereitsVerarbeitet.has(m.accession)).slice(0, 4)
    : relevanteFilings

  // 4) SEC HTMLs laden (Fair-Access-Drosselung durch secFetch)
  const geladeneFilings: SecFilingHtmlEintrag[] = []
  for (const meta of zielFilings) {
    const html = await ladeFilingHtml(filer.cik, meta)
    if (html.length > 2_000) {
      geladeneFilings.push({
        formular: meta.formular,
        accession: meta.accession,
        reportDate: meta.reportDate,
        filingDate: meta.filingDate,
        label: filingLabel(meta),
        html,
      })
    }
  }

  if (geladeneFilings.length === 0) {
    if (cachedPaket) return { ...cachedPaket, ausCache: true }
    return leerPaket({
      ticker,
      isin: opts.isin,
      cik: filer.cik,
      firmenname: opts.firmenname,
      status: 'fehler',
      hinweis: 'SEC-Filings konnten aktuell nicht geladen werden.',
    })
  }

  const fyEndMonth =
    cachedPaket?.geschaeftsjahrEndeMonat ??
    erkenneFyEndMonth(
      geladeneFilings.filter((f) => f.formular === '10-K').map((f) => f.reportDate),
    )

  // 5) Ebene A (100 % deterministisch, 0 €): Segment-Umsatz, Operating Income & Marge %
  const ebeneANeu = baueSegmentProfitabilitaetAusFilings(geladeneFilings, fyEndMonth)
  const segmenteJahr = cachedPaket
    ? mergeSegmentPerioden(cachedPaket.segmenteJahr, ebeneANeu.segmenteJahr)
    : ebeneANeu.segmenteJahr
  const segmenteQuartal = cachedPaket
    ? mergeSegmentPerioden(cachedPaket.segmenteQuartal, ebeneANeu.segmenteQuartal)
    : ebeneANeu.segmenteQuartal

  // 6) Ebene B: HTML-Tabellenfilter (deterministisch, 0 €)
  const annualExtrakte: { filing: SecFilingHtmlEintrag; text: string }[] = []
  const quarterlyExtrakte: { filing: SecFilingHtmlEintrag; text: string }[] = []
  const combinedIndex = new Set<string>()
  const pruefTexte: string[] = []

  // Bei inkrementellem Update: bereits verifizierte Alt-Werte in den Zahlenindex aufnehmen
  if (cachedPaket) {
    for (const k of cachedPaket.kpis) {
      for (const p of [...k.jahre, ...k.quartale]) {
        const abs = Math.abs(p.wert)
        combinedIndex.add(String(abs))
        combinedIndex.add(abs.toFixed(0))
        combinedIndex.add(abs.toFixed(1))
        combinedIndex.add(abs.toFixed(2))
        if (p.quellZitat) {
          for (const t of baueQuellZahlenIndex(p.quellZitat)) combinedIndex.add(t)
        }
      }
    }
  }

  for (const f of geladeneFilings) {
    const ext = extrahiereKpiKandidatenAusSecHtml(f.html, {
      formular: f.formular,
      reportDate: f.reportDate,
      filingLabel: f.label,
    })
    if (!ext.tabellenText) continue
    pruefTexte.push(ext.pruefText)
    for (const tok of ext.quellZahlenIndex) combinedIndex.add(tok)
    if (f.formular === '10-K') annualExtrakte.push({ filing: f, text: ext.tabellenText })
    else quarterlyExtrakte.push({ filing: f, text: ext.tabellenText })
  }

  if (combinedIndex.size === 0 && pruefTexte.length > 0) {
    for (const t of baueQuellZahlenIndex(pruefTexte.join('\n'))) combinedIndex.add(t)
  }

  const allowPaidFallback = opts.allowPaidFallback !== false
  const systemPrompt = `Du bist ein präziser Finanzdaten-Extraktor für SEC-Filings (10-K / 10-Q).
Extrahiere NUR Zahlen, die WÖRTLICH in den übergebenen Tabellen oder Sätzen stehen.
NIEMALS rechnen, schätzen, runden oder erfinden!
Wenn eine Tabelle "(in millions)" oder "(in thousands)" angibt, gib die Zahl exakt in der angegebenen Einheit an und benenne \`einheit\` und \`einheitLabel\` korrekt.
Verwende für \`endDate\` immer das exakte Periodenende im Format YYYY-MM-DD (z. B. 2025-12-31).
Gib für jeden Datenpunkt in \`quellZitat\` das exakte kurze Zellen-/Zeilenstück mit der Zahl an.`

  const rohSerien: RohKpiSerieInput[] = cachedPaket
    ? kpiSerienZuRohInput(cachedPaket.kpis)
    : []

  let genutztesModell: string | null = cachedPaket?.kiModell ?? null
  let kiFehler: string | null = null
  let kiCallsFree = cachedPaket?.kiCallsFree ?? 0
  let kiCallsPaid = cachedPaket?.kiCallsPaid ?? 0
  let geschaetzteKostenUsd = cachedPaket?.geschaetzteKostenUsd ?? 0

  const trackAndParse = async (userPrompt: string): Promise<KiRawKpiResponse | null> => {
    const res = await runKpiGeminiJsonCall({
      system: systemPrompt,
      user: userPrompt,
      schema: KPI_ANNUAL_JSON_SCHEMA as unknown as Record<string, unknown>,
      allowPaidFallback,
      maxOutputTokens: 8192,
    })
    if (res.abrechnung === 'free') kiCallsFree++
    else if (res.abrechnung === 'paid') {
      kiCallsPaid++
      geschaetzteKostenUsd += res.kostenUsd
    }
    if (!genutztesModell && res.model) genutztesModell = res.model
    if (!res.ok) {
      if (!kiFehler) kiFehler = res.fehler
      return null
    }
    const parsed = res.reply ? parseJsonObject(res.reply) : null
    if (!parsed && !kiFehler) kiFehler = 'Antwort war kein gültiges JSON.'
    return parsed
  }

  annualExtrakte.sort((a, b) =>
    (b.filing.reportDate ?? b.filing.filingDate ?? '').localeCompare(
      a.filing.reportDate ?? a.filing.filingDate ?? '',
    ),
  )
  quarterlyExtrakte.sort((a, b) =>
    (b.filing.reportDate ?? b.filing.filingDate ?? '').localeCompare(
      a.filing.reportDate ?? a.filing.filingDate ?? '',
    ),
  )

  type KanonItem = {
    id?: string
    name?: string
    einheit?: string
    einheitLabel?: string
    additiv?: boolean
    kategorie?: string
  }
  let kanonKpis: KanonItem[] = cachedPaket
    ? cachedPaket.kpis.map((k) => ({
        id: k.id,
        name: k.name,
        einheit: k.einheit,
        einheitLabel: k.einheitLabel,
        additiv: k.additiv,
        kategorie: k.kategorie,
      }))
    : []

  const erste10kIstNeuKanon = kanonKpis.length === 0 && Boolean(annualExtrakte[0])
  if (erste10kIstNeuKanon) {
    const f0 = annualExtrakte[0]!
    const annualUser = `Unternehmen: ${filer.firmenname} (${ticker}) | Geschäftsjahres-Endmonat: ${fyEndMonth}

Extrahiere die 8 bis 14 wichtigsten UNTERNEHMENSSPEZIFISCHEN operativen & Segment-KPIs für alle verfügbaren Geschäftsjahre in diesem 10-K.
STRIKTES VERBOT: Keine allgemeinen Konzern-GuV-Summen wie "Consolidated Net Revenue", "Operating Income", "Net Income", "Diluted EPS" — die haben wir bereits!
Priorisiere stattdessen echte operative Geschäftstreiber & Segment-Aufschlüsselungen, z. B.:
- Payments: Gross Dollar Volume (GDV), Purchase Volume, Switched Transactions, Cross-border Volume Growth %, Cards Issued, Rebates & Incentives, Segment-Umsätze (Payment Network vs. Value-Added Services)
- Big Tech: Google Search & Other, YouTube Ads, Google Network, Subscriptions/Platforms/Devices, Google Cloud Revenue & OI, Other Bets Revenue & OI, Traffic Acquisition Costs (TAC)
- Energy/Land/Royalties: Oil & Gas Royalty Production (MBoe / Boe/d), Realized Price ($/Boe), Water Sales Volumes (MBbls), Produced Water Royalties Volumes (MBbls), Segment-Umsätze & OI
- Data/Ratings/Indices: Subscription Revenue, Transaction Revenue, Asset-linked Fees, Total Billed Issuance, AUM, Segment-Umsätze, Segment-Gewinne & Margen
- Services/Retail: Segment-Umsätze, Segment-Gross Margins %, Organic Growth %, Same-Store Sales %

Jede KPI braucht:
- id (snake_case, englisch, stabil)
- name (präzise, branchenüblich)
- beschreibung (1 knapper deutscher Satz)
- kategorie: segment_umsatz | segment_ergebnis | segment_marge | volumen_aktivitaet | preis_yield | wachstum_retention | kunden_netzwerk | profitabilitaet
- einheit: usd_mio | usd_mrd | prozent | usd_je_einheit | anzahl | volumen | ratio
- einheitLabel (z. B. "Mio. USD", "Mrd. USD", "%", "MBoe", "$/Boe", "Mio. Transaktionen")
- additiv: true nur wenn 4 Quartale exakt das Geschäftsjahr ergeben (Umsatz, Volumen, Transaktionen, OI); false bei Margen %, Preisen, Ratios, Beständen, Wachstumsraten!

10-K QUELLDATEN (${f0.filing.label}, Ende ${f0.filing.reportDate ?? ''}):
${f0.text.slice(0, 30_000)}`

    const parsed1 = await trackAndParse(annualUser)
    if (parsed1?.kpis?.length) {
      kanonKpis = parsed1.kpis.filter((k) => Boolean(k?.id && k?.name))
      rohSerien.push(...kiAntwortZuRohSerien(parsed1, 'jahr'))
    }
  }

  const kanonListeText = kanonKpis
    .map(
      (k) =>
        `- id="${k.id}" | name="${k.name}" | einheit="${k.einheit}" (${k.einheitLabel ?? ''}) | additiv=${Boolean(k.additiv)} | kategorie="${k.kategorie}"`,
    )
    .join('\n')

  // Alle übrigen 10-Ks (Jahre 4–12, Concurrency 2)
  const rest10ks = erste10kIstNeuKanon ? annualExtrakte.slice(1) : annualExtrakte
  const verarbeiteWeitere10k = async (fx: { filing: SecFilingHtmlEintrag; text: string }) => {
    const olderAnnualUser = `Unternehmen: ${filer.firmenname} (${ticker}) | Geschäftsjahres-Endmonat: ${fyEndMonth}

Extrahiere für dieses 10-K die Jahreswerte exakt passend zu diesen kanonischen KPIs (exakt gleiche id, name, einheit, einheitLabel, additiv, kategorie beibehalten!):
${kanonListeText}

10-K QUELLDATEN (${fx.filing.label}, Ende ${fx.filing.reportDate ?? ''}):
${fx.text.slice(0, 30_000)}`
    const parsed = await trackAndParse(olderAnnualUser)
    if (parsed?.kpis?.length) {
      rohSerien.push(...kiAntwortZuRohSerien(parsed, 'jahr'))
    }
  }

  if (kanonListeText && rest10ks.length > 0) {
    for (let i = 0; i < rest10ks.length; i += 2) {
      await Promise.all(rest10ks.slice(i, i + 2).map((fx) => verarbeiteWeitere10k(fx)))
    }
  }

  // Alle ausgewählten 10-Qs (bis 16 Stück → ~30 Einzelquartale + abgeleitete Q4 ≈ 40 Quartale, Concurrency 3)
  const verarbeiteEin10q = async (fq: { filing: SecFilingHtmlEintrag; text: string }) => {
    const qUser = `Unternehmen: ${filer.firmenname} (${ticker}) | Filing: ${fq.filing.label} (Quartalsende: ${fq.filing.reportDate ?? ''})

WICHTIGSTE REGEL (STRIKT):
Extrahiere AUSSCHLIESSLICH Einzelquartalswerte ("Three Months Ended") — sowohl das aktuelle Quartal (${fq.filing.reportDate ?? ''}) als auch das Vorjahresquartal in derselben Tabelle!
NIEMALS "Six Months Ended", "Nine Months Ended" oder YTD-Summen verwenden!

${
  kanonListeText
    ? `Ordne die Quartalswerte exakt diesen kanonischen KPIs zu (gleiche id, name, einheit, einheitLabel, additiv, kategorie beibehalten). Maximal 2 rein quartalsweise genannte Zusatz-KPIs erlaubt:\n${kanonListeText}`
    : 'Extrahiere die 6 bis 12 wichtigsten operativen & Segment-KPIs für alle Einzelquartale ("Three Months Ended").'
}

10-Q QUELLDATEN (${fq.filing.label}):
${fq.text.slice(0, 28_000)}`

    const parsedQ = await trackAndParse(qUser)
    if (parsedQ?.kpis?.length) {
      rohSerien.push(...kiAntwortZuRohSerien(parsedQ, 'quartal'))
    }
  }

  for (let i = 0; i < quarterlyExtrakte.length; i += 3) {
    await Promise.all(quarterlyExtrakte.slice(i, i + 3).map((fq) => verarbeiteEin10q(fq)))
  }

  // 7) Deterministische Verifikation + Merge + Q4-Ableitung + YoY
  const { serien: kpis, statistik } = verifiziereUndBereinigeKpiSerien(rohSerien, {
    quellZahlenIndex: combinedIndex,
    fyEndMonth,
  })

  const alleAccessions = [
    ...new Set([
      ...(cachedPaket?.verarbeiteteAccessions ?? []),
      ...geladeneFilings.map((f) => f.accession),
    ]),
  ]
  const anzahl10k =
    (cachedPaket?.anzahl10k ?? 0) +
    geladeneFilings.filter((f) => f.formular === '10-K' && !bereitsVerarbeitet.has(f.accession)).length
  const anzahl10q =
    (cachedPaket?.anzahl10q ?? 0) +
    geladeneFilings.filter((f) => f.formular === '10-Q' && !bereitsVerarbeitet.has(f.accession)).length

  const hatDaten =
    segmenteJahr.length > 0 || segmenteQuartal.length > 0 || kpis.length > 0
  const gerundetKosten = Math.round(geschaetzteKostenUsd * 10_000) / 10_000

  const paket: SecCompanyKpisPaket = {
    ok: hatDaten,
    ticker,
    isin: opts.isin ?? null,
    cik: filer.cik,
    firmenname: filer.firmenname,
    waehrung: 'USD',
    geschaeftsjahrEndeMonat: fyEndMonth,
    segmenteJahr,
    segmenteQuartal,
    kpis,
    verarbeiteteAccessions: alleAccessions,
    anzahl10k,
    anzahl10q,
    verifiziertAnteilPct: statistik.verifiziertAnteilPct,
    kiModell: genutztesModell,
    kiAbrechnung: abrechnungAusCounts(kiCallsFree, kiCallsPaid),
    kiCallsFree,
    kiCallsPaid,
    geschaetzteKostenUsd: gerundetKosten,
    ausCache: false,
    geladenAm: new Date().toISOString(),
    cacheVersion: SEC_COMPANY_KPIS_CACHE_VERSION,
    status: hatDaten
      ? 'ok'
      : kiFehler && /api-key|konfiguriert/i.test(kiFehler)
        ? 'ki_nicht_konfiguriert'
        : 'keine_kpis_gefunden',
    hinweis: hatDaten
      ? statistik.verifiziertAnteilPct != null
        ? `${statistik.verifiziert}/${statistik.gesamtRoh} KPI-Werte wörtlich gegen SEC-Filings verifiziert (${statistik.abgeleitetQ4}× Q4 abgeleitet).`
        : 'Segment-Finanzen direkt aus SEC iXBRL geladen.'
      : kiFehler ?? 'Keine verifizierbaren KPIs in den geladenen SEC-Filings gefunden.',
  }

  if (paket.ok) {
    await speichereSecCompanyKpisInCache(paket)
  }

  return paket
}
