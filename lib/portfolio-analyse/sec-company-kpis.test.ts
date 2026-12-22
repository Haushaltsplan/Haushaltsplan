import assert from 'node:assert/strict'

import {
  berechneTtmPunkte,
  vereineSegmenteUndOperativeKpis,
} from './sec-company-kpis-enrichment-server'
import { extrahiereKpiKandidatenAusSecHtml } from './sec-company-kpis-html-extraktor'
import {
  klassifiziereFreeKeyFehlerMs,
  schaetzeGeminiKostenUsd,
} from './sec-company-kpis-ki-router-server'
import { periodenSchluesselFuerDatum } from './sec-company-kpis-segment-server'
import { verifiziereUndBereinigeKpiSerien } from './sec-company-kpis-verifikation'
import { extrahiereSegmentProfitabilitaetAusIxbrl } from './sec-edgar-ixbrl-dimensionen'
import type { SecUsFilingMeta } from './sec-company-kpis-universum-server'

// Pure duplicate-free check of the smart-stride logic (avoids importing server-only modules in plain tsx test)
function waehleStridedTest(filings10k: SecUsFilingMeta[], filings10q: SecUsFilingMeta[]): { k: number; q: number; jahre: number; q1q3: number } {
  const byNewest = (a: SecUsFilingMeta, b: SecUsFilingMeta) =>
    (b.reportDate ?? '').localeCompare(a.reportDate ?? '')
  const covY = new Set<number>()
  let k = 0
  for (const f of [...filings10k].sort(byNewest)) {
    if (k >= 5 || covY.size >= 12) break
    const y = parseInt((f.reportDate ?? '').slice(0, 4), 10)
    if (covY.has(y)) continue
    k++
    covY.add(y); covY.add(y - 1); covY.add(y - 2)
  }
  const covQ = new Set<string>()
  let q = 0
  for (const f of [...filings10q].sort(byNewest)) {
    if (q >= 16 || covQ.size >= 30) break
    const iso = f.reportDate ?? ''
    const y = parseInt(iso.slice(0, 4), 10)
    const m = parseInt(iso.slice(5, 7), 10)
    const cq = Math.ceil(m / 3)
    const cur = `${y}-Q${cq}`
    if (covQ.has(cur)) continue
    q++
    covQ.add(cur); covQ.add(`${y - 1}-Q${cq}`)
  }
  return { k, q, jahre: covY.size, q1q3: covQ.size }
}

// 1) iXBRL Segment-Profitabilität inkl. negativem sign="-" (z. B. Alphabet Other Bets)
const sampleIxbrl = `
<html><body>
<xbrli:context id="c_gs_fy24"><xbrli:entity><xbrli:segment>
  <xbrldi:explicitMember dimension="us-gaap:StatementBusinessSegmentsAxis">goog:GoogleServicesMember</xbrldi:explicitMember>
</xbrli:segment></xbrli:entity><xbrli:period><xbrli:startDate>2024-01-01</xbrli:startDate><xbrli:endDate>2024-12-31</xbrli:endDate></xbrli:period></xbrli:context>
<xbrli:context id="c_ob_fy24"><xbrli:entity><xbrli:segment>
  <xbrldi:explicitMember dimension="us-gaap:StatementBusinessSegmentsAxis">goog:OtherBetsMember</xbrldi:explicitMember>
</xbrli:segment></xbrli:entity><xbrli:period><xbrli:startDate>2024-01-01</xbrli:startDate><xbrli:endDate>2024-12-31</xbrli:endDate></xbrli:period></xbrli:context>
<xbrli:context id="c_gs_q3"><xbrli:entity><xbrli:segment>
  <xbrldi:explicitMember dimension="us-gaap:StatementBusinessSegmentsAxis">goog:GoogleServicesMember</xbrldi:explicitMember>
</xbrli:segment></xbrli:entity><xbrli:period><xbrli:startDate>2025-07-01</xbrli:startDate><xbrli:endDate>2025-09-30</xbrli:endDate></xbrli:period></xbrli:context>
<xbrli:context id="c_ob_q3"><xbrli:entity><xbrli:segment>
  <xbrldi:explicitMember dimension="us-gaap:StatementBusinessSegmentsAxis">goog:OtherBetsMember</xbrldi:explicitMember>
</xbrli:segment></xbrli:entity><xbrli:period><xbrli:startDate>2025-07-01</xbrli:startDate><xbrli:endDate>2025-09-30</xbrli:endDate></xbrli:period></xbrli:context>

<ix:nonFraction contextRef="c_gs_fy24" name="us-gaap:Revenues" scale="6">304,930</ix:nonFraction>
<ix:nonFraction contextRef="c_gs_fy24" name="us-gaap:OperatingIncomeLoss" scale="6">121,263</ix:nonFraction>
<ix:nonFraction contextRef="c_ob_fy24" name="us-gaap:Revenues" scale="6">1,648</ix:nonFraction>
<ix:nonFraction contextRef="c_ob_fy24" name="us-gaap:OperatingIncomeLoss" scale="6" sign="-">4,444</ix:nonFraction>

<ix:nonFraction contextRef="c_gs_q3" name="us-gaap:Revenues" scale="6">87,052</ix:nonFraction>
<ix:nonFraction contextRef="c_gs_q3" name="us-gaap:OperatingIncomeLoss" scale="6">33,529</ix:nonFraction>
<ix:nonFraction contextRef="c_ob_q3" name="us-gaap:Revenues" scale="6">344</ix:nonFraction>
<ix:nonFraction contextRef="c_ob_q3" name="us-gaap:OperatingIncomeLoss" scale="6" sign="-">1,426</ix:nonFraction>
${' '.repeat(2500)}
</body></html>
`

const segJahr = extrahiereSegmentProfitabilitaetAusIxbrl(sampleIxbrl, 'jahr')
assert.equal(segJahr.length, 1)
const gs = segJahr[0]!.segmente.find((s) => /Google Services/i.test(s.name))
const ob = segJahr[0]!.segmente.find((s) => /Other Bets/i.test(s.name))
assert.ok(gs && ob)
assert.equal(gs.umsatzMio, 304930)
assert.equal(gs.operatingIncomeMio, 121263)
assert.equal(gs.margePct, 39.8)
assert.equal(ob.umsatzMio, 1648)
assert.equal(ob.operatingIncomeMio, -4444)
assert.ok((ob.margePct ?? 0) < -200)

const segQ = extrahiereSegmentProfitabilitaetAusIxbrl(sampleIxbrl, 'quartal')
assert.equal(segQ.length, 1)
assert.equal(segQ[0]!.endDate, '2025-09-30')
assert.equal(segQ[0]!.segmente.find((s) => /Other Bets/i.test(s.name))?.operatingIncomeMio, -1426)

// 2) Fiskaljahr-Normalisierung (inkl. Cintas Mai-Ende)
const ctasQ1 = periodenSchluesselFuerDatum('2025-08-31', 5, 'quartal')
assert.deepEqual(ctasQ1, { periodenKey: 'FY2026-Q1', label: 'Q1 FY26', fiskalJahr: 2026, quartal: 1 })
const ctasQ4 = periodenSchluesselFuerDatum('2026-05-31', 5, 'quartal')
assert.deepEqual(ctasQ4, { periodenKey: 'FY2026-Q4', label: 'Q4 FY26', fiskalJahr: 2026, quartal: 4 })
const maQ3 = periodenSchluesselFuerDatum('2025-09-30', 12, 'quartal')
assert.deepEqual(maQ3, { periodenKey: 'FY2025-Q3', label: 'Q3 2025', fiskalJahr: 2025, quartal: 3 })

// 3) HTML-KPI-Tabellenfilter (Rausch raus, KPI-Tabelle inkl. $-Merge & Header rein)
const sampleHtml = `
<html><body>
  <h2>Consolidated Balance Sheets</h2>
  <table><tr><td>Total assets</td><td>$</td><td>450,000</td><td>$</td><td>400,000</td></tr>
  <tr><td>Stockholders' equity</td><td>$</td><td>300,000</td><td>$</td><td>280,000</td></tr></table>

  <h2>Key Operating Metrics — Gross Dollar Volume and Switched Transactions</h2>
  <p>Three Months Ended September 30, 2025 and 2024 (in billions, except transactions in millions)</p>
  <table>
    <tr><th>Metric</th><th colspan="2">Three Months Ended</th></tr>
    <tr><th></th><th>2025</th><th>2024</th></tr>
    <tr><td>Gross dollar volume (GDV)</td><td>$</td><td>2,700</td><td>$</td><td>2,450</td></tr>
    <tr><td>Switched transactions</td><td>44,200</td><td>40,100</td></tr>
    <tr><td>Cross-border volume growth</td><td>15.0</td><td>%</td><td>17.0</td><td>%</td></tr>
  </table>
  ${' '.repeat(1200)}
</body></html>
`

const extrakt = extrahiereKpiKandidatenAusSecHtml(sampleHtml, {
  formular: '10-Q',
  reportDate: '2025-09-30',
  filingLabel: '10-Q Q3 2025',
})
assert.equal(extrakt.anzahlTabellen, 1)
assert.match(extrakt.tabellenText, /\$2,700/)
assert.match(extrakt.tabellenText, /15\.0%/)
assert.doesNotMatch(extrakt.tabellenText, /Total assets/i)
assert.ok(extrakt.quellZahlenIndex.has('2700'))
assert.ok(extrakt.quellZahlenIndex.has('44200'))

// 4) Verifikation: Halluzinationen raus, YTD-Bleed raus, Q4 ableiten, YoY rechnen
const verifIndex = new Set(['1000', '250', '240', '260', '200', '210', '220', '230', '860', '730', '500'])
const { serien, statistik } = verifiziereUndBereinigeKpiSerien(
  [
    {
      id: 'switched_tx',
      name: 'Switched Transactions',
      beschreibung: 'Verarbeitete Transaktionen',
      kategorie: 'volumen_aktivitaet',
      einheit: 'anzahl',
      einheitLabel: 'Mio.',
      additiv: true,
      punkte: [
        { endDate: '2024-12-31', wert: 860, quelleFiling: '10-K 2024', modus: 'jahr' },
        { endDate: '2025-12-31', wert: 1000, quelleFiling: '10-K 2025', modus: 'jahr' },
        { endDate: '2025-03-31', wert: 240, quelleFiling: '10-Q Q1', modus: 'quartal' },
        { endDate: '2025-06-30', wert: 250, quelleFiling: '10-Q Q2', modus: 'quartal' },
        { endDate: '2025-09-30', wert: 260, quelleFiling: '10-Q Q3', modus: 'quartal' },
        // Halluzination!
        { endDate: '2023-12-31', wert: 9999, quelleFiling: '10-K 2024', modus: 'jahr' },
      ],
    },
    {
      id: 'ytd_test',
      name: 'YTD Bleed Test',
      beschreibung: 'Test Q3 als 9M',
      kategorie: 'volumen_aktivitaet',
      einheit: 'usd_mio',
      einheitLabel: 'Mio. USD',
      additiv: true,
      punkte: [
        { endDate: '2025-12-31', wert: 1000, quelleFiling: '10-K 2025', modus: 'jahr' },
        { endDate: '2025-03-31', wert: 240, quelleFiling: '10-Q Q1', modus: 'quartal' },
        { endDate: '2025-06-30', wert: 500, quelleFiling: '10-Q Q2 YTD', modus: 'quartal' }, // 6M bleed!
        { endDate: '2025-09-30', wert: 730, quelleFiling: '10-Q Q3 YTD', modus: 'quartal' }, // 9M bleed!
      ],
    },
  ],
  { quellZahlenIndex: verifIndex, fyEndMonth: 12 },
)

const sw = serien.find((s) => s.id === 'switched_tx')!
assert.equal(sw.jahre.length, 2)
assert.equal(sw.jahre[1]!.yoyPct, 16.3) // (1000 - 860) / 860
const q4 = sw.quartale.find((q) => q.quartal === 4)
assert.ok(q4)
assert.equal(q4.wert, 250) // 1000 - (240 + 250 + 260)
assert.equal(q4.abgeleitet, true)

const ytd = serien.find((s) => s.id === 'ytd_test')!
assert.equal(ytd.quartale.length, 1) // beide YTD-Werte verworfen!
assert.equal(statistik.verworfenUnverifiziert, 1)
assert.equal(statistik.verworfenYtdBleed, 2)
assert.equal(statistik.abgeleitetQ4, 1)

// 5) Smart-Stride 10J / 40Q Abdeckung
const mock10k: SecUsFilingMeta[] = Array.from({ length: 12 }, (_, i) => ({
  formular: '10-K' as const,
  accession: `0000-k-${i}`,
  primaryDocument: `k${i}.htm`,
  reportDate: `${2025 - i}-12-31`,
  filingDate: `${2026 - i}-02-15`,
}))
const mock10q: SecUsFilingMeta[] = []
for (let y = 2026; y >= 2016; y--) {
  for (const m of ['09-30', '06-30', '03-31']) {
    mock10q.push({
      formular: '10-Q',
      accession: `0000-q-${y}-${m}`,
      primaryDocument: `q-${y}-${m}.htm`,
      reportDate: `${y}-${m}`,
      filingDate: `${y}-${m}`,
    })
  }
}
const stride = waehleStridedTest(mock10k, mock10q)
assert.equal(stride.k, 4) // 4× 10-K = 12 Jahre!
assert.equal(stride.jahre, 12)
assert.ok(stride.q <= 16 && stride.q1q3 >= 30)

// 6) FreeKey → PaidKey Cooldown-Klassifizierung & Kostenrechnung
const qErr = klassifiziereFreeKeyFehlerMs('RESOURCE_EXHAUSTED: daily quota exceeded', 429)
assert.equal(qErr?.typ, 'quota')
assert.equal(qErr?.cooldownMs, 30 * 60 * 1000)

const tErr = klassifiziereFreeKeyFehlerMs('503 high demand temporary', 503)
assert.equal(tErr?.typ, 'temp')
assert.equal(tErr?.cooldownMs, 3 * 60 * 1000)

const costLite = schaetzeGeminiKostenUsd('gemini-2.5-flash-lite', {
  inputTokens: 100_000,
  outputTokens: 10_000,
  thoughtsTokens: 0,
  totalTokens: 110_000,
})
assert.equal(costLite, 0.014) // $0.01 in + $0.004 out

// 7) Kompakte 2-Zahlen-TAC-Tabelle wird jetzt gefunden
const tacHtml = `
<html><body>
  <h2>Traffic Acquisition Costs (TAC)</h2>
  <table><tr><td>Traffic acquisition costs</td><td>$14,200</td><td>$13,100</td></tr></table>
  ${' '.repeat(1200)}
</body></html>`
const tacExt = extrahiereKpiKandidatenAusSecHtml(tacHtml, {
  formular: '10-Q',
  reportDate: '2026-09-30',
  filingLabel: '10-Q Q3 2026',
})
assert.equal(tacExt.anzahlTabellen, 1)
assert.match(tacExt.tabellenText, /14,200/)

// 8) 1.000×-Einheitenwechsel wird deterministisch skaliert statt verworfen
const scaleIdx = new Set(['1000', '1100', '250', '275000', '280'])
const scaleRes = verifiziereUndBereinigeKpiSerien(
  [
    {
      id: 'cloud_rev',
      name: 'Cloud Revenue',
      beschreibung: 'Test 1000x Rescaling',
      kategorie: 'segment_umsatz',
      einheit: 'usd_mio',
      einheitLabel: 'Mio. USD',
      additiv: true,
      punkte: [
        { endDate: '2024-12-31', wert: 1000, quelleFiling: '10-K 2024', modus: 'jahr' },
        { endDate: '2025-12-31', wert: 1100, quelleFiling: '10-K 2025', modus: 'jahr' },
        { endDate: '2025-03-31', wert: 250, quelleFiling: '10-Q Q1', modus: 'quartal' },
        { endDate: '2025-06-30', wert: 275000, quelleFiling: '10-Q Q2 (in thousands)', modus: 'quartal' },
        { endDate: '2025-09-30', wert: 280, quelleFiling: '10-Q Q3', modus: 'quartal' },
      ],
    },
  ],
  { quellZahlenIndex: scaleIdx, fyEndMonth: 12 },
)
const cr = scaleRes.serien.find((s) => s.id === 'cloud_rev')!
const crQ2 = cr.quartale.find((q) => q.quartal === 2)
assert.equal(crQ2?.wert, 275) // 275000 / 1000!

// 9) Segment-Merge, automatische Segment-Marge & rollierendes TTM + CAGR
const merged = vereineSegmenteUndOperativeKpis({
  segmenteJahr: [
    {
      periodenKey: 'FY2025',
      label: 'GJ 2025',
      endDate: '2025-12-31',
      fiskalJahr: 2025,
      quartal: null,
      quelleFiling: '10-K 2025',
      segmente: [
        { name: 'Google Cloud', umsatzMio: 1000, operatingIncomeMio: 250, margePct: 25, yoyUmsatzPct: null, yoyOiPct: null, anteilUmsatzPct: 100 },
      ],
    },
    {
      periodenKey: 'FY2022',
      label: 'GJ 2022',
      endDate: '2022-12-31',
      fiskalJahr: 2022,
      quartal: null,
      quelleFiling: '10-K 2022',
      segmente: [
        { name: 'Google Cloud', umsatzMio: 500, operatingIncomeMio: 50, margePct: 10, yoyUmsatzPct: null, yoyOiPct: null, anteilUmsatzPct: 100 },
      ],
    },
  ],
  segmenteQuartal: [1, 2, 3, 4].map((q) => ({
    periodenKey: `FY2025-Q${q}`,
    label: `Q${q} 2025`,
    endDate: `2025-0${q * 3 <= 9 ? q * 3 : q}-28`,
    fiskalJahr: 2025,
    quartal: q as 1 | 2 | 3 | 4,
    quelleFiling: '10-Q',
    segmente: [
      { name: 'Google Cloud', umsatzMio: 250, operatingIncomeMio: 62.5, margePct: 25, yoyUmsatzPct: null, yoyOiPct: null, anteilUmsatzPct: 100 },
    ],
  })),
  operativeKpis: [],
  konzernKpis: [],
})
const mCloudMargin = merged.find((s) => s.sektion === 'segment_marge' && /Google Cloud/i.test(s.name))
assert.ok(mCloudMargin)
assert.equal(mCloudMargin.jahre.at(-1)?.wert, 25)
assert.equal(mCloudMargin.ttm?.at(-1)?.wert, 25)
const mCloudRev = merged.find((s) => s.sektion === 'segment_umsatz' && /Google Cloud/i.test(s.name))
assert.ok(mCloudRev)
assert.equal(mCloudRev.ttm?.at(-1)?.wert, 1000)
assert.equal(mCloudRev.cagr3jPct, 26) // (1000/500)^(1/3)-1 = 25.99%

// 10) TTM direkt auf berechneTtmPunkte
const ttmDirect = berechneTtmPunkte(mCloudRev)
assert.equal(ttmDirect.length, 1)
assert.equal(ttmDirect[0]?.wert, 1000)

console.log('sec-company-kpis.test.ts: ALL OK')
