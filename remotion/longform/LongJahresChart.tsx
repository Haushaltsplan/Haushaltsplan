/** Jahreschart des Zahlen-Kapitels. Balken, Linien oder zwei Reihen, Schätzjahre blasser. */
import { useMemo } from 'react'
import { AbsoluteFill, interpolateColors, useCurrentFrame } from 'remotion'
import { evolvePath, getLength, getPointAtLength } from '@remotion/paths'
import { geldKurz, multiple, pct } from '../../lib/youtube/longform/longform-format'
import { ermittleForensicTriggerFrame } from '../../lib/youtube/longform/longform-forensic-logik'
import { berechneJahresAchse, bereinigeBewertungsReihen, waehleSchuldenNetCashOverride } from '../../lib/youtube/longform/longform-sync'
import type { LongformJahresGross, LongformJahreslinie, LongformJahrespunkt, LongformJahresreihe } from '../../lib/youtube/longform/longform-types'
import { aktiverSatz, ein, type SzeneProps } from './long-bausteine'
import { LongCompanyLogo } from './LongCompanyLogo'
import { aktiveMarke, mitJahre, satzZahlen, type ZahlenMarke } from './long-zahlen-satz'
import { LONG_DISPLAY, LONG_GRUEN, LONG_LINIE, LONG_MONO, LONG_MUTED, LONG_RAND_X, LONG_ROT, LONG_SERIF, LONG_TEXT, mitAlpha } from './long-look'

const X0 = 224
const X1 = 1784
const Y0 = 268
const Y1 = 860

const CARD_X = 104
const CARD_Y = Y0 - 44
const CARD_W = 1712
const CARD_H = Y1 + 52 - (Y0 - 44)
const CARD_RX = 20

const GOLD = '#E8C36A'
const GOLD_EST = 'rgba(232, 195, 106, 0.4)'
const CASH = '#7DDCB0'
const CASH_EST = 'rgba(125, 220, 176, 0.4)'
const BLAU = '#8EB6F2'
const LILA = '#D7B4F5'
const ROT_EST = 'rgba(239, 106, 90, 0.42)'
const LINIEN_FARBEN = [GOLD, BLAU, LILA]
const ACHSE = 'rgba(243, 241, 236, 0.82)'

const FOKUS = ['umsatz', 'gewinn', 'fcf', 'marge', 'roic', 'capex', 'schulden', 'aktien', 'kgv', 'ev_ebitda', 'ev_rev', 'fcf_rendite']

type AltReihe = LongformJahresreihe & { punkte?: { jahr: number; wert: number }[] }

function reiheVon(sp: SzeneProps, index: number, reihenListe: LongformJahresreihe[] = sp.p.reihen): LongformJahresreihe | null {
  const satz = sp.p.saetze[index]
  if (!satz) return null
  const roh = (satz.visual.fokus ?? satz.faktIds.find((id) => id.startsWith('reihe.')) ?? '').replace(/^reihe\./, '')
  const id = FOKUS.find((f) => roh === f || roh.startsWith(`${f}.`))
  if (!id) return null
  const treffer = reihenListe.find((r) => r.id === id) as AltReihe | undefined
  if (!treffer) return null
  if (treffer.linien?.length && treffer.art) return { ...treffer, wacc: treffer.wacc ?? null, schnitt: treffer.schnitt ?? null }
  const alt = treffer.punkte ?? []
  return {
    ...treffer,
    art: treffer.art ?? 'balken',
    linien: [{ id: treffer.id, label: treffer.label, punkte: alt.map((p) => ({ ...p, schaetzung: false })) }],
    wacc: treffer.wacc ?? null,
    schnitt: treffer.schnitt ?? null,
    quelle: treffer.quelle ?? 'Company filings',
    gross: treffer.gross ?? null,
  }
}

type JahrSlot = { jahr: number; schaetzung: boolean; hatWert: boolean }

/** Jedes Kalenderjahr vom ersten bis zum letzten Punkt. Eine Lücke bleibt leer, kein Jahr wird übersprungen. */
function jahreAus(linien: LongformJahreslinie[]): JahrSlot[] {
  const map = new Map<number, boolean>()
  for (const l of linien) {
    for (const p of l.punkte) {
      const alt = map.get(p.jahr)
      map.set(p.jahr, alt == null ? p.schaetzung : alt && p.schaetzung)
    }
  }
  const vorhanden = [...map.keys()]
  if (!vorhanden.length) return []
  const von = Math.min(...vorhanden)
  const bis = Math.max(...vorhanden)
  const out: JahrSlot[] = []
  for (let jahr = von; jahr <= bis; jahr++) {
    out.push({ jahr, schaetzung: map.get(jahr) ?? false, hatWert: map.has(jahr) })
  }
  return out
}

function achseText(wert: number, einheit: LongformJahresreihe['einheit'], waehrung = 'USD'): string {
  if (Object.is(wert, -0)) wert = 0
  if (einheit === 'pct') {
    const r = Math.abs(wert) >= 100 ? Math.round(wert) : Math.round(wert * 10) / 10
    return `${r}%`
  }
  if (einheit === 'aktien') {
    const r = Math.abs(wert) >= 100 ? Math.round(wert) : Math.round(wert * 10) / 10
    return String(r)
  }
  if (einheit === 'x') {
    const r = Math.abs(wert) >= 100 ? Math.round(wert) : Math.round(wert * 10) / 10
    return `${r}x`
  }
  return geldKurz(wert * 1_000_000, waehrung)
}

function einheitTitel(einheit: LongformJahresreihe['einheit'], waehrung = 'USD'): string {
  if (einheit === 'pct') return 'Percent'
  if (einheit === 'aktien') return 'Million shares'
  if (einheit === 'x') return 'Multiple'
  return waehrung
}

function balkenFarbe(wert: number, schaetzung: boolean, basis: string, basisEst: string): string {
  if (wert < 0) return schaetzung ? ROT_EST : LONG_ROT
  return schaetzung ? basisEst : basis
}

function balkenGradientId(wert: number, schaetzung: boolean, art: 'gold' | 'cash', uid: string): string {
  const stem = wert < 0 ? 'rot' : art
  return `url(#lf-bar-${stem}${schaetzung ? '-est' : ''}-${uid})`
}

function wertKurz(wert: number, einheit: LongformJahresreihe['einheit'], waehrung = 'USD'): string {
  if (Object.is(wert, -0)) wert = 0
  if (einheit === 'pct') {
    return Math.abs(wert) >= 100 ? `${Math.round(wert)}%` : `${wert.toFixed(1)}%`
  }
  if (einheit === 'x') {
    return Math.abs(wert) >= 100 ? `${Math.round(wert)}x` : `${wert.toFixed(1)}x`
  }
  if (einheit === 'aktien') {
    return Math.abs(wert) >= 1000 ? `${(wert / 1000).toFixed(2)}B` : `${Math.round(wert)}M`
  }
  return geldKurz(wert * 1_000_000, waehrung)
}

function flaechenPfad(
  punkte: LongformJahrespunkt[],
  x: (jahr: number) => number,
  y: (wert: number) => number,
  baseY: number,
): string {
  const sortiert = [...punkte].sort((a, b) => a.jahr - b.jahr)
  if (sortiert.length < 2) return ''
  let d = `M${x(sortiert[0]!.jahr).toFixed(1)},${baseY.toFixed(1)}`
  for (const p of sortiert) d += `L${x(p.jahr).toFixed(1)},${y(p.wert).toFixed(1)}`
  d += `L${x(sortiert[sortiert.length - 1]!.jahr).toFixed(1)},${baseY.toFixed(1)}Z`
  return d
}

function linienGradKey(farbe: string): 'gold' | 'cash' | 'rot' | 'blau' | 'lila' {
  if (farbe === CASH || farbe === LONG_GRUEN) return 'cash'
  if (farbe === LONG_ROT) return 'rot'
  if (farbe === BLAU) return 'blau'
  if (farbe === LILA) return 'lila'
  return 'gold'
}

type PillBox = { cx: number; cy: number; w: number; h: number }
type AutoPill = PillBox & {
  key: string
  text: string
  color: string
  anchorX: number
  anchorY: number
  kind: 'endpoint' | 'est' | 'peak'
  linieId: string
  jahr: number
  dimmed: boolean
}

function boxUeberlappt(a: PillBox, b: PillBox, gapX = 8, gapY = 6): boolean {
  return (
    a.cx - a.w / 2 < b.cx + b.w / 2 + gapX &&
    a.cx + a.w / 2 + gapX > b.cx - b.w / 2 &&
    a.cy - a.h / 2 < b.cy + b.h / 2 + gapY &&
    a.cy + a.h / 2 + gapY > b.cy - b.h / 2
  )
}

function berechneAutoPills(opts: {
  reihe: LongformJahresreihe
  fcfComboLinie: LongformJahreslinie | null
  geo: { x: (jahr: number) => number; y: (wert: number) => number }
  balkenBreite: number
  waehrung: string
  etiketten: Etikett[]
  fixedBoxes: PillBox[]
  shareCagrPct: number | null
  korridorGuenstiger: boolean | null
  aktivLinieId: string | null
}): AutoPill[] {
  const { reihe, fcfComboLinie, geo, balkenBreite, waehrung, etiketten, fixedBoxes, shareCagrPct, korridorGuenstiger, aktivLinieId } = opts
  const belegteKeys = new Set(etiketten.map((e) => e.key))
  const candidates: AutoPill[] = []

  const addPill = (p: Omit<AutoPill, 'key' | 'cx' | 'cy' | 'w' | 'h'> & { prefY: number }) => {
    const key = `${p.linieId}-${p.jahr}`
    if (belegteKeys.has(key)) return
    belegteKeys.add(key)
    const charW = p.kind === 'peak' ? 8.3 : 9.4
    const w = Math.max(58, Math.round(p.text.length * charW + 22))
    const h = p.kind === 'peak' ? 23 : 26
    const cx = Math.max(X0 + w / 2 + 4, Math.min(X1 - w / 2 - 4, p.anchorX))
    const cy = Math.max(Y0 + h / 2 + 4, Math.min(Y1 - h / 2 - 6, p.prefY))
    candidates.push({
      key,
      cx,
      cy,
      w,
      h,
      text: p.text,
      color: p.color,
      anchorX: p.anchorX,
      anchorY: p.anchorY,
      kind: p.kind,
      linieId: p.linieId,
      jahr: p.jahr,
      dimmed: p.dimmed,
    })
  }

  const isMulti = reihe.linien.length > 1

  if (reihe.art === 'linien' || reihe.art === 'roic') {
    reihe.linien.forEach((linie, li) => {
      const farbe =
        reihe.id === 'aktien'
          ? shareCagrPct != null && shareCagrPct > 0.3
            ? LONG_ROT
            : CASH
          : LINIEN_FARBEN[li % LINIEN_FARBEN.length]!
      const istPunkte = [...linie.punkte].filter((p) => !p.schaetzung).sort((a, b) => a.jahr - b.jahr)
      const estPunkte = [...linie.punkte].filter((p) => p.schaetzung).sort((a, b) => a.jahr - b.jahr)
      const lastIst = istPunkte[istPunkte.length - 1]
      const lastEst = estPunkte[estPunkte.length - 1]
      const dimmed = Boolean(aktivLinieId && aktivLinieId !== linie.id)

      if (lastIst) {
        const endColor =
          korridorGuenstiger != null && !isMulti
            ? korridorGuenstiger
              ? CASH
              : LONG_ROT
            : farbe
        const ay = geo.y(lastIst.wert)
        addPill({
          linieId: linie.id,
          jahr: lastIst.jahr,
          anchorX: geo.x(lastIst.jahr),
          anchorY: ay,
          prefY: ay - (lastEst ? 24 : 22),
          text: wertKurz(lastIst.wert, reihe.einheit, waehrung),
          color: endColor,
          kind: 'endpoint',
          dimmed,
        })
      }

      if (lastEst && lastEst.jahr !== lastIst?.jahr) {
        const ay = geo.y(lastEst.wert)
        addPill({
          linieId: linie.id,
          jahr: lastEst.jahr,
          anchorX: geo.x(lastEst.jahr),
          anchorY: ay,
          prefY: ay < Y0 + 48 ? ay + 24 : ay - 22,
          text: `${lastEst.jahr}e · ${wertKurz(lastEst.wert, reihe.einheit, waehrung)}`,
          color: GOLD,
          kind: 'est',
          dimmed,
        })
      }

      if (!isMulti && lastIst && istPunkte.length >= 3) {
        let peakIst = istPunkte[0]!
        for (const pt of istPunkte) {
          if (pt.wert > peakIst.wert) peakIst = pt
        }
        if (peakIst.jahr !== lastIst.jahr && peakIst.wert > 0 && peakIst.wert >= Math.max(0, lastIst.wert) * 1.25) {
          const ay = geo.y(peakIst.wert)
          addPill({
            linieId: linie.id,
            jahr: peakIst.jahr,
            anchorX: geo.x(peakIst.jahr),
            anchorY: ay,
            prefY: Math.max(Y0 + 18, ay - 22),
            text: `PEAK ${wertKurz(peakIst.wert, reihe.einheit, waehrung)}`,
            color: farbe,
            kind: 'peak',
            dimmed: false,
          })
        }
      }
    })
  } else {
    reihe.linien.forEach((linie, li) => {
      const istPunkte = [...linie.punkte].filter((p) => !p.schaetzung).sort((a, b) => a.jahr - b.jahr)
      const estPunkte = [...linie.punkte].filter((p) => p.schaetzung).sort((a, b) => a.jahr - b.jahr)
      const lastIst = istPunkte[istPunkte.length - 1]
      const lastEst = estPunkte[estPunkte.length - 1]
      const versatz = reihe.art === 'doppel' ? (li === 0 ? -balkenBreite - 2 : 2) : -balkenBreite / 2
      const baseColor = reihe.art === 'doppel' && li === 1 ? CASH : GOLD
      const dimmed = Boolean(aktivLinieId && aktivLinieId !== linie.id)

      if (lastIst) {
        const ax = geo.x(lastIst.jahr) + versatz + balkenBreite / 2
        const ay = geo.y(lastIst.wert)
        addPill({
          linieId: linie.id,
          jahr: lastIst.jahr,
          anchorX: ax,
          anchorY: ay,
          prefY: lastIst.wert >= 0 ? Math.max(Y0 + 18, ay - 22) : Math.min(Y1 - 18, ay + 22),
          text: wertKurz(lastIst.wert, reihe.einheit, waehrung),
          color: lastIst.wert < 0 ? LONG_ROT : baseColor,
          kind: 'endpoint',
          dimmed,
        })
      }

      if (lastEst && lastEst.jahr !== lastIst?.jahr) {
        const ax = geo.x(lastEst.jahr) + versatz + balkenBreite / 2
        const ay = geo.y(lastEst.wert)
        addPill({
          linieId: linie.id,
          jahr: lastEst.jahr,
          anchorX: ax,
          anchorY: ay,
          prefY: lastEst.wert >= 0 ? Math.max(Y0 + 18, ay - 22) : Math.min(Y1 - 18, ay + 22),
          text: `${lastEst.jahr}e · ${wertKurz(lastEst.wert, reihe.einheit, waehrung)}`,
          color: lastEst.wert < 0 ? LONG_ROT : baseColor,
          kind: 'est',
          dimmed,
        })
      }

      if (reihe.art === 'balken' && !fcfComboLinie && lastIst && istPunkte.length >= 3) {
        let peakIst = istPunkte[0]!
        for (const pt of istPunkte) {
          if (pt.wert > peakIst.wert) peakIst = pt
        }
        if (peakIst.jahr !== lastIst.jahr && peakIst.wert > 0 && peakIst.wert >= Math.max(0, lastIst.wert) * 1.25) {
          const ax = geo.x(peakIst.jahr) + versatz + balkenBreite / 2
          const ay = geo.y(peakIst.wert)
          addPill({
            linieId: linie.id,
            jahr: peakIst.jahr,
            anchorX: ax,
            anchorY: ay,
            prefY: Math.max(Y0 + 18, ay - 22),
            text: `PEAK ${wertKurz(peakIst.wert, reihe.einheit, waehrung)}`,
            color: GOLD,
            kind: 'peak',
            dimmed: false,
          })
        }
      }
    })

    if (fcfComboLinie) {
      const fcfIst = [...fcfComboLinie.punkte].filter((p) => !p.schaetzung).sort((a, b) => a.jahr - b.jahr)
      const lastFcf = fcfIst[fcfIst.length - 1]
      if (lastFcf) {
        const ax = geo.x(lastFcf.jahr)
        const ay = geo.y(lastFcf.wert)
        addPill({
          linieId: fcfComboLinie.id,
          jahr: lastFcf.jahr,
          anchorX: ax,
          anchorY: ay,
          prefY: ay + 26,
          text: `FCF ${wertKurz(lastFcf.wert, 'usd', waehrung)}`,
          color: lastFcf.wert < 0 ? LONG_ROT : CASH,
          kind: 'endpoint',
          dimmed: false,
        })
      }
    }
  }

  // Spoken etiketten bleiben fix — AutoPills weichen aus oder werden verworfen
  const etikettBoxes: PillBox[] = etiketten.map((e) => ({
    cx: e.cx,
    cy: e.baselineY - 7,
    w: e.w,
    h: e.h,
  }))
  const statisch = [...etikettBoxes, ...fixedBoxes]
  const origY = new Map(candidates.map((c) => [c.key, c.cy]))

  // Iterative Kollisionsauflösung (bis zu 6 Runden)
  for (let iter = 0; iter < 6; iter++) {
    // 1) Statische Boxen (etiketten, 10Y AVG, WACC) zuerst ausweichen
    for (const c of candidates) {
      for (const s of statisch) {
        if (!boxUeberlappt(c, s, 8, 6)) continue
        const pushUp = s.cy - s.h / 2 - c.h / 2 - 7
        const pushDn = s.cy + s.h / 2 + c.h / 2 + 7
        const oy = origY.get(c.key) ?? c.cy
        const canUp = pushUp >= Y0 + c.h / 2 + 4
        const canDn = pushDn <= Y1 - c.h / 2 - 6
        if (canUp && canDn) {
          c.cy = Math.abs(pushUp - oy) <= Math.abs(pushDn - oy) ? pushUp : pushDn
        } else if (canUp) {
          c.cy = pushUp
        } else if (canDn) {
          c.cy = pushDn
        }
      }
    }
    // 2) AutoPill vs AutoPill sortiert nach cy auseinanderschieben (wahrt Reihenfolge wie 71.1 / 60.4 / 55.6)
    const sorted = [...candidates].sort((a, b) => a.cy - b.cy || a.cx - b.cx)
    for (let aIdx = 0; aIdx < sorted.length; aIdx++) {
      const a = sorted[aIdx]!
      for (let bIdx = aIdx + 1; bIdx < sorted.length; bIdx++) {
        const b = sorted[bIdx]!
        if (!boxUeberlappt(a, b, 8, 6)) continue
        const overlap = a.cy + a.h / 2 + 7 - (b.cy - b.h / 2)
        if (overlap <= 0) continue
        const shift = overlap / 2
        a.cy = Math.max(Y0 + a.h / 2 + 4, a.cy - shift)
        b.cy = Math.min(Y1 - b.h / 2 - 6, b.cy + shift)
        // Re-clamp falls Rand erreicht wurde
        const still = a.cy + a.h / 2 + 7 - (b.cy - b.h / 2)
        if (still > 0) {
          if (b.cy + still <= Y1 - b.h / 2 - 6) b.cy += still
          else if (a.cy - still >= Y0 + a.h / 2 + 4) a.cy -= still
        }
      }
    }
  }

  // Verwerfe Pills, die zu weit (> 68px) von ihrem Anker abgedrängt wurden oder weiter mit fixen Boxen kollidieren
  const accepted: AutoPill[] = []
  for (const c of candidates) {
    const oy = origY.get(c.key) ?? c.cy
    if (Math.abs(c.cy - oy) > 68) continue
    if (statisch.some((s) => boxUeberlappt(c, s, 4, 3))) continue
    if (accepted.some((a) => boxUeberlappt(c, a, 4, 3))) continue
    accepted.push(c)
  }
  return accepted
}

function grossFarbe(g: LongformJahresGross): string {
  if (g.farbig === 'hell') return LONG_TEXT
  if (g.farbig === 'vorzeichen') return g.wert < 0 ? LONG_ROT : LONG_GRUEN
  if (g.farbig === 'deckung') return g.wert >= 100 ? LONG_GRUEN : LONG_TEXT
  return g.wert < 0 ? LONG_ROT : LONG_TEXT
}

function markeFarbe(m: ZahlenMarke): string {
  if (m.ton === 'blau') return BLAU
  if (m.schaetzung && (m.wert == null || m.wert >= 0)) return GOLD
  return grossFarbe({ text: m.text, wert: m.wert ?? 0, farbig: m.farbig })
}

function heroPx(text: string): number {
  const n = text.length
  if (n > 22) return 48
  if (n > 16) return 56
  if (n > 12) return 64
  return 80
}

type Etikett = { key: string; cx: number; baselineY: number; w: number; h: number; text: string; aktiv: boolean; schaetzung: boolean; farbe: string }

function etikettBoxen(
  reihe: LongformJahresreihe,
  geo: { x: (jahr: number) => number; y: (wert: number) => number; band: number; ticks: number[] },
  balkenBreite: number,
  marken: ZahlenMarke[],
  aktivId: string | null,
): Etikett[] {
  const roh: Etikett[] = []
  const gesehen = new Set<string>()
  for (const m of marken) {
    if (!m.kurz || /^\d{4}$/.test(m.kurz.trim()) || m.spanne || m.jahre.length !== 1) continue
    const jahr = m.jahre[0]!
    const key = `${m.linieId ?? reihe.id}-${jahr}`
    if (gesehen.has(key)) continue
    const linie = reihe.linien.find((l) => l.id === (m.linieId ?? reihe.linien[0]?.id))
    const punkt = linie?.punkte.find((p) => p.jahr === jahr)
    if (!linie || !punkt) continue
    const li = reihe.linien.findIndex((l) => l.id === linie.id)
    const versatz = reihe.art === 'doppel' ? (li === 0 ? -balkenBreite - 2 : 2) : reihe.art === 'balken' ? -balkenBreite / 2 : 0
    const cxRaw = geo.x(jahr) + (reihe.art === 'balken' || reihe.art === 'doppel' ? versatz + balkenBreite / 2 : 0)
    const yWert = geo.y(punkt.wert)
    const w = Math.max(72, m.kurz.length * 11 + 26)
    const h = 24
    const cx = Math.max(X0 + w / 2, Math.min(X1 - w / 2, cxRaw))

    // Sauber oberhalb von Balken bzw. Datenpunkt/Schätzlinie platzieren (offsetY = -14)
    let baselineY = punkt.wert >= 0 ? Math.max(Y0 + 18, yWert - 14) : Math.min(Y1 - 8, yWert + 26)

    // Kollision mit horizontalen Gitterlinien vermeiden (z. B. $132.2B auf $120B-Linie oder 59.7% auf 60%-Linie)
    for (const t of geo.ticks) {
      if (t === 0) continue
      const gy = geo.y(t)
      if (gy >= baselineY - 18 && gy <= baselineY + 5) {
        const drueber = gy - 10
        baselineY = drueber >= Y0 + 18 ? drueber : Math.min(Y1 - 8, gy + 22)
      }
    }

    gesehen.add(key)
    roh.push({
      key,
      cx,
      baselineY,
      w,
      h,
      text: m.kurz,
      aktiv: m.id === aktivId,
      schaetzung: m.schaetzung,
      farbe: punkt.wert < 0 ? LONG_ROT : m.schaetzung ? GOLD : reihe.einheit === 'pct' ? LONG_GRUEN : LONG_TEXT,
    })
  }
  for (let n = 0; n < roh.length; n++) {
    const a = roh[n]!
    for (let k = 0; k < n; k++) {
      const b = roh[k]!
      const ueberX = a.cx - a.w / 2 < b.cx + b.w / 2 + 8 && a.cx + a.w / 2 + 8 > b.cx - b.w / 2
      const ueberY = Math.abs(a.baselineY - b.baselineY) < a.h + 8
      if (ueberX && ueberY) a.baselineY = Math.max(Y0 + 18, b.baselineY - a.h - 10)
    }
  }
  return roh
}

function spreadPfad(punkte: LongformJahrespunkt[], wacc: number, x: (jahr: number) => number, y: (wert: number) => number): string {
  const sortiert = [...punkte].sort((a, b) => a.jahr - b.jahr)
  if (sortiert.length < 2) return ''
  let d = `M${x(sortiert[0]!.jahr).toFixed(1)},${y(wacc).toFixed(1)}`
  for (const p of sortiert) d += `L${x(p.jahr).toFixed(1)},${y(p.wert).toFixed(1)}`
  d += `L${x(sortiert[sortiert.length - 1]!.jahr).toFixed(1)},${y(wacc).toFixed(1)}Z`
  return d
}

function pfad(punkte: LongformJahrespunkt[], x: (jahr: number) => number, y: (wert: number) => number): string {
  return punkte.map((p, i) => `${i ? 'L' : 'M'}${x(p.jahr).toFixed(1)},${y(p.wert).toFixed(1)}`).join('')
}

/** Schätzstück beginnt am letzten Ist-Punkt, damit die Linie nicht abreißt. */
function linienStuecke(punkte: LongformJahrespunkt[]): { schaetzung: boolean; punkte: LongformJahrespunkt[] }[] {
  const sortiert = [...punkte].sort((a, b) => a.jahr - b.jahr)
  const out: { schaetzung: boolean; punkte: LongformJahrespunkt[] }[] = []
  for (const p of sortiert) {
    const last = out[out.length - 1]
    if (!last || last.schaetzung !== p.schaetzung) {
      const bruecke = last?.punkte[last.punkte.length - 1]
      out.push({ schaetzung: p.schaetzung, punkte: bruecke ? [bruecke, p] : [p] })
    } else last.punkte.push(p)
  }
  return out
}

export function LongJahresChart(sp: SzeneProps) {
  const frame = useCurrentFrame()
  const waehrung = sp.p.waehrung || 'USD'
  const i = aktiverSatz(sp, frame)
  const bereinigteReihen = useMemo(() => bereinigeBewertungsReihen(sp.p.reihen), [sp.p.reihen])
  const reihe = reiheVon(sp, i, bereinigteReihen)
  // Kapitel 4 Multi-Chart A: Umsatz-Balken kombiniert mit Free-Cashflow-Linie
  const fcfComboLinie = useMemo(() => {
    if (!reihe || reihe.id !== 'umsatz') return null
    const fcfR = bereinigteReihen.find((r) => r.id === 'fcf')
    return fcfR?.linien[0] ?? null
  }, [reihe, bereinigteReihen])

  const geo = useMemo(() => {
    if (!reihe || !reihe.linien.length) return null
    const alleLinien = fcfComboLinie ? [...reihe.linien, fcfComboLinie] : reihe.linien
    const jahre = jahreAus(alleLinien)
    if (jahre.length < 2) return null
    const werte = alleLinien.flatMap((l) => l.punkte.map((p) => p.wert))
    if (reihe.wacc != null) werte.push(reihe.wacc)
    if (reihe.schnitt) werte.push(reihe.schnitt.wert)
    const min = Math.min(0, ...werte)
    const maxRoh = Math.max(0, ...werte)
    const { ticks, oben } = berechneJahresAchse(min, maxRoh)
    const n = jahre.length
    const band = (X1 - X0) / n
    const x = (jahr: number) => {
      const k = jahre.findIndex((j) => j.jahr === jahr)
      return X0 + band * k + band / 2
    }
    const y = (v: number) => Y1 - ((Y1 - Y0) * (v - min)) / (oben - min || 1)
    return { jahre, x, y, band, nullLinie: y(0), ticks }
  }, [reihe, fcfComboLinie])

  if (!reihe || !geo) return null

  let startRel = 0
  for (const si of sp.block.saetze) {
    if (reiheVon(sp, si, bereinigteReihen)?.id === reihe.id) {
      startRel = Math.max(0, (sp.t.saetze[si]?.from ?? sp.block.from) - sp.block.from)
      break
    }
  }
  const relInChart = Math.max(0, frame - Math.min(frame, startRel))
  const fort = ein(relInChart + 2, 0, 18)
  const erste = sp.block.saetze[0] ?? 0
  const schon = (() => {
    for (let n = 0; n < erste; n++) {
      if (sp.p.saetze[n]?.abschnittId !== sp.p.saetze[erste]?.abschnittId) continue
      if (reiheVon(sp, n, bereinigteReihen)?.id === reihe.id) return true
    }
    return false
  })()
  // Balken-/Linienanimation startet unmittelbar ab Frame 1 des Szenenwechsels (kein 1s leeres Koordinatensystem)
  const zeichnen = schon ? 1 : ein(relInChart + 2, 0, 18)
  const einblend = ein(relInChart + 4, 0, 10)
  const istJahre = reihe.linien.flatMap((l) => l.punkte.filter((p) => !p.schaetzung).map((p) => p.jahr))
  const von = istJahre.length ? Math.min(...istJahre) : geo.jahre[0]!.jahr
  const bis = istJahre.length ? Math.max(...istJahre) : geo.jahre[geo.jahre.length - 1]!.jahr
  const hatSchaetzung = reihe.linien.some((l) => l.punkte.some((p) => p.schaetzung))
  const balkenBreite = Math.max(6, Math.min(reihe.art === 'doppel' ? 18 : 28, geo.band * (reihe.art === 'doppel' ? 0.32 : 0.52)))
  const jahrSchrift = geo.jahre.length > 24 ? 12 : geo.jahre.length > 16 ? 14 : 16
  const satz = sp.p.saetze[i]!
  const zeit = sp.t.saetze[i]!
  const zahlen = satzZahlen(satz.faktIds, sp.p.fakten, reihe)
  const aktiv = aktiveMarke(zahlen.marken, zeit.woerter, zeit.from, zeit.from + zeit.dauer, frame + sp.block.from)
  const heroRoh = aktiv?.marke ?? null
  const hero = heroRoh && /^\d{4}$/.test(heroRoh.text.trim()) ? null : heroRoh
  // Sanfter 8-Frame Slide-Fade ohne Zahlen-Zähl-Zwischensprünge (kein fell by 670M / $56.4B / 208% Glitch)
  const prevHeroId = (() => {
    if (i <= (sp.block.saetze[0] ?? 0)) return null
    const prevSatz = sp.p.saetze[i - 1]
    const prevZeit = sp.t.saetze[i - 1]
    if (!prevSatz || !prevZeit || reiheVon(sp, i - 1, bereinigteReihen)?.id !== reihe.id) return null
    const prevZahlen = satzZahlen(prevSatz.faktIds, sp.p.fakten, reihe)
    const prevAktiv = aktiveMarke(prevZahlen.marken, prevZeit.woerter, prevZeit.from, prevZeit.from + prevZeit.dauer, prevZeit.from + prevZeit.dauer)
    const pm = prevAktiv?.marke ?? null
    return pm && !/^\d{4}$/.test(pm.text.trim()) ? pm.id : null
  })()
  const vorherGleicherHero = Boolean(hero && prevHeroId === hero.id)
  const heroEin = hero && aktiv ? (vorherGleicherHero ? 1 : ein(frame, aktiv.seit - sp.block.from, 8)) : 0
  const fokusJahre = hero?.jahre ?? []
  const mit = hero ? mitJahre(zahlen.marken, hero, zahlen.nebenjahre) : []
  const dimmen = Boolean(hero && fokusJahre.length)
  const stufe = (jahr: number): 'ruhig' | 'an' | 'mit' | 'aus' => {
    if (!dimmen) return 'ruhig'
    if (fokusJahre.includes(jahr)) return 'an'
    if (mit.includes(jahr)) return 'mit'
    if (hero?.spanne && hero.jahre.length >= 2 && (hero.id.endsWith('.wachstum') || hero.id.startsWith('km.'))) {
      const lo = Math.min(...fokusJahre)
      const hi = Math.max(...fokusJahre)
      if (jahr > lo && jahr < hi) return 'mit'
    }
    return 'aus'
  }
  const punktAlpha = (jahr: number, linieId: string) => {
    const s = stufe(jahr)
    if (s === 'ruhig') return 1
    if (hero?.linieId && linieId !== hero.linieId) return s === 'an' ? 0.5 : 0.32
    if (s === 'an') return 1
    if (s === 'mit') return 0.72
    return 0.32
  }
  const waccBetont = Boolean(hero && (hero.ton === 'blau' || hero.id.includes('.spread')))
  const etiketten = etikettBoxen(reihe, geo, balkenBreite, zahlen.marken, hero?.id ?? null)
  const labelEin = ein(relInChart, 8, 10)
  const autoPillEin = ein(relInChart, 12, 10)
  const uid = reihe.id

  // --- HIGH-END SPEZIAL-BADGES JE CHART-TYP (GEMINI.md) ---
  // 1) FCF-Conversion für Umsatz+FCF Kombi
  let fcfConversionPct: number | null = null
  if (fcfComboLinie && reihe.linien[0]) {
    const revIst = reihe.linien[0].punkte.filter((p) => !p.schaetzung)
    const lastRev = revIst[revIst.length - 1]
    const matchFcf = lastRev ? fcfComboLinie.punkte.find((p) => p.jahr === lastRev.jahr && !p.schaetzung) : null
    if (lastRev && matchFcf && lastRev.wert > 0) {
      fcfConversionPct = Math.round((matchFcf.wert / lastRev.wert) * 1000) / 10
    }
  }

  // 2) Value Spread für ROIC vs. WACC
  const roicIst = reihe.art === 'roic' && reihe.linien[0] ? reihe.linien[0].punkte.filter((p) => !p.schaetzung) : []
  const lastRoic = roicIst[roicIst.length - 1]
  const valueSpreadPp = lastRoic && reihe.wacc != null ? Math.round((lastRoic.wert - reihe.wacc) * 10) / 10 : null

  // 3) Share Count CAGR / Buyback vs. Dilution Badge (synchron mit km.aktien_verwaesserung & Voiceover)
  let shareCagrPct: number | null = null
  let shareSpan = `${von}–${bis}`
  if (reihe.id === 'aktien' && reihe.linien[0]) {
    const shIst = reihe.linien[0].punkte.filter((p) => !p.schaetzung && p.wert > 0)
    const shFenster = shIst.length >= 6 ? shIst.slice(-6) : shIst
    if (shFenster.length >= 2) {
      shareSpan = `${shFenster[0]!.jahr}–${shFenster[shFenster.length - 1]!.jahr}`
    }
    const verwFakt = sp.p.fakten['km.aktien_verwaesserung']
    if (verwFakt?.wert != null && Number.isFinite(verwFakt.wert)) {
      shareCagrPct = Math.round(verwFakt.wert * 10) / 10
    } else if (shFenster.length >= 2) {
      const f = shFenster[0]!
      const l = shFenster[shFenster.length - 1]!
      const yrs = Math.max(1, l.jahr - f.jahr)
      shareCagrPct = Math.round((Math.pow(l.wert / f.wert, 1 / yrs) - 1) * 1000) / 10
    }
  }

  // 4) Balance-Sheet Ampel Pill (Debt vs. Cash & Net Debt / EBITDA)
  let balancePill: { text: string; color: string } | null = null
  let schuldenNetMio: number | null = null
  if (reihe.id === 'schulden' && reihe.linien.length >= 2) {
    const dIst = reihe.linien[0]!.punkte.filter((p) => !p.schaetzung)
    const cIst = reihe.linien[1]!.punkte.filter((p) => !p.schaetzung)
    const dLast = dIst[dIst.length - 1]?.wert ?? null
    const cLast = cIst[cIst.length - 1]?.wert ?? null
    const ndFakt = sp.p.fakten['km.net_debt_ebitda']
    if (cLast != null && dLast != null) {
      schuldenNetMio = cLast - dLast
    }
    if (cLast != null && dLast != null && cLast >= dLast) {
      balancePill = { text: 'NET CASH POSITION', color: LONG_GRUEN }
    } else if (ndFakt?.wert != null && Number.isFinite(ndFakt.wert)) {
      const v = ndFakt.wert
      balancePill = {
        text: `NET DEBT / EBITDA ${v.toFixed(1)}x`,
        color: v < 1.5 ? LONG_GRUEN : v <= 3.0 ? GOLD : LONG_ROT,
      }
    }
  }

  const schuldenOverride =
    reihe.id === 'schulden'
      ? waehleSchuldenNetCashOverride({
          satzText: satz.text,
          woerter: zeit.woerter,
          satzFrom: zeit.from,
          satzDauer: zeit.dauer,
          frameAbs: frame + sp.block.from,
          aktuellerHeroId: hero?.id ?? null,
          vorherHeroId: prevHeroId,
          deckungPctText: sp.p.fakten['reihe.schulden.deckung']?.text ?? null,
          netMio: schuldenNetMio,
          waehrung,
        })
      : null
  const schuldenOverrideEin = schuldenOverride ? ein(frame, schuldenOverride.abFrame - sp.block.from, 8) : 0

  // 5) Fair-Value Korridor & Abstand vs. 10Y Avg
  const hoeherIstGuenstiger = reihe.id === 'fcf_rendite'
  let korridorDeltaPct: number | null = null
  let korridorGuenstiger: boolean | null = null
  let korridorLetzterPunkt: LongformJahrespunkt | null = null
  if (reihe.schnitt && reihe.linien[0]) {
    const mIst = reihe.linien[0].punkte.filter((p) => !p.schaetzung)
    const mLast = mIst[mIst.length - 1] ?? null
    korridorLetzterPunkt = mLast
    if (mLast && reihe.schnitt.wert > 0) {
      korridorDeltaPct = Math.round(((mLast.wert - reihe.schnitt.wert) / reihe.schnitt.wert) * 1000) / 10
      korridorGuenstiger = hoeherIstGuenstiger ? mLast.wert >= reihe.schnitt.wert : mLast.wert <= reihe.schnitt.wert
    }
  }

  const headerBadge = (() => {
    if (fcfConversionPct != null) {
      return { text: `FCF CONVERSION ${fcfConversionPct.toFixed(1)}%`, color: CASH }
    }
    if (valueSpreadPp != null) {
      return {
        text: `VALUE SPREAD ${valueSpreadPp >= 0 ? '+' : ''}${valueSpreadPp.toFixed(1)} pp`,
        color: valueSpreadPp >= 0 ? LONG_GRUEN : LONG_ROT,
      }
    }
    if (shareCagrPct != null) {
      const isBuyback = shareCagrPct <= -0.3
      const isDilute = shareCagrPct >= 0.3
      return {
        text: `${shareCagrPct > 0 ? '+' : ''}${shareCagrPct.toFixed(1)}% / yr (${shareSpan}) · ${isBuyback ? 'BUYBACKS' : isDilute ? 'DILUTION' : 'STABLE'}`,
        color: isBuyback ? LONG_GRUEN : isDilute ? LONG_ROT : GOLD,
      }
    }
    if (balancePill) return balancePill
    if (korridorDeltaPct != null && korridorGuenstiger != null) {
      return {
        text: `${korridorDeltaPct > 0 ? '+' : ''}${korridorDeltaPct.toFixed(1)}% vs. ${reihe.schnitt?.jahre ?? 10}Y AVG`,
        color: korridorGuenstiger ? LONG_GRUEN : LONG_ROT,
      }
    }
    return null
  })()

  const accountingPill = (() => {
    const acct = sp.p.forensicInsights?.accountingInsight
    if (!acct) return null
    const passtReihe =
      reihe.id === acct.targetReihe ||
      (acct.targetReihe === 'fcf' && reihe.id === 'umsatz' && Boolean(fcfComboLinie)) ||
      (acct.targetReihe === 'gewinn' && (reihe.id === 'marge' || reihe.id === 'kgv'))
    if (!passtReihe && acct.kapitel !== sp.block.abschnittId) return null

    const kandidatenSaetze = sp.block.saetze
      .filter((si) => reiheVon(sp, si, bereinigteReihen)?.id === reihe.id)
      .map((si) => {
        const st = sp.p.saetze[si]!
        const tz = sp.t.saetze[si]!
        return { from: tz.from, text: st.text, woerter: tz.woerter }
      })
    if (!kandidatenSaetze.length) return null

    const triggerAbs = ermittleForensicTriggerFrame({
      saetze: kandidatenSaetze,
      keywords: acct.triggerKeywords,
      fallbackFrame: passtReihe ? (kandidatenSaetze[0]?.from ?? null) : null,
    })
    const frameAbs = sp.block.from + frame
    if (triggerAbs == null || frameAbs < triggerAbs) return null
    const alpha = ein(frameAbs - triggerAbs, 0, 12)
    if (alpha <= 0.01) return null
    return { text: acct.pillText, alpha }
  })()

  // Headline-KPI für qualitative Einleitungs-Sätze (verhindert 7s Leerlauf oben rechts bei Shares/Balance Sheet)
  const introHero: { caption: string; text: string; color: string } | null = (() => {
    if (hero) return null
    if (reihe.id === 'aktien' && shareCagrPct != null) {
      const isBuyback = shareCagrPct <= -0.3
      const isDilute = shareCagrPct >= 0.3
      return {
        caption: `${isBuyback ? 'NET BUYBACK RATE' : isDilute ? 'NET DILUTION RATE' : 'SHARE COUNT'} · ${shareSpan}`,
        text: `${shareCagrPct > 0 ? '+' : ''}${shareCagrPct.toFixed(1)}% / yr`,
        color: isBuyback ? CASH : isDilute ? LONG_ROT : GOLD,
      }
    }
    if (reihe.id === 'schulden' && schuldenNetMio != null) {
      const netCash = schuldenNetMio >= 0
      return {
        caption: netCash ? 'NET CASH' : 'NET DEBT',
        text: `${netCash ? '+' : '-'}${geldKurz(Math.abs(schuldenNetMio) * 1_000_000, waehrung)}`,
        color: netCash ? CASH : (balancePill?.color ?? GOLD),
      }
    }
    if (
      (reihe.id === 'kgv' || reihe.id === 'ev_ebitda' || reihe.id === 'ev_rev' || reihe.id === 'fcf_rendite') &&
      korridorLetzterPunkt
    ) {
      const wertText = reihe.einheit === 'pct' ? pct(korridorLetzterPunkt.wert) : multiple(korridorLetzterPunkt.wert)
      return {
        caption: `${reihe.label.toUpperCase()} · ${korridorLetzterPunkt.jahr}`,
        text: wertText,
        color: korridorGuenstiger === true ? CASH : korridorGuenstiger === false ? GOLD : LONG_TEXT,
      }
    }
    if (reihe.gross?.text && reihe.id !== 'kgv' && reihe.id !== 'ev_ebitda' && reihe.id !== 'ev_rev' && reihe.id !== 'fcf_rendite') {
      return {
        caption: reihe.label.toUpperCase(),
        text: reihe.gross.text,
        color: grossFarbe(reihe.gross),
      }
    }
    return null
  })()

  const cardAccent = (() => {
    if (fcfComboLinie) return CASH
    if (valueSpreadPp != null) return valueSpreadPp >= 0 ? CASH : LONG_ROT
    if (reihe.id === 'aktien' && shareCagrPct != null) return shareCagrPct > 0.3 ? LONG_ROT : CASH
    if (korridorGuenstiger === true) return CASH
    if (korridorGuenstiger === false) return LONG_ROT
    if (schuldenNetMio != null && schuldenNetMio >= 0) return CASH
    return GOLD
  })()

  // Feste Pill-Geometrien für 10Y AVG & WACC (dienen auch als Kollisionsschutz für AutoPills)
  const avgMeta = reihe.schnitt
    ? (() => {
        const yAvg = Math.max(Y0, Math.min(Y1, geo.y(reihe.schnitt.wert)))
        const label = reihe.schnitt.nurPositiv
          ? `${reihe.schnitt.jahre}Y POS AVG · ${wertKurz(reihe.schnitt.wert, reihe.einheit, waehrung)}`
          : `${reihe.schnitt.jahre}Y AVG · ${wertKurz(reihe.schnitt.wert, reihe.einheit, waehrung)}`
        const w = Math.max(120, Math.round(label.length * 9.2 + 24))
        const h = 26
        const x = X0 + 12
        const y = yAvg < Y0 + 40 ? yAvg + 9 : yAvg - h - 7
        return { yAvg, label, x, y, w, h, box: { cx: x + w / 2, cy: y + h / 2, w, h } }
      })()
    : null

  const waccMeta =
    reihe.art === 'roic' && reihe.wacc != null
      ? (() => {
          const yWacc = Math.max(Y0, Math.min(Y1, geo.y(reihe.wacc)))
          const label = `WACC · ${reihe.wacc.toFixed(1)}%`
          const w = Math.max(106, Math.round(label.length * 9.4 + 24))
          const h = 26
          const x = X1 - w - 6
          const y = yWacc > Y1 - 44 ? yWacc - h - 7 : yWacc - h - 7
          return { yWacc, label, x, y, w, h, box: { cx: x + w / 2, cy: y + h / 2, w, h } }
        })()
      : null

  const autoPills = berechneAutoPills({
    reihe,
    fcfComboLinie,
    geo,
    balkenBreite,
    waehrung,
    etiketten,
    fixedBoxes: [...(avgMeta ? [avgMeta.box] : []), ...(waccMeta ? [waccMeta.box] : [])],
    shareCagrPct,
    korridorGuenstiger,
    aktivLinieId: hero?.linieId ?? null,
  })

  const firstEstJahr = geo.jahre.find((j) => j.schaetzung)?.jahr ?? null

  // Zero-Static-Frame Sentence-Sync: dynamische Analyse-Linse & Fortschrittsleiste pro aktivem Satz im Fokus
  const fokusSaetze = sp.block.saetze.filter((k) => {
    const r = reiheVon(sp, k, sp.p.reihen)
    return r?.id === reihe.id
  })
  const curBlockIdx = aktiverSatz(sp, frame)
  const satzImFokusIdx = Math.max(0, fokusSaetze.indexOf(curBlockIdx))
  const fokusStartFrame = fokusSaetze.length ? (sp.t.saetze[fokusSaetze[0]!]?.from ?? sp.block.from) : sp.block.from
  const fokusEndFrame = fokusSaetze.length
    ? (() => {
        const lastIdx = fokusSaetze[fokusSaetze.length - 1]!
        const lastT = sp.t.saetze[lastIdx]
        return lastT ? lastT.from + lastT.dauer : sp.block.from + sp.block.dauer
      })()
    : sp.block.from + sp.block.dauer
  const fokusProgressPct = Math.max(
    0,
    Math.min(100, ((sp.block.from + frame - fokusStartFrame) / Math.max(1, fokusEndFrame - fokusStartFrame)) * 100),
  )

  const lensChip = (() => {
    const lensLabels: Record<string, string> = {
      umsatz: fcfComboLinie ? 'REVENUE & FCF CONVERSION' : 'REVENUE TRAJECTORY',
      gewinn: 'EARNINGS QUALITY',
      fcf: 'OWNER FREE CASH FLOW',
      marge: 'MARGIN DURABILITY',
      roic: 'ROIC VS. WACC SPREAD',
      capex: 'REINVESTMENT INTENSITY',
      aktien: 'BUYBACKS VS. DILUTION',
      schulden: 'BALANCE SHEET FORTRESS',
      kgv: 'HISTORICAL P/E CORRIDOR',
      ev_ebitda: 'EV / EBITDA CORRIDOR',
      ev_rev: 'EV / SALES CORRIDOR',
      fcf_rendite: 'FREE CASH FLOW YIELD',
    }
    if (satzImFokusIdx === 0) {
      return { text: lensLabels[reihe.id] ?? reihe.label.toUpperCase(), color: cardAccent }
    }
    if (reihe.id === 'roic' && valueSpreadPp != null) {
      return {
        text: `VALUE SPREAD ${valueSpreadPp >= 0 ? '+' : ''}${valueSpreadPp.toFixed(1)} PP`,
        color: valueSpreadPp >= 0 ? CASH : LONG_ROT,
      }
    }
    if (reihe.id === 'aktien' && shareCagrPct != null) {
      return {
        text: `FLOAT Δ ${shareCagrPct > 0 ? '+' : ''}${shareCagrPct.toFixed(1)}% / YR`,
        color: shareCagrPct > 0.3 ? LONG_ROT : CASH,
      }
    }
    if (reihe.schnitt) {
      const istPts = reihe.linien[0]?.punkte.filter((pt) => !pt.schaetzung).sort((a, b) => a.jahr - b.jahr) ?? []
      const last = istPts[istPts.length - 1]
      if (last && reihe.schnitt.wert !== 0) {
        const deltaPct = ((last.wert - reihe.schnitt.wert) / Math.abs(reihe.schnitt.wert)) * 100
        return {
          text: `VS ${reihe.schnitt.jahre}Y AVG: ${deltaPct >= 0 ? '+' : ''}${deltaPct.toFixed(1)}%`,
          color: korridorGuenstiger === true ? CASH : korridorGuenstiger === false ? LONG_ROT : GOLD,
        }
      }
    }
    const basePts = reihe.linien[0]?.punkte.filter((pt) => !pt.schaetzung).sort((a, b) => a.jahr - b.jahr) ?? []
    if (basePts.length >= 2) {
      const first = basePts[0]!
      const last = basePts[basePts.length - 1]!
      if (reihe.einheit === 'pct') {
        const diff = last.wert - first.wert
        return {
          text: `${first.jahr}→${last.jahr}: ${diff >= 0 ? '+' : ''}${diff.toFixed(1)} PP`,
          color: diff >= 0 ? CASH : LONG_ROT,
        }
      }
      if (first.wert > 0 && last.wert > 0) {
        const chg = ((last.wert - first.wert) / first.wert) * 100
        return {
          text: `${first.jahr}→${last.jahr}: ${chg >= 0 ? '+' : ''}${Math.round(chg)}%`,
          color: chg >= 0 ? CASH : LONG_ROT,
        }
      }
    }
    return { text: hatSchaetzung ? 'ESTIMATE TRAJECTORY' : lensLabels[reihe.id] ?? reihe.label.toUpperCase(), color: cardAccent }
  })()

  return (
    <AbsoluteFill style={{ opacity: einblend }}>
      <div style={{ position: 'absolute', left: LONG_RAND_X, top: 76, maxWidth: hero || schuldenOverride || introHero || reihe.linien.length > 1 ? 920 : 1240 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <LongCompanyLogo ticker={sp.p.ticker} companyName={sp.p.firmenname} logoUrl={sp.p.logoUrl} color={sp.p.varianten.akzent} size={44} variant="badge" />
          <div style={{ fontFamily: LONG_SERIF, fontSize: 62, color: LONG_TEXT, lineHeight: 1.05 }}>
            {fcfComboLinie ? 'Revenue & Free Cash Flow' : reihe.label}
          </div>
          {headerBadge ? (
            <span
              style={{
                padding: '7px 16px',
                borderRadius: 999,
                background: mitAlpha(headerBadge.color, 0.16),
                border: `1.5px solid ${mitAlpha(headerBadge.color, 0.5)}`,
                fontFamily: LONG_MONO,
                fontWeight: 700,
                fontSize: 16,
                letterSpacing: 1.2,
                color: headerBadge.color,
              }}
            >
              {headerBadge.text}
            </span>
          ) : null}
          {accountingPill ? (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '6px 14px',
                borderRadius: 999,
                background: 'rgba(255, 180, 0, 0.08)',
                border: '1px solid rgba(255, 180, 0, 0.35)',
                fontFamily: LONG_MONO,
                fontWeight: 700,
                fontSize: 13,
                letterSpacing: 1.1,
                color: '#F5C451',
                opacity: accountingPill.alpha,
              }}
            >
              <span aria-hidden style={{ fontSize: 14, lineHeight: 1 }}>ⓘ</span>
              <span>{accountingPill.text}</span>
            </span>
          ) : null}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontFamily: LONG_MONO, fontSize: 18, letterSpacing: 1.8, color: LONG_MUTED, marginTop: 8, marginLeft: 60 }}>
          <span>
            {von}–{bis}
            {hatSchaetzung ? ' · estimates marked' : ''}
          </span>
          <span
            key={lensChip.text}
            style={{
              padding: '3px 10px',
              borderRadius: 999,
              background: mitAlpha(lensChip.color, 0.14),
              border: `1px solid ${mitAlpha(lensChip.color, 0.45)}`,
              color: lensChip.color,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: 1.2,
            }}
          >
            {lensChip.text}
          </span>
        </div>
      </div>
      {schuldenOverride ? (
        <div
          style={{
            position: 'absolute',
            right: LONG_RAND_X,
            top: 78,
            width: 640,
            textAlign: 'right',
            opacity: schuldenOverrideEin,
            transform: `translateY(${(1 - schuldenOverrideEin) * 12}px)`,
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              fontFamily: LONG_MONO,
              fontSize: 16,
              letterSpacing: 2.6,
              textTransform: 'uppercase',
              color: LONG_MUTED,
            }}
          >
            {schuldenOverride.caption}
          </div>
          <div
            style={{
              marginTop: 8,
              fontFamily: LONG_DISPLAY,
              fontWeight: 900,
              fontSize: heroPx(schuldenOverride.text),
              letterSpacing: -1.5,
              lineHeight: 0.96,
              color: schuldenOverride.istNetCash ? CASH : LONG_ROT,
              fontVariantNumeric: 'tabular-nums',
              whiteSpace: 'nowrap',
            }}
          >
            {schuldenOverride.text}
          </div>
        </div>
      ) : hero ? (
        <div
          style={{
            position: 'absolute',
            right: LONG_RAND_X,
            top: 78,
            width: 640,
            textAlign: 'right',
            opacity: heroEin,
            transform: `translateY(${(1 - heroEin) * 12}px)`,
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              fontFamily: LONG_MONO,
              fontSize: 16,
              letterSpacing: 2.6,
              textTransform: 'uppercase',
              color: hero.schaetzung ? GOLD : hero.ton === 'blau' ? BLAU : LONG_MUTED,
            }}
          >
            {hero.caption}
          </div>
          <div
            style={{
              marginTop: 8,
              fontFamily: LONG_DISPLAY,
              fontWeight: 900,
              fontSize: heroPx(hero.text),
              letterSpacing: -1.5,
              lineHeight: 0.96,
              color: markeFarbe(hero),
              fontVariantNumeric: 'tabular-nums',
              whiteSpace: 'nowrap',
            }}
          >
            {hero.text}
          </div>
        </div>
      ) : introHero ? (
        <div
          style={{
            position: 'absolute',
            right: LONG_RAND_X,
            top: 78,
            width: 640,
            textAlign: 'right',
            opacity: einblend,
            transform: `translateY(${(1 - einblend) * 10}px)`,
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              fontFamily: LONG_MONO,
              fontSize: 16,
              letterSpacing: 2.6,
              textTransform: 'uppercase',
              color: LONG_MUTED,
            }}
          >
            {introHero.caption}
          </div>
          <div
            style={{
              marginTop: 8,
              fontFamily: LONG_DISPLAY,
              fontWeight: 900,
              fontSize: heroPx(introHero.text),
              letterSpacing: -1.5,
              lineHeight: 0.96,
              color: introHero.color,
              fontVariantNumeric: 'tabular-nums',
              whiteSpace: 'nowrap',
            }}
          >
            {introHero.text}
          </div>
        </div>
      ) : reihe.linien.length > 1 ? (
        <Legende linien={reihe.linien} fort={fort} werte />
      ) : null}
      <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>
        <defs>
          <clipPath id={`lf-zahlen-clip-${uid}`}>
            <rect x={0} y={0} width={X0 + (X1 - X0) * zeichnen} height={1080} />
          </clipPath>
          <clipPath id={`lf-card-clip-${uid}`}>
            <rect x={CARD_X} y={CARD_Y} width={CARD_W} height={CARD_H} rx={CARD_RX} />
          </clipPath>
          <linearGradient id={`lf-card-bg-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#13141A" stopOpacity={0.94} />
            <stop offset="100%" stopColor="#0D0E13" stopOpacity={0.96} />
          </linearGradient>
          <radialGradient id={`lf-card-glow-${uid}`} cx="50%" cy="0%" r="65%">
            <stop offset="0%" stopColor={cardAccent} stopOpacity={0.14} />
            <stop offset="100%" stopColor={cardAccent} stopOpacity={0} />
          </radialGradient>
          <linearGradient id={`lf-focus-beam-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={cardAccent} stopOpacity={0.16} />
            <stop offset="100%" stopColor={cardAccent} stopOpacity={0.02} />
          </linearGradient>
          <linearGradient id={`lf-bar-gold-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#F9E09C" />
            <stop offset="45%" stopColor="#E8C36A" />
            <stop offset="100%" stopColor="#B48B32" />
          </linearGradient>
          <linearGradient id={`lf-bar-gold-est-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(232, 195, 106, 0.48)" />
            <stop offset="100%" stopColor="rgba(232, 195, 106, 0.14)" />
          </linearGradient>
          <linearGradient id={`lf-bar-cash-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ABF3D2" />
            <stop offset="45%" stopColor="#7DDCB0" />
            <stop offset="100%" stopColor="#389F74" />
          </linearGradient>
          <linearGradient id={`lf-bar-cash-est-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(125, 220, 176, 0.48)" />
            <stop offset="100%" stopColor="rgba(125, 220, 176, 0.14)" />
          </linearGradient>
          <linearGradient id={`lf-bar-rot-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FF9485" />
            <stop offset="45%" stopColor="#EF6A5A" />
            <stop offset="100%" stopColor="#B33A2E" />
          </linearGradient>
          <linearGradient id={`lf-bar-rot-est-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(239, 106, 90, 0.48)" />
            <stop offset="100%" stopColor="rgba(239, 106, 90, 0.14)" />
          </linearGradient>
          <linearGradient id={`lf-area-gold-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(232, 195, 106, 0.22)" />
            <stop offset="100%" stopColor="rgba(232, 195, 106, 0.0)" />
          </linearGradient>
          <linearGradient id={`lf-area-cash-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(125, 220, 176, 0.26)" />
            <stop offset="100%" stopColor="rgba(125, 220, 176, 0.0)" />
          </linearGradient>
          <linearGradient id={`lf-area-rot-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(239, 106, 90, 0.24)" />
            <stop offset="100%" stopColor="rgba(239, 106, 90, 0.0)" />
          </linearGradient>
          <linearGradient id={`lf-area-blau-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(142, 182, 242, 0.18)" />
            <stop offset="100%" stopColor="rgba(142, 182, 242, 0.0)" />
          </linearGradient>
          <linearGradient id={`lf-area-lila-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(215, 180, 245, 0.18)" />
            <stop offset="100%" stopColor="rgba(215, 180, 245, 0.0)" />
          </linearGradient>
        </defs>
        {/* Obsidian-Glass Chart-Container */}
        <rect
          x={CARD_X}
          y={CARD_Y}
          width={CARD_W}
          height={CARD_H}
          rx={CARD_RX}
          fill={`url(#lf-card-bg-${uid})`}
          stroke="rgba(255, 255, 255, 0.085)"
          strokeWidth={1.2}
        />
        <rect
          x={CARD_X}
          y={CARD_Y}
          width={CARD_W}
          height={220}
          fill={`url(#lf-card-glow-${uid})`}
          clipPath={`url(#lf-card-clip-${uid})`}
        />
        <line
          x1={CARD_X + 24}
          x2={CARD_X + CARD_W - 24}
          y1={CARD_Y + 0.8}
          y2={CARD_Y + 0.8}
          stroke={mitAlpha(cardAccent, 0.25)}
          strokeWidth={1.2}
        />
        <line
          x1={CARD_X + 24}
          x2={CARD_X + 24 + ((CARD_W - 48) * fokusProgressPct) / 100}
          y1={CARD_Y + CARD_H - 1.5}
          y2={CARD_Y + CARD_H - 1.5}
          stroke={mitAlpha(cardAccent, 0.65)}
          strokeWidth={2.5}
          strokeLinecap="round"
        />
        <rect x={X0} y={Y0} width={X1 - X0} height={Y1 - Y0} rx={8} fill="rgba(243, 241, 236, 0.015)" />
        {/* Fair-Value-Korridor: grün vs. rot ober-/unterhalb des historischen Durchschnitts (links platziert, rechts für 2026e/2027e frei) */}
        {reihe.schnitt ? (() => {
          const yAvg = Math.max(Y0, Math.min(Y1, geo.y(reihe.schnitt.wert)))
          const topFill = hoeherIstGuenstiger ? 'rgba(111, 211, 154, 0.10)' : 'rgba(239, 106, 90, 0.09)'
          const botFill = hoeherIstGuenstiger ? 'rgba(239, 106, 90, 0.09)' : 'rgba(111, 211, 154, 0.10)'
          const avgLabelUnten = yAvg < Y0 + 40
          const obenLabelX = yAvg >= Y0 + 68 ? X0 + 14 : X0 + 250
          const obenLabelY = yAvg >= Y0 + 68 ? Y0 + 22 : Math.max(Y0 + 22, yAvg - 14)
          const untenLabelY = avgLabelUnten ? Math.min(Y1 - 12, yAvg + 52) : Math.min(Y1 - 12, yAvg + 24)
          return (
            <g>
              <rect x={X0} y={Y0} width={X1 - X0} height={Math.max(0, yAvg - Y0)} fill={topFill} />
              <rect x={X0} y={yAvg} width={X1 - X0} height={Math.max(0, Y1 - yAvg)} fill={botFill} />
              <text x={obenLabelX} y={obenLabelY} textAnchor="start" fill={hoeherIstGuenstiger ? CASH : LONG_ROT} fontFamily={LONG_MONO} fontSize={13} opacity={0.82}>
                {hoeherIstGuenstiger ? 'CHEAPER THAN AVG' : 'ABOVE HISTORICAL AVG'}
              </text>
              <text x={X0 + 14} y={untenLabelY} textAnchor="start" fill={hoeherIstGuenstiger ? LONG_ROT : CASH} fontFamily={LONG_MONO} fontSize={13} opacity={0.82}>
                {hoeherIstGuenstiger ? 'BELOW AVG YIELD' : 'DISCOUNT / CHEAPER'}
              </text>
            </g>
          )
        })() : null}
        <text x={X0} y={Y0 - 18} fill={ACHSE} fontFamily={LONG_MONO} fontSize={14} letterSpacing={1.5}>
          {einheitTitel(reihe.einheit, waehrung)}
        </text>
        {hero?.spanne && hero.jahre.length >= 2 && (hero.id.endsWith('.wachstum') || hero.id.startsWith('km.')) && heroEin > 0 ? (
          <g opacity={heroEin}>
            <line
              x1={geo.x(Math.min(...hero.jahre))}
              x2={geo.x(Math.max(...hero.jahre))}
              y1={Y0 - 8}
              y2={Y0 - 8}
              stroke={markeFarbe(hero)}
              strokeWidth={2.5}
            />
            <line x1={geo.x(Math.min(...hero.jahre))} x2={geo.x(Math.min(...hero.jahre))} y1={Y0 - 8} y2={Y0} stroke={markeFarbe(hero)} strokeWidth={2.5} />
            <line x1={geo.x(Math.max(...hero.jahre))} x2={geo.x(Math.max(...hero.jahre))} y1={Y0 - 8} y2={Y0} stroke={markeFarbe(hero)} strokeWidth={2.5} />
          </g>
        ) : null}
        {geo.ticks.map((t) => (
          <g key={t}>
            <line
              x1={X0}
              x2={X1}
              y1={geo.y(t)}
              y2={geo.y(t)}
              stroke={t === 0 ? 'rgba(243, 241, 236, 0.32)' : 'rgba(243, 241, 236, 0.09)'}
              strokeWidth={t === 0 ? 1.5 : 1}
              strokeDasharray={t === 0 ? undefined : '3 6'}
            />
            <text x={X0 - 14} y={geo.y(t) + 5} textAnchor="end" fill={ACHSE} fontFamily={LONG_MONO} fontSize={15}>
              {achseText(t, reihe.einheit, waehrung)}
            </text>
          </g>
        ))}
        {geo.jahre.map((j) => {
          const s = stufe(j.jahr)
          const jahrFill = j.schaetzung ? GOLD : s === 'an' ? LONG_TEXT : s === 'aus' ? 'rgba(243, 241, 236, 0.28)' : j.hatWert ? ACHSE : 'rgba(243, 241, 236, 0.35)'
          return (
            <g key={j.jahr}>
              {j.schaetzung ? (
                <>
                  <rect x={geo.x(j.jahr) - geo.band / 2} y={Y0} width={geo.band} height={Y1 - Y0} fill="rgba(232, 195, 106, 0.055)" />
                  {j.jahr === firstEstJahr && geo.band >= 36 ? (
                    <text
                      x={geo.x(j.jahr)}
                      y={Y0 + 16}
                      textAnchor="middle"
                      fill={mitAlpha(GOLD, 0.7)}
                      fontFamily={LONG_MONO}
                      fontSize={10}
                      fontWeight={700}
                      letterSpacing={1.4}
                    >
                      EST
                    </text>
                  ) : null}
                </>
              ) : null}
              {s === 'an' ? (
                <rect x={geo.x(j.jahr) - geo.band * 0.46} y={Y0} width={geo.band * 0.92} height={Y1 - Y0} rx={4} fill={`url(#lf-focus-beam-${uid})`} />
              ) : null}
              <line x1={geo.x(j.jahr)} x2={geo.x(j.jahr)} y1={Y1} y2={Y1 + (s === 'an' ? 12 : 7)} stroke={s === 'an' ? cardAccent : j.schaetzung ? GOLD : 'rgba(243, 241, 236, 0.2)'} strokeWidth={s === 'an' ? 2 : 1} />
              <text x={geo.x(j.jahr)} y={Y1 + 28} textAnchor="middle" fill={jahrFill} fontFamily={LONG_MONO} fontSize={s === 'an' ? jahrSchrift + 3 : jahrSchrift} fontWeight={s === 'an' ? 700 : 400}>
                {j.schaetzung ? `${j.jahr}e` : j.jahr}
              </text>
              {s === 'an' ? (
                <rect x={geo.x(j.jahr) - 16} y={Y1 + 35} width={32} height={2} rx={1} fill={cardAccent} opacity={0.9} />
              ) : null}
            </g>
          )
        })}
        {reihe.art === 'balken' || reihe.art === 'doppel'
          ? reihe.linien.map((linie, li) => (
              <g key={linie.id}>
              {linie.punkte.map((p) => {
                const art = reihe.art === 'doppel' && li === 1 ? 'cash' : 'gold'
                const fill = balkenGradientId(p.wert, p.schaetzung, art, uid)
                const strokeEst = p.wert < 0 ? LONG_ROT : art === 'cash' ? CASH : GOLD
                const h = Math.abs(geo.nullLinie - geo.y(p.wert)) * zeichnen
                const top = p.wert >= 0 ? geo.nullLinie - h : geo.nullLinie
                const versatz = reihe.art === 'doppel' ? (li === 0 ? -balkenBreite - 2 : 2) : -balkenBreite / 2
                const bx = geo.x(p.jahr) + versatz
                const alpha = punktAlpha(p.jahr, linie.id)
                return (
                  <g key={`${linie.id}-${p.jahr}`} opacity={alpha}>
                    <rect
                      x={bx}
                      y={top}
                      width={balkenBreite}
                      height={Math.max(h, 0)}
                      fill={fill}
                      rx={5}
                      stroke={p.schaetzung ? strokeEst : undefined}
                      strokeOpacity={p.schaetzung ? 0.6 : undefined}
                      strokeWidth={p.schaetzung ? 1.2 : undefined}
                      strokeDasharray={p.schaetzung ? '4 3' : undefined}
                    />
                    {!p.schaetzung && h > 6 ? (
                      <rect
                        x={bx + 2}
                        y={p.wert >= 0 ? top : top + h - 2}
                        width={Math.max(0, balkenBreite - 4)}
                        height={2}
                        rx={1}
                        fill="rgba(255, 255, 255, 0.45)"
                        opacity={0.85}
                      />
                    ) : null}
                  </g>
                )
              })}
              </g>
            ))
          : null}
        {/* Revenue + FCF Overlay-Linie auf Umsatz-Balken (ohne Flächenfüllung, mit Dual-Stroke-Glow) */}
        {fcfComboLinie && fcfComboLinie.punkte.length >= 2 ? (
          <g clipPath={`url(#lf-zahlen-clip-${uid})`}>
            {linienStuecke(fcfComboLinie.punkte).map((st, si) => {
              if (st.punkte.length < 2) return null
              const d = pfad(st.punkte, geo.x, geo.y)
              const dash = st.schaetzung ? '7 6' : undefined
              return (
                <g key={`fcf-combo-${si}`}>
                  <path
                    d={d}
                    fill="none"
                    stroke={CASH}
                    strokeWidth={9}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    strokeDasharray={dash}
                    opacity={st.schaetzung ? 0.1 : 0.16}
                  />
                  <path
                    d={d}
                    fill="none"
                    stroke={CASH}
                    strokeWidth={5.5}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    strokeDasharray={dash}
                    opacity={st.schaetzung ? 0.18 : 0.26}
                  />
                  <path
                    d={d}
                    fill="none"
                    stroke={CASH}
                    strokeWidth={3.5}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    strokeDasharray={dash}
                    opacity={st.schaetzung ? 0.72 : 1}
                  />
                </g>
              )
            })}
            {fcfComboLinie.punkte.map((p) => (
              <circle
                key={`fcf-dot-${p.jahr}`}
                cx={geo.x(p.jahr)}
                cy={geo.y(p.wert)}
                r={5}
                fill={p.schaetzung ? '#0C0C0E' : CASH}
                stroke={CASH}
                strokeWidth={2.5}
              />
            ))}
          </g>
        ) : null}
        {reihe.art === 'linien' || reihe.art === 'roic' ? (
          <g clipPath={`url(#lf-zahlen-clip-${uid})`}>
            {reihe.art === 'roic' && reihe.wacc != null && reihe.linien[0] ? (
              <path
                d={spreadPfad(reihe.linien[0].punkte, reihe.wacc, geo.x, geo.y)}
                fill={`url(#lf-area-${valueSpreadPp != null && valueSpreadPp < 0 ? 'rot' : 'cash'}-${uid})`}
                opacity={dimmen && !hero?.id.includes('spread') ? 0.35 : 1}
              />
            ) : null}
            {/* Share-Count Flächendiagramm (grün bei Rückkäufen, rot bei Verwässerung) */}
            {reihe.id === 'aktien' && reihe.linien[0] && reihe.linien[0].punkte.length >= 2 ? (
              <path
                d={flaechenPfad(reihe.linien[0].punkte, geo.x, geo.y, Y1)}
                fill={`url(#lf-area-${shareCagrPct != null && shareCagrPct > 0.3 ? 'rot' : 'cash'}-${uid})`}
              />
            ) : null}
            {reihe.linien.map((linie, li) => {
              const farbe =
                reihe.id === 'aktien'
                  ? shareCagrPct != null && shareCagrPct > 0.3
                    ? LONG_ROT
                    : CASH
                  : LINIEN_FARBEN[li % LINIEN_FARBEN.length]!
              const linieAlpha = !dimmen || !hero?.linieId || hero.linieId === linie.id ? 1 : 0.32
              const strokeColor = linieAlpha < 1 ? interpolateColors(0.65, [0, 1], [farbe, '#4a4a50']) : farbe
              const isMultiLine = reihe.linien.length > 1
              const showAreaFill =
                reihe.art !== 'roic' &&
                reihe.id !== 'aktien' &&
                linie.punkte.length >= 2 &&
                (!isMultiLine || (hero?.linieId ? hero.linieId === linie.id : li === 0))
              const areaGradKey =
                !isMultiLine && korridorGuenstiger === true
                  ? 'cash'
                  : !isMultiLine && korridorGuenstiger === false
                    ? 'rot'
                    : linienGradKey(farbe)
              return (
                <g key={linie.id}>
                  {showAreaFill ? (
                    <path
                      d={flaechenPfad(linie.punkte, geo.x, geo.y, Y1)}
                      fill={`url(#lf-area-${areaGradKey}-${uid})`}
                      opacity={isMultiLine ? 0.55 * (linieAlpha < 1 ? 0.35 : 1) : 1}
                    />
                  ) : null}
                  {linienStuecke(linie.punkte).map((st, si) => {
                    if (st.punkte.length < 2) return null
                    const d = pfad(st.punkte, geo.x, geo.y)
                    const evo = evolvePath(Math.max(0.001, Math.min(1, zeichnen)), d)
                    const dashArray = zeichnen >= 0.999 && st.schaetzung ? '7 6' : evo.strokeDasharray
                    const dashOffset = zeichnen >= 0.999 && st.schaetzung ? 0 : evo.strokeDashoffset
                    const segOpacity = (st.schaetzung ? 0.75 : 1) * (linieAlpha < 1 ? 0.45 : 1)
                    return (
                      <g key={`${linie.id}-${si}`}>
                        <path
                          d={d}
                          fill="none"
                          stroke={strokeColor}
                          strokeWidth={8.5}
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          strokeDasharray={dashArray}
                          strokeDashoffset={dashOffset}
                          opacity={0.16 * segOpacity}
                        />
                        <path
                          d={d}
                          fill="none"
                          stroke={strokeColor}
                          strokeWidth={3.4}
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          strokeDasharray={dashArray}
                          strokeDashoffset={dashOffset}
                          opacity={segOpacity}
                        />
                      </g>
                    )
                  })}
                  {li === 0 && zeichnen < 0.999
                    ? linienStuecke(linie.punkte).slice(0, 1).map((st) => {
                        if (st.punkte.length < 2) return null
                        const d = pfad(st.punkte, geo.x, geo.y)
                        const kopf = getPointAtLength(d, getLength(d) * Math.max(0.001, zeichnen))
                        if (!kopf) return null
                        return (
                          <g key="kopf">
                            <circle cx={kopf.x} cy={kopf.y} r={14} fill={mitAlpha(farbe, 0.25)} />
                            <circle cx={kopf.x} cy={kopf.y} r={7} fill={farbe} />
                          </g>
                        )
                      })
                    : null}
                  {linie.punkte.map((p, pi) => {
                    const isActiveLine = !hero?.linieId || hero.linieId === linie.id
                    const an = stufe(p.jahr) === 'an' && isActiveLine
                    const istLetzterPunkt =
                      (korridorLetzterPunkt != null && p.jahr === korridorLetzterPunkt.jahr) ||
                      (!hero && pi === linie.punkte.length - 1)
                    // Bei Multi-Line-Charts (z. B. Margins) nur die aktive Linie pulsieren lassen -> keine Punkt-Kollision am rechten Rand!
                    const zeigePulse = istLetzterPunkt && zeichnen >= 0.99 && (!isMultiLine || hero?.linieId === linie.id)
                    const pulse = zeigePulse ? 0.5 + 0.5 * Math.sin(frame * 0.16) : 0
                    const dotColor =
                      korridorLetzterPunkt && p.jahr === korridorLetzterPunkt.jahr && korridorGuenstiger != null
                        ? korridorGuenstiger
                          ? CASH
                          : LONG_ROT
                        : farbe
                    const dotR = an ? 6.5 : korridorLetzterPunkt && p.jahr === korridorLetzterPunkt.jahr ? 7 : isMultiLine ? 4 : istLetzterPunkt ? 6 : 4.2
                    return (
                      <g key={`${linie.id}-punkt-${p.jahr}`} opacity={punktAlpha(p.jahr, linie.id)}>
                        {an ? <line x1={geo.x(p.jahr)} x2={geo.x(p.jahr)} y1={geo.y(p.wert) + 8} y2={Y1} stroke={farbe} strokeWidth={1.5} strokeDasharray="4 4" opacity={0.34} /> : null}
                        {zeigePulse ? (
                          <circle cx={geo.x(p.jahr)} cy={geo.y(p.wert)} r={11 + pulse * 8} fill={mitAlpha(dotColor, 0.28 * (1 - pulse * 0.5))} />
                        ) : null}
                        <circle
                          cx={geo.x(p.jahr)}
                          cy={geo.y(p.wert)}
                          r={dotR}
                          fill={p.schaetzung ? '#0C0C0E' : dotColor}
                          stroke={dotColor}
                          strokeWidth={an ? 2.5 : isMultiLine ? 1.8 : 2}
                        />
                      </g>
                    )
                  })}
                </g>
              )
            })}
          </g>
        ) : null}
        {waccMeta ? (
          <g opacity={dimmen && !waccBetont ? 0.5 : 1}>
            <line x1={X0} x2={X1} y1={waccMeta.yWacc} y2={waccMeta.yWacc} stroke={LONG_ROT} strokeWidth={waccBetont ? 3.5 : 2.5} strokeDasharray="10 7" />
            <rect
              x={waccMeta.x}
              y={waccMeta.y}
              width={waccMeta.w}
              height={waccMeta.h}
              rx={7}
              fill="rgba(12, 13, 18, 0.92)"
              stroke={mitAlpha(LONG_ROT, waccBetont ? 0.85 : 0.6)}
              strokeWidth={waccBetont ? 1.6 : 1.2}
            />
            <text
              x={waccMeta.x + waccMeta.w / 2}
              y={waccMeta.y + waccMeta.h / 2 + 5}
              textAnchor="middle"
              fill={LONG_ROT}
              fontFamily={LONG_MONO}
              fontSize={14}
              fontWeight={700}
            >
              {waccMeta.label}
            </text>
          </g>
        ) : null}
        {avgMeta ? (
          <g opacity={hero?.id.endsWith('.schnitt') ? 1 : dimmen ? 0.52 : 1}>
            <line x1={X0} x2={X1} y1={avgMeta.yAvg} y2={avgMeta.yAvg} stroke={ACHSE} strokeWidth={hero?.id.endsWith('.schnitt') ? 3 : 2} strokeDasharray="8 6" />
            <rect
              x={avgMeta.x}
              y={avgMeta.y}
              width={avgMeta.w}
              height={avgMeta.h}
              rx={7}
              fill="rgba(12, 13, 18, 0.92)"
              stroke={hero?.id.endsWith('.schnitt') ? 'rgba(243, 241, 236, 0.72)' : 'rgba(243, 241, 236, 0.36)'}
              strokeWidth={hero?.id.endsWith('.schnitt') ? 1.6 : 1.2}
            />
            <text
              x={avgMeta.x + avgMeta.w / 2}
              y={avgMeta.y + avgMeta.h / 2 + 5}
              textAnchor="middle"
              fill={LONG_TEXT}
              fontFamily={LONG_MONO}
              fontSize={14}
              fontWeight={700}
            >
              {avgMeta.label}
            </text>
          </g>
        ) : null}
        {/* Kollisionsfreie Auto-Wert-Pills (Endpunkte, Estimates, Peaks) */}
        {autoPills.map((p) => {
          const dist = Math.hypot(p.cx - p.anchorX, p.cy - p.anchorY)
          const showConnector = dist > 14
          const connY = p.cy < p.anchorY ? p.cy + p.h / 2 : p.cy - p.h / 2
          return (
            <g key={`auto-${p.key}`} opacity={autoPillEin * (p.dimmed ? 0.45 : 1)}>
              {showConnector ? (
                <line
                  x1={p.anchorX}
                  y1={p.anchorY}
                  x2={p.cx}
                  y2={connY}
                  stroke={mitAlpha(p.color, 0.45)}
                  strokeWidth={1.1}
                  strokeDasharray="2 3"
                />
              ) : null}
              <rect
                x={p.cx - p.w / 2}
                y={p.cy - p.h / 2}
                width={p.w}
                height={p.h}
                rx={7}
                fill="rgba(12, 13, 18, 0.92)"
                stroke={mitAlpha(p.color, p.kind === 'peak' ? 0.45 : 0.65)}
                strokeWidth={1.3}
              />
              <text
                x={p.cx}
                y={p.cy + (p.kind === 'peak' ? 4.5 : 5)}
                textAnchor="middle"
                fill={p.color}
                fontFamily={LONG_MONO}
                fontSize={p.kind === 'peak' ? 13 : 15}
                fontWeight={700}
              >
                {p.text}
              </text>
            </g>
          )
        })}
        {etiketten.map((e) => (
          <g key={e.key}>
            <rect
              x={e.cx - e.w / 2}
              y={e.baselineY - 19}
              width={e.w}
              height={24}
              rx={7}
              fill="rgba(12, 13, 18, 0.94)"
              stroke={mitAlpha(e.farbe, e.aktiv ? 0.85 : 0.45)}
              strokeWidth={e.aktiv ? 1.8 : 1.2}
              opacity={labelEin * (e.aktiv ? 0.98 : 0.88)}
            />
            <text
              x={e.cx}
              y={e.baselineY - 1}
              textAnchor="middle"
              fill={e.farbe}
              fontFamily={LONG_MONO}
              fontSize={e.aktiv ? 18 : 16}
              fontWeight={700}
              opacity={labelEin * (e.aktiv ? 1 : 0.88)}
            >
              {e.text}
            </text>
          </g>
        ))}
      </svg>
      {(hero || schuldenOverride || introHero) && (reihe.linien.length > 1 || fcfComboLinie) ? (
        <Legende
          linien={fcfComboLinie ? [...reihe.linien, fcfComboLinie] : reihe.linien}
          fort={1}
          unten
          aktivId={hero?.linieId ?? null}
          farben={reihe.id === 'schulden' || fcfComboLinie ? [GOLD, CASH] : undefined}
        />
      ) : fcfComboLinie && !hero && !schuldenOverride && !introHero ? (
        <Legende linien={[...reihe.linien, fcfComboLinie]} fort={fort} farben={[GOLD, CASH]} />
      ) : null}
      <div style={{ position: 'absolute', left: LONG_RAND_X, bottom: 32, fontFamily: LONG_MONO, fontSize: 16, color: mitAlpha(LONG_TEXT, 0.45) }}>
        {reihe.quelle}
      </div>
      <div
        style={{
          position: 'absolute',
          right: LONG_RAND_X,
          bottom: 26,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          opacity: 0.78,
        }}
      >
        <LongCompanyLogo ticker={sp.p.ticker} companyName={sp.p.firmenname} logoUrl={sp.p.logoUrl} color={sp.p.varianten.akzent} size={26} variant="badge" />
        <span style={{ fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 1.5, color: mitAlpha(LONG_TEXT, 0.65) }}>
          {sp.p.ticker} · {sp.p.firmenname.toUpperCase()}
        </span>
      </div>
    </AbsoluteFill>
  )
}

function Legende({
  linien,
  fort,
  unten = false,
  werte = false,
  farben,
  aktivId = null,
}: {
  linien: LongformJahreslinie[]
  fort: number
  unten?: boolean
  werte?: boolean
  farben?: string[]
  aktivId?: string | null
}) {
  return (
    <div
      style={{
        position: 'absolute',
        right: LONG_RAND_X,
        left: undefined,
        top: unten ? undefined : 108,
        bottom: unten ? 72 : undefined,
        display: 'flex',
        gap: 22,
        opacity: fort,
      }}
    >
      {linien.map((l, i) => {
        const fertig = l.punkte.filter((p) => !p.schaetzung)
        const letzte = fertig[fertig.length - 1]
        const zahl = werte && letzte ? pct(letzte.wert) : null
        const farbe = (farben ?? LINIEN_FARBEN)[i % (farben ?? LINIEN_FARBEN).length]
        const gedimmt = aktivId != null && l.id !== aktivId
        return (
          <div key={l.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: LONG_MONO, fontSize: 16, color: LONG_MUTED, opacity: gedimmt ? 0.35 : 1 }}>
            <span style={{ width: 18, height: 4, background: farbe, display: 'inline-block' }} />
            {l.label}
            {zahl ? <span style={{ color: letzte && letzte.wert < 0 ? LONG_ROT : LONG_GRUEN }}>{zahl}</span> : null}
          </div>
        )
      })}
    </div>
  )
}
