/**
 * Deterministische Plausibilitäts- & Buchhaltungs-Identitäts-Engine für alle Aktien.
 *
 * Läuft kostenfrei in <1 ms ohne LLM-Aufruf nach dem Daten-Merge und beim Cache-Lesen.
 * Erkennt und repariert systemische SEC-/Yahoo-/Scraping-Fehlerklassen:
 *   - EPS × Aktien ≠ Nettogewinn (Split-Versatz)
 *   - FCF ≠ OCF − |CapEx| bzw. TTM-CapEx-Explosion durch M&A/Mineral-Akquisitionen
 *   - Isolierte Phantom-Bilanzwerte (z. B. RealEstate als Vorräte in einem Einzeljahr)
 *   - Bruttogewinn > Umsatz (Bruttomarge > 100 %)
 *   - Einheiten-/1.000×-/1.000.000×-Ausreißer (Buybacks, CapEx, D&A, Aktien, Segmente)
 *   - Stale-/fehlende TTM-Werte, falsche Kundenkonzentrations-Matches, Refi-Quoten > 100 %
 */

import {
  bereinigeEpsGegenSplitUndNettogewinn,
} from '@/lib/portfolio-analyse/fundamentaldaten-format'
import {
  FUNDAMENTAL_TTM_KEY,
  type FundamentalMetrikZeile,
  type FundamentaldatenPaket,
  type FundamentalPeriode,
} from '@/lib/portfolio-analyse/fundamentaldaten-types'

export type PlausibilitaetsSchwere = 'fehler' | 'warnung'

export type PlausibilitaetsBefund = {
  code: string
  schwere: PlausibilitaetsSchwere
  zeileId?: string
  periode?: string
  meldung: string
}

function findeZeile(zeilen: FundamentalMetrikZeile[], id: string): FundamentalMetrikZeile | undefined {
  return zeilen.find((z) => z.id === id)
}

function histIsos(perioden: FundamentalPeriode[]): string[] {
  return perioden
    .filter((p) => !p.istLtm && !p.istNtm && !p.istSchaetzung && /^\d{4}-\d{2}-\d{2}$/.test(p.iso))
    .map((p) => p.iso)
    .sort()
}

function istZahl(v: number | null | undefined): v is number {
  return v != null && Number.isFinite(v)
}

function aktualisiereFcfZeile(zeilen: FundamentalMetrikZeile[], keys: string[]): void {
  const ocf = findeZeile(zeilen, 'ocf')
  const capex = findeZeile(zeilen, 'capex')
  if (!ocf || !capex) return
  let fcf = findeZeile(zeilen, 'fcf')
  if (!fcf) {
    fcf = {
      id: 'fcf',
      label: 'Free Cashflow (FCF)',
      gruppe: 'cashflow',
      einheit: 'waehrung_usd_mio',
      werte: {},
      macrotrendsStatement: 'cash-flow-statement',
    }
    zeilen.push(fcf)
  }
  for (const k of keys) {
    const o = ocf.werte[k]
    const c = capex.werte[k]
    if (!istZahl(o) || !istZahl(c)) continue
    fcf.werte[k] = o - Math.abs(c)
  }
}

function aktualisiereAbgeleiteteZeilen(
  perioden: FundamentalPeriode[],
  zeilen: FundamentalMetrikZeile[],
  keys: string[],
): void {
  const umsatz = findeZeile(zeilen, 'umsatz')
  const brutto = findeZeile(zeilen, 'bruttogewinn')
  const capex = findeZeile(zeilen, 'capex')
  const da = findeZeile(zeilen, 'da')
  const forderungen = findeZeile(zeilen, 'forderungen')
  const istQuartal = perioden.some((p) => /Q[1-4]/.test(p.label))

  const bruttoMarge = findeZeile(zeilen, 'bruttomarge')
  if (bruttoMarge && brutto && umsatz) {
    for (const k of keys) {
      const b = brutto.werte[k]
      const u = umsatz.werte[k]
      if (istZahl(b) && istZahl(u) && u > 0) {
        bruttoMarge.werte[k] = (b / u) * 100
      } else if (bruttoMarge.werte[k] != null && istZahl(bruttoMarge.werte[k]) && bruttoMarge.werte[k]! > 100.1) {
        bruttoMarge.werte[k] = null
      }
    }
  }

  const capexDa = findeZeile(zeilen, 'capex_da_ratio')
  if (capexDa && capex && da) {
    for (const k of keys) {
      const c = capex.werte[k]
      const d = da.werte[k]
      if (istZahl(c) && istZahl(d) && d !== 0 && capexDa.werte[k] == null) {
        capexDa.werte[k] = Math.abs(c) / Math.abs(d)
      }
    }
  }

  if (!istQuartal) {
    const fordUmschlag = findeZeile(zeilen, 'forderungsumschlag')
    const dso = findeZeile(zeilen, 'dso')
    if (fordUmschlag && forderungen && umsatz) {
      for (const k of keys) {
        if (fordUmschlag.werte[k] != null) continue
        const f = forderungen.werte[k]
        const u = umsatz.werte[k]
        if (istZahl(f) && istZahl(u) && f > 0 && u > 0) {
          fordUmschlag.werte[k] = u / f
        }
      }
    }
    if (dso && forderungen && umsatz) {
      for (const k of keys) {
        if (dso.werte[k] != null) continue
        const f = forderungen.werte[k]
        const u = umsatz.werte[k]
        if (istZahl(f) && istZahl(u) && f > 0 && u > 0) {
          dso.werte[k] = (f / u) * 365
        }
      }
    }
  }
}

/**
 * Repariert deterministische Daten-/Einheiten-/Split-Fehler direkt in den Zeilen (in-place)
 * und gibt alle vorgenommenen Korrekturen und verbleibenden Warnungen zurück.
 */
export function bereinigeFundamentaldatenPlausibilitaet(
  perioden: FundamentalPeriode[],
  zeilen: FundamentalMetrikZeile[],
): PlausibilitaetsBefund[] {
  const befunde: PlausibilitaetsBefund[] = []
  const hKeys = histIsos(perioden)
  const mitTtm = perioden.some((p) => p.iso === FUNDAMENTAL_TTM_KEY || p.istLtm)
  const alleKeys = mitTtm ? [...hKeys, FUNDAMENTAL_TTM_KEY] : [...hKeys]
  const letztesJahrKey = hKeys[hKeys.length - 1] ?? null

  // 0) Frühe XBRL-Tippfehler bei Aktienanzahl (z. B. NVDA 2008/2009: Tausender statt Millionen gemeldet)
  const epsZ = findeZeile(zeilen, 'eps')
  const aktienZ = findeZeile(zeilen, 'aktien')
  const nettoZ = findeZeile(zeilen, 'nettogewinn')
  if (epsZ && aktienZ && nettoZ && alleKeys.length > 0) {
    for (const k of alleKeys) {
      const e = epsZ.werte[k]
      const s = aktienZ.werte[k]
      const ni = nettoZ.werte[k]
      if (!istZahl(e) || !istZahl(s) || !istZahl(ni) || s <= 0 || Math.abs(e) < 0.01) continue
      const implRaw = ni / s
      const impl1000 = ni / (s * 1000)
      const errRaw = Math.abs(implRaw - e) / Math.abs(e)
      const err1000 = Math.abs(impl1000 - e) / Math.abs(e)
      if (errRaw > 50 && err1000 < 0.15) {
        aktienZ.werte[k] = Math.round(s * 1000 * 1000) / 1000
        befunde.push({
          code: 'AKTIEN_1000X_KORRIGIERT',
          schwere: 'warnung',
          zeileId: 'aktien',
          periode: k,
          meldung: `Aktienanzahl (${s}M) war um 1.000× zu klein vs. EPS/NI — auf ${aktienZ.werte[k]}M korrigiert.`,
        })
      }
    }

    // 1) EPS × Aktien ≈ Nettogewinn (Split-Versatz korrigieren)
    const res = bereinigeEpsGegenSplitUndNettogewinn({
      eps: alleKeys.map((k) => epsZ.werte[k] ?? null),
      aktienBereinigt: alleKeys.map((k) => aktienZ.werte[k] ?? null),
      nettogewinn: alleKeys.map((k) => nettoZ.werte[k] ?? null),
      aktienSplitFaktoren: alleKeys.map(() => 1),
    })
    if (res.korrigiert > 0) {
      for (let i = 0; i < alleKeys.length; i++) {
        epsZ.werte[alleKeys[i]!] = res.eps[i] ?? null
      }
      befunde.push({
        code: 'EPS_SPLIT_KORRIGIERT',
        schwere: 'warnung',
        zeileId: 'eps',
        meldung: `${res.korrigiert} EPS-Wert(e) über Nettogewinn / bereinigte Aktien split-bereinigt.`,
      })
    }
  }

  // 2) Extremwert-/Einheiten-Guard (1.000× / 1.000.000× Artefakte)
  const umsatzZ = findeZeile(zeilen, 'umsatz')
  const ocfZ = findeZeile(zeilen, 'ocf')
  const buybackZ = findeZeile(zeilen, 'aktienrueckkauf')
  const capexZ = findeZeile(zeilen, 'capex')

  if (buybackZ && ocfZ) {
    for (const k of alleKeys) {
      const b = buybackZ.werte[k]
      const o = ocfZ.werte[k]
      if (istZahl(b) && Math.abs(b) > 100_000 && (!istZahl(o) || Math.abs(b) > Math.max(10, Math.abs(o)) * 20)) {
        buybackZ.werte[k] = null
        befunde.push({
          code: 'BUYBACK_EINHEITEN_AUSREISSER',
          schwere: 'fehler',
          zeileId: 'aktienrueckkauf',
          periode: k,
          meldung: `Buyback-Ausreißer (${b} Mio.) entfernt (Einheitenfehler).`,
        })
      }
    }
  }

  if (capexZ && umsatzZ) {
    for (const k of alleKeys) {
      const c = capexZ.werte[k]
      const u = umsatzZ.werte[k]
      if (istZahl(c) && istZahl(u) && u > 10 && Math.abs(c) > u * 20) {
        capexZ.werte[k] = null
        befunde.push({
          code: 'CAPEX_EINHEITEN_AUSREISSER',
          schwere: 'fehler',
          zeileId: 'capex',
          periode: k,
          meldung: `CapEx-Ausreißer (${c} Mio. vs. Umsatz ${u} Mio.) entfernt.`,
        })
      }
    }
  }

  // 3) TTM-CapEx-Regime-Schutz (z. B. Yahoo-CapEx mischt Mineral-/Land-Akquisitionen hinein)
  if (mitTtm && capexZ && ocfZ && letztesJahrKey) {
    const cTtm = capexZ.werte[FUNDAMENTAL_TTM_KEY]
    const cGj = capexZ.werte[letztesJahrKey]
    const oTtm = ocfZ.werte[FUNDAMENTAL_TTM_KEY]
    const oGj = ocfZ.werte[letztesJahrKey]
    if (
      istZahl(cTtm) &&
      istZahl(cGj) &&
      Math.abs(cGj) > 0.5 &&
      Math.abs(cTtm) > Math.abs(cGj) * 4 &&
      istZahl(oTtm) &&
      istZahl(oGj) &&
      Math.abs(oGj) > 0.5 &&
      Math.abs(oTtm / oGj) < 2
    ) {
      capexZ.werte[FUNDAMENTAL_TTM_KEY] = null
      befunde.push({
        code: 'TTM_CAPEX_REGIME_BRUCH',
        schwere: 'warnung',
        zeileId: 'capex',
        periode: FUNDAMENTAL_TTM_KEY,
        meldung: `TTM-CapEx (${Math.round(cTtm)} Mio.) weicht >4× vom letzten GJ (${Math.round(cGj)} Mio.) ab (Akquisitions-Mix) — verworfen.`,
      })
    }
  }

  // 4) FCF = OCF − |CapEx| konsistent halten
  const fcfZ = findeZeile(zeilen, 'fcf')
  if (ocfZ && capexZ) {
    for (const k of alleKeys) {
      const o = ocfZ.werte[k]
      const c = capexZ.werte[k]
      if (!istZahl(o) || !istZahl(c)) {
        // Wenn TTM-CapEx gerade entfernt wurde, darf ein veralteter/widersprüchlicher Yahoo-TTM-FCF nicht stehen bleiben
        if (k === FUNDAMENTAL_TTM_KEY && fcfZ && istZahl(fcfZ.werte[k]) && istZahl(o) && !istZahl(c)) {
          const fTtm = fcfZ.werte[k]!
          const fGj = letztesJahrKey ? fcfZ.werte[letztesJahrKey] : null
          if (istZahl(fGj) && fGj > 0 && fTtm < fGj * 0.45 && o > fGj * 0.7) {
            fcfZ.werte[k] = null
            befunde.push({
              code: 'TTM_FCF_VERZERRT',
              schwere: 'warnung',
              zeileId: 'fcf',
              periode: k,
              meldung: `TTM-FCF (${Math.round(fTtm)} Mio.) widerspricht OCF (${Math.round(o)} Mio.) und letztem GJ-FCF (${Math.round(fGj)} Mio.) — verworfen.`,
            })
          }
        }
        continue
      }
      const erwartet = o - Math.abs(c)
      if (!fcfZ) continue
      const ist = fcfZ.werte[k]
      const tol = Math.max(2, Math.abs(erwartet) * 0.03)
      if (!istZahl(ist) || Math.abs(ist - erwartet) > tol) {
        fcfZ.werte[k] = Math.round(erwartet * 1000) / 1000
      }
    }
    aktualisiereFcfZeile(zeilen, alleKeys)
  }

  // 5) Isolierter Phantom-Bilanzwert (z. B. RealEstate in einem einzigen Yahoo-Jahr als Vorräte)
  const assetsZ = findeZeile(zeilen, 'gesamtvermoegen')
  for (const id of ['vorraete', 'goodwill'] as const) {
    const z = findeZeile(zeilen, id)
    if (!z || hKeys.length < 4) continue
    const gefuellt = hKeys.filter((k) => istZahl(z.werte[k]) && z.werte[k]! > 0)
    if (gefuellt.length === 1) {
      const k = gefuellt[0]!
      const idx = hKeys.indexOf(k)
      const istMitteljahr = idx > 0 && idx < hKeys.length - 1
      const val = z.werte[k]!
      const assets = assetsZ?.werte[k]
      if (istMitteljahr && (!istZahl(assets) || val > assets * 0.1)) {
        z.werte[k] = null
        befunde.push({
          code: 'PHANTOM_BILANZWERT',
          schwere: 'warnung',
          zeileId: id,
          periode: k,
          meldung: `Isolierter ${id}-Wert (${val} Mio.) in ${k} entfernt (wahrscheinlich Mapping-Artefakt).`,
        })
      }
    }
  }

  // 6) Bruttogewinn ≤ Umsatz
  const bruttoZ = findeZeile(zeilen, 'bruttogewinn')
  if (bruttoZ && umsatzZ) {
    for (const k of alleKeys) {
      const b = bruttoZ.werte[k]
      const u = umsatzZ.werte[k]
      if (istZahl(b) && istZahl(u) && u > 0 && b > u * 1.01) {
        bruttoZ.werte[k] = null
        befunde.push({
          code: 'BRUTTO_GROESSER_UMSATZ',
          schwere: 'fehler',
          zeileId: 'bruttogewinn',
          periode: k,
          meldung: `Bruttogewinn (${b} Mio.) > Umsatz (${u} Mio.) in ${k} — entfernt.`,
        })
      }
    }
  }

  // 7) Abgeleitete Zeilen nachrechnen
  aktualisiereAbgeleiteteZeilen(perioden, zeilen, alleKeys)

  return befunde
}

const FALSCHE_KUNDEN_RE = /\b(?:jurisdiction|tax|taxes|state|federal|county|district)\b|\bno\s+individual\b/i

/**
 * Reines Read-Only-Audit über ein fertiges `FundamentaldatenPaket`.
 * Eignet sich für Unit-Tests, Live-Audits und Laufzeit-Monitoring (0 LLM-Kosten).
 */
export function pruefeFundamentaldatenPlausibilitaet(
  paket: FundamentaldatenPaket,
): PlausibilitaetsBefund[] {
  const befunde: PlausibilitaetsBefund[] = []
  if (!paket.ok) return befunde

  const hKeys = histIsos(paket.perioden)
  const umsatzZ = findeZeile(paket.zeilen, 'umsatz')
  const epsZ = findeZeile(paket.zeilen, 'eps')
  const aktienZ = findeZeile(paket.zeilen, 'aktien')
  const nettoZ = findeZeile(paket.zeilen, 'nettogewinn')
  const ocfZ = findeZeile(paket.zeilen, 'ocf')
  const capexZ = findeZeile(paket.zeilen, 'capex')
  const fcfZ = findeZeile(paket.zeilen, 'fcf')
  const bruttoZ = findeZeile(paket.zeilen, 'bruttogewinn')
  const buybackZ = findeZeile(paket.zeilen, 'aktienrueckkauf')

  // 1) EPS × Shares ≈ NI
  if (epsZ && aktienZ && nettoZ) {
    for (const k of hKeys) {
      const e = epsZ.werte[k]
      const s = aktienZ.werte[k]
      const ni = nettoZ.werte[k]
      if (!istZahl(e) || !istZahl(s) || !istZahl(ni) || s <= 0 || Math.abs(ni) < 5) continue
      const impl = e * s
      const relErr = Math.abs(impl - ni) / Math.abs(ni)
      if (relErr > 0.35) {
        befunde.push({
          code: 'EPS_MAL_AKTIEN_MISMATCH',
          schwere: 'fehler',
          zeileId: 'eps',
          periode: k,
          meldung: `EPS (${e}) × Aktien (${s.toFixed(2)}M) = ${impl.toFixed(1)}M ≠ Nettogewinn ${ni.toFixed(1)}M (${(relErr * 100).toFixed(0)} %).`,
        })
      }
    }
  }

  // 2) FCF = OCF − |CapEx|
  if (ocfZ && capexZ && fcfZ) {
    for (const k of [...hKeys, FUNDAMENTAL_TTM_KEY]) {
      const o = ocfZ.werte[k]
      const c = capexZ.werte[k]
      const f = fcfZ.werte[k]
      if (!istZahl(o) || !istZahl(c) || !istZahl(f)) continue
      const erwartet = o - Math.abs(c)
      const tol = Math.max(2, Math.abs(erwartet) * 0.05)
      if (Math.abs(f - erwartet) > tol) {
        befunde.push({
          code: 'FCF_IDENTITAET',
          schwere: 'fehler',
          zeileId: 'fcf',
          periode: k,
          meldung: `FCF (${f.toFixed(1)}M) ≠ OCF (${o.toFixed(1)}M) − |CapEx| (${Math.abs(c).toFixed(1)}M) = ${erwartet.toFixed(1)}M.`,
        })
      }
    }
  }

  // 3) Skalierungs-Plausibilität (Buyback, CapEx)
  if (buybackZ && ocfZ) {
    for (const k of hKeys) {
      const b = buybackZ.werte[k]
      const o = ocfZ.werte[k]
      if (istZahl(b) && Math.abs(b) > 100_000 && (!istZahl(o) || Math.abs(b) > Math.max(10, Math.abs(o)) * 20)) {
        befunde.push({
          code: 'BUYBACK_SKALIERUNG',
          schwere: 'fehler',
          zeileId: 'aktienrueckkauf',
          periode: k,
          meldung: `Buyback unplausibel groß: ${b} Mio. USD.`,
        })
      }
    }
  }

  // 4) Bruttogewinn ≤ Umsatz
  if (bruttoZ && umsatzZ) {
    for (const k of hKeys) {
      const b = bruttoZ.werte[k]
      const u = umsatzZ.werte[k]
      if (istZahl(b) && istZahl(u) && u > 0 && b > u * 1.02) {
        befunde.push({
          code: 'BRUTTOMARGE_UEBER_100',
          schwere: 'fehler',
          zeileId: 'bruttogewinn',
          periode: k,
          meldung: `Bruttogewinn (${b.toFixed(1)}M) > Umsatz (${u.toFixed(1)}M).`,
        })
      }
    }
  }

  // 5) Key-Metrics-Konsistenz: FCF-Rendite ≈ 100 / P/FCF
  const fcfRendite = paket.keyMetrics.find((m) => m.id === 'ltm_fcf_rendite')?.zahl
  const pfcf = paket.keyMetrics.find((m) => m.id === 'ltm_pfcf')?.zahl
  if (istZahl(fcfRendite) && istZahl(pfcf) && pfcf > 0) {
    const check = 100 / pfcf
    if (Math.abs(fcfRendite - check) > 0.5) {
      befunde.push({
        code: 'FCF_RENDITE_MISMATCH',
        schwere: 'fehler',
        zeileId: 'ltm_fcf_rendite',
        meldung: `FCF-Rendite (${fcfRendite.toFixed(2)} %) ≠ 100 / P/FCF (${check.toFixed(2)} %).`,
      })
    }
  }

  // 6) Segmente vs. Konzernumsatz
  const segHist = paket.erweitert?.secSegmentHistorie?.produkt
  if (segHist && umsatzZ) {
    for (const j of segHist.jahre) {
      const iso = hKeys.find((k) => Number(k.slice(0, 4)) === j.jahr)
      if (!iso) continue
      const konzern = umsatzZ.werte[iso]
      if (!istZahl(konzern) || konzern <= 0) continue
      const sum = j.segmente.reduce((a, s) => a + (s.umsatzMio ?? 0), 0)
      const ratio = sum / konzern
      if (ratio < 0.8 || ratio > 1.2) {
        befunde.push({
          code: 'SEGMENT_SUMME_MISMATCH',
          schwere: 'fehler',
          zeileId: 'secSegmentHistorie',
          periode: String(j.jahr),
          meldung: `Segment-Summe (${sum.toFixed(1)}M) weicht stark vom Umsatz (${konzern.toFixed(1)}M) ab (Ratio ${ratio.toFixed(2)}).`,
        })
      }
    }
  }

  // 7) Kundenkonzentration auf bekannte Regex-Fehltreffer prüfen
  for (const k of paket.erweitert?.secSegmentHistorie?.zusatz?.kundenKonzentrationHistorie ?? []) {
    if (k.name && FALSCHE_KUNDEN_RE.test(k.name)) {
      befunde.push({
        code: 'KUNDEN_REGEX_FEHLTREFFER',
        schwere: 'fehler',
        zeileId: 'kundenKonzentrationHistorie',
        periode: String(k.jahr),
        meldung: `Ungültiger Kundenname: "${k.name}".`,
      })
    }
  }

  // 8) Debt-Refi-Quote ≤ 100 %
  const refi = paket.erweitert?.debtMaturity?.refiAnteil24mPct
  if (istZahl(refi) && refi > 100) {
    befunde.push({
      code: 'REFI_QUOTE_UEBER_100',
      schwere: 'fehler',
      zeileId: 'debtMaturity',
      meldung: `Refi-Anteil 24M > 100 % (${refi} %).`,
    })
  }

  // 9) Unskalierte CompanyFacts-Werte
  const cf = paket.erweitert?.secSegmentHistorie?.kennzahlen
  if (cf) {
    for (const [label, arr] of [
      ['capexMio', cf.capexMio],
      ['aktienrueckkaufMio', cf.aktienrueckkaufMio],
      ['abschreibungMio', cf.abschreibungMio],
      ['verwässerteAktienMio', cf.verwässerteAktienMio],
    ] as const) {
      for (const p of arr) {
        if (Math.abs(p.wert) > 1_000_000) {
          befunde.push({
            code: 'COMPANYFACTS_UNSKALIERT',
            schwere: 'fehler',
            zeileId: label,
            periode: String(p.jahr),
            meldung: `CompanyFacts ${label} (${p.jahr}) unskaliert: ${p.wert}.`,
          })
        }
      }
    }
  }

  return befunde
}
