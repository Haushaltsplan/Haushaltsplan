#!/usr/bin/env tsx
/**
 * Automatisierte Unit-Tests für den „Head-to-Head Stock Duels“-Videomodus (13–15 Min. / 1.950–2.150 Wörter).
 * Aufruf: npm run test:duel
 */
import assert from 'node:assert/strict'
import {
  buildSharedBusinessFlow,
  computeCh02PhasePlan,
  extractCh02TransitionQuestion,
  extractFilingCalloutBanner,
  extractStrategicTradeoff,
  resolveSegmentDisplayMetrics,
  resolveStrategicTradeoff,
} from '@/lib/youtube/duel/duel-ch02-sync'
import {
  badgeTextColor,
  buildColorPalette,
  colorsTooClose,
  ensureDarkBgContrast,
  resolveDuelBrandColors,
} from '@/lib/youtube/duel/duel-colors'
import {
  alignDualBacktestSeries,
  baueLeerenDuelPlan,
  berechneDuelYoutubeChapters,
  calibrateDuelMoatPillars,
  computeDuel100Scorecard,
  computeDuelImplied5yCagr,
  computeMedian,
  computeReturnAttribution,
  computeValuationVsMedian,
  detectExcludeGrossMarginFromNotes,
  normalizeDuelDirectives,
  recalculateAndGroundDuel,
  verifyDuelEvidenceQuote,
} from '@/lib/youtube/duel/duel-math'
import { computeDuelRemotionYoutubeChapters, formatDuelYoutubeMetaTxt } from '@/lib/youtube/duel/duel-packaging'
import { formatiereDuelFuerElevenLabs, pruefeDuelTtsSanity } from '@/lib/youtube/duel/duel-tts'
import { absolutWebMediaUrl, istBrowserAudioUrl } from '@/lib/youtube/moat-short-media-src'
import {
  DUEL_KAPITEL_STIMMUNG,
  duelMusicSeed,
  planeBibliothekFuerDuel,
  resolveDuelChapterMusicSrc,
  waehleDuelFallbackMusik,
} from '@/lib/youtube/duel/duel-music'
import { DUEL_KAPITEL_IDS, DUEL_STANDARD_TEMPO, DUEL_WORT_BUDGET } from '@/lib/youtube/duel/duel-types'
import { pruefeDuelAntiMonotonie, pruefeDuelVideoPlan, zaehleDuelWoerter } from '@/lib/youtube/duel/duel-validator'
import {
  pruefeYppAntiSchablonen,
  waehleEinstiegsPerspektive,
  waehleVariiertenDuelDisclaimerHinweis,
} from '@/lib/youtube/longform/longform-storytelling-regeln'
import { bereinigeDoppelteArtikel } from '@/lib/youtube/longform/longform-sync'
import { istMoatShortDateiname } from '@/lib/youtube/moat-short-render-server'
import { DEFAULT_DUEL_PLAN, DEMO_CORPUS_A, DEMO_CORPUS_B } from '@/remotion/duel/demo-duel-plan'
import { computeCleanDollarScale, createTimeXScale, extractCleanYearTicks, fmtUsdAxis } from '@/remotion/duel/duel-look'
import { computeDuelTimeline, computeCleanChapterAudioEndMs, resolveDuelChapterBeats } from '@/remotion/duel/duel-timeline'
import { LONG_MUSIK_FREI, LONG_MUSIK_UNTER_STIMME } from '@/remotion/longform/long-look'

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
      { id: 'a', anchorPhrase: 'Over the past decade', visualType: 'backtest_10y_overlay', focusTarget: 'ticker_a' },
      { id: 'b', anchorPhrase: 'Microsoft compounded', visualType: 'backtest_10y_overlay', focusTarget: 'ticker_a' },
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

test('Brand-Farben: passende Unternehmensfarben, Kontrast auf Dark-UI & Kollisionsschutz', () => {
  const nvdaAmd = resolveDuelBrandColors({ tickerA: 'NVDA', tickerB: 'AMD' })
  assert.equal(colorsTooClose(nvdaAmd.colorA, nvdaAmd.colorB), false)
  assert.ok(nvdaAmd.colorA !== '#38BDF8', `NVDA sollte gruene Markenfarbe erhalten, bekam ${nvdaAmd.colorA}`)
  assert.ok(nvdaAmd.colorB !== '#F59E0B', `AMD sollte rote Markenfarbe erhalten, bekam ${nvdaAmd.colorB}`)

  const koPep = resolveDuelBrandColors({ tickerA: 'KO', tickerB: 'PEP' })
  assert.equal(colorsTooClose(koPep.colorA, koPep.colorB), false)

  // Zwei rote Marken (KO vs. NFLX) duerfen nicht kollidieren
  const koNflx = resolveDuelBrandColors({ tickerA: 'KO', tickerB: 'NFLX' })
  assert.equal(colorsTooClose(koNflx.colorA, koNflx.colorB), false)

  // Silber/Platin (AAPL) vs. Blau (MSFT) soll erlaubt bleiben
  const aaplMsft = resolveDuelBrandColors({ tickerA: 'AAPL', tickerB: 'MSFT' })
  assert.equal(colorsTooClose(aaplMsft.colorA, aaplMsft.colorB), false)

  // Dunkle Markenfarbe (#1A1F71) wird fuer #0A0A0C aufgehellt
  const lightened = ensureDarkBgContrast('#1A1F71')
  assert.notEqual(lightened, '#1A1F71')

  // WCAG Badge-Textkontrast & 5-stufige Palette
  assert.equal(badgeTextColor('#FFE600'), '#0A0A0C')
  assert.equal(badgeTextColor('#2563EB'), '#F8FAFC')
  const palette = buildColorPalette(nvdaAmd.colorA, 5)
  assert.equal(palette.length, 5)
  assert.ok(palette.every((c) => /^#[0-9A-F]{6}$/.test(c)))

  // DEFAULT_DUEL_PLAN traegt MSFT/GOOGL-Markenfarben
  assert.notEqual(DEFAULT_DUEL_PLAN.colorA, DEFAULT_DUEL_PLAN.colorB)
  assert.equal(colorsTooClose(DEFAULT_DUEL_PLAN.colorA, DEFAULT_DUEL_PLAN.colorB), false)
})

test('Directives & Bruttomarge-Ausschluss: Auto-Erkennung, Moat-Scorecard, Fakten & Validator', () => {
  assert.equal(
    detectExcludeGrossMarginFromNotes(
      'Bei diesen beiden Unternehmen nicht auf die Bruttomarge achten und diese dann auch beim Moatscore weglassen.',
    ),
    true,
  )
  assert.equal(detectExcludeGrossMarginFromNotes('Please omit gross margin in this duel.'), true)
  assert.equal(detectExcludeGrossMarginFromNotes('Fokus auf Cloud-Wachstum und ROIC.'), false)

  const dir = normalizeDuelDirectives('Nicht auf die Bruttomarge achten')
  assert.equal(dir.excludeGrossMargin, true)
  assert.equal(dir.userNotes, 'Nicht auf die Bruttomarge achten')

  const overrideOff = normalizeDuelDirectives({
    userNotes: 'Nicht auf die Bruttomarge achten',
    excludeGrossMargin: false,
  })
  assert.equal(overrideOff.excludeGrossMargin, false)

  // Niedrige Bruttomarge darf bei excludeGrossMargin=true den Moat-Scorecard-Anteil nicht druecken
  const lowGmHighMoat = structuredClone(DEFAULT_DUEL_PLAN.comparison.companyA)
  lowGmHighMoat.growthProfitability.grossMarginPct = 22
  lowGmHighMoat.moat.averageScore = 9.0
  const withGm = computeDuel100Scorecard(lowGmHighMoat, { excludeGrossMargin: false })
  const withoutGm = computeDuel100Scorecard(lowGmHighMoat, { excludeGrossMargin: true })
  const moatWithGm = withGm.categories.find((c) => c.id === 'moat')!
  const moatWithoutGm = withoutGm.categories.find((c) => c.id === 'moat')!
  assert.ok(moatWithoutGm.score > moatWithGm.score)
  assert.equal(moatWithoutGm.metricSummary.includes('GM'), false)

  // recalculateAndGroundDuel entfernt a.gross_margin / b.gross_margin aus facts bei excludeGrossMargin=true
  const cmpNoGm = recalculateAndGroundDuel({
    ...DEFAULT_DUEL_PLAN.comparison,
    directives: { userNotes: 'Nicht auf die Bruttomarge achten', excludeGrossMargin: true },
  })
  assert.equal(cmpNoGm.facts['a.gross_margin'], undefined)
  assert.equal(cmpNoGm.facts['b.gross_margin'], undefined)

  // Validator warnt, falls Skript trotz Ausschluss "gross margin" erwaehnt
  const badPlan = structuredClone(DEFAULT_DUEL_PLAN)
  badPlan.comparison = cmpNoGm
  badPlan.chapters[3]!.scriptText += ' Gross margin remains high.'
  const rep = pruefeDuelVideoPlan(badPlan)
  assert.ok(rep.warnings.some((w) => /Bruttomarge weglassen/i.test(w)))
})

test('Comparative Moat Calibration: Anti-10/10-Inflation & Duopol-Konsistenz (z. B. MA vs. V)', () => {
  const mkPillars = (scores: [number, number, number, number]) => [
    { id: 'pricing_power' as const, label: 'Pricing Power', score: scores[0], note: 'n1' },
    { id: 'barriers_to_replication' as const, label: 'Barriers to Replication', score: scores[1], note: 'n2' },
    { id: 'switching_costs' as const, label: 'Switching Costs', score: scores[2], note: 'n3' },
    { id: 'market_control' as const, label: 'Market Control / Network', score: scores[3], note: 'n4' },
  ]
  const avg = (arr: { score: number }[]) => arr.reduce((s, p) => s + p.score, 0) / arr.length

  // 1. Anti-10/10-Inflation + Duopol-Konsistenz (MA 10/10/10/10 vs V 7/8/6/7)
  const duo = calibrateDuelMoatPillars({
    pillarsA: mkPillars([10, 10, 10, 10]),
    pillarsB: mkPillars([7, 8, 6, 7]),
    peerSimilarity: 'near_identical_duopoly',
  })
  assert.ok(duo.pillarsA.filter((p) => p.score === 10).length <= 1, 'Maximal ein Pfeiler darf 10/10 sein')
  assert.ok(avg(duo.pillarsA) <= 9.3, `Kein 10.0-Schnitt erlaubt, war ${avg(duo.pillarsA)}`)
  assert.ok(Math.abs(avg(duo.pillarsA) - avg(duo.pillarsB)) <= 1.25, 'Duopol-Schnitt darf max. 1.25 auseinanderliegen')
  for (let i = 0; i < 4; i++) {
    assert.ok(Math.abs(duo.pillarsA[i]!.score - duo.pillarsB[i]!.score) <= 2, 'Einzelpfeiler im Duopol max. 2 Punkte Differenz')
  }

  // 2. Unterschiedliche Geschaeftsmodelle behalten echten Abstand
  const diff = calibrateDuelMoatPillars({
    pillarsA: mkPillars([9, 9, 9, 8]),
    pillarsB: mkPillars([5, 5, 4, 5]),
    peerSimilarity: 'different_models',
  })
  assert.ok(avg(diff.pillarsA) - avg(diff.pillarsB) >= 3.5)
})

test('Export-Tempo: Standard 1,1x wie bei Aktienanalyse, verkürzte Timeline & skalierte Word-Timings', () => {
  assert.equal(DUEL_STANDARD_TEMPO, 1.1)
  assert.equal(DEFAULT_DUEL_PLAN.wiedergabeTempo, 1.1)

  const empty = baueLeerenDuelPlan({
    projectId: 'tempo-test',
    comparison: DEFAULT_DUEL_PLAN.comparison,
  })
  assert.equal(empty.wiedergabeTempo, 1.1)

  const singleEmptyTl = computeDuelTimeline({
    ...empty,
    singleChapterPreview: true,
    chapters: [empty.chapters[0]!],
  })
  assert.equal(singleEmptyTl.chapters[0]!.durationInFrames, 300)

  const plan10 = structuredClone(DEFAULT_DUEL_PLAN)
  plan10.wiedergabeTempo = 1
  plan10.chapters[0]!.durationMs = 66_000
  plan10.chapters[0]!.wordTimings = [
    { text: 'Ten', startMs: 0, endMs: 400 },
    { text: 'years', startMs: 400, endMs: 900 },
    { text: 'Microsoft', startMs: 11_000, endMs: 11_600 },
  ]
  plan10.chapters[0]!.beats = [
    { id: 'b1', anchorPhrase: 'Ten years', visualType: 'backtest_10y_overlay', focusTarget: 'ticker_a' },
    { id: 'b2', anchorPhrase: 'Microsoft', visualType: 'return_attribution', focusTarget: 'ticker_b' },
  ]
  const plan11 = structuredClone(plan10)
  plan11.wiedergabeTempo = 1.1

  const tl10 = computeDuelTimeline(plan10)
  const tl11 = computeDuelTimeline(plan11)
  assert.ok(tl11.durationInFrames < tl10.durationInFrames)
  assert.equal(tl11.chapters[0]!.durationInFrames, Math.ceil((60_000 / 1000) * 30))
  assert.equal(tl10.chapters[0]!.beats[1]!.localFrom, 330)
  assert.equal(tl11.chapters[0]!.beats[1]!.localFrom, 300)
})

test('TTS .0-Normalisierung & glatte Chart-Achsen ($10k–$70k, Jahresleiste 2016–2026)', () => {
  assert.equal(DEFAULT_DUEL_PLAN.comparison.facts['a.years']?.text, '10 years')

  const ttsClean = formatiereDuelFuerElevenLabs(
    'Over 10.0 years, margin stayed at 20.0% while CapEx hit $75.0B and MSFT earned 25.8% ($88.2B, 9.0/10).',
  )
  assert.ok(ttsClean.includes('10 years'), ttsClean)
  assert.ok(ttsClean.includes('20 percent'), ttsClean)
  assert.ok(ttsClean.includes('75 billion dollars'), ttsClean)
  assert.ok(ttsClean.includes('9 out of 10'), ttsClean)
  assert.ok(ttsClean.includes('25 point 8 percent'), ttsClean)
  assert.ok(ttsClean.includes('88.2 billion dollars'), ttsClean)
  assert.equal(ttsClean.includes('point 0'), false, ttsClean)
  assert.equal(pruefeDuelTtsSanity(ttsClean).length, 0, JSON.stringify(pruefeDuelTtsSanity(ttsClean)))

  const scale = computeCleanDollarScale(10_000, 69_700)
  assert.deepEqual(scale.ticks.map(fmtUsdAxis), ['$10k', '$30k', '$50k', '$70k'])

  const dates = Array.from({ length: 11 }, (_, i) => `${2016 + i}-01-15`)
  const xFn = createTimeXScale(dates, 152, 1796)
  const years = extractCleanYearTicks(dates, xFn, 95)
  assert.deepEqual(
    years.map((y) => y.year),
    ['2016', '2018', '2020', '2022', '2024', '2026'],
  )
  const expectedGap = (1796 - 152) / 5
  for (let i = 1; i < years.length; i++) {
    assert.ok(Math.abs(years[i]!.x - years[i - 1]!.x - expectedGap) < 0.01)
  }

  // Zeitproportionale X-Skala selbst bei ungleichmäßigen Datenpunkten exakt in der Mitte für 2021-01-15
  const unevenDates = ['2016-01-15', '2017-01-15', '2021-01-15', '2026-01-15']
  const xUneven = createTimeXScale(unevenDates, 100, 1100)
  assert.ok(Math.abs(xUneven(2) - 600) < 2, `Erwartet Mitte ~600, erhalten: ${xUneven(2)}`)
})

test('Stock-Duel Musikbibliothek (7 Kapitel ohne Wiederholung, Fallback & reduzierte Pegel 0.045 / 0.09)', () => {
  const seed = duelMusicSeed('MSFT', 'GOOGL')
  assert.ok(seed > 0)

  const libPlan = planeBibliothekFuerDuel(seed)
  assert.equal(Object.keys(libPlan).length, 7)
  for (let i = 0; i < DUEL_KAPITEL_IDS.length; i++) {
    const id = DUEL_KAPITEL_IDS[i]!
    const tr = libPlan[id]
    assert.ok(tr, `Track für ${id} fehlt`)
    const erlaubte = DUEL_KAPITEL_STIMMUNG[id]
    assert.ok(erlaubte.includes(tr.stimmung), `Stimmung ${tr.stimmung} passt nicht zu ${id}`)
    if (i > 0) {
      const prev = libPlan[DUEL_KAPITEL_IDS[i - 1]!]
      assert.notEqual(tr.id, prev.id, `Direkte Wiederholung bei ${id}: ${tr.id}`)
    }
  }

  const fbPlan = waehleDuelFallbackMusik(seed)
  assert.equal(Object.keys(fbPlan).length, 7)
  for (let i = 0; i < DUEL_KAPITEL_IDS.length; i++) {
    const id = DUEL_KAPITEL_IDS[i]!
    assert.ok(fbPlan[id].startsWith('youtube-music/') && fbPlan[id].endsWith('.mp3'), fbPlan[id])
    if (i > 0) {
      assert.notEqual(fbPlan[id], fbPlan[DUEL_KAPITEL_IDS[i - 1]!], `Fallback-Wiederholung bei ${id}`)
    }
  }

  assert.equal(
    resolveDuelChapterMusicSrc(
      {
        tickerA: 'MSFT',
        tickerB: 'GOOGL',
        backgroundMusicSrc: 'youtube-music/brain-trust.mp3',
        musicTracks: {
          ch01_reality_check: {
            trackId: 'lib-spannung-1',
            stimmung: 'spannung',
            pfad: 'owner/musik-bibliothek/lib-spannung-1.mp3',
            url: 'https://cdn.example/lib-spannung-1.mp3',
          },
        },
      },
      'ch01_reality_check',
    ),
    'https://cdn.example/lib-spannung-1.mp3',
  )
  assert.equal(
    resolveDuelChapterMusicSrc(
      {
        tickerA: 'MSFT',
        tickerB: 'GOOGL',
        backgroundMusicSrc: 'youtube-music/brain-trust.mp3',
      },
      'ch02_business_model',
    ),
    fbPlan.ch02_business_model,
  )
  assert.equal(
    resolveDuelChapterMusicSrc(
      {
        tickerA: 'MSFT',
        tickerB: 'GOOGL',
        backgroundMusicSrc: 'blob:http://localhost/custom-music',
      },
      'ch02_business_model',
    ),
    'blob:http://localhost/custom-music',
  )

  assert.equal(LONG_MUSIK_UNTER_STIMME, 0.045)
  assert.equal(LONG_MUSIK_FREI, 0.09)
})

test('Kapitel 2: Q1/2026 & "of. the" TTS-Fix, Audio-Überhang-Trim, verifizierte YoY, Trade-Offs & 4-Phasen-Sync', () => {
  // 1. TTS-Fix für Q1/2026, "13.9% of. the pie" & Wortwiederholung über Satzpunkt
  const ttsQ = formatiereDuelFuerElevenLabs(
    'Per the Q1/2026 earnings call, Visa captures 13.9% of. the pie while crossing national. national borders stays asset-light in 2026-Q1.',
  )
  assert.ok(ttsQ.includes('first quarter 2026 earnings call'), ttsQ)
  assert.equal(/per\s+2026/i.test(ttsQ), false, ttsQ)
  assert.equal(bereinigeDoppelteArtikel('Visa captures 13.9% of. the pie.'), 'Visa captures 13.9% of the pie.')
  assert.ok(ttsQ.includes('13 point 9 percent of the pie'), ttsQ)
  assert.ok(ttsQ.includes('crossing national borders'), ttsQ)
  assert.equal(/national\.\s+national/i.test(ttsQ), false, ttsQ)
  assert.equal(pruefeDuelTtsSanity(ttsQ).length, 0, JSON.stringify(pruefeDuelTtsSanity(ttsQ)))

  // 2. Dynamic Shared Business Flow (Payment Rail vs Cloud Platform)
  const cloudFlow = buildSharedBusinessFlow(DEFAULT_DUEL_PLAN)
  assert.equal(cloudFlow.archetype, 'cloud_platform')

  const payPlan = structuredClone(DEFAULT_DUEL_PLAN)
  payPlan.tickerA = 'MA'
  payPlan.tickerB = 'V'
  payPlan.comparison.companyA.companyName = 'Mastercard'
  payPlan.comparison.companyB.companyName = 'Visa'
  payPlan.comparison.companyA.industry = 'Transaction & Payment Processing Services'
  payPlan.comparison.companyB.industry = 'Transaction & Payment Processing Services'
  payPlan.comparison.companyA.businessModel.segments = [
    { name: 'Payment network', sharePct: 59.4, revenueUsdM: 17000, growthPct: 12.1, operatingMarginPct: null },
    { name: 'Value-Added Services', sharePct: 40.6, revenueUsdM: 11600, growthPct: 18.0, operatingMarginPct: null },
  ]
  payPlan.comparison.companyA.businessModel.filingInsight = {
    headline: 'Value-Added Services Drive 18% Organic Growth',
    detail: 'Value-Added Services now account for roughly 40% of total revenue and grew 18% currency-neutral in Q1 2026.',
    evidenceQuote: 'Value-Added Services grew 18% currency-neutral in Q1 2026.',
    sourceLabel: 'EARNINGS CALL 2026-Q1',
    groundingStatus: 'verified',
  }
  payPlan.comparison.companyB.businessModel.segments = [
    { name: 'Service', sharePct: 38.2, revenueUsdM: 15000, growthPct: null, operatingMarginPct: null },
    { name: 'International transaction', sharePct: 31.5, revenueUsdM: 12300, growthPct: null, operatingMarginPct: null },
    { name: 'Other', sharePct: 30.3, revenueUsdM: 11900, growthPct: null, operatingMarginPct: null },
  ]
  payPlan.comparison.companyB.businessModel.filingInsight = {
    headline: 'VAS Surges 28%, Driving Half of Growth',
    detail: 'Value-Added Services expanded 28% in Q1 2026, contributing roughly 50% of overall quarterly revenue growth.',
    evidenceQuote: 'Value-Added Services grew 28% in Q1 2026.',
    sourceLabel: 'EARNINGS CALL 2026-Q1',
    groundingStatus: 'verified',
  }
  const ch02Idx = payPlan.chapters.findIndex((c) => c.id === 'ch02_business_model')
  payPlan.chapters[ch02Idx]!.scriptText =
    'Both networks collect a toll between cardholder, merchant, and issuing bank with zero consumer credit risk. ' +
    'On the Mastercard side, Payment network contributes 59.4% and Value-Added Services makes up 40.6%. ' +
    'On one hand, pricing scales cleanly with global payment volume, on the other hand, cross-border regulation and merchant fee caps remain a constant watch item. ' +
    'Contrast that with Visa, where Service, International transaction, and Other revenues reflect deep cross-border scale alongside Q1 2026 VAS momentum. ' +
    'So whose competitive moat actually protects these tollbooths best?'

  const payFlow = buildSharedBusinessFlow(payPlan)
  assert.equal(payFlow.archetype, 'payment_rail')
  assert.equal(payFlow.primaryBadge, 'ZERO CONSUMER CREDIT RISK')

  // 3. Streng verifizierte Segment-YoY: keine unbestätigten Schätzwerte aus Fließtext
  const resolvedB = resolveSegmentDisplayMetrics(
    payPlan.comparison.companyB.businessModel.segments,
    payPlan.chapters[ch02Idx]!.scriptText,
    payPlan.comparison.companyB.businessModel.filingInsight,
  )
  assert.equal(resolvedB[0]!.resolvedGrowthPct, null)
  assert.equal(resolvedB[1]!.resolvedGrowthPct, null)
  assert.equal(resolvedB[2]!.resolvedGrowthPct, null)

  // 4. Hero Callout Banners (MA & V), vollständige Trade-Offs ohne "..." & Transition Question
  assert.equal(
    extractFilingCalloutBanner(payPlan.comparison.companyA.businessModel.filingInsight),
    '+18% ORGANIC VAS GROWTH · ~40% OF REVENUE',
  )
  assert.equal(
    extractFilingCalloutBanner(payPlan.comparison.companyB.businessModel.filingInsight),
    '+28% VAS GROWTH · ~50% OF TOTAL GROWTH',
  )

  const tradeoffA = extractStrategicTradeoff(payPlan.chapters[ch02Idx]!.scriptText)
  assert.ok(tradeoffA)
  assert.equal(tradeoffA.pro.includes('…'), false)
  assert.equal(tradeoffA.con.includes('…'), false)

  const tradeoffB = resolveStrategicTradeoff(
    'Contrast that with Visa cross-border strength.',
    payPlan.comparison.companyB,
    payPlan.comparison.companyA,
  )
  assert.ok(tradeoffB.pro.length > 10 && tradeoffB.con.length > 10)
  assert.equal(tradeoffB.pro.includes('…'), false)
  assert.equal(tradeoffB.con.includes('…'), false)

  assert.equal(
    extractCh02TransitionQuestion(payPlan.chapters[ch02Idx]!.scriptText),
    'Whose competitive moat actually protects these tollbooths best?',
  )

  // 5. Audio-Überhang am Kapitelende (z. B. "Yet, generating toll...") wird sauber abgeschnitten
  const bleedCh = structuredClone(payPlan.chapters[ch02Idx]!)
  bleedCh.durationMs = 153_200
  bleedCh.wordTimings = [
    { text: 'Both', startMs: 0, endMs: 250 },
    { text: 'networks', startMs: 260, endMs: 600 },
    { text: 'collect', startMs: 610, endMs: 900 },
    { text: 'a', startMs: 910, endMs: 1000 },
    { text: 'toll', startMs: 1010, endMs: 1300 },
    { text: 'these', startMs: 150_000, endMs: 150_300 },
    { text: 'tollbooths', startMs: 150_310, endMs: 150_900 },
    { text: 'best?', startMs: 150_910, endMs: 151_350 },
    { text: 'Yet,', startMs: 151_800, endMs: 152_100 },
    { text: 'generating', startMs: 152_120, endMs: 152_600 },
    { text: 'toll', startMs: 152_620, endMs: 153_000 },
  ]
  const cleanEnd = computeCleanChapterAudioEndMs(bleedCh)
  assert.ok(cleanEnd != null && cleanEnd > 151_350 && cleanEnd < 151_700, `Erwartet Trim nach "best?", erhalten: ${cleanEnd}`)

  // 6. Chronologische 4-Phasen-Timeline & Phase-1-FlowSteps
  const dur = 4200
  const timedBeats = resolveDuelChapterBeats(payPlan.chapters[ch02Idx]!, dur, 1.1)
  const phasePlan = computeCh02PhasePlan({ plan: payPlan, beats: timedBeats, durationInFrames: dur })
  assert.ok(phasePlan.phase1End > 0 && phasePlan.phase1End < phasePlan.phase2End)
  assert.ok(phasePlan.phase2End < phasePlan.phase3End && phasePlan.phase3End < dur)
  assert.equal(phasePlan.flowStepAt(0), 0)
  assert.equal(phasePlan.flowStepAt(phasePlan.phase1End - 2), 3)
  assert.equal(phasePlan.activePhaseAt(0), 1)
  assert.equal(phasePlan.activePhaseAt(phasePlan.phase2Start), 2)
  assert.equal(phasePlan.activePhaseAt(phasePlan.phase3Start), 3)
  assert.equal(phasePlan.activePhaseAt(phasePlan.phase4Start), 4)
  assert.equal(phasePlan.segTimelineB.length, 3)
  assert.ok(phasePlan.segTimelineB[0]!.startFrame < phasePlan.segTimelineB[1]!.startFrame)
  assert.ok(phasePlan.segTimelineB[1]!.startFrame < phasePlan.segTimelineB[2]!.startFrame)
})

test('Audio URL Guard verhindert 404 auf /youtube-music/ch0X-*.mp3 & erlaubt Cloud/Blob-Audio', () => {
  // Relativer lokaler Cache-Pfad darf NIEMALS über /youtube-music/ umgebogen werden und wird als nicht direkt abrufbar erkannt
  assert.equal(istBrowserAudioUrl('audio/ch02-abc123.mp3'), false)
  assert.equal(absolutWebMediaUrl('audio/ch02-abc123.mp3', 'https://app.example'), 'https://app.example/audio/ch02-abc123.mp3')

  // Echte Musik-Assets werden weiterhin nach /youtube-music/ aufgelöst
  assert.equal(absolutWebMediaUrl('youtube-music/brain-trust.mp3', 'https://app.example'), '/youtube-music/brain-trust.mp3')

  // Signierte Supabase-URLs und Blob-URLs sind gültige Browser-Audio-Quellen
  assert.equal(istBrowserAudioUrl('https://xyz.supabase.co/storage/v1/object/sign/ch01.mp3'), true)
  assert.equal(istBrowserAudioUrl('blob:https://app.example/1234-5678'), true)
  assert.equal(
    absolutWebMediaUrl('https://xyz.supabase.co/storage/v1/object/sign/ch01.mp3', 'https://app.example'),
    'https://xyz.supabase.co/storage/v1/object/sign/ch01.mp3',
  )
})

process.stdout.write(`\nAlle ${passed} Stock-Duel-Tests erfolgreich bestanden!\n`)
