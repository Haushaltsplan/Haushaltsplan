/**
 * Offline-Tests für die Null-Halluzinations-Integration von US-SEC Unternehmens-KPIs
 * in Nachkauf-Radar, alle 4 YouTube-Videoformate sowie das Gemini-4-Carbon Modell-Routing.
 */
import assert from 'node:assert/strict'

import {
  geminiProPaidModelKandidaten,
  portfolioBeraterGeminiModelKandidaten,
} from '@/lib/ki-coach-backend'
import type { FundamentaldatenPaket } from '@/lib/portfolio-analyse/fundamentaldaten-types'
import { berechneStrukturMitAufschluesselung } from '@/lib/portfolio-analyse/nachkauf-radar/nachkauf-struktur-aufschluesselung'
import type { NachkaufZusatzSignale } from '@/lib/portfolio-analyse/nachkauf-radar/nachkauf-zusatz-signale-server'
import {
  baueSecKpiNachkaufKompakt,
  baueSecKpiYoutubeBlock,
  baueVerifizierteSecKpiSummary,
  formatSecKpiPromptBlockEn,
} from '@/lib/portfolio-analyse/sec-company-kpis-summary'
import type { SecCompanyKpisPaket } from '@/lib/portfolio-analyse/sec-company-kpis-types'
import { baueFaktenblatt } from '@/lib/youtube/longform/longform-fakten'

function run(name: string, fn: () => void) {
  fn()
  console.log(`  PASS  ${name}`)
}

function makeSampleSecPaket(overrides?: Partial<SecCompanyKpisPaket>): SecCompanyKpisPaket {
  return {
    ok: true,
    ticker: 'MSFT',
    isin: 'US5949181045',
    cik: 789019,
    firmenname: 'Microsoft Corporation',
    waehrung: 'USD',
    geschaeftsjahrEndeMonat: 6,
    segmenteJahr: [
      {
        periodenKey: 'FY2025',
        label: 'GJ 2025',
        endDate: '2025-06-30',
        fiskalJahr: 2025,
        quartal: null,
        quelleFiling: '10-K 2025',
        segmente: [
          { name: 'Intelligent Cloud', umsatzMio: 100000, operatingIncomeMio: 44000, margePct: 44.0, yoyUmsatzPct: 21.0, yoyOiPct: 26.0, anteilUmsatzPct: 40.0 },
          { name: 'Productivity', umsatzMio: 90000, operatingIncomeMio: 47700, margePct: 53.0, yoyUmsatzPct: 12.0, yoyOiPct: 14.0, anteilUmsatzPct: 36.0 },
          { name: 'More Personal Computing', umsatzMio: 60000, operatingIncomeMio: 15000, margePct: 25.0, yoyUmsatzPct: 4.0, yoyOiPct: 5.0, anteilUmsatzPct: 24.0 },
        ],
      },
      {
        periodenKey: 'FY2026',
        label: 'GJ 2026',
        endDate: '2026-06-30',
        fiskalJahr: 2026,
        quartal: null,
        quelleFiling: '10-K 2026',
        segmente: [
          { name: 'Intelligent Cloud', umsatzMio: 125000, operatingIncomeMio: 58750, margePct: 47.0, yoyUmsatzPct: 25.0, yoyOiPct: 33.5, anteilUmsatzPct: 44.0 },
          { name: 'Productivity', umsatzMio: 99000, operatingIncomeMio: 53460, margePct: 54.0, yoyUmsatzPct: 10.0, yoyOiPct: 12.1, anteilUmsatzPct: 35.0 },
          { name: 'More Personal Computing', umsatzMio: 60000, operatingIncomeMio: 14400, margePct: 24.0, yoyUmsatzPct: 0.0, yoyOiPct: -4.0, anteilUmsatzPct: 21.0 },
        ],
      },
    ],
    segmenteQuartal: [],
    kpis: [
      {
        id: 'azure_growth',
        name: 'Azure Revenue Growth',
        beschreibung: 'Constant-currency Azure growth',
        kategorie: 'wachstum_retention',
        einheit: 'prozent',
        einheitLabel: '%',
        additiv: false,
        segment: 'Intelligent Cloud',
        sektion: 'operativ',
        jahre: [
          { periodenKey: 'FY2026', label: 'GJ 2026', endDate: '2026-06-30', fiskalJahr: 2026, quartal: null, wert: 34.0, yoyPct: 12.0, yoyDeltaPp: 3.0, quelleFiling: '10-K 2026', quellZitat: 'Azure revenue grew 34%', verifiziert: true },
        ],
        quartale: [],
        cagr3jPct: 29.5,
      },
      {
        id: 'commercial_rpo',
        name: 'Commercial RPO',
        beschreibung: 'Remaining performance obligation',
        kategorie: 'volumen_aktivitaet',
        einheit: 'usd_mrd',
        einheitLabel: 'Mrd. USD',
        additiv: false,
        segment: null,
        sektion: 'operativ',
        jahre: [
          { periodenKey: 'FY2026', label: 'GJ 2026', endDate: '2026-06-30', fiskalJahr: 2026, quartal: null, wert: 315, yoyPct: 22.0, quelleFiling: '10-K 2026', quellZitat: 'Commercial RPO was $315 billion', verifiziert: true },
        ],
        quartale: [],
        cagr3jPct: 19.2,
      },
      {
        id: 'hallucinated_kpi',
        name: 'Unverified Metric',
        beschreibung: 'Should be rejected',
        kategorie: 'kunden_netzwerk',
        einheit: 'anzahl',
        einheitLabel: 'Mio. Nutzer',
        additiv: false,
        segment: null,
        sektion: 'operativ',
        jahre: [
          { periodenKey: 'FY2026', label: 'GJ 2026', endDate: '2026-06-30', fiskalJahr: 2026, quartal: null, wert: 999, yoyPct: 50.0, quelleFiling: '10-K 2026', quellZitat: null, verifiziert: false },
        ],
        quartale: [],
      },
      {
        id: 'gross_margin_corp',
        name: 'Gross Margin',
        beschreibung: 'Corporate gross margin',
        kategorie: 'konzern_marge',
        einheit: 'prozent',
        einheitLabel: '%',
        additiv: false,
        segment: null,
        sektion: 'konzern_marge',
        jahre: [
          { periodenKey: 'FY2025', label: 'GJ 2025', endDate: '2025-06-30', fiskalJahr: 2025, quartal: null, wert: 69.0, yoyPct: null, quelleFiling: '10-K 2025', quellZitat: null, verifiziert: true },
          { periodenKey: 'FY2026', label: 'GJ 2026', endDate: '2026-06-30', fiskalJahr: 2026, quartal: null, wert: 70.1, yoyPct: null, yoyDeltaPp: 1.1, quelleFiling: '10-K 2026', quellZitat: null, verifiziert: true },
        ],
        quartale: [],
      },
    ],
    verarbeiteteAccessions: ['acc-1', 'acc-2'],
    anzahl10k: 2,
    anzahl10q: 6,
    verifiziertAnteilPct: 92,
    kiModell: 'gemini-3.8-flash',
    ausCache: true,
    geladenAm: '2026-12-25T10:00:00Z',
    cacheVersion: 5,
    status: 'ok',
    hinweis: null,
    ...overrides,
  }
}

console.log('Running SEC KPI integration tests...')

run('unverified Layer-B points (verifiziert: false) are 100% rejected', () => {
  const sum = baueVerifizierteSecKpiSummary(makeSampleSecPaket())
  assert.ok(sum)
  assert.equal(sum.operativeKpis.length, 2)
  assert.ok(!sum.operativeKpis.some((k) => k.id === 'hallucinated_kpi'))
  assert.equal(sum.kernSegmentName, 'Intelligent Cloud')
  assert.equal(sum.kernSegmentMargeDeltaPp, 3.0)
  assert.equal(sum.mixShiftPositiv, true)
})

run('verifiziertAnteilPct < 75 locks Layer B completely while preserving Layer-A XBRL segments', () => {
  const sum = baueVerifizierteSecKpiSummary(makeSampleSecPaket({ verifiziertAnteilPct: 68 }))
  assert.ok(sum)
  assert.equal(sum.ebeneBVertrauenswuerdig, false)
  assert.ok(sum.ebeneBBlockiertGrund)
  assert.equal(sum.operativeKpis.length, 0)
  assert.equal(sum.segmente.length, 3)
  assert.equal(sum.konzernMargen.length, 1)
})

run('implausible margins, restatement jumps, stale series, and extreme YoY outliers are rejected', () => {
  const base = makeSampleSecPaket()
  base.segmenteJahr[1]!.segmente.push({
    name: 'Glitch Segment',
    umsatzMio: 5000,
    operatingIncomeMio: 4950,
    margePct: 99.0, // > 95% -> invalid
    yoyUmsatzPct: 900.0, // > 400% -> invalid
    yoyOiPct: null,
    anteilUmsatzPct: 2.0,
  })
  base.segmenteJahr[0]!.segmente.push({
    name: 'More Personal Computing',
    umsatzMio: 50000,
    operatingIncomeMio: 35000,
    margePct: 70.0, // jump 70 -> 24 = -46 pp -> rejected (> 40 pp)
    yoyUmsatzPct: 0,
    yoyOiPct: 0,
    anteilUmsatzPct: 20,
  })
  base.segmenteJahr[0]!.segmente = base.segmenteJahr[0]!.segmente.filter(
    (s, idx, arr) => arr.findIndex((x) => x.name === s.name) === idx,
  )
  // Replace MPC in prev year with 70% margin directly
  base.segmenteJahr[0]!.segmente[2]!.margePct = 70.0
  base.kpis.push({
    id: 'stale_kpi',
    name: 'Stale KPI',
    beschreibung: 'Too old',
    kategorie: 'volumen_aktivitaet',
    einheit: 'anzahl',
    einheitLabel: 'Mio.',
    additiv: false,
    segment: null,
    sektion: 'operativ',
    jahre: [{ periodenKey: 'FY2022', label: 'GJ 2022', endDate: '2022-06-30', fiskalJahr: 2022, quartal: null, wert: 50, yoyPct: 800, quelleFiling: '10-K 2022', quellZitat: '50', verifiziert: true }],
    quartale: [],
  })
  base.kpis[0]!.jahre[0]!.yoyPct = 750 // > 500% -> nullified

  const sum = baueVerifizierteSecKpiSummary(base)
  assert.ok(sum)
  const glitch = sum.segmente.find((s) => s.name === 'Glitch Segment')
  assert.ok(glitch)
  assert.equal(glitch.margePct, null)
  assert.equal(glitch.yoyUmsatzPct, null)
  const mpc = sum.segmente.find((s) => s.name === 'More Personal Computing')
  assert.ok(mpc)
  assert.equal(mpc.margeYoYDeltaPp, null)
  assert.ok(!sum.operativeKpis.some((k) => k.id === 'stale_kpi'))
  assert.equal(sum.operativeKpis[0]?.yoyPct, null)
})

run('berechneStrukturMitAufschluesselung awards +1/-2 for segment margin and +1/-1 for operational KPIs', () => {
  const kompaktPos = baueSecKpiNachkaufKompakt(baueVerifizierteSecKpiSummary(makeSampleSecPaket()))
  assert.ok(kompaktPos)
  const baseZusatz = { datenVollstaendigkeitPct: 90 } as NachkaufZusatzSignale
  const posRes = berechneStrukturMitAufschluesselung({ ...baseZusatz, secKpiKompakt: kompaktPos })
  const segRowPos = posRes.zeilen.find((z) => z.id === 'sec_seg_marge')
  const kpiRowPos = posRes.zeilen.find((z) => z.id === 'sec_kpi_dynamik')
  assert.equal(segRowPos?.delta, 1)
  assert.equal(kpiRowPos?.delta, 1)

  const negRes = berechneStrukturMitAufschluesselung({
    ...baseZusatz,
    secKpiKompakt: {
      ...kompaktPos,
      kernSegmentMargeDeltaPp: -4.2,
      operativePositivCount: 0,
      operativeNegativCount: 2,
    },
  })
  assert.equal(negRes.zeilen.find((z) => z.id === 'sec_seg_marge')?.delta, -2)
  assert.equal(negRes.zeilen.find((z) => z.id === 'sec_kpi_dynamik')?.delta, -1)
})

run('baueFaktenblatt registers verified kpi.seg.* and kpi.op.* facts in 100% English', () => {
  const fakePaket = {
    ok: true,
    ticker: 'MSFT',
    symbolYahoo: 'MSFT',
    firmenname: 'Microsoft Corporation',
    sektor: 'Technology',
    branche: 'Software',
    website: 'https://microsoft.com',
    beschreibung: 'Global software and cloud company.',
    waehrung: 'USD',
    perioden: [],
    zeilen: [],
    keyMetrics: [],
    mantra: { ampel: 'gruen', ampelScorePct: 86, zusammenfassung: { erfuellt: 5, gesamt: 5 }, gruppen: [], sellTriggerWatch: [] },
    mantraMeta: null,
    news: [],
    geladenAm: '2026-12-26T00:00:00Z',
    quelle: 'sec',
  } as unknown as FundamentaldatenPaket

  const fb = baueFaktenblatt({
    paket: fakePaket,
    isin: 'US5949181045',
    exportDatum: '2026-12-26T00:00:00Z',
    chart: null,
    moatKi: null,
    logoUrl: null,
    imDepot: true,
    secKpis: makeSampleSecPaket(),
  })
  assert.ok(fb.fakten.some((f) => f.id === 'kpi.seg.0.margin'))
  assert.ok(fb.fakten.some((f) => f.id === 'kpi.op.azure_growth'))
  assert.ok(!fb.fakten.some((f) => f.id === 'kpi.op.hallucinated_kpi'))

  const ytBlock = baueSecKpiYoutubeBlock(baueVerifizierteSecKpiSummary(makeSampleSecPaket()))
  const promptEn = formatSecKpiPromptBlockEn(ytBlock)
  assert.ok(promptEn)
  assert.ok(!/\bGJ\b|Mrd\.|Mio\.|[äöüÄÖÜß]/.test(promptEn), `German leak in English prompt: ${promptEn}`)
})

run('geminiProPaidModelKandidaten defaults to gemini-4-carbon while Portfolio-Berater stays Free-tier Flash', () => {
  const prevDr = process.env.NACHKAUF_DEEP_RESEARCH_GEMINI_MODEL
  const prevKe = process.env.NACHKAUF_KAUFEMPFEHLUNG_GEMINI_MODEL
  const prevFb = process.env.NACHKAUF_DEEP_RESEARCH_GEMINI_MODEL_FALLBACKS
  delete process.env.NACHKAUF_DEEP_RESEARCH_GEMINI_MODEL
  delete process.env.NACHKAUF_KAUFEMPFEHLUNG_GEMINI_MODEL
  delete process.env.NACHKAUF_DEEP_RESEARCH_GEMINI_MODEL_FALLBACKS
  try {
    const pro = geminiProPaidModelKandidaten()
    assert.equal(pro[0], 'gemini-4-carbon')
    assert.ok(pro.includes('gemini-4-neon'))
    assert.ok(pro.includes('gemini-4-argon'))
    assert.ok(pro.includes('gemini-3.1-pro-preview'))

    const berater = portfolioBeraterGeminiModelKandidaten()
    assert.ok(!berater.includes('gemini-4-carbon'), 'Portfolio-Berater darf niemals auf Billing-Carbon liegen')
    assert.ok(!berater.includes('gemini-4-neon'), 'Portfolio-Berater darf niemals auf Billing-Neon liegen')
  } finally {
    if (prevDr !== undefined) process.env.NACHKAUF_DEEP_RESEARCH_GEMINI_MODEL = prevDr
    if (prevKe !== undefined) process.env.NACHKAUF_KAUFEMPFEHLUNG_GEMINI_MODEL = prevKe
    if (prevFb !== undefined) process.env.NACHKAUF_DEEP_RESEARCH_GEMINI_MODEL_FALLBACKS = prevFb
  }
})

console.log('\nAll SEC KPI integration tests passed!')
