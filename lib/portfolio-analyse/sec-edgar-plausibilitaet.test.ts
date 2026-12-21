/**
 * Unit-Tests für systemische SEC-EDGAR-Fixes & deterministische Plausibilitäts-Engine.
 *
 *   npx tsx lib/portfolio-analyse/sec-edgar-plausibilitaet.test.ts
 */
import assert from 'node:assert/strict'
import {
  aktienreiheMitSplitFaktoren,
  aktienreiheSplitBereinigt,
  bereinigeEpsGegenSplitUndNettogewinn,
} from './fundamentaldaten-format'
import { ergaenzeDividendenHistorieZeilen } from './fundamentaldaten-dividenden-historie-zeilen'
import {
  bereinigeFundamentaldatenPlausibilitaet,
  pruefeFundamentaldatenPlausibilitaet,
} from './fundamentaldaten-plausibilitaet'
import {
  erkenneTabellenSkala,
  parseMehrjahresSegmente,
} from './sec-edgar-segment-extraktion'
import { extrahiereUmsatzAusIxbrlDimensionen } from './sec-edgar-ixbrl-dimensionen'
import { bereinigeHistorieGegenJahresumsatz } from './sec-edgar-segment-normalisierung'
import type {
  FundamentalMetrikZeile,
  FundamentalPeriode,
  FundamentaldatenPaket,
} from './fundamentaldaten-types'
import { FUNDAMENTAL_TTM_KEY } from './fundamentaldaten-types'

// 1. Split-Bereinigung: TPL (zwei 3:1 Splits = 9:1), AAPL (7:1 + 4:1), CMG (50:1), NVDA (10:1 + 4:1)
{
  // TPL: 2019–2021 pre-split (~7.75M), 2022 after 1st 3:1 split (~23.18M), 2023–2025 after 2nd 3:1 split (~69M)
  const tpl = aktienreiheMitSplitFaktoren([7.756, 7.756, 7.752, 23.18, 69.18, 69.059, 69.027])
  assert.ok(
    Math.abs(tpl.bereinigt[0]! - 69.804) < 0.05,
    `TPL 2019 erwartet ~69.80M (9x), got ${tpl.bereinigt[0]}`,
  )
  assert.equal(tpl.faktoren[0], 9)
  assert.equal(tpl.faktoren[3], 3)

  // AAPL: 7:1 then 4:1
  const aapl = aktienreiheSplitBereinigt([0.9, 6.25, 24.8, 15.5])
  // Note: 0.9 * 7 = 6.3, 6.25 * 4 = 25 -> 0.9 * 28 = 25.2
  assert.ok(Math.abs(aapl[0]! - 25.2) < 0.5, `AAPL 28x erwartet ~25.2, got ${aapl[0]}`)

  // CMG: 50:1
  const cmg = aktienreiheSplitBereinigt([27.5, 27.6, 1380, 1370])
  assert.ok(Math.abs(cmg[0]! - 1375) < 5, `CMG 50x erwartet ~1375, got ${cmg[0]}`)

  // NVDA: 4:1 then 10:1
  const nvda = aktienreiheSplitBereinigt([620, 2490, 24800, 24500])
  assert.ok(Math.abs(nvda[0]! - 24800) < 100, `NVDA 40x erwartet ~24800, got ${nvda[0]}`)

  // Reverse-Split 1:10
  const rev = aktienreiheSplitBereinigt([100, 98, 10, 9.9])
  assert.ok(Math.abs(rev[0]! - 10) < 0.1, `Reverse 1:10 erwartet ~10, got ${rev[0]}`)
}

// 2. EPS split alignment (TPL 2020 $22.70 → $2.52, 2021 $34.83 → $3.87, 2022 $19.26 → $6.42)
{
  const res = bereinigeEpsGegenSplitUndNettogewinn({
    eps: [22.7, 34.83, 19.26, 5.86, 6.57, 6.97],
    aktienBereinigt: [69.805, 69.768, 69.541, 69.18, 69.059, 69.027],
    nettogewinn: [176.049, 269.98, 446.362, 405.645, 453.96, 481.376],
    aktienSplitFaktoren: [9, 9, 3, 1, 1, 1],
  })
  assert.ok(Math.abs(res.eps[0]! - 2.522) < 0.01, `TPL 2020 EPS erwartet ~2.522, got ${res.eps[0]}`)
  assert.ok(Math.abs(res.eps[1]! - 3.87) < 0.01, `TPL 2021 EPS erwartet ~3.87, got ${res.eps[1]}`)
  assert.ok(Math.abs(res.eps[2]! - 6.42) < 0.01, `TPL 2022 EPS erwartet ~6.42, got ${res.eps[2]}`)
  assert.equal(res.eps[3], 5.86)
  assert.equal(res.korrigiert, 3)

  // Auch ohne vorab bekannte aktienSplitFaktoren über NI / bereinigte Aktien
  const auto = bereinigeEpsGegenSplitUndNettogewinn({
    eps: [22.7, 34.83, 19.26, 5.86],
    aktienBereinigt: [69.805, 69.768, 69.541, 69.18],
    nettogewinn: [176.049, 269.98, 446.362, 405.645],
    aktienSplitFaktoren: [1, 1, 1, 1],
  })
  assert.ok(Math.abs(auto.eps[0]! - 2.522) < 0.01, `Auto EPS 2020 erwartet ~2.522, got ${auto.eps[0]}`)
  assert.ok(Math.abs(auto.eps[2]! - 6.42) < 0.01, `Auto EPS 2022 erwartet ~6.42, got ${auto.eps[2]}`)
}

// 3. Segment HTML parser: "(in thousands)" + Multi-subcolumn (LRM | WSO | Cons) + Expenses cutoff
{
  const html = `
    <p>Financial results (in thousands):</p>
    <table>
      <tr><td></td><td colspan="3">2025</td><td colspan="3">2024</td><td colspan="3">2023</td></tr>
      <tr><td></td><td>LRM</td><td>WSO</td><td>Cons</td><td>LRM</td><td>WSO</td><td>Cons</td><td>LRM</td><td>WSO</td><td>Cons</td></tr>
      <tr><td>Revenues:</td></tr>
      <tr><td>Oil and gas royalties</td><td>411,677</td><td>—</td><td>411,677</td><td>373,331</td><td>—</td><td>373,331</td><td>357,394</td><td>—</td><td>357,394</td></tr>
      <tr><td>Water sales</td><td>—</td><td>169,701</td><td>169,701</td><td>—</td><td>150,724</td><td>150,724</td><td>—</td><td>112,203</td><td>112,203</td></tr>
      <tr><td>Produced water royalties</td><td>—</td><td>124,218</td><td>124,218</td><td>—</td><td>104,123</td><td>104,123</td><td>—</td><td>84,260</td><td>84,260</td></tr>
      <tr><td>Easements and other surface-related income</td><td>78,230</td><td>13,545</td><td>91,775</td><td>63,074</td><td>10,183</td><td>73,257</td><td>67,905</td><td>3,027</td><td>70,932</td></tr>
      <tr><td>Land sales</td><td>819</td><td>—</td><td>819</td><td>4,388</td><td>—</td><td>4,388</td><td>6,806</td><td>—</td><td>6,806</td></tr>
      <tr><td>Total revenues</td><td>490,726</td><td>307,464</td><td>798,190</td><td>440,793</td><td>265,030</td><td>705,823</td><td>432,105</td><td>199,490</td><td>631,595</td></tr>
      <tr><td>Expenses:</td></tr>
      <tr><td>Ad valorem and other taxes</td><td>8,218</td><td>45</td><td>8,263</td><td>7,250</td><td>45</td><td>7,295</td><td>7,340</td><td>45</td><td>7,385</td></tr>
    </table>
  `
  assert.equal(erkenneTabellenSkala(html), 0.001)
  const jahre = parseMehrjahresSegmente(html, 'produkt')
  assert.equal(jahre.length, 3, `Erwartet 3 Jahre, got ${jahre.length}`)
  const j25 = jahre.find((j) => j.jahr === 2025)!
  const ease25 = j25.segmente.find((s) => /easements/i.test(s.name))
  assert.ok(ease25 && Math.abs(ease25.umsatzMio! - 91.8) < 0.2, `2025 Easements erwartet 91.8M, got ${ease25?.umsatzMio}`)
  const land25 = j25.segmente.find((s) => /land sales/i.test(s.name))
  assert.ok(land25 && Math.abs(land25.umsatzMio! - 0.8) < 0.2, `2025 Land sales erwartet 0.8M, got ${land25?.umsatzMio}`)
  assert.ok(!j25.segmente.some((s) => /ad valorem/i.test(s.name)), 'Ad valorem darf kein Umsatzsegment sein')
  const sum25 = j25.segmente.reduce((s, x) => s + (x.umsatzMio ?? 0), 0)
  assert.ok(Math.abs(sum25 - 798.2) < 1, `2025 Summe erwartet 798.2M, got ${sum25}`)
}

// 4. iXBRL dimensions: ignore cross-axis cells & non-annual contexts
{
  const html = `<html><head><xbrli:context id="fy25"><xbrli:entity><xbrli:identifier>1</xbrli:identifier></xbrli:entity><xbrli:period><xbrli:startDate>2025-01-01</xbrli:startDate><xbrli:endDate>2025-12-31</xbrli:endDate></xbrli:period></xbrli:context>
<xbrli:context id="fy25_oil"><xbrli:period><xbrli:startDate>2025-01-01</xbrli:startDate><xbrli:endDate>2025-12-31</xbrli:endDate></xbrli:period><xbrli:segment><xbrldi:explicitMember dimension="srt:ProductOrServiceAxis">tpl:OilAndGasRoyaltiesMember</xbrldi:explicitMember></xbrli:segment></xbrli:context>
<xbrli:context id="fy25_ease"><xbrli:period><xbrli:startDate>2025-01-01</xbrli:startDate><xbrli:endDate>2025-12-31</xbrli:endDate></xbrli:period><xbrli:segment><xbrldi:explicitMember dimension="srt:ProductOrServiceAxis">tpl:EasementandSundryMember</xbrldi:explicitMember></xbrli:segment></xbrli:context>
<xbrli:context id="fy25_ease_wso"><xbrli:period><xbrli:startDate>2025-01-01</xbrli:startDate><xbrli:endDate>2025-12-31</xbrli:endDate></xbrli:period><xbrli:segment><xbrldi:explicitMember dimension="srt:ProductOrServiceAxis">tpl:EasementandSundryMember</xbrldi:explicitMember><xbrldi:explicitMember dimension="us-gaap:StatementBusinessSegmentsAxis">tpl:WaterServiceandOperationsSegmentMember</xbrldi:explicitMember></xbrli:segment></xbrli:context>
<xbrli:context id="q3_oil"><xbrli:period><xbrli:startDate>2025-07-01</xbrli:startDate><xbrli:endDate>2025-09-30</xbrli:endDate></xbrli:period><xbrli:segment><xbrldi:explicitMember dimension="srt:ProductOrServiceAxis">tpl:OilAndGasRoyaltiesMember</xbrldi:explicitMember></xbrli:segment></xbrli:context>
</head><body>${' '.repeat(5200)}
<ix:nonFraction contextRef="fy25" name="us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax" scale="3">798,190</ix:nonFraction>
<ix:nonFraction contextRef="fy25_oil" name="us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax" scale="3">411,677</ix:nonFraction>
<ix:nonFraction contextRef="fy25_ease" name="us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax" scale="3">91,775</ix:nonFraction>
<ix:nonFraction contextRef="fy25_ease_wso" name="us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax" scale="3">13,545</ix:nonFraction>
<ix:nonFraction contextRef="q3_oil" name="us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax" scale="3">100,000</ix:nonFraction>
</body></html>`
  const ix = extrahiereUmsatzAusIxbrlDimensionen(html)
  assert.equal(ix.produkt.length, 1)
  const ease = ix.produkt[0]!.segmente.find((s) => /easements/i.test(s.name))
  assert.ok(ease && Math.abs(ease.umsatzMio! - 91.8) < 0.2, `Cross-axis darf nicht überschreiben, erwartet 91.8, got ${ease?.umsatzMio}`)
  const oil = ix.produkt[0]!.segmente.find((s) => /oil/i.test(s.name))
  assert.ok(oil && Math.abs(oil.umsatzMio! - 411.7) < 0.2, `90d darf nicht überschreiben, erwartet 411.7, got ${oil?.umsatzMio}`)
}

// 5. bereinigeHistorieGegenJahresumsatz rejects CapEx table (ratio = 0.15) instead of scaling up
{
  const hist = {
    art: 'produkt' as const,
    jahre: [
      {
        jahr: 2021,
        segmente: [
          { name: 'Land and resource management', umsatzMio: 4.7, anteilPct: 28.6 },
          { name: 'Water services and operations', umsatzMio: 11.7, anteilPct: 71.4 },
        ],
      },
      {
        jahr: 2024,
        segmente: [
          { name: 'Oil and gas royalties', umsatzMio: 373.3, anteilPct: 52.9 },
          { name: 'Water sales', umsatzMio: 332.5, anteilPct: 47.1 },
        ],
      },
      {
        jahr: 2025,
        segmente: [
          { name: 'Oil and gas royalties', umsatzMio: 411.7, anteilPct: 51.6 },
          { name: 'Water sales', umsatzMio: 386.5, anteilPct: 48.4 },
        ],
      },
    ],
    segmentNamen: ['Land and resource management', 'Water services and operations', 'Oil and gas royalties', 'Water sales'],
    anzahlJahre: 3,
    aeltestesJahr: 2021,
    juengstesJahr: 2025,
  }
  const umsatz = new Map([
    [2021, 451],
    [2024, 705.8],
    [2025, 798.2],
  ])
  const clean = bereinigeHistorieGegenJahresumsatz(hist, umsatz, [])
  assert.ok(clean, 'clean sollte 2024/2025 behalten')
  assert.ok(!clean!.jahre.some((j) => j.jahr === 2021), '2021 CapEx-Tabelle (ratio 0.036) muss verworfen werden')
}

// 6. Split-invariant dividend yield via market cap
{
  const perioden: FundamentalPeriode[] = [
    { iso: '2020-12-31', label: '31.12.20' },
    { iso: FUNDAMENTAL_TTM_KEY, label: 'TTM', istLtm: true },
  ]
  const zeilen: FundamentalMetrikZeile[] = [
    { id: 'dividenden_gezahlt', label: 'Div', gruppe: 'cashflow', einheit: 'waehrung_usd_mio', werte: { '2020-12-31': -201.66, [FUNDAMENTAL_TTM_KEY]: -160 } },
    { id: 'aktien', label: 'Shares', gruppe: 'finanzdaten', einheit: 'aktien_mio', werte: { '2020-12-31': 77.56, [FUNDAMENTAL_TTM_KEY]: 68.97 } },
    { id: 'kgv', label: 'KGV', gruppe: 'bewertung_trailing', einheit: 'multiple', werte: { '2020-12-31': 40.74, [FUNDAMENTAL_TTM_KEY]: 32 } },
    { id: 'eps', label: 'EPS', gruppe: 'finanzdaten', einheit: 'waehrung_usd_aktie', werte: { '2020-12-31': 22.7, [FUNDAMENTAL_TTM_KEY]: 8.5 } },
    { id: 'marktkapitalisierung', label: 'MCap', gruppe: 'bilanz', einheit: 'waehrung_usd_mio', werte: { '2020-12-31': 7172.2, [FUNDAMENTAL_TTM_KEY]: 18828.7 } },
  ]
  ergaenzeDividendenHistorieZeilen(perioden, zeilen)
  const yld = zeilen.find((z) => z.id === 'dividendenrendite')!.werte['2020-12-31']!
  assert.ok(Math.abs(yld - 2.8117) < 0.02, `Dividendenrendite 2020 erwartet ~2.81 %, got ${yld}`)
}

// 7. Plausibility engine auto-repair & audit
{
  const perioden: FundamentalPeriode[] = [
    { iso: '2021-12-31', label: '31.12.21' },
    { iso: '2022-12-31', label: '31.12.22' },
    { iso: '2023-12-31', label: '31.12.23' },
    { iso: '2024-12-31', label: '31.12.24' },
    { iso: '2025-12-31', label: '31.12.25' },
    { iso: FUNDAMENTAL_TTM_KEY, label: 'TTM', istLtm: true },
  ]
  const zeilen: FundamentalMetrikZeile[] = [
    { id: 'umsatz', label: 'Umsatz', gruppe: 'finanzdaten', einheit: 'waehrung_usd_mio', werte: { '2021-12-31': 451, '2022-12-31': 667, '2023-12-31': 632, '2024-12-31': 706, '2025-12-31': 798, [FUNDAMENTAL_TTM_KEY]: 900 } },
    { id: 'bruttogewinn', label: 'Brutto', gruppe: 'finanzdaten', einheit: 'waehrung_usd_mio', werte: { '2021-12-31': 438, '2022-12-31': 650, '2023-12-31': 598, '2024-12-31': 660, '2025-12-31': 900, [FUNDAMENTAL_TTM_KEY]: 835 } },
    { id: 'nettogewinn', label: 'NI', gruppe: 'finanzdaten', einheit: 'waehrung_usd_mio', werte: { '2021-12-31': 270, '2022-12-31': 446, '2023-12-31': 406, '2024-12-31': 454, '2025-12-31': 481, [FUNDAMENTAL_TTM_KEY]: 588 } },
    { id: 'aktien', label: 'Shares', gruppe: 'finanzdaten', einheit: 'aktien_mio', werte: { '2021-12-31': 69.8, '2022-12-31': 69.5, '2023-12-31': 69.2, '2024-12-31': 69.1, '2025-12-31': 69.0, [FUNDAMENTAL_TTM_KEY]: 69.0 } },
    { id: 'eps', label: 'EPS', gruppe: 'finanzdaten', einheit: 'waehrung_usd_aktie', werte: { '2021-12-31': 34.83, '2022-12-31': 19.26, '2023-12-31': 5.86, '2024-12-31': 6.57, '2025-12-31': 6.97, [FUNDAMENTAL_TTM_KEY]: 8.52 } },
    { id: 'ocf', label: 'OCF', gruppe: 'cashflow', einheit: 'waehrung_usd_mio', werte: { '2021-12-31': 265, '2022-12-31': 447, '2023-12-31': 418, '2024-12-31': 491, '2025-12-31': 546, [FUNDAMENTAL_TTM_KEY]: 641 } },
    { id: 'capex', label: 'CapEx', gruppe: 'cashflow', einheit: 'waehrung_usd_mio', werte: { '2021-12-31': -16, '2022-12-31': -19, '2023-12-31': -15, '2024-12-31': -29, '2025-12-31': -60, [FUNDAMENTAL_TTM_KEY]: -523 } },
    { id: 'fcf', label: 'FCF', gruppe: 'cashflow', einheit: 'waehrung_usd_mio', werte: { '2021-12-31': 249, '2022-12-31': 428, '2023-12-31': 403, '2024-12-31': 462, '2025-12-31': 486, [FUNDAMENTAL_TTM_KEY]: 118 } },
    { id: 'vorraete', label: 'Vorräte', gruppe: 'bilanz', einheit: 'waehrung_usd_mio', werte: { '2021-12-31': null, '2022-12-31': 110, '2023-12-31': null, '2024-12-31': null, '2025-12-31': null, [FUNDAMENTAL_TTM_KEY]: null } },
    { id: 'gesamtvermoegen', label: 'Assets', gruppe: 'bilanz', einheit: 'waehrung_usd_mio', werte: { '2021-12-31': 764, '2022-12-31': 877, '2023-12-31': 1156, '2024-12-31': 1248, '2025-12-31': 1623, [FUNDAMENTAL_TTM_KEY]: 1988 } },
    { id: 'aktienrueckkauf', label: 'Buybacks', gruppe: 'cashflow', einheit: 'waehrung_usd_mio', werte: { '2021-12-31': -20, '2022-12-31': -88, '2023-12-31': -43, '2024-12-31': -29, '2025-12-31': -8380000, [FUNDAMENTAL_TTM_KEY]: null } },
  ]
  const fixes = bereinigeFundamentaldatenPlausibilitaet(perioden, zeilen)
  assert.ok(fixes.length >= 4, `Erwartet >=4 Befunde, got ${fixes.length}`)
  assert.ok(Math.abs(zeilen.find((z) => z.id === 'eps')!.werte['2021-12-31']! - 3.87) < 0.05)
  assert.equal(zeilen.find((z) => z.id === 'bruttogewinn')!.werte['2025-12-31'], null)
  assert.equal(zeilen.find((z) => z.id === 'vorraete')!.werte['2022-12-31'], null)
  assert.equal(zeilen.find((z) => z.id === 'aktienrueckkauf')!.werte['2025-12-31'], null)
  assert.equal(zeilen.find((z) => z.id === 'capex')!.werte[FUNDAMENTAL_TTM_KEY], null)
  assert.equal(zeilen.find((z) => z.id === 'fcf')!.werte[FUNDAMENTAL_TTM_KEY], null)

  const paket = {
    ok: true,
    ticker: 'TPL',
    slug: 'tpl',
    firmenname: 'Texas Pacific Land',
    perioden,
    zeilen,
    keyMetrics: [
      { id: 'ltm_fcf_rendite', label: 'FCF Yield', wert: '2,5 %', zahl: 2.5, gruppe: 'bewertung_ltm' },
      { id: 'ltm_pfcf', label: 'P/FCF', wert: '40x', zahl: 40, gruppe: 'bewertung_ltm' },
    ],
    branche: null,
    sektor: null,
    website: null,
    beschreibung: null,
    waehrung: 'USD',
    mantra: {} as FundamentaldatenPaket['mantra'],
    mantraMeta: null,
    news: [],
    symbolYahoo: 'TPL',
    geladenAm: new Date().toISOString(),
    quelle: 'sec',
    fehler: null,
    erweitert: null,
  } satisfies FundamentaldatenPaket
  const audit = pruefeFundamentaldatenPlausibilitaet(paket)
  const fehler = audit.filter((b) => b.schwere === 'fehler')
  assert.equal(fehler.length, 0, `Erwartet 0 Fehler nach Auto-Bereinigung, got: ${JSON.stringify(fehler)}`)
}

console.log('sec-edgar-plausibilitaet.test.ts: ALL OK')
