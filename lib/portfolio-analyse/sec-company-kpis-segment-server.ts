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
      map.set(k, {
        ...prev,
        name: prev.name.length >= s.name.length ? prev.name : s.name,
        umsatzMio,
        operatingIncomeMio,
        margePct: berechneMarge(umsatzMio, operatingIncomeMio),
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
    const segs: SecSegmentProfitabilitaetEintrag[] = j.segmente.map((s) => ({
      name: s.name,
      umsatzMio: s.umsatzMio ?? null,
      operatingIncomeMio: s.operatingIncomeMio ?? null,
      margePct: s.margePct ?? berechneMarge(s.umsatzMio ?? null, s.operatingIncomeMio ?? null),
      yoyUmsatzPct: null,
      yoyOiPct: null,
      anteilUmsatzPct: s.anteilPct ?? null,
    }))
    if (segs.length >= 2) out.set(j.jahr, segs)
  }

  for (const j of oiHist) {
    const prev = out.get(j.jahr) ?? []
    const oiSegs: SecSegmentProfitabilitaetEintrag[] = j.segmente.map((s) => ({
      name: s.name,
      umsatzMio: null,
      operatingIncomeMio: s.operatingIncomeMio ?? s.umsatzMio ?? null,
      margePct: null,
      yoyUmsatzPct: null,
      yoyOiPct: null,
      anteilUmsatzPct: null,
    }))
    if (prev.length > 0 && oiSegs.length > 0) {
      // Nur matchen, wenn Namen sich überlappen
      const prevKeys = new Set(prev.map((x) => normSegName(x.name)))
      const matchCount = oiSegs.filter((x) => prevKeys.has(normSegName(x.name))).length
      if (matchCount >= 2) {
        out.set(j.jahr, mergeSegmentListe(prev, oiSegs))
      }
    }
  }
  return out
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

      if (rev4 != null || oi4 != null) {
        q4Segs.push({
          name: sFy.name,
          umsatzMio: rev4,
          operatingIncomeMio: oi4,
          margePct: berechneMarge(rev4, oi4),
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
