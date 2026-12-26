/**
 * Haupt-Orchestrator für Fiscal.ai-Grade US-SEC Unternehmens-KPIs (10+ Jahre, 40 Quartale & TTM).
 *
 * Ablauf:
 *  1. US-SEC-Filer-Prüfung (nur 10-K/10-Q-Emittenten, inkl. Archiv-Submissions-JSONs)
 *  2. Persistenter Cache-Check (+ inkrementeller Update-Pfad für neue Filings!)
 *  3. Hartes Depot/Watchlist-Gate (Kostenkontrolle; Bypass nur explizit für CLI-Tests)
 *  4. Lückenlose Filing-Auswahl: ALLE 10-Ks der letzten 10 Jahre (max. 10) + 2-Wellen-10-Q (bis 30)
 *  5. Ebene A (0 €): Deterministische Segment-Profitabilität (Umsatz, OI, Marge %)
 *  6. Konzern-Finanzen & Konzern-Margen (0 €): SEC XBRL (Brutto, EBIT, EBITDA, Netto, FCF — 12J/40Q/TTM)
 *  7. Ebene B (Hybrid): HTML-Tabellenfilter → FreeKey/BilledKey Cooldown-Router
 *     (Call 1 mit `preferSmartModel: true`, Wave 1 + Wave 2 Lückenfüller) →
 *     Deterministische Null-Halluzinations-Verifikation + 1.000×-Normalisierung + Q4-Ableitung
 *  8. Vereinigung aller 5 Fiscal.ai-Sektionen inkl. Segment-Margen-Synthese, TTM & 3/5/10J-CAGR.
 */

import 'server-only'

import {
  SEC_COMPANY_KPIS_CACHE_VERSION,
  ladeSecCompanyKpisAusCache,
  speichereSecCompanyKpisInCache,
} from '@/lib/portfolio-analyse/sec-company-kpis-cloud-server'
import {
  baueKonzernFinanzenUndMargenKpis,
  vereineSegmenteUndOperativeKpis,
} from '@/lib/portfolio-analyse/sec-company-kpis-enrichment-server'
import {
  baueQuellZahlenIndex,
  extrahiereKpiKandidatenAusSecHtml,
} from '@/lib/portfolio-analyse/sec-company-kpis-html-extraktor'
import { pruefeSecKpiAnomalienMitAgent } from '@/lib/portfolio-analyse/sec-company-kpis-anomalie-agent-server'
import { runKpiGeminiJsonCall } from '@/lib/portfolio-analyse/sec-company-kpis-ki-router-server'
import {
  baueSegmentProfitabilitaetAusFilings,
  erkenneFyEndMonth,
  periodenSchluesselFuerDatum,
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
  'konzern_finanzen',
  'konzern_marge',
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
 * Lückenlose Filing-Auswahl (10× 10-K + Welle 1 / Welle 2 10-Q bis 30 Filings):
 * - ALLE 10-Ks der letzten 10 Jahre (kein Überspringen — schließt 1- und 2-Jahres-MD&A-Lücken restlos!).
 * - Welle 1 10-Qs: smart-strided (bis 16 Filings, deckt theoretisch 30 Einzelquartale ab).
 * - Reserve 10-Qs (Welle 2): übrige 10-Qs (bis 14 Filings) zum gezielten Lückenfüllen.
 */
export function waehleRelevanteFilingsAufgeteilt(
  filings10k: SecUsFilingMeta[],
  filings10q: SecUsFilingMeta[],
): {
  filings10k: SecUsFilingMeta[]
  wave1Qs: SecUsFilingMeta[]
  wave2Qs: SecUsFilingMeta[]
} {
  const byNewest = (a: SecUsFilingMeta, b: SecUsFilingMeta) =>
    (b.reportDate ?? b.filingDate ?? '').localeCompare(a.reportDate ?? a.filingDate ?? '')

  // ALLE 10-Ks der letzten 10 Jahre (max. 10)
  const chosen10k = [...filings10k].sort(byNewest).slice(0, 10)

  // 10-Qs der letzten 10 Jahre (max. 30 = 10 × Q1–Q3)
  const allQs = [...filings10q].sort(byNewest).slice(0, 30)
  const wave1Qs: SecUsFilingMeta[] = []
  const wave2Qs: SecUsFilingMeta[] = []
  const abgedeckteQuartale = new Set<string>()

  for (const f of allQs) {
    const iso = f.reportDate ?? f.filingDate ?? ''
    const y = parseInt(iso.slice(0, 4), 10)
    const m = parseInt(iso.slice(5, 7), 10)
    if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) continue
    const calQ = Math.ceil(m / 3)
    const keyCur = `${y}-Q${calQ}`
    if (wave1Qs.length < 16 && !abgedeckteQuartale.has(keyCur)) {
      wave1Qs.push(f)
      abgedeckteQuartale.add(keyCur)
      abgedeckteQuartale.add(`${y - 1}-Q${calQ}`)
    } else {
      wave2Qs.push(f)
    }
  }

  return { filings10k: chosen10k, wave1Qs, wave2Qs }
}

/** Kompatibilitäts-Wrapper für Tests / Aufrufer, die eine flache Liste erwarten. */
export function waehleRelevanteFilings(
  filings10k: SecUsFilingMeta[],
  filings10q: SecUsFilingMeta[],
): SecUsFilingMeta[] {
  const { filings10k: ks, wave1Qs } = waehleRelevanteFilingsAufgeteilt(filings10k, filings10q)
  return [...ks, ...wave1Qs]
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
    // Nur echte Ebene-B-MD&A-Serien zurückfüttern (Konzern & Ebene A werden frisch aus XBRL/iXBRL gebaut)
    if (s.quelle === 'sec_xbrl' || s.quelle === 'sec_ixbrl' || s.quelle === 'abgeleitet') continue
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

  const { filings10k, wave1Qs, wave2Qs } = waehleRelevanteFilingsAufgeteilt(
    filer.filings10k,
    filer.filings10q,
  )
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

  const bereitsVerarbeitet = new Set(cachedPaket?.verarbeiteteAccessions ?? [])
  const initialeMetas = cachedPaket
    ? [...filings10k, ...wave1Qs].filter((m) => !bereitsVerarbeitet.has(m.accession)).slice(0, 4)
    : [...filings10k, ...wave1Qs]

  // 4) SEC HTMLs laden (Welle 1 + alle 10-Ks, Concurrency 3 mit Fair-Access-Throttling in secFetch)
  const ladeBatch = async (metas: SecUsFilingMeta[]): Promise<SecFilingHtmlEintrag[]> => {
    const out: SecFilingHtmlEintrag[] = []
    for (let i = 0; i < metas.length; i += 3) {
      const chunk = metas.slice(i, i + 3)
      const loaded = await Promise.all(
        chunk.map(async (meta) => {
          const html = await ladeFilingHtml(filer.cik, meta)
          if (html.length <= 2_000) return null
          return {
            formular: meta.formular,
            accession: meta.accession,
            reportDate: meta.reportDate,
            filingDate: meta.filingDate,
            label: filingLabel(meta),
            html,
          } satisfies SecFilingHtmlEintrag
        }),
      )
      for (const item of loaded) {
        if (item) out.push(item)
      }
    }
    return out
  }

  const geladeneFilings = await ladeBatch(initialeMetas)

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

  // Parallel: Konzern-Finanzen & Konzern-Margen direkt aus SEC XBRL (0 €!)
  const konzernPromise = baueKonzernFinanzenUndMargenKpis({
    ticker,
    firmenname: filer.firmenname,
    isin: opts.isin,
    fyEndMonth,
  })

  // 5) Ebene A (0 €): Deterministische Segment-Profitabilität
  const ebeneANeu = baueSegmentProfitabilitaetAusFilings(geladeneFilings, fyEndMonth)
  let segmenteJahr = cachedPaket
    ? mergeSegmentPerioden(cachedPaket.segmenteJahr, ebeneANeu.segmenteJahr)
    : ebeneANeu.segmenteJahr
  let segmenteQuartal = cachedPaket
    ? mergeSegmentPerioden(cachedPaket.segmenteQuartal, ebeneANeu.segmenteQuartal)
    : ebeneANeu.segmenteQuartal

  // 6) Ebene B: HTML-Tabellenfilter (deterministisch, 0 €)
  const annualExtrakte: { filing: SecFilingHtmlEintrag; text: string }[] = []
  const quarterlyExtrakte: { filing: SecFilingHtmlEintrag; text: string }[] = []
  const combinedIndex = new Set<string>()
  const pruefTexte: string[] = []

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

  const extrahiereUndRegistriere = (f: SecFilingHtmlEintrag): string => {
    const ext = extrahiereKpiKandidatenAusSecHtml(f.html, {
      formular: f.formular,
      reportDate: f.reportDate,
      filingLabel: f.label,
    })
    if (!ext.tabellenText) return ''
    pruefTexte.push(ext.pruefText)
    for (const tok of ext.quellZahlenIndex) combinedIndex.add(tok)
    return ext.tabellenText
  }

  for (const f of geladeneFilings) {
    const text = extrahiereUndRegistriere(f)
    if (!text) continue
    if (f.formular === '10-K') annualExtrakte.push({ filing: f, text })
    else quarterlyExtrakte.push({ filing: f, text })
  }

  if (combinedIndex.size === 0 && pruefTexte.length > 0) {
    for (const t of baueQuellZahlenIndex(pruefTexte.join('\n'))) combinedIndex.add(t)
  }

  const allowPaidFallback = opts.allowPaidFallback !== false
  const systemPrompt = `Du bist ein institutioneller Finanzdaten-Extraktor für SEC-Filings (10-K / 10-Q) auf Fiscal.ai-Niveau.
Extrahiere NUR Zahlen, die WÖRTLICH in den übergebenen Tabellen oder MD&A-Sätzen stehen.
NIEMALS rechnen, schätzen, runden oder erfinden!
Bevorzuge immer exakte MD&A-Tabellenwerte statt gerundeter Marketing-Aussagen (z. B. exakt in Mio. oder Mrd. USD statt grober "Billion/Trillion"-Rundung).
Wenn eine Tabelle "(in millions)" oder "(in thousands)" angibt, gib die Zahl exakt in der angegebenen Einheit an und benenne \`einheit\` und \`einheitLabel\` konsistent.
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

  const trackAndParse = async (
    userPrompt: string,
    preferSmartModel = false,
  ): Promise<KiRawKpiResponse | null> => {
    const res = await runKpiGeminiJsonCall({
      system: systemPrompt,
      user: userPrompt,
      schema: KPI_ANNUAL_JSON_SCHEMA as unknown as Record<string, unknown>,
      allowPaidFallback,
      maxOutputTokens: 8192,
      preferSmartModel,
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
    ? cachedPaket.kpis
        .filter((k) => k.quelle === 'sec_mda')
        .map((k) => ({
          id: k.id,
          name: k.name,
          einheit: k.einheit,
          einheitLabel: k.einheitLabel,
          additiv: k.additiv,
          kategorie: k.kategorie,
        }))
    : []

  // Call 1 (smart model!): Neuestes 10-K → präzise kanonische Liste echter operativer & fehlender Segment-KPIs
  const erste10kIstNeuKanon = kanonKpis.length === 0 && Boolean(annualExtrakte[0])
  if (erste10kIstNeuKanon) {
    const f0 = annualExtrakte[0]!
    const latestSegPeriod = segmenteJahr.at(-1)
    const ixbrlSegSummary = latestSegPeriod
      ? latestSegPeriod.segmente
          .filter((s) => s.ebene !== 'sublinie')
          .map(
            (s) =>
              `- ${s.name}: Umsatz=${s.umsatzMio != null ? 'JA' : 'FEHLT'}, OI=${s.operatingIncomeMio != null ? 'JA' : 'FEHLT'}, Bruttomarge=${s.grossMarginPct != null ? 'JA' : 'FEHLT'}`,
          )
          .join('\n')
      : '(keine iXBRL-Segmente gefunden)'

    const annualUser = `Unternehmen: ${filer.firmenname} (${ticker}) | Geschäftsjahres-Endmonat: ${fyEndMonth}

Bereits deterministisch aus SEC iXBRL geladen (NICHT noch einmal doppelt als Segment-Umsatz/-OI extrahieren, sofern dort "JA" steht!):
${ixbrlSegSummary}

AUFTRAG:
Extrahiere die 10 bis 15 wichtigsten UNTERNEHMENSSPEZIFISCHEN operativen KPIs sowie NUR diejenigen Segment-Profitabilitäts-Kennzahlen (OI, Bruttomarge %, Operative Marge %), die oben noch mit "FEHLT" markiert sind — für alle verfügbaren Geschäftsjahre in diesem 10-K.
STRIKTES VERBOT: Keine allgemeinen Konzern-GuV-Summen wie "Consolidated Net Revenue", "Operating Income", "Net Income", "Diluted EPS", "EBITDA" — die laden wir bereits exakt aus SEC XBRL!
Priorisiere 8–14 echte Geschäftstreiber & fehlende Segment-Margen:
- Payments (MA/V): Gross Dollar Volume (GDV in Mrd. USD — aus Tabellen, nicht gerundete Prosa!), Purchase Volume, Switched Transactions, Cross-border Volume Growth %, Cards Issued, Rebates & Incentives (und Segment-OI/Margen falls verfügbar)
- Big Tech (GOOGL/MSFT/META): Traffic Acquisition Costs (TAC), Paid Clicks / Cost-per-click, Subscriptions/Platforms/Devices, RPO/Backlog, DAU/MAU, ARPU (NICHT erneut Google Cloud / Other Bets / Services Revenue+OI, wenn oben schon JA!)
- Energy/Land/Royalties (TPL): Oil/Gas/NGL/BOE Production (MBoe/d oder MBoe), Realized Oil/Gas/BOE Price ($/Bbl, $/Boe), Water Sales Rev & Vol, Produced Water Royalties Rev & Vol, Easements & Surface Leases, Net Royalty Acres
- Data/Ratings/Indices (SPGI/MCO/MSCI): Subscription Rev, Non-subscription/Transaction Rev, Asset-linked Fees, Total / Investment-Grade / High-Yield Billed Issuance, ETF/Index AUM, ACV (Annualized Contract Value), Organic Revenue Growth % (NICHT erneut Ratings/MI/Indices/Mobility/Energy Umsatz+OI, wenn oben schon JA!)
- Services/Retail (CTAS/CMG): Organic Revenue Growth %, Segment Gross Margins % & Operating Margins % (nur klar getrennt!), Rental Processing Plants / Branches / Stores Count, Same-Store Sales %

Jede KPI braucht:
- id (snake_case, englisch, stabil)
- name (präzise, branchenüblich)
- beschreibung (1 knapper deutscher Satz)
- kategorie: segment_umsatz | segment_ergebnis | segment_marge | volumen_aktivitaet | preis_yield | wachstum_retention | kunden_netzwerk | profitabilitaet
- einheit: usd_mio | usd_mrd | prozent | usd_je_einheit | anzahl | volumen | ratio
- einheitLabel (exakt z. B. "Mio. USD", "Mrd. USD", "Tsd. USD", "%", "MBoe", "$/Boe", "Mrd. Transaktionen", "Mio. Karten")
- additiv: true nur wenn 4 Quartale exakt das Geschäftsjahr ergeben (Umsatz, OI, Volumen, Transaktionen); false bei Margen %, Preisen, Ratios, Beständen (Karten/Filialen/AUM), Wachstumsraten!

10-K QUELLDATEN (${f0.filing.label}, Ende ${f0.filing.reportDate ?? ''}):
${f0.text.slice(0, 50_000)}`

    const parsed1 = await trackAndParse(annualUser, true)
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

  // ALLE übrigen 10-Ks der letzten 10 Jahre (Concurrency 3 → null Jahreslöcher!)
  const rest10ks = erste10kIstNeuKanon ? annualExtrakte.slice(1) : annualExtrakte
  const verarbeiteWeitere10k = async (fx: { filing: SecFilingHtmlEintrag; text: string }) => {
    const olderAnnualUser = `Unternehmen: ${filer.firmenname} (${ticker}) | Geschäftsjahres-Endmonat: ${fyEndMonth}

Extrahiere für dieses 10-K ALLE verfügbaren Jahreswerte exakt passend zu diesen kanonischen KPIs (exakt gleiche id, name, einheit, kategorie beibehalten).
Hinweis: Falls eine Zahl in diesem älteren 10-K in Tsd. statt Mio. oder Mio. statt Mrd. angegeben ist, gib sie wörtlich mit dem passenden \`einheitLabel\` an (keine eigene Umrechnung!).

${kanonListeText}

10-K QUELLDATEN (${fx.filing.label}, Ende ${fx.filing.reportDate ?? ''}):
${fx.text.slice(0, 50_000)}`
    const parsed = await trackAndParse(olderAnnualUser, false)
    if (parsed?.kpis?.length) {
      rohSerien.push(...kiAntwortZuRohSerien(parsed, 'jahr'))
    }
  }

  if (kanonListeText && rest10ks.length > 0) {
    for (let i = 0; i < rest10ks.length; i += 3) {
      await Promise.all(rest10ks.slice(i, i + 3).map((fx) => verarbeiteWeitere10k(fx)))
    }
  }

  // 10-Q Welle 1 (Concurrency 4)
  const verarbeiteEin10q = async (fq: { filing: SecFilingHtmlEintrag; text: string }) => {
    const qUser = `Unternehmen: ${filer.firmenname} (${ticker}) | Filing: ${fq.filing.label} (Quartalsende: ${fq.filing.reportDate ?? ''})

WICHTIGSTE REGEL (STRIKT):
Extrahiere AUSSCHLIESSLICH Einzelquartalswerte ("Three Months Ended") — sowohl das aktuelle Quartal (${fq.filing.reportDate ?? ''}) als auch das Vorjahresquartal in derselben Tabelle!
NIEMALS "Six Months Ended", "Nine Months Ended" oder YTD-Summen verwenden!
Falls ein Wert in diesem 10-Q in Tsd. statt Mio. oder als Zahl in der Tabelle steht, gib ihn wörtlich mit passendem \`einheitLabel\` an (keine eigene Umrechnung!).

${
  kanonListeText
    ? `STRIKT: KEINE neuen KPI-IDs erfinden! Ordne die Quartalswerte AUSSCHLIESSLICH diesen kanonischen KPIs zu (gleiche id, name, einheit, additiv, kategorie beibehalten). Wenn eine KPI in diesem 10-Q nicht vorkommt, lasse sie weg:\n${kanonListeText}`
    : 'Extrahiere die 8 bis 12 wichtigsten operativen & Segment-KPIs inkl. Segment-Margen % für alle Einzelquartale ("Three Months Ended").'
}

10-Q QUELLDATEN (${fq.filing.label}):
${fq.text.slice(0, 48_000)}`

    const parsedQ = await trackAndParse(qUser, false)
    if (parsedQ?.kpis?.length) {
      rohSerien.push(...kiAntwortZuRohSerien(parsedQ, 'quartal'))
    }
  }

  for (let i = 0; i < quarterlyExtrakte.length; i += 4) {
    await Promise.all(quarterlyExtrakte.slice(i, i + 4).map((fq) => verarbeiteEin10q(fq)))
  }

  // 10-Q Welle 2 (gezielter Lückenfüller): Falls Quartale in den letzten 10 Jahren noch fehlen
  let wave2Geladen: SecFilingHtmlEintrag[] = []
  if (!cachedPaket && wave2Qs.length > 0 && kanonListeText) {
    const vorab = verifiziereUndBereinigeKpiSerien(rohSerien, {
      quellZahlenIndex: combinedIndex,
      fyEndMonth,
    })
    // Quartale, die sowohl in operativen KPIs als auch Segment-OI ausreichend belegt sind
    const qCounts = new Map<string, number>()
    for (const s of vorab.serien) {
      for (const q of s.quartale) {
        if (!q.abgeleitet) qCounts.set(q.periodenKey, (qCounts.get(q.periodenKey) ?? 0) + 1)
      }
    }
    const segOiKeys = new Set(
      segmenteQuartal
        .filter((p) => p.segmente.some((s) => s.operatingIncomeMio != null))
        .map((p) => p.periodenKey),
    )
    const fehlendeQs = wave2Qs
      .filter((meta) => {
        if (!meta.reportDate) return false
        const keyInfo = periodenSchluesselFuerDatum(meta.reportDate, fyEndMonth, 'quartal')
        if (!keyInfo) return false
        const opFehlt =
          (qCounts.get(keyInfo.periodenKey) ?? 0) <
          Math.max(2, Math.floor(vorab.serien.length * 0.45))
        const oiFehlt = segOiKeys.size > 0 && !segOiKeys.has(keyInfo.periodenKey)
        return opFehlt || oiFehlt
      })
      .slice(0, 16)

    if (fehlendeQs.length > 0) {
      wave2Geladen = await ladeBatch(fehlendeQs)
      if (wave2Geladen.length > 0) {
        const ebeneAW2 = baueSegmentProfitabilitaetAusFilings(wave2Geladen, fyEndMonth)
        segmenteJahr = mergeSegmentPerioden(segmenteJahr, ebeneAW2.segmenteJahr)
        segmenteQuartal = mergeSegmentPerioden(segmenteQuartal, ebeneAW2.segmenteQuartal)

        const w2Extrakte: { filing: SecFilingHtmlEintrag; text: string }[] = []
        for (const f of wave2Geladen) {
          const text = extrahiereUndRegistriere(f)
          if (text) w2Extrakte.push({ filing: f, text })
        }
        for (let i = 0; i < w2Extrakte.length; i += 4) {
          await Promise.all(w2Extrakte.slice(i, i + 4).map((fq) => verarbeiteEin10q(fq)))
        }
      }
    }
  }

  // 7) Deterministische Verifikation + Merge + 1.000×-Normalisierung + Q4-Ableitung + YoY
  const erlaubteKanonIds = new Set(
    kanonKpis
      .map((k) => (k.id ?? k.name ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 64))
      .filter(Boolean),
  )
  const { serien: operativeRoh, statistik } = verifiziereUndBereinigeKpiSerien(rohSerien, {
    quellZahlenIndex: combinedIndex,
    fyEndMonth,
  })
  const operativeKpis =
    erlaubteKanonIds.size > 0
      ? operativeRoh.filter((s) => erlaubteKanonIds.has(s.id))
      : operativeRoh

  // 8) Alle 5 Fiscal.ai-Sektionen vereinen (inkl. Konzern-Margen, Segment-Margen, TTM & CAGR)
  const konzernKpis = await konzernPromise
  const kpis = vereineSegmenteUndOperativeKpis({
    segmenteJahr,
    segmenteQuartal,
    operativeKpis,
    konzernKpis,
  })

  const alleNeuFilings = [...geladeneFilings, ...wave2Geladen]
  const alleAccessions = [
    ...new Set([
      ...(cachedPaket?.verarbeiteteAccessions ?? []),
      ...alleNeuFilings.map((f) => f.accession),
    ]),
  ]
  const anzahl10k =
    (cachedPaket?.anzahl10k ?? 0) +
    alleNeuFilings.filter((f) => f.formular === '10-K' && !bereitsVerarbeitet.has(f.accession)).length
  const anzahl10q =
    (cachedPaket?.anzahl10q ?? 0) +
    alleNeuFilings.filter((f) => f.formular === '10-Q' && !bereitsVerarbeitet.has(f.accession)).length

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
        ? `${statistik.verifiziert}/${statistik.gesamtRoh} MD&A-Werte wörtlich SEC-verifiziert (${statistik.abgeleitetQ4}× Q4 abgeleitet) · inkl. SEC XBRL Konzern- & Segment-Margen.`
        : 'Segment- & Konzern-Margen direkt aus SEC XBRL/iXBRL geladen.'
      : kiFehler ?? 'Keine verifizierbaren KPIs in den geladenen SEC-Filings gefunden.',
  }

  if (paket.ok) {
    // Agent 2: Event-gesteuerter Anomalie-Prüfer (0 LLM-Calls bei sauberen Aktien)
    const anomaliePruefung = await pruefeSecKpiAnomalienMitAgent({
      paket,
      statistik,
      filingTextAuszug: null,
    }).catch(() => null)
    if (anomaliePruefung) {
      paket.anomaliePruefung = anomaliePruefung
    }
    await speichereSecCompanyKpisInCache(paket)
  }

  return paket
}
