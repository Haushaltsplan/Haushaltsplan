/**
 * Deterministische Null-Halluzinations- & Plausibilitäts-Verifikation für Ebene-B-KPIs.
 *
 * Prüft jeden extrahierten Datenpunkt gegen den Original-Tabellentext der SEC-Filings:
 *  - Wörtlicher Zahlen-Match (exakt, ±Skalierung 1.000×, gerundet 0–2 Nachkommastellen)
 *  - YTD-Bleed-Schutz (verwirft Q2/Q3-Werte, die versehentlich 6M/9M-Summen sind)
 *  - 1.000×-Ausreißer-Schutz zwischen zwei Filings
 *  - Prozent-/Margen-Bounds
 *  - Deterministische Q4-Ableitung für additive KPIs (`FY − (Q1 + Q2 + Q3)`)
 *  - Deterministische YoY-Berechnung (Quartale immer gegen gleiches Fiskalquartal Vorjahr)
 */

import { baueQuellZahlenIndex } from '@/lib/portfolio-analyse/sec-company-kpis-html-extraktor'
import { periodenSchluesselFuerDatum } from '@/lib/portfolio-analyse/sec-company-kpis-segment-server'
import type {
  SecCompanyKpiSerie,
  SecKpiEinheit,
  SecKpiKategorie,
  SecKpiWertPunkt,
} from '@/lib/portfolio-analyse/sec-company-kpis-types'

export type RohKpiPunktInput = {
  endDate: string
  wert: number
  quelleFiling: string
  quellZitat?: string | null
  modus: 'jahr' | 'quartal'
}

export type RohKpiSerieInput = {
  id: string
  name: string
  beschreibung: string
  kategorie: SecKpiKategorie
  einheit: SecKpiEinheit
  einheitLabel: string
  additiv: boolean
  segment?: string | null
  punkte: RohKpiPunktInput[]
}

export type VerifikationStatistik = {
  gesamtRoh: number
  verifiziert: number
  verworfenUnverifiziert: number
  verworfenYtdBleed: number
  verworfenAusreisser: number
  abgeleitetQ4: number
  verifiziertAnteilPct: number | null
}

function rundeSmart(n: number): number {
  const abs = Math.abs(n)
  if (abs >= 1000) return Math.round(n * 10) / 10
  if (abs >= 10) return Math.round(n * 100) / 100
  return Math.round(n * 1000) / 1000
}

function slugId(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64)
}

/**
 * Prüft, ob eine Zahl (oder ihre typische Einheiten-Darstellung ×1000 / ÷1000)
 * wörtlich im normalisierten Zahlen-Index des Filing-Extrakts vorkommt.
 */
export function wertKommtInQuelleVor(
  wert: number,
  quellZahlenIndex: Set<string>,
  quellZitat?: string | null,
): boolean {
  if (!Number.isFinite(wert)) return false
  const abs = Math.abs(wert)
  const skalen = [1, 1000, 0.001, 1_000_000, 0.000001]

  const kandidaten = (n: number): string[] => {
    const out = [
      String(n),
      n.toFixed(0),
      n.toFixed(1),
      n.toFixed(2),
      String(Math.round(n)),
    ]
    return out
  }

  for (const s of skalen) {
    const v = abs * s
    if (v > 1e15) continue
    for (const k of kandidaten(v)) {
      if (quellZahlenIndex.has(k)) return true
    }
    // Leichte Rundungstoleranz für z. B. "14.2" vs "14.19" oder "123,456" Tsd. vs "123.5" Mio.
    if (s === 1 && abs >= 1) {
      const r1 = Math.round(abs * 10) / 10
      if (
        quellZahlenIndex.has((r1 + 0.1).toFixed(1)) ||
        quellZahlenIndex.has((r1 - 0.1).toFixed(1))
      ) {
        if (quellZitat && quellZitat.replace(/,/g, '').includes(r1.toFixed(0))) return true
      }
    }
    if ((s === 1000 || s === 0.001) && v >= 100) {
      const rv = Math.round(v)
      if (quellZahlenIndex.has(String(rv + 1)) || quellZahlenIndex.has(String(rv - 1))) {
        return true
      }
    }
  }

  // Zweite Chance: Direktprüfung gegen das wörtliche Quellzitat (falls es in der Quelle steht)
  if (quellZitat) {
    const zitIdx = baueQuellZahlenIndex(quellZitat)
    for (const k of kandidaten(abs)) {
      if (zitIdx.has(k) && quellZahlenIndex.has(k)) return true
    }
  }
  return false
}

function median(werte: number[]): number | null {
  if (werte.length === 0) return null
  const s = [...werte].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2
}

function istProzentPlausibel(einheit: SecKpiEinheit, wert: number): boolean {
  if (einheit !== 'prozent') return true
  return wert >= -200 && wert <= 250
}

function berechneYoy(aktuell: number, vorjahr: number): number | null {
  if (!Number.isFinite(aktuell) || !Number.isFinite(vorjahr)) return null
  if (Math.abs(vorjahr) < 0.0001) return null
  if (aktuell * vorjahr < 0) return null
  const pct = ((aktuell - vorjahr) / Math.abs(vorjahr)) * 100
  if (!Number.isFinite(pct) || Math.abs(pct) > 2000) return null
  return Math.round(pct * 10) / 10
}

function entferneYtdBleed(
  quartale: SecKpiWertPunkt[],
  jahre: SecKpiWertPunkt[],
  additiv: boolean,
): { sauber: SecKpiWertPunkt[]; entfernt: number } {
  if (!additiv || quartale.length < 2) return { sauber: quartale, entfernt: 0 }

  // Strikt NUR gegen dasselbe Geschäftsjahr prüfen — niemals gegen einen 10-Jahres-Median!
  const fyByYear = new Map(jahre.map((j) => [j.fiskalJahr, j.wert]))
  const q1ByYear = new Map<number, number>()
  for (const q of quartale) {
    if (q.quartal === 1 && q.wert > 0) q1ByYear.set(q.fiskalJahr, q.wert)
  }

  const sauber: SecKpiWertPunkt[] = []
  let entfernt = 0
  for (const q of quartale) {
    if (q.wert <= 0) {
      sauber.push(q)
      continue
    }
    const sameFy = fyByYear.get(q.fiskalJahr)
    const sameQ1 = q1ByYear.get(q.fiskalJahr)
    let istYtd = false

    // Q2 als 6M YTD (nur gegen gleiches Fiskaljahr!)
    if (q.quartal === 2) {
      if (sameFy != null && sameFy > 0) {
        const fyRatio = q.wert / sameFy
        const q1Ratio = sameQ1 != null && sameQ1 > 0 ? q.wert / sameQ1 : null
        if (fyRatio >= 0.45 && fyRatio <= 0.58 && (q1Ratio == null || q1Ratio >= 1.7)) {
          istYtd = true
        }
      } else if (sameQ1 != null && sameQ1 > 0) {
        const q1Ratio = q.wert / sameQ1
        if (q1Ratio >= 1.75 && q1Ratio <= 2.35) {
          istYtd = true
        }
      }
    }

    // Q3 als 9M YTD (nur gegen gleiches Fiskaljahr!)
    if (q.quartal === 3) {
      if (sameFy != null && sameFy > 0) {
        const fyRatio = q.wert / sameFy
        const q1Ratio = sameQ1 != null && sameQ1 > 0 ? q.wert / sameQ1 : null
        if (fyRatio >= 0.66 && fyRatio <= 0.85 && (q1Ratio == null || q1Ratio >= 2.4)) {
          istYtd = true
        }
      } else if (sameQ1 != null && sameQ1 > 0) {
        const q1Ratio = q.wert / sameQ1
        if (q1Ratio >= 2.55 && q1Ratio <= 3.55) {
          istYtd = true
        }
      }
    }

    if (istYtd) {
      entfernt++
      continue
    }
    sauber.push(q)
  }
  return { sauber, entfernt }
}

function entferne1000xAusreisser(punkte: SecKpiWertPunkt[], kanonMedian?: number | null): {
  sauber: SecKpiWertPunkt[]
  entfernt: number
  skaliert: number
} {
  if (punkte.length < 2) return { sauber: punkte, entfernt: 0, skaliert: 0 }
  const pos = punkte.map((p) => Math.abs(p.wert)).filter((v) => v > 0)
  const med = kanonMedian && kanonMedian > 0 ? kanonMedian : median(pos)
  if (!med || med <= 0) return { sauber: punkte, entfernt: 0, skaliert: 0 }

  const sauber: SecKpiWertPunkt[] = []
  let entfernt = 0
  let skaliert = 0
  for (const p of punkte) {
    const abs = Math.abs(p.wert)
    if (abs > 0) {
      const ratio = abs / med
      // Exakter 1.000×-Einheitenwechsel (z. B. Tsd. USD vs. Mio. USD) → deterministisch auf kanonische Einheit skalieren!
      if (ratio >= 650 && ratio <= 1500) {
        sauber.push({ ...p, wert: rundeSmart(p.wert / 1000) })
        skaliert++
        continue
      }
      if (ratio >= 0.00065 && ratio <= 0.0015) {
        sauber.push({ ...p, wert: rundeSmart(p.wert * 1000) })
        skaliert++
        continue
      }
      if (ratio > 250 || ratio < 0.004) {
        entfernt++
        continue
      }
    }
    sauber.push(p)
  }
  return { sauber, entfernt, skaliert }
}

function leiteQ4FuerSerieAb(
  jahre: SecKpiWertPunkt[],
  quartale: SecKpiWertPunkt[],
  additiv: boolean,
  fyEndMonth: number,
): { quartale: SecKpiWertPunkt[]; abgeleitet: number } {
  if (!additiv || jahre.length === 0 || quartale.length < 3) {
    return { quartale, abgeleitet: 0 }
  }

  const byKey = new Map(quartale.map((q) => [q.periodenKey, q]))
  const nurPositiv = quartale.every((q) => q.wert >= 0) && jahre.every((j) => j.wert >= 0)
  const out = [...quartale]
  let abgeleitet = 0

  for (const fy of jahre) {
    const q4Key = `FY${fy.fiskalJahr}-Q4`
    if (byKey.has(q4Key)) continue
    const q1 = byKey.get(`FY${fy.fiskalJahr}-Q1`)
    const q2 = byKey.get(`FY${fy.fiskalJahr}-Q2`)
    const q3 = byKey.get(`FY${fy.fiskalJahr}-Q3`)
    if (!q1 || !q2 || !q3) continue

    const q4Wert = rundeSmart(fy.wert - (q1.wert + q2.wert + q3.wert))
    if (!Number.isFinite(q4Wert)) continue
    if (nurPositiv && (q4Wert < 0 || (fy.wert > 0 && q4Wert > fy.wert * 0.65))) continue

    const label =
      fyEndMonth === 12
        ? `Q4 ${fy.fiskalJahr}`
        : `Q4 FY${String(fy.fiskalJahr).slice(-2)}`

    out.push({
      periodenKey: q4Key,
      label,
      endDate: fy.endDate,
      fiskalJahr: fy.fiskalJahr,
      quartal: 4,
      wert: q4Wert,
      yoyPct: null,
      quelleFiling: `Abgeleitet (10-K FY${fy.fiskalJahr} − Q1–Q3)`,
      quellZitat: `${fy.wert} − (${q1.wert} + ${q2.wert} + ${q3.wert})`,
      verifiziert: true,
      abgeleitet: true,
    })
    abgeleitet++
  }

  return { quartale: out, abgeleitet }
}

/**
 * Verifiziert, bereinigt und normalisiert rohe KI-KPI-Serien deterministisch gegen
 * den kombinierten Original-Zahlenindex der geladenen SEC-Filings.
 */
export function verifiziereUndBereinigeKpiSerien(
  rawSerien: RohKpiSerieInput[],
  opts: {
    quellZahlenIndex: Set<string>
    fyEndMonth: number
  },
): {
  serien: SecCompanyKpiSerie[]
  statistik: VerifikationStatistik
} {
  let gesamtRoh = 0
  let verifiziert = 0
  let verworfenUnverifiziert = 0
  let verworfenYtdBleed = 0
  let verworfenAusreisser = 0
  let abgeleitetQ4 = 0

  const serienMap = new Map<string, SecCompanyKpiSerie>()

  // Zuerst alle verifizierten Rohpunkte nach kanonischer ID zusammenführen,
  // damit Q4-Ableitung, YTD-Schutz und YoY über ALLE geladenen Filings hinweg greifen.
  type Akkumulator = {
    meta: RohKpiSerieInput
    jahrByKey: Map<string, SecKpiWertPunkt>
    quartalByKey: Map<string, SecKpiWertPunkt>
  }
  const akkuMap = new Map<string, Akkumulator>()

  for (const raw of rawSerien) {
    const id = slugId(raw.id || raw.name)
    if (!id || !raw.name?.trim()) continue

    let akku = akkuMap.get(id)
    if (!akku) {
      akku = { meta: raw, jahrByKey: new Map(), quartalByKey: new Map() }
      akkuMap.set(id, akku)
    }

    for (const p of raw.punkte) {
      gesamtRoh++
      if (!Number.isFinite(p.wert)) {
        verworfenUnverifiziert++
        continue
      }
      if (!istProzentPlausibel(akku.meta.einheit, p.wert)) {
        verworfenAusreisser++
        continue
      }

      const keyInfo = periodenSchluesselFuerDatum(p.endDate, opts.fyEndMonth, p.modus)
      if (!keyInfo) {
        verworfenUnverifiziert++
        continue
      }

      const ok = wertKommtInQuelleVor(p.wert, opts.quellZahlenIndex, p.quellZitat)
      if (!ok) {
        verworfenUnverifiziert++
        continue
      }

      const punkt: SecKpiWertPunkt = {
        periodenKey: keyInfo.periodenKey,
        label: keyInfo.label,
        endDate: p.endDate,
        fiskalJahr: keyInfo.fiskalJahr,
        quartal: keyInfo.quartal,
        wert: rundeSmart(p.wert),
        yoyPct: null,
        quelleFiling: p.quelleFiling,
        quellZitat: p.quellZitat?.slice(0, 120) ?? null,
        verifiziert: true,
      }

      // Neuere Filings haben Vorrang bei überlappenden Vergleichsperioden
      if (p.modus === 'jahr') {
        if (!akku.jahrByKey.has(keyInfo.periodenKey)) {
          akku.jahrByKey.set(keyInfo.periodenKey, punkt)
        }
      } else {
        if (!akku.quartalByKey.has(keyInfo.periodenKey)) {
          akku.quartalByKey.set(keyInfo.periodenKey, punkt)
        }
      }
      verifiziert++
    }
  }

  for (const [id, akku] of akkuMap) {
    const raw = akku.meta
    const jahreAus = entferne1000xAusreisser([...akku.jahrByKey.values()])
    verworfenAusreisser += jahreAus.entfernt
    // Kanonische Quartalsbasis aus Jahres-Median / 4 ableiten (verhindert 1.000×-Brüche zwischen 10-K und 10-Q)
    const jahrMed = median(jahreAus.sauber.map((j) => Math.abs(j.wert)).filter((v) => v > 0))
    const qKanon =
      jahrMed && jahrMed > 0 ? (raw.additiv ? jahrMed / 4 : jahrMed) : null
    const quartaleAus = entferne1000xAusreisser([...akku.quartalByKey.values()], qKanon)
    verworfenAusreisser += quartaleAus.entfernt

    const ytdCheck = entferneYtdBleed(quartaleAus.sauber, jahreAus.sauber, raw.additiv)
    verworfenYtdBleed += ytdCheck.entfernt

    const q4Res = leiteQ4FuerSerieAb(
      jahreAus.sauber,
      ytdCheck.sauber,
      raw.additiv,
      opts.fyEndMonth,
    )
    abgeleitetQ4 += q4Res.abgeleitet

    // Sortieren & YoY über die gesamte kombinierte Historie berechnen
    const jahreSorted = [...jahreAus.sauber].sort((a, b) => a.periodenKey.localeCompare(b.periodenKey))
    const jahrWertMap = new Map(jahreSorted.map((j) => [j.fiskalJahr, j.wert]))
    const jahreFinal = jahreSorted.map((j) => {
      const prev = jahrWertMap.get(j.fiskalJahr - 1)
      return {
        ...j,
        yoyPct: prev != null ? berechneYoy(j.wert, prev) : null,
        ...(raw.einheit === 'prozent' && prev != null
          ? { yoyDeltaPp: Math.round((j.wert - prev) * 10) / 10 }
          : {}),
      }
    })

    const quartaleSorted = [...q4Res.quartale].sort((a, b) =>
      a.periodenKey.localeCompare(b.periodenKey),
    )
    const qWertMap = new Map(quartaleSorted.map((q) => [q.periodenKey, q.wert]))
    const quartaleFinal = quartaleSorted.map((q) => {
      const prev = qWertMap.get(`FY${q.fiskalJahr - 1}-Q${q.quartal}`)
      return {
        ...q,
        yoyPct: prev != null ? berechneYoy(q.wert, prev) : null,
        ...(raw.einheit === 'prozent' && prev != null
          ? { yoyDeltaPp: Math.round((q.wert - prev) * 10) / 10 }
          : {}),
      }
    })

    if (jahreFinal.length + quartaleFinal.length < 2) continue

    serienMap.set(id, {
      id,
      name: raw.name.trim(),
      beschreibung: raw.beschreibung?.trim() || '',
      kategorie: raw.kategorie,
      einheit: raw.einheit,
      einheitLabel: raw.einheitLabel?.trim() || raw.einheit,
      additiv: Boolean(raw.additiv),
      segment: raw.segment?.trim() || null,
      jahre: jahreFinal,
      quartale: quartaleFinal,
    })
  }

  const verifiziertAnteilPct =
    gesamtRoh > 0 ? Math.round((verifiziert / gesamtRoh) * 1000) / 10 : null

  return {
    serien: [...serienMap.values()],
    statistik: {
      gesamtRoh,
      verifiziert,
      verworfenUnverifiziert,
      verworfenYtdBleed,
      verworfenAusreisser,
      abgeleitetQ4,
      verifiziertAnteilPct,
    },
  }
}
