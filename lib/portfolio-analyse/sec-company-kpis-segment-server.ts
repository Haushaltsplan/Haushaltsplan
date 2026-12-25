/**
 * Ebene A (100 % deterministisch, 0 €): Segment-Profitabilität (Umsatz, Operating Income, Marge %)
 * aus SEC 10-K (jährlich) und 10-Q (quartalsweise), inkl. Fiskaljahr-Normalisierung,
 * HTML-Fallback, Q4-Ableitung (`FY − (Q1 + Q2 + Q3)`) und YoY-Wachstum.
 */

import type {
  SecSegmentProfitabilitaetEintrag,
  SecSegmentProfitabilitaetPeriode,
} from '@/lib/portfolio-analyse/sec-company-kpis-types'
import { extrahiereSegmentProfitabilitaetAusIxbrl } from '@/lib/portfolio-analyse/sec-edgar-ixbrl-dimensionen'
import {
  extrahiereOperatingIncomeHistorieAus10kHtml,
  extrahiereSegmentHistorieAus10kHtml,
} from '@/lib/portfolio-analyse/sec-edgar-segment-extraktion'
import { segmentNamenPassen } from '@/lib/portfolio-analyse/segment-margen-hilfen'

const GEO_ONLY_SEG_RE =
  /^(?:united\s+states|u\.?s\.?a?\.?|other\s+countries|non[- ]?u\.?s\.?|international|americas|north\s+america|south\s+america|latin\s+america|emea|apac|asia[- ]pacific|europe|asia|middle\s+east|africa|rest\s+of\s+(?:the\s+)?world|domestic|foreign|other\s+americas)$/i

function istGeoNurSegment(name: string): boolean {
  return GEO_ONLY_SEG_RE.test(name.trim())
}

export type SecFilingHtmlEintrag = {
  formular: '10-K' | '10-Q'
  accession: string
  reportDate: string | null
  filingDate: string | null
  label: string
  html: string
}

export type PeriodenSchluessel = {
  periodenKey: string
  label: string
  fiskalJahr: number
  quartal: 1 | 2 | 3 | 4 | null
}

/**
 * Normalisiert ein Periodenende-Datum (`YYYY-MM-DD`) auf das korrekte Geschäftsjahr
 * und Fiskalquartal für beliebige Geschäftsjahres-Endmonate (z. B. Dez=12, Mai=5 bei CTAS).
 */
export function periodenSchluesselFuerDatum(
  endDate: string,
  fyEndMonth: number,
  modus: 'jahr' | 'quartal',
): PeriodenSchluessel | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(endDate.trim())
  if (!m) return null
  const year = parseInt(m[1]!, 10)
  const month = parseInt(m[2]!, 10)
  const fyEnd = fyEndMonth >= 1 && fyEndMonth <= 12 ? fyEndMonth : 12

  // Welches Geschäftsjahr enthält dieses Monatsende?
  // Bei fyEnd=12: Monat 1..12 → FY = year.
  // Bei fyEnd=5 (z. B. CTAS): Jun 2025..May 2026 → FY2026 (d. h. month > fyEnd → year + 1).
  // Wenn ein 52/53-Wochen-Jahr am 1.–5. Tag des Folgemonats endet, ziehen wir 10 Tage ab.
  const day = parseInt(m[3]!, 10)
  let adjYear = year
  let adjMonth = month
  if (day <= 6) {
    adjMonth -= 1
    if (adjMonth <= 0) {
      adjMonth = 12
      adjYear -= 1
    }
  }

  const fiskalJahr = adjMonth > fyEnd ? adjYear + 1 : adjYear

  if (modus === 'jahr') {
    return {
      periodenKey: `FY${fiskalJahr}`,
      label: `GJ ${fiskalJahr}`,
      fiskalJahr,
      quartal: null,
    }
  }

  // Offset in Monaten seit Start des Geschäftsjahres (0..11)
  const startMonth = (fyEnd % 12) + 1
  const offset = (adjMonth - startMonth + 12) % 12
  const quartal = (Math.floor(offset / 3) + 1) as 1 | 2 | 3 | 4
  const label =
    fyEnd === 12
      ? `Q${quartal} ${fiskalJahr}`
      : `Q${quartal} FY${String(fiskalJahr).slice(-2)}`

  return {
    periodenKey: `FY${fiskalJahr}-Q${quartal}`,
    label,
    fiskalJahr,
    quartal,
  }
}

/** Ermittelt den dominierenden Geschäftsjahres-Endmonat aus 10-K Report-Dates (Default: 12). */
export function erkenneFyEndMonth(reportDates10k: (string | null | undefined)[]): number {
  const counts = new Map<number, number>()
  for (const iso of reportDates10k) {
    if (!iso) continue
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim())
    if (!m) continue
    let month = parseInt(m[2]!, 10)
    const day = parseInt(m[3]!, 10)
    if (day <= 6) month = month === 1 ? 12 : month - 1
    if (month >= 1 && month <= 12) {
      counts.set(month, (counts.get(month) ?? 0) + 1)
    }
  }
  if (counts.size === 0) return 12
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]![0]
}

function normSegName(name: string): string {
  return name
    .toLowerCase()
    .replace(/&amp;/g, 'and')
    .replace(/\band\b/g, 'and')
    .replace(/[^a-z0-9]+/g, '')
    .trim()
}

function runde1(n: number): number {
  return Math.round(n * 10) / 10
}

function berechneMarge(rev: number | null, oi: number | null): number | null {
  if (rev == null || rev <= 0 || oi == null) return null
  const m = (oi / rev) * 100
  if (!Number.isFinite(m) || m < -300 || m > 100) return null
  return runde1(m)
}

function berechneYoy(aktuell: number | null, vorjahr: number | null): number | null {
  if (aktuell == null || vorjahr == null || Math.abs(vorjahr) < 0.1) return null
  // Bei Vorzeichenwechsel ist prozentuale YoY-Zahl irreführend
  if (aktuell * vorjahr < 0) return null
  const pct = ((aktuell - vorjahr) / Math.abs(vorjahr)) * 100
  if (!Number.isFinite(pct) || Math.abs(pct) > 2000) return null
  return runde1(pct)
}

function ergaenzeAnteileUndYoy(
  perioden: SecSegmentProfitabilitaetPeriode[],
  modus: 'jahr' | 'quartal',
): SecSegmentProfitabilitaetPeriode[] {
  const sorted = [...perioden].sort((a, b) => a.periodenKey.localeCompare(b.periodenKey))
  const byKey = new Map(sorted.map((p) => [p.periodenKey, p]))

  return sorted.map((p) => {
    const prevKey =
      modus === 'jahr'
        ? `FY${p.fiskalJahr - 1}`
        : `FY${p.fiskalJahr - 1}-Q${p.quartal}`
    const prev = byKey.get(prevKey)
    const prevBySeg = new Map(
      (prev?.segmente ?? []).map((s) => [normSegName(s.name), s]),
    )
    const gesamtRev = p.segmente.reduce(
      (sum, s) => sum + (s.umsatzMio != null && s.umsatzMio > 0 ? s.umsatzMio : 0),
      0,
    )

    const segmente: SecSegmentProfitabilitaetEintrag[] = p.segmente.map((s) => {
      const prevSeg = prevBySeg.get(normSegName(s.name))
      return {
        ...s,
        margePct: s.margePct ?? berechneMarge(s.umsatzMio, s.operatingIncomeMio),
        anteilUmsatzPct:
          gesamtRev > 0 && s.umsatzMio != null && s.umsatzMio > 0
            ? runde1((s.umsatzMio / gesamtRev) * 100)
            : null,
        yoyUmsatzPct: berechneYoy(s.umsatzMio, prevSeg?.umsatzMio ?? null),
        yoyOiPct: berechneYoy(s.operatingIncomeMio, prevSeg?.operatingIncomeMio ?? null),
      }
    })
    return { ...p, segmente }
  })
}

function mergeSegmentListe(
  alt: SecSegmentProfitabilitaetEintrag[],
  neu: SecSegmentProfitabilitaetEintrag[],
): SecSegmentProfitabilitaetEintrag[] {
  const map = new Map<string, SecSegmentProfitabilitaetEintrag>()
  for (const s of alt) map.set(normSegName(s.name), s)
  for (const s of neu) {
    const k = normSegName(s.name)
    const prev = map.get(k)
    if (!prev) {
      map.set(k, s)
    } else {
      const umsatzMio = s.umsatzMio ?? prev.umsatzMio
      const operatingIncomeMio = s.operatingIncomeMio ?? prev.operatingIncomeMio
      const grossProfitMio = s.grossProfitMio ?? prev.grossProfitMio ?? null
      const ebene =
        prev.ebene === 'segment' || s.ebene === 'segment'
          ? 'segment'
          : (s.ebene ?? prev.ebene)
      // Neuere, sauberere Bezeichnung bevorzugen (verhindert z. B. "Google revenues" vor "Google Services")
      const newIsGeneric = /\b(?:revenues?|sales)\s*$/i.test(s.name.trim())
      const prevIsGeneric = /\b(?:revenues?|sales)\s*$/i.test(prev.name.trim())
      const chosenName = newIsGeneric && !prevIsGeneric ? prev.name : s.name.trim() || prev.name
      map.set(k, {
        ...prev,
        name: chosenName,
        umsatzMio,
        operatingIncomeMio,
        margePct: berechneMarge(umsatzMio, operatingIncomeMio),
        ...(grossProfitMio != null
          ? {
              grossProfitMio,
              grossMarginPct: berechneMarge(umsatzMio, grossProfitMio),
            }
          : {}),
        ...(ebene ? { ebene } : {}),
        ...(s.parentSegment ?? prev.parentSegment
          ? { parentSegment: s.parentSegment ?? prev.parentSegment }
          : {}),
      })
    }
  }
  return [...map.values()].sort((a, b) => (b.umsatzMio ?? 0) - (a.umsatzMio ?? 0))
}

function baueSegmenteAusHtmlFallback(
  html: string,
): Map<number, SecSegmentProfitabilitaetEintrag[]> {
  const revHist = extrahiereSegmentHistorieAus10kHtml(html).produkt?.jahre ?? []
  const oiHist = extrahiereOperatingIncomeHistorieAus10kHtml(html)
  const out = new Map<number, SecSegmentProfitabilitaetEintrag[]>()

  for (const j of revHist) {
    const segs: SecSegmentProfitabilitaetEintrag[] = j.segmente
      .filter((s) => !istGeoNurSegment(s.name))
      .map((s) => ({
        name: s.name,
        umsatzMio: s.umsatzMio ?? null,
        operatingIncomeMio: s.operatingIncomeMio ?? null,
        margePct: s.margePct ?? berechneMarge(s.umsatzMio ?? null, s.operatingIncomeMio ?? null),
        yoyUmsatzPct: null,
        yoyOiPct: null,
        anteilUmsatzPct: s.anteilPct ?? null,
        ebene: 'segment',
      }))
    if (segs.length >= 2) out.set(j.jahr, segs)
  }

  for (const j of oiHist) {
    const prev = out.get(j.jahr) ?? []
    const oiSegs: SecSegmentProfitabilitaetEintrag[] = j.segmente
      .filter((s) => !istGeoNurSegment(s.name))
      .map((s) => ({
        name: s.name,
        umsatzMio: null,
        operatingIncomeMio: s.operatingIncomeMio ?? s.umsatzMio ?? null,
        margePct: null,
        yoyUmsatzPct: null,
        yoyOiPct: null,
        anteilUmsatzPct: null,
        ebene: 'segment',
      }))
    if (prev.length > 0 && oiSegs.length > 0) {
      const merged = prev.map((p) => {
        const hit = oiSegs.find((o) => segmentNamenPassen(o.name, p.name))
        if (!hit || hit.operatingIncomeMio == null) return p
        const oi = p.operatingIncomeMio ?? hit.operatingIncomeMio
        return {
          ...p,
          operatingIncomeMio: oi,
          margePct: berechneMarge(p.umsatzMio, oi),
        }
      })
      const matchCount = oiSegs.filter((o) =>
        prev.some((p) => segmentNamenPassen(o.name, p.name)),
      ).length
      if (matchCount >= 2) {
        out.set(j.jahr, merged)
      }
    }
  }
  return out
}

function stripTagsSimple(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#8211;|&ndash;|&#8212;|&mdash;|&#8722;|&minus;/gi, '-')
    .replace(/\s+/g, ' ')
    .trim()
}

function parseTableNumMio(raw: string, scaleToMio: number): number | null {
  const cleaned = raw
    .replace(/[$,\s]/g, '')
    .replace(/[−–—]/g, '-')
    .trim()
  if (!cleaned || cleaned === '-' || cleaned === '—') return null
  const paren = /^\(([\d.]+)\)$/.exec(cleaned)
  const val = paren ? -parseFloat(paren[1]!) : parseFloat(cleaned)
  if (!Number.isFinite(val)) return null
  return runde1(val * scaleToMio)
}

/**
 * Deterministischer HTML-Fallback für Pre-2019 10-Q Segment-Tabellen.
 * Strikt nur Tabellen mit "Three Months Ended" — nimmt ausschließlich den ersten Wert (= Einzelquartal).
 */
function baueQuartalsSegmenteAus10qHtmlFallback(
  html: string,
  reportDate: string | null,
): SecSegmentProfitabilitaetEintrag[] {
  if (!reportDate || html.length < 2_000) return []
  const clean = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')

  const revByName = new Map<string, number>()
  const oiByName = new Map<string, number>()
  const gpByName = new Map<string, number>()

  for (const tm of clean.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
    const inner = tm[1]!
    if (/<table\b/i.test(inner)) continue
    const before = stripTagsSimple(clean.slice(Math.max(0, tm.index - 500), tm.index))
    const plain = stripTagsSimple(inner)
    const combined = `${before}\n${plain}`
    if (!/three\s+months?\s+ended/i.test(combined)) continue
    if (
      !/\b(?:reportable\s+segments?|segment\s+(?:reporting|information|results?|operating|revenues?)|revenues?\s+by\s+segment)\b/i.test(
        combined,
      )
    ) {
      continue
    }
    // Niemals Konzern-GuV (Income Statement) als Segment-Tabelle interpretieren!
    if (
      /\b(?:income\s+before\s+income\s+taxes|income\s+from\s+continuing\s+operations|discontinued\s+operations|selling\s+and\s+administrative|provision\s+for\s+income\s+taxes|basic\s+earnings\s+per\s+share|diluted\s+earnings\s+per\s+share|weighted[- ]average\s+shares)\b/i.test(
        plain,
      )
    ) {
      continue
    }
    const scaleToMio = /\bin\s+thousands\b/i.test(combined)
      ? 0.001
      : /\bin\s+billions\b/i.test(combined)
        ? 1000
        : 1

    let section: 'none' | 'rev' | 'oi' | 'gp' = 'none'
    if (/\bsegment\s+(?:operating\s+income|profit)\b/i.test(before) && !/\brevenue/i.test(before)) {
      section = 'oi'
    } else if (/\bsegment\s+revenues?\b|\brevenues?\s+by\s+segment\b/i.test(before)) {
      section = 'rev'
    }

    for (const rm of inner.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells = [...rm[1]!.matchAll(/<(?:td|th)\b[^>]*>([\s\S]*?)<\/(?:td|th)>/gi)]
        .map((c) => stripTagsSimple(c[1]!))
        .filter((c) => c && c !== '$')
      if (cells.length === 0) continue
      const label = cells[0]!.trim()
      if (/^(?:three|six|nine)\s+months?\s+ended/i.test(label)) continue
      if (/revenues?\s*:?$/i.test(label) && cells.length <= 2) {
        section = 'rev'
        continue
      }
      if (/operating\s+(?:income|profit)(?:\s*\(loss\))?\s*:?$/i.test(label) && cells.length <= 2) {
        section = 'oi'
        continue
      }
      if (/gross\s+profit\s*:?$/i.test(label) && cells.length <= 2) {
        section = 'gp'
        continue
      }
      if (section === 'none' || cells.length < 2) continue
      if (label.length < 3 || label.length > 55) continue
      // Reine Jahreszahlen, Zahlen oder Prozentzeilen sind niemals Segmentnamen
      if (/^[\d.,\s$%()–—-]+$/.test(label) || !/[a-zA-Z]{3,}/.test(label)) continue
      if (
        /\b(?:total|consolidated|eliminations?|unallocated|corporate|reconcil|intersegment|percent|margin|change|assets|depreciation|amortization|capital\s+expenditure|interest|income\s+tax|net\s+income|other\s+segment\s+items|hedging|cost\s+of\b|selling\s+and\s+admin|income\s+before|continuing\s+operations|discontinued\s+operations|gain\s+on\s+sale|loss\s+on\s+sale|integration\s+expenses?|transaction\s+(?:and\s+integration\s+)?expenses?|operating\s+profit|u\.?s\.?\s+revenue|international\s+revenue)\b/i.test(
          label,
        )
      ) {
        continue
      }
      if (/^other$/i.test(label)) continue
      if (istGeoNurSegment(label)) continue

      // Nur den ERSTEN numerischen Wert nehmen (= aktuelles "Three Months Ended" Quartal links)
      let firstVal: number | null = null
      for (const c of cells.slice(1)) {
        if (/%/.test(c)) continue
        const n = parseTableNumMio(c, scaleToMio)
        if (n != null) {
          firstVal = n
          break
        }
      }
      if (firstVal == null) continue
      if (section === 'rev' && firstVal > 0 && !revByName.has(label)) {
        revByName.set(label, firstVal)
      } else if (section === 'oi' && !oiByName.has(label)) {
        oiByName.set(label, firstVal)
      } else if (section === 'gp' && firstVal >= 0 && !gpByName.has(label)) {
        gpByName.set(label, firstVal)
      }
    }
  }

  if (revByName.size < 2 && oiByName.size < 2) return []
  const out: SecSegmentProfitabilitaetEintrag[] = []
  for (const name of revByName.keys()) {
    const rev = revByName.get(name) ?? null
    let oi = oiByName.get(name) ?? null
    if (oi == null) {
      for (const [k, v] of oiByName) {
        if (segmentNamenPassen(k, name)) {
          oi = v
          break
        }
      }
    }
    let gp = gpByName.get(name) ?? null
    if (gp == null) {
      for (const [k, v] of gpByName) {
        if (segmentNamenPassen(k, name)) {
          gp = v
          break
        }
      }
    }
    out.push({
      name,
      umsatzMio: rev,
      operatingIncomeMio: oi,
      margePct: berechneMarge(rev, oi),
      ...(gp != null ? { grossProfitMio: gp, grossMarginPct: berechneMarge(rev, gp) } : {}),
      yoyUmsatzPct: null,
      yoyOiPct: null,
      anteilUmsatzPct: null,
      ebene: 'segment',
    })
  }
  return out.length >= 2 ? out : []
}

function leiteQ4AusJahrUndQuartalenAb(
  jahrPerioden: SecSegmentProfitabilitaetPeriode[],
  quartalPerioden: SecSegmentProfitabilitaetPeriode[],
  fyEndMonth: number,
): SecSegmentProfitabilitaetPeriode[] {
  const qByKey = new Map(quartalPerioden.map((p) => [p.periodenKey, p]))
  const ergebnis = [...quartalPerioden]

  for (const fy of jahrPerioden) {
    const q4Key = `FY${fy.fiskalJahr}-Q4`
    if (qByKey.has(q4Key)) continue
    const q1 = qByKey.get(`FY${fy.fiskalJahr}-Q1`)
    const q2 = qByKey.get(`FY${fy.fiskalJahr}-Q2`)
    const q3 = qByKey.get(`FY${fy.fiskalJahr}-Q3`)
    if (!q1 || !q2 || !q3) continue

    const q4Segs: SecSegmentProfitabilitaetEintrag[] = []
    for (const sFy of fy.segmente) {
      const k = normSegName(sFy.name)
      const s1 = q1.segmente.find((x) => normSegName(x.name) === k)
      const s2 = q2.segmente.find((x) => normSegName(x.name) === k)
      const s3 = q3.segmente.find((x) => normSegName(x.name) === k)
      if (!s1 || !s2 || !s3) continue

      let rev4: number | null = null
      if (sFy.umsatzMio != null && s1.umsatzMio != null && s2.umsatzMio != null && s3.umsatzMio != null) {
        const calc = sFy.umsatzMio - (s1.umsatzMio + s2.umsatzMio + s3.umsatzMio)
        if (calc >= -0.5 && (sFy.umsatzMio <= 0 || calc < sFy.umsatzMio * 0.65)) {
          rev4 = runde1(Math.max(0, calc))
        }
      }

      let oi4: number | null = null
      if (
        sFy.operatingIncomeMio != null &&
        s1.operatingIncomeMio != null &&
        s2.operatingIncomeMio != null &&
        s3.operatingIncomeMio != null
      ) {
        const calc =
          sFy.operatingIncomeMio -
          (s1.operatingIncomeMio + s2.operatingIncomeMio + s3.operatingIncomeMio)
        if (Number.isFinite(calc)) oi4 = runde1(calc)
      }

      let gp4: number | null = null
      if (
        sFy.grossProfitMio != null &&
        s1.grossProfitMio != null &&
        s2.grossProfitMio != null &&
        s3.grossProfitMio != null
      ) {
        const calc =
          sFy.grossProfitMio - (s1.grossProfitMio + s2.grossProfitMio + s3.grossProfitMio)
        if (Number.isFinite(calc)) gp4 = runde1(calc)
      }

      if (rev4 != null || oi4 != null || gp4 != null) {
        q4Segs.push({
          name: sFy.name,
          umsatzMio: rev4,
          operatingIncomeMio: oi4,
          margePct: berechneMarge(rev4, oi4),
          ...(gp4 != null
            ? { grossProfitMio: gp4, grossMarginPct: berechneMarge(rev4, gp4) }
            : {}),
          ...(sFy.ebene ? { ebene: sFy.ebene } : {}),
          ...(sFy.parentSegment ? { parentSegment: sFy.parentSegment } : {}),
          yoyUmsatzPct: null,
          yoyOiPct: null,
          anteilUmsatzPct: null,
          abgeleitet: true,
        })
      }
    }

    if (q4Segs.length >= 2) {
      const label =
        fyEndMonth === 12
          ? `Q4 ${fy.fiskalJahr}`
          : `Q4 FY${String(fy.fiskalJahr).slice(-2)}`
      ergebnis.push({
        periodenKey: q4Key,
        label,
        endDate: fy.endDate,
        fiskalJahr: fy.fiskalJahr,
        quartal: 4,
        quelleFiling: `Abgeleitet (10-K FY${fy.fiskalJahr} − Q1–Q3)`,
        segmente: q4Segs,
      })
    }
  }
  return ergebnis
}

/**
 * Baut Ebene A (Segment-Umsätze, Operating Income & Margen %) aus geladenen 10-K & 10-Q HTML-Dateien.
 * Neueste Filings haben Vorrang bei überlappenden Vergleichsperioden (Restatements).
 */
export function baueSegmentProfitabilitaetAusFilings(
  filings: SecFilingHtmlEintrag[],
  fyEndMonth: number,
): {
  segmenteJahr: SecSegmentProfitabilitaetPeriode[]
  segmenteQuartal: SecSegmentProfitabilitaetPeriode[]
} {
  // Älteste zuerst verarbeiten → neuere Filings überschreiben bei Restatements
  const chronologisch = [...filings].sort((a, b) =>
    (a.filingDate ?? a.reportDate ?? '').localeCompare(b.filingDate ?? b.reportDate ?? ''),
  )

  const jahrMap = new Map<string, SecSegmentProfitabilitaetPeriode>()
  const quartalMap = new Map<string, SecSegmentProfitabilitaetPeriode>()

  for (const f of chronologisch) {
    if (f.html.length < 2_000) continue

    if (f.formular === '10-K') {
      const ix = extrahiereSegmentProfitabilitaetAusIxbrl(f.html, 'jahr')
      for (const p of ix) {
        const keyInfo = periodenSchluesselFuerDatum(p.endDate, fyEndMonth, 'jahr')
        if (!keyInfo) continue
        const neuSegs: SecSegmentProfitabilitaetEintrag[] = p.segmente.map((s) => ({
          name: s.name,
          umsatzMio: s.umsatzMio,
          operatingIncomeMio: s.operatingIncomeMio,
          margePct: s.margePct,
          ...(s.grossProfitMio != null
            ? { grossProfitMio: s.grossProfitMio, grossMarginPct: s.grossMarginPct ?? null }
            : {}),
          ...(s.ebene ? { ebene: s.ebene } : {}),
          yoyUmsatzPct: null,
          yoyOiPct: null,
          anteilUmsatzPct: null,
        }))
        const prev = jahrMap.get(keyInfo.periodenKey)
        jahrMap.set(keyInfo.periodenKey, {
          ...keyInfo,
          endDate: p.endDate,
          quelleFiling: f.label,
          segmente: prev ? mergeSegmentListe(prev.segmente, neuSegs) : neuSegs,
        })
      }

      // HTML-Fallback für fehlende Jahre oder fehlendes Operating Income
      const hatGenugOi =
        ix.length > 0 && ix.some((p) => p.segmente.some((s) => s.operatingIncomeMio != null))
      if (ix.length === 0 || !hatGenugOi) {
        const fb = baueSegmenteAusHtmlFallback(f.html)
        for (const [jahr, segs] of fb) {
          const periodenKey = `FY${jahr}`
          const prev = jahrMap.get(periodenKey)
          if (!prev) {
            jahrMap.set(periodenKey, {
              periodenKey,
              label: `GJ ${jahr}`,
              endDate: `${jahr}-${String(fyEndMonth).padStart(2, '0')}-28`,
              fiskalJahr: jahr,
              quartal: null,
              quelleFiling: f.label,
              segmente: segs,
            })
          } else {
            const hatPrevOi = prev.segmente.some((s) => s.operatingIncomeMio != null)
            const hatFbOi = segs.some((s) => s.operatingIncomeMio != null)
            if (!hatPrevOi && hatFbOi) {
              jahrMap.set(periodenKey, {
                ...prev,
                segmente: mergeSegmentListe(prev.segmente, segs),
              })
            }
          }
        }
      }
    } else {
      const ix = extrahiereSegmentProfitabilitaetAusIxbrl(f.html, 'quartal')
      for (const p of ix) {
        const keyInfo = periodenSchluesselFuerDatum(p.endDate, fyEndMonth, 'quartal')
        if (!keyInfo || !keyInfo.quartal) continue
        const neuSegs: SecSegmentProfitabilitaetEintrag[] = p.segmente.map((s) => ({
          name: s.name,
          umsatzMio: s.umsatzMio,
          operatingIncomeMio: s.operatingIncomeMio,
          margePct: s.margePct,
          ...(s.grossProfitMio != null
            ? { grossProfitMio: s.grossProfitMio, grossMarginPct: s.grossMarginPct ?? null }
            : {}),
          ...(s.ebene ? { ebene: s.ebene } : {}),
          yoyUmsatzPct: null,
          yoyOiPct: null,
          anteilUmsatzPct: null,
        }))
        const prev = quartalMap.get(keyInfo.periodenKey)
        quartalMap.set(keyInfo.periodenKey, {
          ...keyInfo,
          endDate: p.endDate,
          quelleFiling: f.label,
          segmente: prev ? mergeSegmentListe(prev.segmente, neuSegs) : neuSegs,
        })
      }

      // 10-Q HTML-Fallback für Pre-2019-Quartale oder fehlendes Segment-OI
      const hatIxOi =
        ix.length > 0 && ix.some((p) => p.segmente.some((s) => s.operatingIncomeMio != null))
      if ((ix.length === 0 || !hatIxOi) && f.reportDate) {
        const keyInfo = periodenSchluesselFuerDatum(f.reportDate, fyEndMonth, 'quartal')
        if (keyInfo?.quartal) {
          const fbSegs = baueQuartalsSegmenteAus10qHtmlFallback(f.html, f.reportDate)
          if (fbSegs.length >= 2) {
            const prev = quartalMap.get(keyInfo.periodenKey)
            if (!prev) {
              quartalMap.set(keyInfo.periodenKey, {
                ...keyInfo,
                endDate: f.reportDate,
                quelleFiling: `${f.label} (HTML)`,
                segmente: fbSegs,
              })
            } else if (
              !prev.segmente.some((s) => s.operatingIncomeMio != null) &&
              fbSegs.some((s) => s.operatingIncomeMio != null)
            ) {
              quartalMap.set(keyInfo.periodenKey, {
                ...prev,
                segmente: mergeSegmentListe(prev.segmente, fbSegs),
              })
            }
          }
        }
      }
    }
  }

  const segmenteJahr = ergaenzeAnteileUndYoy([...jahrMap.values()], 'jahr')
  const quartaleMitQ4 = leiteQ4AusJahrUndQuartalenAb(
    segmenteJahr,
    [...quartalMap.values()],
    fyEndMonth,
  )
  const segmenteQuartal = ergaenzeAnteileUndYoy(quartaleMitQ4, 'quartal')

  return { segmenteJahr, segmenteQuartal }
}
