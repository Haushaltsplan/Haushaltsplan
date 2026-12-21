/** SEC 10-K / DEF 14A — Segmente, Pension/Lease, CEO-Vergütung (Heuristik). */

import 'server-only'

import type { SecSegmentEintrag, SecStrukturPaket } from '@/lib/portfolio-analyse/fundamentaldaten-erweitert-types'
import { ladeLesbarenBerichtText } from '@/lib/portfolio-analyse/sec-edgar-bericht-text-server'
import { ladeCompanyFactsJson } from '@/lib/portfolio-analyse/sec-edgar-companyfacts-server'
import { cikFuerTicker, ladeSecSubmissionsRecent, secFetch } from '@/lib/portfolio-analyse/sec-edgar-common-server'
import { extrahiereAlleDetailBloeckeAus10kHtml } from '@/lib/portfolio-analyse/sec-edgar-detail-extraktion'
import {
  extrahiereBeideSegmentartenAus10kHtml,
  extrahiereSegmenteAus10kHtml,
  segmentHinweisFuerErgebnis,
} from '@/lib/portfolio-analyse/sec-edgar-segment-extraktion'
import { htmlZuFliesstext } from '@/lib/html/text-aus-html'

const CACHE_MS = 24 * 60 * 60 * 1000
const cache = new Map<string, { at: number; data: SecStrukturPaket | null }>()

/** Nur Treffer mit expliziter Einheit (million/billion/thousand) — verhindert einheitslose Tabellen-Artefakte. */
function parseMioUsd(text: string, patterns: RegExp[]): number | null {
  for (const re of patterns) {
    const m = text.match(re)
    if (!m?.[1] || !m[2]) continue
    const raw = m[1].replace(/,/g, '').trim()
    let n = Number(raw)
    if (!Number.isFinite(n) || n <= 0) continue
    const unit = m[2].toLowerCase()
    if (/billion|milliard|mrd/i.test(unit)) n *= 1_000
    else if (/thousand|tausend/i.test(unit)) n /= 1_000
    return Math.round(n * 10) / 10
  }
  return null
}

function extrahiereNeuestenXbrlInstantMio(
  facts: Awaited<ReturnType<typeof ladeCompanyFactsJson>>,
  tags: string[],
): number | null {
  if (!facts?.facts) return null
  for (const tag of tags) {
    for (const ns of ['us-gaap', 'ifrs-full'] as const) {
      const units = (facts.facts as Record<string, Record<string, { units?: Record<string, Array<{ end?: string; start?: string; val?: number; form?: string; fp?: string; filed?: string }>> }>>)[ns]?.[tag]?.units
      if (!units) continue
      let best: { end: string; filed: string; val: number } | null = null
      for (const [unit, liste] of Object.entries(units)) {
        if (!/^[A-Z]{3}$/.test(unit)) continue
        for (const e of liste ?? []) {
          if (e.start || !e.end || e.val == null || !Number.isFinite(e.val)) continue
          if (e.form && !/^(10-K|10-K\/A|20-F|20-F\/A|40-F|40-F\/A)$/.test(e.form)) continue
          const filed = e.filed ?? e.end
          if (!best || e.end > best.end || (e.end === best.end && filed > best.filed)) {
            best = { end: e.end, filed, val: e.val }
          }
        }
      }
      if (best) return Math.round((Math.abs(best.val) / 1_000_000) * 10) / 10
    }
  }
  return null
}

function bereinigeSegmenteGegenUmsatz(
  segs: SecSegmentEintrag[],
  umsatzMio: number | null,
): SecSegmentEintrag[] {
  if (segs.length === 0 || umsatzMio == null || !(umsatzMio > 0)) return segs
  let work = segs
  let sum = work.reduce((s, x) => s + (x.umsatzMio ?? 0), 0)
  if (sum <= 0) return work
  let ratio = sum / umsatzMio
  if (ratio >= 650 && ratio <= 1350) {
    work = work.map((s) => ({
      ...s,
      umsatzMio: s.umsatzMio != null ? Math.round((s.umsatzMio / 1000) * 10) / 10 : null,
    }))
    sum = work.reduce((s, x) => s + (x.umsatzMio ?? 0), 0)
    ratio = sum / umsatzMio
  }
  if (ratio < 0.65 || ratio > 1.35) return []
  return work
}

function extrahiereCeoVerguetung(text: string): { usd: number | null; jahr: number | null } {
  const fenster = text.slice(0, 120_000)
  const ceoBlock = fenster.match(/chief executive officer[\s\S]{0,2500}/i)?.[0] ?? fenster
  const totalRe = /total\s*\$?\s*([\d,]+)/i.exec(ceoBlock)
  if (totalRe) {
    const n = Number(totalRe[1].replace(/,/g, ''))
    if (Number.isFinite(n) && n > 100_000) return { usd: n, jahr: null }
  }
  const compRe = /\$\s*([\d,]{6,})/g
  let best = 0
  let cm: RegExpExecArray | null
  while ((cm = compRe.exec(ceoBlock)) !== null) {
    const n = Number(cm[1].replace(/,/g, ''))
    if (n > best) best = n
  }
  const jahrM = /(20\d{2})/.exec(fenster.slice(0, 5000))
  return { usd: best > 0 ? best : null, jahr: jahrM ? parseInt(jahrM[1], 10) : null }
}

async function ladeProxyText(
  cik: number,
  accession: string,
  primaryDocument: string,
): Promise<string> {
  const accPath = accession.replace(/-/g, '')
  const url = `https://www.sec.gov/Archives/edgar/data/${cik}/${accPath}/${primaryDocument}`
  const res = await secFetch(url)
  if (!res.ok) return ''
  const html = await res.text()
  return htmlZuFliesstext(html).slice(0, 200_000)
}

async function neuestesFiling(
  cik: number,
  formular: string,
): Promise<{ accession: string; primaryDocument: string; reportDate: string | null } | null> {
  const recent = await ladeSecSubmissionsRecent(cik)
  if (!recent?.form?.length) return null

  for (let i = 0; i < recent.form.length; i++) {
    if (recent.form[i] !== formular) continue
    const accession = recent.accessionNumber?.[i]
    const doc = recent.primaryDocument?.[i]
    if (!accession || !doc) continue
    return { accession, primaryDocument: doc, reportDate: recent.reportDate?.[i] ?? null }
  }
  return null
}

export async function ladeSecStrukturExtraktion(ticker: string): Promise<SecStrukturPaket | null> {
  const sym = ticker.trim().toUpperCase()
  if (!sym || sym.includes('.')) return null

  const hit = cache.get(sym)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data

  let cik: number | null
  try {
    cik = await cikFuerTicker(sym)
  } catch {
    cik = null
  }
  if (!cik) {
    cache.set(sym, { at: Date.now(), data: null })
    return null
  }

  try {
    const [filing10k, filing20f, filingProxy, facts] = await Promise.all([
      neuestesFiling(cik, '10-K'),
      neuestesFiling(cik, '20-F'),
      neuestesFiling(cik, 'DEF 14A'),
      ladeCompanyFactsJson(cik),
    ])

    // ASML u. a. Foreign Issuers: 20-F statt 10-K
    const filingJahres = filing10k ?? filing20f
    const formularLabel = filing10k ? '10-K' : '20-F'

    let text10k = ''
    let html10k = ''
    let textProxy = ''
    if (filingJahres) {
      const bericht = await ladeLesbarenBerichtText(
        cik,
        filingJahres.accession,
        formularLabel,
        filingJahres.primaryDocument,
      )
      text10k = bericht?.text ?? ''
      if (bericht?.url) {
        const hres = await secFetch(bericht.url)
        html10k = hres.ok ? await hres.text() : ''
      }
    }
    if (filingProxy) {
      textProxy = await ladeProxyText(cik, filingProxy.accession, filingProxy.primaryDocument)
    }

    const segmentErgebnis = html10k ? extrahiereSegmenteAus10kHtml(html10k) : { segmente: [], art: null, quelle: null }
    const beide = html10k
      ? extrahiereBeideSegmentartenAus10kHtml(html10k)
      : { produkt: { segmente: [], art: null, quelle: null }, geo: { segmente: [], art: null, quelle: null } }

    const detailBloecke = html10k ? extrahiereAlleDetailBloeckeAus10kHtml(html10k) : []
    const umsatzDetailKat = detailBloecke.find((d) => d.def.id === 'umsatz_detail')
    const umsatzDetailJahr = umsatzDetailKat?.jahre.sort((a, b) => b.jahr - a.jahr)[0]

    const mapSeg = (liste: typeof segmentErgebnis.segmente): SecSegmentEintrag[] =>
      liste.map((s) => ({
        name: s.name,
        umsatzMio: s.umsatzMio,
        anteilPct: s.anteilPct,
      }))

    const latestRevMio = (() => {
      if (!facts?.facts) return null
      const tags = ['RevenueFromContractWithCustomerExcludingAssessedTax', 'Revenues', 'SalesRevenueNet']
      for (const tag of tags) {
        const units = facts.facts['us-gaap']?.[tag]?.units
        if (!units) continue
        let best: { end: string; filed: string; val: number } | null = null
        for (const [u, liste] of Object.entries(units)) {
          if (!/^[A-Z]{3}$/.test(u)) continue
          for (const e of liste ?? []) {
            if (!e.start || !e.end || e.val == null || !Number.isFinite(e.val)) continue
            const tage = (Date.parse(e.end) - Date.parse(e.start)) / 86_400_000
            if (tage < 330 || tage > 400) continue
            if (e.form && !/^(10-K|10-K\/A|20-F|20-F\/A)$/.test(e.form)) continue
            const filed = e.filed ?? e.end
            if (!best || e.end > best.end || (e.end === best.end && filed > best.filed)) {
              best = { end: e.end, filed, val: e.val }
            }
          }
        }
        if (best) return Math.round((best.val / 1_000_000) * 10) / 10
      }
      return null
    })()

    const segmente = bereinigeSegmenteGegenUmsatz(
      mapSeg(
        umsatzDetailJahr && umsatzDetailJahr.segmente.length >= 2
          ? umsatzDetailJahr.segmente
          : segmentErgebnis.segmente,
      ),
      latestRevMio,
    )
    const segmenteProdukt = bereinigeSegmenteGegenUmsatz(mapSeg(beide.produkt.segmente), latestRevMio)
    const segmenteGeo = bereinigeSegmenteGegenUmsatz(mapSeg(beide.geo.segmente), latestRevMio)

    // Pension & Lease primär aus XBRL CompanyFacts (exakte Roh-USD statt einheitsloser Regex-Treffer)
    const pensionXbrl = extrahiereNeuestenXbrlInstantMio(facts, [
      'DefinedBenefitPlanBenefitObligation',
      'DefinedBenefitPlanPensionPlansWithAccumulatedBenefitObligationsInExcessOfPlanAssetsAggregateProjectedBenefitObligation',
      'PensionAndOtherPostretirementDefinedBenefitPlansLiabilitiesCurrentAndNoncurrent',
    ])
    const leaseGesamtXbrl = extrahiereNeuestenXbrlInstantMio(facts, ['OperatingLeaseLiability'])
    const leaseLtXbrl = extrahiereNeuestenXbrlInstantMio(facts, ['OperatingLeaseLiabilityNoncurrent'])
    const leaseStXbrl = extrahiereNeuestenXbrlInstantMio(facts, ['OperatingLeaseLiabilityCurrent'])
    const leaseXbrl =
      leaseGesamtXbrl ??
      (leaseLtXbrl != null || leaseStXbrl != null
        ? Math.round(((leaseLtXbrl ?? 0) + (leaseStXbrl ?? 0)) * 10) / 10
        : null)

    const pension =
      pensionXbrl ??
      (text10k
        ? parseMioUsd(text10k, [
            /projected benefit obligation[^$\d]{0,60}\$?\s*([\d,]+(?:\.\d+)?)\s*(thousand|million|billion)/i,
            /pension\s+obligation[s]?[^$\d]{0,60}\$?\s*([\d,]+(?:\.\d+)?)\s*(thousand|million|billion)/i,
          ])
        : null)
    const lease =
      leaseXbrl ??
      (text10k
        ? parseMioUsd(text10k, [
            /lease\s+liabilit(?:y|ies)[^$\d]{0,60}\$?\s*([\d,]+(?:\.\d+)?)\s*(thousand|million|billion)/i,
            /operating lease[^$\d]{0,80}\$?\s*([\d,]+(?:\.\d+)?)\s*(thousand|million|billion)/i,
          ])
        : null)
    const ceo = textProxy ? extrahiereCeoVerguetung(textProxy) : { usd: null, jahr: null }

    const data: SecStrukturPaket = {
      segmente,
      segmenteProdukt,
      segmenteGeo,
      segmentHinweis: segmentHinweisFuerErgebnis(segmentErgebnis),
      segmentArt: segmentErgebnis.art,
      pensionVerpflichtungMio: pension,
      leaseVerpflichtungMio: lease,
      ceoVerguetungUsd: ceo.usd,
      proxyJahr: ceo.jahr,
      berichtJahr: filingJahres?.reportDate ? parseInt(filingJahres.reportDate.slice(0, 4), 10) : null,
      quelle: 'sec_edgar',
    }

    if (
      segmente.length === 0 &&
      segmenteProdukt.length === 0 &&
      segmenteGeo.length === 0 &&
      pension == null &&
      lease == null &&
      ceo.usd == null
    ) {
      cache.set(sym, { at: Date.now(), data: null })
      return null
    }

    cache.set(sym, { at: Date.now(), data })
    return data
  } catch {
    cache.set(sym, { at: Date.now(), data: null })
    return null
  }
}
