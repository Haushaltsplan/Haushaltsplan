/**
 * Deterministischer Financial-Forensic Data Auditor (ohne `server-only`, testbar in Unit-Tests).
 * Prüft Daten für Aktienanalyse, Aktienduell und Quarterly Earnings wie ein institutioneller Equity Analyst
 * auf Rechenidentitäten, Split-Artefakte, Bewertungs-Ausreißer, Sektor-Besonderheiten und Moat-Realismus.
 */
import type {
  AgentDatenAuditErgebnis,
  AgentDatenAuditPunkt,
} from '@/lib/youtube/agent/types'
import type { DuelComparisonData } from '@/lib/youtube/duel/duel-types'
import type { EarningsExtraction } from '@/lib/youtube/earnings/earnings-types'
import {
  istUngueltigerSegmentName,
  LARGE_CAP_YOY_MAX_PCT,
  LARGE_CAP_YOY_MIN_PCT,
} from '@/lib/youtube/longform-v2/data-quality-gate'
import type { LongformFaktenblatt, LongformJahrespunkt, LongformJahresreihe } from '@/lib/youtube/longform/longform-types'

const FINANZ_SEKTOR_RE = /\b(financial|bank|insurance|credit|asset management|capital markets|brokerage|payment)\b/i

function runde1(n: number): number {
  return Math.round(n * 10) / 10
}

function median(nums: number[]): number | null {
  if (!nums.length) return null
  const s = [...nums].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2
}

function bewerteAuditPunkte(punkte: AgentDatenAuditPunkt[]): AgentDatenAuditErgebnis {
  const kritischeAnzahl = punkte.filter((p) => p.severity === 'kritisch').length
  const warnungenAnzahl = punkte.filter((p) => p.severity === 'warnung').length
  const score = Math.max(0, Math.min(100, 100 - kritischeAnzahl * 22 - warnungenAnzahl * 7))
  return {
    ok: kritischeAnzahl === 0,
    score,
    punkte,
    kritischeAnzahl,
    warnungenAnzahl,
  }
}

function actualPoints(reihe: LongformJahresreihe | undefined, lineIndex = 0): LongformJahrespunkt[] {
  return [...(reihe?.linien[lineIndex]?.punkte ?? [])]
    .filter((p) => !p.schaetzung && Number.isFinite(p.wert))
    .sort((a, b) => a.jahr - b.jahr)
}

function findeLueckenInReihe(pts: LongformJahrespunkt[]): number[] {
  if (pts.length < 2) return []
  const jahre = new Set(pts.map((p) => p.jahr))
  const minJ = pts[0]!.jahr
  const maxJ = pts[pts.length - 1]!.jahr
  const fehlend: number[] = []
  for (let j = minJ; j <= maxJ; j++) {
    if (!jahre.has(j)) fehlend.push(j)
  }
  return fehlend
}

export function auditiereFaktenblattAlsAnalyst(
  fb: LongformFaktenblatt,
  jetzt: Date = new Date(),
): AgentDatenAuditErgebnis {
  const punkte: AgentDatenAuditPunkt[] = []
  const sektor = `${fb.sektor ?? ''} ${fb.branche ?? ''}`.trim()
  const istFinanzsektor = FINANZ_SEKTOR_RE.test(sektor)

  // 1. 10Y Kurs-Historie & Benchmark
  const chart = fb.chart
  const chartOk = Boolean(chart && chart.punkte.length >= 40 && chart.endwertGesamt > 0 && chart.jahre >= 3)
  punkte.push({
    id: 'kurshistorie_10y',
    kategorie: 'kurshistorie',
    label: '10Y Kurs- & SPY-Benchmark-Historie',
    severity: chartOk ? (chart?.endwertSpy ? 'ok' : 'warnung') : 'kritisch',
    detail: chartOk
      ? `${chart!.punkte.length} Kurspunkte über ${chart!.jahre.toFixed(1)} Jahre (Endwert $${Math.round(chart!.endwertGesamt).toLocaleString('en-US')}${chart!.endwertSpy ? `, SPY $${Math.round(chart!.endwertSpy).toLocaleString('en-US')}` : ', ohne SPY-Benchmark'}).`
      : '10-Jahres-Kurshistorie fehlt oder ist unvollständig (< 40 Punkte).',
    autoReparierbar: !chartOk,
    reparaturAktion: !chartOk ? 'reload_chart10k' : undefined,
  })

  // 2. Finanzreihen-Vollständigkeit & Jahreslücken
  const umsatzReihe = fb.reihen.find((r) => r.id === 'umsatz')
  const gewinnReihe = fb.reihen.find((r) => r.id === 'gewinn')
  const fcfReihe = fb.reihen.find((r) => r.id === 'fcf')
  const margeReihe = fb.reihen.find((r) => r.id === 'marge')
  const roicReihe = fb.reihen.find((r) => r.id === 'roic')
  const capexReihe = fb.reihen.find((r) => r.id === 'capex')
  const schuldenReihe = fb.reihen.find((r) => r.id === 'schulden')
  const aktienReihe = fb.reihen.find((r) => r.id === 'aktien')
  const kgvReihe = fb.reihen.find((r) => r.id === 'kgv')
  const evReihe = fb.reihen.find((r) => r.id === 'ev_ebitda')

  const kernReihen = [umsatzReihe, gewinnReihe, fcfReihe, margeReihe, roicReihe, capexReihe, schuldenReihe, aktienReihe]
  const lueckenDetails: string[] = []
  let kritischeLuecken = false
  const kritischeIds = new Set(['umsatz', 'gewinn', 'fcf', 'capex', 'marge'])
  for (const r of kernReihen) {
    if (!r) continue
    const l = findeLueckenInReihe(actualPoints(r))
    if (l.length > 0) {
      lueckenDetails.push(`${r.id}: ${l.join(',')}`)
      if (kritischeIds.has(r.id) && l.length >= 3) kritischeLuecken = true
    }
  }

  const reihenCount = fb.reihen.length
  punkte.push({
    id: 'finanzreihen_vollstaendigkeit',
    kategorie: 'finanzreihen',
    label: 'Finanzreihen & Kalenderlücken',
    severity:
      reihenCount < 3 || !umsatzReihe || kritischeLuecken
        ? 'kritisch'
        : reihenCount < 6 || lueckenDetails.length > 0
          ? 'warnung'
          : 'ok',
    detail:
      lueckenDetails.length > 0
        ? `${reihenCount} Reihen vorhanden, aber fehlende Zwischenjahre erkannt (${lueckenDetails.slice(0, 4).join('; ')}).`
        : `${reihenCount} verifizierte Jahresreihen ohne interne Kalenderlücken.`,
    autoReparierbar: lueckenDetails.length > 0 || reihenCount < 6,
    reparaturAktion: lueckenDetails.length > 0 || reihenCount < 6 ? 'fill_series_gaps' : undefined,
  })

  // 3. Margen-Hierarchie & Rechen-Identitäten
  const revAct = actualPoints(umsatzReihe)
  const netAct = actualPoints(gewinnReihe)
  const fcfAct = actualPoints(fcfReihe)
  const bruttoAct = margeReihe ? actualPoints(margeReihe, margeReihe.linien.findIndex((l) => l.id === 'brutto')) : []
  const ebitLineIdx = margeReihe?.linien.findIndex((l) => l.id === 'ebit') ?? -1
  const ebitAct = margeReihe && ebitLineIdx >= 0 ? actualPoints(margeReihe, ebitLineIdx) : []
  const netLineIdx = margeReihe?.linien.findIndex((l) => l.id === 'netto') ?? -1
  const netMarginAct = margeReihe && netLineIdx >= 0 ? actualPoints(margeReihe, netLineIdx) : []

  const lastRev = revAct[revAct.length - 1]
  const lastNet = netAct[netAct.length - 1]
  const lastFcf = fcfAct[fcfAct.length - 1]
  const lastBrutto = bruttoAct[bruttoAct.length - 1]
  const lastEbit = ebitAct[ebitAct.length - 1]
  const lastNetM = netMarginAct[netMarginAct.length - 1]

  let margeSeverity: AgentDatenAuditPunkt['severity'] = 'ok'
  const margeHinweise: string[] = []

  if (!istFinanzsektor && lastBrutto && lastEbit && lastBrutto.jahr === lastEbit.jahr) {
    if (lastBrutto.wert < lastEbit.wert - 1.0) {
      margeSeverity = 'kritisch'
      margeHinweise.push(
        `Unmögliche Margen-Hierarchie (${lastBrutto.jahr}): Bruttomarge ${runde1(lastBrutto.wert)}% < EBIT-Marge ${runde1(lastEbit.wert)}%.`,
      )
    }
  } else if (istFinanzsektor) {
    margeHinweise.push(`Finanz-/Zahlungssektor (${fb.sektor || fb.branche}) — Bruttomarge sachlogisch nachrangig gegenüber EBIT-/Nettomarge.`)
  }

  if (lastRev && lastRev.wert > 0 && lastNet && lastNet.jahr === lastRev.jahr && lastNetM && lastNetM.jahr === lastRev.jahr) {
    const calcNetM = (lastNet.wert / lastRev.wert) * 100
    if (Math.abs(calcNetM - lastNetM.wert) > 5.0) {
      if (margeSeverity !== 'kritisch') margeSeverity = 'warnung'
      margeHinweise.push(
        `Nettomarge-Abweichung ${lastRev.jahr}: Reihe zeigt ${runde1(lastNetM.wert)}%, Gewinn/Umsatz ergibt ${runde1(calcNetM)}%.`,
      )
    }
  }

  if (lastRev && lastRev.wert > 0 && lastFcf && lastFcf.jahr === lastRev.jahr) {
    const fcfM = (lastFcf.wert / lastRev.wert) * 100
    if (fcfM > 120 || fcfM < -120) {
      margeSeverity = 'kritisch'
      margeHinweise.push(`FCF-zu-Umsatz-Verhältnis extrem (${runde1(fcfM)}% in ${lastRev.jahr}) — möglicher Einheitenfehler.`)
    }
  }

  punkte.push({
    id: 'margen_hierarchie',
    kategorie: 'margen_logik',
    label: 'Margen-Hierarchie & Cashflow-Plausibilität',
    severity: margeSeverity,
    detail: margeHinweise.length ? margeHinweise.join(' ') : 'Brutto-, EBIT-, Netto- und FCF-Relationen mathematisch konsistent.',
    autoReparierbar: false,
  })

  // 4. Split-Sprung-Detektor in Aktienanzahl
  const shAct = actualPoints(aktienReihe)
  let maxJump = 1
  let jumpInfo = ''
  for (let i = 1; i < shAct.length; i++) {
    const a = shAct[i - 1]!.wert
    const b = shAct[i]!.wert
    if (a > 0 && b > 0) {
      const ratio = Math.max(b / a, a / b)
      if (ratio > maxJump) {
        maxJump = ratio
        jumpInfo = `${shAct[i - 1]!.jahr}->${shAct[i]!.jahr}: ${runde1(a)}M -> ${runde1(b)}M (${ratio.toFixed(2)}x)`
      }
    }
  }
  const splitProblem = maxJump > 2.2
  punkte.push({
    id: 'aktien_splits',
    kategorie: 'aktien_splits',
    label: 'Aktienanzahl & Aktiensplit-Bereinigung',
    severity: splitProblem ? 'kritisch' : shAct.length >= 3 ? 'ok' : 'warnung',
    detail: splitProblem
      ? `Unbereinigter Split-Sprung in Aktienanzahl erkannt (${jumpInfo}).`
      : shAct.length >= 3
        ? `Aktienanzahl über ${shAct.length} Jahre konsistent (max. Jahressprung ${maxJump.toFixed(2)}x).`
        : 'Weniger als 3 Jahre Aktienanzahl-Historie.',
    autoReparierbar: splitProblem,
    reparaturAktion: splitProblem ? 'fix_share_splits' : undefined,
  })

  // 5. Bewertungs-Ausreißer (KGV, EV/EBITDA)
  const valIssues: string[] = []
  for (const vr of [kgvReihe, evReihe]) {
    if (!vr) continue
    const pts = actualPoints(vr)
    const positives = pts.map((p) => p.wert).filter((w) => w > 0)
    const med = median(positives)
    for (const p of pts) {
      if (p.wert <= 0) {
        valIssues.push(`${vr.id} ${p.jahr}: ${runde1(p.wert)}x <= 0`)
      } else if (med && med > 0 && p.wert > Math.max(85, med * 3.2)) {
        valIssues.push(`${vr.id} ${p.jahr}: ${runde1(p.wert)}x (Median ${runde1(med)}x)`)
      }
    }
  }
  punkte.push({
    id: 'bewertung_ausreisser',
    kategorie: 'bewertung',
    label: 'Bewertungs-Multiples (Ausreißer & Skalen)',
    severity: valIssues.length > 0 ? 'warnung' : 'ok',
    detail: valIssues.length
      ? `Ausreißer im Bewertungs-Korridor erkannt: ${valIssues.slice(0, 3).join(', ')}.`
      : 'KGV- und EV/EBITDA-Zeitreihen ohne verzerrende Ausreißer.',
    autoReparierbar: valIssues.length > 0,
    reparaturAktion: valIssues.length > 0 ? 'clean_valuation_outliers' : undefined,
  })

  // 6. ROIC vs. WACC Realismus
  const roicPts = actualPoints(roicReihe)
  const wacc = roicReihe?.wacc ?? null
  const roicOutlier = roicPts.find((p) => p.wert > 250 || p.wert < -150)
  const waccUnplausible = wacc != null && (wacc < 4 || wacc > 16)
  punkte.push({
    id: 'roic_wacc_check',
    kategorie: 'roic_wacc',
    label: 'ROIC vs. WACC Realismus',
    severity: roicOutlier || waccUnplausible ? 'warnung' : roicPts.length >= 3 ? 'ok' : 'warnung',
    detail: roicOutlier
      ? `ROIC-Extremwert in ${roicOutlier.jahr} (${runde1(roicOutlier.wert)}%) — ggf. verzerrtes Invested Capital im Skript einordnen.`
      : waccUnplausible
        ? `WACC ${wacc}% liegt außerhalb des üblichen 4%–16%-Korridors.`
        : `ROIC-Historie (${roicPts.length} Jahre) und WACC (${wacc ?? 'n/a'}%) im realistischen Bereich.`,
    autoReparierbar: false,
  })

  // 7. Segment- & Geografie-Reconciliation
  const segs = fb.segmente?.eintraege ?? []
  const segSum = segs.reduce((s, x) => s + x.anteilPct, 0)
  const segJunk = segs.some((x) => istUngueltigerSegmentName(x.name))
  const segOutlier = segs.find(
    (x) => x.wachstumPct != null && (x.wachstumPct < LARGE_CAP_YOY_MIN_PCT || x.wachstumPct > LARGE_CAP_YOY_MAX_PCT),
  )
  const segCritical = segJunk || (segs.length > 0 && (segSum < 94 || segSum > 106))
  punkte.push({
    id: 'segmente_reconciliation',
    kategorie: 'segmente',
    label: 'Segment- & Umsatzmix-Reconciliation',
    severity: segCritical ? 'kritisch' : segOutlier || segs.length < 2 ? 'warnung' : 'ok',
    detail: segJunk
      ? 'Ungültige Tabellen-/Kostenzeile in Segmentliste erkannt.'
      : segOutlier
        ? `Segment "${segOutlier.name}" hat extremes YoY-Wachstum (${segOutlier.wachstumPct}%) außerhalb -25% bis +80%.`
        : segs.length >= 2
          ? `${segs.length} verifizierte Segmente (Summe ${runde1(segSum)}%).`
          : 'Keine granularen Produktsegmente im Export/Filing gefunden.',
    autoReparierbar: segCritical || Boolean(segOutlier),
    reparaturAktion: segCritical || Boolean(segOutlier) ? 'clean_segments' : undefined,
  })

  // 8. Moat-Realitäts- & Anti-Inflation-Check
  const moat = fb.moat
  const tenCount = moat?.pfeiler.filter((p) => p.score >= 10).length ?? 0
  const lastRoic = roicPts[roicPts.length - 1]?.wert ?? null
  const moatOverheated = Boolean(moat && lastRoic != null && moat.score >= 8.5 && lastRoic < 10)
  const moatMissing = !moat || moat.pfeiler.length < 4
  punkte.push({
    id: 'moat_kalibrierung',
    kategorie: 'moat',
    label: 'Moat-Kalibrierung & Ökonomische Konsistenz',
    severity: moatMissing ? 'kritisch' : tenCount > 1 || moatOverheated ? 'warnung' : 'ok',
    detail: moatMissing
      ? '4-Säulen-Burggraben fehlt.'
      : tenCount > 1
        ? `10/10-Inflation erkannt (${tenCount} von 4 Säulen stehen auf 10/10) — für Analysten-Glaubwürdigkeit kalibrieren.`
        : moatOverheated
          ? `Moat-Score ${moat!.score}/10 sehr hoch bei aktuellem ROIC ${runde1(lastRoic!)}% — im Skript kritisch einordnen.`
          : `Moat ${moat!.score}/10 (${moat!.urteil}) mit glaubwürdiger Säulen-Differenzierung.`,
    autoReparierbar: moatMissing || tenCount > 1,
    reparaturAktion: moatMissing || tenCount > 1 ? 'calibrate_moat' : undefined,
  })

  // 9. Kaufzonen- & Rendite-Spanne
  const hasRange = Boolean(fb.renditeSpanne5J && fb.renditeSpanne5J.currentMultiple > 0)
  punkte.push({
    id: 'kaufzone_bewertung',
    kategorie: 'bewertung',
    label: '5-Jahres-Renditespanne & Fair-Value-Logik',
    severity: hasRange ? 'ok' : 'warnung',
    detail: hasRange
      ? `5Y-CAGR-Spanne berechnet (${fb.renditeSpanne5J!.multipleBasisLabel} ${fb.renditeSpanne5J!.currentMultiple}x, Base ${fb.renditeSpanne5J!.baseCagrPct}%, Bull ${fb.renditeSpanne5J!.bullCagrPct}%).`
      : 'Keine deterministische 5Y-Renditespanne verfügbar — Multiples-Korridor prüft historisch.',
    autoReparierbar: false,
  })

  // 10. SEC-Forensik & Daten-Aktualität
  const exportTs = Date.parse(fb.exportDatum)
  const alterTage = Number.isFinite(exportTs) ? Math.max(0, (jetzt.getTime() - exportTs) / 86_400_000) : 99
  const hasForensic = Boolean(
    fb.forensicInsights &&
      (fb.forensicInsights.segmentInsight ||
        fb.forensicInsights.accountingInsight ||
        fb.forensicInsights.bullInsight ||
        fb.forensicInsights.riskInsight),
  )
  const canAutoRefreshForensic = !hasForensic && (fb.forensicInsights === undefined || alterTage > 7)
  punkte.push({
    id: 'forensik_aktualitaet',
    kategorie: 'forensik',
    label: 'SEC-Forensik & Daten-Frische',
    severity: alterTage > 14 ? 'warnung' : hasForensic ? 'ok' : 'warnung',
    detail:
      alterTage > 14
        ? `Export-Stand ist ${Math.round(alterTage)} Tage alt.`
        : hasForensic
          ? 'Aktuelle SEC-Filing-/Call-Forensik verifiziert.'
          : 'Keine quellenbelegten SEC-Forensik-Insights extrahiert.',
    autoReparierbar: canAutoRefreshForensic,
    reparaturAktion: canAutoRefreshForensic ? 'refresh_forensic' : undefined,
  })

  return bewerteAuditPunkte(punkte)
}

export function auditiereDuelAlsAnalyst(cmp: DuelComparisonData): AgentDatenAuditErgebnis {
  const punkte: AgentDatenAuditPunkt[] = []
  const a = cmp.companyA
  const b = cmp.companyB

  // 1. 10Y Dual Backtest Alignment
  const btOk = cmp.backtestPoints.length >= 40 && a.backtest.endUsd > 0 && b.backtest.endUsd > 0
  punkte.push({
    id: 'duel_backtest',
    kategorie: 'kurshistorie',
    label: 'Synchronisierter 10Y-Dual-Backtest',
    severity: btOk ? 'ok' : 'kritisch',
    detail: btOk
      ? `${cmp.backtestPoints.length} gemeinsame Kurspunkte (${cmp.years.toFixed(1)} Jahre): ${a.ticker} $${Math.round(a.backtest.endUsd).toLocaleString('en-US')} vs. ${b.ticker} $${Math.round(b.backtest.endUsd).toLocaleString('en-US')}.`
      : '10-Jahres-Vergleichskurve unvollständig.',
    autoReparierbar: false,
  })

  // 2. Währungskonsistenz & Sektor-Gross-Margin-Check
  const currMismatch = a.currency !== b.currency
  const finA = FINANZ_SEKTOR_RE.test(`${a.sector} ${a.industry}`) || (a.growthProfitability.grossMarginPct == null)
  const finB = FINANZ_SEKTOR_RE.test(`${b.sector} ${b.industry}`) || (b.growthProfitability.grossMarginPct == null)
  const shouldExcludeGm = (finA || finB) && !cmp.directives?.excludeGrossMargin
  punkte.push({
    id: 'duel_waehrung_sektor',
    kategorie: 'margen_logik',
    label: 'Währungs- & Sektor-Vergleichbarkeit',
    severity: shouldExcludeGm ? 'warnung' : currMismatch ? 'warnung' : 'ok',
    detail: [
      currMismatch ? `Währungsunterschied (${a.ticker}: ${a.currency} vs. ${b.ticker}: ${b.currency}) — im Skript sauber kennzeichnen.` : null,
      shouldExcludeGm ? 'Finanz-/Payment-Sektor oder fehlende Gross Margin erkannt — Bruttomarge im Duell besser ausblenden.' : null,
      !currMismatch && !shouldExcludeGm ? `Einheitliche Vergleichsbasis (${a.currency}).` : null,
    ]
      .filter(Boolean)
      .join(' '),
    autoReparierbar: shouldExcludeGm,
    reparaturAktion: shouldExcludeGm ? 'enable_exclude_gross_margin' : undefined,
  })

  // 3. Split-Checks beide Rivalen
  const checkSplits = (co: typeof a) => {
    const sh = co.growthProfitability.series
      .map((s) => s.revenueUsdM)
      .filter((v): v is number => v != null)
    void sh
    const cagr = co.growthProfitability.shareCountCagrPct
    return cagr != null && Math.abs(cagr) > 25
  }
  const splitSuspectA = checkSplits(a)
  const splitSuspectB = checkSplits(b)
  punkte.push({
    id: 'duel_share_dilution',
    kategorie: 'aktien_splits',
    label: 'Aktienanzahl-Verwässerung (Split-Plausibilität)',
    severity: splitSuspectA || splitSuspectB ? 'warnung' : 'ok',
    detail:
      splitSuspectA || splitSuspectB
        ? `Extremer Share-Count-CAGR erkannt (${a.ticker}: ${a.growthProfitability.shareCountCagrPct ?? 'n/a'}%, ${b.ticker}: ${b.growthProfitability.shareCountCagrPct ?? 'n/a'}%).`
        : `Share-Count-Trend realistisch (${a.ticker}: ${a.growthProfitability.shareCountCagrPct ?? 'n/a'}%, ${b.ticker}: ${b.growthProfitability.shareCountCagrPct ?? 'n/a'}%).`,
    autoReparierbar: false,
  })

  // 4. Bewertungskorridor & Multiples
  const badPe =
    (a.valuation.forwardPe.current != null && (a.valuation.forwardPe.current <= 0 || a.valuation.forwardPe.current > 160)) ||
    (b.valuation.forwardPe.current != null && (b.valuation.forwardPe.current <= 0 || b.valuation.forwardPe.current > 160))
  const badEv =
    (a.valuation.evEbitda.current != null && (a.valuation.evEbitda.current <= 0 || a.valuation.evEbitda.current > 140)) ||
    (b.valuation.evEbitda.current != null && (b.valuation.evEbitda.current <= 0 || b.valuation.evEbitda.current > 140))
  const missingImplied = !a.valuation.implied5y && !b.valuation.implied5y
  punkte.push({
    id: 'duel_valuation',
    kategorie: 'bewertung',
    label: 'Multiples-Korridor & Implied 5Y CAGR',
    severity: badPe || badEv || missingImplied ? 'warnung' : 'ok',
    detail:
      badPe || badEv
        ? `Extremes aktuelles Multiple erkannt (Fwd P/E: ${a.valuation.forwardPe.current ?? 'n/a'}x / ${b.valuation.forwardPe.current ?? 'n/a'}x).`
        : missingImplied
          ? 'Implied 5Y CAGR konnte für beide Aktien nicht vollständig gerechnet werden.'
          : `Bewertungskorridore & Implied 5Y CAGR für ${a.ticker} und ${b.ticker} vollständig.`,
    autoReparierbar: false,
  })

  // 5. Moat Anti-10/10 & Scorecard 100-Pt Integrität
  const tensA = a.moat.pillars.filter((p) => p.score >= 10).length
  const tensB = b.moat.pillars.filter((p) => p.score >= 10).length
  const moatInflation = tensA > 1 || tensB > 1
  const scorecardOk =
    a.scorecard100.categories.length === 5 &&
    b.scorecard100.categories.length === 5 &&
    a.scorecard100.total > 0 &&
    b.scorecard100.total > 0
  punkte.push({
    id: 'duel_moat_scorecard',
    kategorie: 'moat',
    label: 'Moat-Kalibrierung & 100-Punkte-Scorecard',
    severity: !scorecardOk ? 'kritisch' : moatInflation ? 'warnung' : 'ok',
    detail: !scorecardOk
      ? '100-Punkte-Scorecard ist unvollständig.'
      : moatInflation
        ? `Moat 10/10-Inflation erkannt (${a.ticker}: ${tensA}x10, ${b.ticker}: ${tensB}x10) — Kalibrierung nötig.`
        : `Kalibrierter Moat (${a.ticker} ${a.moat.averageScore}/10 vs. ${b.ticker} ${b.moat.averageScore}/10) & 100-Pt-Scorecard (${a.scorecard100.total} vs. ${b.scorecard100.total}).`,
    autoReparierbar: moatInflation,
    reparaturAktion: moatInflation ? 'calibrate_duel_moat' : undefined,
  })

  // 6. Grounding / Quellenbelege
  const unverifiedCount = [a, b].reduce((sum, co) => {
    let n = 0
    if (co.businessModel.filingInsight.groundingStatus === 'unverified') n += 1
    if (co.moat.groundingStatus === 'unverified') n += 1
    if (co.guardrail.groundingStatus === 'unverified') n += 1
    return sum + n
  }, 0)
  punkte.push({
    id: 'duel_grounding',
    kategorie: 'forensik',
    label: 'SEC-Quellen-Grounding der Vergleichs-Zitate',
    severity: unverifiedCount >= 4 ? 'warnung' : 'ok',
    detail: `${6 - unverifiedCount}/6 qualitative Zitat-Blöcke direkt in SEC-/Call-Quellen oder deterministischen KPIs geerdet.`,
    autoReparierbar: false,
  })

  return bewerteAuditPunkte(punkte)
}

export function auditiereEarningsAlsAnalyst(ex: EarningsExtraction): AgentDatenAuditErgebnis {
  const punkte: AgentDatenAuditPunkt[] = []

  // 1. Headline Metrics & Einheiten/Währung
  const validHeadlines = ex.headlineMetrics.filter((m) => m.actualValue != null && Number.isFinite(m.actualValue))
  const currencyMismatch = ex.headlineMetrics.some((m) => m.currencyMismatch) || Boolean(ex.guidance.currencyMismatch)
  const extremeSurprise = ex.headlineMetrics.find(
    (m) => m.surprisePct != null && Math.abs(m.surprisePct) > 250,
  )
  punkte.push({
    id: 'earnings_headlines',
    kategorie: 'earnings',
    label: 'Headline Actuals vs. Konsens & Einheiten-Check',
    severity: validHeadlines.length < 2 || currencyMismatch || Boolean(extremeSurprise) ? 'kritisch' : 'ok',
    detail:
      validHeadlines.length < 2
        ? `Nur ${validHeadlines.length} valide Headline-Kennzahlen extrahiert (erwartet >= 2: Revenue & EPS).`
        : currencyMismatch
          ? 'Währungs-Mismatch zwischen Konsens und Ist-Zahlen erkannt.'
          : extremeSurprise
            ? `Unplausibler Beat/Miss bei "${extremeSurprise.label}" (${extremeSurprise.surprisePct}%) — möglicher Millionen/Milliarden- oder GAAP/Non-GAAP-Fehler.`
            : `${validHeadlines.length} Headline-Kennzahlen konsistent (${validHeadlines.map((m) => `${m.label}: ${m.status}`).join(', ')}).`,
    autoReparierbar: validHeadlines.length < 2 || currencyMismatch || Boolean(extremeSurprise),
    reparaturAktion: validHeadlines.length < 2 || currencyMismatch || Boolean(extremeSurprise) ? 'reextract_earnings' : undefined,
  })

  // 2. Focus KPIs & Margins
  const kpisOk = ex.focusKpis.length >= 2 && ex.marginCashflow.margins.length >= 2
  punkte.push({
    id: 'earnings_kpis_margins',
    kategorie: 'earnings',
    label: 'Kursbewegende Focus-KPIs & Margen-Brücke',
    severity: kpisOk ? 'ok' : 'warnung',
    detail: `${ex.focusKpis.length} Focus-KPIs und ${ex.marginCashflow.margins.length} Margen-Linien extrahiert.`,
    autoReparierbar: false,
  })

  // 3. Call Decoder & Guidance
  const callOk = ex.callInsights.length >= 2
  const guidanceOk = Boolean(ex.guidance.periodLabel && ex.guidance.direction)
  punkte.push({
    id: 'earnings_call_guidance',
    kategorie: 'forensik',
    label: 'Earnings Call Q&A & Guidance-Einordnung',
    severity: !guidanceOk ? 'kritisch' : callOk ? 'ok' : 'warnung',
    detail: `${ex.callInsights.length} Call-/Q&A-Insights | Guidance: ${ex.guidance.guidanceVerdict ?? ex.guidance.direction} (${ex.guidance.guidanceDisplay} vs. ${ex.guidance.consensusDisplay}).`,
    autoReparierbar: false,
  })

  // 4. Quote Grounding Ratio
  const allStatuses = [
    ...ex.headlineMetrics.map((m) => m.groundingStatus),
    ...ex.focusKpis.map((k) => k.groundingStatus),
    ...ex.callInsights.map((c) => c.groundingStatus),
  ]
  const unverified = allStatuses.filter((s) => s === 'unverified').length
  const ratio = allStatuses.length ? unverified / allStatuses.length : 1
  punkte.push({
    id: 'earnings_grounding',
    kategorie: 'forensik',
    label: 'Wörtliche Quellen-Verifikation (Grounding)',
    severity: ratio > 0.6 ? 'warnung' : 'ok',
    detail: `${allStatuses.length - unverified}/${allStatuses.length} Belege wörtlich im Quellenkorpus/Screenshot verifiziert.`,
    autoReparierbar: ratio > 0.85,
    reparaturAktion: ratio > 0.85 ? 'reextract_earnings' : undefined,
  })

  // 5. After-Hours Reaction Analysis (Hypothesen-Check, nicht blockierend)
  const rxCount = ex.reactionAnalysis?.hypotheses?.length ?? 0
  punkte.push({
    id: 'earnings_reaction_analysis',
    kategorie: 'earnings',
    label: 'After-Hours Reaktions-Hypothesen',
    severity: rxCount >= 2 ? 'ok' : 'warnung',
    detail:
      rxCount >= 2
        ? `${rxCount} Hypothesen extrahiert (${ex.reactionAnalysis!.marketSignalBadge}).`
        : 'Keine explizite reactionAnalysis extrahiert — deterministischer Fallback greift in Szene 1 & 5.',
    autoReparierbar: false,
  })

  return bewerteAuditPunkte(punkte)
}
