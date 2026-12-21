import {
  istFundamentalQuartalSchaetzungIso,
  type FundamentalEinheit,
  type FundamentalFrequenz,
  type FundamentalMetrikZeile,
  type FundamentalPeriode,
} from '@/lib/portfolio-analyse/fundamentaldaten-types'

export function formatFundamentalPeriodeLabel(iso: string, frequenz?: FundamentalFrequenz): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return iso
  if (frequenz === 'quartal') {
    const month = Number(m[2])
    const q = month <= 3 ? 1 : month <= 6 ? 2 : month <= 9 ? 3 : 4
    return `Q${q} ${m[1].slice(2)}`
  }
  return `${m[3]}.${m[2]}.${m[1].slice(2)}`
}

export function formatFundamentalWert(
  wert: number | null | undefined,
  einheit: FundamentalEinheit,
  opts?: { nm?: boolean },
): string {
  if (opts?.nm) return 'NM'
  if (wert == null || !Number.isFinite(wert)) return '–'
  switch (einheit) {
    case 'prozent':
      return `${wert.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 2 })} %`
    case 'multiple':
      return `${wert.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}x`
    case 'ratio':
      return wert.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    case 'waehrung_usd_mio': {
      const usd = wert * 1_000_000
      // DE: Bio. = 10¹² (Trillion), Mrd. = 10⁹ (Billion) — nicht vertauschen.
      if (Math.abs(usd) >= 1e12) {
        return `${(usd / 1e12).toLocaleString('de-DE', { maximumFractionDigits: 2 })} Bio. $`
      }
      if (Math.abs(usd) >= 1e9) {
        return `${(usd / 1e9).toLocaleString('de-DE', { maximumFractionDigits: 2 })} Mrd. $`
      }
      if (Math.abs(usd) >= 1e6) {
        return `${(usd / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 2 })} Mio. $`
      }
      return `${usd.toLocaleString('de-DE', { maximumFractionDigits: 0 })} $`
    }
    case 'waehrung_usd_aktie':
      return `${wert.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`
    case 'aktien_mio':
      return `${wert.toLocaleString('de-DE', { maximumFractionDigits: 2 })} Mio.`
    case 'waehrung_usd':
      if (Math.abs(wert) >= 1e12) {
        return `${(wert / 1e12).toLocaleString('de-DE', { maximumFractionDigits: 2 })} Bio. $`
      }
      if (Math.abs(wert) >= 1e9) {
        return `${(wert / 1e9).toLocaleString('de-DE', { maximumFractionDigits: 2 })} Mrd. $`
      }
      if (Math.abs(wert) >= 1e6) {
        return `${(wert / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 2 })} Mio. $`
      }
      return `${wert.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`
    default:
      return wert.toLocaleString('de-DE', { maximumFractionDigits: 2 })
  }
}

export function cagrProzent(werte: number[], jahre: number): number | null {
  if (werte.length < 2 || jahre <= 0) return null
  const start = werte[0]
  const end = werte[werte.length - 1]
  if (start == null || end == null || start <= 0 || end <= 0) return null
  const cagr = (Math.pow(end / start, 1 / jahre) - 1) * 100
  return Number.isFinite(cagr) ? cagr : null
}

/**
 * Aufeinanderfolgende Jahre mit Sprung ≥ `maxFaktor` sind Einheiten-Mix
 * (Mio. vs. USD, etwa 1000×). Ein zyklisches Boom-Jahr (Speicher, Rohstoffe)
 * bleibt in der Reihe — sonst ist die CAGR leer, obwohl der 10-K den Sprung ausweist.
 * Aktien-Splits laufen über den eigenen Faktor 1,85, nicht über diesen Default.
 */
export function werteOhneNiveauSprung(werte: number[], maxFaktor = 15): number[] {
  const roh = werte.filter((v) => Number.isFinite(v) && v > 0)
  if (roh.length < 2) return roh
  const out: number[] = []
  for (let i = roh.length - 1; i >= 0; i--) {
    const cur = roh[i]!
    if (out.length === 0) {
      out.unshift(cur)
      continue
    }
    const ratio = out[0]! / cur
    if (ratio > maxFaktor || ratio < 1 / maxFaktor) break
    out.unshift(cur)
  }
  return out
}

/** Übliche Aktiensplit-Faktoren inkl. kumulierter Faktoren (z. B. 9 = 3×3 bei TPL, 7/28 bei AAPL, 50 bei CMG). */
export const SPLIT_FAKTOREN = [
  1.5, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 16, 20, 25, 27, 28, 30, 40, 50, 100,
] as const

function splitBandFuerFaktor(f: number): number {
  return f < 2 ? 0.06 : 0.10
}

/**
 * Erkennt, um welchen Faktor die *ältere* Zahl auf das jüngere (meist restated) Niveau
 * skaliert werden muss. `aelter/neuer ≈ 1/f` → Split f noch nicht in der alten Periode.
 * Wählt den engsten passenden Faktor (verhindert z. B. 9:1 → 10:1 Snapping).
 */
export function splitFaktorAelterZuNeuer(aelter: number, neuer: number): number | null {
  if (!(aelter > 0) || !(neuer > 0) || !Number.isFinite(aelter) || !Number.isFinite(neuer)) return null
  const ratio = aelter / neuer
  let bestFaktor: number | null = null
  let bestErr = Infinity
  for (const f of SPLIT_FAKTOREN) {
    const band = splitBandFuerFaktor(f)
    const errSplit = Math.abs(ratio * f - 1)
    if (errSplit <= band && errSplit < bestErr) {
      bestErr = errSplit
      bestFaktor = f
    }
    const errReverse = Math.abs(ratio / f - 1)
    if (errReverse <= band && errReverse < bestErr) {
      bestErr = errReverse
      bestFaktor = 1 / f
    }
  }
  return bestFaktor
}

/**
 * Skaliert ältere Aktienzahlen rückwärts auf den jüngsten Split-Stand und liefert
 * zusätzlich den je Periode angewendeten kumulativen Faktor (für EPS-Abgleich).
 * Chronologische Reihe (alt → neu).
 */
export function aktienreiheMitSplitFaktoren(werte: number[]): {
  bereinigt: number[]
  faktoren: number[]
} {
  const bereinigt = werte.map((v) => v)
  const faktoren = werte.map(() => 1)
  for (let i = bereinigt.length - 1; i >= 1; i--) {
    const neu = bereinigt[i]!
    const alt = bereinigt[i - 1]!
    const f = splitFaktorAelterZuNeuer(alt, neu)
    if (f == null) continue
    bereinigt[i - 1] = alt * f
    faktoren[i - 1] = f
  }
  return { bereinigt, faktoren }
}

/**
 * Skaliert ältere Aktienzahlen auf den jüngsten Split-Stand (rückwärts).
 * Sonst wirkt ein 10-für-1 wie Neuemission und zerstört Verwässerung/CAGR.
 * Chronologische Reihe (alt → neu).
 */
export function aktienreiheSplitBereinigt(werte: number[]): number[] {
  return aktienreiheMitSplitFaktoren(werte).bereinigt
}

function findeSplitFaktorFuerRatio(ratio: number, tol = 0.12): number | null {
  if (!Number.isFinite(ratio) || ratio <= 0) return null
  let bestF: number | null = null
  let bestErr = Infinity
  for (const f of SPLIT_FAKTOREN) {
    const errSplit = Math.abs(ratio / f - 1)
    if (errSplit <= tol && errSplit < bestErr) {
      bestErr = errSplit
      bestF = f
    }
    const errReverse = Math.abs(ratio * f - 1)
    if (errReverse <= tol && errReverse < bestErr) {
      bestErr = errReverse
      bestF = 1 / f
    }
  }
  return bestF
}

/**
 * Bereinigt eine chronologische EPS-Reihe gegen die angewendeten Aktien-Split-Faktoren
 * und (sofern vorhanden) gegen implied EPS = Nettogewinn / bereinigte Aktien.
 */
export function bereinigeEpsGegenSplitUndNettogewinn(params: {
  eps: (number | null)[]
  aktienBereinigt: (number | null)[]
  nettogewinn: (number | null)[]
  aktienSplitFaktoren: number[]
}): { eps: (number | null)[]; korrigiert: number } {
  const { eps, aktienBereinigt, nettogewinn, aktienSplitFaktoren } = params
  const out = eps.map((v) => v)
  let korrigiert = 0

  for (let i = 0; i < out.length; i++) {
    const curEps = out[i]
    if (curEps == null || !Number.isFinite(curEps) || curEps === 0) continue

    const sh = aktienBereinigt[i]
    const ni = nettogewinn[i]
    const f = aktienSplitFaktoren[i] ?? 1
    const impliedEps =
      sh != null && sh > 0 && ni != null && Number.isFinite(ni) && Math.abs(ni) > 0.5
        ? ni / sh
        : null

    if (f !== 1 && Number.isFinite(f) && f > 0) {
      const scaled = curEps / f
      if (impliedEps != null && Math.abs(impliedEps) > 0.001) {
        const errScaled = Math.abs(scaled - impliedEps) / Math.abs(impliedEps)
        const errRaw = Math.abs(curEps - impliedEps) / Math.abs(impliedEps)
        if (errScaled < errRaw) {
          out[i] = Math.abs(scaled) < 0.1 ? Math.round(scaled * 10000) / 10000 : Math.round(scaled * 1000) / 1000
          korrigiert++
          continue
        }
      } else {
        out[i] = Math.abs(scaled) < 0.1 ? Math.round(scaled * 10000) / 10000 : Math.round(scaled * 1000) / 1000
        korrigiert++
        continue
      }
    }

    if (impliedEps != null && Math.abs(impliedEps) > 0.001 && Math.sign(curEps) === Math.sign(impliedEps)) {
      const ratio = curEps / impliedEps
      const snapF = findeSplitFaktorFuerRatio(ratio, 0.12)
      if (snapF != null && snapF !== 1) {
        const scaled = curEps / snapF
        out[i] = Math.abs(scaled) < 0.1 ? Math.round(scaled * 10000) / 10000 : Math.round(scaled * 1000) / 1000
        korrigiert++
      }
    }
  }

  return { eps: out, korrigiert }
}

/**
 * Jahres-CAGR über ein festes Fenster (3J = 4 Punkte, 5J = 6 Punkte).
 * Verlustjahre in der Mitte bleiben als Jahr stehen und kürzen die Spanne nicht.
 * Start oder Ende ≤ 0 → keine CAGR (keine Basis). Ein einzelner Sprung ≥ `maxFaktor`
 * ist Einheiten-Mix; ein zyklischer Swing darunter (Speicher-FCF) bleibt drin.
 */
function cagrAusJahresfenster(werte: number[], punkte: number, jahre: number, maxFaktor = 50): number | null {
  const fenster = werte.filter((v) => Number.isFinite(v)).slice(-punkte)
  if (fenster.length < 2) return null
  const start = fenster[0]!
  const end = fenster[fenster.length - 1]!
  if (!(start > 0) || !(end > 0)) return null
  for (let i = 1; i < fenster.length; i++) {
    const prev = fenster[i - 1]!
    const cur = fenster[i]!
    if (!(prev > 0) || !(cur > 0)) continue
    const ratio = cur / prev
    if (ratio > maxFaktor || ratio < 1 / maxFaktor) return null
  }
  return cagrProzent([start, end], Math.min(jahre, fenster.length - 1))
}

export function cagr3AusSerie(werte: number[], opts?: { quartal?: boolean }): number | null {
  if (opts?.quartal) {
    const clean = werteOhneNiveauSprung(werte)
    if (clean.length < 13) return null
    return cagrProzent([clean[clean.length - 13]!, clean[clean.length - 1]!], 3)
  }
  return cagrAusJahresfenster(werte, 4, 3)
}

export function cagr5AusSerie(werte: number[], opts?: { quartal?: boolean }): number | null {
  if (opts?.quartal) {
    const clean = werteOhneNiveauSprung(werte)
    if (clean.length < 21) return null
    return cagrProzent([clean[clean.length - 21]!, clean[clean.length - 1]!], 5)
  }
  return cagrAusJahresfenster(werte, 6, 5)
}

/** 5J-Schnitt auf Quartal: jeder 4. TTM-Snapshot (≈ Jahresabstand). */
export function mittelLetzteJahresSnapshots(werte: number[], n: number, minN: number): number | null {
  if (werte.length < minN) return null
  const snaps: number[] = []
  for (let i = werte.length - 1; i >= 0 && snaps.length < n; i -= 4) {
    snaps.push(werte[i]!)
  }
  if (snaps.length < minN) {
    // Fallback: letzte n Werte (Jahresmodus)
    const slice = werte.slice(-n)
    if (slice.length < minN) return null
    return slice.reduce((a, b) => a + b, 0) / slice.length
  }
  return snaps.reduce((a, b) => a + b, 0) / snaps.length
}

/**
 * Jährliche CAGR über die jüngsten `maxJahre` (Verwässerung p.a.).
 * Splits / Einheitenwechsel (Sprung ≥ ~2×) kappen die Reihe — sonst wirkt ein
 * 10-für-1-Split wie massive Neuemission.
 */
export function cagrJaehrlichAusSerie(
  werte: number[],
  maxJahre = 5,
  maxFaktor = 1.85,
  opts?: { quartal?: boolean },
): number | null {
  const splitOk = aktienreiheSplitBereinigt(werte.filter((v) => Number.isFinite(v) && v > 0))
  let clean = werteOhneNiveauSprung(splitOk, maxFaktor)
  if (opts?.quartal) {
    // Jährliche Snapshots: jeder 4. Punkt von hinten
    const snaps: number[] = []
    for (let i = clean.length - 1; i >= 0 && snaps.length < maxJahre + 1; i -= 4) {
      snaps.unshift(clean[i]!)
    }
    clean = snaps
  }
  const fenster = clean.slice(-(maxJahre + 1))
  if (fenster.length < 2) return null
  return cagrProzent(fenster, fenster.length - 1)
}

/**
 * Consensus vs. letztes Ist. Sprung über 75 % ist meist Einheiten- oder Perioden-Mix.
 * Hat das letzte gemeldete Jahr selbst stärker zugelegt oder nachgegeben, gilt derselbe
 * Spielraum für die nächste Schätzung (zyklische Titel, z. B. Speicher). Darüber bleiben
 * nur noch Größenordnungs-Fehler draußen.
 */
export const SCHAETZUNG_VS_IST_MAX_FAKTOR = 1.75
const SCHAETZUNG_FAKTOR_HARD_CAP = 12

export function schaetzFaktorDeckel(letzterIstFaktor: number | null): number {
  const basis = SCHAETZUNG_VS_IST_MAX_FAKTOR
  if (letzterIstFaktor == null || !Number.isFinite(letzterIstFaktor) || letzterIstFaktor <= 0) return basis
  const extrem = Math.max(letzterIstFaktor, 1 / letzterIstFaktor)
  if (extrem <= basis) return basis
  return Math.min(SCHAETZUNG_FAKTOR_HARD_CAP, extrem * 1.25)
}

export function istSchaetzungZumVorjahrPlausibel(
  aktuell: number,
  vorjahr: number,
  maxFaktor = SCHAETZUNG_VS_IST_MAX_FAKTOR,
): boolean {
  if (!(aktuell > 0) || !(vorjahr > 0)) return false
  const r = aktuell / vorjahr
  return r <= maxFaktor && r >= 1 / maxFaktor
}

function letzterPositiverIstFaktor(
  werte: Record<string, number | null>,
  histKeys: string[],
): number | null {
  const positiv: number[] = []
  for (const k of histKeys) {
    const v = werte[k]
    if (v != null && Number.isFinite(v) && v > 0) positiv.push(v)
  }
  if (positiv.length < 2) return null
  const alt = positiv[positiv.length - 2]!
  const neu = positiv[positiv.length - 1]!
  if (!(alt > 0)) return null
  return neu / alt
}

function istNiveauSchaetzZeile(z: FundamentalMetrikZeile): boolean {
  return z.einheit === 'waehrung_usd_aktie' || z.einheit === 'waehrung_usd_mio' || z.einheit === 'waehrung_usd'
}

const NIVEAU_ZU_ABHAENGIGEN_ZEILEN: Record<string, string[]> = {
  eps: ['eps_wachstum_schaetzung', 'kgv'],
  umsatz: ['umsatz_wachstum_schaetzung', 'ps'],
  fcf: ['pfcf', 'fcf_rendite'],
  ebitda: ['ev_ebitda'],
  ebit: ['ev_ebit'],
}

function abhaengigeZeilenFuerNiveau(niveauId: string): string[] {
  const basis = niveauId.replace(/_schaetzung$/, '')
  return NIVEAU_ZU_ABHAENGIGEN_ZEILEN[basis] ?? [`${basis}_wachstum_schaetzung`]
}

function keysZumNullenFuerZeile(
  zeileId: string,
  nulledKeysById: Map<string, Set<string>>,
): Set<string> {
  const out = new Set<string>()
  for (const [niveauId, keys] of nulledKeysById) {
    if (!abhaengigeZeilenFuerNiveau(niveauId).includes(zeileId)) continue
    for (const k of keys) out.add(k)
  }
  return out
}

/**
 * Nullt Schätzwerte, die nicht zum letzten Ist passen (Quartal vs. GJ, Split, Mix).
 * Gilt für alle Titel — Chart, Tabelle und Cache-Lesen.
 */
export function bereinigeSchaetzungsniveausInZeilen(
  perioden: FundamentalPeriode[],
  zeilen: FundamentalMetrikZeile[],
): FundamentalMetrikZeile[] {
  const histKeys = perioden.filter((p) => !p.istLtm && !p.istNtm && !p.istSchaetzung).map((p) => p.iso)
  const jahresSchaetzKeys = perioden
    .filter((p) => p.istSchaetzung && !istFundamentalQuartalSchaetzungIso(p.iso))
    .map((p) => p.iso)
  const quartalSchaetzKeys = perioden.filter((p) => istFundamentalQuartalSchaetzungIso(p.iso)).map((p) => p.iso)
  const hatJahresSchaetz = jahresSchaetzKeys.length > 0
  const nulledKeysById = new Map<string, Set<string>>()

  const cleaned = zeilen.map((z) => {
    if (!istNiveauSchaetzZeile(z)) return z
    const werte = { ...z.werte }
    let changed = false
    const nulled = new Set<string>()
    if (hatJahresSchaetz) {
      for (const k of quartalSchaetzKeys) {
        if (werte[k] != null) {
          werte[k] = null
          changed = true
          nulled.add(k)
        }
      }
    }
    let lastHist: number | null = null
    for (let i = histKeys.length - 1; i >= 0; i--) {
      const v = werte[histKeys[i]!]
      if (v != null && Number.isFinite(v) && v > 0) {
        lastHist = v
        break
      }
    }
    let prev = lastHist
    const deckel = schaetzFaktorDeckel(letzterPositiverIstFaktor(werte, histKeys))
    for (const k of jahresSchaetzKeys) {
      const v = werte[k]
      if (v == null || !Number.isFinite(v) || v <= 0) continue
      if (prev != null && !istSchaetzungZumVorjahrPlausibel(v, prev, deckel)) {
        werte[k] = null
        changed = true
        nulled.add(k)
        continue
      }
      prev = v
    }
    if (nulled.size > 0) nulledKeysById.set(z.id, nulled)
    return changed ? { ...z, werte } : z
  })

  return cleaned.map((z) => {
    const keys = keysZumNullenFuerZeile(z.id, nulledKeysById)
    if (keys.size === 0) return z
    const werte = { ...z.werte }
    let changed = false
    for (const k of keys) {
      if (werte[k] != null) {
        werte[k] = null
        changed = true
      }
    }
    return changed ? { ...z, werte } : z
  })
}

/** Schätz-Spalten ohne jeden Restwert (nach Niveau-Bereinigung) nicht mehr auf die Achse. */
export function periodenOhneLeereSchaetzungen(
  perioden: FundamentalPeriode[],
  zeilen: FundamentalMetrikZeile[],
): FundamentalPeriode[] {
  return perioden.filter((p) => {
    if (!p.istSchaetzung) return true
    return zeilen.some((z) => {
      const v = z.werte[p.iso]
      return v != null && Number.isFinite(v)
    })
  })
}

export function formatYahooUmsatzUsd(wert: number | null | undefined): string {
  if (wert == null || !Number.isFinite(wert)) return '–'
  return formatFundamentalWert(wert, 'waehrung_usd')
}

/** Vorjahresveränderung in Prozent; `null` wenn nicht berechenbar. */
export function yoyAenderungPct(
  aktuell: number | null | undefined,
  vorjahr: number | null | undefined,
): number | null {
  if (aktuell == null || vorjahr == null || !Number.isFinite(aktuell) || !Number.isFinite(vorjahr)) return null
  if (vorjahr === 0) return null
  const pct = ((aktuell - vorjahr) / Math.abs(vorjahr)) * 100
  return Number.isFinite(pct) ? pct : null
}

function kalenderQuartalAusIso(iso: string): { jahr: number; q: 1 | 2 | 3 | 4 } | null {
  const m = iso.match(/^(\d{4})-(\d{2})-\d{2}$/)
  if (!m) return null
  const month = Number(m[2])
  const q = month <= 3 ? 1 : month <= 6 ? 2 : month <= 9 ? 3 : 4
  return { jahr: Number(m[1]), q }
}

function medianTageabstand(isos: string[]): number | null {
  if (isos.length < 3) return null
  const gaps: number[] = []
  for (let i = 1; i < isos.length; i++) {
    const d =
      (Date.parse(`${isos[i]}T00:00:00Z`) - Date.parse(`${isos[i - 1]}T00:00:00Z`)) / 86_400_000
    if (Number.isFinite(d) && d > 20) gaps.push(d)
  }
  if (gaps.length === 0) return null
  const s = [...gaps].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)] ?? null
}

/**
 * ISO der Vorjahresperiode — nie Vorquartal.
 * Quartal/Halbjahr: gleiches Q/H im Vorjahr (über Label oder Kalenderquartal).
 * Geschäftsjahr: Datum − 1 Jahr (±20 Tage).
 */
export function yoyVorperiodeIso(
  iso: string,
  perioden: { iso: string; label?: string }[],
): string | null {
  const self = perioden.find((p) => p.iso === iso)
  const lab = self?.label?.trim().toUpperCase() ?? ''
  const qLab = /^(Q[1-4]|H[12])\s+(\d{2})$/.exec(lab)
  if (qLab) {
    const yy = Number(qLab[2]) - 1
    if (yy >= 0) {
      const zielLabel = `${qLab[1]} ${String(yy).padStart(2, '0')}`
      const hit = perioden.find((p) => p.iso !== iso && p.label?.trim().toUpperCase() === zielLabel)
      if (hit) return hit.iso
    }
  }

  const curQ = kalenderQuartalAusIso(iso)
  if (curQ) {
    const sameQ = perioden.filter((p) => {
      if (p.iso === iso) return false
      const o = kalenderQuartalAusIso(p.iso)
      return o != null && o.q === curQ.q && o.jahr === curQ.jahr - 1
    })
    if (sameQ.length === 1) return sameQ[0]!.iso
    if (sameQ.length > 1) {
      const zielMs = Date.parse(`${curQ.jahr - 1}${iso.slice(4)}T00:00:00Z`)
      let best = sameQ[0]!.iso
      let bestDiff = Infinity
      for (const p of sameQ) {
        const d = Math.abs(Date.parse(`${p.iso}T00:00:00Z`) - zielMs)
        if (d < bestDiff) {
          bestDiff = d
          best = p.iso
        }
      }
      return best
    }
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null
  const ziel = `${Number(iso.slice(0, 4)) - 1}${iso.slice(4)}`
  if (perioden.some((p) => p.iso === ziel)) return ziel
  const zielMs = Date.parse(`${ziel}T00:00:00Z`)
  if (Number.isFinite(zielMs)) {
    let best: string | null = null
    let bestDiff = Infinity
    for (const p of perioden) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(p.iso) || p.iso === iso) continue
      const d = Math.abs(Date.parse(`${p.iso}T00:00:00Z`) - zielMs)
      if (d < bestDiff && d <= 20 * 24 * 60 * 60 * 1000) {
        bestDiff = d
        best = p.iso
      }
    }
    if (best) return best
  }

  const dates = perioden
    .map((p) => p.iso)
    .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x))
    .sort()
  const idx = dates.indexOf(iso)
  if (idx < 0) return null
  const gap = medianTageabstand(dates)
  const schritte = gap != null && gap < 120 ? 4 : gap != null && gap < 220 ? 2 : 1
  return idx >= schritte ? dates[idx - schritte]! : null
}

export function formatYoyPct(pct: number): string {
  const abs = Math.abs(pct)
  const v =
    abs >= 100
      ? pct.toLocaleString('de-DE', { maximumFractionDigits: 0 })
      : pct.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  return `${pct > 0 ? '+' : ''}${v} %`
}
