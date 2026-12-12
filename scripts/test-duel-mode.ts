#!/usr/bin/env tsx
/**
 * Automatisierte Unit-Tests für den „Head-to-Head Stock Duels“-Videomodus (13–15 Min. / 1.950–2.150 Wörter).
 * Aufruf: npm run test:duel
 */
import assert from 'node:assert/strict'
import {
  alignDualBacktestSeries,
  baueLeerenDuelPlan,
  berechneDuelYoutubeChapters,
  computeDuel100Scorecard,
  computeDuelImplied5yCagr,
  computeMedian,
  computeReturnAttribution,
  computeValuationVsMedian,
  recalculateAndGroundDuel,
  verifyDuelEvidenceQuote,
} from '@/lib/youtube/duel/duel-math'
import { computeDuelRemotionYoutubeChapters, formatDuelYoutubeMetaTxt } from '@/lib/youtube/duel/duel-packaging'
import { formatiereDuelFuerElevenLabs, pruefeDuelTtsSanity } from '@/lib/youtube/duel/duel-tts'
import { DUEL_WORT_BUDGET } from '@/lib/youtube/duel/duel-types'
import { pruefeDuelAntiMonotonie, pruefeDuelVideoPlan, zaehleDuelWoerter } from '@/lib/youtube/duel/duel-validator'
import {
  pruefeYppAntiSchablonen,
  waehleEinstiegsPerspektive,
  waehleVariiertenDuelDisclaimerHinweis,
} from '@/lib/youtube/longform/longform-storytelling-regeln'
import { istMoatShortDateiname } from '@/lib/youtube/moat-short-render-server'
import { DEFAULT_DUEL_PLAN, DEMO_CORPUS_A, DEMO_CORPUS_B } from '@/remotion/duel/demo-duel-plan'
import { computeDuelTimeline } from '@/remotion/duel/duel-timeline'

let passed = 0
function test(name: string, fn: () => void) {
  fn()
  passed += 1
  process.stdout.write(`  [PASS] ${name}\n`)
}

process.stdout.write('Starte Stock-Duel Unit-Tests...\n')

test('Synchronisierter 10Y-Dual-Backtest & Return Attribution (Earnings Growth vs Multiple Expansion)', () => {
  const aligned = alignDualBacktestSeries({
    pointsA: [
      { d: '2016-01-01', aktie: 100, kursOhneDiv: 100, spy: 200 },
      { d: '2021-01-01', aktie: 400, kursOhneDiv: 370, spy: 320 },
      { d: '2022-06-01', aktie: 260, kursOhneDiv: 240, spy: 260 },
      { d: '2026-01-01', aktie: 900, kursOhneDiv: 800, spy: 600 },
    ],
    pointsB: [
      { d: '2016-01-01', aktie: 50, kursOhneDiv: 50, spy: 200 },
      { d: '2021-01-01', aktie: 180, kursOhneDiv: 180, spy: 320 },
      { d: '2022-06-01', aktie: 110, kursOhneDiv: 110, spy: 260 },
      { d: '2026-01-01', aktie: 350, kursOhneDiv: 350, spy: 600 },
    ],
  })
  assert.equal(aligned.points[0]!.stockAUsd, 10_000)
  assert.equal(aligned.points[0]!.stockBUsd, 10_000)
  assert.equal(aligned.summaryA.endUsd, 90_000)
  assert.equal(aligned.summaryB.endUsd, 70_000)
  assert.equal(aligned.spyEndUsd, 30_000)
  assert.ok(aligned.summaryA.maxDrawdown && aligned.summaryA.maxDrawdown.pct < -30)

  const attr = computeReturnAttribution({
    totalCagrPct: 25.8,
    priceOnlyCagrPct: 24.4,
    earningsCagr10yPct: 18.2,
  })
  assert.equal(attr.dividendContributionPp, 1.4)
  assert.equal(attr.earningsCagr10yPct, 18.2)
  assert.equal(attr.multipleExpansionPp, 6.2)
})

test('10Y-Median, Valuation-Abweichung & deterministische Implied 5Y CAGR-Spanne', () => {
  assert.equal(computeMedian([10, 20, 30, 40]), 25)
  const band = computeValuationVsMedian({
    id: 'forward_pe',
    label: 'Forward P/E',
    current: 20.0,
    series: [
      { year: 2018, value: 22 },
      { year: 2019, value: 24 },
      { year: 2020, value: 26 },
      { year: 2021, value: 28 },
      { year: 2022, value: 25 },
    ],
  })
  assert.equal(band.tenYearMedian, 25)
  assert.equal(band.deltaVsMedianPct, -20)
  assert.equal(band.isDiscounted, true)

  const imp = computeDuelImplied5yCagr({
    currentMultiple: 20.8,
    tenYearMedian: 23.6,
    multipleBasisLabel: 'Forward P/E',
    consensusGrowthCagrPct: 14.2,
    growthSource: '2Y Consensus CAGR',
    divYieldPct: 0.4,
  })
  assert.ok(imp)
  assert.ok(imp.bullCagrPct > imp.baseCagrPct)
  assert.ok(imp.baseCagrPct > 8)
})

test('100-Punkte-Scorecard (5 Kategorien à 20 Pkt.), Sieger-Delta & Renormierung', () => {
  const scA = computeDuel100Scorecard(DEFAULT_DUEL_PLAN.comparison.companyA)
  const scB = computeDuel100Scorecard(DEFAULT_DUEL_PLAN.comparison.companyB)
  assert.equal(scA.categories.length, 5)
  assert.equal(scB.categories.length, 5)
  assert.ok(scA.total >= 10 && scA.total <= 100)
  assert.ok(scB.total >= 10 && scB.total <= 100)
  assert.equal(scA.total, scA.categories.reduce((s, c) => s + c.score, 0))
  assert.equal(scB.total, scB.categories.reduce((s, c) => s + c.score, 0))

  // Renormierung bei fehlenden Feldern
  const sparse = structuredClone(DEFAULT_DUEL_PLAN.comparison.companyA)
  sparse.growthProfitability.sbcPctOfRev = null
  sparse.capitalBalance.netDebtToEbitda = null
  const scSparse = computeDuel100Scorecard(sparse)
  assert.ok(scSparse.total >= 10 && scSparse.total <= 100)
})

test('Strict Grounding verifiziert wörtliche Zitate und erkennt Halluzinationen', () => {
  assert.equal(
    verifyDuelEvidenceQuote(
      'Commercial remaining performance obligations increased to $298 billion with multi-year enterprise commitments.',
      DEMO_CORPUS_A,
    ),
    'verified',
  )
  assert.equal(
    verifyDuelEvidenceQuote(
      'Google Cloud expanded 31% year-over-year and reached 17.1% operating margin.',
      DEMO_CORPUS_B,
    ),
    'verified',
  )
  assert.equal(
    verifyDuelEvidenceQuote('Completely fabricated quote not present in filing', DEMO_CORPUS_A),
    'unverified',
  )

  const recalc = recalculateAndGroundDuel(DEFAULT_DUEL_PLAN.comparison, DEMO_CORPUS_A, DEMO_CORPUS_B)
  assert.equal(recalc.companyA.businessModel.filingInsight.groundingStatus, 'verified')
  assert.equal(recalc.companyB.businessModel.filingInsight.groundingStatus, 'verified')
  assert.equal(recalc.companyA.moat.groundingStatus, 'verified')
  assert.equal(recalc.companyB.moat.groundingStatus, 'verified')
  assert.ok(recalc.facts['a.scorecard.total'])
  assert.ok(recalc.facts['b.implied_5y_base'])
})

test('TTS Sanitizer für Stock Duels formatiert Q1-Q4, YoY, bps, ROIC, 84/100, % und Multiples sauber', () => {
  const raw = 'In Q4 2025, MSFT held 44.6% operating margin and +18.6 pp spread while GOOGL scored 81/100 at 20.8x with +310 bps YoY Cloud growth and $88.2B CapEx.'
  const tts = formatiereDuelFuerElevenLabs(raw)
  assert.ok(tts.includes('fourth quarter 2025'), tts)
  assert.ok(tts.includes('44 point 6 percent'), tts)
  assert.ok(tts.includes('81 out of 100'), tts)
  assert.ok(tts.includes('20.8 times'), tts)
  assert.ok(tts.includes('plus 310 basis points year-over-year'), tts)
  assert.ok(tts.includes('88.2 billion dollars capital expenditures'), tts)
  assert.equal(pruefeDuelTtsSanity(tts).length, 0, JSON.stringify(pruefeDuelTtsSanity(tts)))

  const badTts = 'In Q4 margin grew 12% YoY +50 bps and scored 81/100.'
  const issues = pruefeDuelTtsSanity(badTts)
  assert.ok(issues.some((x) => x.token === 'Q4'))
  assert.ok(issues.some((x) => x.token === 'YoY'))
  assert.ok(issues.some((x) => x.token === 'bps'))
  assert.ok(issues.some((x) => x.token === '81/100'))
})

test('DEFAULT_DUEL_PLAN besteht Validator strikt im 1.950–2.150 Wörter-Budget (13–15 Min.)', () => {
  const rep = pruefeDuelVideoPlan(DEFAULT_DUEL_PLAN)
  assert.equal(rep.ok, true, JSON.stringify(rep.errors))
  assert.equal(rep.warnings.length, 0, JSON.stringify(rep.warnings))
  assert.equal(DEFAULT_DUEL_PLAN.chapters.length, 7)
  assert.ok(
    rep.totalWords >= DUEL_WORT_BUDGET.gesamtMin && rep.totalWords <= DUEL_WORT_BUDGET.gesamtMax,
    `Wortzahl ${rep.totalWords} außerhalb ${DUEL_WORT_BUDGET.gesamtMin}–${DUEL_WORT_BUDGET.gesamtMax}`,
  )
  const sumChapters = DEFAULT_DUEL_PLAN.chapters.reduce((s, c) => s + zaehleDuelWoerter(c.scriptText), 0)
  assert.equal(sumChapters, rep.totalWords)
})

test('Duel-Validator blockt verbotene Like/Subscribe-Phrasen, Deutsch & Anti-Monotonie', () => {
  const bad = structuredClone(DEFAULT_DUEL_PLAN)
  bad.chapters[2]!.scriptText += ' Please like and subscribe und aktie.'
  const rep = pruefeDuelVideoPlan(bad)
  assert.equal(rep.ok, false)
  assert.ok(rep.errors.some((e) => /Verbotene Phrase/i.test(e)))
  assert.ok(rep.errors.some((e) => /deutsche Wörter/i.test(e)))

  const mono = pruefeDuelAntiMonotonie(
    [
      { id: 'a', anchorPhrase: 'Ten years ago', visualType: 'backtest_10y_overlay', focusTarget: 'ticker_a' },
      { id: 'b', anchorPhrase: 'Microsoft grew to', visualType: 'backtest_10y_overlay', focusTarget: 'ticker_a' },
    ],
    DEFAULT_DUEL_PLAN.chapters[0]!.scriptText,
  )
  assert.ok(mono.some((m) => m.includes('Anti-Monotonie')))
})

test('Timeline, YouTube-Timestamps, 3s-Disclaimer-Outro, Packaging & YPP Anti-Schablonen', () => {
  const tl = computeDuelTimeline(DEFAULT_DUEL_PLAN)
  assert.equal(tl.chapters.length, 7)
  assert.equal(tl.chapters[0]!.from, 0)
  assert.equal(tl.silentBanner.durationInFrames, 150)
  assert.equal(tl.disclaimerOutro.durationInFrames, 90)
  const ch7 = tl.chapters[6]!
  assert.ok(tl.disclaimerOutro.from >= ch7.from + ch7.durationInFrames)
  assert.equal(tl.durationInFrames, tl.disclaimerOutro.from + 90)

  const ytChaps = berechneDuelYoutubeChapters(DEFAULT_DUEL_PLAN.chapters)
  assert.equal(ytChaps.length, 7)
  assert.equal(ytChaps[0]!.timestamp, '00:00')
  assert.equal(computeDuelRemotionYoutubeChapters(DEFAULT_DUEL_PLAN).length, 7)

  const metaTxt = formatDuelYoutubeMetaTxt(DEFAULT_DUEL_PLAN)
  assert.ok(metaTxt.includes('=== 3 TITLE OPTIONS ==='))
  assert.ok(metaTxt.includes('00:00 The 10-Year Reality Check'))
  assert.equal(istMoatShortDateiname('MSFTVSGOOGL-DL-20261211215500.mp4'), true)

  const pSet = new Set(['MSFT-GOOGL', 'NVDA-AMD', 'V-MA', 'KO-PEP', 'AAPL-AMZN'].map((k) => waehleEinstiegsPerspektive('duel', k).id))
  assert.ok(pSet.size >= 3)
  const disc = waehleVariiertenDuelDisclaimerHinweis('Microsoft', 'MSFT', true, 'Alphabet', 'GOOGL', false)
  assert.ok(disc.includes('DO currently hold shares of Microsoft'))
  assert.ok(disc.includes('DO NOT currently hold shares of Alphabet'))

  const ypp = pruefeYppAntiSchablonen(DEFAULT_DUEL_PLAN.chapters.map((c) => c.scriptText).join(' '))
  assert.equal(ypp.warnings.length, 0, JSON.stringify(ypp.warnings))
})

test('baueLeerenDuelPlan & singleChapterPreview-Timeline für den 5-Schritte-Workflow', () => {
  const empty = baueLeerenDuelPlan({
    projectId: 'step-by-step-test',
    comparison: DEFAULT_DUEL_PLAN.comparison,
    customAngle: 'Focus on AI CapEx',
  })
  assert.equal(empty.chapters.length, 7)
  assert.equal(empty.activeChapterId, 'ch01_reality_check')
  assert.deepEqual(empty.approvedChapters, [])
  assert.equal(empty.chapters[0]!.scriptText, '')
  assert.equal(empty.musicEnabled, true)

  const singleTl = computeDuelTimeline({
    ...empty,
    singleChapterPreview: true,
    chapters: [empty.chapters[0]!],
  })
  assert.equal(singleTl.chapters.length, 1)
  assert.equal(singleTl.chapters[0]!.from, 0)
  assert.equal(singleTl.chapters[0]!.durationInFrames, 300) // 10s Fallback für leeres Test-Kapitel
  assert.equal(singleTl.silentBanner.durationInFrames, 0)
  assert.equal(singleTl.disclaimerOutro.durationInFrames, 0)
})

process.stdout.write(`\nAlle ${passed} Stock-Duel-Tests erfolgreich bestanden!\n`)
