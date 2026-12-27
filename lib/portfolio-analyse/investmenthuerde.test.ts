/**
 * Unit-Tests für Andi's Investmenthürde:
 *   npx tsx lib/portfolio-analyse/investmenthuerde.test.ts
 */
import assert from 'node:assert/strict'
import {
  bewerteInvestmenthuerde,
  mergeInvestmenthuerdeMitKi,
} from '@/lib/portfolio-analyse/investmenthuerde'
import type { InvestmentHuerdeKiAntwort } from '@/lib/portfolio-analyse/investmenthuerde-ki-types'
import {
  FUNDAMENTAL_TTM_KEY,
  type FundamentalKeyMetric,
  type FundamentalMetrikZeile,
  type FundamentalPeriode,
  type FundamentaldatenPaket,
} from '@/lib/portfolio-analyse/fundamentaldaten-types'

function jahresPerioden(anzahl: number, endJahr = 2025): FundamentalPeriode[] {
  const out: FundamentalPeriode[] = []
  for (let i = anzahl - 1; i >= 0; i--) {
    const j = endJahr - i
    out.push({ iso: `${j}-12-31`, label: `FY ${j}` })
  }
  out.push({ iso: FUNDAMENTAL_TTM_KEY, label: 'TTM', istLtm: true })
  return out
}

function zeileAusArray(
  id: string,
  perioden: FundamentalPeriode[],
  werte: number[],
  ttm?: number,
): FundamentalMetrikZeile {
  const map: Record<string, number | null> = {}
  const hist = perioden.filter((p) => !p.istLtm)
  hist.forEach((p, idx) => {
    map[p.iso] = werte[idx] ?? null
  })
  if (ttm != null) map[FUNDAMENTAL_TTM_KEY] = ttm
  return {
    id,
    label: id,
    gruppe: 'finanzdaten',
    einheit: 'waehrung_usd_mio',
    werte: map,
  }
}

function km(id: string, zahl: number, wert?: string): FundamentalKeyMetric {
  return {
    id,
    label: id,
    zahl,
    wert: wert ?? String(zahl),
    gruppe: 'effizienz',
  }
}

function basisPaket(overrides: Partial<FundamentaldatenPaket> = {}): FundamentaldatenPaket {
  const perioden = jahresPerioden(10)
  return {
    ok: true,
    ticker: 'TEST',
    slug: 'test',
    firmenname: 'Test Corp',
    branche: 'Software - Application',
    sektor: 'Technology',
    website: null,
    beschreibung: 'Test Corp entwickelt einfache Cloud-Software für kleine Unternehmen.',
    waehrung: 'USD',
    perioden,
    zeilen: [
      zeileAusArray('umsatz', perioden, [100, 112, 125, 140, 157, 176, 197, 220, 247, 277], 295),
      zeileAusArray('nettogewinn', perioden, [20, 23, 26, 29, 33, 37, 41, 46, 52, 58], 62),
      zeileAusArray('fcf', perioden, [22, 25, 28, 32, 36, 40, 45, 50, 56, 63], 68),
      zeileAusArray('ebitda', perioden, [30, 34, 38, 42, 47, 53, 59, 66, 74, 83], 88),
      zeileAusArray('eigenkapital', perioden, [80, 90, 100, 110, 125, 140, 160, 180, 200, 225], 230),
      zeileAusArray('roi', perioden, [21, 22, 23, 24, 24, 25, 24, 25, 26, 25], 25),
      zeileAusArray('kgv', perioden, [18, 19, 20, 21, 20, 22, 21, 20, 19, 20], 20),
      zeileAusArray('pfcf', perioden, [17, 18, 19, 20, 19, 21, 20, 19, 18, 19], 19),
    ],
    keyMetrics: [
      km('rev_cagr_5y', 12.0),
      km('eps_cagr_5y', 12.5),
      km('fcf_je_aktie_cagr_5y', 12.8),
      km('net_debt_ebitda', -0.8),
      km('net_debt_fcf', 0),
      km('interest_coverage', 40),
      km('ltm_roic', 25),
      km('roic_5y_avg', 24.8),
      km('ltm_brutto', 76),
      km('ltm_pe', 20),
      km('ntm_pe', 18),
      km('ltm_pfcf', 19),
    ],
    mantra: {
      sektorMantraId: null,
      sektorMantraTitel: null,
      sektorMantraIntro: null,
      standard: [],
      sektor: [],
      zusammenfassung: {
        erfuellt: 0,
        nichtErfuellt: 0,
        keineDaten: 0,
        qualitativ: 0,
        bewertbar: 0,
        nichtAnwendbar: 0,
      },
      anker: '',
      frameworkTitel: '',
      frameworkUntertitel: '',
      moatCheck: [],
      moatPlattformZusatz: '',
      sellTriggers: [],
      sellTriggersHinweis: '',
      sellTriggerWatch: [],
      ampel: 'gruen',
      ampelScorePct: 90,
      ampelHinweis: '',
    },
    mantraMeta: {
      beta: 1.0,
      marketCapUsd: 1_200_000_000,
      totalDebtUsd: 50_000_000,
      totalCashUsd: 120_000_000,
      yahooFinanz: null,
    },
    news: [],
    symbolYahoo: 'TEST',
    geladenAm: '2026-12-27T12:00:00Z',
    quelle: 'macrotrends',
    ...overrides,
  }
}

function punkt(m: ReturnType<typeof bewerteInvestmenthuerde>, id: string) {
  const p = m.punkte.find((x) => x.id === id)
  assert.ok(p, `Punkt ${id} fehlt`)
  return p
}

// 1. Günstiger Quality Compounder
{
  const p = basisPaket()
  const m = bewerteInvestmenthuerde(p, 'US0000000001')
  assert.equal(punkt(m, 'profitabilitaet').status, 'erfuellt')
  assert.equal(punkt(m, 'wachstum').status, 'erfuellt')
  assert.equal(punkt(m, 'finanzgesundheit').status, 'erfuellt')
  assert.equal(punkt(m, 'roic').status, 'erfuellt')
  assert.equal(punkt(m, 'bewertung').status, 'erfuellt')
  assert.equal(punkt(m, 'burggraben').status, 'erfuellt')

  // Mit KI-Qualitätsbestätigung auf Punkt 6 → bestanden
  const ki: InvestmentHuerdeKiAntwort = {
    ticker: m.ticker,
    fingerprint: m.datenFingerprint,
    firmenname: m.firmenname,
    geschaeftsmodell30s: 'Verkauft Cloud-Software im Abo für kleine Betriebe.',
    moatQuellen: ['Wechselkosten', 'Preissetzungsmacht'],
    fazit: 'Starkes Modell zu fairem Preis.',
    stand: '2026-12-27T12:05:00Z',
    kiModell: 'test-model',
    punkte: [
      { id: 'profitabilitaet', kommentar: 'Seit 10 Jahren solide.', nichtRelevant: false, nichtRelevantGrund: null, statusVorschlag: null },
      { id: 'wachstum', kommentar: 'Konstant > 12 %.', nichtRelevant: false, nichtRelevantGrund: null, statusVorschlag: null },
      { id: 'finanzgesundheit', kommentar: 'Net Cash.', nichtRelevant: false, nichtRelevantGrund: null, statusVorschlag: null },
      { id: 'roic', kommentar: 'Dauerhaft ~25 %.', nichtRelevant: false, nichtRelevantGrund: null, statusVorschlag: null },
      { id: 'bewertung', kommentar: 'Multiples fair.', nichtRelevant: false, nichtRelevantGrund: null, statusVorschlag: null },
      { id: 'verstaendlichkeit', kommentar: 'Sehr gut verständlich.', nichtRelevant: false, nichtRelevantGrund: null, statusVorschlag: 'erfuellt' },
      { id: 'burggraben', kommentar: 'Hohe Wechselkosten.', nichtRelevant: false, nichtRelevantGrund: null, statusVorschlag: 'erfuellt' },
    ],
  }
  const merged = mergeInvestmenthuerdeMitKi(m, ki)
  assert.equal(merged.gesamtUrteil, 'bestanden')
  assert.equal(punkt(merged, 'verstaendlichkeit').geschaeftsmodell30s, 'Verkauft Cloud-Software im Abo für kleine Betriebe.')
  assert.deepEqual(punkt(merged, 'burggraben').moatQuellen, ['Wechselkosten', 'Preissetzungsmacht'])
}

// 2. Teurer Quality Compounder → Watchlist
{
  const p = basisPaket({
    keyMetrics: [
      km('rev_cagr_5y', 12.0),
      km('eps_cagr_5y', 12.5),
      km('net_debt_ebitda', -0.5),
      km('ltm_roic', 25),
      km('roic_5y_avg', 24),
      km('ltm_brutto', 75),
      km('ltm_pe', 42),
      km('ntm_pe', 36),
      km('ltm_pfcf', 40),
    ],
    mantraMeta: {
      beta: 1.0,
      marketCapUsd: 2_720_000_000,
      totalDebtUsd: 50_000_000,
      totalCashUsd: 120_000_000,
      yahooFinanz: null,
    },
  })
  const m = bewerteInvestmenthuerde(p)
  assert.equal(punkt(m, 'bewertung').status, 'nicht_erfuellt')
  assert.equal(m.gesamtUrteil, 'watchlist')
}

// 3. Versicherer (Float Finance) → Punkte 3 & 4 nicht relevant mit Erklärung
{
  const p = basisPaket({
    sektor: 'Financial Services',
    branche: 'Insurance - Property & Casualty',
    keyMetrics: [
      km('rev_cagr_5y', 8.0),
      km('eps_cagr_5y', 9.0),
      km('ltm_roe', 14.5),
      km('ltm_pe', 15),
      km('ltm_pb', 2.1),
      km('ltm_pfcf', 45),
    ],
  })
  const m = bewerteInvestmenthuerde(p)
  assert.equal(m.modellKlasse, 'float_finance')
  const fg = punkt(m, 'finanzgesundheit')
  const rc = punkt(m, 'roic')
  assert.equal(fg.status, 'nicht_relevant')
  assert.ok(fg.nichtRelevantGrund && fg.nichtRelevantGrund.length > 20)
  assert.equal(rc.status, 'nicht_relevant')
  assert.ok(rc.nichtRelevantGrund && rc.nichtRelevantGrund.length > 20)
  // P/FCF wird bei Versicherern ignoriert → Bewertung über KGV 15× erfüllt
  assert.equal(punkt(m, 'bewertung').status, 'erfuellt')
  assert.equal(m.zusammenfassung.nichtRelevant, 2)
}

// 4. Capital-Return mit negativem Buch-EK → ROIC nicht relevant
{
  const perioden = jahresPerioden(10)
  const p = basisPaket({
    branche: 'Restaurants',
    sektor: 'Consumer Cyclical',
    mantra: {
      ...basisPaket().mantra,
      kapitalProfil: null,
    },
    zeilen: [
      zeileAusArray('umsatz', perioden, [100, 108, 116, 125, 135, 145, 156, 168, 180, 195], 205),
      zeileAusArray('nettogewinn', perioden, [20, 22, 24, 26, 28, 30, 33, 36, 39, 42], 44),
      zeileAusArray('fcf', perioden, [22, 24, 26, 28, 30, 32, 35, 38, 41, 45], 47),
      zeileAusArray('ebitda', perioden, [30, 33, 36, 39, 42, 45, 49, 53, 57, 62], 65),
      zeileAusArray('eigenkapital', perioden, [10, 5, 0, -5, -10, -15, -20, -25, -30, -35], -38),
      zeileAusArray('roi', perioden, [120, 130, 140, 150, 160, 170, 180, 190, 200, 210], 210),
    ],
    keyMetrics: [
      km('rev_cagr_5y', 7.5),
      km('eps_cagr_5y', 9.0),
      km('net_debt_ebitda', 1.4),
      km('fcf_conversion', 105),
      km('ltm_roe', -115),
      km('ltm_roic', 210),
      km('ltm_pe', 22),
      km('ltm_pfcf', 21),
    ],
  })
  const m = bewerteInvestmenthuerde(p)
  const rc = punkt(m, 'roic')
  assert.equal(rc.status, 'nicht_relevant')
  assert.ok(rc.nichtRelevantGrund?.includes('Aktienrückkäufe'))
}

// 5. Verlustfirma mit Vorrats-Red-Flag → nicht_bestanden
{
  const perioden = jahresPerioden(6)
  const p = basisPaket({
    sektor: 'Industrials',
    branche: 'Airlines',
    perioden,
    zeilen: [
      zeileAusArray('umsatz', perioden, [100, 90, 95, 100, 102, 105], 106),
      zeileAusArray('nettogewinn', perioden, [5, -12, -3, 2, -1, 1], 1),
      zeileAusArray('fcf', perioden, [4, -15, -4, 1, -2, 0.5], 0.5),
      zeileAusArray('ebitda', perioden, [15, -5, 4, 10, 8, 9], 9),
      zeileAusArray('vorraete', perioden, [10, 10, 11, 12, 12, 20], 20),
    ],
    keyMetrics: [
      km('rev_cagr_5y', 1.0),
      km('eps_cagr_5y', -8.0),
      km('net_debt_ebitda', 3.8),
      km('ltm_roic', 4.2),
      km('roic_5y_avg', 3.1),
      km('ltm_pe', 14),
    ],
    mantraMeta: {
      beta: 1.4,
      marketCapUsd: 600_000_000,
      totalDebtUsd: 400_000_000,
      totalCashUsd: 30_000_000,
      yahooFinanz: null,
    },
  })
  const m = bewerteInvestmenthuerde(p)
  assert.equal(punkt(m, 'profitabilitaet').status, 'nicht_erfuellt')
  assert.equal(punkt(m, 'finanzgesundheit').status, 'nicht_erfuellt')
  assert.ok(punkt(m, 'finanzgesundheit').kommentar.includes('Vorräte'))
  assert.equal(m.gesamtUrteil, 'nicht_bestanden')
}

// 6. KI-Merge-Guardrail: LLM darf deterministischen Fail (1–5) nicht schönreden
{
  const perioden = jahresPerioden(10)
  const p = basisPaket({
    perioden,
    zeilen: [
      ...basisPaket().zeilen.filter((z) => z.id !== 'roi'),
      zeileAusArray('roi', perioden, [5, 6, 5, 4, 6, 5, 5, 6, 5, 5], 5),
    ],
    keyMetrics: [
      km('rev_cagr_5y', 2.0),
      km('eps_cagr_5y', 1.0),
      km('net_debt_ebitda', 4.2),
      km('ltm_roic', 5.0),
      km('roic_5y_avg', 5.5),
      km('ltm_pe', 38),
      km('ltm_pfcf', 35),
    ],
  })
  const m = bewerteInvestmenthuerde(p)
  assert.equal(punkt(m, 'wachstum').status, 'nicht_erfuellt')
  const kiFake: InvestmentHuerdeKiAntwort = {
    ticker: m.ticker,
    fingerprint: m.datenFingerprint,
    firmenname: m.firmenname,
    geschaeftsmodell30s: 'Einfaches Modell.',
    moatQuellen: [],
    fazit: 'Eigentlich super!',
    stand: '2026-12-27T12:05:00Z',
    kiModell: 'test-model',
    punkte: [
      { id: 'wachstum', kommentar: 'Wächst angeblich toll.', nichtRelevant: false, nichtRelevantGrund: null, statusVorschlag: 'erfuellt' },
      { id: 'roic', kommentar: 'Kommentar aktualisiert.', nichtRelevant: false, nichtRelevantGrund: null, statusVorschlag: 'erfuellt' },
    ],
  }
  const merged = mergeInvestmenthuerdeMitKi(m, kiFake)
  assert.equal(punkt(merged, 'wachstum').status, 'nicht_erfuellt')
  assert.equal(punkt(merged, 'roic').status, 'nicht_erfuellt')
  assert.equal(punkt(merged, 'wachstum').kommentar, 'Wächst angeblich toll.')
}

// 7. Quality Compounder mit historisch höherem KGV (> 30×), aktuell unter eigenem 5J-/10J-Ø → erfüllt
{
  const perioden = jahresPerioden(10)
  const p = basisPaket({
    perioden,
    zeilen: [
      ...basisPaket().zeilen.filter((z) => z.id !== 'kgv' && z.id !== 'pfcf' && z.id !== 'fcf'),
      zeileAusArray('fcf', perioden, [30, 35, 41, 47, 55, 63, 72, 83, 95, 110], 120),
      zeileAusArray('kgv', perioden, [33, 34, 35, 34, 34, 35, 36, 37, 36, 36], 32),
      zeileAusArray('pfcf', perioden, [32, 33, 34, 33, 34, 34, 35, 35, 34, 34], 31),
    ],
    keyMetrics: [
      km('rev_cagr_5y', 14.0),
      km('eps_cagr_5y', 15.0),
      km('fcf_je_aktie_cagr_5y', 16.0),
      km('net_debt_ebitda', -0.8),
      km('net_debt_fcf', 0),
      km('ltm_roic', 28),
      km('roic_5y_avg', 27),
      km('ltm_brutto', 78),
      km('ltm_pe', 32),
      km('ntm_pe', 28),
      km('ltm_pfcf', 31),
    ],
    mantraMeta: {
      beta: 1.0,
      marketCapUsd: 3_720_000_000,
      totalDebtUsd: 50_000_000,
      totalCashUsd: 120_000_000,
      yahooFinanz: null,
    },
  })
  const m = bewerteInvestmenthuerde(p)
  const bew = punkt(m, 'bewertung')
  assert.equal(bew.status, 'erfuellt')
  assert.ok(bew.kennzahlen.some((c) => c.label === 'KGV 5J-Ø'))
  assert.ok(bew.kennzahlen.some((c) => c.label === 'KGV 10J-Ø'))
  assert.ok(bew.kennzahlen.some((c) => c.label === 'P/FCF 5J-Ø'))
  assert.ok(bew.kennzahlen.some((c) => c.label === 'P/FCF 10J-Ø'))
  assert.ok(m.datenFingerprint.startsWith('v3|'))
}

// 8. Niedrig-KGV-Titel (< 30×), aber deutlich über eigenem 5J-/10J-Ø → nicht_erfuellt / Watchlist
{
  const perioden = jahresPerioden(10)
  const p = basisPaket({
    perioden,
    zeilen: [
      ...basisPaket().zeilen.filter((z) => z.id !== 'kgv' && z.id !== 'pfcf'),
      zeileAusArray('kgv', perioden, [12, 12, 13, 12, 13, 14, 14, 15, 14, 13], 24),
      zeileAusArray('pfcf', perioden, [14, 15, 16, 15, 16, 17, 16, 17, 16, 16], 17),
    ],
    keyMetrics: [
      km('rev_cagr_5y', 12.0),
      km('eps_cagr_5y', 12.5),
      km('fcf_je_aktie_cagr_5y', 12.8),
      km('net_debt_ebitda', -0.5),
      km('ltm_roic', 25),
      km('roic_5y_avg', 24),
      km('ltm_brutto', 75),
      km('ltm_pe', 24),
      km('ntm_pe', 22),
      km('ltm_pfcf', 17),
    ],
  })
  const m = bewerteInvestmenthuerde(p)
  const bew = punkt(m, 'bewertung')
  assert.equal(bew.status, 'nicht_erfuellt')
  assert.equal(m.gesamtUrteil, 'watchlist')
}

// 9. KGV im Rahmen, aber P/FCF (< 30×) deutlich über eigenem 5J-/10J-Ø → nicht_erfuellt / Watchlist
{
  const perioden = jahresPerioden(10)
  const p = basisPaket({
    perioden,
    zeilen: [
      ...basisPaket().zeilen.filter((z) => z.id !== 'kgv' && z.id !== 'pfcf'),
      zeileAusArray('kgv', perioden, [20, 21, 20, 21, 20, 20, 21, 20, 21, 20], 19),
      zeileAusArray('pfcf', perioden, [14, 15, 15, 16, 15, 16, 16, 17, 16, 15], 24),
    ],
    keyMetrics: [
      km('rev_cagr_5y', 12.0),
      km('eps_cagr_5y', 12.5),
      km('fcf_je_aktie_cagr_5y', 12.8),
      km('net_debt_ebitda', -0.5),
      km('ltm_roic', 25),
      km('roic_5y_avg', 24),
      km('ltm_brutto', 75),
      km('ltm_pe', 19),
      km('ntm_pe', 18),
      km('ltm_pfcf', 24),
    ],
  })
  const m = bewerteInvestmenthuerde(p)
  const bew = punkt(m, 'bewertung')
  assert.equal(bew.status, 'nicht_erfuellt')
  assert.ok(bew.kommentar.includes('P/FCF'))
  assert.equal(m.gesamtUrteil, 'watchlist')
}

console.log('✓ investmenthuerde.test.ts: Alle 9 Tests bestanden.')
