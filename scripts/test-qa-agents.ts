/**
 * Offline-Tests für alle 3 neuen QA-/Verifikations-Agenten (rein deterministisch, 0 €):
 *  - Agent 1: Nachkauf-Radar Widerspruchs-Auditor
 *  - Agent 2: SEC-KPI Event-gesteuerter Anomalie-Prüfer
 *  - Agent 3: Top 5 Buy Zone Pre-Voice-Critic
 */
import assert from 'node:assert/strict'

import {
  dedupliziereWiderspruchBefunde,
  erkenneDeterministischeWidersprueche,
  formatiereWiderspruchAuditFuerPrompt,
} from '@/lib/portfolio-analyse/nachkauf-radar/nachkauf-widerspruch-logik'
import type { NachkaufScanEintrag } from '@/lib/portfolio-analyse/nachkauf-radar/nachkauf-radar-types'
import { erkenneSecKpiAnomalien } from '@/lib/portfolio-analyse/sec-company-kpis-anomalie-logik'
import { baueVerifizierteSecKpiSummary } from '@/lib/portfolio-analyse/sec-company-kpis-summary'
import type { SecCompanyKpisPaket } from '@/lib/portfolio-analyse/sec-company-kpis-types'
import {
  berechneTop5CriticScore,
  pruefeTop5PreVoiceDeterministisch,
} from '@/lib/youtube/top5/top5-critic-logik'
import { DEFAULT_TOP5_PLAN } from '@/remotion/top5/demo-top5-plan'

function run(name: string, fn: () => void) {
  fn()
  console.log(`  PASS  ${name}`)
}

function makeScanEntry(overrides?: Partial<NachkaufScanEintrag>): NachkaufScanEintrag {
  return {
    ticker: 'MSFT',
    isin: 'US5949181045',
    name: 'Microsoft',
    ampel: 'gruen',
    score: 82,
    scoreDetail: {
      mantraScore: 44,
      bewertungsScore: 28,
      sellTriggerPenalty: 0,
      gesamt: 82,
      historischerBewertungsBonus: 6,
      datenSignaleDelta: 2,
      momentumPunkte: 6,
      strukturPunkte: 3,
      drawdownBonus: 2,
      insiderPunkte: 0,
      kauftriggerBonus: 5,
      regimeDelta: 0,
      earningsMalus: 0,
      deepResearchMalus: 0,
      klumpenMalus: 0,
      sektorMalus: 0,
      scoreKalibrierung: 0,
      qualitaetsRang: 88,
      timingRang: 76,
      kombiniertRang: 81.8,
      datenVollstaendigkeitPct: 88,
    },
    bewertung: {
      fcfYieldPct: 4.1,
      forwardPe: 25.0,
      drawdown52wPct: 16.0,
      premiumDiscountPct: -12.0,
    },
    mantraAmpel: 'gruen',
    mantraScorePct: 88,
    sellTriggerOk: true,
    kiBegruendung: 'Starke Qualität.',
    gescannt_am: '2026-12-26T08:00:00Z',
    tiefenAnalyse: {
      ticker: 'MSFT',
      isin: 'US5949181045',
      memo: 'Solid compounder.',
      erstellt_am: '2026-12-25T08:00:00Z',
    },
    depotGewichtPct: 8,
    klumpenrisiko: false,
    kaufTriggerAusgeloest: true,
    kaufTriggerText: 'Buy Zone',
    scoreVerlauf: [],
    insiderKaeufe: [],
    ...overrides,
  }
}

function makeCleanSecPaket(): SecCompanyKpisPaket {
  return {
    ok: true,
    ticker: 'MSFT',
    isin: 'US5949181045',
    cik: 789019,
    firmenname: 'Microsoft',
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
          { name: 'Intelligent Cloud', umsatzMio: 100000, operatingIncomeMio: 44000, margePct: 44, yoyUmsatzPct: 20, yoyOiPct: 24, anteilUmsatzPct: 50 },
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
          { name: 'Intelligent Cloud', umsatzMio: 120000, operatingIncomeMio: 54000, margePct: 45, yoyUmsatzPct: 20, yoyOiPct: 22.7, anteilUmsatzPct: 52 },
        ],
      },
    ],
    segmenteQuartal: [],
    kpis: [
      {
        id: 'azure_growth',
        name: 'Azure Growth',
        beschreibung: 'Growth',
        kategorie: 'wachstum_retention',
        einheit: 'prozent',
        einheitLabel: '%',
        additiv: false,
        segment: 'Intelligent Cloud',
        sektion: 'operativ',
        jahre: [
          { periodenKey: 'FY2026', label: 'GJ 2026', endDate: '2026-06-30', fiskalJahr: 2026, quartal: null, wert: 32, yoyPct: 8, quelleFiling: '10-K 2026', quellZitat: '32%', verifiziert: true },
        ],
        quartale: [],
      },
    ],
    verarbeiteteAccessions: ['a1', 'a2'],
    anzahl10k: 2,
    anzahl10q: 6,
    verifiziertAnteilPct: 95,
    kiModell: 'gemini-3.8-flash',
    ausCache: false,
    geladenAm: '2026-12-26T09:00:00Z',
    cacheVersion: 5,
    status: 'ok',
    hinweis: null,
  }
}

console.log('Running QA Agents unit tests...')

// Agent 1
run('Agent 1 flags SEC margin compression, negative sentiment/DR malus, trim conflict, and low completeness', () => {
  const conflict = makeScanEntry({
    ticker: 'ACME',
    tiefenAnalyse: null,
    scoreDetail: {
      ...makeScanEntry().scoreDetail,
      deepResearchMalus: -8,
      datenVollstaendigkeitPct: 52,
    },
    datenSignale: {
      datenVollstaendigkeitPct: 52,
      earningsSentimentScore: -35,
      secKpiKompakt: {
        standPeriode: 'GJ 2026',
        verifiziertAnteilPct: 90,
        anzahlSegmente: 2,
        anzahlOperativeKpis: 2,
        kernSegmentName: 'Core Cloud',
        kernSegmentMargePct: 28,
        kernSegmentMargeDeltaPp: -4.2,
        mixShiftPositiv: false,
        operativePositivCount: 0,
        operativeNegativCount: 2,
        topSegmente: [],
        topKpis: [],
      },
    } as NachkaufScanEintrag['datenSignale'],
    trimSignal: {
      typ: 'ueberpruefen',
      aktion: 'ueberpruefen',
      dringlichkeit: 'mittel',
      verkaufAnteilPct: null,
      zielDepotGewichtPct: null,
      faktoren: [],
      grund: 'Margen unter Druck',
      prioritaet: 60,
    },
  })

  const befunde = dedupliziereWiderspruchBefunde(
    erkenneDeterministischeWidersprueche({
      kaufKandidaten: [conflict],
      verkaufKandidaten: [],
      beobachtungsKandidaten: [conflict],
    }),
  )
  assert.ok(befunde.some((b) => b.typ === 'sec_margen_kompression' && b.schwere === 'hoch'))
  assert.ok(befunde.some((b) => b.typ === 'sentiment_konflikt' && b.schwere === 'hoch'))
  assert.ok(befunde.some((b) => b.typ === 'deep_research_malus' && b.schwere === 'hoch'))
  assert.ok(befunde.some((b) => b.typ === 'kauf_vs_trim' && b.schwere === 'hoch'))
  assert.ok(befunde.some((b) => b.typ === 'geringe_datenabdeckung' && b.schwere === 'mittel'))
  assert.ok(befunde.some((b) => b.typ === 'deep_research_fehlt' && b.schwere === 'mittel'))

  const promptBlock = formatiereWiderspruchAuditFuerPrompt({
    geprueftAm: '2026-12-26T09:00:00Z',
    modell: 'gemini-3.8-flash',
    befunde,
    anzahlHoch: befunde.filter((b) => b.schwere === 'hoch').length,
    zusammenfassung: 'Kritische Widersprüche erkannt.',
  })
  assert.ok(promptBlock.includes('[HOCH'))
  assert.ok(promptBlock.includes('ACME'))
})

// Agent 2
run('Agent 2 emits 0 triggers for clean SEC KPI package', () => {
  const trigger = erkenneSecKpiAnomalien(makeCleanSecPaket(), {
    verworfenUnverifiziert: 0,
    verworfenYtdBleed: 0,
    verworfenAusreisser: 0,
  })
  assert.equal(trigger.length, 0)
})

run('Agent 2 detects low verification, YTD bleed, outliers, segment rename, and OI loss', () => {
  const p = makeCleanSecPaket()
  p.verifiziertAnteilPct = 78
  p.segmenteJahr[1]!.segmente = [
    { name: 'Cloud & AI Platform', umsatzMio: 120000, operatingIncomeMio: null, margePct: null, yoyUmsatzPct: 20, yoyOiPct: null, anteilUmsatzPct: 100 },
  ]
  const trigger = erkenneSecKpiAnomalien(p, {
    verworfenUnverifiziert: 4,
    verworfenYtdBleed: 2,
    verworfenAusreisser: 3,
  })
  const types = new Set(trigger.map((t) => t.typ))
  assert.ok(types.has('niedrige_verifikation'))
  assert.ok(types.has('ytd_bleed_gehaeuft'))
  assert.ok(types.has('skalierungs_ausreisser'))
  assert.ok(types.has('segment_umbruch'))
  assert.ok(types.has('segment_oi_verlust'))
})

run('Agent 2 ebene_b_sperren diagnosis locks Layer B in baueVerifizierteSecKpiSummary', () => {
  const p = makeCleanSecPaket()
  p.anomaliePruefung = {
    status: 'geprueft',
    geprueftAm: '2026-12-26T09:00:00Z',
    modell: 'gemini-3.8-flash',
    trigger: [{ typ: 'ytd_bleed_gehaeuft', detail: 'YTD Fehler' }],
    diagnose: {
      ursache: 'ytd_tabelle',
      erklaerung: 'MD&A-Tabelle enthielt 9M-Summen statt Quartalen.',
      betroffeneNamen: ['Azure Growth'],
      handlungsHinweis: 'ebene_b_sperren',
      quellBeleg: null,
    },
  }
  const sum = baueVerifizierteSecKpiSummary(p)
  assert.ok(sum)
  assert.equal(sum.ebeneBVertrauenswuerdig, false)
  assert.equal(sum.operativeKpis.length, 0)
  assert.equal(sum.segmente.length, 1)
  assert.ok(sum.ebeneBBlockiertGrund?.includes('Anomalie-Prüfer'))
})

// Agent 3
run('Agent 3 catches #1 spoiler, missing anchorPhrase, and missing company mention', () => {
  const plan = structuredClone(DEFAULT_TOP5_PLAN)
  const stock1 = plan.comparison.stocks.find((s) => s.rank === 1)!
  const hook = plan.chapters.find((c) => c.id === 'ch01_hook')!
  hook.scriptText = `Today we cover five stocks and number one is ${stock1.companyName} (${stock1.ticker}).`
  const ch2 = plan.chapters.find((c) => c.id === 'ch02_stock5')!
  ch2.scriptText = 'This company sells software with durable recurring revenue and solid margins across markets.'
  ch2.beats = [
    { id: 'b1', visualType: 'drawdown_bear_case', anchorPhrase: 'phrase definitely not present in script' },
  ]

  const findings = pruefeTop5PreVoiceDeterministisch(plan)
  assert.ok(findings.some((f) => f.chapterId === 'ch01_hook' && f.severity === 'blocker'))
  assert.ok(findings.some((f) => f.chapterId === 'ch02_stock5' && f.category === 'factual'))
  assert.ok(findings.some((f) => f.chapterId === 'ch02_stock5' && f.category === 'voice_sync'))

  const score = berechneTop5CriticScore(findings)
  assert.equal(score.readyForVoice, false)
  assert.ok(score.overallScore < 100)
})

run('Agent 3 scores clean script readyForVoice with high score', () => {
  const score = berechneTop5CriticScore([])
  assert.equal(score.overallScore, 100)
  assert.equal(score.readyForVoice, true)
})

console.log('\nAll QA Agents unit tests passed!')
