/**
 * Daten-Brücke zwischen der 15-Minuten CLI-Pipeline (`edgartools` + `yfinance`) und
 * deinen reichhaltigen App-Daten (optionales `--app-export <file.json>` + Supabase Cloud-Caches):
 *
 * - Produkt- UND Geografie-Segmente gleichzeitig (`sec_segment_historie_cache`, `segment_struktur_cache`, `fundamentaldaten_paket_cache`)
 * - Peer-Vergleich (Multiples & Margen der Wettbewerber)
 * - Earnings-Call KI-Zusammenfassungen (`portfolio_earnings_call_ki` + Export)
 * - SEC 10-K/10-Q KI-Zusammenfassungen (`portfolio_sec_bericht_ki` + Export)
 * - Moat-KI-Bewertung (`portfolio_moat_ki` + Export)
 * - Capital Allocation & Earnings Beat/Miss Historie
 *
 * Kein `server-only`, läuft direkt in Node/TSX CLI und auf dem Server.
 */
import { createClient } from '@supabase/supabase-js'
import { promises as fs } from 'node:fs'
import type {
  AppEnrichmentContext,
  FundamentalsPayload,
  MoatPillarId,
  PeerSnapshot,
  SegmentItem,
} from '@/lib/youtube/longform-v2/types'

function supabaseAdminCli() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!url || !key) return null
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

/**
 * Erzeugt alle sinnvollen Ticker-Varianten für Supabase-Lookups über US-, ADR- und EU-Aktien:
 * z. B. "RMS.PA" -> ["RMS.PA", "RMS"], "BRK-B" -> ["BRK-B", "BRK.B"], "SAP.DE" -> ["SAP.DE", "SAP"].
 */
export function tickerKandidaten(rawTicker: string): string[] {
  const t = rawTicker.trim().toUpperCase()
  const set = new Set<string>([t])
  if (t.includes('.')) {
    const [base, suffix] = t.split('.')
    if (base && suffix && suffix.length <= 2) {
      // Share class wie BRK.B <-> BRK-B oder EU-Börsenkürzel wie RMS.PA -> RMS
      set.add(base)
      if (suffix.length === 1) set.add(`${base}-${suffix}`)
    }
  }
  if (t.includes('-')) {
    set.add(t.replace('-', '.'))
    const base = t.split('-')[0]
    if (base && base.length >= 2) set.add(base)
  }
  return [...set]
}

/**
 * Zieht für beliebige Aktien (besonders EU/Non-US wie RMS.PA, HLMA.L, SAP.DE) automatisch
 * einen vorhandenen App-Export aus Supabase Storage (`youtube_longform_projekte`) ODER das
 * gespeicherte `fundamentaldaten_paket_cache` und schreibt es als temporäre Fallback-JSON
 * für `fetch_edgar_data.py --app-export`.
 */
export async function ladeAutoAppExportFuerTicker(ticker: string, zielPfad: string): Promise<string | null> {
  const sb = supabaseAdminCli()
  if (!sb) return null
  const kandidaten = tickerKandidaten(ticker)
  try {
    // 1. Neuestes gespeichertes Web-Studio-Projekt (enthält vollständige export/fundamentaldaten.json)
    const { data: proj } = await sb
      .from('youtube_longform_projekte')
      .select('id, ticker')
      .in('ticker', kandidaten)
      .order('aktualisiert_am', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (proj?.id) {
      const { data: blob } = await sb.storage.from('youtube-longform').download(`${proj.id}/export/fundamentaldaten.json`)
      if (blob) {
        const text = await blob.text()
        if (text.length > 100) {
          await fs.writeFile(zielPfad, text, 'utf8')
          return zielPfad
        }
      }
    }

    // 2. Fallback: `fundamentaldaten_paket_cache` aus der Fundamentaldaten-Seite
    const { data: pak } = await sb
      .from('fundamentaldaten_paket_cache')
      .select('paket_json')
      .in('ticker', kandidaten)
      .eq('frequenz', 'jahr')
      .order('aktualisiert_am', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (pak?.paket_json) {
      await fs.writeFile(zielPfad, JSON.stringify({ fundamentaldatenRoh: pak.paket_json }), 'utf8')
      return zielPfad
    }
  } catch {
    /* optionaler Cache — niemals blockieren */
  }
  return null
}

type RohSegment = {
  name?: string
  anteilPct?: number | null
  umsatzMio?: number | null
  margePct?: number | null
  operatingIncomeMio?: number | null
  wachstumPct?: number | null
}

const GEO_NAME_RE =
  /\b(united states|u\.s\.|emea|apac|europe|americas|asia|pacific|international|non-u\.s|rest of world|foreign|domestic|latin|canada|china|japan|other countries)\b/i

function istGeoSegmentListe(liste: RohSegment[] | null | undefined): boolean {
  if (!Array.isArray(liste) || !liste.length) return false
  const hits = liste.filter((x) => typeof x?.name === 'string' && GEO_NAME_RE.test(x.name)).length
  return hits >= Math.ceil(liste.length / 2)
}

function waehleBesteProduktRohSegmente(
  segmente: RohSegment[] | null | undefined,
  segmenteProdukt: RohSegment[] | null | undefined,
  histSegmente: RohSegment[] | null | undefined,
): RohSegment[] {
  const valid = (l: RohSegment[] | null | undefined) =>
    Array.isArray(l) ? l.filter((x) => x && typeof x.name === 'string' && x.name.trim().length > 1 && Number(x.anteilPct ?? 0) > 0) : []

  const a = istGeoSegmentListe(segmente) ? [] : valid(segmente)
  const b = valid(segmenteProdukt)
  const c = valid(histSegmente)
  const summe = (l: RohSegment[]) => l.reduce((s, x) => s + Number(x.umsatzMio ?? 0), 0)

  let chosen = b
  if (a.length > b.length || (a.length >= 2 && b.length >= 2 && summe(a) > summe(b) * 1.05)) {
    chosen = a
  } else if (!chosen.length && a.length) {
    chosen = a
  }
  if (c.length > chosen.length) chosen = c

  const pool = [...b, ...c]
  return chosen.map((item) => {
    if (item.margePct != null || item.operatingIncomeMio != null) return item
    const m = pool.find((p) => p.name?.trim().toLowerCase() === item.name?.trim().toLowerCase())
    return m ? { ...item, margePct: m.margePct, operatingIncomeMio: m.operatingIncomeMio } : item
  })
}

function normalisiereSegmente(liste: RohSegment[] | null | undefined, vorjahr?: RohSegment[] | null): SegmentItem[] {
  if (!Array.isArray(liste)) return []
  const cleaned = liste
    .filter((x) => x && typeof x.name === 'string' && x.name.trim().length > 1 && Number(x.anteilPct ?? 0) > 0)
    .map((x) => {
      const name = x.name!.trim()
      const umsatz = x.umsatzMio != null && Number.isFinite(Number(x.umsatzMio)) ? Number(x.umsatzMio) : null
      let marge: number | null =
        x.margePct != null && Number.isFinite(Number(x.margePct)) ? Math.round(Number(x.margePct) * 10) / 10 : null
      if (marge == null && umsatz && x.operatingIncomeMio != null && Number.isFinite(Number(x.operatingIncomeMio))) {
        marge = Math.round((Number(x.operatingIncomeMio) / umsatz) * 1000) / 10
      }
      let growth: number | null =
        x.wachstumPct != null && Number.isFinite(Number(x.wachstumPct)) ? Math.round(Number(x.wachstumPct) * 10) / 10 : null
      if (growth == null && umsatz != null && Array.isArray(vorjahr)) {
        const prev = vorjahr.find((p) => p?.name?.trim().toLowerCase() === name.toLowerCase())
        if (prev?.umsatzMio && Number(prev.umsatzMio) > 0) {
          growth = Math.round(((umsatz - Number(prev.umsatzMio)) / Number(prev.umsatzMio)) * 1000) / 10
        }
      }
      return {
        name,
        revenueUsdM: umsatz != null ? Math.round(umsatz * 10) / 10 : null,
        sharePct: Math.round(Number(x.anteilPct) * 10) / 10,
        operatingMarginPct: marge,
        growthPct: growth,
      }
    })
    .sort((a, b) => b.sharePct - a.sharePct)

  if (cleaned.length < 2) return []
  const top = cleaned.slice(0, 6)
  const rest = cleaned.slice(6).reduce((s, x) => s + x.sharePct, 0)
  if (rest > 0.5) {
    top.push({ name: 'Other', revenueUsdM: null, sharePct: Math.round(rest * 10) / 10, operatingMarginPct: null, growthPct: null })
  }
  return top
}

const PILLAR_MAP: Record<string, MoatPillarId> = {
  preissetzungsmacht: 'pricing_power',
  replikationsbarriere: 'barriers_to_replication',
  wechselkosten: 'switching_costs',
  marktdichte: 'market_control',
}

function truncate(s: string, max: number): string {
  const clean = s.replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max - 1).trim()}…` : clean
}

function extrahiereAusExportJson(
  raw: Record<string, unknown>,
): {
  segments: SegmentItem[]
  geographies: SegmentItem[]
  peers: PeerSnapshot[]
  earningsCallHighlights: { quarter: string; summary: string }[]
  secRiskHighlights: { filing: string; summary: string }[]
  beatMissSummary: string | null
  capitalAllocationNotes: string | null
  moatKiNotes: AppEnrichmentContext['moatKiNotes']
} {
  const tabs = (raw.tabs ?? {}) as Record<string, Record<string, unknown>>
  const roh = (raw.fundamentaldatenRoh ?? raw) as Record<string, unknown>
  const erw = ((tabs.strukturUndDaten?.erweitert ?? roh.erweitert ?? {}) as Record<string, unknown>)

  // 1. Produkt- UND Geo-Segmente gleichzeitig aus secStruktur + secSegmentHistorie (inkl. detaillierter segmente)
  const secStr = (erw.secStruktur ?? {}) as { segmente?: RohSegment[]; segmenteProdukt?: RohSegment[]; segmenteGeo?: RohSegment[] }
  const secHist = (erw.secSegmentHistorie ?? {}) as {
    produkt?: { jahre?: { segmente?: RohSegment[] }[] }
    geo?: { jahre?: { segmente?: RohSegment[] }[] }
  }
  const prodJahre = secHist.produkt?.jahre ?? []
  const geoJahre = secHist.geo?.jahre ?? []
  const besteProdRoh = waehleBesteProduktRohSegmente(
    secStr.segmente,
    secStr.segmenteProdukt,
    prodJahre[prodJahre.length - 1]?.segmente,
  )
  const segments = normalisiereSegmente(
    besteProdRoh,
    prodJahre.length >= 2 ? prodJahre[prodJahre.length - 2]?.segmente : undefined,
  )
  const geographies = normalisiereSegmente(
    secStr.segmenteGeo?.length ? secStr.segmenteGeo : geoJahre[geoJahre.length - 1]?.segmente,
    geoJahre.length >= 2 ? geoJahre[geoJahre.length - 2]?.segmente : undefined,
  )

  // 2. Peers
  const peerRaw = (tabs.mantra?.peerVergleich ?? tabs.strukturUndDaten?.peerVergleich ?? {}) as {
    peers?: Array<{
      ticker?: string
      name?: string
      forwardPe?: number | null
      pe?: number | null
      evEbitda?: number | null
      operatingMarginPct?: number | null
      ebitMargePct?: number | null
      revenueGrowthPct?: number | null
      umsatzWachstumPct?: number | null
    }>
  }
  const peers: PeerSnapshot[] = (peerRaw.peers ?? [])
    .filter((p) => p?.ticker || p?.name)
    .slice(0, 5)
    .map((p) => ({
      ticker: String(p.ticker ?? '').toUpperCase(),
      name: String(p.name ?? p.ticker ?? ''),
      forwardPe: p.forwardPe ?? p.pe ?? null,
      evEbitda: p.evEbitda ?? null,
      operatingMarginPct: p.operatingMarginPct ?? p.ebitMargePct ?? null,
      revenueGrowthPct: p.revenueGrowthPct ?? p.umsatzWachstumPct ?? null,
    }))

  // 3. Earnings Calls (KI-Zusammenfassungen)
  const ecRaw = (tabs.quartalszahlen?.earningsCalls ?? {}) as {
    quartale?: Array<{ label?: string; id?: string; zusammenfassung?: string | null }>
  }
  const earningsCallHighlights = (ecRaw.quartale ?? [])
    .filter((q) => q?.zusammenfassung && String(q.zusammenfassung).trim().length > 20)
    .slice(0, 3)
    .map((q) => ({
      quarter: String(q.label ?? q.id ?? 'Recent Call'),
      summary: truncate(String(q.zusammenfassung), 700),
    }))

  // 4. SEC-Berichte (KI-Zusammenfassungen)
  const secRaw = (tabs.quartalszahlen?.secBerichte ?? {}) as {
    berichte?: Array<{ formular?: string | null; label?: string | null; id?: string; zusammenfassung?: string | null }>
  }
  const secRiskHighlights = (secRaw.berichte ?? [])
    .filter((b) => b?.zusammenfassung && String(b.zusammenfassung).trim().length > 20)
    .slice(0, 3)
    .map((b) => ({
      filing: String(b.formular || b.label || b.id || 'SEC Filing'),
      summary: truncate(String(b.zusammenfassung), 700),
    }))

  // 5. Beat/Miss
  let beatMissSummary: string | null = null
  const bmRaw = (tabs.quartalszahlen?.beatMiss ?? {}) as {
    quartale?: Array<{ epsUeberraschungPct?: number | null; surprisePct?: number | null }>
  }
  if (Array.isArray(bmRaw.quartale) && bmRaw.quartale.length > 0) {
    const beats = bmRaw.quartale.filter((q) => Number(q.epsUeberraschungPct ?? q.surprisePct ?? -1) > 0).length
    beatMissSummary = `Beat EPS consensus in ${beats} of the last ${bmRaw.quartale.length} quarters.`
  }

  // 6. Capital Allocation Notizen
  let capitalAllocationNotes: string | null = null
  const caRaw = (tabs.mantra?.capitalAllocation ?? tabs.strukturUndDaten?.capitalAllocation ?? null) as Record<string, unknown> | null
  if (caRaw && typeof caRaw === 'object') {
    const summaryText = caRaw.zusammenfassung ?? caRaw.hinweis ?? caRaw.fazit
    if (typeof summaryText === 'string' && summaryText.trim()) {
      capitalAllocationNotes = truncate(summaryText, 400)
    }
  }

  // 7. Moat-KI
  let moatKiNotes: AppEnrichmentContext['moatKiNotes'] = null
  const mk = (tabs.analyse?.moatKi ?? null) as {
    geschaeftsmodell?: string
    pfeiler?: Array<{ id?: string; begruendung?: string; risiko?: string }>
    zerstoerungsszenarien?: string[]
  } | null
  if (mk && typeof mk === 'object') {
    const pillarReasons: Partial<Record<MoatPillarId, string>> = {}
    for (const p of mk.pfeiler ?? []) {
      const mapped = p.id ? PILLAR_MAP[p.id] : undefined
      if (mapped && p.begruendung) {
        pillarReasons[mapped] = truncate(`${p.begruendung}${p.risiko ? ` Risk: ${p.risiko}` : ''}`, 280)
      }
    }
    moatKiNotes = {
      businessModel: mk.geschaeftsmodell ? truncate(mk.geschaeftsmodell, 400) : undefined,
      pillarReasons,
      destructionScenarios: Array.isArray(mk.zerstoerungsszenarien) ? mk.zerstoerungsszenarien.slice(0, 4) : undefined,
    }
  }

  return {
    segments,
    geographies,
    peers,
    earningsCallHighlights,
    secRiskHighlights,
    beatMissSummary,
    capitalAllocationNotes,
    moatKiNotes,
  }
}

/**
 * Reichert `FundamentalsPayload` (aus `fetch_edgar_data.py`) mit allen verfügbaren
 * App-Daten an: optionales `--app-export <file.json>` PLUS automatischer Lookup
 * in deinen Supabase-Cache-Tabellen (`sec_segment_historie_cache`, `segment_struktur_cache`,
 * `fundamentaldaten_paket_cache`, `portfolio_moat_ki`, `portfolio_earnings_call_ki`, `portfolio_sec_bericht_ki`).
 */
export async function reichereFundamentalsMitAppDatenAn(opts: {
  data: FundamentalsPayload
  appExportPath?: string | null
}): Promise<FundamentalsPayload> {
  const data = structuredClone(opts.data)
  const ticker = data.ticker.toUpperCase()
  const sourcesUsed: string[] = ['SEC EDGAR (edgartools) + sec_data_validator.py + yfinance']

  let segments: SegmentItem[] = [...data.chapter2.segments]
  let geographies: SegmentItem[] = [...data.chapter2.geographies]
  let peers: PeerSnapshot[] = []
  let earningsCallHighlights: { quarter: string; summary: string }[] = []
  let secRiskHighlights: { filing: string; summary: string }[] = []
  let beatMissSummary: string | null = null
  let capitalAllocationNotes: string | null = null
  let moatKiNotes: AppEnrichmentContext['moatKiNotes'] = null

  // --- 1. Explizite --app-export JSON einlesen ---
  if (opts.appExportPath) {
    try {
      const raw = JSON.parse(await fs.readFile(opts.appExportPath, 'utf8')) as Record<string, unknown>
      const ex = extrahiereAusExportJson(raw)
      if (ex.segments.length) segments = ex.segments
      if (ex.geographies.length) geographies = ex.geographies
      if (ex.peers.length) peers = ex.peers
      if (ex.earningsCallHighlights.length) earningsCallHighlights = ex.earningsCallHighlights
      if (ex.secRiskHighlights.length) secRiskHighlights = ex.secRiskHighlights
      if (ex.beatMissSummary) beatMissSummary = ex.beatMissSummary
      if (ex.capitalAllocationNotes) capitalAllocationNotes = ex.capitalAllocationNotes
      if (ex.moatKiNotes) moatKiNotes = ex.moatKiNotes
      sourcesUsed.push(`App-Export JSON (${opts.appExportPath})`)
    } catch (e) {
      process.stdout.write(`  [WARN] Konnte --app-export nicht lesen: ${e instanceof Error ? e.message : String(e)}\n`)
    }
  }

  // --- 2. Automatischer Supabase-Cache-Lookup (Segmente/Geo, Moat-KI, Earnings Calls, SEC Summaries) ---
  const sb = supabaseAdminCli()
  if (sb) {
    const kandidaten = tickerKandidaten(ticker)
    const [secSegRes, segStrRes, pakRes, moatRes, ecRes, secKiRes] = await Promise.all([
      sb.from('sec_segment_historie_cache').select('paket_json').in('ticker', kandidaten).limit(1).maybeSingle(),
      sb.from('segment_struktur_cache').select('paket_json').in('ticker', kandidaten).order('aktualisiert_am', { ascending: false }).limit(1).maybeSingle(),
      sb.from('fundamentaldaten_paket_cache').select('paket_json').in('ticker', kandidaten).eq('frequenz', 'jahr').order('aktualisiert_am', { ascending: false }).limit(1).maybeSingle(),
      sb.from('portfolio_moat_ki').select('payload').in('ticker', kandidaten).limit(1).maybeSingle(),
      sb.from('portfolio_earnings_call_ki').select('quartal_id, zusammenfassung').in('ticker', kandidaten).order('aktualisiert_am', { ascending: false }).limit(3),
      sb.from('portfolio_sec_bericht_ki').select('bericht_id, zusammenfassung').in('ticker', kandidaten).order('aktualisiert_am', { ascending: false }).limit(3),
    ])

    // 2a) Produkt- & Geo-Segmente aus SEC-Historie / Struktur-Cache / Paket-Cache (immer reichhaltigere Disaggregation bevorzugen)
    if (pakRes.data?.paket_json) {
      const pak = pakRes.data.paket_json as {
        erweitert?: {
          secStruktur?: { segmente?: RohSegment[]; segmenteProdukt?: RohSegment[]; segmenteGeo?: RohSegment[] }
          secSegmentHistorie?: { produkt?: { jahre?: { segmente?: RohSegment[] }[] }; geo?: { jahre?: { segmente?: RohSegment[] }[] } }
        }
      }
      const st = pak.erweitert?.secStruktur
      const pJ = pak.erweitert?.secSegmentHistorie?.produkt?.jahre ?? []
      const gJ = pak.erweitert?.secSegmentHistorie?.geo?.jahre ?? []
      const prodKand = normalisiereSegmente(
        waehleBesteProduktRohSegmente(st?.segmente, st?.segmenteProdukt, pJ[pJ.length - 1]?.segmente),
        pJ.length >= 2 ? pJ[pJ.length - 2]?.segmente : undefined,
      )
      if (prodKand.length > segments.length) segments = prodKand
      if (!geographies.length) {
        geographies = normalisiereSegmente(st?.segmenteGeo?.length ? st.segmenteGeo : gJ[gJ.length - 1]?.segmente, gJ.length >= 2 ? gJ[gJ.length - 2]?.segmente : undefined)
      }
      if (segments.length || geographies.length) sourcesUsed.push('Supabase fundamentaldaten_paket_cache')
    }

    if (secSegRes.data?.paket_json) {
      const hist = secSegRes.data.paket_json as {
        produkt?: { jahre?: { segmente?: RohSegment[] }[] }
        geo?: { jahre?: { segmente?: RohSegment[] }[] }
      }
      const pJ = hist.produkt?.jahre ?? []
      const gJ = hist.geo?.jahre ?? []
      const prodKand = normalisiereSegmente(pJ[pJ.length - 1]?.segmente, pJ.length >= 2 ? pJ[pJ.length - 2]?.segmente : undefined)
      if (prodKand.length > segments.length) segments = prodKand
      if (!geographies.length && gJ.length) {
        geographies = normalisiereSegmente(gJ[gJ.length - 1]?.segmente, gJ.length >= 2 ? gJ[gJ.length - 2]?.segmente : undefined)
      }
      if (segments.length || geographies.length) sourcesUsed.push('Supabase sec_segment_historie_cache')
    }

    if (segStrRes.data?.paket_json) {
      const st = segStrRes.data.paket_json as { segmente?: RohSegment[]; segmenteProdukt?: RohSegment[]; segmenteGeo?: RohSegment[] }
      const prodKand = normalisiereSegmente(waehleBesteProduktRohSegmente(st.segmente, st.segmenteProdukt, null))
      if (prodKand.length > segments.length) segments = prodKand
      if (!geographies.length) geographies = normalisiereSegmente(st.segmenteGeo)
      if (segments.length || geographies.length) sourcesUsed.push('Supabase segment_struktur_cache')
    }

    // 2b) Moat-KI aus Supabase
    if (!moatKiNotes && moatRes.data?.payload) {
      const mk = moatRes.data.payload as {
        geschaeftsmodell?: string
        pfeiler?: Array<{ id?: string; begruendung?: string; risiko?: string }>
        zerstoerungsszenarien?: string[]
      }
      const pillarReasons: Partial<Record<MoatPillarId, string>> = {}
      for (const p of mk.pfeiler ?? []) {
        const mapped = p.id ? PILLAR_MAP[p.id] : undefined
        if (mapped && p.begruendung) {
          pillarReasons[mapped] = truncate(`${p.begruendung}${p.risiko ? ` Risk: ${p.risiko}` : ''}`, 280)
        }
      }
      moatKiNotes = {
        businessModel: mk.geschaeftsmodell ? truncate(mk.geschaeftsmodell, 400) : undefined,
        pillarReasons,
        destructionScenarios: Array.isArray(mk.zerstoerungsszenarien) ? mk.zerstoerungsszenarien.slice(0, 4) : undefined,
      }
      sourcesUsed.push('Supabase portfolio_moat_ki')
    }

    // 2c) Earnings-Call Summaries aus Supabase
    if (!earningsCallHighlights.length && ecRes.data?.length) {
      earningsCallHighlights = ecRes.data
        .filter((r) => r.zusammenfassung && String(r.zusammenfassung).trim().length > 20)
        .map((r) => ({
          quarter: String(r.quartal_id),
          summary: truncate(String(r.zusammenfassung), 700),
        }))
      if (earningsCallHighlights.length) sourcesUsed.push('Supabase portfolio_earnings_call_ki')
    }

    // 2d) SEC-Bericht Summaries aus Supabase
    if (!secRiskHighlights.length && secKiRes.data?.length) {
      secRiskHighlights = secKiRes.data
        .filter((r) => r.zusammenfassung && String(r.zusammenfassung).trim().length > 20)
        .map((r) => ({
          filing: String(r.bericht_id),
          summary: truncate(String(r.zusammenfassung), 700),
        }))
      if (secRiskHighlights.length) sourcesUsed.push('Supabase portfolio_sec_bericht_ki')
    }
  }

  // --- 3. Angereicherte Segmente & Fakten in FundamentalsPayload zurückschreiben ---
  data.chapter2.segments = segments
  data.chapter2.geographies = geographies

  segments.forEach((seg, i) => {
    data.facts[`ch2.seg.${i}`] = {
      id: `ch2.seg.${i}`,
      label: `Segment share: ${seg.name}`,
      value: seg.sharePct,
      text: `${seg.sharePct.toFixed(1)}%`,
      unit: 'pct',
    }
    if (seg.operatingMarginPct != null) {
      data.facts[`ch2.seg.${i}.margin`] = {
        id: `ch2.seg.${i}.margin`,
        label: `Segment operating margin: ${seg.name}`,
        value: seg.operatingMarginPct,
        text: `${seg.operatingMarginPct.toFixed(1)}%`,
        unit: 'pct',
      }
    }
    if (seg.growthPct != null) {
      data.facts[`ch2.seg.${i}.growth`] = {
        id: `ch2.seg.${i}.growth`,
        label: `Segment YoY growth: ${seg.name}`,
        value: seg.growthPct,
        text: `${seg.growthPct > 0 ? '+' : ''}${seg.growthPct.toFixed(1)}%`,
        unit: 'pct',
      }
    }
  })

  geographies.forEach((geo, i) => {
    data.facts[`ch2.geo.${i}`] = {
      id: `ch2.geo.${i}`,
      label: `Region share: ${geo.name}`,
      value: geo.sharePct,
      text: `${geo.sharePct.toFixed(1)}%`,
      unit: 'pct',
    }
  })

  peers.forEach((p, i) => {
    if (p.forwardPe != null) {
      data.facts[`ch6.peer.${i}.pe`] = {
        id: `ch6.peer.${i}.pe`,
        label: `Peer ${p.name} Forward P/E`,
        value: p.forwardPe,
        text: `${p.forwardPe.toFixed(1)}x`,
        unit: 'x',
      }
    }
    if (p.evEbitda != null) {
      data.facts[`ch6.peer.${i}.ev_ebitda`] = {
        id: `ch6.peer.${i}.ev_ebitda`,
        label: `Peer ${p.name} EV/EBITDA`,
        value: p.evEbitda,
        text: `${p.evEbitda.toFixed(1)}x`,
        unit: 'x',
      }
    }
  })

  data.enrichment = {
    sourcesUsed: [...new Set(sourcesUsed)],
    peers,
    earningsCallHighlights,
    secRiskHighlights,
    beatMissSummary,
    capitalAllocationNotes,
    moatKiNotes,
  }

  return data
}
