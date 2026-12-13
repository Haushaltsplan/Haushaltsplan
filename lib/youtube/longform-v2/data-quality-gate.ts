/**
 * Deterministische Datenqualitäts-Garantie für JEDE beliebige Aktie (Web-Studio & CLI).
 *
 * Aufgaben:
 *  1. Segment- & Geografie-Bereinigung (entfernt Fußnoten, Tabellen-Header, Kosten-/SBC-/Aktien-Tabellen).
 *  2. Strenge Umsatz-Abstimmung (Revenue Reconciliation): verwirft doppelt gezählte Hierarchien (> 118 % vom Gesamtumsatz)
 *     und unvollständige Fragmente (< 65 %) und wählt automatisch die reichste mathematisch konsistente Aufschlüsselung.
 *  3. Einheitliches Preflight Data Quality Gate (`PASS` / `WARN` / `BLOCK`) vor Skript, Vertonung & Render.
 *
 * Kein `server-only` — läuft im Browser, in Next.js-Server-Routen, in der CLI-Pipeline und in Unit-Tests.
 */
import type { LongformFaktenblatt } from '@/lib/youtube/longform/longform-types'
import type { FundamentalsPayload } from '@/lib/youtube/longform-v2/types'

export type RohSegmentEingabe = {
  name?: string | null
  anteilPct?: number | null
  umsatzMio?: number | null
  margePct?: number | null
  operatingIncomeMio?: number | null
  wachstumPct?: number | null
}

export type VerifiziertesSegment = {
  name: string
  revenueUsdM: number | null
  sharePct: number
  operatingMarginPct: number | null
  growthPct: number | null
}

export type SegmentWahlErgebnis = {
  eintraege: VerifiziertesSegment[]
  status: 'verified' | 'dropped_dirty' | 'missing'
  warnungen: string[]
  verworfenGrund?: string
}

export type DatenCheckPunkt = {
  id: string
  label: string
  ok: boolean
  severity: 'ok' | 'warn' | 'error'
  detail: string
}

export type DatenQualitaetsBericht = {
  status: 'pass' | 'warn' | 'block'
  score: number
  checks: DatenCheckPunkt[]
}

const GEO_NAME_RE =
  /\b(united states|u\.s\.|emea|apac|europe|americas|asia|pacific|international|non-u\.s|rest of world|foreign|domestic|latin|canada|china|japan|united kingdom|germany|other countries)\b/i

const GEO_STRICT_RE =
  /^(?:united states|u\.s\.|u\.s\.a\.|emea|apac|europe|americas|asia[- ]pacific|latin america|international|non-u\.s\.|rest of (?:the )?world|other countries|other americas|other emea|north america|south america|greater china|china|japan|united kingdom|uk|germany|france|canada|foreign|domestic)$/i

/** Muster für Labels, die NIEMALS ein Umsatzsegment sein dürfen (Tabellenheader, Kosten, SBC, Bilanzzeilen). */
const HEADER_ODER_SUMME_RE =
  /^(?:dollars in millions|in millions|in thousands|% of net sales|% of total(?: revenue| revenues| sales)?|segment and geographic information|segment revenues?|reportable segments?|revenue from external customers|revenues? from external customers|consolidated revenues?|total revenue[s]?|total net sales|net revenue[s]?|total[s]?|consolidated|eliminations?|intercompany|inter-?segment(?: sales| eliminations| revenues?)?|reconciling(?: items)?|unallocated(?:\s+corporate)?|gesamt|sonstige|other adjustments|(?:for\s+the\s+)?years?\s+ended\b.*|(?:for\s+the\s+)?(?:three|six|nine|twelve)\s+months?\s+ended\b.*|quarter\s+ended\b.*)$/i

const UNGUELTIGE_STICHWORTE_RE =
  /\b(?:dollars in millions|% of net sales|segment and geographic information|segment earnings|earnings\s*\(loss\)|income\s*\(loss\)|cost of goods|cost of sales|cost of revenue|cost of services|cost of professional|cost of subscription|other costs of revenue[s]?|salary|salaries|benefits|employee-related|manufacturing costs|capital expenditures|operating expenses|operating income|operating profit|gross profit|contribution profit|net income|income before|income tax|tax expense|depreciation|amortization|research and development|selling,\s*general|interest expense|client incentives|shares subject|employee stock purchase|options,\s*rsus|rsus?\b|psus?\b|warrants|restricted stock|stock-based|weighted[- ]average|diluted shares|assets employed|long-lived assets|accounts receivable|contract assets|prepaid expenses|other current assets|goodwill|intangible assets|inter-?segment sales)\b/i

const DATUM_ZEILE_RE = /\b(?:january|february|march|april|may|june|july|august|september|october|november|december)(?:\s+\d{1,2})?\b/i
const NUR_ZAHL_RE = /^[\d.,$€£%()\s+-]+$/

/** Entfernt SEC-Fußnotenzeichen wie `(e)(f)`, `(1)`, `[2]`, Sternchen und doppelte Leerzeichen. */
export function bereinigeSegmentLabel(raw: string): string {
  let s = String(raw || '')
    .replace(/\u00a0/g, ' ')
    // Mehrfache Leerzeichen zusammenziehen
    .replace(/\s+/g, ' ')
    .trim()

  // Fehlender Abstand nach Ziffer (z. B. "December 31Assets") für spätere Erkennung sichtbar machen
  s = s.replace(/(\d)([A-Z][a-z]{2,})/g, '$1 $2')

  // SEC-Fußnoten-Cluster am Ende oder innerhalb entfernen: "(e)(f)", "(1)", "[a]", "(a)" (nicht "(e.g.")
  s = s.replace(/[*†‡]+$/g, '')
  s = s.replace(/(?:\s*(?:\([a-z0-9]{1,2}\)|\[[a-z0-9]{1,2}\]))+$/gi, '')
  s = s.replace(/\s+(?:\([a-z0-9]\)|\[[a-z0-9]\])(?=\s|$)/gi, '')
  s = s.replace(/[*†‡]+$/g, '')

  return s.replace(/\s+/g, ' ').replace(/[:;,]+$/g, '').trim()
}

export function istUngueltigerSegmentName(raw: string): boolean {
  const clean = bereinigeSegmentLabel(raw)
  if (!clean || clean.length < 2 || clean.length > 90) return true
  if (NUR_ZAHL_RE.test(clean)) return true
  if (HEADER_ODER_SUMME_RE.test(clean)) return true
  if (UNGUELTIGE_STICHWORTE_RE.test(clean)) return true
  if (/^cost of\b/i.test(clean)) return true
  if (/^(?:corporate|corporate activities|corporate and other|alphabet-level)$/i.test(clean)) return true
  if (DATUM_ZEILE_RE.test(clean)) return true
  return false
}

export function istGeoSegmentListe(liste: { name?: string | null }[] | null | undefined): boolean {
  if (!Array.isArray(liste) || !liste.length) return false
  const valid = liste.filter((x) => typeof x?.name === 'string' && x.name.trim().length > 1)
  if (!valid.length) return false
  const hits = valid.filter((x) => GEO_NAME_RE.test(bereinigeSegmentLabel(x.name!))).length
  return hits >= Math.ceil(valid.length / 2)
}

function berechneMarge(x: RohSegmentEingabe): number | null {
  if (x.margePct != null && Number.isFinite(Number(x.margePct))) {
    const m = Number(x.margePct)
    if (m >= -100 && m <= 95) return Math.round(m * 10) / 10
  }
  const rev = x.umsatzMio != null && Number.isFinite(Number(x.umsatzMio)) ? Number(x.umsatzMio) : null
  const op = x.operatingIncomeMio != null && Number.isFinite(Number(x.operatingIncomeMio)) ? Number(x.operatingIncomeMio) : null
  if (rev && rev > 0 && op != null) {
    const m = (op / rev) * 100
    if (m >= -100 && m <= 95) return Math.round(m * 10) / 10
  }
  return null
}

export const LARGE_CAP_YOY_MIN_PCT = -25
export const LARGE_CAP_YOY_MAX_PCT = 80

export type SegmentKandidatEingabe = {
  quelle: string
  liste: RohSegmentEingabe[] | null | undefined
  vorjahr?: RohSegmentEingabe[] | null | undefined
  aktuellJahr?: number | null
  vorjahrJahr?: number | null
  vorjahrReferenzAktuell?: RohSegmentEingabe[] | null
}

function normalisiereAnteilFürVergleich(
  liste: { name: string; umsatzMio: number | null; anteilRoh: number | null }[],
): Map<string, number> {
  const out = new Map<string, number>()
  const sumMio = liste.reduce((s, x) => s + (x.umsatzMio ?? 0), 0)
  const sumPct = liste.reduce((s, x) => s + (x.anteilRoh ?? 0), 0)
  for (const x of liste) {
    const anteil =
      sumMio > 0 && x.umsatzMio != null
        ? (x.umsatzMio / sumMio) * 100
        : sumPct > 0 && x.anteilRoh != null
          ? (x.anteilRoh / sumPct) * 100
          : null
    if (anteil != null) out.set(x.name.toLowerCase(), anteil)
  }
  return out
}

function baueKandidat(
  roh: RohSegmentEingabe[] | null | undefined,
  vorjahr: RohSegmentEingabe[] | null | undefined,
  totalUmsatzMio: number | null,
  art: 'produkt' | 'geo',
  opts?: {
    quelle?: string
    aktuellJahr?: number | null
    vorjahrJahr?: number | null
    vorjahrReferenzAktuell?: RohSegmentEingabe[] | null
    isLargeCap?: boolean
    hatMaFlag?: boolean
  },
): { eintraege: VerifiziertesSegment[]; sumMio: number | null; warnungen: string[]; fehler?: string } {
  const warnungen: string[] = []
  if (!Array.isArray(roh) || roh.length === 0) {
    return { eintraege: [], sumMio: null, warnungen, fehler: 'Keine Einträge' }
  }

  let rejected = 0
  const seen = new Set<string>()
  type Sauber = {
    name: string
    umsatzMio: number | null
    anteilRoh: number | null
    margePct: number | null
    wachstumPct: number | null
  }
  let sauber: Sauber[] = []

  for (const item of roh) {
    if (!item || typeof item.name !== 'string') {
      rejected += 1
      continue
    }
    const name = bereinigeSegmentLabel(item.name)
    if (istUngueltigerSegmentName(name)) {
      rejected += 1
      continue
    }
    const umsatz = item.umsatzMio != null && Number.isFinite(Number(item.umsatzMio)) && Number(item.umsatzMio) > 0 ? Number(item.umsatzMio) : null
    const anteil = item.anteilPct != null && Number.isFinite(Number(item.anteilPct)) && Number(item.anteilPct) > 0 ? Number(item.anteilPct) : null
    if (umsatz == null && anteil == null) {
      rejected += 1
      continue
    }
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)

    const growth: number | null =
      item.wachstumPct != null && Number.isFinite(Number(item.wachstumPct)) ? Math.round(Number(item.wachstumPct) * 10) / 10 : null

    sauber.push({
      name,
      umsatzMio: umsatz,
      anteilRoh: anteil,
      margePct: berechneMarge(item),
      wachstumPct: growth,
    })
  }

  const isLargeCap = opts?.isLargeCap ?? (totalUmsatzMio == null || totalUmsatzMio >= 5000)
  const hatMaFlag = opts?.hatMaFlag ?? false

  // 1. Perioden-Abstand prüfen (immer FY vs. FY / aufeinanderfolgende Jahre)
  const jahrAkt = opts?.aktuellJahr ?? null
  const jahrPrev = opts?.vorjahrJahr ?? null
  const periodenKonsekutiv = jahrAkt == null || jahrPrev == null || jahrAkt - jahrPrev === 1
  if (Array.isArray(vorjahr) && vorjahr.length > 0 && !periodenKonsekutiv) {
    warnungen.push(
      `Segment-YoY übersprungen (${opts?.quelle ?? art}): Perioden-Abstand ${jahrPrev} -> ${jahrAkt} ist nicht 1 Jahr.`,
    )
  }

  // 2. Cross-Source-Konsistenz prüfen, wenn aktuell & vorjahr aus verschiedenen Quellen stammen
  let crossSourceOk = true
  if (Array.isArray(vorjahr) && vorjahr.length > 0 && Array.isArray(opts?.vorjahrReferenzAktuell) && opts!.vorjahrReferenzAktuell.length > 0) {
    const refCleaned: { name: string; umsatzMio: number | null; anteilRoh: number | null }[] = []
    for (const r of opts!.vorjahrReferenzAktuell) {
      if (typeof r?.name !== 'string') continue
      const rName = bereinigeSegmentLabel(r.name)
      if (!rName || istUngueltigerSegmentName(rName)) continue
      const rUmsatz = r.umsatzMio != null && Number.isFinite(Number(r.umsatzMio)) && Number(r.umsatzMio) > 0 ? Number(r.umsatzMio) : null
      const rAnteil = r.anteilPct != null && Number.isFinite(Number(r.anteilPct)) && Number(r.anteilPct) > 0 ? Number(r.anteilPct) : null
      if (rUmsatz == null && rAnteil == null) continue
      refCleaned.push({ name: rName, umsatzMio: rUmsatz, anteilRoh: rAnteil })
    }
    const currShares = normalisiereAnteilFürVergleich(sauber)
    const refShares = normalisiereAnteilFürVergleich(refCleaned)
    const refMap = new Map(refCleaned.map((r) => [r.name.toLowerCase(), r]))

    let matched = 0
    for (const s of sauber) {
      const k = s.name.toLowerCase()
      const ref = refMap.get(k)
      if (!ref) continue
      matched += 1
      if (s.umsatzMio != null && s.umsatzMio > 0 && ref.umsatzMio != null && ref.umsatzMio > 0) {
        const revRatio = ref.umsatzMio / s.umsatzMio
        if (revRatio < 0.9 || revRatio > 1.1) {
          crossSourceOk = false
          break
        }
      }
      const sc = currShares.get(k)
      const sr = refShares.get(k)
      if (sc != null && sr != null && Math.abs(sc - sr) > 3.0) {
        crossSourceOk = false
        break
      }
    }
    if (matched < 2) crossSourceOk = false
    if (!crossSourceOk) {
      warnungen.push(
        `[Sanity-Check] Segment-YoY übersprungen (${opts?.quelle ?? art}): Aktuelles Jahr und Vorjahres-Historie weichen in ihrer Segment-Basis ab (z. B. Umgliederung oder fremde Tabelle).`,
      )
    }
  }

  // Vorjahr-YoY nur verwenden, wenn Periodenabstand = 1 Jahr, Quellenbasis konsistent und Periodenskalen zusammenpassen
  let maxShareJumpPp = 0
  if (Array.isArray(vorjahr) && vorjahr.length > 0 && periodenKonsekutiv && crossSourceOk) {
    let currMatchedSum = 0
    let prevMatchedSum = 0
    const prevMap = new Map<string, { umsatzMio: number; anteilRoh: number | null }>()
    let prevTotalMio = 0
    for (const p of vorjahr) {
      if (typeof p?.name !== 'string') continue
      const pName = bereinigeSegmentLabel(p.name)
      if (!pName || istUngueltigerSegmentName(pName)) continue
      const pUmsatz = Number(p.umsatzMio)
      if (!Number.isFinite(pUmsatz) || pUmsatz <= 0) continue
      const pKey = pName.toLowerCase()
      prevMap.set(pKey, {
        umsatzMio: pUmsatz,
        anteilRoh: p.anteilPct != null && Number.isFinite(Number(p.anteilPct)) ? Number(p.anteilPct) : null,
      })
      prevTotalMio += pUmsatz
    }
    for (const s of sauber) {
      const pEntry = prevMap.get(s.name.toLowerCase())
      if (s.umsatzMio != null && s.umsatzMio > 0 && pEntry != null && pEntry.umsatzMio > 0) {
        currMatchedSum += s.umsatzMio
        prevMatchedSum += pEntry.umsatzMio
      }
    }
    const currShares = normalisiereAnteilFürVergleich(sauber)
    for (const s of sauber) {
      const k = s.name.toLowerCase()
      const pEntry = prevMap.get(k)
      const currShare = currShares.get(k)
      const prevShare = prevTotalMio > 0 && pEntry ? (pEntry.umsatzMio / prevTotalMio) * 100 : pEntry?.anteilRoh ?? null
      if (currShare != null && prevShare != null) {
        maxShareJumpPp = Math.max(maxShareJumpPp, Math.abs(currShare - prevShare))
      }
    }

    const ratio = currMatchedSum > 0 ? prevMatchedSum / currMatchedSum : 0
    if (currMatchedSum > 0 && ratio >= 0.55 && ratio <= 1.75) {
      for (const s of sauber) {
        if (s.wachstumPct != null || s.umsatzMio == null) continue
        const pEntry = prevMap.get(s.name.toLowerCase())
        if (pEntry != null && pEntry.umsatzMio > 0) {
          s.wachstumPct = Math.round(((s.umsatzMio - pEntry.umsatzMio) / pEntry.umsatzMio) * 1000) / 10
        }
      }
    }
  }

  // 3. Large-Cap Plausibilitätsprüfung (Sanity Check: < -25% oder > +80% ohne M&A-Flag) + Reorg-Filter
  if (!hatMaFlag && isLargeCap) {
    for (const s of sauber) {
      if (s.wachstumPct != null && (s.wachstumPct < LARGE_CAP_YOY_MIN_PCT || s.wachstumPct > LARGE_CAP_YOY_MAX_PCT)) {
        const msg = `[Sanity-Check] Unplausibles Segment-Wachstum bei "${s.name}": ${s.wachstumPct > 0 ? '+' : ''}${s.wachstumPct}% (Large-Cap-Korridor ohne M&A-Flag: ${LARGE_CAP_YOY_MIN_PCT}% bis +${LARGE_CAP_YOY_MAX_PCT}%) — bitte Vorjahresvergleich prüfen.`
        warnungen.push(msg)
        console.warn(msg)
      }
    }
  }

  const rawGrowths = sauber.map((s) => s.wachstumPct).filter((g): g is number => g != null)
  if (!hatMaFlag && ((rawGrowths.length >= 2 && Math.max(...rawGrowths) - Math.min(...rawGrowths) > 100) || maxShareJumpPp > 20)) {
    warnungen.push(
      `[Sanity-Check] Segment-YoY in ${opts?.quelle ?? art} verworfen (Spread > 100 Prozentpunkte oder Anteils-Sprung ${maxShareJumpPp.toFixed(1)} pp deutet auf Segment-Umgliederung hin).`,
    )
    for (const s of sauber) s.wachstumPct = null
  } else if (!hatMaFlag) {
    for (const s of sauber) {
      if (s.wachstumPct != null && (s.wachstumPct < -45 || s.wachstumPct > 100)) {
        s.wachstumPct = null
      }
    }
  }

  // Wenn >= 40 % der Tabelle aus Header-/Kosten-/SBC-Müll bestand, gesamte Tabelle verwerfen!
  if (rejected / Math.max(1, roh.length) >= 0.4) {
    return { eintraege: [], sumMio: null, warnungen, fehler: `Zu viele Nicht-Umsatz-Zeilen (${rejected}/${roh.length})` }
  }

  if (art === 'produkt' && istGeoSegmentListe(sauber)) {
    return { eintraege: [], sumMio: null, warnungen, fehler: 'Enthält überwiegend Geografien statt Produktsegmente' }
  }

  // Falls Produkt-Tabelle versehentlich einzelne Geo-Zeilen mit einsammelt und Summe dadurch > 118% liegt: Geo-Zeilen abstreifen
  if (art === 'produkt' && totalUmsatzMio && totalUmsatzMio > 0) {
    const mitMio = sauber.filter((x) => x.umsatzMio != null)
    if (mitMio.length === sauber.length) {
      const sRaw = mitMio.reduce((s, x) => s + (x.umsatzMio ?? 0), 0)
      if (sRaw > totalUmsatzMio * 1.18) {
        const ohneGeo = sauber.filter((x) => !GEO_STRICT_RE.test(x.name))
        if (ohneGeo.length >= 2 && ohneGeo.length < sauber.length) {
          sauber = ohneGeo
        }
      }
    }
  }

  if (sauber.length < 2) {
    return { eintraege: [], sumMio: null, warnungen, fehler: 'Weniger als 2 gültige Segmente' }
  }

  // Prüfe Umsatz-Abstimmung gegen Gesamtumsatz (verhindert Doppelzählung wie ASML/TMO/ZTS/V)
  const mitUmsatz = sauber.filter((x) => x.umsatzMio != null)
  let sumMio: number | null = null

  if (mitUmsatz.length === sauber.length) {
    sumMio = mitUmsatz.reduce((s, x) => s + (x.umsatzMio ?? 0), 0)
    if (totalUmsatzMio && totalUmsatzMio > 0) {
      const ratio = sumMio / totalUmsatzMio
      if (ratio > 1.18) {
        return {
          eintraege: [],
          sumMio: null,
          warnungen,
          fehler: `Doppelzählung (${Math.round(ratio * 100)}% des Gesamtumsatzes)`,
        }
      }
      if (ratio < 0.65) {
        return {
          eintraege: [],
          sumMio: null,
          warnungen,
          fehler: `Unvollständige Teilmenge (${Math.round(ratio * 100)}% des Gesamtumsatzes)`,
        }
      }
    }
  }

  // Anteile exakt auf 100 % normieren (aus Umsatz wenn vollständig, sonst aus anteilRoh)
  const sorted = [...sauber].sort((a, b) => {
    const va = sumMio ? (a.umsatzMio ?? 0) : (a.anteilRoh ?? 0)
    const vb = sumMio ? (b.umsatzMio ?? 0) : (b.anteilRoh ?? 0)
    return vb - va
  })

  const topRaw = sorted.slice(0, 6)
  const restRaw = sorted.slice(6)
  const denom = sumMio ?? (sorted.reduce((s, x) => s + (x.anteilRoh ?? 0), 0) || 100)

  const eintraege: VerifiziertesSegment[] = topRaw.map((x) => {
    const num = sumMio ? (x.umsatzMio ?? 0) : (x.anteilRoh ?? 0)
    return {
      name: x.name,
      revenueUsdM: x.umsatzMio != null ? Math.round(x.umsatzMio * 10) / 10 : null,
      sharePct: Math.round((num / denom) * 1000) / 10,
      operatingMarginPct: x.margePct,
      growthPct: x.wachstumPct,
    }
  })

  if (restRaw.length > 0) {
    const restVal = restRaw.reduce((s, x) => s + (sumMio ? (x.umsatzMio ?? 0) : (x.anteilRoh ?? 0)), 0)
    const restPct = Math.round((restVal / denom) * 1000) / 10
    if (restPct >= 0.4) {
      const existingOther = eintraege.find((e) => e.name.toLowerCase() === 'other')
      if (existingOther) {
        existingOther.sharePct = Math.round((existingOther.sharePct + restPct) * 10) / 10
      } else {
        eintraege.push({
          name: 'Other',
          revenueUsdM: sumMio ? Math.round(restVal * 10) / 10 : null,
          sharePct: restPct,
          operatingMarginPct: null,
          growthPct: null,
        })
      }
    }
  }

  // Sicherstellen, dass die Summe exakt ~100 % beträgt
  const shareSum = eintraege.reduce((s, x) => s + x.sharePct, 0)
  if (shareSum < 85 || shareSum > 115) {
    return { eintraege: [], sumMio: null, warnungen, fehler: `Summe der Anteile unplausibel (${shareSum.toFixed(1)}%)` }
  }
  if (Math.abs(100 - shareSum) > 0.2 && eintraege.length > 0) {
    eintraege[0]!.sharePct = Math.round((eintraege[0]!.sharePct + (100 - shareSum)) * 10) / 10
  }

  return { eintraege, sumMio, warnungen }
}

/**
 * Wählt unter beliebig vielen SEC-/Export-Kandidatentabellen die beste mathematisch verifizierte Aufschlüsselung.
 * Verwirft automatisch Header-Müll, Kosten-/SBC-Tabellen und doppelt gezählte Hierarchien (> 118 % vom Gesamtumsatz).
 */
export function waehleVerifizierteSegmente(opts: {
  kandidaten: SegmentKandidatEingabe[]
  totalUmsatzMio: number | null
  art: 'produkt' | 'geo'
  isLargeCap?: boolean
  hatMaFlag?: boolean
}): SegmentWahlErgebnis {
  const warnungen: string[] = []
  const verworfen: string[] = []
  let hatteDaten = false

  type Treffer = {
    quelle: string
    eintraege: VerifiziertesSegment[]
    sumMio: number
    warnungen: string[]
  }
  const treffer: Treffer[] = []

  // Pool für Marge/Wachstum über alle Kandidaten hinweg
  const margeUndGrowthPool: VerifiziertesSegment[] = []

  for (const k of opts.kandidaten) {
    if (!Array.isArray(k.liste) || k.liste.length === 0) continue
    hatteDaten = true
    const res = baueKandidat(k.liste, k.vorjahr, opts.totalUmsatzMio, opts.art, {
      quelle: k.quelle,
      aktuellJahr: k.aktuellJahr,
      vorjahrJahr: k.vorjahrJahr,
      vorjahrReferenzAktuell: k.vorjahrReferenzAktuell,
      isLargeCap: opts.isLargeCap,
      hatMaFlag: opts.hatMaFlag,
    })
    if (!res.eintraege.length) {
      if (res.fehler) verworfen.push(`${k.quelle}: ${res.fehler}`)
      continue
    }
    margeUndGrowthPool.push(...res.eintraege)
    treffer.push({
      quelle: k.quelle,
      eintraege: res.eintraege,
      sumMio: res.sumMio ?? 0,
      warnungen: res.warnungen,
    })
  }

  if (!treffer.length) {
    if (verworfen.length) {
      warnungen.push(
        `${opts.art === 'produkt' ? 'Produktsegmente' : 'Geografien'} wegen fehlender Umsatz-Abstimmung ausgeblendet (${verworfen[0]}).`,
      )
    }
    return {
      eintraege: [],
      status: hatteDaten ? 'dropped_dirty' : 'missing',
      warnungen,
      verworfenGrund: verworfen.join(' | ') || undefined,
    }
  }

  // Wähle die detaillierteste verifizierte Tabelle (mehr valide Zeilen; bei Gleichstand höhere/neuere Umsatzsumme)
  treffer.sort((a, b) => {
    if (b.eintraege.length !== a.eintraege.length) return b.eintraege.length - a.eintraege.length
    return b.sumMio - a.sumMio
  })
  const gewinner = treffer[0]!
  for (const w of gewinner.warnungen) {
    if (!warnungen.includes(w)) warnungen.push(w)
  }

  // Fehlende Margen/Growth aus anderem verifizierten Kandidaten bei Namensgleichheit ergänzen
  const angereichert = gewinner.eintraege.map((e) => {
    if (e.operatingMarginPct != null && e.growthPct != null) return e
    const match = margeUndGrowthPool.find((m) => m !== e && m.name.toLowerCase() === e.name.toLowerCase())
    if (!match) return e
    return {
      ...e,
      operatingMarginPct: e.operatingMarginPct ?? match.operatingMarginPct,
      growthPct: e.growthPct ?? match.growthPct,
    }
  })

  return {
    eintraege: angereichert,
    status: 'verified',
    warnungen,
  }
}

/**
 * Datenqualitäts-Check für die CLI-V2-Pipeline (`FundamentalsPayload`).
 * Erkennt Rechenfehler, fehlende Splits, kaputte Buy-Zones, Doppelzählungen oder Segment-Müll vor Render.
 */
export function pruefeDatenQualitaetV2(data: FundamentalsPayload): DatenQualitaetsBericht {
  const checks: DatenCheckPunkt[] = []

  // 1. 10-Jahres-Historie
  const nPts = data.chapter1.points?.length ?? 0
  checks.push({
    id: 'price_10y',
    label: '10Y Kurs- & Benchmark-Daten',
    ok: nPts >= 40 && Number.isFinite(data.chapter1.stockEndUsd) && data.chapter1.stockEndUsd > 0,
    severity: nPts >= 40 ? 'ok' : 'error',
    detail: `${nPts} Datenpunkte (${data.chapter1.years.toFixed(1)} Jahre, CAGR ${data.chapter1.stockCagrPct ?? 'n/a'}%)`,
  })

  // 2. Produktsegmente & Geografien
  const seg = data.chapter2.segments
  const segSum = seg.reduce((s, x) => s + x.sharePct, 0)
  const segHasJunk = seg.some((x) => istUngueltigerSegmentName(x.name))
  const segGrowthOutlier = seg.find(
    (x) => x.growthPct != null && (x.growthPct < LARGE_CAP_YOY_MIN_PCT || x.growthPct > LARGE_CAP_YOY_MAX_PCT),
  )
  const segOk = seg.length === 0 || (!segHasJunk && segSum >= 95 && segSum <= 105)
  checks.push({
    id: 'segments',
    label: 'Produktsegmente (Umsatzmix)',
    ok: segOk && seg.length >= 2 && !segGrowthOutlier,
    severity: !segOk ? 'error' : segGrowthOutlier || seg.length < 2 ? 'warn' : 'ok',
    detail: segGrowthOutlier
      ? `Sanity-Warnung bei "${segGrowthOutlier.name}": YoY ${segGrowthOutlier.growthPct}% außerhalb -25% bis +80%`
      : seg.length >= 2
        ? `${seg.length} verifizierte Segmente (Summe ${segSum.toFixed(1)}%)`
        : 'Keine saubere Produkt-Aufteilung (optional)',
  })

  const geo = data.chapter2.geographies
  const geoSum = geo.reduce((s, x) => s + x.sharePct, 0)
  const geoOk = geo.length === 0 || (geoSum >= 95 && geoSum <= 105)
  checks.push({
    id: 'geographies',
    label: 'Geografische Verteilung',
    ok: geoOk && geo.length >= 2,
    severity: !geoOk ? 'error' : geo.length >= 2 ? 'ok' : 'warn',
    detail: geo.length >= 2 ? `${geo.length} Regionen (Summe ${geoSum.toFixed(1)}%)` : 'Keine Geo-Aufteilung im Filing (optional)',
  })

  // 3. Finanzreihen & Profitabilität
  const nYears = data.chapter4.seriesRevFcf.filter((r) => !r.isEstimate).length
  const revOk = data.chapter4.revenueTtmUsdM != null && data.chapter4.revenueTtmUsdM > 0 && nYears >= 4
  checks.push({
    id: 'fundamentals_series',
    label: 'Jahresreihen & Cashflow',
    ok: revOk,
    severity: revOk ? 'ok' : 'error',
    detail: `${nYears} Ist-Jahre, TTM Umsatz ${data.facts['ch4.rev_ttm']?.text ?? 'n/a'}, FCF ${data.facts['ch4.fcf_ttm']?.text ?? 'n/a'}`,
  })

  // 4. Split-Sprung-Check in Share Count
  const sh = data.chapter5.shareCountSeries
  let maxJump = 1
  for (let i = 1; i < sh.length; i++) {
    const a = sh[i - 1]!.sharesM
    const b = sh[i]!.sharesM
    if (a > 0 && b > 0) maxJump = Math.max(maxJump, b / a, a / b)
  }
  const splitOk = maxJump <= 2.2
  checks.push({
    id: 'share_splits',
    label: 'Aktienanzahl (Split-Bereinigung)',
    ok: splitOk && sh.length >= 3,
    severity: !splitOk ? 'error' : sh.length >= 3 ? 'ok' : 'warn',
    detail: splitOk ? `Konsistent über ${sh.length} Jahre (max. Jahressprung ${maxJump.toFixed(2)}x)` : `Unbereinigter Aktiensprung (${maxJump.toFixed(1)}x)`,
  })

  // 5. Bewertung & Action-Zone Plausibilität
  const az = data.chapter7.actionZone
  const multsOk = data.chapter6.metrics.every((m) => m.current == null || (Number.isFinite(m.current) && m.current < 200))
  const zoneOrderOk = az.currentPrice > 0 && az.targetZoneLow > 0 && az.targetZoneLow < az.targetZoneHigh
  const zoneNotExtreme = az.targetZoneHigh <= az.currentPrice * 2.5 && az.targetZoneLow >= az.currentPrice * 0.1
  const zonePlausible = az.targetZoneHigh <= az.currentPrice * 1.8
  checks.push({
    id: 'valuation_zone',
    label: 'Multiples & Kaufzone',
    ok: multsOk && zoneOrderOk && zoneNotExtreme && zonePlausible,
    severity: !multsOk || !zoneOrderOk || !zoneNotExtreme ? 'error' : !zonePlausible ? 'warn' : 'ok',
    detail: `Aktuell ${data.facts['ch7.current_price']?.text ?? az.currentPrice} | Zone ${data.facts['ch7.zone_low']?.text ?? az.targetZoneLow}–${data.facts['ch7.zone_high']?.text ?? az.targetZoneHigh} (${az.verdict})`,
  })

  const errors = checks.filter((c) => c.severity === 'error').length
  const okCount = checks.filter((c) => c.ok).length
  const status: DatenQualitaetsBericht['status'] = errors > 0 ? 'block' : okCount === checks.length ? 'pass' : 'warn'
  return {
    status,
    score: Math.round((okCount / Math.max(1, checks.length)) * 100),
    checks,
  }
}

/**
 * Datenqualitäts-Check für das Web-Studio (`LongformFaktenblatt`).
 */
export function pruefeDatenQualitaetFaktenblatt(fb: LongformFaktenblatt): DatenQualitaetsBericht {
  const checks: DatenCheckPunkt[] = []

  const chartOk = Boolean(fb.chart && fb.chart.punkte.length >= 40)
  checks.push({
    id: 'chart10k',
    label: '10-Jahres-Chart',
    ok: chartOk,
    severity: chartOk ? 'ok' : 'warn',
    detail: fb.chart ? `${fb.chart.punkte.length} Punkte (${fb.chart.jahre.toFixed(1)} Jahre)` : 'Keine Kurshistorie',
  })

  const seg = fb.segmente?.eintraege ?? []
  const segSum = seg.reduce((s, x) => s + x.anteilPct, 0)
  const segJunk = seg.some((x) => istUngueltigerSegmentName(x.name))
  const segGrowthOutlier = seg.find(
    (x) => x.wachstumPct != null && (x.wachstumPct < LARGE_CAP_YOY_MIN_PCT || x.wachstumPct > LARGE_CAP_YOY_MAX_PCT),
  )
  const segOk = seg.length >= 2 && !segJunk && segSum >= 95 && segSum <= 105
  checks.push({
    id: 'segments',
    label: 'Produktsegmente',
    ok: segOk && !segGrowthOutlier,
    severity: segJunk ? 'error' : segGrowthOutlier || !segOk ? 'warn' : 'ok',
    detail: segGrowthOutlier
      ? `Sanity-Warnung bei "${segGrowthOutlier.name}": YoY ${segGrowthOutlier.wachstumPct}% außerhalb -25% bis +80%`
      : seg.length >= 2
        ? `${seg.length} Bereiche (${segSum.toFixed(1)}%)`
        : 'Keine verifizierte Aufteilung',
  })

  const geo = fb.geografien?.eintraege ?? []
  const geoSum = geo.reduce((s, x) => s + x.anteilPct, 0)
  const geoOk = geo.length >= 2 && geoSum >= 95 && geoSum <= 105
  checks.push({
    id: 'geographies',
    label: 'Geografie-Mix',
    ok: geoOk,
    severity: geoOk ? 'ok' : 'warn',
    detail: geo.length >= 2 ? `${geo.length} Regionen (${geoSum.toFixed(1)}%)` : 'Keine Geo-Daten (optional)',
  })

  const reihenOk = (fb.reihen?.length ?? 0) >= 6
  checks.push({
    id: 'reihen',
    label: 'Finanz- & Bewertungsreihen',
    ok: reihenOk,
    severity: (fb.reihen?.length ?? 0) >= 3 ? (reihenOk ? 'ok' : 'warn') : 'error',
    detail: `${fb.reihen?.length ?? 0} verifizierte Jahresreihen`,
  })

  const moatOk = Boolean(fb.moat && fb.moat.pfeiler.length === 4)
  checks.push({
    id: 'moat',
    label: 'Moat- & Scorecard-Check',
    ok: moatOk && (fb.scorecard?.length ?? 0) === 4,
    severity: moatOk ? 'ok' : 'warn',
    detail: moatOk ? `${fb.moat!.score}/10 (${fb.moat!.urteil}) + ${fb.scorecard?.length ?? 0} Scorecard-Spalten` : 'Moat-Check fehlt noch',
  })

  const errors = checks.filter((c) => c.severity === 'error').length
  const okCount = checks.filter((c) => c.ok).length
  return {
    status: errors > 0 ? 'block' : okCount === checks.length ? 'pass' : 'warn',
    score: Math.round((okCount / Math.max(1, checks.length)) * 100),
    checks,
  }
}
